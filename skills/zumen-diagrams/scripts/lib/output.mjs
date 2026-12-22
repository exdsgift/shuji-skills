import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const home = (env) => (process.platform === "win32" ? env.USERPROFILE : env.HOME) || os.homedir();
const temp = (env) => env.TEMP || env.TMP || env.TMPDIR || os.tmpdir();

// One plain segment: it ends up in a path that save() may delete.
function checkName(name) {
  if (typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.endsWith("."))
    throw new Error(`invalid diagram name "${name}": use letters, digits, dot, dash and underscore, starting with a letter or digit`);
  return name;
}

export const draftDir = (name, env = process.env) => path.join(temp(env), "shuji", "zumen-diagrams", checkName(name));

export function projectRoot(cwd) {
  for (let d = path.resolve(cwd); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, ".git"))) return d; // folder, or file in a worktree
    if (path.dirname(d) === d) return null;
  }
}

export function savedDir(name, cwd, env = process.env) {
  checkName(name);
  const root = projectRoot(cwd);
  return root ? path.join(root, "diagrams", name) : path.join(home(env), "Downloads", "diagrams", name);
}

export function resolveOut({ out, name, cwd, env = process.env }) {
  if (out) return path.resolve(cwd, out);
  const saved = savedDir(name, cwd, env);
  return fs.existsSync(saved) ? saved : draftDir(name, env);
}

const entryDir = (e) => e.parentPath ?? e.path;
const files = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => !e.isDirectory()).map((e) => path.relative(dir, path.join(entryDir(e), e.name))).sort();
const same = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b));

// Real path even when the end does not exist yet; lower-cased on Windows, where paths ignore case.
function real(p) {
  p = path.resolve(p);
  const r = fs.existsSync(p) ? fs.realpathSync.native(p) : path.join(real(path.dirname(p)), path.basename(p));
  return process.platform === "win32" ? r.toLowerCase() : r;
}
const inside = (a, b) => a === b || a.startsWith(b.endsWith(path.sep) ? b : b + path.sep);

function conflict(draft, target) {
  const [dm, tm] = [path.join(draft, "model"), path.join(target, "model")];
  if (fs.existsSync(tm)) {
    const [fd, ft] = [fs.existsSync(dm) ? files(dm) : [], files(tm)];
    return fd.length !== ft.length || ft.some((f, i) => f !== fd[i] || !same(path.join(dm, f), path.join(tm, f)));
  }
  // no model/: only files the draft replaces at the same path may go
  return files(target).some((f) => !fs.existsSync(path.join(draft, f)));
}

export function save(draft, { name, cwd, env = process.env, force = false }) {
  const target = savedDir(name, cwd, env);
  if (!fs.existsSync(draft) || !fs.statSync(draft).isDirectory()) throw new Error(`draft folder not found: ${draft}`);
  const [rd, rt] = [real(draft), real(target)];
  if (rd === rt) return target;
  if (inside(rd, rt) || inside(rt, rd)) throw Object.assign(new Error(`${draft} and ${target} are nested; refusing to save`), { exitCode: 2 });
  if (!force && fs.existsSync(target) && conflict(draft, target))
    throw Object.assign(new Error(`${target} holds different files; pass --force to replace it`), { exitCode: 2 });
  const tmp = `${target}.tmp-${process.pid}`, old = `${target}.old-${process.pid}`;
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    copyTree(draft, tmp);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  const had = fs.existsSync(target);
  try {
    if (had) fs.renameSync(target, old);
    fs.renameSync(tmp, target);
  } catch (e) {
    if (had && !fs.existsSync(target)) fs.renameSync(old, target);
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  // only the temp draft goes: a folder the user passed with --out is theirs
  const tempDraft = real(draftDir(name, env)) === rd;
  for (const p of tempDraft ? [old, draft] : [old]) {
    try { fs.rmSync(p, { recursive: true, force: true }); }
    catch (e) { process.stderr.write(`warning: could not remove ${p}: ${e.message}\n`); }
  }
  return target;
}

// fs.cpSync crashes node 22 on Windows when a path holds a non-ASCII character.
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const [f, t] = [path.join(from, e.name), path.join(to, e.name)];
    if (e.isDirectory()) copyTree(f, t);
    else if (e.isFile()) fs.copyFileSync(f, t);
    else throw new Error(`${f} is a link or special file; the draft folder must hold plain files only`);
  }
}
