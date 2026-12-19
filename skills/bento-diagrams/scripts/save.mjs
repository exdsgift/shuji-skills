// Save a finished draft folder: move it to diagrams/<name>/ at the root of the current project (the nearest folder
// above the working directory that holds a .git), or to ~/Downloads/diagrams/<name>/ outside a project. The draft is
// deleted and the final path printed.
//
//   node save.mjs DRAFT_DIR [--force]
//
// <name> is the draft folder's name. A folder already at the destination is replaced when it holds the same source
// file (an earlier version of this diagram), and refused otherwise: --force replaces it anyway. Close-ups from
// --zoom are for looking and are left out. The same file ships in every diagram skill.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const force = args.includes("--force");
const draft = args.find((a) => !a.startsWith("--"));
if (!draft || !fs.existsSync(draft) || !fs.statSync(draft).isDirectory()) {
  console.error("usage: node save.mjs DRAFT_DIR [--force]");
  process.exit(2);
}
const from = path.resolve(draft), name = path.basename(from);
let root = process.cwd();
while (!fs.existsSync(path.join(root, ".git")) && path.dirname(root) !== root) root = path.dirname(root);
const base = fs.existsSync(path.join(root, ".git")) ? root : path.join(os.homedir(), "Downloads");
const to = path.join(base, "diagrams", name);
if (to === from) { console.log(`already saved: ${to}`); process.exit(0); }
const source = (dir) => fs.readdirSync(dir).filter((f) => /\.(drawio|mmd)$/.test(f) && !f.endsWith(".drawio.svg")).sort();
if (fs.existsSync(to) && fs.readdirSync(to).length && !force) {
  const mine = source(from);
  if (!source(to).some((f) => mine.includes(f))) {
    console.error(`${to} holds another diagram (no ${mine.join(" or ") || "source"} in it): pick another name, or pass --force to replace it`);
    process.exit(1);
  }
}
fs.rmSync(to, { recursive: true, force: true });
fs.mkdirSync(to, { recursive: true });
for (const f of fs.readdirSync(from)) if (!/-zoom-/.test(f)) fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true });
fs.rmSync(from, { recursive: true, force: true });
console.log(`saved: ${to}`);
