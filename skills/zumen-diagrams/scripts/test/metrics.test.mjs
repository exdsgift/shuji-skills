import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loadDeps } from "../engine/deps.mjs";
import { loadFonts } from "../engine/metrics.mjs";
import { createMetrics } from "../engine/metrics.mjs";
import { cachedRoot, SKIP } from "./helpers.mjs";

const assetsDir = path.resolve(import.meta.dirname, "../../assets");
const setup = async () => createMetrics(loadFonts(assetsDir, (await loadDeps(cachedRoot())).fontkit));

test("width, wrap, missingGlyphs", async (t) => {
  if (!cachedRoot()) return t.skip(SKIP);
  const m = await setup();
  assert.ok(Math.abs(m.width("Backend", { size: 14, bold: true }) - 56.94) < 0.5);
  const text = "Handles every request, checks the token and forwards the call to the right service.".slice(0, 70);
  const font = { size: 12 };
  const lines = m.wrap(text, 212, font);
  assert.ok(lines.length <= 3);
  for (const l of lines) assert.ok(m.width(l, font) <= 212);
  const long = m.wrap("word ".repeat(80), 212, font);
  assert.equal(long.length, 3);
  assert.ok(long[2].endsWith("…") && m.width(long[2], font) <= 212);
  assert.deepEqual(m.missingGlyphs("Arena 図面", font), ["図", "面"]);
  const id = m.wrap("a".repeat(40).replace(/a/g, "W"), 212, font);
  assert.ok(id.length <= 3);
  for (const l of id) assert.ok(m.width(l, font) <= 212);
});
