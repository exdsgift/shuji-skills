import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { checkPage } from "../engine/check.mjs";
import { iconSvg } from "../lib/icons.mjs";
import { viewToPage } from "../lib/convert.mjs";
import { sequenceToPage } from "../lib/sequence.mjs";
import { DriftError, loadViews, normalize } from "../lib/likec4.mjs";
import { cachedRoot, SKIP } from "./helpers.mjs";

const root = cachedRoot();
const opts = { skip: root ? false : SKIP };
const ld = (l, d) => `light-dark(${l},${d})`;
const setup = async () => {
  const deps = await loadDeps(root);
  const metrics = createMetrics(loadFonts(path.resolve(import.meta.dirname, "../../assets"), deps.fontkit));
  const { views } = await loadViews(path.join(import.meta.dirname, "fixtures/shop"), deps);
  const o = { metrics, icons: (n) => iconSvg(n, deps.lucideDir) };
  return { metrics, views, o, page: (id) => sequenceToPage(views.find((v) => v.id === id), o) };
};
const at = (c) => c.geo;

test("sequence: actors are 230 wide cards on a 270 px pitch, in actors order", opts, async () => {
  const { views, page } = await setup(), v = views.find((x) => x.id === "checkout"), p = page("checkout");
  const cards = v.actors.map((a) => p.cells.find((c) => c.id === `n:${a}`));
  cards.forEach((c, i) => { assert.equal(at(c).width, 230); assert.equal(at(c).x, 20 + 270 * i); });
});

test("sequence: dashed grey lifelines, one row of 52 px per step, labels numbered in flow order", opts, async () => {
  const { page } = await setup(), p = page("checkout");
  const lives = p.cells.filter((c) => c.id.startsWith("lifeline of "));
  assert.ok(lives.length >= 6);
  for (const l of lives) { assert.equal(l.style.dashed, "1"); assert.match(l.style.strokeColor, /#AEAEB2/); }
  const msgs = p.cells.filter((c) => c.id.startsWith("m:"));
  assert.deepEqual(msgs.map((m) => m.value), [
    "1. Opens the basket [HTTPS]", "2. Adds the item [JSON/HTTPS]", "3. Reads the stock [SQL]", "4. Charges the card [HTTPS]",
    "5. Queues the invoice [Redis]", "6. Applies the coupon [SQL]", "7. Confirms the order"]);
  const ys = msgs.map((m) => at(m).sourcePoint[1]);
  assert.equal(ys[2] - ys[1], 52, "steps in one frame are 52 px apart");
});

test("sequence: loop frame is dashed yellow with LOOP and its title; alt and opt are dashed grey with a divider between branches", opts, async () => {
  const { page } = await setup(), p = page("checkout"), by = (id) => p.cells.find((c) => c.id === id);
  const frames = p.cells.filter((c) => /^frame:\d+$/.test(c.id));
  assert.equal(frames.length, 3);
  const loop = frames.find((f) => by(`${f.id}:head`).value === "LOOP");
  assert.equal(loop.style.dashed, "1");
  assert.equal(loop.style.strokeColor, ld("#FFCC00", "#FFD60A"));
  assert.equal(by(`${loop.id}:title`).value, "[for each item]");
  for (const kind of ["ALT", "OPT"]) {
    const f = frames.find((x) => by(`${x.id}:head`).value === kind);
    assert.equal(f.style.dashed, "1");
    assert.match(f.style.strokeColor, /#AEAEB2/);
  }
  const alt = frames.find((x) => by(`${x.id}:head`).value === "ALT");
  const dividers = p.cells.filter((c) => c.id.startsWith(`${alt.id}:divider`));
  assert.equal(dividers.length, 1);
  assert.equal(dividers[0].style.dashed, "1");
  assert.deepEqual([by(`${alt.id}:branch0`).value, by(`${alt.id}:branch1`).value], ["[paying by card]", "[paying on invoice]"]);
});

test("sequence: an arrow that crosses a lifeline has an arc jump, and the page checks clean", opts, async () => {
  const { page, metrics } = await setup(), p = page("checkout");
  const m = (n) => p.cells.find((c) => c.id.startsWith("m:") && c.value.startsWith(`${n}. `));
  assert.equal(m(4).style.jumpStyle, "arc"); // api -> payments passes the database
  assert.equal(m(1).style.jumpStyle, undefined);
  assert.deepEqual([...p.problems, ...checkPage(p, metrics, { kinds: p.kinds, legendKinds: p.legendKinds })], []);
});

test("sequence: a parallel block is a PAR frame and an else branch a divider inside its alt frame", opts, async () => {
  const { page, metrics } = await setup(), p = page("receipts"), by = (id) => p.cells.find((c) => c.id === id);
  const heads = p.cells.filter((c) => c.id.endsWith(":head")).map((c) => c.value);
  assert.deepEqual(heads.sort(), ["ALT", "PAR"]);
  const alt = p.cells.find((c) => c.id.endsWith(":head") && c.value === "ALT").id.replace(":head", "");
  assert.ok(by(`${alt}:divider1`));
  assert.equal(by(`${alt}:branch1`).value, "[else]");
  assert.deepEqual([...p.problems, ...checkPage(p, metrics, { kinds: p.kinds, legendKinds: p.legendKinds })], []);
});

test("normalize: par and alt-else are mapped, not drift", () => {
  const raw = { id: "d", _type: "dynamic", variant: "sequence", nodes: [], edges: ["s1", "s2", "s3"].map((id) => ({ id, source: "a", target: "b", points: [[0, 0], [0, 9]] })), sequenceLayout: { actors: [] },
    flow: [{ _type: "par", flow: ["s1"] }, { _type: "alt", flow: [{ _type: "alt-when", title: "x", flow: ["s2"] }, { _type: "alt-else", flow: ["s3"] }] }] };
  assert.deepEqual(normalize(raw).flow, [{ type: "par", title: null, flow: ["s1"] },
    { type: "alt", title: null, flow: [{ type: "when", title: "x", flow: ["s2"] }, { type: "else", title: null, flow: ["s3"] }] }]);
});

test("dynamic diagram: cards stay and the edge labels are numbered in step order", opts, async () => {
  const { views, o, metrics } = await setup(), v = views.find((x) => x.id === "checkoutPaths");
  assert.equal(v.variant, "diagram");
  const p = viewToPage(v, o);
  const labels = p.cells.filter((c) => c.kind === "edge" && c.source).map((c) => c.value.split("\n")[0]);
  assert.deepEqual(labels.sort(), ["1. Opens the basket", "2. Adds the item", "3. Reads the stock", "4. Charges the card", "5. Confirms the order"]);
  assert.ok(p.cells.some((c) => c.id === "n:shop.api:title"));
  assert.deepEqual([...p.problems, ...checkPage(p, metrics, { kinds: p.kinds, legendKinds: p.legendKinds })], []);
});

// ---- fix round 1: edge cases, built from small hand-made views ----
const actorOf = (id) => ({ id, parent: null, kind: "container", title: id.toUpperCase(), technology: null, description: "Does a thing.", x: 0, y: 0, w: 240, h: 135, compound: false, icon: null, style: {} });
const mk = (ids, steps, flow, title = "Flow") => ({ id: "v", title, type: "dynamic", variant: "sequence", viewOf: null, direction: null, nodes: ids.map(actorOf), actors: ids, flow,
  edges: steps.map(([id, source, target, label, technology = null]) => ({ id, source, target, label, technology, relations: [], points: [], style: {} })) });
const sized = async (view) => { const { metrics, o } = await setup(); const p = sequenceToPage(view, o); return { p, metrics, found: [...p.problems, ...checkPage(p, metrics, { kinds: p.kinds, legendKinds: p.legendKinds })] }; };
const cellOf = (p, id) => p.cells.find((c) => c.id === id);

test("self-message: the frame holds the whole label, technology included", opts, async () => {
  const { p, found } = await sized(mk(["a", "b"], [["s1", "a", "a", "Retries the call", "Provider.stream.long"], ["s2", "a", "b", "Hands on"]], [{ type: "loop", title: "x", flow: ["s1"] }, "s2"]));
  const l = cellOf(p, "m:s1:label"), f = cellOf(p, "frame:0");
  assert.ok(at(l).x + at(l).width <= at(f).x + at(f).width, "the label ends inside the frame");
  assert.deepEqual(found, []);
});

test("an empty block gets a minimum height and no NaN", opts, async () => {
  const { p, found } = await sized(mk(["a", "b"], [["s1", "a", "b", "Calls"]], ["s1", { type: "opt", title: "never", flow: [] }]));
  for (const c of p.cells) for (const v of Object.values(c.geo)) if (typeof v === "number") assert.ok(Number.isFinite(v), c.id);
  assert.ok(at(cellOf(p, "frame:0")).height >= 60);
  assert.deepEqual(found, []);
});

test("normalize: a sequence view without its layout or flow, or a step without an edge, is drift", () => {
  const raw = () => ({ id: "d", _type: "dynamic", variant: "sequence", nodes: [], edges: [{ id: "s1", source: "a", target: "b", label: "x", points: [[0, 0], [0, 9]] }], sequenceLayout: { actors: [] }, flow: ["s1"] });
  const without = (k) => { const r = raw(); delete r[k]; return r; };
  for (const r of [without("sequenceLayout"), without("flow"), { ...raw(), flow: ["s9"] }]) assert.throws(() => normalize(r), (e) => e instanceof DriftError && e.exitCode === 4);
});

test("one actor alone: a long title and a self-message stay inside the page and check clean", opts, async () => {
  const { p, found } = await sized(mk(["a"], [["s1", "a", "a", "Retries the call", "Provider.stream"]], ["s1"], "Login with retries and more"));
  assert.deepEqual(found, []);
  const l = cellOf(p, "m:s1:label"), h = cellOf(p, "heading"), page = at(cellOf(p, "page"));
  assert.ok(at(l).x + at(l).width <= page.x + page.width && at(h).x + at(h).width <= page.x + page.width);
});

test("a long label widens the gap between lifelines instead of crossing one", opts, async () => {
  const { p, found } = await sized(mk(["a", "b", "c"], [["s1", "a", "b", "Streams the completion back", "Provider.stream.chunked"], ["s2", "b", "c", "Ends"]], ["s1", "s2"]));
  assert.deepEqual(found, []);
  assert.ok(at(cellOf(p, "n:b")).x - at(cellOf(p, "n:a")).x > 270);
});

test("a label no gap can hold is a problem that names its words", opts, async () => {
  const words = "Streams the completion back to the caller in many small pieces without waiting for the end of the whole answer from the model provider";
  const { found } = await sized(mk(["a", "b"], [["s1", "a", "b", words]], ["s1"]));
  assert.ok(found.some((f) => f.includes("Streams the completion back")), found.join("; "));
  assert.ok(!found.some((f) => /frame:|\bm:/.test(f)), "no internal cell id in a message");
});

test("nested frames stay on the page and inside each other, and check clean", opts, async () => {
  const flow = [{ type: "opt", title: "o", flow: [{ type: "loop", title: "l", flow: [{ type: "alt", title: null, flow: [{ type: "when", title: "w", flow: [{ type: "par", title: null, flow: ["s1"] }] }] }] }] }];
  const { p, found } = await sized(mk(["a", "b"], [["s1", "a", "b", "Calls"]], flow));
  assert.deepEqual(found, []);
  const fr = p.cells.filter((c) => /^frame:\d+$/.test(c.id)).map(at).sort((u, v) => v.width - u.width);
  assert.equal(fr.length, 4);
  fr.forEach((f, i) => { assert.ok(f.x >= 0); if (i) assert.ok(f.x > fr[i - 1].x && f.x + f.width < fr[i - 1].x + fr[i - 1].width); });
  assert.ok(fr[0].x + fr[0].width - (fr.at(-1).x + fr.at(-1).width) < 300, "padding per level is fixed, not growing");
});

test("a frame is wide enough for its own header", opts, async () => {
  const { p } = await sized(mk(["a", "b"], [["s1", "a", "b", "Calls"]], [{ type: "loop", title: "until the model gives a final answer or the budget is spent", flow: ["s1"] }]));
  const t = at(cellOf(p, "frame:0:title")), f = at(cellOf(p, "frame:0"));
  assert.ok(t.x + t.width <= f.x + f.width);
});

test("a step without a label reads as its number alone", opts, async () => {
  const { p } = await sized(mk(["a", "b"], [["s1", "a", "b", null]], ["s1"]));
  assert.equal(cellOf(p, "m:s1").value, "1.");
});

test("every actor has a lifeline and arrows in one block are 52 px apart", opts, async () => {
  const { views, page } = await setup(), p = page("checkout"), v = views.find((x) => x.id === "checkout");
  for (const a of v.actors) assert.ok(p.cells.some((c) => c.id.startsWith(`lifeline of ${v.nodes.find((n) => n.id === a).title} `)), a);
  const ys = (ids) => ids.map((id) => at(cellOf(p, `m:${id}`)).sourcePoint[1]);
  const [s2, s3] = ys(["step-02:loop.01", "step-02:loop.02"]);
  assert.equal(s3 - s2, 52);
});

test("a component view whose root is not drawn gets the COMPONENTS eyebrow", opts, async () => {
  const { views, o } = await setup(), v = structuredClone(views.find((x) => x.id === "containers"));
  v.viewOf = "shop.api";
  v.nodes = v.nodes.filter((n) => !n.compound && n.id !== "shop.api").map((n) => ({ ...n, parent: null, kind: "component" }));
  v.edges = v.edges.filter((e) => v.nodes.some((n) => n.id === e.source) && v.nodes.some((n) => n.id === e.target));
  assert.equal(cellOf(viewToPage(v, o), "eyebrow").value, "C4 · COMPONENTS");
});

test("the checkout as a diagram numbers its arrows 1 to 7 through its blocks and checks clean", opts, async () => {
  const { views, o, metrics } = await setup(), p = viewToPage(views.find((x) => x.id === "checkoutDiagram"), o);
  const labels = p.cells.filter((c) => c.kind === "edge" && c.source).map((c) => Number(c.value.split(".")[0])).sort((a, b) => a - b);
  assert.deepEqual(labels, [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual([...p.problems, ...checkPage(p, metrics, { kinds: p.kinds, legendKinds: p.legendKinds })], []);
});

// ---- minor fixes ----
test("two actors with one title get distinct lifeline ids", opts, async () => {
  const v = mk(["a", "b"], [["s1", "a", "b", "Calls"]], ["s1"]);
  v.nodes.forEach((n) => { n.title = "Worker"; });
  const { p } = await sized(v);
  const ids = p.cells.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("a system view whose undrawn root shows a component is still CONTAINERS", opts, async () => {
  const { views, o } = await setup(), v = structuredClone(views.find((x) => x.id === "containers"));
  v.viewOf = "shop";
  v.nodes = v.nodes.filter((n) => !n.compound).map((n, i) => ({ ...n, parent: null, kind: i ? "container" : "component" }));
  v.edges = v.edges.filter((e) => v.nodes.some((n) => n.id === e.source) && v.nodes.some((n) => n.id === e.target));
  assert.equal(cellOf(viewToPage(v, o), "eyebrow").value, "C4 · CONTAINERS");
});

test("a self-message label under its own limit raises no problem, and one over it names that limit", opts, async () => {
  const { metrics } = await setup();
  const make = (min) => { let s = "Retries"; while (Math.ceil(metrics.width(s, { size: 11, bold: false })) < min) s += " a"; return s; };
  const label = make(470);
  const { p, found } = await sized(mk(["a", "b"], [["s1", "a", "a", label]], ["s1"]));
  assert.ok(Math.ceil(metrics.width(`1. ${label}`, { size: 11, bold: false })) < 492);
  assert.ok(!found.some((f) => f.includes("px wide")), found.join("; "));
  const { found: over } = await sized(mk(["a", "b"], [["s1", "a", "a", make(500)]], ["s1"]));
  assert.ok(over.some((f) => f.includes("px wide") && f.includes("under 492 px")), over.join("; "));
});

test("a step with a technology and no label has one space", opts, async () => {
  const { p } = await sized(mk(["a", "b"], [["s1", "a", "b", null, "HTTPS"]], ["s1"]));
  assert.equal(cellOf(p, "m:s1").value, "1. [HTTPS]");
});
