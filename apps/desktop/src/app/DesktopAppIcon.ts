import type { AppIconVariant } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import * as Electron from "electron";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";

export const applyAppIcon = Effect.fn("desktop.appIcon.apply")(function* (variant: AppIconVariant) {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const iconPath = environment.isPackaged
    ? environment.path.join(environment.resourcesPath, "app-icons", `${variant}.png`)
    : environment.path.join(
        environment.rootDir,
        "apps/desktop/resources/app-icons",
        `${variant}.png`,
      );
  yield* Effect.sync(() => {
    const image = Electron.nativeImage.createFromPath(iconPath);
    if (image.isEmpty()) return;
    if (environment.platform === "darwin") Electron.app.dock?.setIcon(image);
    for (const window of Electron.BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.setIcon(image);
    }
  });
});
