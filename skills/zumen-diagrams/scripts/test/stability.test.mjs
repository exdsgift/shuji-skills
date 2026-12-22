import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { checkPage } from "../engine/check.mjs";
import { jumpPlan, pageBoxes, route as drawn } from "../engine/render.mjs";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { iconSvg } from "../lib/icons.mjs";
import { viewToPage } from "../lib/convert.mjs";
import { loadViews } from "../lib/likec4.mjs";
import { LAYOUT_VERSION, mergeView, readLayout, snapshot, writeLayout } from "../lib/stability.mjs";
import { cachedRoot, SKIP, tmpDir } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const fixtures = path.join(import.meta.dirname, "fixtures");
const tmp = () => tmpDir("zumen-stab-");

let ctx;
const setup = async () => {
  if (ctx) return ctx;
  const deps = await loadDeps(cachedRoot());
  const metrics = createMetrics(loadFonts(assetsDir, deps.fontkit));
  const opts = { metrics, icons: (n) => iconSvg(n, deps.lucideDir) };
  const load = async (dir) => { const r = await loadViews(dir, deps); assert.deepEqual(r.errors, []); return Object.fromEntries(r.views.filter((v) => v.variant !== "sequence").map((v) => [v.id, v])); };
  return (ctx = { metrics, load, convert: (v) => viewToPage(v, opts), loadFixture: (name) => load(path.join(fixtures, name)) });
};
const saveAll = (views, convert) => Object.fromEntries(Object.values(views).map((v) => [v.id, snapshot(v, convert(v))]));
const box = (v, id) => v.nodes.find((n) => n.id === id);
const problemsOf = (page, metrics) => [...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })];
const near = (a, b, c) => a.x - c < b.x + b.w && b.x - c < a.x + a.w && a.y - c < b.y + b.h && b.y - c < a.y + a.h;

test("readLayout: a missing file, invalid JSON and another version give empty views and one sentence", () => {
  const dir = tmp();
  try {
    for (const [content, what] of [[null, /does not exist/], ["{ nope", /unreadable/], [JSON.stringify({ version: 99, views: { a: {} } }), /another version/]]) {
      if (content !== null) fs.writeFileSync(path.join(dir, "layout.json"), content);
      const r = readLayout(dir);
      assert.deepEqual(r.views, {});
      assert.match(r.notice, what);
      assert.match(r.notice, /laid out afresh\.$/);
    }
    writeLayout(dir, { v: { nodes: { a: { x: 1, y: 2, w: 3, h: 4 } }, edges: {} } });
    assert.deepEqual(readLayout(dir), { views: { v: { nodes: { a: { x: 1, y: 2, w: 3, h: 4 } }, edges: {} } }, notice: null });
    assert.equal(LAYOUT_VERSION, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("writeLayout: sorted keys, indented, and a re-run writes the same bytes", () => {
  const dir = tmp();
  try {
    const views = { b: { nodes: { z: { y: 1, x: 2, h: 4, w: 3 }, a: { x: 0, y: 0, w: 1, h: 1 } }, edges: {} }, a: { edges: {}, nodes: {} } };
    writeLayout(dir, views);
    const first = fs.readFileSync(path.join(dir, "layout.json"), "utf8");
    assert.ok(first.endsWith("\n") && first.includes('\n  "views"'));
    assert.ok(first.indexOf('"a"') < first.indexOf('"b"') && first.indexOf('"x": 2') < first.indexOf('"y": 1'));
    writeLayout(dir, readLayout(dir).views);
    assert.equal(fs.readFileSync(path.join(dir, "layout.json"), "utf8"), first);
    assert.equal(JSON.parse(first).version, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("merging a view with its own snapshot changes nothing, down to the page", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, convert, loadFixture } = await setup();
  const views = await loadFixture("shop"), saved = saveAll(views, convert);
  for (const v of Object.values(views)) {
    const { view, moved } = mergeView(structuredClone(v), saved[v.id]);
    assert.deepEqual(moved, []);
    assert.ok(view.edges.every((e) => e.fixed), `${v.id}: every route kept`);
    assert.deepEqual(convert(view).cells, convert(v).cells, v.id);
    assert.deepEqual(snapshot(view, convert(view)), saved[v.id]);
  }
  assert.ok(load);
});

test("shop-plus: the new container lands in a free place and every shop element keeps its box", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert), plus = await loadFixture("shop-plus");
  const t0 = performance.now();
  const { view, moved } = mergeView(structuredClone(plus.containers), saved.containers);
  console.log(`mergeView containers: ${(performance.now() - t0).toFixed(1)} ms`);
  assert.deepEqual(moved.filter((m) => m.reason === "added").map((m) => m.id), ["shop.audit"]);
  const shifted = new Set(moved.filter((m) => m.reason === "shifted").map((m) => m.id));
  for (const [id, s] of Object.entries(saved.containers.nodes)) {
    const n = box(view, id);
    if (shifted.has(id)) continue;
    assert.ok(Math.abs(n.x - s.x) <= 1 && Math.abs(n.y - s.y) <= 1, `${id} stayed`);
  }
  assert.deepEqual([...shifted], ["shop"], "only the Web Shop boundary grew, to hold the new row");
  const a = box(view, "shop.audit");
  for (const n of view.nodes) if (n.id !== "shop.audit" && n.parent === "shop") assert.ok(!near(a, n, 40), `audit is 40 px from ${n.id}`);
  const home = box(view, "shop");
  assert.ok(a.x >= home.x && a.y >= home.y && a.x + a.w <= home.x + home.w && a.y + a.h <= home.y + home.h, "audit is inside the Web Shop boundary");
  assert.equal(view.edges.filter((e) => e.fixed).length, view.edges.length - 1, "every route but the new one was kept");
  const page = convert(view), now = snapshot(view, page);
  assert.deepEqual(problemsOf(page, metrics), []);
  const keys = Object.keys(now.edges);
  view.edges.forEach((e, i) => {
    if (!e.fixed) return;
    const k = keys[i], was = saved.containers.edges[k], cell = page.cells.find((c) => c.id === `e:${e.id}`);
    assert.deepEqual(now.edges[k].points, was.points, `${k} keeps its route`);
    assert.deepEqual([cell.geo.x, cell.geo.y], [was.label.x, was.label.y], `${k} keeps its label`);
  });
  // the other views are not touched by the edit
  const ctx = mergeView(structuredClone(plus.context), saved.context);
  assert.deepEqual(ctx.moved, []);
});

test("shop-minus: the worker and its edges go, nothing else moves", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert), minus = await loadFixture("shop-minus");
  const { view, moved } = mergeView(structuredClone(minus.containers), saved.containers);
  assert.deepEqual(moved, []);
  assert.ok(!view.nodes.some((n) => n.id === "shop.worker") && !view.edges.some((e) => /worker/.test(e.source + e.target)));
  for (const n of view.nodes) { const s = saved.containers.nodes[n.id]; assert.deepEqual([n.x, n.y, n.w, n.h], [s.x, s.y, s.w, s.h], n.id); }
  assert.ok(view.edges.every((e) => e.fixed));
  assert.deepEqual(problemsOf(convert(view), metrics), []);
});

test("a renamed id is one element added; the old place is left empty", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, load } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert);
  const dir = tmp();
  try {
    const model = fs.readFileSync(path.join(fixtures, "shop/model.c4"), "utf8").replace(/\bjobs = queue/, "tasks = queue").replaceAll("shop.jobs", "shop.tasks");
    fs.writeFileSync(path.join(dir, "model.c4"), model);
    fs.copyFileSync(path.join(fixtures, "shop/spec.c4"), path.join(dir, "spec.c4"));
    const renamed = await load(dir);
    const { view, moved } = mergeView(structuredClone(renamed.containers), saved.containers);
    assert.deepEqual(moved, [{ id: "shop.tasks", reason: "added" }]);
    assert.ok(!view.nodes.some((n) => n.id === "shop.jobs"));
    for (const n of view.nodes.filter((n) => n.id !== "shop.tasks")) assert.deepEqual([n.x, n.y], [saved.containers.nodes[n.id].x, saved.containers.nodes[n.id].y], n.id);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a new element where the saved neighbours leave no room pushes them clear and says so", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert), plus = structuredClone((await loadFixture("shop-plus")).containers);
  // pack the saved boxes of the shop's children into a tight column: the only free place is the push
  const squeezed = structuredClone(saved.containers);
  const kids = plus.nodes.filter((n) => n.parent === "shop" && n.id !== "shop.audit");
  kids.forEach((n, i) => { const s = squeezed.nodes[n.id]; s.x = 400; s.y = 300 + i * 175; });
  const { view, moved } = mergeView(plus, squeezed);
  for (const n of view.nodes) for (const m of view.nodes) if (n.id < m.id && n.parent === m.parent && n.parent === "shop") assert.ok(!near(n, m, 39), `${n.id} / ${m.id} are 40 px apart`);
  assert.ok(moved.some((m) => m.reason === "shifted"));
  assert.ok(moved.every((m) => m.id === "shop.audit" ? m.reason === "added" : m.reason === "shifted"));
});

const withModel = async (edit) => {
  const dir = tmp(), { load } = await setup();
  try {
    fs.writeFileSync(path.join(dir, "model.c4"), edit(fs.readFileSync(path.join(fixtures, "shop/model.c4"), "utf8")));
    fs.copyFileSync(path.join(fixtures, "shop/spec.c4"), path.join(dir, "spec.c4"));
    return await load(dir);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

test("a container added to a full row lands in a free place on its row, the row's gap from its siblings; only the boundary grows round it", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert), row = await loadFixture("shop-row");
  const { view, moved } = mergeView(structuredClone(row.containers), saved.containers);
  assert.deepEqual(moved, [{ id: "shop.search", reason: "added" }, { id: "shop", reason: "shifted" }]);
  for (const [id, s] of Object.entries(saved.containers.nodes)) if (id !== "shop") assert.deepEqual([box(view, id).x, box(view, id).y, box(view, id).w, box(view, id).h], [s.x, s.y, s.w, s.h], id);
  const a = box(view, "shop.search");
  assert.equal(a.y, box(view, "shop.webapp").y, "on the Web App's row");
  for (const n of view.nodes) if (n.id !== a.id && n.parent === "shop") assert.ok(!near(a, n, 110), `search is closer than the row's 110 px to ${n.id}`);
  assert.deepEqual(problemsOf(convert(view), metrics), []);
});

test("an edit that only adds a relation moves nothing and grows nothing", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert);
  const edited = await withModel((m) => m.replace("  shop.api -> payments 'Charges cards'", "  shop.webapp -> shop.db 'Reads catalogue' { technology 'SQL' }\n  shop.api -> payments 'Charges cards'"));
  const { view, moved } = mergeView(structuredClone(edited.containers), saved.containers);
  assert.deepEqual(moved, []);
  for (const [id, s] of Object.entries(saved.containers.nodes)) assert.deepEqual([box(view, id).x, box(view, id).y, box(view, id).w, box(view, id).h], [s.x, s.y, s.w, s.h], id);
});

test("a new route keeps away from the labels of the kept ones", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert);
  const edited = await withModel((m) => m.replace("  shop.api -> payments 'Charges cards'", "  shop.worker -> shop.api 'Notifies' { technology 'HTTPS' }\n  shop.api -> payments 'Charges cards'"));
  const { view } = mergeView(structuredClone(edited.containers), saved.containers), page = convert(view), keys = Object.keys(snapshot(view, page).edges);
  view.edges.forEach((e, i) => {
    if (!e.fixed) return;
    const was = saved.containers.edges[keys[i]], cell = page.cells.find((c) => c.id === `e:${e.id}`);
    assert.deepEqual([cell.geo.x, cell.geo.y], [was.label.x, was.label.y], `${keys[i]} keeps its label`);
  });
});

test("readLayout drops what is not numbers and says what", () => {
  const dir = tmp(), good = { x: 1, y: 2, w: 3, h: 4 }, route = { points: [[0, 0], [0, 9]], label: { x: 0, y: 0 } };
  try {
    const read = (views) => { fs.writeFileSync(path.join(dir, "layout.json"), JSON.stringify({ version: 1, views })); return readLayout(dir); };
    assert.match(read([]).notice, /unreadable/);
    assert.deepEqual(read({ a: { nodes: { n: { ...good, x: "q" } }, edges: {} } }).views, {});
    assert.deepEqual(read({ a: { nodes: { n: { ...good, x: null } }, edges: {} } }).views, {});
    assert.deepEqual(read({ a: { nodes: [], edges: {} } }).views, {});
    const r = read({ a: { nodes: { n: good }, edges: { ok: route, one: { points: [[1], [2]] }, str: { points: "ab" }, nulls: { points: [null, null] }, few: { points: [[0, 0]] },
      label: { points: route.points, label: { x: "a", y: 1 } } } }, b: { nodes: { n: good }, edges: { ok: route } } });
    assert.deepEqual(Object.keys(r.views.a.edges), ["ok"]);
    assert.deepEqual(Object.keys(r.views.b.edges), ["ok"]);
    assert.match(r.notice, /5 routes in "a"/);
    assert.match(r.notice, /laid out afresh\.$/);
    assert.equal(read({ b: { nodes: { n: good }, edges: { ok: route } } }).notice, null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("shop-plus: Records events leaves the API at a port of its own and reaches Audit Log with one bend pair and at most one jump", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert), plus = await loadFixture("shop-plus");
  const { view } = mergeView(structuredClone(plus.containers), saved.containers), page = convert(view);
  const out = problemsOf(page, metrics);
  assert.ok(!out.some((p) => /meet the side|leg of/.test(p)), out.join("\n"));
  const { vs, origin } = pageBoxes(page), edges = page.cells.filter((c) => c.kind === "edge" && c.source);
  const routes = edges.map((c) => drawn(c, vs, origin(c))), i = edges.findIndex((c) => c.value.startsWith("Records events"));
  assert.ok(i >= 0);
  assert.ok(routes[i].length <= 4, `${routes[i].length - 2} bends`);
  assert.ok(jumpPlan(routes[i], edges[i].style, routes.slice(0, i)).flat().length <= 1);
  const api = vs.get("n:shop.api"), foot = routes.flatMap((r, j) => [[j, r[0]], [j, r.at(-1)]]).filter(([j, p]) => j !== i && Math.abs(p.y - api.y - api.h) < 1);
  for (const [, p] of foot) assert.ok(Math.abs(p.x - routes[i][0].x) >= 20, "20 px from the other ends on the API's bottom");
});

test("a kept route that breaks a rule is routed again; the other kept routes stay as saved", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const views = await loadFixture("shop"), saved = saveAll(views, convert);
  const key = "shop.api->shop.db#1", edited = structuredClone(saved.containers);
  edited.edges[key].points = [[454, 714], [454, 900], [444, 900], [444, 929], [413, 929]]; // a 10 px jog, as a hand edit or an older version could leave
  const { view } = mergeView(structuredClone(views.containers), edited), page = convert(view), now = snapshot(view, page);
  assert.ok(view.edges.every((e) => e.fixed), "the merge kept every route");
  assert.deepEqual(problemsOf(page, metrics), []);
  assert.notDeepEqual(now.edges[key].points, edited.edges[key].points);
  for (const [k, e] of Object.entries(saved.containers.edges)) if (k !== key) assert.deepEqual(now.edges[k].points, e.points, `${k} stays as saved`);
});

test("a new arrow whose end lands near a kept arrow's end moves; the kept route stays as saved", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert);
  // LikeC4 starts the new API -> Web App arrow 18 px from where Calls meets the API's top
  const edited = await withModel((m) => m.replace("  shop.api -> payments 'Charges cards'", "  shop.api -> shop.webapp 'New link' { technology 'HTTPS' }\n  shop.api -> payments 'Charges cards'"));
  const { view } = mergeView(structuredClone(edited.containers), saved.containers), page = convert(view), now = snapshot(view, page);
  const kept = "shop.webapp->shop.api#1", added = now.edges["shop.api->shop.webapp#1"].points;
  assert.ok(view.edges.find((e) => e.source === "shop.webapp" && e.target === "shop.api").fixed, "the merge kept Calls");
  assert.deepEqual(now.edges[kept].points, saved.containers.edges[kept].points, "Calls stays as saved");
  for (const p of [added[0], added.at(-1)]) for (const q of [now.edges[kept].points[0], now.edges[kept].points.at(-1)])
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) >= 20, `new end ${p} is 20 px from kept end ${q}`);
  assert.deepEqual(problemsOf(page, metrics), []);
});

test("a new route that would run through a kept label goes round it", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const saved = saveAll(await loadFixture("shop"), convert);
  const edited = await withModel((m) => m.replace("  shop.api -> payments 'Charges cards'", "  shop.webapp -> shop.db 'Extra link' { technology 'HTTPS' }\n  shop.api -> payments 'Charges cards'"));
  const { view } = mergeView(structuredClone(edited.containers), saved.containers), page = convert(view), keys = Object.keys(snapshot(view, page).edges);
  assert.ok(view.edges.some((e) => !e.fixed && e.label === "Extra link"));
  view.edges.forEach((e, i) => {
    if (!e.fixed) return;
    const was = saved.containers.edges[keys[i]], cell = page.cells.find((c) => c.id === `e:${e.id}`);
    assert.deepEqual([cell.geo.x, cell.geo.y], [was.label.x, was.label.y], `${keys[i]} keeps its label`);
  });
  assert.deepEqual(problemsOf(page, metrics), []);
});

// one relation added to shop: the containers view merged with plain shop's snapshot is no worse than the same view laid out fresh
for (const rel of ["shop.api -> shop.jobs", "shop.worker -> customer", "shop.jobs -> payments", "shop.jobs -> shop.db"]) {
  test(`merged is no worse than fresh: ${rel} added`, async (t) => {
    if (!cachedRoot()) return t.skip(SKIP);
    const { convert, loadFixture, metrics } = await setup();
    const saved = saveAll(await loadFixture("shop"), convert);
    const edited = await withModel((m) => m.replace("  shop.api -> payments 'Charges cards'", `  ${rel} 'Probe link' { technology 'HTTPS' }\n  shop.api -> payments 'Charges cards'`));
    const fresh = problemsOf(convert(structuredClone(edited.containers)), metrics);
    const { view } = mergeView(structuredClone(edited.containers), saved.containers), page = convert(view), merged = problemsOf(page, metrics);
    assert.ok(merged.length <= fresh.length, `fresh: ${fresh.join("; ")}\nmerged: ${merged.join("; ")}`);
    assert.deepEqual(merged, []);
    // the one kept route routed again is the one whose label grew (a second relation on its pair): the rest stay as saved
    const now = snapshot(view, page).edges;
    for (const [k, e] of Object.entries(saved.containers.edges)) if (k !== `${rel.replaceAll(" ", "")}#1`) assert.deepEqual(now[k].points, e.points, `${k} stays as saved`);
  });
}

test("kept routes that leave a problem between them are all set free; the elements stay where they are", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture, metrics } = await setup();
  const views = await loadFixture("shop"), saved = saveAll(views, convert);
  const key = "shop.worker->mailer#1", edited = structuredClone(saved.containers);
  edited.edges[key].points = [[890, 421], [890, 680], [1030, 680]]; // 8 px beside Charges cards for 118 px; each route is clean on its own
  const { view } = mergeView(structuredClone(views.containers), edited), page = convert(view), now = snapshot(view, page);
  assert.ok(view.edges.every((e) => e.fixed), "the merge kept every route");
  assert.deepEqual(problemsOf(page, metrics), []);
  assert.ok([key, "shop.api->payments#1"].some((k) => JSON.stringify(now.edges[k].points) !== JSON.stringify(edited.edges[k].points)), "one of the two is routed again");
  assert.deepEqual(now.nodes, edited.nodes);
});

test("a new element keeps the smallest gap between saved siblings on its row, and never less than 80 px", () => {
  const n = (id, x, y, extra = {}) => ({ id, parent: id === "bakery" ? null : "bakery", kind: "container", title: id, technology: null, description: null, x, y, w: 240, h: 135, compound: false, icon: null, style: {}, ...extra });
  const bakery = n("bakery", 0, 200, { w: 1300, h: 500, compound: true });
  const kept = [n("oven", 20, 255), n("mixer", 370, 255), n("till", 720, 255), n("counter", 370, 510), n("pantry", 720, 510)]; // rows 110 px apart
  const saved = { nodes: Object.fromEntries([bakery, ...kept].map((b) => [b.id, { x: b.x, y: b.y, w: b.w, h: b.h }])), edges: {} };
  const gaps = (fresh) => {
    const view = { id: "v", title: "V", type: "element", variant: "diagram", viewOf: "bakery", direction: "TopBottom", nodes: [bakery, ...kept, fresh], edges: [], flow: null, actors: null };
    const { view: merged, moved } = mergeView(view, saved);
    assert.deepEqual(moved.filter((m) => m.id !== "bakery"), [{ id: fresh.id, reason: "added" }]); // the boundary may grow round it
    const a = box(merged, fresh.id);
    return merged.nodes.filter((o) => o.parent === "bakery" && o.id !== a.id).map((o) => Math.max(o.x - a.x - a.w, a.x - o.x - o.w, o.y - a.y - a.h, a.y - o.y - o.h));
  };
  // the fresh layout puts the menu board 40 px beside the pantry: it keeps the row's 110 px
  assert.ok(Math.min(...gaps(n("menu", 1000, 510))) >= 110, `${gaps(n("menu", 1000, 510))}`);
  // a row whose saved siblings stand 50 px apart still leaves 80 px
  saved.nodes.pantry.x = 660; kept[4].x = 660;
  assert.ok(Math.min(...gaps(n("menu", 940, 510))) >= 80, `${gaps(n("menu", 940, 510))}`);
});

test("a new element under a full row takes the next row, 80 px below it", () => {
  const n = (id, x, y, extra = {}) => ({ id, parent: id === "bakery" ? null : "bakery", kind: "container", title: id, technology: null, description: null, x, y, w: 240, h: 135, compound: false, icon: null, style: {}, ...extra });
  const bakery = n("bakery", 0, 200, { w: 1000, h: 250, compound: true });
  const kept = [n("oven", 20, 255), n("mixer", 370, 255), n("till", 720, 255)]; // one row, 110 px apart
  const saved = { nodes: Object.fromEntries([bakery, ...kept].map((b) => [b.id, { x: b.x, y: b.y, w: b.w, h: b.h }])), edges: {} };
  // the fresh layout puts the menu board 40 px under the mixer
  const view = { id: "v", title: "V", type: "element", variant: "diagram", viewOf: "bakery", direction: "TopBottom", nodes: [bakery, ...kept, n("menu", 370, 430)], edges: [], flow: null, actors: null };
  const a = box(mergeView(view, saved).view, "menu");
  assert.deepEqual([a.x, a.y], [370, 255 + 135 + 80]);
});

test("a view whose autoLayout direction changed is laid out afresh, with a note; a layout saved without a direction still merges", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { convert, loadFixture } = await setup();
  const views = await loadFixture("shop"), saved = saveAll(views, convert);
  const turned = { ...structuredClone(views.containers), direction: views.containers.direction === "LeftRight" ? "TopBottom" : "LeftRight" };
  const r = mergeView(turned, saved.containers);
  assert.equal(r.view, turned);
  assert.deepEqual(r.moved, []);
  assert.match(r.notice, /direction of "containers" changed; the view was laid out afresh\./);
  const { direction, ...old } = saved.containers;
  assert.equal(mergeView(turned, old).notice, null);
  // the direction survives the file: written by writeLayout, read back by readLayout
  const dir = tmp();
  writeLayout(dir, saved);
  assert.match(mergeView(turned, readLayout(dir).views.containers).notice ?? "", /direction of "containers" changed/);
});
