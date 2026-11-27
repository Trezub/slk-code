import {
  EnvironmentId,
  ProviderInstanceId,
  PEER_CODEX_ROUTE,
  PeerCodexResponse,
  type PeerCodexRequest,
  type PeerCodexFrame,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Deferred from "effect/Deferred";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stdio from "effect/Stdio";
import * as Stream from "effect/Stream";
import * as Sink from "effect/Sink";
import * as Option from "effect/Option";
import * as PlatformError from "effect/PlatformError";
import * as FileSystem from "effect/FileSystem";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpBody from "effect/http/HttpBody";
import * as CodexClient from "effect-codex-app-server/client";
import { CodexAppServerTransportError } from "effect-codex-app-server/errors";
import { WebSocket } from "ws";
import * as PeerLinks from "./PeerLinks.ts";
import * as CodexInstallation from "../provider/CodexInstallation.ts";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import { createWorkspaceRouting, decodeMessage, encodeJson } from "./PeerCodexProtocol.ts";

export const REMOTE_ENV = "T3CODE_CODEX_PROVIDER_ENVIRONMENT_ID";
export const REMOTE_INSTANCE = "T3CODE_CODEX_PROVIDER_INSTANCE_ID";
const decodeMcpMethod = Schema.decodeUnknownEffect(Schema.Literals(["POST", "GET", "DELETE"]));
const decodeUserInput = Schema.decodeUnknownOption(Schema.Array(Schema.Json));
const decodeLocalImage = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literal("localImage"),
    path: Schema.String,
    detail: Schema.optionalKey(Schema.Json),
  }),
);
const failure = (cause: unknown) =>
  new CodexAppServerTransportError({ operation: "read-input-stream", cause });
const platformFailure = (cause: unknown) =>
  PlatformError.systemError({ _tag: "Unknown", module: "Stdio", method: "linkedProvider", cause });

export const open = Effect.fn("PeerCodexClient.open")(function* (input: {
  environment: NodeJS.ProcessEnv;
  binaryPath: string;
}) {
  const links = yield* PeerLinks.PeerLinks;
  const http = yield* HttpClient.HttpClient;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const installation = yield* Effect.serviceOption(CodexInstallation.CodexInstallation);
  const fileSystem = yield* Effect.serviceOption(FileSystem.FileSystem);
  const environmentId = EnvironmentId.make(input.environment[REMOTE_ENV]!);
  const resolved = yield* links.resolve(environmentId).pipe(Effect.mapError(failure));
  if (resolved.capabilities.linkedCodexProvider !== true)
    return yield* failure("Update SLK Code on the provider machine to use its Codex account.");
  if (resolved.link.access !== "full-access")
    return yield* failure("A full-access environment link is required.");
  const call = Effect.fn("PeerCodexClient.exchange")(
    function* (request: PeerCodexRequest) {
      yield* Effect.annotateCurrentSpan({
        "peer.action": request.action,
        ...(request.action === "send"
          ? { "peer.frameKinds": request.frames.map((frame) => frame.kind).join(",") }
          : {}),
      });
      const response = yield* http.execute(
        HttpClientRequest.post(`${resolved.url}${PEER_CODEX_ROUTE}`).pipe(
          HttpClientRequest.setHeader("authorization", `Bearer ${resolved.token}`),
          HttpClientRequest.setBody(HttpBody.text(encodeJson(request), "application/json")),
        ),
      );
      if (response.status !== 200)
        return yield* failure(
          `Linked provider refused HTTP ${response.status}. Both machines must run SLK Code with a full-access link.`,
        );
      return yield* response.json.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(PeerCodexResponse)),
        Effect.mapError(failure),
      );
    },
    Effect.timeout("35 seconds"),
    Effect.mapError(failure),
  );
  const session = yield* call({
    action: "open",
    instanceId: ProviderInstanceId.make(input.environment[REMOTE_INSTANCE] ?? "codex"),
  });
  yield* Effect.addFinalizer(() =>
    call({ action: "close", sessionId: session.sessionId }).pipe(
      Effect.timeout("5 seconds"),
      Effect.ignore,
    ),
  );
  const incoming = yield* Queue.unbounded<Uint8Array, PlatformError.PlatformError>();
  const outgoing = yield* Queue.unbounded<PeerCodexFrame>();
  const registered = yield* Deferred.make<void, CodexAppServerTransportError>();
  const registrationId = `slk:${session.sessionId}`;
  const sockets = new Map<string, WebSocket>();
  const endpoints = new Map<string, string>();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const routing = createWorkspaceRouting(session.sessionId, (url) => {
    const id = `${endpoints.size}`;
    endpoints.set(id, url);
    return `${session.mcpUrl}${id}`;
  });
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      for (const socket of sockets.values()) socket.terminate();
      sockets.clear();
    }),
  );
  const executorUrl = yield* Effect.gen(function* () {
    const binary =
      input.binaryPath && input.binaryPath !== "codex"
        ? input.binaryPath
        : Option.isSome(installation)
          ? (yield* installation.value.acquire()).executablePath
          : "codex";
    const invocation = yield* resolveSpawnCommand(
      binary,
      ["exec-server", "--listen", "ws://127.0.0.1:0"],
      { extendEnv: true },
    );
    const process = yield* spawner.spawn(
      ChildProcess.make(invocation.command, invocation.args, {
        shell: invocation.shell,
        env: input.environment,
        extendEnv: true,
      }),
    );
    yield* process.stderr.pipe(Stream.runDrain, Effect.forkScoped);
    const listening = yield* Deferred.make<string, CodexAppServerTransportError>();
    yield* process.stdout.pipe(
      Stream.decodeText(),
      Stream.splitLines,
      Stream.runForEach((line) =>
        /^ws:\/\/127\.0\.0\.1:\d+$/.test(line) ? Deferred.succeed(listening, line) : Effect.void,
      ),
      Effect.catch((error) => Deferred.fail(listening, failure(error))),
      Effect.forkScoped,
    );
    const url = yield* Deferred.await(listening).pipe(
      Effect.timeout("10 seconds"),
      Effect.mapError(failure),
    );
    if (!url || !/^ws:\/\/127\.0\.0\.1:\d+$/.test(url))
      return yield* failure("The local Codex executor did not start.");
    return url;
  }).pipe(Effect.mapError(failure), Effect.cached);
  const handleFrame = Effect.fn("PeerCodexClient.handleFrame")(function* (frame: PeerCodexFrame) {
    yield* Effect.annotateCurrentSpan({
      "peer.frameKind": frame.kind,
      ...(frame.kind === "executor"
        ? { "peer.executorMethod": decodeMessage(frame.data).method ?? "response" }
        : {}),
    });
    if (frame.kind === "provider") {
      const message = decodeMessage(frame.data);
      if (message.id === registrationId) {
        if (message.error !== undefined)
          return yield* Deferred.fail(
            registered,
            failure("Codex rejected remote execution. Update Codex on both machines."),
          );
        yield* Deferred.succeed(registered, undefined);
        return;
      }
      yield* Queue.offer(incoming, encoder.encode(`${routing.incoming(frame.data)}\n`));
    } else if (frame.kind === "executor-open") {
      const url = yield* executorUrl;
      yield* Effect.tryPromise({
        try: () =>
          new Promise<void>((resolve, reject) => {
            const socket = new WebSocket(url, { maxPayload: 32 * 1024 * 1024 });
            sockets.set(frame.id, socket);
            socket.once("open", resolve);
            socket.once("error", reject);
            socket.on("message", (data) => {
              Queue.offerUnsafe(outgoing, {
                kind: "executor",
                id: frame.id,
                data: data.toString(),
              });
            });
            socket.on("close", () => {
              sockets.delete(frame.id);
              Queue.offerUnsafe(outgoing, { kind: "executor-close", id: frame.id });
            });
          }),
        catch: failure,
      });
    } else if (frame.kind === "executor") sockets.get(frame.id)?.send(frame.data);
    else if (frame.kind === "executor-close") {
      sockets.get(frame.id)?.close();
      sockets.delete(frame.id);
    } else if (frame.kind === "mcp-request") {
      const endpoint = endpoints.get(frame.endpoint);
      const respond = Effect.gen(function* () {
        if (!endpoint)
          return {
            kind: "mcp-response",
            id: frame.id,
            status: 404,
            headers: {},
            body: "",
          } satisfies PeerCodexFrame;
        const method = yield* decodeMcpMethod(frame.method);
        const request = HttpClientRequest.make(method)(endpoint).pipe(
          HttpClientRequest.setHeaders(
            Object.fromEntries(
              Object.entries(frame.headers).filter(
                ([name]) =>
                  !["host", "connection", "content-length", "transfer-encoding"].includes(name),
              ),
            ),
          ),
          HttpClientRequest.setBody(
            HttpBody.uint8Array(Buffer.from(frame.body, "base64"), frame.headers["content-type"]),
          ),
        );
        const response = yield* http.execute(request);
        const body = yield* response.arrayBuffer;
        return {
          kind: "mcp-response",
          id: frame.id,
          status: response.status,
          headers: Object.fromEntries(
            Object.entries(response.headers).filter(
              ([name]) =>
                !["content-length", "transfer-encoding", "content-encoding", "connection"].includes(
                  name,
                ),
            ),
          ),
          body: Buffer.from(body).toString("base64"),
        } satisfies PeerCodexFrame;
      }).pipe(
        Effect.flatMap((response) => Queue.offer(outgoing, response)),
        Effect.catch(() =>
          Queue.offer(outgoing, {
            kind: "mcp-response",
            id: frame.id,
            status: 502,
            headers: {},
            body: "",
          }),
        ),
      );
      yield* respond.pipe(Effect.forkScoped);
    }
  });
  const send = (frames: readonly PeerCodexFrame[]) =>
    call({ action: "send", sessionId: session.sessionId, frames });
  const receive = Effect.forever(
    Effect.gen(function* () {
      const batch = yield* call({ action: "receive", sessionId: session.sessionId });
      for (const frame of batch.frames) yield* handleFrame(frame);
      if (batch.closed) return yield* failure("Linked provider disconnected.");
    }),
  );
  const transmit = Effect.forever(
    Effect.gen(function* () {
      yield* send(yield* Queue.takeAll(outgoing));
    }),
  );
  yield* Effect.raceFirst(receive, transmit).pipe(
    Effect.catch((error) => Queue.fail(incoming, platformFailure(error))),
    Effect.forkScoped,
  );
  let buffered = "";
  const stdio = Stdio.make({
    args: Effect.succeed([]),
    stdin: Stream.fromQueue(incoming),
    stderr: () => Sink.drain,
    stdout: () =>
      Sink.forEach((chunk: string | Uint8Array) =>
        Effect.gen(function* () {
          buffered += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
          let newline;
          while ((newline = buffered.indexOf("\n")) !== -1) {
            const data = buffered.slice(0, newline);
            buffered = buffered.slice(newline + 1);
            if (!data) continue;
            const message = decodeMessage(data);
            const userInput = decodeUserInput(message.params?.input);
            if (Option.isSome(userInput) && message.params) {
              const attachments = yield* Effect.forEach(userInput.value, (item) =>
                Effect.gen(function* () {
                  const image = decodeLocalImage(item);
                  if (Option.isNone(image)) return item;
                  if (Option.isNone(fileSystem))
                    return yield* failure("The workspace image could not be read.");
                  const bytes = yield* fileSystem.value
                    .readFile(image.value.path)
                    .pipe(Effect.mapError(failure));
                  const mime =
                    bytes[0] === 0xff && bytes[1] === 0xd8
                      ? "image/jpeg"
                      : bytes[0] === 0x52 && bytes[8] === 0x57
                        ? "image/webp"
                        : "image/png";
                  return {
                    type: "image",
                    url: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`,
                    ...(image.value.detail === undefined ? {} : { detail: image.value.detail }),
                  };
                }),
              );
              const prepared = encodeJson({
                ...message,
                params: { ...message.params, input: attachments },
              });
              if (message.method !== "initialize") yield* Deferred.await(registered);
              yield* send([{ kind: "provider", data: routing.outgoing(prepared) }]);
              continue;
            }
            if (message.method === "initialized") {
              yield* send([
                { kind: "provider", data },
                {
                  kind: "provider",
                  data: encodeJson({
                    id: registrationId,
                    method: "environment/add",
                    params: {
                      environmentId: session.sessionId,
                      execServerUrl: session.executorUrl,
                    },
                  }),
                },
              ]);
              yield* Deferred.await(registered).pipe(
                Effect.timeout("20 seconds"),
                Effect.mapError(failure),
              );
            } else {
              if (message.method !== "initialize") yield* Deferred.await(registered);
              yield* send([{ kind: "provider", data: routing.outgoing(data) }]);
            }
          }
        }).pipe(Effect.mapError(platformFailure)),
      ),
  });
  return yield* CodexClient.make(stdio);
});
