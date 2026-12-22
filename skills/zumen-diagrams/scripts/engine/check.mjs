import { jumpPlan, labelBox, route } from "./render.mjs";

// from skills/bento-diagrams/scripts/render.mjs (CREDIT, SLOP): the style rules the check enforces
const CREDIT = String.raw`\b(generated|made|created|designed|drawn|rendered|built|produced|powered)\s+(by|with|using|in|via)\s+(an?\s+)?(ai|llm|claude|chatgpt|gpt[\w.-]*|gemini|copilot|midjourney|draw\.?io|bento[- ]diagrams|anthropic|openai)\b|\bai[- ]generated\b`;
const SLOP = String.raw`\b(seamless(ly)?|cutting[- ]edge|game[- ]chang\w*|next[- ]gen(eration)?|revolutionary|supercharge\w*|unleash\w*|empower\w*|synerg\w*|best[- ]in[- ]class|world[- ]class|state[- ]of[- ]the[- ]art|delightful)\b|\p{Emoji_Presentation}`;

const num = (v, d = 0) => (v == null || v === "" || Number.isNaN(Number(v)) ? d : Number(v));
const union = (bs) => { const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }; };
const grow = (b, d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const dist = (p, b) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
const samples = (poly) => { // a point every 2 px along the polyline
  const pts = [];
  poly.slice(1).forEach((q, i) => { const p = poly[i], L = Math.hypot(q.x - p.x, q.y - p.y);
    for (let s = 0; s < L; s += 2) pts.push({ x: p.x + ((q.x - p.x) * s) / L, y: p.y + ((q.y - p.y) * s) / L }); });
  if (poly.length) pts.push(poly.at(-1));
  return pts;
};

/**
 * Where two orthogonal lines run side by side closer than `gap` px for more than `min` px: the nearest such pair, or null.
 * @param {{ x: number, y: number }[]} a corners of one line
 * @param {{ x: number, y: number }[]} b corners of the other
 * @returns {{ dist: number, len: number } | null}
 */
export function sideBySide(a, b, gap = 10, min = 20) {
  const segs = (l) => l.slice(1).map((q, i) => [l[i], q]).filter(([p, q]) => p.x === q.x || p.y === q.y);
  let worst = null;
  for (const [p, q] of segs(a)) for (const [r, t] of segs(b)) {
    const horiz = p.y === q.y, other = r.y === t.y;
    if (horiz !== other) continue;
    const [i, j] = horiz ? ["x", "y"] : ["y", "x"];
    const len = Math.min(Math.max(p[i], q[i]), Math.max(r[i], t[i])) - Math.max(Math.min(p[i], q[i]), Math.min(r[i], t[i]));
    const dist = Math.abs(p[j] - r[j]);
    if (len > min && dist < gap && (!worst || dist < worst.dist)) worst = { dist, len };
  }
  return worst;
}

/**
 * A route that detours: longer than 1.6 times the trip between its ends, plus 80 px.
 * @param {{ x: number, y: number }[]} line corners, exit port to entry port
 * @returns {{ len: number, trip: number } | null}
 */
export function detour(line) {
  const len = line.slice(1).reduce((t, q, i) => t + Math.abs(q.x - line[i].x) + Math.abs(q.y - line[i].y), 0);
  const trip = Math.abs(line.at(-1).x - line[0].x) + Math.abs(line.at(-1).y - line[0].y);
  return len > 1.6 * trip + 80 ? { len, trip } : null;
}

/** The sides of rect r that face rect o: those o lies wholly beyond. */
export const facingSides = (r, o) => [o.y + o.h <= r.y && "N", o.y >= r.y + r.h && "S", o.x + o.w <= r.x && "W", o.x >= r.x + r.w && "E"].filter(Boolean);

/**
 * Whether `side` of rect r, which faces rect o, is free: it has room for one more port between 15 and 85 % of it, 20 px from the ports
 * already there (`at`: their places along the side), from which a straight way out to o keeps 12 px from all of `words` and has a stretch
 * between the borders of the `boxes` it crosses (compartments) of `need` px at least, for the arrow's label.
 */
export function roomOn(r, side, at, o, { words = [], boxes = [], need = 0 } = {}) {
  const v = side === "N" || side === "S", lo = (v ? r.x : r.y) + 0.15 * (v ? r.w : r.h), hi = (v ? r.x : r.y) + 0.85 * (v ? r.w : r.h);
  const [a, b] = { N: [o.y + o.h, r.y], S: [r.y + r.h, o.y], W: [o.x + o.w, r.x], E: [r.x + r.w, o.x] }[side];
  const span = (w) => (v ? [w.x, w.x + w.w, w.y, w.y + w.h] : [w.y, w.y + w.h, w.x, w.x + w.w]); // across the way, then along it
  const open = (p) => {
    if (words.some((w) => { const [u0, u1, t0, t1] = span(w); return p > u0 - 12 && p < u1 + 12 && a < t1 + 12 && b > t0 - 12; })) return false;
    const cuts = boxes.flatMap((w) => { const [u0, u1, t0, t1] = span(w); return p > u0 && p < u1 ? [t0, t1].filter((t) => t > a && t < b) : []; });
    const stops = [a, ...cuts.sort((x, y) => x - y), b];
    return stops.slice(1).some((t, i) => t - stops[i] >= need);
  };
  const tries = at.flatMap((q) => [q - 20, q + 20]);
  for (let p = lo; p <= hi + 1e-6; p += 2) tries.push(p);
  return tries.some((p) => p >= lo - 1e-6 && p <= hi + 1e-6 && at.every((q) => Math.abs(p - q) >= 19.5) && open(p));
}

/**
 * A line that leaves `side` of rect r (given from r) goes round its own card: a corner of it lies behind that side's line and within
 * the card's span along the side, or a leg behind it runs across that span (round the card and over its far side). A U-shape over to a
 * card beside it does neither.
 */
export const turnsBack = (line, r, side) => {
  const v = side === "N" || side === "S", lo = v ? r.x : r.y, hi = lo + (v ? r.w : r.h), at = (p) => (v ? p.x : p.y);
  const behind = (p) => (side === "S" ? p.y < r.y + r.h - 0.5 : side === "N" ? p.y > r.y + 0.5 : side === "E" ? p.x < r.x + r.w - 0.5 : p.x > r.x + 0.5);
  const over = (a, b) => Math.min(at(a), at(b)) < hi - 0.5 && Math.max(at(a), at(b)) > lo + 0.5;
  return line.slice(1).some((p, i) => behind(p) && (over(p, p) || (i > 0 && behind(line[i]) && over(line[i], p))));
};

/** How the end leg p to q meets `side` of its card: "along" when it is not square to the side (1 px of slack), "short" under 20 px, else null. */
export function headOn(p, q, side) {
  if (Math.abs(side === "N" || side === "S" ? p.x - q.x : p.y - q.y) >= 1) return "along";
  return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 20 ? "short" : null;
}

/** Two orthogonal lines that leave one card side, each given from that card, cross within their first two legs: their ports are swapped. */
export function crossedNear(a, b) {
  const legs = (l) => l.slice(1, 3).map((q, i) => [l[i], q]);
  return legs(a).some(([p, q]) => legs(b).some(([r, s]) => {
    const pv = p.x === q.x, rv = r.x === s.x;
    if (pv === rv) return false;
    const [v, h] = pv ? [[p, q], [r, s]] : [[r, s], [p, q]], x = v[0].x, y = h[0].y;
    return x > Math.min(h[0].x, h[1].x) && x < Math.max(h[0].x, h[1].x) && y > Math.min(v[0].y, v[1].y) && y < Math.max(v[0].y, v[1].y);
  }));
}

/** Where a cell's words sit, placed as the renderer places them (line height round(1.2 * size), first baseline fitted against draw.io). */
export function lineBoxes(c, box, metrics, align, valign) {
  const st = c.style, size = num(st.fontSize, 12), lh = Math.round(size * 1.2), sp = num(st.spacing, 2);
  const font = { size, bold: (num(st.fontStyle) & 1) === 1, mono: /mono/i.test(st.fontFamily ?? "") };
  const left = num(st.spacingLeft) + sp, right = num(st.spacingRight) + sp, top = num(st.spacingTop) + sp, bot = num(st.spacingBottom) + sp;
  const lines = c.value.split("\n"), H = lines.length * lh;
  const y0 = valign === "top" ? box.y + top : valign === "bottom" ? box.y + box.h - bot - H : box.y + box.h / 2 - H / 2 + (top - bot) / 2;
  return lines.map((l, i) => {
    const w = metrics.width(l, font);
    const x = align === "left" ? box.x + left : align === "right" ? box.x + box.w - right - w : box.x + box.w / 2 + (left - right) / 2 - w / 2;
    return l.trim() ? { x, y: y0 + i * lh, w, h: lh } : null;
  }).filter(Boolean);
}

/**
 * Problems on a page, as one sentence each, found from the cells' geometry (no browser).
 * @param {import("./drawio.mjs").Page} page
 * @param {{ kinds?: string[], legendKinds?: string[] }} legend element kinds the page uses, and those its legend shows
 * @returns {string[]}
 */
export function checkPage(page, metrics, { kinds = [], legendKinds = [] } = {}) {
  const byId = new Map(page.cells.map((c) => [c.id, c]));
  const vs = new Map();
  const place = (c) => {
    if (!vs.has(c.id)) { const p = byId.get(c.parent), o = p?.kind === "vertex" ? place(p) : { x: 0, y: 0 };
      vs.set(c.id, { x: c.geo.x + o.x, y: c.geo.y + o.y, w: c.geo.width, h: c.geo.height }); }
    return vs.get(c.id);
  };
  const origin = (c) => { const p = byId.get(c.parent); return p?.kind === "vertex" ? place(p) : { x: 0, y: 0 }; };
  const verts = page.cells.filter((c) => c.kind === "vertex");
  verts.forEach(place);
  const ancestors = (c) => { const out = new Set(); for (let p = byId.get(c.parent); p; p = byId.get(p.parent)) out.add(p.id); return out; };

  const texts = [], shapes = [], edges = [];
  for (const c of verts) {
    const st = c.style, b = vs.get(c.id), isText = st.text === null, isLine = st.line === null;
    if (c.value.trim()) {
      const lines = lineBoxes(c, b, metrics, st.align || "center", st.verticalAlign || "middle");
      if (lines.length) texts.push({ id: c.id, c, b: union(lines), lines, words: c.value.split("\n").map((s) => s.trim()).filter(Boolean).join(" "), cell: b });
    }
    if (isText || st.shape === "image") continue;
    if (isLine || Math.min(b.w, b.h) <= 3) { // a hairline or a line cell is a line: words must not touch it, cards may meet it
      const pts = []; const n = Math.max(1, Math.ceil(Math.max(b.w, b.h) / 2));
      for (let i = 0; i <= n; i++) pts.push(b.w >= b.h ? { x: b.x + (b.w * i) / n, y: b.y + b.h / 2 } : { x: b.x + b.w / 2, y: b.y + (b.h * i) / n });
      edges.push({ id: c.id, c, pts, line: [pts[0], pts.at(-1)], guide: true });
    } else if (st.fillColor !== "none") shapes.push({ id: c.id, c, b, diamond: st.shape === "rhombus" });
  }
  for (const c of page.cells.filter((c) => c.kind === "edge")) {
    const rt = route(c, vs, origin(c)), st = c.style;
    edges.push({ id: c.id, c, pts: samples(rt), line: rt, guide: false });
    if (!c.value.trim()) continue;
    const { cx, ty: cy } = labelBox(c, rt); // where the renderer places the label
    const lines = lineBoxes(c, { x: cx - 50, y: cy, w: 100, h: 0 }, metrics, "center", "middle");
    if (lines.length) texts.push({ id: c.id, c, b: union(lines), lines, words: c.value.split("\n").map((s) => s.trim()).filter(Boolean).join(" "), cell: null });
  }

  const all = [...texts.map((t) => t.b), ...shapes.map((s) => s.b)];
  const bounds = all.length ? union(all) : { x: 0, y: 0, w: 0, h: 0 }, area = bounds.w * bounds.h;
  const ends = new Set(edges.flatMap((e) => [e.c.source, e.c.target]).filter(Boolean));
  for (const s of shapes) s.holds = s.b.w * s.b.h > 0.6 * area || shapes.some((o) => o !== s && ends.has(o.id) && inside(o.b, s.b));
  const quote = (t) => '"' + t.words.slice(0, 40) + '"';
  const name = (id) => {
    const s = shapes.find((s) => s.id === id);
    if (s && s.b.w * s.b.h > 0.6 * area) return "the page background";
    const t = s && texts.find((t) => t.c.kind === "vertex" && inside(t.b, s.b) && t.id !== id); // the first words inside it: its title
    return t ? "the box of " + '"' + t.c.value.split("\n")[0].trim().slice(0, 40) + '"' : "the box " + id;
  };
  const order = new Map(page.cells.map((c, i) => [c.id, i])); // a label's background masks only the lines drawn before it
  const edgeText = (e) => texts.find((t) => t.id === e.id);
  const inShape = (p, s, d) => s.diamond
    ? Math.abs(p.x - s.b.x - s.b.w / 2) / (s.b.w / 2 - d) + Math.abs(p.y - s.b.y - s.b.h / 2) / (s.b.h / 2 - d) < 1
    : p.x > s.b.x + d && p.x < s.b.x + s.b.w - d && p.y > s.b.y + d && p.y < s.b.y + s.b.h - d;
  const out = [];
  const bg = (s) => texts.every((t) => inside(t.b, s.b)); // the page background holds every word

  // the words: no credit, no slop, no step numbers
  const credit = new RegExp(CREDIT, "i"), slop = new RegExp(SLOP, "iu");
  for (const t of texts) {
    const w = t.words, mono = /mono/i.test(t.c.style.fontFamily ?? "");
    if (credit.test(w)) out.push(quote(t) + " reads as a credit or a watermark: remove it");
    // an exclamation mark is slop in words, and an operator in code
    if (slop.test(w) || (!mono && /!(?!=)/.test(w))) out.push(quote(t) + " reads as AI slop (a buzzword, an exclamation mark or an emoji): say the plain fact");
    if (/^\d{1,3}$/.test(w) && t.cell && t.cell.w <= 36 && t.cell.h <= 36) out.push(quote(t) + " is a numbered card: cards carry no numbers, remove it");
    if (/(^|\s)\(\d{1,3}(\s*([,–-]|and)\s*\d{1,3})+\)/.test(w) || (w.length > 60 && /(^|\s)\(\d{1,3}\)/.test(w)))
      out.push(quote(t) + " refers to step numbers: tell the order in words");
  }
  // LikeC4's placeholder for merged relations
  for (const c of page.cells) if (c.kind === "edge" && c.value.includes("[...]")) out.push(`the label of the arrow ${c.id} still reads [...]: write what the merged relations do`);
  // each kind of element on the page appears in the legend
  for (const k of kinds) if (!legendKinds.includes(k)) out.push(`the legend does not show the kind "${k}" that the page uses: add it`);

  // the layout: nothing touches, nothing crosses
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => { if (hit(grow(a.b, -1), grow(b.b, -1))) out.push(quote(a) + " overlaps " + quote(b)); }));
  shapes.forEach((a, i) => shapes.slice(i + 1).forEach((b) => {
    const kin = ancestors(a.c).has(b.id) || ancestors(b.c).has(a.id);
    if (!kin && hit(grow(a.b, -1), grow(b.b, -1)) && !inside(a.b, grow(b.b, 1)) && !inside(b.b, grow(a.b, 1))) out.push(name(a.id) + " overlaps " + name(b.id));
  }));
  for (const e of edges) for (const t of texts) {
    // a label with a background masks its own line, and any line that shares that stretch of it
    const owner = edges.find((o) => o.id === t.id), T = grow(t.b, 1.5);
    const masked = owner && (owner.c.style.labelBackgroundColor ?? "none") !== "none";
    const near = (p) => owner.pts.some((q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 2);
    const through = e.pts.filter((p) => p.x > T.x && p.x < T.x + T.w && p.y > T.y && p.y < T.y + T.h);
    if (through.length && !(masked && (e === owner || (order.get(e.id) < order.get(owner.id) && through.every(near))))) out.push("a line (" + e.id + ") runs through " + quote(t));
  }
  for (const e of edges) for (const s of shapes) {
    if (e.guide || s.holds || s.id === e.c.source || s.id === e.c.target || s.b.w * s.b.h < 600) continue;
    if (e.pts.some((p) => inShape(p, s, 3))) out.push("a line (" + e.id + ") crosses " + name(s.id));
  }
  // an arrow passes through a compartment that holds neither end (a compartment in an end, or holding one, is passable)
  for (const e of edges) for (const s of shapes) {
    const ends = [e.c.source, e.c.target].map((id) => vs.get(id));
    if (e.guide || !s.holds || bg(s) || ends.some((r) => !r || inside(r, s.b) || inside(s.b, r))) continue;
    if (e.pts.some((p) => inShape(p, s, 3))) out.push(`arrow ${e.id} passes through ${name(s.id)}: route it round it, or move the box`);
  }
  // two arrows that cross; a merge, a fork or a shared stretch only touches
  const turn = (p, q, r) => { const v = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return Math.abs(v) < 0.5 ? 0 : Math.sign(v); };
  const crosses = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
  const segs = (e) => e.line.slice(1).map((p, i) => [e.line[i], p]);
  edges.forEach((a, i) => edges.slice(i + 1).forEach((b) => {
    if (a.guide || b.guide) return;
    const sb = segs(b);
    const [later, earlier] = order.get(a.id) > order.get(b.id) ? [a, b] : [b, a]; // a jump bridges the crossing, but only on the edge drawn after the one it hops, and only where an arc is drawn
    const bridged = () => later.c.style.jumpStyle === "arc" && (() => { const hops = jumpPlan(later.line, later.c.style, [earlier.line]).flat(); return hops.length > 0 && hops.every((h) => h.drawn); })();
    if (segs(a).some(([p, q]) => sb.some(([r, s]) => crosses(p, q, r, s))) && !bridged()) out.push("arrows " + a.id + " and " + b.id + " cross: reroute one");
  }));
  // two arrows that share no end must not run side by side
  edges.forEach((a, i) => edges.slice(i + 1).forEach((b) => {
    if (a.guide || b.guide || !a.c.source || !b.c.source) return;
    if ([a.c.source, a.c.target].some((id) => id === b.c.source || id === b.c.target)) return;
    const w = sideBySide(a.line, b.line);
    if (w) out.push("arrows " + a.id + " and " + b.id + " run " + Math.round(w.dist) + " px apart side by side: route one elsewhere");
  }));
  // arrow ends on one side of a card keep 20 px between them, and no leg between two bends is shorter than that (the first and last
  // legs are the stubs at the cards)
  const arrows = edges.filter((e) => !e.guide && e.c.source && e.c.target);
  // the side of card id that port p is on; at a corner, the one its leg to q is square to
  const sideAt = (id, p, q) => {
    const b = vs.get(id);
    if (!b) return null;
    const d = { N: Math.abs(p.y - b.y), S: Math.abs(p.y - b.y - b.h), W: Math.abs(p.x - b.x), E: Math.abs(p.x - b.x - b.w) }, ks = Object.keys(d).sort((u, v) => d[u] - d[v]);
    const vertical = q && Math.abs(q.x - p.x) < Math.abs(q.y - p.y);
    return (q && ks.find((k) => d[k] - d[ks[0]] < 0.5 && (k === "N" || k === "S") === vertical)) || ks[0];
  };
  const ports = arrows.flatMap((e) => [[e, e.c.source, e.line[0], e.line[1]], [e, e.c.target, e.line.at(-1), e.line.at(-2)]]).map(([e, id, p, q]) => {
    const side = sideAt(id, p, q);
    return side && { e, id, side, at: side === "N" || side === "S" ? p.x : p.y };
  }).filter(Boolean);
  ports.forEach((a, i) => ports.slice(i + 1).forEach((b) => {
    // 0.5 px of slack: a pin is a fraction of the card to 4 decimals, so two ports 20 px apart can land 19.99 px apart
    if (a.e === b.e || a.id !== b.id || a.side !== b.side || Math.abs(a.at - b.at) >= 19.5) return;
    out.push("arrows " + a.e.id + " and " + b.e.id + " meet the side of " + name(a.id).replace(/^the box of /, "") + " " + Math.round(Math.abs(a.at - b.at)) + " px apart: keep 20 px");
  }));
  // an arrow leaves and meets its cards head-on, square to the side, with a first and a last leg of 20 px at least
  for (const e of arrows) {
    const l = e.line.filter((p, i, a) => i === 0 || i === a.length - 1 || !((a[i - 1].x === p.x && p.x === a[i + 1].x) || (a[i - 1].y === p.y && p.y === a[i + 1].y)));
    const ends = [[e.c.source, l[0], l[1], "leaves", "leave it", "first"], [e.c.target, l.at(-1), l.at(-2), "meets", "enter it", "last"]];
    for (const [id, p, q, verb, fix, which] of ends) {
      const side = sideAt(id, p, q), how = side && q && headOn(p, q, side);
      const card = name(id).replace(/^the box of /, ""), len = how && Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
      if (how === "along") out.push(`arrow ${e.id} ${verb} ${card} along its side: ${fix} head-on`);
      // a two-point arrow has one leg: its length is told once, at the head
      else if (how === "short" && (l.length > 2 || which === "last")) out.push(`arrow ${e.id} ${verb} ${card} with a ${which} leg of ${Math.round(len)} px: keep 20 px`);
    }
  }
  // an arrow takes no long way round, and leaves and meets its cards by a side that faces the other card when one is free
  const portsAt = (id, side, but) => ports.filter((p) => p.id === id && p.side === side && p.e !== but).map((p) => p.at);
  // the compartments a straight way out crosses, and the words it keeps off: their titles, outside every card (the converter's one list);
  // the page background holds every word
  const boxes = shapes.filter((s) => s.holds && !bg(s)).map((s) => s.b);
  const loose = texts.filter((t) => t.c.kind === "vertex" && boxes.some((b) => inside(t.b, b)) && !shapes.some((s) => !s.holds && inside(t.b, s.b))).map((t) => t.b);
  for (const e of arrows) {
    if (e.c.source === e.c.target) continue; // a loop back to its own card is long by nature
    const d = detour(e.line);
    if (d) out.push(`arrow ${e.id} detours: ${Math.round(d.len)} px for ${/^8/.test(String(Math.round(d.trip))) ? "an" : "a"} ${Math.round(d.trip)} px trip`);
    for (const [id, other, p, verb] of [[e.c.source, e.c.target, e.line[0], "leaves"], [e.c.target, e.c.source, e.line.at(-1), "enters"]]) {
      const r = vs.get(id), o = vs.get(other), side = sideAt(id, p, verb === "leaves" ? e.line[1] : e.line.at(-2)), face = r && o ? facingSides(r, o) : [];
      if (r && turnsBack(verb === "leaves" ? e.line : [...e.line].reverse(), r, side)) out.push(`arrow ${e.id} detours: it turns back round ${name(id).replace(/^the box of /, "")}`);
      else if (face.length && !face.includes(side) && face.some((f) => roomOn(r, f, portsAt(id, f, e), o, { words: loose, boxes, need: edgeText(e) ? edgeText(e).b.w + 40 : 0 })))
        out.push(`arrow ${e.id} detours: it ${verb} ${name(id).replace(/^the box of /, "")} by a side that does not face ${name(other).replace(/^the box of /, "")}`);
    }
  }
  // arrows on one side of a card leave it in the order of where they go, so they do not cross near it
  const from = (e, id) => (e.c.source === id ? e.line : [...e.line].reverse());
  ports.forEach((a, i) => ports.slice(i + 1).forEach((b) => {
    if (a.e === b.e || a.id !== b.id || a.side !== b.side || !crossedNear(from(a.e, a.id), from(b.e, b.id))) return;
    const verb = a.e.c.source === a.id && b.e.c.source === b.id ? "leave" : a.e.c.target === a.id && b.e.c.target === b.id ? "enter" : "meet";
    out.push(`arrows ${a.e.id} and ${b.e.id} ${verb} ${name(a.id).replace(/^the box of /, "")} crossed: swap their ports`);
  }));
  for (const e of arrows) e.line.slice(1, -1).forEach((p, i, mid) => {
    const q = mid[i + 1], len = q ? Math.abs(q.x - p.x) + Math.abs(q.y - p.y) : Infinity;
    if (len < 20) out.push("arrow " + e.id + " has a leg of " + Math.round(len) + " px between two bends: keep 20 px");
  });
  for (const t of texts) for (const s of shapes) {
    const T = grow(t.b, -1);
    if (s.id !== t.id && hit(T, s.b) && !inside(T, s.b)) out.push(quote(t) + " crosses the edge of " + name(s.id));
  }
  for (const t of texts) if (t.cell) {
    const over = Math.max(t.cell.x - t.b.x, t.b.x + t.b.w - t.cell.x - t.cell.w);
    if (over > 2) out.push(quote(t) + " is wider than its box by " + Math.ceil(over) + " px");
    const under = Math.max(t.cell.y - t.b.y, t.b.y + t.b.h - t.cell.y - t.cell.h);
    if (under > 3) out.push(quote(t) + " is taller than its box by " + Math.ceil(under) + " px");
  }
  // near misses read as crowding: words 6 px apart on one row, a line 12 px from words it neither carries nor enters
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
    const row = Math.min(a.b.y + a.b.h, b.b.y + b.b.h) - Math.max(a.b.y, b.b.y);
    const gap = Math.max(b.b.x - a.b.x - a.b.w, a.b.x - b.b.x - b.b.w);
    if (row > 0.5 * Math.min(a.b.h, b.b.h) && gap >= 0 && gap < 6) out.push(quote(a) + " and " + quote(b) + " are " + Math.round(gap) + " px apart: keep 6 px between words on a row");
  }));
  const holds = (id, t) => { const s = shapes.find((s) => s.id === id); return s && inside(t.b, grow(s.b, 1)); };
  // a legend's sample is a short free line 8 px before its words, by design
  const sample = (e) => !e.c.source && !e.c.target && e.pts.length && (({ w, h }) => Math.max(w, h) <= 48)(union(e.pts.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 }))));
  for (const e of edges) if (!e.guide && !sample(e)) for (const t of texts) {
    const owner = edges.find((o) => o.id === t.id);
    if (owner === e || holds(e.c.source, t) || holds(e.c.target, t)) continue;
    const close = e.pts.filter((p) => dist(p, t.b) < 12);
    if (!close.length || close.some((p) => dist(p, t.b) <= 1.5)) continue;
    if (owner && order.get(e.id) < order.get(owner.id) && close.every((p) => owner.pts.some((q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 2))) continue;
    out.push("a line (" + e.id + ") passes " + Math.round(Math.min(...close.map((p) => dist(p, t.b)))) + " px from " + quote(t) + ": keep 12 px, or route it on the other side");
  }
  return [...new Set(out)];
}
