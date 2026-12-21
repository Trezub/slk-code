import {
  displayLimitWindows,
  paceRemainingPercent,
  remainingPercent,
  usageLimitDisplayPercent,
  type LimitAccount,
  type LimitPool,
} from "@t3tools/shared/usageLimits";
import { formatDuration, formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  accountsByResetExpiry,
  resetExpiresSoon,
  quotaAccountName,
} from "@t3tools/client-runtime/quota-dashboard";
import { useGT, useLocale, useMessages } from "gt-react";
import { TicketIcon, Clock3Icon, CalendarDaysIcon } from "lucide-react";
import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { RedactedSensitiveText } from "../settings/RedactedSensitiveText";
import { Popover, PopoverTrigger, PopoverPopup } from "../ui/popover";
import { quotaDemoEnvironmentId } from "./quotaDemo";
import { barColor, ResetCredits } from "./UsageLimits";

function AccountName({ account, color }: { account: LimitAccount; color: string }) {
  const gt = useGT();
  return (
    <>
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="truncate">
        {!account.displayName && account.email ? (
          <RedactedSensitiveText
            value={account.email}
            ariaLabel={gt`Toggle account email visibility`}
            revealTooltip={gt`Click to reveal email`}
            hideTooltip={gt`Click to hide email`}
          />
        ) : (
          quotaAccountName(account)
        )}
      </span>
    </>
  );
}

function ResetTicket({ account, now }: { account: LimitAccount; now: number }) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const credits = account.limits.resetCredits;
  if (!credits) return null;
  const expiry = credits.availableCount ? credits.nextExpiresAt : undefined;
  const duration = expiry ? formatDuration(Date.parse(expiry) - now, m) : null;
  const redeem = account.redeem;
  return (
    <Popover>
      <PopoverTrigger className="shrink-0">
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded px-1 text-xs font-normal text-muted-foreground tabular-nums hover:bg-muted hover:text-foreground",
            resetExpiresSoon(expiry, now) && "text-warning",
          )}
        >
          <TicketIcon className="size-3.5" aria-hidden />
          <span className="sr-only">{gt`Banked resets`}</span>
          {credits.availableCount}
          {duration ? <span>· {gt`expires in ${{ duration }}`}</span> : null}
        </span>
      </PopoverTrigger>
      <PopoverPopup side="top" sideOffset={6}>
        <div className="space-y-2 text-xs">
          <div className="font-medium">
            {gt`Banked resets`} · {credits.availableCount}
          </div>
          {credits.availableCount > 0 ? (
            <div>
              {gt`Next expiry`} ·{" "}
              <span className={cn(resetExpiresSoon(expiry, now) && "text-warning")}>
                {expiry ? new Date(expiry).toLocaleString(locale) : gt`Not reported`}
              </span>
            </div>
          ) : null}
          {redeem && redeem.environmentId !== quotaDemoEnvironmentId ? (
            <ResetCredits
              environmentId={redeem.environmentId}
              input={redeem.input}
              credits={credits}
              now={now}
            />
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function UsageAccountGroup({ pool, now }: { pool: LimitPool; now: number }) {
  const gt = useGT();
  const m = useMessages();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const windows = displayLimitWindows(pool);
  const sorted = accountsByResetExpiry(pool.accounts);
  const locale = useLocale();
  return (
    <div className="grid gap-3 @min-[34rem]/quota:grid-cols-2">
      {windows.map((group) => {
        const weekly = group.kind === "weekly";
        const Icon = weekly ? CalendarDaysIcon : Clock3Icon;
        const label = weekly
          ? gt`Weekly`
          : group.kind === "session" &&
              group.members.every((member) => member.window.windowDurationMins === 300)
            ? gt`5 hours`
            : group.label;
        return (
          <section
            key={group.id}
            className={cn(
              "min-w-0 rounded-xl border border-border/60 bg-card/30 px-4",
              windows.length === 1 && "col-span-full",
            )}
          >
            <h3 className="flex items-center gap-2 border-b border-border/60 py-3 text-sm font-semibold">
              <Icon className="size-4 text-muted-foreground" />
              {label}
              <span className="ms-auto text-xs font-normal text-muted-foreground">
                {showUsed ? gt`Used` : gt`Remaining`}
              </span>
            </h3>
            <ul className="divide-y divide-border/40">
              {group.columns.map(({ account, window }) => {
                const color =
                  normalizeProviderAccentColor(account.accentColor) ?? barColor(account.driver);
                const left = window ? remainingPercent(window) : null;
                const value = left === null ? null : usageLimitDisplayPercent(left, showUsed);
                const timeLeft = window ? paceRemainingPercent(window, now) : null;
                const pace =
                  timeLeft === null ? null : usageLimitDisplayPercent(timeLeft, showUsed);
                const reset = window ? formatResetsIn(window, now, m, "in") : null;
                return (
                  <li key={account.key} className="space-y-1 py-2">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <AccountName account={account} color={color} />
                      {group === windows[0] ? <ResetTicket account={account} now={now} /> : null}
                      <span
                        className={cn(
                          "ms-auto font-semibold tabular-nums",
                          left === 0
                            ? "text-destructive"
                            : left !== null && left <= 10 && "text-warning",
                        )}
                      >
                        {value === null ? null : `${value}%`}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div
                        role="meter"
                        aria-label={label}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={value ?? undefined}
                        className="relative h-1 flex-1 rounded-full bg-foreground/15"
                      >
                        {value !== null ? (
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${value}%`, backgroundColor: color }}
                          />
                        ) : null}
                        {pace !== null ? (
                          <span
                            aria-hidden
                            className="absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/80 ring-1 ring-background"
                            style={{ left: `${pace}%` }}
                          />
                        ) : null}
                      </div>
                      <div className="w-32 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
                        {!window
                          ? gt`Unavailable`
                          : reset
                            ? gt`Resets ${{ reset }}`
                            : gt`Reset time unavailable`}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {sorted.length > 0 ? (
        <details className="col-span-full rounded-xl border border-border/60 bg-card/30 px-4">
          <summary className="cursor-pointer py-3 text-sm font-semibold">{gt`Banked resets`}</summary>
          <ul className="divide-y divide-border/40 border-t border-border/60">
            {sorted.map((account) => {
              const credits = account.limits.resetCredits;
              const expiry = credits?.availableCount ? credits.nextExpiresAt : undefined;
              return (
                <li
                  key={account.key}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs tabular-nums"
                >
                  <div className="flex min-w-0 items-center gap-2 font-medium">
                    <AccountName
                      account={account}
                      color={
                        normalizeProviderAccentColor(account.accentColor) ??
                        barColor(account.driver)
                      }
                    />
                  </div>
                  <ResetTicket account={account} now={now} />
                  <span
                    className={cn(
                      "ms-auto",
                      resetExpiresSoon(expiry, now) ? "text-warning" : "text-muted-foreground",
                    )}
                  >
                    {expiry
                      ? new Date(expiry).toLocaleString(locale, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : credits?.availableCount
                        ? gt`Not reported`
                        : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
