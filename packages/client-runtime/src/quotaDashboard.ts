import * as Schema from "effect/Schema";
import {
  collectLimitPools,
  displayLimitWindows,
  type LimitAccount,
} from "@t3tools/shared/usageLimits";

const Indicator = Schema.Literals(["bars", "numbers", "hidden"]);
export const QuotaDashboardPreferences = Schema.Struct({
  sidebar: Schema.optional(Schema.Literals(["bars", "numbers", "hidden", "hover"])),
  composer: Schema.optional(Indicator),
  picker: Schema.optional(Schema.Boolean),
  hover: Schema.optional(Schema.Boolean),
  indicator: Schema.optional(Indicator),
  placement: Schema.optional(Schema.Literals(["sidebar", "composer", "both"])),
  demoAccounts: Schema.Literals([0, 3, 5]),
});

export const DEFAULT_QUOTA_DASHBOARD_PREFERENCES: typeof QuotaDashboardPreferences.Type = {
  sidebar: "bars",
  composer: "bars",
  picker: true,

  demoAccounts: 0,
};

export function quotaAccountName(account: LimitAccount) {
  return account.displayName ?? account.sourceLabel ?? String(account.driver);
}

export function quotaAccountWindows(account: LimitAccount, now: number) {
  return collectLimitPools([account], now)
    .flatMap(displayLimitWindows)
    .flatMap((window) => window.members.map((member) => member.window));
}

export function accountsByResetExpiry(accounts: readonly LimitAccount[]) {
  const expiry = (account: LimitAccount) => {
    const credits = account.limits.resetCredits;
    if (!credits?.availableCount) return Infinity;
    return credits.nextExpiresAt ? Date.parse(credits.nextExpiresAt) : Number.MAX_SAFE_INTEGER;
  };
  return accounts
    .filter((account) => account.limits.resetCredits)
    .sort((a, b) => expiry(a) - expiry(b));
}

export function resetExpiresSoon(expiry: string | undefined, now: number) {
  if (!expiry) return false;
  const remaining = Date.parse(expiry) - now;
  return remaining > 0 && remaining < 7 * 24 * 60 * 60 * 1000;
}

export function resolveQuotaPreferences(prefs: typeof QuotaDashboardPreferences.Type) {
  const { indicator = "bars", placement = "both" } = prefs;
  return {
    demoAccounts: prefs.demoAccounts,
    sidebar:
      prefs.sidebar === "hidden" && prefs.hover
        ? ("hover" as const)
        : (prefs.sidebar ?? (placement === "composer" ? "hidden" : indicator)),
    composer: prefs.composer ?? (placement === "sidebar" ? "hidden" : indicator),
    picker: prefs.picker ?? prefs.indicator !== "hidden",
  };
}
