import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { EnvironmentId, PeerCodexRequest, type PeerCodexFrame } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as PeerCodexClient from "./PeerCodexClient.ts";
import * as PeerLinks from "./PeerLinks.ts";
const decodeRequest = Schema.decodeEffect(Schema.fromJsonString(PeerCodexRequest));

it.effect("forwards a single workspace reply without waiting for another frame", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const frames = yield* Queue.unbounded<PeerCodexFrame>();
      const forwarded = yield* Deferred.make<PeerCodexFrame>();
      const environmentId = EnvironmentId.make("provider-machine");
      const now = yield* DateTime.now;
      const links = PeerLinks.PeerLinks.of({
        enabled: Effect.succeed(true),
        resolve: () =>
          Effect.succeed({
            link: {
              environmentId,
              label: "Provider",
              urls: ["http://127.0.0.1"],
              access: "full-access",
              linkedAt: now,
              expiresAt: now,
              lastReachedAt: null,
              lastError: null,
            },
            url: "http://127.0.0.1",
            token: "test-token",
            capabilities: { repositoryIdentity: false, linkedCodexProvider: true },
          }),
        link: () => Effect.die("unused"),
        linkUnlessLinked: () => Effect.die("unused"),
        list: Effect.succeed([]),
        names: Effect.succeed([]),
        get: () => Effect.succeedNone,
        unlink: () => Effect.die("unused"),
        recordOutcome: () => Effect.void,
        recordExpiry: () => Effect.void,
      });
      const http = HttpClient.make((request) =>
        Effect.gen(function* () {
          if (request.body._tag !== "Uint8Array") return yield* Effect.die("Missing request body");
          const input = yield* decodeRequest(new TextDecoder().decode(request.body.body)).pipe(
            Effect.orDie,
          );
          let batch: readonly PeerCodexFrame[] = [];
          if (input.action === "receive") batch = yield* Queue.takeAll(frames);
          if (input.action === "send") {
            for (const frame of input.frames) yield* Deferred.succeed(forwarded, frame);
          }
          return HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify({
                sessionId: "session",
                executorUrl: "ws://127.0.0.1/executor",
                mcpUrl: "http://127.0.0.1/mcp/",
                frames: batch,
                closed: false,
              }),
            ),
          );
        }),
      );
      yield* PeerCodexClient.open({
        environment: { [PeerCodexClient.REMOTE_ENV]: environmentId },
        binaryPath: "codex",
      }).pipe(
        Effect.provideService(PeerLinks.PeerLinks, links),
        Effect.provideService(HttpClient.HttpClient, http),
      );
      yield* Queue.offer(frames, {
        kind: "mcp-request",
        id: "request",
        endpoint: "missing",
        method: "POST",
        headers: {},
        body: "",
      });
      expect(yield* Deferred.await(forwarded)).toEqual({
        kind: "mcp-response",
        id: "request",
        status: 404,
        headers: {},
        body: "",
      });
    }),
  ).pipe(Effect.provide(NodeServices.layer)),
);
