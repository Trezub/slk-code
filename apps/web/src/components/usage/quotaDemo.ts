import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { msg, mSource } from "gt-react";
import type { LimitPresentations } from "@t3tools/shared/usageLimits";

export const quotaDemoEnvironmentId = EnvironmentId.make("quota-demo");

export function withQuotaDemo(
  presentations: LimitPresentations,
  count: number,
  now: number,
): LimitPresentations {
  if (!import.meta.env.DEV || count === 0) return presentations;
  const providers = [
    { name: "Meu Handheld", color: "#c084fc", session: 69, weekly: 93, hours: 4.5 },
    { name: "3zubee", color: "#60a5fa", session: 96, weekly: 45, hours: 4.9 },
    { name: "adriano.trezub", color: "#fb923c", session: 100, weekly: 70, hours: 5 },
    { name: "Studio PC", color: "#2dd4bf", session: 22, weekly: 14, hours: 1.2 },
    { name: "Conta reserva", color: "#fbbf24", session: 0, weekly: 8, hours: 0.5 },
  ]
    .slice(0, count)
    .map(
      (account, index) =>
        ({
          instanceId: ProviderInstanceId.make(`quota_demo_${index}`),
          driver: ProviderDriverKind.make("codex"),
          displayName: account.name,
          accentColor: account.color,
          enabled: true,
          installed: true,
          version: null,
          status: "ready",
          checkedAt: new Date(now).toISOString(),
          auth: { status: "authenticated", email: `demo-${index}@example.invalid` },
          models: [],
          slashCommands: [],
          skills: [],
          usageLimits: {
            checkedAt: new Date(now).toISOString(),
            resetCredits: {
              availableCount: [2, 1, 0, 3, 1][index] ?? 0,
              ...(index === 2 || index === 3
                ? {}
                : {
                    nextExpiresAt: new Date(
                      now + (index === 4 ? 3 : 48 + index * 120) * 3_600_000,
                    ).toISOString(),
                  }),
            },
            windows: [
              {
                id: "primary",
                kind: "session",
                label: mSource(msg("Session")),
                usedPercent: 100 - account.session,
                windowDurationMins: 300,
                resetsAt: new Date(now + account.hours * 3_600_000).toISOString(),
              },
              {
                id: "secondary",
                kind: "weekly",
                label: mSource(msg("Weekly")),
                usedPercent: 100 - account.weekly,
                windowDurationMins: 10080,
                resetsAt: new Date(now + (5 * 24 + index * 2) * 3_600_000).toISOString(),
              },
            ],
          },
        }) satisfies ServerProvider,
    );
  return new Map([
    [
      quotaDemoEnvironmentId,
      {
        entry: { target: { label: mSource(msg("Demo")) } },
        serverConfig: { providers },
      },
    ],
  ]);
}
