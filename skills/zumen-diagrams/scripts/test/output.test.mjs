import { test } from "node:test";
import { tmpDir } from "./helpers.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { draftDir, projectRoot, savedDir, resolveOut, save } from "../lib/output.mjs";

const win = process.platform === "win32";
function sandbox(t) {
  const root = tmpDir("zumen é out-");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const [home, other, tmp, tmp2, tmp3] = ["home dir", "other", "tmp", "tmp2", "tmp3"].map((d) => path.join(root, d));
  for (const d of [home, other, tmp, tmp2, tmp3]) fs.mkdirSync(d);
  return { root, home, other, tmp, tmp2, tmp3, env: { HOME: home, USERPROFILE: home, TMPDIR: tmp, TEMP: tmp, TMP: tmp } };
}
const mkdraft = (s, model, extra = {}) => {
  const d = draftDir("sys-c4", s.env);
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(path.join(d, "model"), { recursive: true });
  fs.writeFileSync(path.join(d, "model", "a.c4"), model);
  fs.writeFileSync(path.join(d, "layout.json"), "{}");
  for (const [f, c] of Object.entries(extra)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), c); }
  return d;
};
const proj = (s) => { const cwd = path.join(s.root, "p"); fs.mkdirSync(path.join(cwd, ".git"), { recursive: true }); return { name: "sys-c4", cwd, env: s.env }; };
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");

test("env sources: home and temp", (t) => {
  const s = sandbox(t);
  assert.equal(draftDir("n", { TEMP: s.tmp, TMP: s.tmp2, TMPDIR: s.tmp3 }), path.join(s.tmp, "shuji", "zumen-diagrams", "n"));
  assert.equal(draftDir("n", { TMP: s.tmp2, TMPDIR: s.tmp3 }), path.join(s.tmp2, "shuji", "zumen-diagrams", "n"));
  assert.equal(draftDir("n", { TMPDIR: s.tmp3 }), path.join(s.tmp3, "shuji", "zumen-diagrams", "n"));
  assert.equal(draftDir("n", {}), path.join(os.tmpdir(), "shuji", "zumen-diagrams", "n"));
  assert.equal(savedDir("n", s.root, { HOME: s.home, USERPROFILE: s.other }), path.join(win ? s.other : s.home, "Downloads", "diagrams", "n"));
});

test("savedDir: project root with .git two levels up, or Downloads", (t) => {
  const s = sandbox(t);
  const p = path.join(s.root, "pro ject"), cwd = path.join(p, "a", "b");
  fs.mkdirSync(cwd, { recursive: true }); fs.mkdirSync(path.join(p, ".git"));
  assert.equal(projectRoot(cwd), p);
  assert.equal(savedDir("x", cwd, s.env), path.join(p, "diagrams", "x"));
  const bare = path.join(s.root, "bare"); fs.mkdirSync(bare);
  let up = false; for (let d = s.root; path.dirname(d) !== d; d = path.dirname(d)) up ||= fs.existsSync(path.join(d, ".git"));
  if (up) return t.skip("a .git exists above the temp folder");
  assert.equal(projectRoot(bare), null);
  assert.equal(savedDir("x", bare, s.env), path.join(s.home, "Downloads", "diagrams", "x"));
});

test(".git file (worktree) counts as a root", (t) => {
  const s = sandbox(t);
  fs.writeFileSync(path.join(s.root, ".git"), "gitdir: x");
  assert.equal(projectRoot(s.root), s.root);
});

test("bad names throw before anything is touched", (t) => {
  const s = sandbox(t), o = proj(s);
  for (const name of ["..", "", "a/../..", "a/b", ".x", "a\\b", "x."]) {
    assert.throws(() => draftDir(name, s.env), /invalid diagram name/);
    assert.throws(() => savedDir(name, o.cwd, s.env), /invalid diagram name/);
    assert.throws(() => save(mkdraft(s, "m"), { ...o, name }), /invalid diagram name/);
  }
  assert.ok(fs.existsSync(path.join(o.cwd, ".git")));
});

test("save moves the draft; differing model needs force; same replaces; in place is a no-op", (t) => {
  const s = sandbox(t), o = proj(s);
  let d = mkdraft(s, "one", { "views/v-light.svg": "<svg/>" });
  const out = save(d, o);
  assert.equal(out, path.join(o.cwd, "diagrams", "sys-c4"));
  assert.ok(!fs.existsSync(d));
  assert.equal(read(out, "model", "a.c4"), "one");
  assert.equal(read(out, "views", "v-light.svg"), "<svg/>");
  d = mkdraft(s, "two");
  assert.throws(() => save(d, o), (e) => e.message.includes(out) && e.message.includes("--force"));
  assert.ok(fs.existsSync(d)); assert.equal(read(out, "model", "a.c4"), "one");
  save(d, { ...o, force: true });
  assert.equal(read(out, "model", "a.c4"), "two");
  assert.ok(!fs.existsSync(path.join(out, "views")), "stale files removed after a forced save");
  save(mkdraft(s, "two"), o); // identical model: no force
  assert.equal(save(out, o), out);
  assert.ok(fs.existsSync(path.join(out, "model", "a.c4")));
});

test("model differences: extra file, draft without model, target without model", (t) => {
  const s = sandbox(t), o = proj(s);
  const out = save(mkdraft(s, "one"), o);
  assert.throws(() => save(mkdraft(s, "one", { "model/b.c4": "x" }), o), /--force/);
  const d = mkdraft(s, "one"); fs.rmSync(path.join(d, "model"), { recursive: true });
  assert.throws(() => save(d, o), /--force/);
  // target without model/: replaced when the draft covers every file, else refused
  fs.rmSync(path.join(out, "model"), { recursive: true });
  save(mkdraft(s, "three"), o);
  assert.equal(read(out, "model", "a.c4"), "three");
  fs.rmSync(path.join(out, "model"), { recursive: true });
  fs.writeFileSync(path.join(out, "notes.txt"), "mine");
  assert.throws(() => save(mkdraft(s, "three"), o), /--force/);
  assert.equal(read(out, "notes.txt"), "mine");
  fs.writeFileSync(path.join(out, "layout.json"), "old"); fs.rmSync(path.join(out, "notes.txt"));
  save(mkdraft(s, "three"), o);
  assert.equal(read(out, "layout.json"), "{}");
});

test("a failed copy leaves the saved folder untouched", (t) => {
  const s = sandbox(t), o = proj(s);
  const out = save(mkdraft(s, "one"), o);
  const d = mkdraft(s, "two");
  try { fs.symlinkSync(s.tmp2, path.join(d, "link"), "junction"); } catch { return t.skip("cannot create links here"); }
  assert.throws(() => save(d, { ...o, force: true }), /link or special/);
  assert.equal(read(out, "model", "a.c4"), "one");
  assert.deepEqual(fs.readdirSync(path.dirname(out)), ["sys-c4"], "no temp folder left");
  assert.throws(() => save(path.join(s.root, "missing"), { ...o, force: true }), /not found/);
  assert.equal(read(out, "model", "a.c4"), "one");
});

test("same path in another spelling, and nested paths", (t) => {
  const s = sandbox(t), o = proj(s);
  const out = save(mkdraft(s, "one"), o);
  const alt = win ? out.replace(/^./, (c) => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()) : path.join(out, "..", "sys-c4");
  assert.equal(save(alt, o), out);
  assert.ok(fs.existsSync(path.join(out, "model", "a.c4")));
  assert.throws(() => save(path.join(out, "model"), { ...o, force: true }), /nested/);
  assert.throws(() => save(path.join(s.root, "p"), { ...o, force: true }), /nested/);
  assert.ok(fs.existsSync(path.join(out, "model", "a.c4")));
});

test("resolveOut: explicit out, existing saved folder, else draft", (t) => {
  const s = sandbox(t), o = proj(s);
  const base = { name: "n", cwd: o.cwd, env: s.env };
  assert.equal(resolveOut(base), draftDir("n", s.env));
  assert.equal(resolveOut({ ...base, out: "o" }), path.join(o.cwd, "o"));
  assert.equal(resolveOut({ ...base, out: s.other }), s.other);
  fs.mkdirSync(savedDir("n", o.cwd, s.env), { recursive: true });
  assert.equal(resolveOut(base), savedDir("n", o.cwd, s.env));
});

test("save keeps a draft folder the user chose, and removes only the temp draft", (t) => {
  const s = sandbox(t), o = proj(s);
  const mine = path.join(s.root, "mine");
  fs.mkdirSync(path.join(mine, "model"), { recursive: true });
  fs.writeFileSync(path.join(mine, "model", "a.c4"), "m");
  const out = save(mine, o);
  assert.ok(fs.existsSync(path.join(mine, "model", "a.c4")), "the user's folder stays");
  assert.equal(read(out, "model", "a.c4"), "m");
  const d = mkdraft(s, "two");
  save(d, { ...o, force: true });
  assert.ok(!fs.existsSync(d), "the temp draft goes");
});
