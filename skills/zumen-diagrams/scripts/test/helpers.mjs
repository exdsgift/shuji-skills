import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { cacheRoot, lockHash } from "../lib/install.mjs";

// Never installs: returns the cache root only if an install is already complete.
export const cachedRoot = () => {
  const assetsDir = path.resolve(import.meta.dirname, "../../assets");
  const root = path.join(cacheRoot(), lockHash(fs.readFileSync(path.join(assetsDir, "package-lock.json"), "utf8")));
  return fs.existsSync(path.join(root, ".complete")) ? root : null;
};
export const SKIP = `no install in ${cacheRoot()}; run ensureInstalled once`;

// A temp folder removed when the test file's process exits, so runs leave nothing in the OS temp folder.
const made = new Set();
process.on("exit", () => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
export const tmpDir = (prefix) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.add(d);
  return d;
};
