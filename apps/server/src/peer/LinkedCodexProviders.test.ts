import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  EnvironmentId,
} from "@t3tools/contracts";
import { it as effectIt } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as DateTime from "effect/DateTime";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as PeerLinks from "./PeerLinks.ts";
import { describe, expect, it } from "vite-plus/test";
import {
  localCodexProviders,
  linkedCodexConfigMap,
  makeLinkedCodexDiscovery,
} from "./LinkedCodexProviders.ts";

describe("linked Codex discovery", () => {
  effectIt.effect(
    "refreshes linked accounts, tolerates temporary outages and removes imports on unlink or access loss",
    () =>
      Effect.gen(function* () {
        const environmentId = EnvironmentId.make("peer");
        const now = yield* DateTime.now;
        let linked = true;
        let status = 200;
        let providers = [{ instanceId: ProviderInstanceId.make("codex"), displayName: "Personal" }];
        const links = Layer.succeed(PeerLinks.PeerLinks, {
          link: () => Effect.die("unused"),
          linkUnlessLinked: () => Effect.die("unused"),
          list: Effect.succeed([]),
          get: () => Effect.succeedNone,
          unlink: () => Effect.die("unused"),
          recordOutcome: () => Effect.void,
          recordExpiry: () => Effect.void,
          names: Effect.sync(() => (linked ? [{ environmentId, label: "PC" }] : [])),
          resolve: () =>
            Effect.succeed({
              link: {
                environmentId,
                label: "PC",
                urls: ["https://peer"],
                access: "full-access",
                linkedAt: now,
                expiresAt: now,
                lastReachedAt: null,
                lastError: null,
              },
              url: "https://peer",
              token: "private-link-token",
              capabilities: { repositoryIdentity: false, linkedCodexProvider: true },
            }),
        });
        const http = HttpClient.make((request) =>
          Effect.sync(() => {
            expect(request.url).toBe("https://peer/api/peer/codex/providers");
            expect(request.headers.authorization).toBe("Bearer private-link-token");
            return HttpClientResponse.fromWeb(
              request,
              new Response(JSON.stringify({ providers }), { status }),
            );
          }),
        );
        const discover = yield* makeLinkedCodexDiscovery.pipe(
          Effect.provide(links),
          Effect.provideService(HttpClient.HttpClient, http),
        );
        const initial = yield* discover;
        expect(Object.values(initial).map((entry) => entry.displayName)).toEqual(["Personal · PC"]);
        status = 503;
        expect(yield* discover).toEqual(initial);
        status = 200;
        providers = [];
        expect(yield* discover).toEqual({});
        providers = [{ instanceId: ProviderInstanceId.make("codex"), displayName: "Renamed" }];
        expect(Object.keys(yield* discover)).toEqual(Object.keys(initial));
        linked = false;
        expect(yield* discover).toEqual({});
        linked = true;
        expect(Object.keys(yield* discover)).toEqual(Object.keys(initial));
        status = 403;
        expect(yield* discover).toEqual({});
        status = 200;
        yield* discover;
      }),
  );

  it("advertises only enabled local Codex accounts without credentials or launch configuration", () => {
    const local = localCodexProviders({
      ...DEFAULT_SERVER_SETTINGS,
      providerInstances: {
        [ProviderInstanceId.make("work")]: {
          driver: ProviderDriverKind.make("codex"),
          displayName: "Work",
          environment: [],
          config: { homePath: "/private/account" },
        },
        [ProviderInstanceId.make("disabled")]: {
          driver: ProviderDriverKind.make("codex"),
          enabled: false,
        },
        [ProviderInstanceId.make("imported")]: {
          driver: ProviderDriverKind.make("codex"),
          config: { remoteEnvironmentId: "other" },
        },
        [ProviderInstanceId.make("linked_codex_customized")]: {
          driver: ProviderDriverKind.make("codex"),
          displayName: "My handheld",
          accentColor: "#22c55e",
        },
        [ProviderInstanceId.make("claude")]: { driver: ProviderDriverKind.make("claudeCode") },
      },
    });
    expect(local.providers).toEqual([
      { instanceId: "codex", displayName: "Codex" },
      { instanceId: "work", displayName: "Work" },
    ]);
    expect(
      localCodexProviders({
        ...DEFAULT_SERVER_SETTINGS,
        providerInstances: {
          [ProviderInstanceId.make("codex")]: {
            driver: ProviderDriverKind.make("codex"),
            enabled: false,
          },
        },
      }).providers,
    ).toEqual([]);
  });

  it("creates stable separate runtime instances for each linked account and keeps identity on rename", () => {
    const catalog = {
      providers: [{ instanceId: ProviderInstanceId.make("work"), displayName: "Work" }],
    };
    const first = linkedCodexConfigMap("machine-a", "PC A", catalog);
    const renamed = linkedCodexConfigMap("machine-a", "Renamed", catalog);
    const second = linkedCodexConfigMap("machine-b", "PC B", catalog);
    const id = Object.keys(first)[0]!;
    expect(Object.keys(renamed)).toEqual([id]);
    expect(Object.keys(second)).not.toContain(id);
    expect(id.length).toBeLessThanOrEqual(64);
    expect(first[ProviderInstanceId.make(id)]).toEqual({
      driver: "codex",
      enabled: true,
      displayName: "Work · PC A",
      config: {
        remoteEnvironmentId: "machine-a",
        remoteInstanceId: "work",
      },
    });
  });
});
