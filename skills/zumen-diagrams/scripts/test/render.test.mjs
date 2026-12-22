import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { loadDeps } from "../engine/deps.mjs";
import { loadFonts } from "../engine/metrics.mjs";
import { parseDrawio, parseStyle } from "../engine/drawio.mjs";
import { renderPage, pngFromSvg, jumpPlan, UnsupportedStyle } from "../engine/render.mjs";
import { cachedRoot, SKIP } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const golden = (f) => path.join(import.meta.dirname, "golden", f);
const PAGES = [["shop", 1], ["shop", 2], ["roadmap", 1], ["jump", 1]];
const timings = [];

const setup = async () => {
  const root = cachedRoot();
  const deps = await loadDeps(root);
  const require = createRequire(path.join(root, "package.json"));
  const pixelmatch = (await import(pathToFileURL(require.resolve("pixelmatch")).href)).default;
  return { deps, fonts: loadFonts(assetsDir, deps.fontkit), pixelmatch, PNG: require("pngjs").PNG };
};
const pageOf = (name, n) => parseDrawio(fs.readFileSync(golden(`${name}.drawio`), "utf8"))[n - 1];

// Per cell (matched by data-cell-id): box, text baseline, edge path and label box, as in the spike's geocmp.
const read = (f) => fs.readFileSync(f, "utf8").replace(/base64,[A-Za-z0-9+/=]+/g, "B64");
const attrsOf = (s) => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map((y) => [y[1], y[2]]));
const nums = (d) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((x) => +x[0]);
function cellsOf(svg) {
  const idx = [...svg.matchAll(/<g data-cell-id="([^"]+)">/g)].map((m) => [m[1], m.index, m.index + m[0].length]);
  const out = {};
  idx.forEach(([id, , st], i) => {
    if (id === "0" || id === "1") return;
    const g = svg.slice(st, idx[i + 1] ? idx[i + 1][1] : svg.length);
    out[id] = {
      rects: [...g.matchAll(/<rect ([^>]*)>/g)].map((x) => attrsOf(x[1])),
      texts: [...g.matchAll(/<text x="([^"]*)" y="([^"]*)">([^<]*)<\/text>/g)].map((x) => ({ x: +x[1], y: +x[2], t: x[3] })),
      paths: [...g.matchAll(/<path d="([^"]*)"/g)].map((x) => x[1]),
    };
  });
  return out;
}
function compare(refFile, mine) {
  const R = cellsOf(read(refFile)), M = cellsOf(mine);
  const [, dx, dy] = mine.match(/<g transform="translate\(([-\d.]+),([-\d.]+)\)">/).map(Number);
  const res = { box: 0, text: 0, path: 0, label: 0, n: 0, bad: [], missing: [] };
  const note = (id, kind, d, info) => { res[kind] = Math.max(res[kind], d); if (d > 1.5) res.bad.push(`${id} ${kind} ${d.toFixed(2)} ${info}`); };
  const shift = (v, i) => v + (i % 2 ? dy : dx);
  const pathDiff = (a, b) => (a.length !== b.length ? Infinity : Math.max(0, ...a.map((v, i) => Math.abs(v - shift(b[i], i)))));
  const rectDiff = (a, b) => Math.max(...["x", "y", "width", "height"].map((k) => Math.abs(+a[k] - (+b[k] + (k === "x" ? dx : k === "y" ? dy : 0)))));
  for (const [id, r] of Object.entries(R)) {
    const m = M[id];
    if (!m) { res.missing.push(id); continue; }
    res.n++;
    const isEdge = r.paths.length > 0 && r.rects.every((x) => x["stroke-width"] === "0");
    if (!isEdge && r.rects[0] && m.rects[0]) note(id, "box", rectDiff(r.rects[0], m.rects[0]), id);
    if (r.texts.length !== m.texts.length) res.bad.push(`${id} text-count ${r.texts.length} vs ${m.texts.length}`);
    r.texts.forEach((t, i) => {
      const u = m.texts[i];
      if (u) note(id, "text", Math.max(Math.abs(t.x - (u.x + dx)), Math.abs(t.y - (u.y + dy))), `"${t.t}"`);
    });
    if (isEdge) {
      note(id, "path", pathDiff(nums(r.paths[0]), nums(m.paths[0] ?? "")), `${r.paths[0]} | ${m.paths[0]}`);
      if (r.rects[0] && m.rects[0]) note(id, "label", rectDiff(r.rects[0], m.rects[0]), id);
      if (r.paths[1]) note(id, "path", pathDiff(nums(r.paths[1]), nums(m.paths[1] ?? "")), `head ${r.paths[1]} | ${m.paths[1]}`);
    } else if (r.paths.length && m.paths.length) note(id, "path", pathDiff(nums(r.paths[0]), nums(m.paths[0])), `${r.paths[0]} | ${m.paths[0]}`);
  }
  return res;
}

for (const [name, n] of PAGES) {
  test(`${name} p${n}: geometry within 1.5 px of draw.io`, async (t) => {
    if (!cachedRoot()) return t.skip(SKIP);
    const { fonts } = await setup();
    const svg = renderPage(pageOf(name, n), { theme: "light", fonts, mode: "svg", title: "t", desc: "d" });
    const r = compare(golden(`${name}-p${n}.drawio.svg`), svg);
    console.log(`${name} p${n}: cells ${r.n} max px box ${r.box.toFixed(2)} text ${r.text.toFixed(2)} path ${r.path.toFixed(2)} label ${r.label.toFixed(2)}`);
    assert.deepEqual(r.missing, []);
    assert.deepEqual(r.bad, []);
  });

  test(`${name} p${n}: light PNG within 0.2 % of the reference`, async (t) => {
    if (!cachedRoot()) return t.skip(SKIP);
    const { deps, fonts, pixelmatch, PNG } = await setup();
    const t0 = performance.now();
    const mine = PNG.sync.read(pngFromSvg(renderPage(pageOf(name, n), { theme: "light", fonts, mode: "png", title: "t", desc: "d" }), deps.Resvg, 2));
    timings.push([`${name} p${n}`, performance.now() - t0]);
    const ref = PNG.sync.read(fs.readFileSync(golden(`${name}-p${n}-light.png`)));
    const w = Math.max(ref.width, mine.width), h = Math.max(ref.height, mine.height);
    const pad = (P) => { const o = new PNG({ width: w, height: h }); o.data.fill(255); PNG.bitblt(P, o, 0, 0, P.width, P.height, 0, 0); return o; };
    const bad = pixelmatch(pad(ref).data, pad(mine).data, null, w, h, { threshold: 0.1, includeAA: false });
    console.log(`${name} p${n}: ref ${ref.width}x${ref.height} mine ${mine.width}x${mine.height} differs ${((100 * bad) / (w * h)).toFixed(3)} %`);
    assert.ok((100 * bad) / (w * h) <= 0.2);
  });
}

test("timing: renderPage + pngFromSvg on the shop container page", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps, fonts } = await setup();
  const page = pageOf("shop", 2);
  const run = () => pngFromSvg(renderPage(page, { theme: "light", fonts, mode: "png", title: "t", desc: "d" }), deps.Resvg, 2);
  run();
  const t0 = performance.now();
  run();
  const ms = performance.now() - t0;
  console.log(`warm renderPage + pngFromSvg: ${ms.toFixed(0)} ms`);
  // measured warm: about 390 ms on the maintainer machine alone; the bound is 3x that, so a loaded machine (the whole suite in parallel) still passes
  assert.ok(ms < 1200, `${ms} ms`);
});

test("a style outside the subset throws UnsupportedStyle", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const page = pageOf("shop", 1);
  const cell = page.cells.find((c) => c.kind === "vertex");
  cell.style.shape = "cloud";
  assert.throws(() => renderPage(page, { theme: "light", fonts, mode: "svg", title: "t", desc: "d" }),
    (e) => e instanceof UnsupportedStyle && e.key === "shape" && e.cellId === cell.id);
});

test("title, desc, dark page fill", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const o = { fonts, mode: "svg", title: "Shop <context>", desc: "Who uses the shop" };
  const light = renderPage(pageOf("shop", 1), { ...o, theme: "light" });
  assert.match(light, /<title>Shop &lt;context&gt;<\/title>/);
  assert.match(light, /<desc>Who uses the shop<\/desc>/);
  const dark = renderPage(pageOf("shop", 1), { ...o, theme: "dark" });
  assert.ok(dark.includes("#000000"));
  assert.ok(!dark.includes("light-dark("));
});

// ---- synthetic pages: no draw.io needed ------------------------------------------------------------------------------
const V = (id, x, y, w, h, extra = {}) => ({ id, parent: "1", kind: "vertex", value: "", style: { fillColor: "#ffffff", strokeColor: "#000000" }, geo: { x, y, width: w, height: h }, ...extra });
const E = (id, style, geo, extra = {}) => ({ id, parent: "1", kind: "edge", value: "", style: { endArrow: "none", ...style }, geo: { x: 0, y: 0, width: 0, height: 0, relative: true, ...geo }, ...extra });
const svgOf = (cells, fonts) => renderPage({ id: "p", name: "p", cells }, { theme: "light", fonts, mode: "svg", title: "t", desc: "d" });
const groupOf = (svg, id) => svg.split(`<g data-cell-id="${id}">`)[1].split('<g data-cell-id="')[0];

test("a child vertex and the waypoints of an edge inside a parent are shifted by the parent's origin", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const svg = svgOf([
    V("p", 100, 50, 200, 100),
    V("c", 10, 20, 40, 20, { parent: "p" }),
    E("e", {}, { sourcePoint: [0, 0], points: [[10, 0]], targetPoint: [30, 0] }, { parent: "p" }),
  ], fonts);
  assert.match(groupOf(svg, "c"), /<rect x="110" y="70" width="40" height="20"/);
  assert.match(groupOf(svg, "e"), /d="M 100 50 L 110 50 L 128\.88 50"/); // the tip stops 1.12 x strokeWidth short
});

test("a label offset moves the label by exactly the offset", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const label = (offset) => groupOf(svgOf([
    E("e", { fontSize: "11", fontFamily: "Instrument Sans" }, { sourcePoint: [0, 0], targetPoint: [200, 0], width: 30, height: 14, offset }, { value: "x" }),
  ], fonts), "e").match(/<text x="([-\d.]+)" y="([-\d.]+)">/).slice(1).map(Number);
  const [x0, y0] = label(undefined), [x1, y1] = label([7, -5]);
  assert.ok(Math.abs(x1 - x0 - 7) < 0.01 && Math.abs(y1 - y0 + 5) < 0.01);
});

test("an edge without edgeStyle is a straight polyline through its points", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const svg = svgOf([V("a", 0, 0, 100, 40), V("b", 200, 100, 100, 40), E("e", {}, { points: [[150, 20]] }, { source: "a", target: "b" })], fonts);
  assert.match(groupOf(svg, "e"), /d="M 100 20 L 150 20 L /);
});

test("a free-standing edge is drawn from its points; an unknown source or target throws", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const svg = svgOf([E("e", { endArrow: "block", endSize: "5" }, { sourcePoint: [10, 20], targetPoint: [38, 20] })], fonts);
  assert.match(groupOf(svg, "e"), /<path d="M 10 20 L /);
  assert.throws(() => svgOf([V("a", 0, 0, 10, 10), E("e", {}, {}, { source: "a", target: "missing" })], fonts), /names no vertex/);
});

test("an accepted key with a value the renderer does not draw throws UnsupportedStyle", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const bad = (cells) => assert.throws(() => svgOf(cells, fonts), (e) => e instanceof UnsupportedStyle);
  bad([V("a", 0, 0, 10, 10), V("b", 50, 0, 10, 10), E("e", { endArrow: "block", endFill: "0" }, {}, { source: "a", target: "b" })]);
  bad([V("a", 0, 0, 10, 10, { style: { align: "justify" } })]);
  bad([V("a", 0, 0, 10, 10, { style: { direction: "south" } })]);
});

test("jumpStyle accepts arc at jumpSize 10 only", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const make = (extra) => { const p = pageOf("jump", 1); p.cells.find((c) => c.id === "e1").style = { ...p.cells.find((c) => c.id === "e1").style, ...extra }; return p; };
  const draw = (p) => renderPage(p, { theme: "light", fonts, mode: "svg", title: "t", desc: "d" });
  draw(make({}));
  assert.throws(() => draw(make({ jumpSize: "6" })), UnsupportedStyle);
  assert.throws(() => draw(make({ jumpStyle: "gap" })), UnsupportedStyle);
});

test("two crossings closer than an arc leave the second without one", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { fonts } = await setup();
  const free = (id, x0, y0, x1, y1, extra) => ({ id, parent: "1", kind: "edge", value: "", style: parseStyle(`endArrow=none;strokeColor=#000000;${extra}`), geo: { x: 0, y: 0, width: 0, height: 0, relative: true, sourcePoint: [x0, y0], targetPoint: [x1, y1] } });
  const page = (gap) => ({ id: "p", name: "p", cells: [free("v1", 100, 0, 100, 100, ""), free("v2", 100 + gap, 0, 100 + gap, 100, ""), free("h", 0, 50, 300, 50, "jumpStyle=arc;jumpSize=10;")] });
  const arcs = (gap) => (renderPage(page(gap), { theme: "light", fonts, mode: "svg", title: "t", desc: "d" }).match(/<g data-cell-id="h">.*?<\/g>/)[0].match(/ C /g) ?? []).length;
  assert.equal(arcs(30), 2);
  assert.equal(arcs(8), 1); // 8 px apart: the second would overlap the first
  const plan = jumpPlan([{ x: 0, y: 50 }, { x: 300, y: 50 }], { jumpStyle: "arc", endArrow: "none" }, [[{ x: 100, y: 0 }, { x: 100, y: 100 }], [{ x: 108, y: 0 }, { x: 108, y: 100 }]]).flat();
  assert.deepEqual(plan.map((h) => h.drawn), [true, false]);
});

test("a cell id with a double quote (a group titled with quotes) still renders", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps, fonts } = await setup();
  const page = pageOf("shop", 2);
  page.cells.find((c) => c.kind === "vertex").id = '@group:The "core" zone';
  const svg = renderPage(page, { theme: "light", fonts, mode: "png", title: "t", desc: "d" });
  assert.ok(svg.includes('data-cell-id="@group:The &quot;core&quot; zone"'));
  assert.doesNotThrow(() => pngFromSvg(svg, deps.Resvg, 1));
});
