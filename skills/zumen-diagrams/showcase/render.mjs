// Renders the pictures of the README: the pages of a .drawio the skill wrote, without the eyebrow, the heading and the
// legend the run adds, cropped to what is left. Usage: node showcase/render.mjs <file.drawio> <out folder> [page id...]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDeps } from "../scripts/engine/deps.mjs";
import { parseDrawio } from "../scripts/engine/drawio.mjs";
import { loadFonts } from "../scripts/engine/metrics.mjs";
import { renderPage } from "../scripts/engine/render.mjs";
import { ensureInstalled } from "../scripts/lib/install.mjs";

const assetsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets");
const [file, out, ...only] = process.argv.slice(2);
if (!file || !out) { console.error("usage: node showcase/render.mjs <file.drawio> <out folder> [page id...]"); process.exit(2); }

const deps = await loadDeps(await ensureInstalled({ assetsDir, env: process.env }));
const fonts = loadFonts(assetsDir, deps.fontkit);
const dropped = (c) => ["eyebrow", "heading", "page"].includes(c.id) || c.id.startsWith("legend:");
fs.mkdirSync(out, { recursive: true });
for (const page of parseDrawio(fs.readFileSync(file, "utf8"))) {
  if (only.length && !only.includes(page.id)) continue;
  page.cells = page.cells.filter((c) => !dropped(c)); // the page's own rectangle goes too: the render paints the background
  for (const theme of ["light", "dark"]) {
    fs.writeFileSync(path.join(out, `${page.id}-${theme}.svg`), renderPage(page, { theme, fonts, mode: "svg", title: page.name, desc: page.name }));
  }
  console.log(page.id);
}
