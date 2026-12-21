// oxlint-disable effecttsgo/node-builtin-import -- Pure synchronous SHA-256 gives imported accounts stable registry identities.
import * as NodeCrypto from "node:crypto";
import {
  PEER_CODEX_ROUTE,
  PeerCodexProviders,
  ProviderDriverKind,
  ProviderInstanceId,
  resolveProviderInstanceEnabled,
  type ProviderInstanceConfigMap,
  type ProviderInstanceConfig,
  type ServerSettings,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest } from "effect/http";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as PeerLinks from "./PeerLinks.ts";

/** Only local accounts are advertised; importing another import would create cycles. */
export function localCodexProviders(settings: ServerSettings): typeof PeerCodexProviders.Type {
  const entries: Record<string, ProviderInstanceConfig> = {
    codex: { driver: ProviderDriverKind.make("codex") },
    ...settings.providerInstances,
  };
  return {
    providers: Object.entries(entries).flatMap(([id, entry]) => {
      if (id.startsWith("linked_codex_")) return [];
      if (entry.driver !== "codex" || !resolveProviderInstanceEnabled(entry)) return [];
      const config = entry.config as { remoteEnvironmentId?: string } | undefined;
      if (config?.remoteEnvironmentId?.trim()) return [];
      return [
        { instanceId: ProviderInstanceId.make(id), displayName: entry.displayName || "Codex" },
      ];
    }),
  };
}

export function linkedCodexConfigMap(
  environmentId: string,
  label: string,
  catalog: typeof PeerCodexProviders.Type,
): ProviderInstanceConfigMap {
  return Object.fromEntries(
    catalog.providers.map((provider) => [
      ProviderInstanceId.make(
        `linked_codex_${NodeCrypto.createHash("sha256").update(`${environmentId}:${provider.instanceId}`).digest("hex").slice(0, 40)}`,
      ),
      {
        driver: ProviderDriverKind.make("codex"),
        enabled: true,
        displayName: `${provider.displayName} · ${label}`,
        config: { remoteEnvironmentId: environmentId, remoteInstanceId: provider.instanceId },
      },
    ]),
  );
}

/** A per-registry cache: a brief outage keeps accounts visible, unlinking removes them. */
export const makeLinkedCodexDiscovery = Effect.gen(function* () {
  const links = yield* PeerLinks.PeerLinks;
  const rawHttp = yield* HttpClient.HttpClient;
  const http = HttpClient.transform(rawHttp, (response) =>
    Effect.provideService(response, FetchHttpClient.RequestInit, { redirect: "manual" }),
  );
  const cached = new Map<string, ProviderInstanceConfigMap>();
  return Effect.gen(function* () {
    if (links.disabled !== undefined) {
      cached.clear();
      return {} as ProviderInstanceConfigMap;
    }
    const names = yield* links.names;
    for (const id of cached.keys())
      if (!names.some((link) => link.environmentId === id)) cached.delete(id);
    yield* Effect.forEach(
      names,
      (link) =>
        Effect.gen(function* () {
          const resolved = yield* links.resolve(link.environmentId);
          if (
            resolved.link.access !== "full-access" ||
            !resolved.capabilities.linkedCodexProvider
          ) {
            cached.delete(link.environmentId);
            return;
          }
          const response = yield* http.execute(
            HttpClientRequest.get(`${resolved.url}${PEER_CODEX_ROUTE}/providers`).pipe(
              HttpClientRequest.setHeader("authorization", `Bearer ${resolved.token}`),
            ),
          );
          if (response.status === 401 || response.status === 403) {
            cached.delete(link.environmentId);
            return;
          }
          if (response.status !== 200) return;
          const catalog = yield* response.json.pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(PeerCodexProviders)),
          );
          cached.set(
            link.environmentId,
            linkedCodexConfigMap(link.environmentId, link.label, catalog),
          );
        }).pipe(Effect.timeout("15 seconds"), Effect.ignore),
      { concurrency: 4, discard: true },
    );
    return Object.assign({}, ...cached.values()) as ProviderInstanceConfigMap;
  });
});
