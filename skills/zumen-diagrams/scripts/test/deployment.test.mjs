import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { checkPage } from "../engine/check.mjs";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { viewToPage } from "../lib/convert.mjs";
import { iconSvg } from "../lib/icons.mjs";
import { loadViews, normalize } from "../lib/likec4.mjs";
import { mergeView, snapshot } from "../lib/stability.mjs";
import { cachedRoot, SKIP, tmpDir } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const fixtures = path.join(import.meta.dirname, "fixtures");
const ld = (l, d) => `light-dark(${l},${d})`;

let ctx;
const setup = async () => {
  if (ctx) return ctx;
  const deps = await loadDeps(cachedRoot());
  const metrics = createMetrics(loadFonts(assetsDir, deps.fontkit));
  const opts = { metrics, icons: (n) => iconSvg(n, deps.lucideDir) };
  const load = async (dir) => { const r = await loadViews(dir, deps); assert.deepEqual(r.errors, []); return r.views.find((v) => v.id === "production"); };
  return (ctx = { metrics, load, convert: (v) => viewToPage(v, opts) });
};
const need = (page, id) => { const c = page.cells.find((c) => c.id === id); assert.ok(c, `no cell ${id}`); return c; };
const problemsOf = (page, metrics) => [...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })];
const inside = (c, o) => c.geo.x >= o.geo.x && c.geo.y >= o.geo.y && c.geo.x + c.geo.width <= o.geo.x + o.geo.width && c.geo.y + c.geo.height <= o.geo.y + o.geo.height;

test("deployment view: environment and nodes are nested compartments, instances are cards in them", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, convert } = await setup();
  const view = await load(path.join(fixtures, "shop-deploy")), page = convert(view);
  assert.equal(view.type, "deployment");
  assert.equal(need(page, "eyebrow").value, "C4 · DEPLOYMENT");

  // outer filled, inner outlined, dashed only where the node is logical
  const env = need(page, "n:prod"), cluster = need(page, "n:prod.cluster"), web = need(page, "n:prod.cluster.web"), db = need(page, "n:prod.dbhost");
  assert.equal(env.style.fillColor, ld("#F2F2F7", "#1C1C1E"));
  assert.equal(env.style.dashed, undefined);
  for (const c of [cluster, web, db]) { assert.equal(c.style.fillColor, "none"); assert.equal(c.style.strokeColor, ld("#D1D1D6", "#3A3A3C")); }
  assert.equal(cluster.style.dashed, "1");
  assert.equal(cluster.style.dashPattern, "6 4"); // bento's dash for a logical boundary
  assert.equal(web.style.dashed, undefined);
  assert.equal(db.style.dashed, undefined);

  // headed NAME · KIND
  assert.equal(need(page, "n:prod:title").value, "PRODUCTION · ENVIRONMENT");
  assert.equal(need(page, "n:prod.cluster:title").value, "KUBERNETES CLUSTER · NODE");
  assert.equal(need(page, "n:prod.cluster.web:title").value, "WEB PODS · NODE");
  assert.equal(need(page, "n:prod.dbhost:title").value, "MANAGED DATABASE · NODE");

  // deployed containers are cards, drawn as the element they deploy, inside their node
  const cards = { "n:prod.cluster.web.webapp": ["Container: React", web], "n:prod.cluster.app.api": ["Container: Node.js", need(page, "n:prod.cluster.app")],
    "n:prod.cluster.app.worker": ["Container: Node.js", need(page, "n:prod.cluster.app")], "n:prod.dbhost.db": ["Database: PostgreSQL", db] };
  for (const [id, [type, home]] of Object.entries(cards)) {
    const c = need(page, id);
    assert.equal(c.geo.width, 240);
    assert.equal(need(page, `${id}:type`).value, `[${type}]`);
    assert.ok(inside(c, home) && inside(c, env), `${id} sits inside its node and the environment`);
  }
  assert.equal(need(page, "n:prod.dbhost.db:tile").style.fillColor, ld("#30B0C7", "#40C8E0"));
  assert.equal(need(page, "n:prod.cluster.web.webapp:tile").style.fillColor, ld("#007AFF", "#0A84FF"));
  assert.ok(page.cells.every((c) => !/instance/i.test(String(c.value))), "no card is called Instance");

  assert.deepEqual(problemsOf(page, ctx.metrics), []);
});

test("deployment view: adding a node keeps every other element where it was", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, convert, metrics } = await setup();
  const before = await load(path.join(fixtures, "shop-deploy")), saved = snapshot(before, convert(before));
  const dir = tmpDir("zumen-dep-");
  try {
    for (const f of ["spec.c4", "model.c4"]) fs.copyFileSync(path.join(fixtures, "shop-deploy", f), path.join(dir, f));
    fs.writeFileSync(path.join(dir, "deployment.c4"), fs.readFileSync(path.join(fixtures, "shop-deploy/deployment.c4"), "utf8")
      .replace("    dbhost = node", "    queuehost = node 'Queue Host' {\n      instanceOf shop.jobs\n    }\n    dbhost = node"));
    const after = await load(dir);
    assert.ok(after.nodes.some((n) => n.id === "prod.queuehost.jobs"));
    const { view, moved } = mergeView(structuredClone(after), saved);
    assert.deepEqual(moved.filter((m) => m.reason === "added").map((m) => m.id).sort(), ["prod.queuehost", "prod.queuehost.jobs"]);
    const shifted = new Set(moved.filter((m) => m.reason === "shifted").map((m) => m.id));
    assert.deepEqual([...shifted].sort(), ["prod"], "only these nodes were pushed or grown to make room");
    for (const [id, s] of Object.entries(saved.nodes)) {
      if (shifted.has(id)) continue;
      const n = view.nodes.find((n) => n.id === id);
      assert.ok(Math.abs(n.x - s.x) <= 1 && Math.abs(n.y - s.y) <= 1, `${id} stayed`);
    }
    assert.deepEqual(problemsOf(convert(view), metrics), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("normalize: a deployed instance takes the kind and glyph of the element it instantiates", () => {
  const n = (id, extra) => ({ id, x: 0, y: 0, width: 240, height: 135, children: [], ...extra });
  const raw = { id: "v", _type: "deployment", nodes: [n("a.db", { kind: "instance", modelRef: "shop.db" }), n("a.x", { kind: "instance", modelRef: "gone" }), n("a.h", { kind: "node" })], edges: [] };
  const v = normalize(raw, {}, { "shop.db": { kind: "database", glyph: "hard-drive" } });
  assert.deepEqual(v.nodes.map((x) => [x.kind, x.icon]), [["database", "hard-drive"], ["instance", null], ["node", null]]);
});

test("a relation declared in the deployment block is drawn, and the run exits 0", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, convert } = await setup();
  const view = await load(path.join(fixtures, "shop-deploy"));
  const e = view.edges.find((e) => e.label === "Hands off jobs");
  assert.ok(e, "the deployment relation is an edge");
  assert.equal(e.technology, "AMQP");
  assert.equal(need(convert(view), `e:${e.id}`).value, "Hands off jobs\n[AMQP]");
  const out = tmpDir("zumen-deprun-");
  try {
    const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, "../zumen.mjs"), path.join(fixtures, "shop-deploy"), "--out", path.join(out, "o")],
      { encoding: "utf8", timeout: 240000, env: { ...process.env, ZUMEN_CACHE: path.dirname(cachedRoot()) } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
