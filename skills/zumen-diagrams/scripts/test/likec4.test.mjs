import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadDeps } from "../engine/deps.mjs";
import { DriftError, loadViews, normalize } from "../lib/likec4.mjs";
import { cachedRoot, SKIP, tmpDir } from "./helpers.mjs";

const root = cachedRoot();
const fixtures = path.join(import.meta.dirname, "fixtures");
const golden = path.join(fixtures, "shop.views.json");

test("loadViews: shop fixture matches the golden", { skip: root ? false : SKIP }, async () => {
  const { errors, views } = await loadViews(path.join(fixtures, "shop"), await loadDeps(root));
  assert.deepEqual(errors, []);
  assert.deepEqual(views.map((v) => v.id), ["checkout", "checkoutPaths", "checkoutDiagram", "receipts", "context", "containers"]);
  if (process.env.WRITE_GOLDEN) fs.writeFileSync(golden, JSON.stringify(views, null, 1) + "\n");
  assert.deepEqual(views, JSON.parse(fs.readFileSync(golden, "utf8")));
});

test("loadViews: a syntax error comes back with file and line", { skip: root ? false : SKIP }, async () => {
  const dir = tmpDir("zumen-bad-");
  try {
    fs.writeFileSync(path.join(dir, "bad.c4"), "specification { element thing }\nmodel {\n  a = thing 'A'\n  b = widget 'B'\n  c = thing 'C'\n}\n");
    const { errors } = await loadViews(dir, await loadDeps(root));
    assert.equal(errors.length, 1);
    assert.equal(errors[0].file, "bad.c4");
    assert.equal(errors[0].line, 4);
    assert.match(errors[0].message, /\S/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const raw = () => ({
  id: "v", title: "V", _type: "element", autoLayout: { direction: "TB" },
  nodes: [
    { id: "a", parent: null, kind: "k", title: "A", x: 0, y: 0, width: 100, height: 50, children: [], style: {} },
    { id: "b", parent: null, kind: "k", title: "B", x: 0, y: 200, width: 100, height: 50, children: [], style: {},
      technology: "T", description: { txt: "d" }, metadata: { glyph: "server" } },
  ],
  edges: [{ id: "e", source: "a", target: "b", label: "[...]", relations: ["r1", "r2"], color: "gray", line: "dashed",
    points: [[50, 50], [51, 90], [49, 160], [50, 200]] }],
});
const rels = { r1: { title: "one", technology: "X" }, r2: { title: "two", technology: null } };

test("normalize: missing width is a DriftError naming the key", () => {
  const r = raw();
  delete r.nodes[0].width;
  assert.throws(() => normalize(r, rels), (e) => e instanceof DriftError && e.key === "nodes[].width" && e.exitCode === 4);
});

test("normalize: merged label, relations, glyph, orthogonal points", () => {
  const v = normalize(raw(), rels);
  assert.deepEqual(v.nodes[1], { id: "b", parent: null, kind: "k", title: "B", technology: "T", description: "d",
    x: 0, y: 200, w: 100, h: 50, compound: false, icon: "server", style: {} });
  assert.equal(v.nodes[0].icon, null);
  const e = v.edges[0];
  assert.equal(e.label, "one, two");
  assert.deepEqual(e.relations, [{ title: "one", technology: "X" }, { title: "two", technology: null }]);
  assert.deepEqual(e.points, [[50, 50], [50, 200]]);
  assert.equal(v.type, "element");
  assert.equal(v.variant, "diagram");
  assert.equal(v.flow, null);
});

test("normalize: merged relations past the word limit read '<first> and N more', technologies once each", () => {
  const r = raw();
  r.edges[0].relations = ["r1", "r2", "r3", "r4"];
  const many = { r1: { title: "Plans the weekly menus", technology: "Web" }, r2: { title: "Orders the groceries", technology: "HTTPS" },
    r3: { title: "Checks the pantry stock", technology: "Web" }, r4: { title: "Prints the shopping list", technology: null } };
  const e = normalize(r, many).edges[0];
  assert.equal(e.label, "Plans the weekly menus and 3 more");
  assert.equal(e.technology, "Web, HTTPS");
  assert.equal(e.relations.length, 4, "every relation is still listed");
  assert.equal(normalize(raw(), rels).edges[0].label, "one, two", "a short joined label stays whole");
  const one = { r1: { title: "Plans the weekly menus for every kitchen and every one of its shifts", technology: null }, r2: { title: "Plans the weekly menus for every kitchen and every one of its shifts", technology: null } };
  assert.equal(normalize(raw(), one).edges[0].label, one.r1.title, "one long title never reads 'and 0 more'");
});

test("normalize: a diagonal gets one elbow, vertical first for TopBottom", () => {
  const r = raw();
  r.edges[0].points = [[50, 50], [150, 60], [200, 110], [250, 225]];
  r.nodes[1].x = 250; r.nodes[1].y = 200;
  assert.deepEqual(normalize(r, rels).edges[0].points, [[50, 50], [50, 225], [250, 225]]);
});

test("normalize: dynamic sequence view keeps flow and actor order", () => {
  const r = raw();
  r.edges = ["s1", "s2", "s3"].map((id) => ({ ...r.edges[0], id }));
  Object.assign(r, { _type: "dynamic", variant: "sequence",
    flow: ["s1", { _type: "alt", flow: [{ _type: "alt-when", title: "x", flow: ["s2"] }] }, { _type: "loop", title: "l", flow: ["s3"] }],
    sequenceLayout: { actors: [{ id: "b" }, { id: "a" }] } });
  const v = normalize(r, rels);
  assert.equal(v.variant, "sequence");
  assert.deepEqual(v.actors, ["b", "a"]);
  assert.deepEqual(v.flow, ["s1", { type: "alt", title: null, flow: [{ type: "when", title: "x", flow: ["s2"] }] },
    { type: "loop", title: "l", flow: ["s3"] }]);
});

test("loadViews: untitled and deployment views load", { skip: root ? false : SKIP }, async () => {
  const dir = tmpDir("zumen-dep-");
  try {
    fs.writeFileSync(path.join(dir, "m.c4"), `specification {
  element thing
  deploymentNode server
}
model { a = thing 'A'
  b = thing 'B'
  a -> b 'uses' }
deployment { env = server 'Prod' { s1 = server 'S1' { instanceOf a } s2 = server 'S2' { instanceOf b } } }
views {
  view plain { include * }
  deployment view prod { include env.** }
}
`);
    const { errors, views } = await loadViews(dir, await loadDeps(root));
    assert.deepEqual(errors, []);
    const plain = views.find((v) => v.id === "plain");
    assert.equal(plain.title, "plain");
    const prod = views.find((v) => v.id === "prod");
    assert.equal(prod.type, "deployment");
    assert.ok(prod.nodes.length >= 3);
    for (const n of prod.nodes) assert.equal(typeof n.title, "string");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("normalize: a two-point edge near a corner stays axis-aligned with ends on the box sides", () => {
  const r = raw();
  r.nodes[1].x = 40; // b spans x 40..140; the endpoint at x=2 clamps to 52
  r.edges[0].relations = [];
  r.edges[0].label = "x";
  r.edges[0].points = [[90, 50], [91, 120], [92, 170], [2, 200]];
  const pts = normalize(r, {}).edges[0].points;
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i][0] === pts[i - 1][0] || pts[i][1] === pts[i - 1][1], JSON.stringify(pts));
  assert.equal(pts[0][1], 50);
  assert.equal(pts.at(-1)[1], 200);
  assert.ok(pts.at(-1)[0] >= 52 && pts.at(-1)[0] <= 128);
});

test("normalize: technology comes from the relations that make the label", () => {
  const r = raw();
  r.edges[0].label = "Buys goods";
  r.edges[0].relations = ["d", "n"];
  const rl = { d: { title: "Buys goods", technology: null, source: "a", target: "b" },
    n: { title: "Browses", technology: "HTTPS", source: "a.x", target: "b" } };
  assert.equal(normalize(r, rl).edges[0].technology, null);
  rl.d.technology = "SMTP";
  assert.equal(normalize(r, rl).edges[0].technology, "SMTP");
  r.edges[0].label = "[...]";
  assert.equal(normalize(r, rl).edges[0].technology, "SMTP, HTTPS");
});

test("loadViews: an edge has a line only when its relation sets one", { skip: root ? false : SKIP }, async () => {
  const { errors, views } = await loadViews(path.join(fixtures, "lines"), await loadDeps(root));
  assert.deepEqual(errors, []);
  const line = (label) => views[0].edges.find((e) => e.label === label).style.line;
  assert.equal(line("Plain"), undefined);
  assert.equal(line("Dotted"), "dotted");
  // the shop model sets none
  const shop = await loadViews(path.join(fixtures, "shop"), await loadDeps(root));
  assert.ok(shop.views.every((v) => v.edges.every((e) => e.style.line === undefined)));
});
