import fs from "node:fs";
import path from "node:path";
import { DriftError } from "./likec4.mjs";

export class UnknownIcon extends Error {}
export const SETS = ["aws", "azure", "gcp", "tech"];
// SVG attributes React spells in camelCase and SVG keeps that way; the others become kebab-case
const KEEP = new Set(["viewBox", "gradientTransform", "gradientUnits", "maskUnits", "baseProfile", "filterUnits", "preserveAspectRatio", "stdDeviation", "patternUnits", "patternTransform"]);
const RENAME = { className: "class", xmlnsXlink: "xmlns:xlink", xlinkHref: "xlink:href", xmlSpace: "xml:space" };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const attr = (k, v) => k === "style" && typeof v === "object"
  ? ` style="${esc(Object.entries(v).map(([p, x]) => `${kebab(p)}:${x}`).join(";"))}"`
  : ` ${RENAME[k] ?? (KEEP.has(k) ? k : kebab(k))}="${esc(v)}"`;

// A stand-in for react/jsx-runtime: an element is its SVG text, so an icon component returns the SVG string.
const element = (type, props) => {
  const { children, ...rest } = props ?? {};
  const kids = [].concat(children ?? []).join("");
  const attrs = Object.entries(rest).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => attr(k, v)).join("");
  return `<${type}${attrs}${kids ? `>${kids}</${type}>` : "/>"}`;
};
const runtime = { jsx: element, jsxs: element };

// A viewBox made square around the same centre, so the icon is fitted inside the square tile and centred, never stretched.
const square = (svg) => svg.replace(/viewBox="([-\d.]+)[ ,]+([-\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)"/, (m, x, y, w, h) => {
  const S = Math.max(w, h), r = (v) => +v.toFixed(4);
  return `viewBox="${r(x - (S - w) / 2)} ${r(y - (S - h) / 2)} ${S} ${S}"`;
});

/**
 * Provider icons from `@likec4/icons` (`iconsDir`: its folder in the install cache), read and never copied. Each icon is a React
 * component module, so it is evaluated against the stand-in above: no React is needed.
 * `svg("aws:lambda", uid)` returns the SVG text, its gradient, clip and mask ids suffixed `-<uid>` so two cards never share one;
 * an unknown set or name throws `unknown icon "aws:nope"`.
 */
export const cloudIcons = (iconsDir) => {
  const cache = new Map();
  const load = (spec) => {
    const [set, name] = spec.split(":");
    const file = path.join(iconsDir, set ?? "", `${name}.js`);
    if (!SETS.includes(set) || !/^[a-z0-9._-]+$/.test(name ?? "") || name === "index" || !fs.existsSync(file)) throw new UnknownIcon(`unknown icon "${spec}"`);
    let src = fs.readFileSync(file, "utf8");
    const before = src;
    src = src
      .replace(/import\s*\{([^}]*)\}\s*from\s*"react\/jsx-runtime"\s*;?/, (_, names) => `const {${names.replace(/(\w+)\s+as\s+(\w+)/g, "$1:$2")}} = rt;`)
      .replace(/export\s*\{\s*(\w+)\s+as\s+default\s*\}\s*;?/, "return $1;");
    if (src === before) throw new DriftError(`@likec4/icons/${set}/${name}.js`); // the module no longer has the shape the stand-in expects
    let svg;
    try { svg = new Function("rt", src)(runtime)({}); } catch { throw new DriftError(`@likec4/icons/${set}/${name}.js`); }
    return square(svg);
  };
  return {
    svg(spec, uid) {
      if (!cache.has(spec)) cache.set(spec, load(spec));
      const svg = cache.get(spec), unique = new Map([...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => [m[1], `${m[1]}__${uid}`]));
      // one pass: each original id maps to its own new id, so a renamed id is never renamed again
      return svg.replace(/(\bid="|url\(#|href="#)([^")]+)/g, (m, p, id) => (unique.has(id) ? p + unique.get(id) : m));
    },
  };
};
