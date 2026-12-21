import { useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  ServerProviderUsageWindow,
} from "@t3tools/contracts";
import {
  collectLimitAccounts,
  collectProviderUsageLimits,
  remainingPercent,
} from "@t3tools/shared/usageLimits";
import { quotaAccountName, quotaAccountWindows } from "@t3tools/client-runtime/quota-dashboard";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { Link } from "@tanstack/react-router";
import { useGT, useMessages, T } from "gt-react";
import { CalendarClockIcon } from "lucide-react";
import { memo, useState } from "react";
import { environmentPresentations } from "../../state/presentation";
import { useUiStateStore } from "../../uiStateStore";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useQuotaPreferences } from "./quotaPreferences";
import { withQuotaDemo } from "./quotaDemo";

function QuotaHint({
  name,
  color,
  windows,
  now,
  numbers,
  sidebarDriver,
  demo = false,
}: {
  name: string;
  color: string | undefined;
  windows: readonly ServerProviderUsageWindow[];
  now: number;
  numbers?: boolean;
  sidebarDriver?: ProviderDriverKind;
  demo?: boolean;
}) {
  const composer = !sidebarDriver;
  const gt = useGT();
  const m = useMessages();
  const [openedAt, setOpenedAt] = useState(now);
  const session = windows.find((w) => w.kind === "session");
  const weekly = windows.find((w) => w.kind === "weekly");
  const shown = [session, weekly].filter((w) => w !== undefined);
  const left = session ? remainingPercent(session) : null;
  const weekLeft = weekly ? remainingPercent(weekly) : null;
  const warning = weekLeft !== null && weekLeft <= 10;
  if (!session && !warning) return null;
  const accent = normalizeProviderAccentColor(color) ?? "var(--muted-foreground)";
  const label = gt`View quotas for ${{ account: name }}`;
  const alert = warning ? (
    <CalendarClockIcon
      aria-hidden
      className={weekLeft === 0 ? "size-3 text-destructive" : "size-3 text-warning"}
    />
  ) : null;
  return (
    <SharedTooltipTrigger
      render={
        composer ? (
          <span
            onPointerEnter={() => setOpenedAt(Date.now())}
            className={
              numbers || warning
                ? "inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
                : "absolute inset-x-0 bottom-0 h-1.5"
            }
          />
        ) : (
          <Link
            to="/usage"
            onPointerEnter={() => setOpenedAt(Date.now())}
            onFocus={() => setOpenedAt(Date.now())}
            aria-label={
              warning ? [label, gt`Weekly`, gt`${{ remaining: weekLeft }}% left`].join(", ") : label
            }
            className="flex min-w-0 flex-col items-center gap-1.5 rounded px-1 py-1.5 text-3xs tabular-nums text-muted-foreground outline-none hover:bg-muted/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
        )
      }
      label={
        <div className="min-w-40 space-y-1.5 text-xs">
          {!composer || demo ? (
            <p className="font-medium text-foreground">
              {composer ? (
                gt`Demo data`
              ) : (
                <>
                  {name}
                  {demo ? (
                    <>
                      {" "}
                      · <T>Demo</T>
                    </>
                  ) : null}
                </>
              )}
            </p>
          ) : null}
          {shown.map((window) => (
            <div key={window.id} className="flex justify-between gap-4">
              <span>{window.kind === "session" ? gt`Session` : gt`Weekly`}</span>
              <span className="tabular-nums">
                {gt`${{ remaining: remainingPercent(window) }}% left`}
                {formatResetsIn(window, openedAt, m)
                  ? ` · ${formatResetsIn(window, openedAt, m)}`
                  : ""}
              </span>
            </div>
          ))}
        </div>
      }
    >
      {sidebarDriver ? (
        <span className="relative flex h-6 items-center justify-center">
          <ProviderInstanceIcon
            driverKind={sidebarDriver}
            displayName={name}
            accentColor={color}
            showBadge
            className="size-5"
            iconClassName="size-4 text-foreground"
            indicatorBackground="var(--sidebar)"
          />
          {alert ? <span className="absolute -end-2.5 -top-0.5">{alert}</span> : null}
        </span>
      ) : (
        alert
      )}
      {left !== null ? (
        numbers ? (
          <span className="tabular-nums">{left}%</span>
        ) : (
          <span
            className={
              composer
                ? "absolute inset-x-2 bottom-0.5 h-0.5 overflow-hidden rounded-full bg-foreground/15"
                : "h-1 w-full max-w-16 overflow-hidden rounded-full bg-foreground/15"
            }
          >
            <span
              className="block h-full rounded-full"
              style={{ width: `${left}%`, backgroundColor: accent }}
            />
          </span>
        )
      ) : null}
    </SharedTooltipTrigger>
  );
}

export const SidebarQuotaStrip = memo(function SidebarQuotaStrip() {
  const gt = useGT();
  const [preferences] = useQuotaPreferences();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);

  const excluded = useUiStateStore((state) => state.sidebarExcludedEnvironmentIds);
  const [now] = useState(() => Date.now());

  const selected = new Map([...presentations].filter(([id]) => !excluded.includes(id)));
  const accounts = collectLimitAccounts(withQuotaDemo(selected, preferences.demoAccounts, now))
    .map((account) => ({ account, windows: quotaAccountWindows(account, now) }))
    .filter(({ windows }) =>
      windows.some(
        (w) => w.kind === "session" || (w.kind === "weekly" && remainingPercent(w) <= 10),
      ),
    );
  if (!accounts.length || accounts.length > 5) return null;
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-1 px-1" aria-label={gt`Account quotas`}>
      {accounts.map(({ account, windows }) => (
        <QuotaHint
          key={account.key}
          numbers={preferences.sidebar === "numbers"}
          sidebarDriver={account.driver}
          name={quotaAccountName(account)}
          color={account.accentColor}
          windows={windows}
          now={now}
          demo={import.meta.env.DEV && preferences.demoAccounts > 0}
        />
      ))}
    </div>
  );
});

export const ComposerQuotaPeek = memo(function ComposerQuotaPeek({
  environmentId,
  instanceId,
  model,
}: {
  environmentId: EnvironmentId;
  instanceId: ProviderInstanceId;
  model: string;
}) {
  const [preferences] = useQuotaPreferences();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const [now] = useState(() => Date.now());
  if (preferences.composer === "hidden") return null;
  const demo = import.meta.env.DEV && preferences.demoAccounts > 0;
  const presentation = presentations.get(environmentId);
  const report = presentation?.serverConfig
    ? collectProviderUsageLimits(
        instanceId,
        presentation.serverConfig.providers,
        presentation.serverConfig.usageLimitSources ?? [],
        now,
        model,
      )
    : null;
  const account = demo
    ? collectLimitAccounts(withQuotaDemo(presentations, preferences.demoAccounts, now))[0]
    : (report?.accounts.find((item) => item.instanceId === instanceId) ??
      presentation?.serverConfig?.providers.find(
        (provider) => provider.instanceId === instanceId && provider.usageLimits,
      ));
  if (!account) return null;
  const limits = "limits" in account ? account.limits : account.usageLimits;
  if (!limits) return null;
  return (
    <QuotaHint
      name={account.displayName ?? String(instanceId)}
      color={account.accentColor}
      windows={limits.windows}
      now={now}
      numbers={preferences.composer === "numbers"}
      demo={demo}
    />
  );
});
