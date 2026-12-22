#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { loadDeps } from "./engine/deps.mjs";
import { writeDrawio } from "./engine/drawio.mjs";
import { checkPage } from "./engine/check.mjs";
import { createMetrics, loadFonts } from "./engine/metrics.mjs";
import { pngFromSvg, renderPage } from "./engine/render.mjs";
import { viewToPage } from "./lib/convert.mjs";
import { cloudIcons } from "./lib/cloudicons.mjs";
import { sequenceToPage } from "./lib/sequence.mjs";
import { iconSvg, UnknownGlyph } from "./lib/icons.mjs";
import { checkNode, ensureInstalled } from "./lib/install.mjs";
import { DriftError, loadViews } from "./lib/likec4.mjs";
import { projectRoot, resolveOut, save } from "./lib/output.mjs";
import { mergeView, readLayout, routedAgain, snapshot, writeLayout } from "./lib/stability.mjs";

const assetsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets");
const say = (s = "") => process.stdout.write(`${s}\n`);
const fail = (code, msg) => { process.stderr.write(`${msg}\n`); process.exit(code); };
const real = (p) => fs.realpathSync.native(p);
const inside = (a, b) => path.relative(b, a) === "" || (!path.relative(b, a).startsWith("..") && !path.isAbsolute(path.relative(b, a)));

// The .c4 files of a model folder, relative to it; `skip` is the output folder, which is not read when it sits inside the model folder.
function c4Files(dir, skip, rel = "") {
  const found = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory() && e.name !== "node_modules" && !e.name.startsWith(".")) {
      if (!inside(real(path.join(dir, r)), skip)) found.push(...c4Files(dir, skip, r));
    } else if (e.isFile() && e.name.endsWith(".c4")) found.push(r);
  }
  return found;
}

function copyModel(from, to, skip) {
  fs.mkdirSync(to, { recursive: true });
  for (const r of c4Files(from, skip)) {
    fs.mkdirSync(path.dirname(path.join(to, r)), { recursive: true });
    fs.copyFileSync(path.join(from, r), path.join(to, r));
  }
}

async function main() {
  const t0 = Date.now(), env = process.env, cwd = process.cwd();
  let o;
  try {
    o = parseArgs({ allowPositionals: true, options: {
      out: { type: "string" }, name: { type: "string" }, view: { type: "string" }, relayout: { type: "string", multiple: true },
      save: { type: "boolean" }, force: { type: "boolean" }, install: { type: "boolean" },
    } });
  } catch (e) { fail(2, `${e.message}\nusage: zumen.mjs <model folder> [--out <dir>] [--name <name>] [--view <id>] [--relayout <view-id>|all] [--save] [--force] | --install`); }
  const { values: v, positionals } = o;

  const node = checkNode();
  if (!node.ok) fail(3, `Node ${process.versions.node} is too old: zumen needs Node 22 or later.`);
  if (node.warn) process.stderr.write(`warning: ${node.warn}\n`);

  let root;
  try { root = await ensureInstalled({ assetsDir, env }); } catch (e) { fail(e.exitCode ?? 3, `install failed: ${e.message}`); }
  if (v.install) { say(`Installed in ${root}`); return 0; }

  const modelArg = positionals[0];
  if (!modelArg || !fs.existsSync(modelArg) || !fs.statSync(modelArg).isDirectory()) fail(2, `model folder not found: ${modelArg ?? "(none given)"}`);
  const modelDir = path.resolve(cwd, modelArg);

  let deps;
  try { deps = await loadDeps(root); } catch (e) { fail(3, `the installed packages do not load (${e.message}); delete ${root} and run --install`); }
  let loaded;
  try { loaded = await loadViews(modelDir, deps); } catch (e) {
    if (e instanceof DriftError) fail(4, e.message);
    fail(2, `LikeC4 could not lay the model out: ${e.message}`);
  }
  if (loaded.errors.length) fail(2, loaded.errors.map((e) => `${e.file}:${e.line}: ${e.message}`).join("\n"));
  const views = loaded.views;
  if (!views.length) fail(2, "the model has no view of its own: add a `view` to views.c4 (LikeC4's automatic index view is not drawn).");
  const ids = views.map((x) => x.id);
  if (v.view && !ids.includes(v.view)) fail(2, `no view "${v.view}"; the views are: ${ids.join(", ")}`);
  for (const r of v.relayout ?? []) if (r !== "all" && !ids.includes(r)) fail(2, `--relayout: no view "${r}"; the views are: ${ids.join(", ")}`);

  const system = views.filter((x) => x.type !== "deployment").flatMap((x) => x.nodes).find((n) => n.kind === "softwareSystem")?.id ?? views.find((x) => x.viewOf)?.viewOf.split(".")[0] ?? path.basename(modelDir);
  const name = v.name ?? `${system.replace(/[^A-Za-z0-9._-]/g, "-")}-c4`;
  let out;
  try { out = resolveOut({ out: v.out, name, cwd, env }); } catch (e) { fail(2, e.message); }

  // The model is copied into the output folder only when it lives outside the project the diagram belongs to; in the project it stays where it is.
  const rm = real(modelDir), ro = fs.existsSync(out) ? real(out) : null;
  const rootOf = (p) => projectRoot(p);
  const keep = rootOf(rm) && rootOf(rm) === rootOf(real(cwd));
  const copies = !keep && !(ro && inside(rm, ro)) && !(rootOf(rm) && rootOf(rm) === rootOf(ro ?? path.dirname(path.resolve(out))));
  // an existing out folder with a model/ of other files belongs to another diagram: a run must not wipe it
  const held = path.join(out, "model");
  if (!v.force && ro && fs.existsSync(held) && !inside(rm, ro) && rm !== real(held)) {
    const mine = new Set(c4Files(modelDir, ro));
    const lost = fs.readdirSync(held, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory())
      .map((e) => path.relative(held, path.join(e.parentPath ?? e.path, e.name)))
      .filter((f) => !mine.has(f) || !fs.readFileSync(path.join(modelDir, f)).equals(fs.readFileSync(path.join(held, f))));
    if (lost.length) fail(2, `${out} holds a different diagram: its model/ has ${lost.join(", ")}, which this model lacks or holds differently. Pass --force to replace it, or use another --name.`);
  }

  const fonts = loadFonts(assetsDir, deps.fontkit);
  const metrics = createMetrics(fonts);
  const opts = { metrics, icons: (n) => iconSvg(n, deps.lucideDir), cloud: cloudIcons(deps.iconsDir) };
  const saved = readLayout(out);
  if (saved.notice) say(`Note: ${saved.notice}`);

  const pages = [], snaps = {}, viewsDir = path.join(out, "views");
  let problems = 0;
  fs.mkdirSync(viewsDir, { recursive: true });
  // pictures of a view the model no longer has: only files of the names this run writes
  for (const f of fs.readdirSync(viewsDir)) {
    const m = /^(.+)-(?:light|dark)\.(?:png|svg)$/.exec(f);
    if (m && !ids.includes(m[1])) fs.rmSync(path.join(viewsDir, f), { force: true });
  }
  for (const fresh of views) {
    const drawn = !v.view || v.view === fresh.id;
    const relaid = v.relayout?.includes("all") || v.relayout?.includes(fresh.id);
    const seq = fresh.variant === "sequence"; // its rows are recomputed: nothing of it is merged or saved
    const m = relaid || seq ? { view: fresh, moved: [], notice: null } : mergeView(fresh, saved.views[fresh.id]);
    if (m.notice) say(`Note: ${m.notice}`);
    let page;
    try { page = seq ? sequenceToPage(m.view, opts) : viewToPage(m.view, opts); } catch (e) { fail(e instanceof UnknownGlyph ? 2 : e.exitCode ?? 3, e instanceof UnknownGlyph ? e.message : e.stack ?? String(e)); }
    pages.push(page);
    if (!seq) snaps[fresh.id] = snapshot(m.view, page);
    if (!drawn) continue;
    const found = [...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })];
    problems += found.length;
    const desc = `${fresh.title}: ${fresh.nodes.map((n) => n.title).join(", ")}.`;
    const files = [];
    for (const theme of ["light", "dark"]) {
      const base = path.join(viewsDir, `${fresh.id}-${theme}`);
      fs.writeFileSync(`${base}.svg`, renderPage(page, { theme, fonts, mode: "svg", title: fresh.title, desc }));
      fs.writeFileSync(`${base}.png`, pngFromSvg(renderPage(page, { theme, fonts, mode: "png", title: fresh.title, desc }), deps.Resvg));
      files.push(`${base}.png`);
    }
    say(`${fresh.id} (${fresh.title}): ${found.length ? `${found.length} problem${found.length > 1 ? "s" : ""}` : "clean"}`);
    for (const p of found) say(`  problem: ${p}`);
    for (const x of m.moved) say(`  moved: ${x.id} (${x.reason})`);
    const again = relaid || seq || m.notice ? [] : routedAgain(fresh, saved.views[fresh.id], snaps[fresh.id]);
    if (again.length) say(`  routed again: ${again.join(", ")}`);
    for (const f of files) say(`  ${f}`);
  }

  fs.writeFileSync(path.join(out, `${name}.drawio`), writeDrawio(pages));
  const target = path.join(out, "model");
  if (copies) {
    fs.rmSync(target, { recursive: true, force: true });
    copyModel(modelDir, target, real(out));
  }

  writeLayout(out, snaps);
  let final = out;
  if (v.save) {
    try { final = save(out, { name, cwd, env, force: v.force }); } catch (e) { fail(e.exitCode ?? 3, e.message); }
  }
  say(`Output folder: ${final}`);
  say(`Run time: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return problems ? 1 : 0;
}

main().then((c) => process.exit(c), (e) => fail(e.exitCode ?? 3, e.stack ?? String(e)));
