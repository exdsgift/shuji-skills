import fs from "node:fs";
import path from "node:path";

const distance = (a, b) => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
};

export class UnknownGlyph extends Error {}

/** The SVG of Lucide glyph `name`, read from lucide-static's icons folder; an unknown name throws an UnknownGlyph and lists three close ones. */
export function iconSvg(name, lucideDir) {
  const file = path.join(lucideDir, `${name}.svg`);
  if (/^[a-z0-9-]+$/.test(name) && fs.existsSync(file)) return fs.readFileSync(file, "utf8");
  const names = fs.readdirSync(lucideDir).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4));
  const close = names.map((n) => [distance(name, n), n]).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, 3).map((x) => x[1]);
  throw new UnknownGlyph(`no Lucide glyph named "${name}"; close names: ${close.join(", ")}`);
}
