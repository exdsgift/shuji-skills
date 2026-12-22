import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { checkPage } from "../engine/check.mjs";
import { pageBoxes, route as drawn } from "../engine/render.mjs";
import { iconSvg } from "../lib/icons.mjs";
import { viewToPage } from "../lib/convert.mjs";
import { cachedRoot, SKIP } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const views = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "fixtures/shop.views.json"), "utf8"));
const view = (id) => structuredClone(views.find((v) => v.id === id));
const ld = (l, d) => `light-dark(${l},${d})`;

const setup = async () => {
  const deps = await loadDeps(cachedRoot());
  const metrics = createMetrics(loadFonts(assetsDir, deps.fontkit));
  const opts = { metrics, icons: (n) => iconSvg(n, deps.lucideDir) };
  const convert = (v) => viewToPage(v, opts);
  return { deps, metrics, convert };
};
const cell = (page, id) => page.cells.find((c) => c.id === id);
const need = (page, id) => { const c = cell(page, id); assert.ok(c, `no cell ${id}`); return c; };

test("containers view: card size, offsets and colours", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, convert } = await setup();
  const v = view("containers"), page = convert(v);
  const leaves = v.nodes.filter((n) => !n.compound);
  const L = Math.max(...leaves.map((n) => metrics.wrap(n.description ?? "", 212, { size: 12 }).length));
  const H = 58 + 17 * L + 12, first = leaves[0];
  const shift = need(page, `n:${first.id}`).geo.y + H / 2 - (first.y + first.h / 2);
  for (const n of leaves) {
    const c = need(page, `n:${n.id}`);
    assert.equal(c.geo.width, 240); assert.equal(c.geo.height, H);
    const at = (id, dx, dy, w, h) => { const p = need(page, `n:${n.id}:${id}`).geo; assert.deepEqual([p.x - c.geo.x, p.y - c.geo.y, ...(w ? [p.width, p.height] : [])], w ? [dx, dy, w, h] : [dx, dy], `${n.id} ${id}`); };
    at("tile", 14, 14, 32, 32); at("title", 56, 12); at("type", 56, 32); at("d0", 14, 58);
    assert.equal(need(page, `n:${n.id}:title`).value, n.title);
    const lines = metrics.wrap(n.description, 212, { size: 12 });
    lines.forEach((l, i) => { assert.equal(need(page, `n:${n.id}:d${i}`).value, l); assert.equal(cell(page, `n:${n.id}:d${i}`).geo.y - c.geo.y, 58 + 17 * i); });
    assert.equal(cell(page, `n:${n.id}:d${lines.length}`), undefined);
    assert.equal(c.style.html, undefined);
    assert.equal(need(page, `n:${n.id}:title`).style.html, "0");
    assert.ok(Math.abs(c.geo.y + H / 2 - (n.y + n.h / 2) - shift) <= 0.5, `${n.id} centred in its box`);
  }
  assert.equal(need(page, "n:shop.db:tile").style.fillColor, ld("#30B0C7", "#40C8E0"));
  assert.equal(need(page, "n:payments:tile").style.fillColor, ld("#8E8E93", "#8E8E93"));
  assert.equal(need(page, "n:customer:tile").style.fillColor, ld("#5856D6", "#5E5CE6"));
  assert.equal(need(page, "n:shop.api:tile").style.fillColor, ld("#007AFF", "#0A84FF"));
  assert.equal(need(page, "n:shop.api:type").value, "[Container: Node.js]");
  assert.equal(need(page, "n:customer:type").value, "[Person]");
  assert.equal(need(page, "n:shop.api:glyph").style.shape, "image");
});

test("boundary and eyebrow", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const page = convert(view("containers"));
  assert.equal(need(page, "n:shop:title").value, "WEB SHOP · SOFTWARE SYSTEM");
  const box = need(page, "n:shop");
  assert.equal(box.style.fillColor, ld("#F2F2F7", "#1C1C1E")); assert.equal(box.style.strokeColor, "none");
  assert.equal(need(page, "eyebrow").value, "C4 · CONTAINERS");
  assert.equal(need(page, "heading").value, "Web Shop: Containers");
  const named = view("containers"); named.title = "Web Shop: containers";
  assert.equal(need(convert(named), "heading").value, "Web Shop: containers", "a title that names the system already shows it once");
  const longer = view("containers"); longer.nodes.find((n) => n.id === longer.viewOf).title = "Shop"; longer.title = "Shopping flow";
  assert.equal(need(convert(longer), "heading").value, "Shop: Shopping flow", "a title that only starts with the system's letters names it again");
  assert.equal(need(convert(view("context")), "eyebrow").value, "C4 · SYSTEM CONTEXT");
  const comp = view("containers"); comp.viewOf = "shop.api"; comp.nodes.find((n) => n.id === "shop.api").compound = true;
  assert.equal(need(convert(comp), "eyebrow").value, "C4 · COMPONENTS");
});

test("every edge is pinned inside 0.15..0.85 and carries its corners", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const v = view("containers"), page = convert(v);
  const edges = page.cells.filter((c) => c.kind === "edge" && c.source);
  assert.equal(edges.length, v.edges.length);
  const along = (x, y) => { const [a, b] = [x, y].map(Number); return ((a === 0 || a === 1) && b >= 0.15 && b <= 0.85) || ((b === 0 || b === 1) && a >= 0.15 && a <= 0.85); };
  for (const e of edges) {
    const s = e.style;
    assert.ok(along(s.exitX, s.exitY), `${e.id} exit ${s.exitX},${s.exitY}`);
    assert.ok(along(s.entryX, s.entryY), `${e.id} entry ${s.entryX},${s.entryY}`);
    assert.equal(s.edgeStyle, "orthogonalEdgeStyle");
  }
  const byLabel = (l) => edges.find((e) => e.value.startsWith(l));
  assert.equal(byLabel("Browses and orders").geo.points, undefined);
  assert.ok(byLabel("Reads and writes").geo.points.length >= 1);
  assert.equal(byLabel("Reads and writes").value, "Reads and writes\n[SQL]");
});

test("no arrow runs through a card that is not one of its ends", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const page = convert(view("containers"));
  const { vs, origin } = pageBoxes(page);
  const cards = page.cells.filter((c) => /^n:[^:]+$/.test(c.id) && c.id !== "n:shop");
  for (const e of page.cells.filter((c) => c.kind === "edge" && c.source)) {
    const pts = drawn(e, vs, origin(e));
    for (const c of cards) {
      if (c.id === e.source || c.id === e.target) continue;
      const b = vs.get(c.id);
      pts.slice(1).forEach((q, i) => { const p = pts[i];
        const hit = Math.min(p.x, q.x) < b.x + b.w - 1 && Math.max(p.x, q.x) > b.x + 1 && Math.min(p.y, q.y) < b.y + b.h - 1 && Math.max(p.y, q.y) > b.y + 1;
        assert.ok(!hit, `${e.value.split("\n")[0]} crosses ${c.id}`); });
    }
  }
});

test("legend: the kinds present, then the relationship", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, convert } = await setup();
  const page = convert(view("containers"));
  const texts = page.cells.filter((c) => c.id.startsWith("legend:") && c.id.endsWith(":text"));
  assert.deepEqual(texts.map((c) => c.value), ["Person", "Container", "External System", "Database", "Queue", "Relationship [technology]"]);
  for (const c of texts) assert.ok(c.geo.width >= metrics.width(c.value, { size: 12 }), `${c.value} fits its box`);
  assert.deepEqual(page.legendKinds, ["person", "container", "externalSystem", "database", "queue"]);
  const sample = need(page, "legend:arrow");
  assert.ok(sample.geo.sourcePoint && sample.geo.targetPoint && !sample.source && !sample.target);
  assert.deepEqual(convert(view("context")).cells.filter((c) => c.id.endsWith(":text") && c.id.startsWith("legend:")).map((c) => c.value),
    ["Person", "Software System", "External System", "Relationship [technology]"]);
});

test("amber colours the tile; only a line the relation sets is drawn dashed or dotted", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const v = view("containers");
  v.nodes.find((n) => n.id === "shop.worker").style.color = "amber";
  v.nodes.find((n) => n.id === "shop.jobs").style.color = "indigo";
  v.edges[0].style.line = "dashed"; v.edges[1].style.line = "dotted";
  const page = convert(v);
  assert.equal(need(page, "n:shop.worker:tile").style.fillColor, ld("#FF9500", "#FF9F0A"));
  assert.equal(need(page, "n:shop.jobs:tile").style.fillColor, ld("#5856D6", "#5E5CE6"));
  const edges = page.cells.filter((c) => c.kind === "edge" && c.source);
  assert.deepEqual(edges.map((e) => e.style.dashed), ["1", "1", ...Array(edges.length - 2).fill(undefined)]);
  assert.equal(edges[1].style.dashPattern, "1 3");
  assert.ok(convert(view("containers")).cells.filter((c) => c.kind === "edge").every((e) => e.style.dashed === undefined), "default is solid");
});

test("a long description wraps to 3 lines ending in an ellipsis, and the page says so", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const v = view("containers");
  const text = "Reconciliation of international settlements, disbursements, remittances and chargebacks across every subsidiary";
  v.nodes.find((n) => n.id === "shop.api").description = text;
  const page = convert(v);
  assert.ok(cell(page, "n:shop.api:d2").value.endsWith("…"));
  assert.equal(cell(page, "n:shop.api:d3"), undefined);
  assert.equal(page.cells.find((c) => c.id === "n:shop.api").geo.height, 58 + 17 * 3 + 12);
  const words = (p) => p.problems.filter((x) => /characters/.test(x)); // label placement moves with the taller cards
  assert.equal(words(page).length, 1, page.problems.join("\n"));
  assert.match(words(page)[0], /description of "API" is \d+ characters.*60/);
  v.nodes.find((n) => n.id === "shop.api").title = "An API title that is far too long";
  v.nodes.find((n) => n.id === "shop.api").technology = "Node.js with a very long extra";
  assert.equal(words(convert(v)).length, 3);
});

test("the shop views pass the page check with no problems", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, convert } = await setup();
  for (const id of ["context", "containers"]) {
    const t0 = performance.now(), page = convert(view(id)), ms = performance.now() - t0;
    console.log(`viewToPage ${id}: ${ms.toFixed(0)} ms`);
    assert.ok(ms < 1500, `${id} took ${ms.toFixed(0)} ms`);
    assert.deepEqual(page.problems, [], id);
    assert.deepEqual(checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds }), [], id);
  }
});

test("iconSvg reads a Lucide file; an unknown name lists three close ones", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps } = await setup();
  assert.match(iconSvg("globe", deps.lucideDir), /<svg/);
  assert.throws(() => iconSvg("serverr", deps.lucideDir), (e) => /"serverr"/.test(e.message) && /close names: server\b/.test(e.message) && e.message.split("close names: ")[1].split(", ").length === 3);
  assert.throws(() => iconSvg("../package", deps.lucideDir), /no Lucide glyph/);
});

test("arrows between cards of one boundary stay inside it; legs between bends are at least 20 px; a crossing that stays jumps", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const page = convert(view("containers")), { vs, origin } = pageBoxes(page);
  const home = vs.get("n:shop"), inside = new Set(["shop.webapp", "shop.api", "shop.worker", "shop.db", "shop.jobs"]);
  const edges = page.cells.filter((c) => c.kind === "edge" && c.source);
  for (const e of edges) {
    const pts = drawn(e, vs, origin(e));
    if (inside.has(e.source.slice(2)) && inside.has(e.target.slice(2))) {
      for (const p of pts) assert.ok(p.x >= home.x && p.x <= home.x + home.w && p.y >= home.y && p.y <= home.y + home.h, `${e.value.split("\n")[0]} leaves the boundary at ${p.x},${p.y}`);
    }
    for (let i = 1; i + 2 < pts.length; i++) assert.ok(Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y) >= 20, `${e.value.split("\n")[0]}: a leg of ${JSON.stringify([pts[i], pts[i + 1]])}`);
  }
  const jumped = edges.filter((e) => e.style.jumpStyle === "arc");
  assert.equal(jumped.length, 2, jumped.map((e) => e.value).join(" | ")); // Updates stock hops Calls, Charges cards hops Takes jobs
  assert.deepEqual(jumped.map((e) => e.value.split("\n")[0]), ["Updates stock", "Charges cards"]);
  for (const e of jumped) assert.equal(e.style.jumpSize, "10");
});

test("the same view converts to the same cells every time", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  assert.deepEqual(convert(view("containers")).cells, convert(view("containers")).cells);
});

test("eyebrow, heading and legend sit where the look puts them", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const page = convert(view("containers")), g = (id) => need(page, id).geo;
  assert.deepEqual([g("eyebrow").x, g("eyebrow").y], [20, 14]);
  assert.deepEqual([g("heading").x, g("heading").y], [20, 32]);
  const bottom = Math.max(...page.cells.filter((c) => c.kind === "vertex" && !c.id.startsWith("legend:") && c.id !== "page").map((c) => c.geo.y + c.geo.height));
  assert.equal(g("legend:person:tile").x, 20);
  assert.equal(g("legend:person:tile").y, bottom + 30); // the legend row starts 28 px under the diagram; its tile sits 2 px into the row
  assert.equal(g("legend:person:text").x, 46);
  assert.equal(g("legend:person:text").y, bottom + 28);
  assert.equal(g("legend:container:tile").x, 46 + g("legend:person:text").width + 28);
});

test("an unknown kind is named by its id, in the container's colour", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const v = view("containers");
  v.nodes.find((n) => n.id === "shop.worker").kind = "backgroundJob";
  const page = convert(v);
  assert.equal(need(page, "n:shop.worker:type").value, "[Background Job: Node.js]");
  assert.equal(need(page, "n:shop.worker:tile").style.fillColor, ld("#007AFF", "#0A84FF"));
  assert.ok(page.cells.some((c) => c.id === "legend:backgroundJob:text" && c.value === "Background Job"));
});

// 12 cards in 4 rows of 3 and 24 arrows between pseudo-random pairs, many of them running through the cards in between
const busyView = () => {
  const nodes = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, parent: null, kind: "container", title: `Service ${i}`, technology: "HTTP", description: "Handles one part of the work.",
    x: (i % 3) * 340, y: Math.floor(i / 3) * 260, w: 240, h: 135, compound: false, icon: null, style: {} }));
  let seed = 7; const next = (n) => Math.floor((seed = (seed * 1103515245 + 12345) % 2147483648) / 65536) % n;
  const seen = new Set(), edges = [];
  while (edges.length < 24) {
    const a = next(12), b = next(12);
    if (a >= b || seen.has(a + "-" + b)) continue;
    seen.add(a + "-" + b);
    const s = nodes[a], d = nodes[b], sx = s.x + 120, dx = d.x + 120;
    const points = s.y === d.y ? (s.x < d.x ? [[s.x + 240, s.y + 67], [d.x, d.y + 67]] : [[s.x, s.y + 67], [d.x + 240, d.y + 67]])
      : sx === dx ? [[sx, s.y + 135], [dx, d.y]] : [[sx, s.y + 135], [sx, (s.y + 135 + d.y) / 2], [dx, (s.y + 135 + d.y) / 2], [dx, d.y]];
    edges.push({ id: `e${edges.length}`, source: s.id, target: d.id, label: `Calls ${edges.length}`, technology: edges.length % 2 ? "HTTPS" : null, relations: [], points, style: {} });
  }
  return { id: "busy", title: "Busy", type: "element", variant: "diagram", viewOf: null, nodes, edges, flow: null, actors: null };
};

test("a busy view of 12 cards and 24 arrows converts within the budget", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert } = await setup();
  const t0 = performance.now(), page = convert(busyView()), cold = performance.now() - t0;
  const t1 = performance.now(), again = convert(busyView()), warm = performance.now() - t1;
  console.log(`viewToPage busy (12 cards, 24 arrows): ${cold.toFixed(0)} ms cold, ${warm.toFixed(0)} ms warm, ${page.problems.length} problem(s)`);
  assert.ok(warm < 3000, `${warm.toFixed(0)} ms`); // about 3x warm (780 to 910 ms alone, 1053 in the parallel suite, 1307 under load): catches a blow-up, not a few percent
  assert.equal(page.cells.filter((c) => c.kind === "edge" && c.source).length, 24);
  assert.deepEqual(again.cells, page.cells); // the budget counts router work, not time: same result each run
});

test("an arrow kept only by its ends, on sides of two axes, keeps one corner and meets its card head-on", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, convert } = await setup();
  const card = (id, title, x, y) => ({ id, parent: null, kind: "container", title, technology: "Go", description: "Keeps one part of the work.", x, y, w: 240, h: 135, compound: false, icon: null, style: {} });
  // what mergeView leaves when the two ends moved differently: a kept route from the bottom of Kettle to the left side of Teapot, no corner between
  const v = { id: "ends", title: "Ends", type: "element", variant: "diagram", viewOf: null, nodes: [card("kettle", "Kettle", 0, 0), card("teapot", "Teapot", 400, 300)],
    edges: [{ id: "pours", source: "kettle", target: "teapot", label: "Pours", technology: null, relations: [], points: [[120, 135], [400, 367]], style: {}, fixed: true }], flow: null, actors: null };
  const page = convert(v);
  assert.deepEqual([...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })], []);
  // kept, not routed again: three corners, the one between under the exit and level with the entry (the view moves 20 px right, 112 down)
  assert.deepEqual(need(page, "e:pours").geo.points, [[140, 479]]);
});

// a card with two arrows that leave its bottom close together toward neighbouring cards, under a fan of long arrows to a far row
const fanView = () => {
  const n = (id, kind, title, x, y, extra = {}) => ({ id, parent: id.includes(".") ? "pantry" : null, kind, title, technology: kind === "person" ? null : "Go", description: "Keeps one part of the kitchen running.",
    x, y, w: 320, h: 180, compound: false, icon: null, style: {}, ...extra });
  const nodes = [n("cook", "person", "Cook", 319, 0), n("pantry", "softwareSystem", "Pantry", 8, 239, { w: 830, h: 1181, compound: true }),
    n("pantry.counter", "container", "Counter", 319, 300), n("pantry.stove", "container", "Stove", 319, 600), n("pantry.logbook", "container", "Logbook", 48, 900),
    n("pantry.shelf", "database", "Shelf", 478, 900), n("doorman", "externalSystem", "Doorman", 2420, 900), n("farm", "externalSystem", "Farm", 1130, 900),
    n("garden", "externalSystem", "Garden", 1560, 900), n("market", "externalSystem", "Market", 1990, 900), n("pantry.ledger", "database", "Ledger", 48, 1200),
    n("cellar", "externalSystem", "Cellar", 878, 1200)];
  const e = (id, source, target, label, technology, points) => ({ id, source, target, label, technology, relations: [], points, style: {} });
  const edges = [e("a", "cook", "pantry.counter", "Orders", "HTTPS", [[479, 180], [479, 300]]), e("b", "pantry.counter", "pantry.stove", "Passes /api/*", "HTTP", [[479, 480], [479, 600]]),
    e("c", "pantry.counter", "pantry.logbook", "Passes /log/*", "HTTP", [[319, 390], [183, 390], [183, 900]]),
    e("d", "pantry.stove", "pantry.logbook", "Writes notes and timings", "HTTP", [[344, 780], [344, 900]]),
    e("f", "pantry.stove", "pantry.shelf", "Takes and returns", "Jars", [[559, 780], [559, 900]]),
    e("g", "pantry.logbook", "pantry.ledger", "Takes and returns", "Paper", [[208, 1080], [208, 1200]]),
    e("h", "pantry.counter", "doorman", "Lets cooks in", null, [[639, 390], [2633, 390], [2633, 900]]),
    e("i", "pantry.stove", "doorman", "Checks badges", "Badge", [[639, 630], [2527, 630], [2527, 900]]),
    e("j", "pantry.stove", "farm", "Buys produce", "Truck", [[639, 720], [1290, 720], [1290, 900]]),
    e("k", "pantry.stove", "garden", "Picks local herbs", "Basket", [[639, 690], [1720, 690], [1720, 900]]),
    e("l", "pantry.stove", "market", "Loads spices", null, [[639, 660], [2150, 660], [2150, 900]]),
    e("m", "pantry.stove", "cellar", "Stores jars and crates", "Cart", [[639, 750], [1004, 750], [1004, 1200]]),
    e("o", "pantry.logbook", "cellar", "Stores old books", "Cart", [[368, 990], [423, 990], [423, 1290], [878, 1290]])];
  return { id: "fan", title: "Fan", type: "element", variant: "diagram", viewOf: "pantry", nodes, edges, flow: null, actors: null };
};

test("two arrows that leave one side close together get room for their labels, and ends 20 px apart pass", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, convert } = await setup();
  const page = convert(fanView());
  assert.deepEqual([...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })], []);
});

test("an arrow neither detours nor leaves a side out of order: a loop, two crossed ports and a hook are routed again", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { metrics, convert } = await setup();
  const card = (id, title, x, y) => ({ id, parent: null, kind: "container", title, technology: "Go", description: "Keeps one part of the work.", x, y, w: 240, h: 135, compound: false, icon: null, style: {} });
  const edge = (id, source, target, label, points) => ({ id, source, target, label, technology: null, relations: [], points, style: {} });
  const view = (id, nodes, edges) => ({ id, title: id, type: "element", variant: "diagram", viewOf: null, nodes, edges, flow: null, actors: null });
  const views = [
    // out of the top of Kettle, round its left side and along the bottom into the bottom of Teapot, which lies below and to the right
    view("loop", [card("kettle", "Kettle", 100, 100), card("teapot", "Teapot", 600, 500)],
      [edge("pours", "kettle", "teapot", "Pours", [[220, 100], [220, 60], [60, 60], [60, 700], [720, 700], [720, 635]])]),
    // two arrows out of Hub's left side: the upper one turns down first, across the lower one
    view("ports", [card("hub", "Hub", 600, 100), card("near", "Near", 300, 400), card("far", "Far", 0, 400)],
      [edge("asks", "hub", "near", "Asks", [[600, 130], [420, 130], [420, 400]]), edge("reads", "hub", "far", "Reads", [[600, 200], [120, 200], [120, 400]])]),
    // out of the right side of Cli and down beside it into Volume, which lies wholly below
    view("hook", [card("cli", "Cli", 100, 100), card("volume", "Volume", 160, 500)],
      [edge("files", "cli", "volume", "Reads files", [[340, 150], [380, 150], [380, 500]])]),
  ];
  for (const v of views) {
    const page = convert(v);
    assert.deepEqual([...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })], [], v.id);
  }
});
