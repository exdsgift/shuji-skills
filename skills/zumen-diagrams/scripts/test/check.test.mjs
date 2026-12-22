import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { parseDrawio, parseStyle } from "../engine/drawio.mjs";
import { finishPage } from "../engine/finish.mjs";
import { checkPage, headOn, turnsBack } from "../engine/check.mjs";
import { cachedRoot, SKIP } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const setup = async () => createMetrics(loadFonts(assetsDir, (await loadDeps(cachedRoot())).fontkit));

const CARD = "rounded=1;fillColor=#FFFFFF;strokeColor=none;shadow=1;";
const TEXT = "html=0;fontFamily=Instrument Sans;fontSize=12;strokeColor=none;fillColor=none;";
const v = (id, value, x, y, width, height, style, parent = "1") => ({ id, parent, kind: "vertex", value, style: parseStyle(style), geo: { x, y, width, height } });
const e = (id, value, source, target, style = "") => ({ id, parent: "1", kind: "edge", value, source, target,
  style: parseStyle(`edgeStyle=orthogonalEdgeStyle;endArrow=block;labelBackgroundColor=#FFFFFF;fontSize=11;${style}`), geo: { x: 0, y: 0, width: 0, height: 0, relative: true } });
const card = (id, title, x, y, w = 100, h = 60) => [v(id, "", x, y, w, h, CARD), v(id + "t", title, x + 5, y + 5, w - 10, 16, TEXT + "align=left;")];
const page = (...cells) => ({ id: "p", name: "p", cells: cells.flat() });
const legend = { kinds: [], legendKinds: [] };

test("two cards overlapping are named once by their titles", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const out = checkPage(page(card("a", "Alpha", 0, 0), card("b", "Beta", 60, 20)), m, legend);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /Alpha/); assert.match(out[0], /Beta/); assert.match(out[0], /overlaps/);
});

test("a line passing 8 px from a label it does not carry", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const out = checkPage(page(v("l", "", 0, 80, 40, 40, CARD), v("r", "", 200, 80, 40, 40, CARD), e("e1", "", "l", "r"), v("n", "Note", 100, 108, 40, 14, TEXT)), m, legend);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /passes 8 px from "Note".*keep 12 px/);
});

test("two words 4 px apart on a row", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const out = checkPage(page(v("a", "Foo", 0, 0, 100, 14, TEXT + "align=right;"), v("b", "Bar", 100, 0, 100, 14, TEXT + "align=left;")), m, legend);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /"Foo" and "Bar" are 4 px apart: keep 6 px/);
});

test("a description wider than its card is named", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const out = checkPage(page(v("c", "", 0, 0, 100, 60, CARD), v("d", "Charges every card immediately", 0, 20, 100, 14, TEXT)), m, legend);
  assert.ok(out.some((p) => p.includes('"Charges every card immediately"') && /wider than its box|crosses the edge/.test(p)), out.join("\n"));
});

test("credit, buzzword and the placeholder label", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const out = checkPage(page(v("a", "made with Claude", 0, 0, 120, 14, TEXT), v("b", "A seamless flow", 0, 40, 120, 14, TEXT),
    v("l", "", 0, 100, 40, 40, CARD), v("r", "", 200, 100, 40, 40, CARD), e("e9", "[...]", "l", "r")), m, legend);
  assert.ok(out.some((p) => /"made with Claude" reads as a credit/.test(p)), out.join("\n"));
  assert.ok(out.some((p) => /"A seamless flow" reads as AI slop/.test(p)), out.join("\n"));
  assert.ok(out.some((p) => p.includes("e9") && p.includes("[...]")), out.join("\n"));
});

test("a legend missing a kind the page uses", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const out = checkPage(page(card("a", "Alpha", 0, 0)), m, { kinds: ["person", "database"], legendKinds: ["person"] });
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /database/);
});

test("a clean page has no problems, and finishPage sizes the label", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const p = page(card("a", "Alpha", 0, 80, 100, 40), card("b", "Beta", 240, 80, 100, 40), e("e1", "Uses", "a", "b"));
  finishPage(p, m);
  assert.deepEqual(checkPage(p, m, { kinds: ["person"], legendKinds: ["person"] }), []);
});

test("finishPage sizes a two-line label and softens card shadows", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const p = page(card("a", "Alpha", 0, 0), e("e1", "Uses\n[HTTPS]", "a", "a"));
  finishPage(p, m);
  const g = p.cells.find((c) => c.id === "e1").geo;
  assert.equal(g.width, Math.ceil(m.width("[HTTPS]", { size: 11 })) + 16);
  assert.equal(g.height, 11 + 2 + Math.ceil(1.2 * 11));
  assert.equal(p.cells.find((c) => c.id === "e1").style.overflow, "fill");
  assert.equal(p.cells.find((c) => c.id === "a").style.shadowBlur, "10");
});

const cardOf = (id, title, x, y) => [v(id, "", x, y, 100, 60, CARD), v(id + "t", title, 5, 5, 90, 16, TEXT + "align=left;", id)];
const COMP = "rounded=1;fillColor=#F2F2F7;strokeColor=none;";

test("flat cards inside a compartment are no overlap; one straddling its edge is", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const comp = v("comp", "", 0, 0, 400, 200, COMP);
  assert.deepEqual(checkPage(page(comp, cardOf("a", "Alpha", 20, 40), cardOf("b", "Beta", 200, 40)), m, legend), []);
  const out = checkPage(page(comp, cardOf("a", "Alpha", 20, 40), cardOf("b", "Beta", 350, 40)), m, legend);
  assert.ok(out.some((p) => /overlaps/.test(p) && p.includes("Beta")), out.join("\n"));
});

test("the golden shop pages: the first is clean, the second has its real defects", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const [ctx, containers] = parseDrawio(fs.readFileSync(path.join(import.meta.dirname, "golden/shop.drawio"), "utf8"));
  finishPage(ctx, m); finishPage(containers, m);
  assert.deepEqual(checkPage(ctx, m, legend), []);
  // the golden's real defects (the spike converter's routing; a legend text cell sized for 11 px but drawn at 12 px), not accepted noise
  assert.deepEqual(checkPage(containers, m, legend), [
    "arrows e60 and e63 cross: reroute one",
    "arrows e62 and e65 cross: reroute one",
    "arrows e64 and e65 cross: reroute one",
    'arrow e63 leaves "Worker" along its side: leave it head-on', // out of the left side, then down past the corner
    'arrow e65 leaves "API" along its side: leave it head-on',
    'arrow e65 meets "Payment Provider" with a last leg of 13 px: keep 20 px', // sideways into the top-left corner: a corner port is on the side its leg is square to
    "arrow e60 has a leg of 5 px between two bends: keep 20 px",
    "arrow e65 has a leg of 16 px between two bends: keep 20 px",
    "\"Queue\" is wider than its box by 4 px",
  ]);
});

test("a line drawn after a label's background is not masked by it; one drawn before is", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const L = v("l", "", 0, 80, 40, 40, CARD), R = v("r", "", 300, 80, 40, 40, CARD);
  const labelled = e("e1", "Hello", "l", "r"), plain = e("e2", "", "l", "r");
  const apart = (out) => out.filter((p) => !/meet the side/.test(p)); // both arrows share their ports here: that is another rule's business
  const after = apart(checkPage(page(L, R, labelled, plain), m, legend));
  assert.equal(after.length, 1, after.join("\n"));
  assert.match(after[0], /a line \(e2\) runs through "Hello"/);
  assert.deepEqual(apart(checkPage(page(L, R, plain, labelled), m, legend)), []);
});

test("two arrows with no shared end run side by side closer than 10 px", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const cells = (cx) => page(v("a", "", 0, 0, 100, 40, CARD), v("b", "", 0, 200, 100, 40, CARD), v("c", "", 100, 0, 100, 40, CARD), v("d", "", 100, 200, 100, 40, CARD),
    e("e1", "", "a", "b", "exitX=0.95;exitY=1;entryX=0.95;entryY=0;"), e("e2", "", "c", "d", `exitX=${cx};exitY=1;entryX=${cx};entryY=0;`));
  const out = checkPage(cells(0.01), m, legend);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /arrows e1 and e2 run 6 px apart side by side: route one elsewhere/);
  assert.deepEqual(checkPage(cells(0.5), m, legend), []);
});

test("a crossing is bridged by a jump on the edge drawn later, and only that one", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const cells = (s1, s2) => page(v("a", "", 0, 100, 40, 40, CARD), v("b", "", 300, 100, 40, 40, CARD), v("c", "", 150, 0, 40, 40, CARD), v("d", "", 150, 200, 40, 40, CARD),
    e("e1", "", "a", "b", s1), e("e2", "", "c", "d", s2));
  assert.match(checkPage(cells("", ""), m, legend).join("\n"), /arrows e1 and e2 cross: reroute one/);
  assert.deepEqual(checkPage(cells("", "jumpStyle=arc;jumpSize=10;"), m, legend), []);
  assert.match(checkPage(cells("jumpStyle=arc;jumpSize=10;", ""), m, legend).join("\n"), /cross/);
});

test("a jump that cannot be drawn does not bridge a crossing", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const cards = [v("a", "", 0, 100, 40, 40, CARD), v("b", "", 300, 100, 40, 40, CARD), v("c", "", 150, 0, 40, 40, CARD), v("d", "", 260, 200, 40, 40, CARD)];
  const jump = "jumpStyle=arc;jumpSize=10;exitX=0.5;exitY=1;entryX=0.5;entryY=0;";
  const bend = (y) => { const x = e("e2", "", "c", "d", jump); x.geo.points = [[280, y]]; return x; }; // down from c, then right at y, then down into d
  assert.deepEqual(checkPage(page(...cards, e("e1", "", "a", "b"), bend(160)), m, legend), []); // the crossing at y = 120 has room
  const near = checkPage(page(...cards, e("e1", "", "a", "b"), bend(123)), m, legend); // the corner is 3 px past the crossing
  assert.match(near.join("\n"), /arrows e1 and e2 cross/);
});

test("two arrow ends on one side of a card must be 20 px apart", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const cells = (x2) => page(card("a", "Alpha", 0, 0, 100, 60), card("b", "Beta", -100, 240, 100, 60), card("c", "Gamma", 100, 240, 100, 60),
    e("e1", "", "a", "b", "exitX=0.3;exitY=1;entryX=0.5;entryY=0;"), e("e2", "", "a", "c", `exitX=${x2};exitY=1;entryX=0.5;entryY=0;`));
  const out = checkPage(cells(0.4), m, legend);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /arrows e1 and e2 meet the side of "Alpha" 10 px apart: keep 20 px/);
  assert.deepEqual(checkPage(cells(0.5), m, legend), []);
  assert.equal(checkPage(cells(0.3), m, legend).length, 1, "the same port is 0 px apart");
});

test("a leg under 20 px between two bends is a problem; the stubs at the cards are not", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const arrow = (pts) => { const c = e("e1", "", "a", "b", "exitX=0.5;exitY=1;entryX=0.5;entryY=0;"); c.geo.points = pts; return c; };
  const cells = (pts, bx = 10) => page(card("a", "Alpha", 0, 0, 100, 40), card("b", "Beta", bx, 200, 100, 40), arrow(pts));
  const out = checkPage(cells([[50, 80], [60, 80]]), m, legend);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /arrow e1 has a leg of 10 px between two bends: keep 20 px/);
  assert.deepEqual(checkPage(cells([[50, 80], [80, 80]], 30), m, legend).filter((p) => /leg/.test(p)), []);
  assert.deepEqual(checkPage(cells([[50, 60]], 0), m, legend).filter((p) => /leg/.test(p)), [], "a 20 px stub at a card is not between two bends");
});

test("an arrow's first and last legs meet their cards head-on and are at least 20 px", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const arrow = (style, pts) => { const c = e("e1", "", "a", "b", style); c.geo.points = pts; return c; };
  // down from Alpha, across, then down along Beta's right side into a port on that side: the head dangles
  const along = checkPage(page(card("a", "Alpha", 0, 0, 100, 60), card("b", "Beta", 200, 100, 100, 60), arrow("exitX=0.5;exitY=1;entryX=1;entryY=0.5;", [[50, 80], [300, 80]])), m, legend);
  // it does not go round Beta, which lies below and beside Alpha: it enters by a side that does not face Alpha
  assert.deepEqual(along, ['arrow e1 meets "Beta" along its side: enter it head-on', 'arrow e1 detours: it enters "Beta" by a side that does not face "Alpha"'], along.join("\n"));
  // out of Alpha's right side, then straight down along it
  const out = checkPage(page(card("a", "Alpha", 0, 0, 100, 60), card("b", "Beta", 200, 200, 100, 60), arrow("exitX=1;exitY=0.5;entryX=0;entryY=0.5;", [[100, 120]])), m, legend);
  assert.deepEqual(out, ['arrow e1 leaves "Alpha" along its side: leave it head-on'], out.join("\n"));
  // two cards 10 px apart: the one leg is too short for the head
  const short = checkPage(page(card("a", "Alpha", 0, 0, 100, 60), card("b", "Beta", 0, 70, 100, 60), arrow("exitX=0.5;exitY=1;entryX=0.5;entryY=0;")), m, legend);
  assert.deepEqual(short, ['arrow e1 meets "Beta" with a last leg of 10 px: keep 20 px'], short.join("\n"));
  const fine = checkPage(page(card("a", "Alpha", 0, 0, 100, 60), card("b", "Beta", 200, 100, 100, 60), arrow("exitX=0.5;exitY=1;entryX=0;entryY=0.5;", [[50, 130]])), m, legend);
  assert.deepEqual(fine, []);
});

test("an arrow that detours: far longer than its trip, or out of a side that does not face the other card while one that does is free", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const arrow = (style, pts) => { const c = e("e1", "", "a", "b", style); c.geo.points = pts; return c; };
  // out of Alpha's right side toward Beta, but down 270 px and back up first
  const loop = checkPage(page(card("a", "Alpha", 0, 200), card("b", "Beta", 300, 200), arrow("exitX=1;exitY=0.5;entryX=0;entryY=0.5;", [[150, 230], [150, 500], [250, 500], [250, 230]])), m, legend);
  assert.deepEqual(loop, ["arrow e1 detours: 740 px for a 200 px trip"], loop.join("\n"));
  // Beta lies wholly below Alpha: out of Alpha's right side and into Beta's, while both facing sides are free
  const hook = checkPage(page(card("a", "Alpha", 0, 0), card("b", "Beta", 0, 200), arrow("exitX=1;exitY=0.5;entryX=1;entryY=0.5;", [[140, 30], [140, 230]])), m, legend);
  assert.deepEqual(hook, ['arrow e1 detours: it leaves "Alpha" by a side that does not face "Beta"', 'arrow e1 detours: it enters "Beta" by a side that does not face "Alpha"'], hook.join("\n"));
  const fine = checkPage(page(card("a", "Alpha", 0, 0), card("b", "Beta", 0, 200), arrow("exitX=0.5;exitY=1;entryX=0.5;entryY=0;")), m, legend);
  assert.deepEqual(fine, []);
});

test("two arrows out of one side of a card leave it in the order of where they go", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const arrow = (id, target, style, pts) => { const c = e(id, "", "h", target, `jumpStyle=arc;${style}`); c.geo.points = pts; return c; };
  const cards = [card("h", "Hub", 300, 0), card("n", "Near", 200, 200), card("f", "Far", 0, 200)];
  // the upper port goes to the nearer card, so its turn down cuts across the lower one, which runs on to the far card
  const crossed = checkPage(page(...cards, arrow("e1", "n", "exitX=0;exitY=0.25;entryX=0.5;entryY=0;", [[250, 15]]), arrow("e2", "f", "exitX=0;exitY=0.75;entryX=0.5;entryY=0;", [[50, 45]])), m, legend);
  assert.deepEqual(crossed, ['arrows e1 and e2 leave "Hub" crossed: swap their ports'], crossed.join("\n"));
  const swapped = checkPage(page(...cards, arrow("e1", "n", "exitX=0;exitY=0.75;entryX=0.5;entryY=0;", [[250, 45]]), arrow("e2", "f", "exitX=0;exitY=0.25;entryX=0.5;entryY=0;", [[50, 15]])), m, legend);
  assert.deepEqual(swapped, [], swapped.join("\n"));
});

test("turnsBack counts a corner behind the exit side only within the card's span: a U-shape over to a card beside it is no turn back", () => {
  const r = { x: 0, y: 0, w: 240, h: 135 }, at = (pts) => pts.map(([x, y]) => ({ x, y }));
  assert.equal(turnsBack(at([[120, 0], [120, -40], [520, -40], [520, 100]]), r, "N"), false);
  assert.equal(turnsBack(at([[120, 0], [120, -40], [280, -40], [280, 300], [120, 300], [120, 400]]), r, "N"), true, "up, round the right side and back under the card");
  assert.equal(turnsBack(at([[40, 135], [40, 155], [-20, 155], [-20, -20], [600, -20], [600, 300]]), r, "S"), true, "down, round the left side and over the top: no corner within the span, a leg across it");
});

test("headOn: an end leg square to its side within 1 px, and 20 px long", () => {
  assert.equal(headOn({ x: 0, y: 0 }, { x: 0.5, y: 40 }, "S"), null);
  assert.equal(headOn({ x: 0, y: 0 }, { x: 2, y: 40 }, "S"), "along");
  assert.equal(headOn({ x: 0, y: 0 }, { x: 0, y: 12 }, "N"), "short");
  assert.equal(headOn({ x: 0, y: 0 }, { x: 30, y: 0 }, "N"), "along");
});

test("no false detours: an N to N U-shape when the facing side has no room, a self-loop, a corner port, ports 19.99 px apart", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const arrow = (id, s, d, style, pts = []) => { const c = e(id, "", s, d, style); c.geo.points = pts; return c; };
  // up from Alpha, across and down into Beta's top; the label needs 40 px more than the 160 px between their facing sides
  const u = arrow("e1", "a", "b", "exitX=0.5;exitY=0;entryX=0.5;entryY=0;", [[120, -40], [520, -40]]);
  u.value = "Sends the weekly orders and the bills";
  const ushape = checkPage(page(card("a", "Alpha", 0, 0, 240, 135), card("b", "Beta", 400, 100, 240, 135), u), m, legend);
  assert.deepEqual(ushape, [], ushape.join("\n"));
  // out of Alpha's right side, over it and into its left side
  const loop = checkPage(page(card("a", "Alpha", 0, 0, 240, 135), arrow("e1", "a", "a", "exitX=1;exitY=0.5;entryX=0;entryY=0.5;", [[280, 67.5], [280, -40], [-40, -40], [-40, 67.5]])), m, legend);
  assert.deepEqual(loop, [], loop.join("\n"));
  // from Alpha's top-left corner straight left to Beta's top-right corner: the leg runs along the top, so the ends are on the left and right sides
  const corner = checkPage(page(card("a", "Alpha", 300, 0), card("b", "Beta", 0, 0), arrow("e1", "a", "b", "exitX=0;exitY=0;entryX=1;entryY=0;")), m, legend);
  assert.deepEqual(corner, [], corner.join("\n"));
  // two ports 0.0833 of a 240 px side apart: 19.99 px
  const close = checkPage(page(card("h", "Hub", 0, 0, 240, 135), card("l", "Left", -200, 300), card("r", "Right", 300, 300),
    arrow("e1", "h", "l", "exitX=0.5;exitY=1;entryX=0.5;entryY=0;"), arrow("e2", "h", "r", "exitX=0.5833;exitY=1;entryX=0.5;entryY=0;")), m, legend);
  assert.deepEqual(close, [], close.join("\n"));
});

test("a two-point arrow is square to its side at both ends", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  // out of Alpha's bottom near its right corner, then straight right along that side into Beta's left side
  const out = checkPage(page(card("a", "Alpha", 0, 0), card("b", "Beta", 200, 30), e("e1", "", "a", "b", "exitX=0.9;exitY=1;entryX=0;entryY=0.5;")), m, legend).filter((p) => /along its side|leg of/.test(p));
  assert.deepEqual(out, ['arrow e1 leaves "Alpha" along its side: leave it head-on'], out.join("\n"));
});

test("the check reads no arrow's label as words in the way: a tall one between two cards still leaves their facing sides free", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  // Crane to Dock runs down between Alpha and Beta, its five-line label beside their facing sides; Alpha to Beta goes under them both
  const cd = e("cd", "Lifts\nthe\nloads\nall\nday", "c", "d", "exitX=0.5;exitY=1;entryX=0.5;entryY=0;");
  const ab = e("e1", "", "a", "b", "jumpStyle=arc;exitX=0.5;exitY=1;entryX=0.5;entryY=1;"); ab.geo.points = [[50, 100], [350, 100]];
  const out = checkPage(page(card("a", "Alpha", 0, 0), card("b", "Beta", 300, 0), card("c", "Crane", 150, -300), card("d", "Dock", 150, 300), cd, ab), m, legend).filter((p) => /does not face/.test(p));
  assert.deepEqual(out, ['arrow e1 detours: it leaves "Alpha" by a side that does not face "Beta"', 'arrow e1 detours: it enters "Beta" by a side that does not face "Alpha"'], out.join("\n"));
});

test("an arrow through a compartment that holds neither of its ends is named", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  const COMP = "rounded=1;fillColor=#F2F2F7;strokeColor=none;";
  const cells = (arrow) => page(card("a", "Alpha", 0, 100), card("b", "Beta", 500, 100), v("c", "", 200, 60, 120, 160, COMP),
    card("x", "Xray", 210, 160, 100, 40, ), card("y", "Yankee", 210, 320), e("e0", "", "x", "y"), arrow);
  const out = checkPage(cells(e("e1", "", "a", "b")), m, legend);
  assert.ok(out.some((p) => /arrow e1 passes through the box of/.test(p) && /route it round/.test(p)), out.join("\n"));
  // an arrow that holds one end inside the compartment passes it freely
  assert.ok(!checkPage(cells(e("e2", "", "a", "x")), m, legend).some((p) => /passes through/.test(p)));
});
