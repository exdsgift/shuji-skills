import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { parseStyle } from "../engine/drawio.mjs";
import { finishPage } from "../engine/finish.mjs";
import { route } from "../engine/router.mjs";
import { placeLabels, wordsBox } from "../engine/labels.mjs";
import { pageBoxes, route as drawnPath } from "../engine/render.mjs";
import { cachedRoot, SKIP } from "./helpers.mjs";

// ---- route -----------------------------------------------------------------------------------------------------------
const poly = (a, corners, b) => [[a.x, a.y], ...corners, [b.x, b.y]];
const segs = (p) => p.slice(1).map((q, i) => [p[i], q]);
const distToBox = ([p, q], o) => { // axis-parallel segment to box
  const gx = Math.max(o.x - Math.max(p[0], q[0]), Math.min(p[0], q[0]) - (o.x + o.w), 0), gy = Math.max(o.y - Math.max(p[1], q[1]), Math.min(p[1], q[1]) - (o.y + o.h), 0);
  return Math.hypot(gx, gy);
};
const minDist = (p, o) => Math.min(...segs(p).map((s) => distToBox(s, o)));
const crossings = (p, line) => segs(p).reduce((n, [a, b]) => n + segs(line).filter(([c, d]) => {
  const t = (u, v, w) => Math.sign((v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]));
  return t(a, b, c) * t(a, b, d) < 0 && t(c, d, a) * t(c, d, b) < 0;
}).length, 0);

const A = { x: 0, y: 0, side: "E" }, B = { x: 200, y: 0, side: "W" };

test("a straight route when nothing is in the way has no corners", () => {
  assert.deepEqual(route(A, B, []), []);
});

test("one obstacle between two boxes is cleared by 12 px with 2 bends", () => {
  const a = { x: 50, y: 0, side: "N" }, b = { x: 250, y: 0, side: "N" }, o = { x: 120, y: -40, w: 60, h: 40 };
  const r = route(a, b, [o]);
  assert.ok(r && r.length <= 2, JSON.stringify(r));
  assert.ok(minDist(poly(a, r, b).slice(1, -1), o) >= 12 - 1e-6, JSON.stringify(r));
});

test("boxed in on all sides gives null", () => {
  const ring = [{ x: -60, y: -60, w: 160, h: 30 }, { x: -60, y: 30, w: 160, h: 30 }, { x: 60, y: -60, w: 30, h: 120 }, { x: -90, y: -60, w: 30, h: 120 }];
  assert.equal(route(A, { x: 300, y: 0, side: "W" }, ring), null);
});

test("a short vertical line is detoured, a line across the whole page is crossed once", () => {
  const short = [[100, -30], [100, 30]], r = route(A, B, [], { lines: [short] });
  assert.equal(crossings(poly(A, r, B), short), 0, JSON.stringify(r));
  const wall = [[100, -1000], [100, 1000]], w = route(A, B, [], { lines: [wall], bounds: { x: -50, y: -500, w: 300, h: 1000 } }); // the line spans the page
  assert.equal(crossings(poly(A, w, B), wall), 1, JSON.stringify(w));
});

test("a 600 px line that a detour can avoid is not crossed", () => {
  const line = [[100, -300], [100, 300]], r = route(A, B, [], { lines: [line] });
  assert.equal(crossings(poly(A, r, B), line), 0, JSON.stringify(r));
});

test("a clean detour past the end of a line inside the bounds is taken", () => {
  const line = [[100, -300], [100, 300]], o = { x: 20, y: -140, w: 300, h: 20 };
  const r = route(A, B, [o], { lines: [line], bounds: { x: -50, y: -400, w: 350, h: 800 } });
  assert.ok(r && crossings(poly(A, r, B), line) === 0, JSON.stringify(r));
});

test("one fewer bend wins over a shorter path", () => {
  const a = { x: 0, y: 0, side: "N" }, b = { x: 120, y: 0, side: "N" }, r = route(a, b, [{ x: 20, y: -50, w: 20, h: 40 }]);
  assert.deepEqual(r, [[0, -70], [120, -70]]); // 20 px longer than a path with 8 corners
});

test("corners lie on the grid whatever the obstacles and lines", () => {
  const r = route(A, B, [{ x: 113, y: -33, w: 50, h: 66 }], { lines: [[[105, -37], [105, 37]]] });
  assert.ok(r && r.length > 0);
  for (const [x, y] of r) assert.ok(x % 10 === 0 && y % 10 === 0, JSON.stringify(r));
});

test("the end boxes are obstacles: a route out the back of its card goes round it", () => {
  const from = { x: -100, y: -30, w: 100, h: 60 }, to = { x: -400, y: -30, w: 100, h: 60 };
  const a = { x: 0, y: 0, side: "E" }, b = { x: -300, y: 0, side: "E" }, r = route(a, b, [], { ends: [from, to] });
  assert.ok(r, "a route exists");
  for (const box of [from, to]) assert.ok(minDist(poly(a, r, b).slice(1, -1), box) >= 12 - 1e-6, JSON.stringify(r));
});

test("a label box in the direct path is cleared by 12 px", () => {
  const lab = { x: 90, y: -10, w: 40, h: 20 }, r = route(A, B, [], { labels: [lab] });
  assert.ok(r.length > 0 && minDist(poly(A, r, B).slice(1, -1), lab) >= 12 - 1e-6, JSON.stringify(r));
});

test("routes a 2000 x 1400 page with 20 obstacles in well under 150 ms", () => {
  const obs = Array.from({ length: 20 }, (_, i) => ({ x: 150 + (i % 5) * 380, y: 150 + Math.floor(i / 5) * 300, w: 200, h: 120 }));
  const s = { x: 20, y: 700, side: "E" }, e = { x: 1980, y: 700, side: "W" };
  route(s, e, obs); // warm up
  const t = performance.now(), r = route(s, e, obs, { lines: [[[1000, 0], [1000, 1400]]] }), ms = performance.now() - t;
  console.log(`route on 2000 x 1400 with 20 obstacles: ${ms.toFixed(1)} ms`);
  assert.ok(r, "a route exists");
  // measured warm: about 36 ms alone; the bound is 4x that, for a loaded machine (the whole suite in parallel)
  assert.ok(ms < 150, `${ms} ms`);
});

test("off-grid pinned edges still give the straight route", () => {
  for (const o of [1, 9]) { // box edges 9 mod 10: the snapped block would reach past the 20 px stub
    const cases = [
      [{ x: 100 + o, y: 0, side: "E" }, { x: 400 + o, y: 0, side: "W" }, { x: 0, y: -30, w: 100 + o, h: 60 }, { x: 400 + o, y: -30, w: 50, h: 60 }],
      [{ x: 0, y: 100 + o, side: "S" }, { x: 0, y: 400 + o, side: "N" }, { x: -30, y: 0, w: 60, h: 100 + o }, { x: -30, y: 400 + o, w: 60, h: 50 }],
      [{ x: 400 + o, y: 0, side: "W" }, { x: 100 + o, y: 0, side: "E" }, { x: 400 + o, y: -30, w: 50, h: 60 }, { x: 0, y: -30, w: 100 + o, h: 60 }],
      [{ x: 0, y: 400 + o, side: "N" }, { x: 0, y: 100 + o, side: "S" }, { x: -30, y: 400 + o, w: 60, h: 50 }, { x: -30, y: 0, w: 60, h: 100 + o }],
    ];
    for (const [a, b, ba, bb] of cases) assert.deepEqual(route(a, b, [], { ends: [ba, bb] }), [], `${a.side} ${o}`);
  }
});

// ---- placeLabels -----------------------------------------------------------------------------------------------------
const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const setup = async () => createMetrics(loadFonts(assetsDir, (await loadDeps(cachedRoot())).fontkit));
const CARD = "rounded=1;fillColor=#FFFFFF;strokeColor=none;shadow=1;";
const v = (id, x, y, width, height) => ({ id, parent: "1", kind: "vertex", value: "", style: parseStyle(CARD), geo: { x, y, width, height } });
const e = (id, value, source, target, pins = "") => ({ id, parent: "1", kind: "edge", value, source, target,
  style: parseStyle(`edgeStyle=orthogonalEdgeStyle;endArrow=block;labelBackgroundColor=#FFFFFF;fontSize=11;exitX=1;entryX=0;${pins}`), geo: { x: 0, y: 0, width: 0, height: 0, relative: true } });
const es0 = (cells) => cells.filter((c) => c.kind === "edge");
const rect = (c, p, m) => wordsBox(c, p, m);
const gap = (a, b) => Math.hypot(Math.max(b.x - a.x - a.w, a.x - b.x - b.w, 0), Math.max(b.y - a.y - a.h, a.y - b.y - b.h, 0));

test("three parallel edges leaving one card get labels at least 12 px apart", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const ys = [0.3, 0.5, 0.7], cells = [v("s", 0, 0, 100, 120), ...ys.map((y, i) => v("t" + i, 500, 120 * y - 30, 100, 60)),
    ...ys.map((y, i) => e("e" + i, "reads " + i, "s", "t" + i, `exitY=${y};entryY=0.5;`))];
  const page = { id: "p", name: "p", cells };
  finishPage(page, m);
  const before = es0(cells).map((c) => c.geo.x); assert.deepEqual(placeLabels(page, m), []); assert.notDeepEqual(before, es0(cells).map((c) => c.geo.x), "labels moved");
  const { vs, origin } = pageBoxes(page), es = cells.filter((c) => c.kind === "edge");
  const boxes = es.map((c) => rect(c, drawnPath(c, vs, origin(c)), m));
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(gap(a, b) >= 12, `${i}: ${gap(a, b)}`)));
});

test("an edge too short for its label is named", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const page = { id: "p", name: "p", cells: [v("a", 0, 0, 100, 60), v("b", 130, 0, 100, 60), e("e", "sends the order to billing", "a", "b", "exitY=0.5;entryY=0.5;")] };
  finishPage(page, m);
  const out = placeLabels(page, m);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /sends the order to billing/); assert.match(out[0], /no straight stretch long enough/);
});

test("a label of characters the fonts lack names them", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const page = { id: "p", name: "p", cells: [v("a", 0, 0, 100, 60), v("b", 400, 0, 100, 60), e("e", "読む", "a", "b", "exitY=0.5;entryY=0.5;")] };
  finishPage(page, m);
  const out = placeLabels(page, m);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /読/); assert.match(out[0], /む/); assert.match(out[0], /fonts lack/);
});

test("a route does not run along another line within the clearance", () => {
  const s = { x: 50, y: 40, side: "S" }, e = { x: 350, y: 40, side: "S" };
  const line = [[0, 66], [400, 66]]; // the direct run at y = 60 would hug it
  const r = route(s, e, [], { lines: [line] }), p = poly(s, r, e);
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1], p[i]];
    if (a[1] === b[1]) assert.ok(Math.abs(a[1] - 66) >= 12 || Math.abs(a[0] - b[0]) <= 20, `runs along the line: ${JSON.stringify(p)}`);
  }
  assert.deepEqual(route(s, e, []), [[50, 60], [350, 60]]); // without the line the run at y = 60 is taken, which is what the line above must prevent
  assert.ok(!r.some(([, y]) => y === 60), JSON.stringify(r));
});
