import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { checkPage } from "../engine/check.mjs";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { viewToPage } from "../lib/convert.mjs";
import { iconSvg } from "../lib/icons.mjs";
import { loadViews, normalize } from "../lib/likec4.mjs";
import { mergeView, snapshot } from "../lib/stability.mjs";
import { cachedRoot, SKIP } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const fixture = path.join(import.meta.dirname, "fixtures", "shop-open");
const ld = (l, d) => `light-dark(${l},${d})`;

let ctx;
const setup = async () => {
  if (ctx) return ctx;
  const deps = await loadDeps(cachedRoot());
  const metrics = createMetrics(loadFonts(assetsDir, deps.fontkit));
  const opts = { metrics, icons: (n) => iconSvg(n, deps.lucideDir) };
  const r = await loadViews(fixture, deps);
  assert.deepEqual(r.errors, []);
  return (ctx = { deps, metrics, views: r.views, convert: (v) => viewToPage(v, opts) });
};
const need = (page, id) => { const c = page.cells.find((c) => c.id === id); assert.ok(c, `no cell ${id}`); return c; };
const problemsOf = (page, metrics) => [...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })];
const glyphOf = (c) => Buffer.from(c.style.image.split(",")[1], "base64").toString();

test("custom kinds: their own tile colour, glyph, type line and legend entry; a bare kind falls back", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps, metrics, views, convert } = await setup();
  const page = convert(views.find((v) => v.id === "kinds"));
  const white = (name) => iconSvg(name, deps.lucideDir).replaceAll("currentColor", "#FFFFFF");

  // mlModel: green (a LikeC4 colour), brain; pipeline: pink (declared in kinds.c4), workflow
  assert.equal(need(page, "n:shop.recommender:tile").style.fillColor, ld("#34C759", "#30D158"));
  assert.equal(glyphOf(need(page, "n:shop.recommender:glyph")), white("brain"));
  assert.equal(need(page, "n:shop.recommender:type").value, "[ML Model: PyTorch]");
  assert.equal(need(page, "n:shop.export:tile").style.fillColor, ld("#FF2D55", "#FF375F"));
  assert.equal(glyphOf(need(page, "n:shop.export:glyph")), white("workflow"));
  assert.equal(need(page, "n:shop.export:type").value, "[Data Pipeline: Airflow]");

  // a kind declared with nothing of its own: the container's blue and glyph, named by its id
  assert.equal(need(page, "n:shop.banner:tile").style.fillColor, ld("#007AFF", "#0A84FF"));
  assert.equal(glyphOf(need(page, "n:shop.banner:glyph")), white("server"));
  assert.equal(need(page, "n:shop.banner:type").value, "[Widget: Preact]");

  // the legend names every kind, in the kind's colour, even two kinds that share one
  const legend = (kind) => [need(page, `legend:${kind}:tile`).style.fillColor, need(page, `legend:${kind}:text`).value];
  assert.deepEqual(legend("mlModel"), [ld("#34C759", "#30D158"), "ML Model"]);
  assert.deepEqual(legend("pipeline"), [ld("#FF2D55", "#FF375F"), "Data Pipeline"]);
  assert.deepEqual(legend("widget"), [ld("#007AFF", "#0A84FF"), "Widget"]);
  assert.deepEqual(legend("container"), [ld("#007AFF", "#0A84FF"), "Container"]);

  // cards keep the fixed size
  for (const id of ["shop.recommender", "shop.export", "shop.banner"]) assert.equal(need(page, `n:${id}`).geo.width, 240);
  assert.deepEqual(problemsOf(page, metrics), []);
});

test("view groups: dashed compartments headed TITLE · GROUP, nested ones outlined, check clean", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, views, convert } = await setup();
  const view = views.find((v) => v.id === "zones"), page = convert(view);
  // a group's id is its title, so adding or reordering groups does not hand one group's saved box to another
  assert.deepEqual(view.nodes.filter((n) => n.kind === "@group").map((n) => [n.id, n.parent]),
    [["@group:Public", null], ["@group:Private", null], ["@group:Data", "@group:Private"]]);
  assert.equal(view.nodes.find((n) => n.id === "shop.db").parent, "@group:Data");
  for (const [id, title] of [["Public", "PUBLIC · GROUP"], ["Private", "PRIVATE · GROUP"], ["Data", "DATA · GROUP"]]) {
    const c = need(page, `n:@group:${id}`);
    assert.equal(c.style.dashed, "1", id);
    assert.equal(c.style.dashPattern, "6 4", id);
    assert.equal(need(page, `n:@group:${id}:title`).value, title);
  }
  assert.equal(need(page, "n:@group:Public").style.fillColor, ld("#F2F2F7", "#1C1C1E"));
  assert.equal(need(page, "n:@group:Data").style.fillColor, "none"); // a group inside a group is outlined
  assert.ok(!page.legendKinds.includes("@group"), "a group is not a kind in the legend");
  assert.deepEqual(problemsOf(page, metrics), []);
});

test("view groups: a re-run keeps every box, groups included", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { views, convert } = await setup();
  const view = views.find((v) => v.id === "zones"), saved = snapshot(view, convert(view));
  assert.ok(saved.nodes["@group:Private"], "group boxes are saved");
  const { view: again, moved } = mergeView(structuredClone(view), saved);
  assert.deepEqual(moved, []);
  assert.deepEqual(snapshot(again, convert(again)).nodes, saved.nodes);
});

test("normalize: groups are keyed by title, a repeated title numbered, and an empty group is a compartment", () => {
  const n = (id, extra) => ({ id, x: 0, y: 0, width: 240, height: 135, children: [], ...extra });
  const raw = { id: "v", _type: "element", nodes: [n("@gr1", { kind: "@group", title: "Zone", children: ["a"] }), n("a", { kind: "container", parent: "@gr1" }),
    n("@gr2", { kind: "@group", title: "Zone" })], edges: [] };
  const v = normalize(raw);
  assert.deepEqual(v.nodes.map((x) => [x.id, x.parent, x.compound]), [["@group:Zone", null, true], ["a", "@group:Zone", false], ["@group:Zone#2", null, true]]);
});

test("a view one card wide keeps a long title on the page: the heading's box and the page grow to it", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, views, convert } = await setup();
  const page = convert(views.find((v) => v.id === "impact")), h = need(page, "heading");
  assert.ok(h.geo.width >= metrics.width(h.value, { size: 24, bold: true }), "the heading fits its box");
  assert.ok(need(page, "page").geo.width >= h.geo.x + h.geo.width, "the page holds the heading");
  assert.deepEqual(problemsOf(page, metrics), []);
});
