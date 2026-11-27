import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { it, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpBody from "effect/http/HttpBody";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { PEER_CODEX_ROUTE, type PeerCodexResponse } from "@t3tools/contracts";
import { descriptorOf, servePeer } from "./PeerLinks.testkit.ts";
import * as PeerCodexHost from "./PeerCodexHost.ts";
import * as PeerCodexHttp from "./peerCodexHttp.ts";

it.effect("allows only full-access native environment links and respects revocation", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const handled = yield* Ref.make(0);
      const closed = yield* Ref.make(0);
      const response: PeerCodexResponse = {
        sessionId: "session",
        executorUrl: "ws://127.0.0.1/executor",
        mcpUrl: "http://127.0.0.1/mcp/",
        frames: [],
        closed: false,
      };
      const host = Layer.succeed(PeerCodexHost.PeerCodexHost, {
        handle: () => Ref.update(handled, (count) => count + 1).pipe(Effect.as(response)),
        closeOwner: () => Ref.update(closed, (count) => count + 1),
      });
      const peer = yield* servePeer(
        descriptorOf("provider", "Provider"),
        Layer.empty,
        PeerCodexHttp.layer.pipe(Layer.provide(host)),
      );
      const http = yield* HttpClient.HttpClient;
      const session = (access: "read-only" | "full-access", peerLink: boolean) =>
        peer.auth.issueMcpClientSession({
          label: "Proof",
          access,
          peerLink,
          client: { deviceType: "bot" },
        });
      const full = yield* session("full-access", true);
      const readOnly = yield* session("read-only", true);
      const outside = yield* session("full-access", false);
      const catalog = (token?: string) =>
        http.execute(
          HttpClientRequest.get(`${peer.url}${PEER_CODEX_ROUTE}/providers`).pipe(
            HttpClientRequest.setHeaders(token ? { authorization: `Bearer ${token}` } : {}),
          ),
        );
      expect((yield* catalog()).status).toBe(401);
      expect((yield* catalog(outside.token)).status).toBe(403);
      expect((yield* catalog(readOnly.token)).status).toBe(403);
      const accounts = yield* catalog(full.token);
      expect(accounts.status).toBe(200);
      expect(yield* accounts.json).toEqual({
        providers: [{ instanceId: "codex", displayName: "Codex" }],
      });
      const status = (token?: string, origin?: string) =>
        http
          .execute(
            HttpClientRequest.post(`${peer.url}${PEER_CODEX_ROUTE}`).pipe(
              HttpClientRequest.setHeaders({
                ...(token ? { authorization: `Bearer ${token}` } : {}),
                ...(origin ? { origin } : {}),
              }),
              HttpClientRequest.setBody(
                HttpBody.text('{"action":"open","instanceId":"codex"}', "application/json"),
              ),
            ),
          )
          .pipe(Effect.map((response) => response.status));
      expect(yield* status()).toBe(401);
      expect(yield* status(outside.token)).toBe(403);
      expect(yield* status(readOnly.token)).toBe(403);
      expect(yield* status(full.token, "https://untrusted.example")).toBe(403);
      expect(yield* Ref.get(handled)).toBe(0);
      expect(yield* status(full.token)).toBe(200);
      expect(yield* Ref.get(handled)).toBe(1);
      yield* peer.settings.updateSettings({ linkedEnvironmentsEnabled: false });
      expect((yield* catalog(full.token)).status).toBe(403);
      expect(yield* status(full.token)).toBe(403);
      expect(yield* Ref.get(closed)).toBe(1);
      yield* peer.settings.updateSettings({ linkedEnvironmentsEnabled: true });
      yield* peer.auth.revokeMcpClientToken(full.token);
      expect(yield* status(full.token)).toBe(401);
      expect(yield* Ref.get(handled)).toBe(1);
    }),
  ).pipe(Effect.provide(Layer.merge(NodeHttpServer.layerTest, FetchHttpClient.layer))),
);
