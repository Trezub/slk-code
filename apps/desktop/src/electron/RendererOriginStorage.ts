// oxlint-disable effecttsgo/global-timers -- Serialized browser functions run without an Effect runtime.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Electron from "electron";

import { ElectronWindow } from "./ElectronWindow.ts";

export const ORIGIN_IMPORT_PATH = "/__slk-origin-import__";
const MARKER = "slk:renderer-origin-imported:v1";
const MARKER_CHECK_SCRIPT = `localStorage.getItem(${JSON.stringify(MARKER)}) === "complete"`;
const MARKER_COMPLETE_SCRIPT = `localStorage.setItem(${JSON.stringify(MARKER)}, "complete")`;

interface StoredDatabase {
  name: string;
  version: number;
  stores: {
    name: string;
    options: IDBObjectStoreParameters;
    indexes: { name: string; keyPath: string | string[]; options: IDBIndexParameters }[];
    keys: IDBValidKey[];
    values: unknown[];
  }[];
}

// Runs only in Chromium: structured clone preserves non-extractable CryptoKeys,
// Blobs and binary IndexedDB values without passing credentials through Node.
function receiveStorage(sourceOrigin: string, marker: string) {
  window.addEventListener("message", async (event) => {
    if (event.origin !== sourceOrigin || event.source !== window.opener) return;
    if (event.data?.kind !== "slk-origin-storage") return;
    try {
      const request = <T>(value: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          value.onsuccess = () => resolve(value.result);
          value.onerror = () => reject(value.error);
        });
      for (const database of event.data.databases) {
        await request(indexedDB.deleteDatabase(database.name));
        const open = indexedDB.open(database.name, database.version);
        open.onupgradeneeded = () => {
          for (const store of database.stores) {
            const created = open.result.createObjectStore(store.name, store.options);
            for (const index of store.indexes) {
              created.createIndex(index.name, index.keyPath, index.options);
            }
          }
        };
        const db = await request(open);
        try {
          if (database.stores.length === 0) continue;
          const transaction = db.transaction(
            database.stores.map((store: { name: string }) => store.name),
            "readwrite",
          );
          const complete = new Promise<void>((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onabort = () => reject(transaction.error);
            transaction.onerror = () => reject(transaction.error);
          });
          for (const store of database.stores) {
            const target = transaction.objectStore(store.name);
            store.values.forEach((value: unknown, index: number) => {
              if (target.keyPath === null) target.put(value, store.keys[index]);
              else target.put(value);
            });
          }
          await complete;
        } finally {
          db.close();
        }
      }
      for (const [key, value] of event.data.localStorage) localStorage.setItem(key, value);
      localStorage.setItem(marker, "complete");
      window.opener.postMessage({ kind: "slk-origin-complete" }, sourceOrigin);
    } catch {
      window.opener.postMessage({ kind: "slk-origin-failed" }, sourceOrigin);
    }
  });
  window.opener?.postMessage({ kind: "slk-origin-ready" }, sourceOrigin);
}

export function originImportHtml(sourceOrigin: string): string {
  return `<!doctype html><meta charset="utf-8"><script>(${receiveStorage.toString()})(${JSON.stringify(sourceOrigin)},${JSON.stringify(MARKER)})</script>`;
}

async function sendStorage(targetOrigin: string, path: string) {
  const request = <T>(value: IDBRequest<T>) =>
    new Promise<T>((resolve, reject) => {
      value.onsuccess = () => resolve(value.result);
      value.onerror = () => reject(value.error);
    });
  const databases: StoredDatabase[] = [];
  for (const info of await indexedDB.databases()) {
    if (!info.name) continue;
    const db = await request(indexedDB.open(info.name));
    try {
      const stores = [];
      for (const name of db.objectStoreNames) {
        const transaction = db.transaction(name, "readonly");
        const store = transaction.objectStore(name);
        const [keys, values] = await Promise.all([
          request(store.getAllKeys()),
          request(store.getAll()),
        ]);
        stores.push({
          name,
          options: { keyPath: store.keyPath, autoIncrement: store.autoIncrement },
          indexes: Array.from(store.indexNames, (indexName) => {
            const index = store.index(indexName);
            return {
              name: indexName,
              keyPath: index.keyPath,
              options: { unique: index.unique, multiEntry: index.multiEntry },
            };
          }),
          keys,
          values,
        });
      }
      databases.push({ name: db.name, version: db.version, stores });
    } finally {
      db.close();
    }
  }
  const items = Object.entries(localStorage);
  if (items.length === 0 && databases.length === 0) return;
  await new Promise<void>((resolve, reject) => {
    let receiver: Window | null = null;
    const timeout = setTimeout(
      () => finish(new Error("Renderer storage import timed out")),
      30_000,
    );
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      if (error) reject(error);
      else resolve();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== targetOrigin || event.source !== receiver) return;
      if (event.data?.kind === "slk-origin-ready") {
        receiver?.postMessage(
          { kind: "slk-origin-storage", databases, localStorage: items },
          targetOrigin,
        );
      } else if (event.data?.kind === "slk-origin-complete") finish();
      else if (event.data?.kind === "slk-origin-failed")
        finish(new Error("Renderer storage import failed"));
    };
    window.addEventListener("message", onMessage);
    receiver = window.open(`${targetOrigin}${path}`);
    if (!receiver) finish(new Error("Renderer storage import window unavailable"));
  });
}

export class RendererOriginStorageError extends Schema.TaggedError<RendererOriginStorageError>()(
  "RendererOriginStorageError",
  { cause: Schema.Defect() },
) {}

function exportScript(targetOrigin: string) {
  return `(${sendStorage.toString()})(${JSON.stringify(targetOrigin)},${JSON.stringify(ORIGIN_IMPORT_PATH)})`;
}

/** Run after a main window exists, before it loads the app or opens IndexedDB. */
export const importRendererOriginStorage = Effect.fn("desktop.importRendererOriginStorage")(
  function* (isDevelopment: boolean) {
    const windows = yield* ElectronWindow;
    const sourceScheme = isDevelopment ? "slkcode-dev" : "slkcode";
    const sourceOrigin = `${sourceScheme}://app`;
    const targetOrigin = `${isDevelopment ? "t3code-dev" : "t3code"}://app`;
    const options = {
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    };
    const receiver = yield* windows.create(options, { auxiliary: true });
    const source = yield* windows
      .create(options, { auxiliary: true })
      .pipe(Effect.tapError(() => Effect.sync(() => receiver.destroy())));
    let popup: Electron.BrowserWindow | undefined;
    yield* Effect.tryPromise({
      try: async () => {
        Electron.protocol.handle(sourceScheme, (request) => {
          const url = new URL(request.url);
          return new Response(
            url.host === "app" && url.pathname === ORIGIN_IMPORT_PATH ? "<!doctype html>" : null,
            {
              status: url.host === "app" && url.pathname === ORIGIN_IMPORT_PATH ? 200 : 404,
              headers: { "content-type": "text/html" },
            },
          );
        });
        try {
          await receiver.loadURL(`${targetOrigin}${ORIGIN_IMPORT_PATH}`);
          if (await receiver.webContents.executeJavaScript(MARKER_CHECK_SCRIPT)) return;
          source.webContents.on("did-create-window", (window) => {
            popup = window;
          });
          source.webContents.setWindowOpenHandler(({ url }) =>
            url === `${targetOrigin}${ORIGIN_IMPORT_PATH}`
              ? // Electron must create the popup with the webContents belonging to
                // window.open. Reusing the marker-check window violates that contract.
                { action: "allow", overrideBrowserWindowOptions: { ...options, parent: source } }
              : { action: "deny" },
          );
          await source.loadURL(`${sourceOrigin}${ORIGIN_IMPORT_PATH}`);
          await source.webContents.executeJavaScript(exportScript(targetOrigin));
          // Also mark an empty source, without clearing any existing upstream data.
          await receiver.webContents.executeJavaScript(MARKER_COMPLETE_SCRIPT);
          await receiver.webContents.session.flushStorageData();
        } finally {
          Electron.protocol.unhandle(sourceScheme);
        }
      },
      catch: (cause) => new RendererOriginStorageError({ cause }),
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          if (!source.isDestroyed()) source.destroy();
          if (popup && !popup.isDestroyed()) popup.destroy();
          if (!receiver.isDestroyed()) receiver.destroy();
        }),
      ),
    );
  },
);
