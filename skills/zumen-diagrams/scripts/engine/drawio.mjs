/**
 * @typedef {{ x: number, y: number, width: number, height: number, relative?: boolean,
 *   points?: [number, number][], offset?: [number, number],
 *   sourcePoint?: [number, number], targetPoint?: [number, number] }} Geo
 * @typedef {{ id: string, parent: string, kind: "vertex" | "edge", value: string,
 *   style: Record<string, string | null>, geo: Geo, source?: string, target?: string }} Cell
 * @typedef {{ id: string, name: string, cells: Cell[] }} Page
 */

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "&#xa;");
const unesc = (s) => s.replace(/&#xa;/gi, "\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

export const styleString = (style) => Object.entries(style).map(([k, v]) => (v === null ? `${k};` : `${k}=${v};`)).join("");
export const parseStyle = (s) => {
  const out = {};
  for (const part of s.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
    else if (part) out[part] = null; // bare token such as "text" or "line"
  }
  return out;
};

const cellXml = (c) => {
  const g = c.geo;
  const attrs = `id="${esc(c.id)}" value="${esc(c.value)}" style="${esc(styleString(c.style))}" parent="${esc(c.parent)}"`
    + (c.kind === "edge" ? ` edge="1"` : ` vertex="1"`)
    + (c.source ? ` source="${esc(c.source)}"` : "") + (c.target ? ` target="${esc(c.target)}"` : "");
  const inner = (g.points ? `<Array as="points">${g.points.map(([x, y]) => `<mxPoint x="${x}" y="${y}"/>`).join("")}</Array>` : "")
    + (g.offset ? `<mxPoint x="${g.offset[0]}" y="${g.offset[1]}" as="offset"/>` : "")
    + ["sourcePoint", "targetPoint"].map((k) => (g[k] ? `<mxPoint x="${g[k][0]}" y="${g[k][1]}" as="${k}"/>` : "")).join("");
  const rel = !!g.relative;
  const gattrs = [(!rel || g.x) && `x="${g.x}"`, (!rel || g.y) && `y="${g.y}"`, (!rel || g.width) && `width="${g.width}"`,
    (!rel || g.height) && `height="${g.height}"`, rel && `relative="1"`].filter(Boolean).join(" ");
  return `<mxCell ${attrs}><mxGeometry ${gattrs} as="geometry"${inner ? `>${inner}</mxGeometry>` : "/>"}</mxCell>`;
};

/** @param {Page[]} pages */
export function writeDrawio(pages) {
  const diagrams = pages.map((p) =>
    `<diagram id="${esc(p.id)}" name="${esc(p.name)}"><mxGraphModel><root>\n<mxCell id="0"/>\n<mxCell id="1" parent="0"/>\n`
    + p.cells.map(cellXml).join("\n") + `\n</root></mxGraphModel></diagram>`);
  return `<mxfile>\n${diagrams.join("\n")}\n</mxfile>\n`;
}

const attrsOf = (s) => Object.fromEntries([...s.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], unesc(m[2])]));
const num = (v) => (v === undefined ? 0 : Number(v));

/** Reads what writeDrawio writes, and uncompressed draw.io files of the same shape. @returns {Page[]} */
export function parseDrawio(xml) {
  const pages = [];
  for (const d of xml.matchAll(/<diagram\b([^>]*)>([\s\S]*?)<\/diagram>/g)) {
    const a = attrsOf(d[1]);
    const cells = [];
    for (const m of d[2].matchAll(/<mxCell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/mxCell>)/g)) {
      const c = attrsOf(m[1]);
      if (c.id === "0" || c.id === "1") continue;
      const body = m[2] ?? "";
      const gm = body.match(/<mxGeometry\b([^>]*?)(?:\/>|>([\s\S]*?)<\/mxGeometry>)/);
      const ga = attrsOf(gm?.[1] ?? "");
      const geo = { x: num(ga.x), y: num(ga.y), width: num(ga.width), height: num(ga.height) };
      if (ga.relative === "1") geo.relative = true;
      const inner = gm?.[2] ?? "";
      const pts = inner.match(/<Array\b[^>]*as="points"[^>]*>([\s\S]*?)<\/Array>/);
      if (pts) geo.points = [...pts[1].matchAll(/<mxPoint\b([^>]*)\/>/g)].map((p) => { const q = attrsOf(p[1]); return [num(q.x), num(q.y)]; });
      const off = inner.match(/<mxPoint\b([^>]*as="offset"[^>]*)\/>/);
      if (off) { const q = attrsOf(off[1]); geo.offset = [num(q.x), num(q.y)]; }
      for (const k of ["sourcePoint", "targetPoint"]) {
        const m2 = inner.match(new RegExp(`<mxPoint\\b([^>]*as="${k}"[^>]*)/>`));
        if (m2) { const q = attrsOf(m2[1]); geo[k] = [num(q.x), num(q.y)]; }
      }
      const cell = { id: c.id, parent: c.parent, kind: c.edge === "1" ? "edge" : "vertex", value: c.value ?? "", style: parseStyle(c.style ?? ""), geo };
      if (c.source) cell.source = c.source;
      if (c.target) cell.target = c.target;
      cells.push(cell);
    }
    pages.push({ id: a.id, name: a.name, cells });
  }
  return pages;
}
