import { managedCapabilityDenial, PEER_CODEX_ROUTE, PeerCodexRequest } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import {
  HttpIncomingMessage,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import * as ByteSize from "effect/ByteSize";
import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as Settings from "../serverSettings.ts";
import * as PeerCodexHost from "./PeerCodexHost.ts";
import { localCodexProviders } from "./LinkedCodexProviders.ts";

const refusal = (status: number, error: string) =>
  HttpServerResponse.jsonUnsafe({ error }, { status, headers: { "cache-control": "no-store" } });

export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const auth = yield* EnvironmentAuth.EnvironmentAuth;
    const settings = yield* Settings.ServerSettingsService;
    const host = yield* PeerCodexHost.PeerCodexHost;
    const catalog = HttpRouter.add(
      "GET",
      `${PEER_CODEX_ROUTE}/providers`,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (request.headers.origin !== undefined) return refusal(403, "origin_not_allowed");
        const caller = yield* auth.authenticateMcpClient(request).pipe(Effect.option);
        if (caller._tag === "None") return refusal(401, "unauthorized");
        if (!caller.value.peerLink || caller.value.access !== "full-access")
          return refusal(403, "full_access_link_required");
        if (managedCapabilityDenial(settings.managedPolicy, "linkedEnvironments") !== undefined)
          return refusal(403, "linked_environments_off");
        const saved = yield* settings.getSettings;
        return HttpServerResponse.jsonUnsafe(localCodexProviders(saved), {
          headers: { "cache-control": "no-store" },
        });
      }),
    );
    return Layer.merge(
      catalog,
      HttpRouter.add(
        "POST",
        PEER_CODEX_ROUTE,
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          if (request.headers.origin !== undefined) return refusal(403, "origin_not_allowed");
          const authenticated = yield* auth.authenticateMcpClient(request).pipe(Effect.option);
          if (authenticated._tag === "None") return refusal(401, "unauthorized");
          const caller = authenticated.value;
          if (!caller.peerLink || caller.access !== "full-access")
            return refusal(403, "full_access_link_required");
          if (managedCapabilityDenial(settings.managedPolicy, "linkedEnvironments") !== undefined) {
            yield* host.closeOwner(caller.sessionId);
            return refusal(403, "linked_environments_off");
          }
          const input = yield* request.json.pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(PeerCodexRequest)),
            Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.mebibytes(32)),
            Effect.option,
          );
          if (input._tag === "None") return refusal(400, "invalid_request");
          return yield* host.handle(caller.sessionId, input.value).pipe(
            Effect.map((body) =>
              HttpServerResponse.jsonUnsafe(body, { headers: { "cache-control": "no-store" } }),
            ),
            Effect.catchTags({
              PeerCodexError: (error) =>
                Effect.logWarning("Linked Codex request failed", {
                  reason: error.reason,
                  cause: error.cause,
                }).pipe(
                  Effect.as(refusal(error.reason === "unknown_session" ? 404 : 503, error.reason)),
                ),
            }),
          );
        }),
      ),
    );
  }),
);
