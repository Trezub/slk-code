import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, type AtomRegistry } from "effect/reactivity";

import { notificationEnvironmentSelected } from "./notificationEnvironmentFilter";
import { environmentPresentations, environmentSummaries } from "./state/presentation";
import { reportDesktopNotificationActivity } from "./state/server";
import { useUiStateStore } from "./uiStateStore";

const IDLE_MS = 120_000;
const HEARTBEAT_MS = 15_000;
const LEASE_MS = 45_000;

export function startDesktopNotificationPolicy(registry: AtomRegistry.AtomRegistry) {
  let lastInteraction = Date.now();
  let lastReport = -Infinity;
  let stopped = false;
  const syncedSelection = new Map<EnvironmentId, boolean>();
  const report = (release = false) => {
    const now = Date.now();
    lastReport = now;
    const activeForMs =
      release || document.visibilityState !== "visible" || !document.hasFocus()
        ? 0
        : Math.max(0, Math.min(LEASE_MS, lastInteraction + IDLE_MS - now));
    const knownIds = registry.get(environmentSummaries.environmentIdsAtom);
    const selectedIds = useUiStateStore.getState().sidebarExcludedEnvironmentIds;
    for (const [environmentId, environment] of registry.get(
      environmentPresentations.presentationsAtom,
    )) {
      if (environment.connection.phase !== "connected") {
        syncedSelection.delete(environmentId);
        continue;
      }
      if (!registry.get(reportDesktopNotificationActivity.permissionAtom(environmentId))) continue;
      const selected = notificationEnvironmentSelected(environmentId, selectedIds, knownIds);
      const needsSelection = syncedSelection.get(environmentId) !== selected;
      void runAtomCommand(
        registry,
        reportDesktopNotificationActivity,
        {
          environmentId,
          input: { activeForMs, ...(needsSelection ? { selected } : {}) },
        },
        { reportFailure: false, reportDefect: false, signal: AbortSignal.timeout(10_000) },
      ).then((result) => {
        if (!stopped && needsSelection && AsyncResult.isSuccess(result)) {
          syncedSelection.set(environmentId, selected);
        }
      });
    }
  };
  const interact = () => {
    if (document.visibilityState !== "visible" || !document.hasFocus()) return;
    const wasIdle = Date.now() - lastInteraction >= IDLE_MS;
    lastInteraction = Date.now();
    if (wasIdle || lastInteraction - lastReport >= HEARTBEAT_MS) report();
  };
  const focus = () => {
    lastInteraction = Date.now();
    report();
  };
  const blur = () => report(true);
  const visibility = () => (document.visibilityState === "visible" ? focus() : blur());
  const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
  for (const event of events) document.addEventListener(event, interact, { passive: true });
  window.addEventListener("focus", focus);
  window.addEventListener("blur", blur);
  window.addEventListener("pagehide", blur);
  document.addEventListener("visibilitychange", visibility);
  const unsubscribeFilter = useUiStateStore.subscribe((state, previous) => {
    if (state.sidebarExcludedEnvironmentIds !== previous.sidebarExcludedEnvironmentIds) report();
  });
  const unsubscribeEnvironments = registry.subscribe(
    environmentPresentations.presentationsAtom,
    () => report(),
  );
  const timer = setInterval(report, HEARTBEAT_MS);
  report();
  return () => {
    stopped = true;
    clearInterval(timer);
    unsubscribeFilter();
    unsubscribeEnvironments();
    for (const event of events) document.removeEventListener(event, interact);
    window.removeEventListener("focus", focus);
    window.removeEventListener("blur", blur);
    window.removeEventListener("pagehide", blur);
    document.removeEventListener("visibilitychange", visibility);
    report(true);
  };
}
