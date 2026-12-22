import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { checkPage } from "../engine/check.mjs";
import { loadDeps } from "../engine/deps.mjs";
import { createMetrics, loadFonts } from "../engine/metrics.mjs";
import { DriftError } from "../lib/likec4.mjs";
import { cloudIcons } from "../lib/cloudicons.mjs";
import { viewToPage } from "../lib/convert.mjs";
import { iconSvg } from "../lib/icons.mjs";
import { loadViews } from "../lib/likec4.mjs";
import { cachedRoot, SKIP, tmpDir } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const fixtures = path.join(import.meta.dirname, "fixtures");

let ctx;
const setup = async () => {
  if (ctx) return ctx;
  const deps = await loadDeps(cachedRoot());
  const metrics = createMetrics(loadFonts(assetsDir, deps.fontkit));
  const opts = { metrics, icons: (n) => iconSvg(n, deps.lucideDir), cloud: cloudIcons(deps.iconsDir) };
  const load = async (dir) => (await loadViews(path.join(fixtures, dir), deps)).views.find((v) => v.id === "production");
  return (ctx = { deps, metrics, opts, load, convert: (v) => viewToPage(v, opts) });
};
const cell = (page, id) => page.cells.find((c) => c.id === id);
const svgOf = (c) => Buffer.from(c.style.image.replace(/^data:image\/svg\+xml,/, ""), "base64").toString("utf8");

test("the stand-in runtime turns a provider icon module into SVG text, ids made unique per card", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps } = await setup();
  const icons = cloudIcons(deps.iconsDir);
  const a = icons.svg("aws:lambda", 1), b = icons.svg("aws:lambda", 2);
  assert.match(a, /^<svg [^>]*viewBox="0 0 80 80"/);
  assert.ok(a.endsWith("</svg>") && !/undefined|\[object/.test(a));
  const id = a.match(/\bid="([^"]+)"/)[1];
  assert.match(id, /__1$/);
  assert.ok(a.includes(`url(#${id})`) && b.includes(`url(#${id.replace(/__1$/, "__2")})`));
  for (const name of ["azure:app-services", "aws:rds", "gcp:administration", "tech:react"]) assert.match(icons.svg(name, 0), /^<svg /, name);
  for (const bad of ["aws:nope", "nope:lambda", "aws:../all", "aws:index", "aws", "aws:Lambda"]) assert.throws(() => icons.svg(bad, 0), { message: `unknown icon "${bad}"` }, bad);
});

const ids = (svg) => [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const refs = (svg) => [...svg.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] ?? m[2]);

test("ids that already end in -<n> stay distinct and every reference finds its element (gcp:iot-edge on cards 2 and 3)", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps } = await setup();
  const icons = cloudIcons(deps.iconsDir), seen = new Set();
  const original = ids(icons.svg("gcp:iot-edge", "0")).length;
  assert.ok(original >= 9, "the icon has Iot-Edge_svg__clip-path and its -2 to -9");
  for (const uid of ["2", "3"]) {
    const svg = icons.svg("gcp:iot-edge", uid), own = ids(svg);
    assert.equal(own.length, original);
    assert.equal(new Set(own).size, own.length, "unique inside the card");
    for (const id of own) { assert.ok(!seen.has(id), `${id} is used by one card only`); seen.add(id); }
    for (const r of refs(svg)) assert.ok(own.includes(r), `reference ${r} finds its element`);
  }
});

test("a non-square icon is fitted inside a square viewBox, centred (tech:nodejs)", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps } = await setup();
  const raw = fs.readFileSync(path.join(deps.iconsDir, "tech/nodejs.js"), "utf8").match(/viewBox:"([^"]+)"/)[1].split(/[ ,]+/).map(Number);
  assert.notEqual(raw[2], raw[3], "the logo is not square");
  const [x, y, w, h] = cloudIcons(deps.iconsDir).svg("tech:nodejs", 0).match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
  assert.equal(w, h);
  assert.equal(w, Math.max(raw[2], raw[3]));
  assert.ok(Math.abs((x + w / 2) - (raw[0] + raw[2] / 2)) < 1e-3 && Math.abs((y + h / 2) - (raw[1] + raw[3] / 2)) < 1e-3, "same centre");
});

test("an icon module in a shape the stand-in does not know is version drift, not a user error", () => {
  const dir = tmpDir("zumen-icons-");
  try {
    fs.mkdirSync(path.join(dir, "aws"));
    fs.writeFileSync(path.join(dir, "aws", "odd.js"), "export default () => '<svg/>';");
    assert.throws(() => cloudIcons(dir).svg("aws:odd", 0), DriftError);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("an icon on an element replaces the tile; the rest of the card and the check are unchanged", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, convert, metrics } = await setup();
  const plain = convert(await load("shop-deploy")), page = convert(await load("shop-cloud"));
  const named = { "prod.cluster.web.webapp": "App-Services", "prod.cluster.app.api": "Lambda_svg__", "prod.cluster.app.worker": "Lambda_svg__", // one icon twice: its ids stay unique
     "prod.dbhost.db": "RDS" };
  const seen = new Set();
  for (const [id, name] of Object.entries(named)) {
    const tile = cell(page, `n:${id}:tile`);
    assert.equal(tile.style.shape, "image", id);
    assert.deepEqual([tile.geo.width, tile.geo.height], [32, 32]);
    assert.equal(tile.style.fillColor, undefined, "no kind-coloured tile");
    assert.equal(cell(page, `n:${id}:glyph`), undefined, "no glyph");
    const svg = svgOf(tile);
    assert.match(svg, /^<svg /);
    for (const i of ids(svg)) { assert.ok(!seen.has(i), `id ${i} is used once`); seen.add(i); }
    assert.ok(svg.includes(name), `${id} shows its own icon`);
    // position, size and every other cell of the card are those of the page without icons
    const was = cell(plain, `n:${id}:tile`).geo;
    assert.deepEqual(tile.geo, was);
    for (const part of ["", ":title", ":type", ":d0"]) assert.deepEqual(cell(page, `n:${id}${part}`), cell(plain, `n:${id}${part}`), `${id}${part}`);
  }
  assert.deepEqual([...page.problems, ...checkPage(page, metrics, { kinds: page.kinds, legendKinds: page.legendKinds })], []);
});

test("the same model without its icons gives the page of Step 1, card by card", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, opts, metrics } = await setup();
  const withIcons = await load("shop-cloud"), plain = viewToPage(await load("shop-deploy"), opts);
  for (const n of withIcons.nodes) delete n.brand;
  assert.deepEqual(viewToPage(withIcons, { metrics, icons: opts.icons }).cells, plain.cells);
});

test("a compartment with an icon shows it in place of its glyph", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, convert } = await setup();
  const view = await load("shop-deploy");
  view.nodes.find((n) => n.id === "prod").brand = "azure:app-services";
  const g = cell(convert(view), "n:prod:glyph");
  assert.equal(g.style.shape, "image");
  assert.match(svgOf(g), /App-Services/);
});

test("an unknown icon name in the model is refused by LikeC4 itself, naming it (a model error, exit 2)", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { deps } = await setup();
  const dir = tmpDir("zumen-icons-");
  try {
    for (const f of ["spec.c4", "model.c4"]) fs.copyFileSync(path.join(fixtures, "shop-cloud", f), path.join(dir, f));
    fs.writeFileSync(path.join(dir, "deployment.c4"), fs.readFileSync(path.join(fixtures, "shop-cloud/deployment.c4"), "utf8").replace("aws:rds", "aws:nope"));
    const { errors, views } = await loadViews(dir, deps);
    assert.deepEqual(views, []);
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /aws:nope/);
    assert.equal(errors[0].file, "deployment.c4");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a name the icon package lacks (LikeC4 let it through) is a check problem naming it, and the card keeps its default look", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const { load, convert } = await setup();
  const view = await load("shop-cloud");
  view.nodes.find((n) => n.id === "prod.dbhost.db").brand = "aws:nope";
  const page = convert(view);
  assert.ok(page.problems.some((p) => p.startsWith('unknown icon "aws:nope" on "Shop Database"')), page.problems.join("|"));
  assert.ok(cell(page, "n:prod.dbhost.db:glyph"));
  assert.ok(cell(page, "n:prod.dbhost.db:tile").style.fillColor.includes("#30B0C7"));
});
