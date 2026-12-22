import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cacheRoot, lockHash, ensureInstalled, checkNode, EnvError } from "../lib/install.mjs";
import { loadDeps } from "../engine/deps.mjs";
import { cachedRoot, SKIP, tmpDir } from "./helpers.mjs";

const tmp = () => tmpDir("zumen-");
const assets = () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "package.json"), "{}");
  fs.writeFileSync(path.join(d, "package-lock.json"), '{"lock":1}');
  return d;
};

test("lockHash is stable, 12 hex", () => {
  assert.match(lockHash("abc"), /^[0-9a-f]{12}$/);
  assert.equal(lockHash("abc"), lockHash("abc"));
  assert.notEqual(lockHash("abc"), lockHash("abd"));
});

test("lockHash ignores line endings", () => {
  assert.equal(lockHash("a\r\nb\r\n"), lockHash("a\nb\n"));
});

test("cacheRoot honours ZUMEN_CACHE, else the home default", () => {
  assert.equal(cacheRoot({ ZUMEN_CACHE: "X" }), "X");
  assert.equal(cacheRoot({}), path.join(os.homedir(), ".cache", "shuji", "zumen-diagrams"));
});

test("ensureInstalled writes .complete after a successful run", async () => {
  const env = { ZUMEN_CACHE: tmp() };
  const a = assets();
  const root = await ensureInstalled({ assetsDir: a, env, run: async () => {} });
  assert.equal(root, path.join(env.ZUMEN_CACHE, lockHash('{"lock":1}')));
  assert.ok(fs.existsSync(path.join(root, ".complete")));
  let calls = 0;
  await ensureInstalled({ assetsDir: a, env, run: async () => { calls++; } });
  assert.equal(calls, 0);
});

test("ensureInstalled throws EnvError on failure, no marker, retries", async () => {
  const env = { ZUMEN_CACHE: tmp() };
  const a = assets();
  let calls = 0;
  const run = async () => { calls++; throw new Error("boom"); };
  await assert.rejects(ensureInstalled({ assetsDir: a, env, run }), (e) => e instanceof EnvError && e.exitCode === 3);
  const dir = path.join(env.ZUMEN_CACHE, lockHash('{"lock":1}'));
  assert.ok(!fs.existsSync(path.join(dir, ".complete")));
  await assert.rejects(ensureInstalled({ assetsDir: a, env, run }), EnvError);
  assert.equal(calls, 2);
});

test("checkNode", () => {
  const w = checkNode("22.23.0");
  assert.equal(w.ok, true);
  assert.match(w.warn, /22\.24/);
  assert.equal(checkNode("20.11.0").ok, false);
  assert.deepEqual(checkNode("22.24.0"), { ok: true, warn: null });
});

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>';
const failNative = () => { throw new Error("no binary"); };

test("loadDeps falls back to resvg-wasm when native fails, and initialises it once", async (t) => {
  const root = cachedRoot();
  if (!root) return t.skip(SKIP);
  const a = await loadDeps(root, { loadNative: failNative });
  const b = await loadDeps(root, { loadNative: failNative });
  for (const { Resvg } of [a, b]) assert.equal(new Resvg(svg).render().asPng()[1], 0x50); // "PNG"
  assert.ok(fs.existsSync(a.lucideDir));
});
