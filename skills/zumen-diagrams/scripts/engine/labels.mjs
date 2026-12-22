import { labelBox, pageBoxes, route as drawnPath } from "./render.mjs";
import { lineBoxes } from "./check.mjs";

const KEEP = 12, SLACK = 20, STEP = 10; // a label keeps 12 px from other lines and words; its stretch is 20 px longer on each side
const num = (v, d = 0) => (v == null || v === "" || Number.isNaN(Number(v)) ? d : Number(v));
const union = (bs) => { const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)); return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }; };
const gap = (a, b) => Math.hypot(Math.max(b.x - a.x - a.w, a.x - b.x - b.w, 0), Math.max(b.y - a.y - a.h, a.y - b.y - b.h, 0));
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const near = (p, r, d) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h)) < d;
const samples = (poly) => { // a point every 2 px along the polyline
  const out = [];
  poly.slice(1).forEach((q, i) => { const p = poly[i], L = Math.hypot(q.x - p.x, q.y - p.y); for (let s = 0; s < L; s += 2) out.push({ x: p.x + ((q.x - p.x) * s) / L, y: p.y + ((q.y - p.y) * s) / L }); });
  return out.concat(poly.at(-1));
};
const fontOf = (st) => ({ size: num(st.fontSize, 12), bold: (num(st.fontStyle) & 1) === 1, mono: /mono/i.test(st.fontFamily ?? "") });

/** The words of edge label c laid on path, as checkPage measures them: one box round every line. */
export function wordsBox(c, path, metrics) {
  const { cx, ty } = labelBox(c, path);
  return union(lineBoxes(c, { x: cx - 50, y: ty, w: 100, h: 0 }, metrics, "center", "middle"));
}

/**
 * Moves each edge label along its drawn path (geo.x, and geo.y sideways) to the first straight stretch of label width + 40,
 * longest first, that keeps 12 px from other lines and words and stays off compartment borders and card edges. A label it
 * cannot place stays where it is and is named in the result. `keep` maps edge ids to a { x, y } geo to try first: those labels are
 * placed before the others and stay where they were while the spot is clear.
 * @param {import("./drawio.mjs").Page} page
 * @returns {string[]} one sentence per label that could not be placed
 */
export function placeLabels(page, metrics, { keep = new Map() } = {}) {
  const { vs, origin } = pageBoxes(page);
  const verts = page.cells.filter((c) => c.kind === "vertex"), edges = page.cells.filter((c) => c.kind === "edge");
  const paths = new Map(edges.map((c) => [c.id, drawnPath(c, vs, origin(c))]));
  const lines = edges.map((c) => ({ id: c.id, pts: samples(paths.get(c.id)) }));
  const words = [], cards = [];
  for (const c of verts) {
    const st = c.style, b = vs.get(c.id);
    if (c.value.trim()) { const l = lineBoxes(c, b, metrics, st.align || "center", st.verticalAlign || "middle"); if (l.length) words.push(union(l)); }
    if (st.text === null || st.line === null || st.shape === "image" || st.fillColor === "none" || Math.min(b.w, b.h) <= 3) continue;
    // a compartment holds other vertices: its border is a line that labels keep away from; any other card must not be cut
    if (verts.some((o) => o !== c && inside(vs.get(o.id), b))) {
      const x1 = b.x + b.w, y1 = b.y + b.h;
      lines.push({ id: c.id, pts: samples([{ x: b.x, y: b.y }, { x: x1, y: b.y }, { x: x1, y: y1 }, { x: b.x, y: y1 }, { x: b.x, y: b.y }]) });
    } else cards.push(b);
  }
  const problems = [];
  for (const c of [...edges].sort((a, b) => keep.has(b.id) - keep.has(a.id))) {
    if (!c.value.trim()) continue;
    const name = `the arrow labelled "${c.value.split("\n").map((s) => s.trim()).filter(Boolean).join(" ")}"`;
    const missing = [...new Set(c.value.split("\n").flatMap((l) => metrics.missingGlyphs(l, fontOf(c.style))))];
    if (missing.length) { problems.push(`${name} uses characters the fonts lack: ${missing.join(" ")}`); continue; }
    const P = paths.get(c.id), { tip } = labelBox(c, P);
    const total = tip.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - tip[i].x, p.y - tip[i].y), 0);
    const here = wordsBox(c, P, metrics), need = Math.max(c.geo.width, here.w) + 2 * SLACK;
    let at = 0;
    const stretches = tip.slice(1).map((p, i) => { const L = Math.hypot(p.x - tip[i].x, p.y - tip[i].y), s = { from: at, len: L }; at += L; return s; })
      .filter((s) => s.len >= need - 1e-6).sort((a, b) => b.len - a.len);
    if (!stretches.length) { problems.push(`${name} has no straight stretch long enough for its words (${Math.ceil(need)} px)`); continue; }
    const masked = (c.style.labelBackgroundColor ?? "none") !== "none", d = here.h / 2 + 3;
    const ys = masked ? [0, d, -d] : [d, -d]; // without a background the line must not run through the words
    let found = null;
    const ok = (probe) => {
      const r = wordsBox(probe, P, metrics);
      if (words.some((w) => gap(r, w) < KEEP)) return false;
      if (cards.some((b) => gap(r, b) === 0 && !inside(r, b))) return false; // cutting a card's edge
      return !lines.some((l) => l.id !== c.id && l.pts.some((p) => near(p, r, KEEP)));
    };
    if (keep.has(c.id)) {
      const probe = { ...c, geo: { ...c.geo, ...keep.get(c.id) } };
      if (ok(probe)) { c.geo.x = probe.geo.x; c.geo.y = probe.geo.y; words.push(wordsBox(c, P, metrics)); continue; }
    }
    search: for (const s of stretches) {
      const lo = s.from + need / 2, hi = s.from + s.len - need / 2;
      const offs = [0]; for (let k = STEP; k <= (hi - lo) / 2 + STEP; k += STEP) offs.push(k, -k);
      for (const y of ys) for (const k of offs) {
        const at = s.from + s.len / 2 + k;
        if (at < lo - 1e-6 || at > hi + 1e-6) continue;
        const probe = { ...c, geo: { ...c.geo, x: (2 * at) / total - 1, y } };
        if (ok(probe)) { found = probe.geo; break search; }
      }
    }
    if (!found) { problems.push(`${name} has no clear place: every straight stretch of it is within 12 px of other lines or words`); continue; }
    c.geo.x = found.x; c.geo.y = found.y;
    words.push(wordsBox(c, P, metrics)); // later labels keep their distance from this one
  }
  return problems;
}
