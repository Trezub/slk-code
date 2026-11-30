import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import sharp from "sharp";
import { encodePngIco } from "./lib/icon-export.ts";

const root = NodePath.resolve(import.meta.dirname, "..");
const assets = NodePath.resolve(root, "assets/slk");
const check = process.argv.includes("--check");
const source = await NodeFSP.readFile(NodePath.resolve(assets, "variants/graphite/source.png"));
const mark = await NodeFSP.readFile(NodePath.resolve(assets, "mark.svg"));

async function output(path, bytes) {
  if (check) {
    if (!(await NodeFSP.readFile(path)).equals(bytes)) {
      throw new Error(`Generated asset differs: ${path}`);
    }
    return;
  }
  await NodeFSP.mkdir(NodePath.dirname(path), { recursive: true });
  await NodeFSP.writeFile(path, bytes);
}

const iconPng = (size) => sharp(source).resize(size, size).png().toBuffer();
for (const size of [16, 32, 64, 128, 180, 192, 256, 512, 1024]) {
  await output(NodePath.resolve(assets, `icon-${size}.png`), await iconPng(size));
}

const ico = encodePngIco(
  await Promise.all(
    [16, 24, 32, 48, 64, 128, 256].map(async (size) => ({
      size,
      contents: await iconPng(size),
    })),
  ),
);
await output(NodePath.resolve(assets, "icon.ico"), ico);
await output(NodePath.resolve(assets, "app-icon.icon/Assets/mark.svg"), mark);
for (const variant of ["graphite", "blue", "pearl"]) {
  const input = await NodeFSP.readFile(NodePath.resolve(assets, `variants/${variant}/source.png`));
  for (const size of [32, 128, 512]) {
    await output(
      NodePath.resolve(root, `apps/web/public/app-icons/${variant}-${size}.png`),
      await sharp(input).resize(size, size).png().toBuffer(),
    );
  }
  await output(
    NodePath.resolve(root, `apps/desktop/resources/app-icons/${variant}.png`),
    await sharp(input).resize(512, 512).png().toBuffer(),
  );
}
const webIcons = [
  ["favicon-16x16.png", 16],
  ["favicon-32x32.png", 32],
  ["apple-touch-icon.png", 180],
  ["icon-192x192.png", 192],
  ["icon-512x512.png", 512],
];
for (const [name, size] of webIcons) {
  await output(NodePath.resolve(root, "apps/web/public", name), await iconPng(size));
}
await output(NodePath.resolve(root, "apps/web/public/favicon.ico"), ico);

console.log(check ? "SLK Code icons are current." : "Exported SLK Code icons.");
