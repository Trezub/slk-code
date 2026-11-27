import {
  CodexSettings,
  ProviderDriverKind,
  type PeerCodexRequest,
  type PeerCodexResponse,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Settings from "../serverSettings.ts";
import * as SecretResolver from "@t3tools/secret-provider-core/server/SecretResolver";
import { mergeProviderInstanceEnvironment } from "@t3tools/provider-core/server/instanceEnvironment";
import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import { makeCodexManagedRuntime } from "../provider/CodexManagedRuntime.ts";
import { codexAppServerArgs } from "../provider/codexLaunchArgs.ts";
import {
  codexHomeLaunchArgs,
  materializeCodexShadowHome,
  resolveCodexHomeLayout,
} from "../provider/Drivers/CodexHomeLayout.ts";
import * as Path from "effect/Path";
import { openProviderTransport } from "./PeerCodexTransport.ts";
const decodeSettings = Schema.decodeEffect(CodexSettings);

export class PeerCodexError extends Schema.TaggedError<PeerCodexError>()("PeerCodexError", {
  reason: Schema.Literals([
    "unavailable",
    "unknown_session",
    "disabled",
    "invalid_provider",
    "capacity",
  ]),
  cause: Schema.optionalKey(Schema.Defect()),
}) {
  override get message() {
    return "The linked Codex provider is unavailable. Check the link, provider configuration and server logs.";
  }
}

const isPeerCodexError = Schema.is(PeerCodexError);
const resolveLaunch = Effect.fn("PeerCodexHost.resolveLaunch")(function* (
  instanceId: Extract<PeerCodexRequest, { action: "open" }>["instanceId"],
) {
  const settings = yield* Settings.ServerSettingsService;
  const saved = yield* settings.getSettings;
  const entry =
    saved.providerInstances[instanceId] ??
    (instanceId === "codex" ? { driver: ProviderDriverKind.make("codex") } : undefined);
  if (!saved.linkedEnvironmentsEnabled) return yield* new PeerCodexError({ reason: "disabled" });
  if (!entry || entry.driver !== "codex" || entry.enabled === false)
    return yield* new PeerCodexError({ reason: "invalid_provider" });
  const config = yield* decodeSettings(entry.config ?? {});
  if (config.remoteEnvironmentId?.trim())
    return yield* new PeerCodexError({ reason: "invalid_provider" });
  const secrets = yield* SecretResolver.SecretResolver;
  const variables = yield* Effect.forEach(entry.environment ?? [], (variable) =>
    typeof variable.value === "string"
      ? Effect.succeed(variable)
      : secrets
          .read([variable.value])
          .pipe(
            Effect.flatMap(([value]) =>
              value === undefined
                ? Effect.fail(new PeerCodexError({ reason: "unavailable" }))
                : Effect.succeed({ ...variable, value }),
            ),
          ),
  );
  const environment = yield* mergeProviderInstanceEnvironment(
    variables,
    yield* HostProcess.Environment,
  );
  const effective =
    config.setupMode === "managed"
      ? yield* makeCodexManagedRuntime({ instanceId, enabled: true, config, environment }).pipe(
          Effect.flatMap((runtime) => runtime.auth.controller.withAccess!(runtime.resolve)),
        )
      : yield* Effect.gen(function* () {
          const home = yield* HostProcess.HomeDirectory;
          const layout = yield* resolveCodexHomeLayout(config);
          yield* materializeCodexShadowHome(layout);
          return {
            config: {
              ...config,
              binaryPath: expandHomePath(config.binaryPath, home),
              launchArgs: codexHomeLaunchArgs(yield* Path.Path, layout, config.launchArgs),
            },
            environment: {
              ...environment,
              ...(layout.effectiveHomePath ? { CODEX_HOME: layout.effectiveHomePath } : {}),
            },
          };
        });
  const invocation = yield* resolveSpawnCommand(
    effective.config.binaryPath || "codex",
    codexAppServerArgs(effective.config.launchArgs),
    { env: effective.environment, extendEnv: true },
  );
  return {
    command: invocation.command,
    args: invocation.args,
    shell: invocation.shell,
    env: effective.environment,
  };
});

export class PeerCodexHost extends Context.Service<
  PeerCodexHost,
  {
    readonly handle: (
      owner: string,
      request: PeerCodexRequest,
    ) => Effect.Effect<PeerCodexResponse, PeerCodexError>;
    readonly closeOwner: (owner: string) => Effect.Effect<void>;
  }
>()("t3/peer/PeerCodexHost") {}

const make = Effect.gen(function* () {
  const context = yield* Effect.context<Effect.Services<ReturnType<typeof resolveLaunch>>>();
  const sessions = new Map<
    string,
    { owner: string; transport: Awaited<ReturnType<typeof openProviderTransport>> }
  >();
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      for (const { transport } of sessions.values()) transport.close();
      sessions.clear();
    }),
  );
  const handle = Effect.fn("PeerCodexHost.handle")(
    function* (owner: string, request: PeerCodexRequest) {
      if (request.action === "open") {
        for (const [id, session] of sessions) if (session.transport.isClosed()) sessions.delete(id);
        if (sessions.size >= 32) return yield* new PeerCodexError({ reason: "capacity" });
        const invocation = yield* resolveLaunch(request.instanceId).pipe(Effect.provide(context));
        const transport = yield* Effect.tryPromise({
          try: () => openProviderTransport(invocation),
          catch: (cause) => new PeerCodexError({ reason: "unavailable", cause }),
        });
        sessions.set(transport.descriptor.sessionId, { owner, transport });
        return transport.descriptor;
      }
      const session = sessions.get(request.sessionId);
      if (!session || session.owner !== owner)
        return yield* new PeerCodexError({ reason: "unknown_session" });
      if (request.action === "close") {
        session.transport.close();
        sessions.delete(request.sessionId);
        return { ...session.transport.descriptor, closed: true };
      }
      if (request.action === "send") {
        yield* Effect.try({
          try: () => session.transport.send(request.frames),
          catch: (cause) => new PeerCodexError({ reason: "unavailable", cause }),
        });
        return session.transport.descriptor;
      }
      return yield* Effect.tryPromise({
        try: () => session.transport.receive(),
        catch: (cause) => new PeerCodexError({ reason: "unavailable", cause }),
      });
    },
    Effect.mapError((cause) =>
      isPeerCodexError(cause) ? cause : new PeerCodexError({ reason: "unavailable", cause }),
    ),
  );
  return PeerCodexHost.of({
    handle,
    closeOwner: Effect.fn("PeerCodexHost.closeOwner")((owner: string) =>
      Effect.sync(() => {
        for (const [id, session] of sessions)
          if (session.owner === owner) {
            session.transport.close();
            sessions.delete(id);
          }
      }),
    ),
  });
});
export const layer = Layer.effect(PeerCodexHost, make);
