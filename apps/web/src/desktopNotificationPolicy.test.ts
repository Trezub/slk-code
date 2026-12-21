import { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

const reports = vi.hoisted(() => vi.fn());
vi.mock("@t3tools/client-runtime/state/runtime", () => ({ runAtomCommand: reports }));
vi.mock("./state/presentation", () => ({
  environmentSummaries: {
    get environmentIdsAtom() {
      return ids;
    },
  },
  environmentPresentations: {
    get presentationsAtom() {
      return environments;
    },
  },
}));
vi.mock("./state/server", () => ({
  reportDesktopNotificationActivity: { permissionAtom: () => permission },
}));

import { startDesktopNotificationPolicy } from "./desktopNotificationPolicy";
import { useUiStateStore } from "./uiStateStore";

const one = EnvironmentId.make("one");
const two = EnvironmentId.make("two");
const ids = Atom.make([one, two]);
const environments = Atom.make(
  new Map([
    [one, { connection: { phase: "connected" } }],
    [two, { connection: { phase: "connected" } }],
  ]),
);
const permission = Atom.make(true).pipe(Atom.keepAlive);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      visibilityState: "visible",
      hasFocus: () => true,
    }),
  );
  reports.mockReset().mockResolvedValue(AsyncResult.success(undefined));
  useUiStateStore.setState({ sidebarExcludedEnvironmentIds: [two] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useUiStateStore.setState({ sidebarExcludedEnvironmentIds: [] });
});

it("synchronizes the filter, expires activity at two minutes and resumes immediately on interaction", async () => {
  const registry = AtomRegistry.make();
  const stop = startDesktopNotificationPolicy(registry);
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(reports.mock.calls.slice(0, 2).map((call) => call[2])).toEqual([
      { environmentId: one, input: { activeForMs: 45_000, selected: true } },
      { environmentId: two, input: { activeForMs: 45_000, selected: false } },
    ]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(reports.mock.lastCall?.[2].input.activeForMs).toBe(0);
    reports.mockClear();
    document.dispatchEvent(new Event("pointerdown"));
    expect(reports.mock.lastCall?.[2].input.activeForMs).toBe(45_000);
    window.dispatchEvent(new Event("blur"));
    expect(reports.mock.lastCall?.[2].input.activeForMs).toBe(0);
    useUiStateStore.setState({ sidebarExcludedEnvironmentIds: [one] });
    expect(reports.mock.calls.at(-2)?.[2].input.selected).toBe(false);
    expect(reports.mock.lastCall?.[2].input.selected).toBe(true);
    registry.set(permission, false);
    reports.mockClear();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(reports).not.toHaveBeenCalled();
  } finally {
    stop();
    registry.dispose();
  }
});
