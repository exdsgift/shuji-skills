import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

export class EnvError extends Error {
  exitCode = 3;
}

export const cacheRoot = (env = process.env) =>
  env.ZUMEN_CACHE || path.join(os.homedir(), ".cache", "shuji", "zumen-diagrams");

// CRLF and LF checkouts of one lockfile share a cache folder.
export const lockHash = (text) => crypto.createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex").slice(0, 12);

export function checkNode(version = process.versions.node) {
  const [maj, min] = version.split(".").map(Number);
  if (maj < 22) return { ok: false, warn: null };
  const warn = maj === 22 && min < 24 ? `Node ${version} works, but LikeC4 asks for 22.24 or later.` : null;
  return { ok: true, warn };
}

// Resolves with npm's output on success, rejects with its last 20 lines on failure.
export function runNpm(dir) {
  return new Promise((resolve, reject) => {
    const p = spawn("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
      cwd: dir,
      shell: process.platform === "win32",
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("error", (e) => reject(new Error(`npm could not start: ${e.message}`)));
    p.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(out.trim().split("\n").slice(-20).join("\n"))),
    );
  });
}

export async function ensureInstalled({ assetsDir, env = process.env, run = runNpm }) {
  const lock = fs.readFileSync(path.join(assetsDir, "package-lock.json"), "utf8");
  const root = path.join(cacheRoot(env), lockHash(lock));
  if (fs.existsSync(path.join(root, ".complete"))) return root;
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });
  for (const f of ["package.json", "package-lock.json"]) fs.copyFileSync(path.join(assetsDir, f), path.join(root, f));
  try {
    await run(root);
  } catch (e) {
    throw Object.assign(new EnvError(`npm ci failed:\n${e.message}`), { cause: e });
  }
  fs.writeFileSync(path.join(root, ".complete"), "");
  return root;
}
