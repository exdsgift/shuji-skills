import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { cachedRoot, SKIP, tmpDir } from "./helpers.mjs";

const cli = path.resolve(import.meta.dirname, "../zumen.mjs");
const fixtures = path.join(import.meta.dirname, "fixtures");
const shop = path.join(fixtures, "shop");
const cache = cachedRoot() ? path.dirname(cachedRoot()) : null;
const skip = cache ? false : SKIP;

// Home and temp are fresh folders, so nothing a run writes lands in the user's; the cache is the real one, so nothing installs.
const box = tmpDir("zumen-run-");
after(() => fs.rmSync(box, { recursive: true, force: true }));
const home = path.join(box, "home"), tmp = path.join(box, "tmp"), work = path.join(box, "work");
for (const d of [home, tmp, work]) fs.mkdirSync(d);
const run = (args, extra = {}, cwd = work) => {
  const r = spawnSync(process.execPath, [cli, ...args], {
    cwd, encoding: "utf8", timeout: 240000,
    env: { ...process.env, HOME: home, USERPROFILE: home, TMP: tmp, TEMP: tmp, TMPDIR: tmp, ZUMEN_CACHE: cache, ...extra },
  });
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr };
};
const names = (d) => fs.readdirSync(d).sort();
const model = (name, files) => {
  const d = path.join(work, name);
  fs.mkdirSync(d, { recursive: true });
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(d, f), text);
  return d;
};
const spec = fs.readFileSync(path.join(shop, "spec.c4"), "utf8");

test("shop: exit 0, drawio with 6 pages, 24 view files, model copied", { skip }, () => {
  const out = path.join(box, "shop-out");
  const r = run([shop, "--out", out]);
  assert.equal(r.code, 0, r.all);
  assert.deepEqual(names(out), ["layout.json", "model", "shop-c4.drawio", "views"]);
  assert.equal([...fs.readFileSync(path.join(out, "shop-c4.drawio"), "utf8").matchAll(/<diagram /g)].length, 6);
  assert.equal(names(path.join(out, "views")).length, 24);
  assert.deepEqual(names(path.join(out, "model")), ["dynamic.c4", "model.c4", "spec.c4"]);
  assert.match(r.out, /context-light\.png/);
  assert.match(r.out, /Run time: [\d.]+ s/);
  const svg = fs.readFileSync(path.join(out, "views", "context-light.svg"), "utf8");
  assert.match(svg, /<title>System Context<\/title>/);
  assert.match(svg, /<desc>[^<]*Customer[^<]*<\/desc>/);
});

test("a broken model exits 2 with file and line", { skip }, () => {
  const d = model("broken", { "spec.c4": spec, "model.c4": "model {\n  a = nosuchkind 'A'\n}\n" });
  const r = run([d, "--out", path.join(box, "broken-out")]);
  assert.equal(r.code, 2, r.all);
  assert.match(r.all, /model\.c4:\d+/);
});

test("an unknown --view exits 2 and lists the views", { skip }, () => {
  const r = run([shop, "--view", "nope", "--out", path.join(box, "nope-out")]);
  assert.equal(r.code, 2, r.all);
  assert.match(r.all, /checkout, checkoutPaths, checkoutDiagram, receipts, context, containers/);
});

test("a model with only the automatic index view exits 2", { skip }, () => {
  const d = model("noviews", { "spec.c4": spec, "model.c4": "model {\n  s = softwareSystem 'S'\n}\n" });
  const r = run([d, "--out", path.join(box, "noviews-out")]);
  assert.equal(r.code, 2, r.all);
  assert.match(r.all, /no view of its own/);
});

test("an unwritable cache exits 3", () => {
  const file = path.join(box, "afile");
  fs.writeFileSync(file, "x");
  const r = run([shop, "--out", path.join(box, "env-out")], { ZUMEN_CACHE: path.join(file, "cache") });
  assert.equal(r.code, 3, r.all);
});

test("a page the check rejects exits 1 and still writes the files", { skip }, () => {
  const d = model("buzz", { "spec.c4": spec, "model.c4": `model {
  s = softwareSystem 'Shop' { description 'A seamless way to buy goods.' }
}
views {
  view main { title 'Main' include * }
}
` });
  const out = path.join(box, "buzz-out");
  const r = run([d, "--out", out]);
  assert.equal(r.code, 1, r.all);
  assert.match(r.out, /seamless/i);
  assert.ok(fs.existsSync(path.join(out, "views", "main-light.png")));
});

test("save, then shop-plus in place, then --relayout for one view", { skip }, () => {
  let r = run([shop, "--save"]);
  assert.equal(r.code, 0, r.all);
  const saved = path.join(home, "Downloads", "diagrams", "shop-c4");
  assert.ok(fs.existsSync(path.join(saved, "shop-c4.drawio")));
  assert.ok(!fs.existsSync(path.join(tmp, "shuji", "zumen-diagrams", "shop-c4")), "draft is gone");

  const layout = () => JSON.parse(fs.readFileSync(path.join(saved, "layout.json"), "utf8")).views;
  const before = layout();
  assert.equal(run([path.join(fixtures, "shop-plus")]).code, 2, "shop-plus drops dynamic.c4: the saved model/ would lose it");
  r = run([path.join(fixtures, "shop-plus"), "--force"]);
  assert.equal(r.code, 0, r.all);
  assert.match(r.out, new RegExp(`Output folder: ${saved.replaceAll("\\", "\\\\")}`));
  assert.match(r.out, /moved: shop\.\w+ \(added\)/);
  assert.ok(Object.keys(layout().containers.nodes).length > Object.keys(before.containers.nodes).length);

  // edit one node of each view in the saved layout, then relayout one view
  const file = path.join(saved, "layout.json"), data = JSON.parse(fs.readFileSync(file, "utf8"));
  const pick = (v) => Object.keys(data.views[v].nodes)[0];
  const edited = {};
  for (const v of ["context", "containers"]) { data.views[v].nodes[pick(v)].x += 37; edited[v] = data.views[v].nodes[pick(v)].x; }
  fs.writeFileSync(file, JSON.stringify(data));
  const freshOut = path.join(box, "fresh-out");
  assert.equal(run([path.join(fixtures, "shop-plus"), "--out", freshOut]).code, 0);
  const fresh = JSON.parse(fs.readFileSync(path.join(freshOut, "layout.json"), "utf8")).views;

  r = run([path.join(fixtures, "shop-plus"), "--relayout", "containers"]);
  assert.equal(r.code, 0, r.all);
  assert.equal(layout().containers.nodes[pick("containers")].x, fresh.containers.nodes[pick("containers")].x, "containers is back at the fresh position");
  assert.equal(layout().context.nodes[pick("context")].x, edited.context, "context keeps the edited position");
});

test("a kept route that is routed again is named once per view", { skip }, () => {
  const out = path.join(box, "again-out");
  assert.equal(run([shop, "--out", out]).code, 0);
  const file = path.join(out, "layout.json"), data = JSON.parse(fs.readFileSync(file, "utf8"));
  const calls = data.views.containers.edges["shop.webapp->shop.api#1"], [[x, y0], [, y1]] = calls.points, m = Math.round((y0 + y1) / 2);
  calls.points = [[x, y0], [x, m], [x + 10, m], [x + 10, y1]]; // a 10 px jog: the kept route breaks a rule and is released
  fs.writeFileSync(file, JSON.stringify(data));
  const r = run([shop, "--out", out]);
  assert.equal(r.code, 0, r.all);
  assert.match(r.out, /containers \(Containers\): clean\n(  .*\n)*?  routed again: Calls\n/);
  assert.equal([...r.out.matchAll(/routed again/g)].length, 1, r.out);
  assert.doesNotMatch(run([shop, "--out", out]).out, /routed again/, "a run that keeps every route names none");
});

test("--out X --save copies X and keeps it", { skip }, () => {
  const out = path.join(box, "mine-out");
  const r = run([shop, "--out", out, "--save", "--name", "mine-c4"]);
  assert.equal(r.code, 0, r.all);
  assert.ok(fs.existsSync(path.join(out, "mine-c4.drawio")), "the folder passed with --out stays");
  assert.ok(fs.existsSync(path.join(home, "Downloads", "diagrams", "mine-c4", "mine-c4.drawio")));
});

test("--install alone exits 0", { skip }, () => {
  const r = run(["--install"]);
  assert.equal(r.code, 0, r.all);
});

test("an unknown --relayout id exits 2 and lists the views", { skip }, () => {
  const r = run([shop, "--relayout", "nope", "--out", path.join(box, "rl-out")]);
  assert.equal(r.code, 2, r.all);
  assert.match(r.all, /context, containers/);
});

test("--view draws one view but the drawio and layout keep every page", { skip }, () => {
  const out = path.join(box, "view-out");
  const r = run([shop, "--view", "context", "--out", out]);
  assert.equal(r.code, 0, r.all);
  assert.deepEqual(names(path.join(out, "views")).filter((f) => f.endsWith(".png")), ["context-dark.png", "context-light.png"]);
  assert.equal([...fs.readFileSync(path.join(out, "shop-c4.drawio"), "utf8").matchAll(/<diagram /g)].length, 6);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(out, "layout.json"), "utf8")).views).sort(), ["checkoutDiagram", "checkoutPaths", "containers", "context"]); // a sequence view saves nothing
});

test("a sequence view is drawn and saves no layout entry", { skip }, () => {
  const d = model("seq", { "spec.c4": spec, "model.c4": `model {
  customer = person 'Customer' { description 'Buys goods.' }
  shop = softwareSystem 'Shop' { description 'Sells goods.' }
  customer -> shop 'Orders'
}
views {
  view main { title 'Main' include * }
  dynamic view flow { title 'Flow' variant sequence
    customer -> shop 'Orders'
  }
}
` });
  const out = path.join(box, "seq-out");
  fs.mkdirSync(out);
  const entry = { nodes: { a: { x: 1, y: 2, w: 3, h: 4 } }, edges: {} };
  fs.writeFileSync(path.join(out, "layout.json"), JSON.stringify({ version: 1, views: { flow: entry } }));
  const r = run([d, "--out", out]);
  assert.equal(r.code, 0, r.all);
  assert.match(r.out, /flow \(Flow\): clean/);
  assert.ok(fs.existsSync(path.join(out, "views", "flow-light.png")));
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, "layout.json"), "utf8")).views.flow, undefined);
});

const simple = (title) => `model {
  customer = person 'Customer' { description 'Buys goods.' }
  shop = softwareSystem '${title}' { description 'Sells goods.' }
  customer -> shop 'Orders'
}
views {
  view main { title 'Main' include * }
}
`;
// a project is a folder with .git; the model may live in it or outside it
const project = (name) => {
  const d = path.join(box, name);
  fs.mkdirSync(path.join(d, ".git"), { recursive: true });
  return d;
};

test("a run never writes into another diagram's folder without --force", { skip }, () => {
  const proj = project("proj3");
  const held = path.join(proj, "diagrams", "shop-c4", "model");
  fs.mkdirSync(held, { recursive: true });
  fs.writeFileSync(path.join(held, "spec.c4"), spec);
  fs.writeFileSync(path.join(held, "model.c4"), simple("Shop"));
  fs.writeFileSync(path.join(held, "notes.c4"), "// mine\n");
  const other = model("ingest-model", { "spec.c4": spec, "model.c4": simple("Ingest") });
  let r = run([other, "--name", "shop-c4"], {}, proj);
  assert.equal(r.code, 2, r.all);
  assert.match(r.all, /different diagram/);
  assert.match(r.all, /--force/);
  assert.deepEqual(names(held), ["model.c4", "notes.c4", "spec.c4"]);
  assert.ok(!fs.existsSync(path.join(proj, "diagrams", "shop-c4", "views")), "nothing was written");
  r = run([other, "--name", "shop-c4", "--force"], {}, proj);
  assert.equal(r.code, 0, r.all);
  assert.deepEqual(names(held), ["model.c4", "spec.c4"]);
});

test("another diagram with the same file names is still refused: the files' content tells them apart", { skip }, () => {
  const proj = project("proj4");
  const held = path.join(proj, "diagrams", "shop-c4", "model");
  fs.mkdirSync(held, { recursive: true });
  fs.writeFileSync(path.join(held, "spec.c4"), spec);
  fs.writeFileSync(path.join(held, "model.c4"), simple("Shop"));
  const other = model("ingest-model-2", { "spec.c4": spec, "model.c4": simple("Ingest") });
  const r = run([other, "--name", "shop-c4"], {}, proj);
  assert.equal(r.code, 2, r.all);
  assert.match(r.all, /different diagram/);
  assert.equal(fs.readFileSync(path.join(held, "model.c4"), "utf8"), simple("Shop"));
});

test("a model kept inside the project is never copied, first run or later", { skip }, () => {
  const proj = project("proj");
  const arch = path.join(proj, "arch");
  fs.mkdirSync(arch);
  fs.writeFileSync(path.join(arch, "spec.c4"), spec);
  fs.writeFileSync(path.join(arch, "model.c4"), simple("Web App"));
  let r = run([arch, "--save"], {}, proj);
  assert.equal(r.code, 0, r.all);
  const saved = path.join(proj, "diagrams", "shop-c4");
  assert.ok(fs.existsSync(path.join(saved, "shop-c4.drawio")));
  assert.ok(!fs.existsSync(path.join(saved, "model")), "no copy on --save");
  fs.writeFileSync(path.join(arch, "model.c4"), simple("Storefront"));
  r = run([arch], {}, proj);
  assert.equal(r.code, 0, r.all);
  assert.ok(!fs.existsSync(path.join(saved, "model")), "no copy on the next run");
  assert.match(fs.readFileSync(path.join(saved, "shop-c4.drawio"), "utf8"), /Storefront/);

  // the model at the repository root: the second run must not meet a copy of it
  const flat = project("proj2");
  fs.writeFileSync(path.join(flat, "spec.c4"), spec);
  fs.writeFileSync(path.join(flat, "model.c4"), simple("Shop"));
  for (let i = 0; i < 2; i++) assert.equal(run([flat, "--save"], {}, flat).code, 0, `run ${i + 1}`);
  assert.ok(!fs.existsSync(path.join(flat, "diagrams", "shop-c4", "model")));
});

test("a model outside the project is still copied into the saved folder", { skip }, () => {
  const proj = project("proj4");
  const outside = model("outside-model", { "spec.c4": spec, "model.c4": simple("Shop") });
  assert.equal(run([outside, "--save"], {}, proj).code, 0);
  assert.deepEqual(names(path.join(proj, "diagrams", "shop-c4", "model")), ["model.c4", "spec.c4"]);
});

test("an unknown glyph exits 2 with one line naming the element and the glyph", { skip }, () => {
  const d = model("badglyph", { "spec.c4": spec, "model.c4": simple("Shop").replace("'Sells goods.' }", "'Sells goods.' metadata { glyph 'nosuchglyph' } }") });
  const r = run([d, "--out", path.join(box, "badglyph-out")]);
  assert.equal(r.code, 2, r.all);
  assert.match(r.err, /^no Lucide glyph named "nosuchglyph".* on "Shop"$/m);
  assert.doesNotMatch(r.err, /\bat \S+ \(|file:\/\//, "no stack trace");
});

test("pictures of a view the model no longer has are removed; other files stay", { skip }, () => {
  const out = path.join(box, "stale-out");
  const d = model("stale", { "spec.c4": spec, "model.c4": simple("Shop") });
  assert.equal(run([d, "--out", out]).code, 0);
  const views = path.join(out, "views");
  for (const f of ["gone-light.png", "gone-dark.svg", "notes.png", "gone.txt"]) fs.writeFileSync(path.join(views, f), "x");
  assert.equal(run([d, "--out", out]).code, 0);
  assert.deepEqual(names(views), ["gone.txt", "main-dark.png", "main-dark.svg", "main-light.png", "main-light.svg", "notes.png"]);
});

test("the sandbox's temp holds no file after the runs", () => {
  // the emptied shuji/zumen-diagrams folders stay; any file would be a leftover
  const files = fs.readdirSync(tmp, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory());
  assert.deepEqual(files.map((e) => e.name), []);
});
