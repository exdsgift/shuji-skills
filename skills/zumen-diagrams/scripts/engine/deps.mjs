import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

let wasmReady;

// Dependencies live in the install cache, so they load from there, not from this folder.
export async function loadDeps(root, { loadNative } = {}) {
  const require = createRequire(path.join(root, "package.json"));
  const imp = async (name) => import(pathToFileURL(require.resolve(name)).href);
  const { LikeC4 } = await imp("likec4");
  const fk = await imp("fontkit");
  const fontkit = fk.default ?? fk;
  let Resvg;
  try {
    Resvg = (loadNative ? loadNative() : require("@resvg/resvg-js")).Resvg;
  } catch {
    const dir = path.dirname(require.resolve("@resvg/resvg-wasm"));
    const wasm = await import(pathToFileURL(path.join(dir, "index.mjs")).href);
    const bytes = fs.readFileSync(path.join(dir, "index_bg.wasm"));
    wasmReady ??= wasm.initWasm(bytes); // initWasm throws when called twice
    await wasmReady;
    Resvg = wasm.Resvg;
  }
  const lucideDir = path.join(path.dirname(require.resolve("lucide-static/package.json")), "icons");
  const iconsDir = path.dirname(require.resolve("@likec4/icons")); // the providers' icons, read from the install, never copied
  return { LikeC4, fontkit, Resvg, lucideDir, iconsDir };
}
