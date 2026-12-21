import {
  resolveQuotaPreferences,
  QuotaDashboardPreferences,
  DEFAULT_QUOTA_DASHBOARD_PREFERENCES,
} from "@t3tools/client-runtime/quota-dashboard";
import { useLocalStorage } from "../../hooks/useLocalStorage";

export function useQuotaPreferences() {
  const [preferences, setPreferences] = useLocalStorage(
    "slk:quota-preferences:v1",
    DEFAULT_QUOTA_DASHBOARD_PREFERENCES,
    QuotaDashboardPreferences,
  );
  return [resolveQuotaPreferences(preferences), setPreferences] as const;
}
