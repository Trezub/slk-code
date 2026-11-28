import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { vi } from "vite-plus/test";

const { handle, unhandle } = vi.hoisted(() => ({ handle: vi.fn(), unhandle: vi.fn() }));
vi.mock("electron", () => ({ protocol: { handle, unhandle } }));

import { ElectronWindow } from "./ElectronWindow.ts";
import { importRendererOriginStorage } from "./RendererOriginStorage.ts";

describe("renderer origin storage", () => {
  it.effect("lets Electron create the window.open webContents and closes the resulting popup", () =>
    Effect.gen(function* () {
      const popup = { isDestroyed: () => false, destroy: vi.fn() };
      let opened: ((window: typeof popup) => void) | undefined;
      let handler: ((input: { url: string }) => Record<string, unknown>) | undefined;
      const receiver = {
        loadURL: vi.fn(async () => undefined),
        webContents: {
          executeJavaScript: vi.fn(async () => false),
          session: { flushStorageData: vi.fn() },
        },
        isDestroyed: () => false,
        destroy: vi.fn(),
      };
      const source = {
        ...receiver,
        destroy: vi.fn(),
        webContents: {
          on: (_event: string, listener: typeof opened) => {
            opened = listener;
          },
          setWindowOpenHandler: (listener: typeof handler) => {
            handler = listener;
          },
          executeJavaScript: async () => {
            opened?.(popup);
          },
        },
      };
      const create = vi
        .fn()
        .mockReturnValueOnce(Effect.succeed(receiver))
        .mockReturnValueOnce(Effect.succeed(source));
      yield* importRendererOriginStorage(false).pipe(
        Effect.provideService(ElectronWindow, { create } as unknown as ElectronWindow["Service"]),
      );
      const allowed = handler!({ url: "t3code://app/__slk-origin-import__" });
      assert.equal(allowed.action, "allow");
      assert.notProperty(allowed, "createWindow");
      assert.equal((allowed.overrideBrowserWindowOptions as { show: boolean }).show, false);
      assert.deepEqual(handler!({ url: "https://example.com" }), { action: "deny" });
      assert.equal(popup.destroy.mock.calls.length, 1);
    }),
  );

  it.effect("never reimports stale SLK data after the target was imported", () =>
    Effect.gen(function* () {
      const receiver = {
        loadURL: vi.fn(async () => undefined),
        webContents: { executeJavaScript: vi.fn(async () => true) },
        isDestroyed: () => false,
        destroy: vi.fn(),
      };
      const source = { ...receiver, loadURL: vi.fn(), destroy: vi.fn() };
      const create = vi
        .fn()
        .mockReturnValueOnce(Effect.succeed(receiver))
        .mockReturnValueOnce(Effect.succeed(source));
      yield* importRendererOriginStorage(false).pipe(
        Effect.provideService(ElectronWindow, { create } as unknown as ElectronWindow["Service"]),
      );
      assert.equal(source.loadURL.mock.calls.length, 0);
      assert.equal(receiver.webContents.executeJavaScript.mock.calls.length, 1);
      assert.equal(source.destroy.mock.calls.length, 1);
      assert.equal(receiver.destroy.mock.calls.length, 1);
    }),
  );

  it.effect("cleans up hidden windows and the temporary handler when import fails", () =>
    Effect.gen(function* () {
      const receiver = {
        loadURL: vi.fn(async () => {
          throw new Error("load failed");
        }),
        isDestroyed: () => false,
        destroy: vi.fn(),
      };
      const source = { ...receiver, destroy: vi.fn() };
      const create = vi
        .fn()
        .mockReturnValueOnce(Effect.succeed(receiver))
        .mockReturnValueOnce(Effect.succeed(source));
      const result = yield* importRendererOriginStorage(false).pipe(
        Effect.provideService(ElectronWindow, { create } as unknown as ElectronWindow["Service"]),
        Effect.exit,
      );
      assert.isTrue(Exit.isFailure(result));
      assert.equal(source.destroy.mock.calls.length, 1);
      assert.equal(receiver.destroy.mock.calls.length, 1);
      assert.equal(unhandle.mock.lastCall?.[0], "slkcode");
    }),
  );
});
