// Page -> SVG -> PNG without a browser or draw.io. The rules are fitted against draw.io's own exports (see test/golden).

const PAD = 16; // bento's render pads the export evenly by 16 px

/** What a cell may use. Anything else throws UnsupportedStyle: the renderer never guesses. */
export const SUBSET = {
  bare: ["text", "line"],
  keys: [
    "fillColor", "fillOpacity", "strokeColor", "strokeWidth", "dashed", "dashPattern", "rounded", "arcSize", "absoluteArcSize",
    "shadow", "shadowColor", "shadowOpacity", "shadowOffsetX", "shadowOffsetY", "shadowBlur", "rotation", "direction",
    "shape", "image", "imageAspect", "aspect", "overflow", "html",
    "fontFamily", "fontSource", "fontSize", "fontColor", "fontStyle", "align", "verticalAlign",
    "spacing", "spacingLeft", "spacingRight", "spacingTop", "spacingBottom", "labelBackgroundColor",
    "edgeStyle", "endArrow", "endFill", "endSize", "startArrow",
    "exitX", "exitY", "exitDx", "exitDy", "entryX", "entryY", "entryDx", "entryDy", "jumpStyle", "jumpSize",
  ],
  // A key is accepted only with the values whose effect the renderer draws (or that change nothing in a picture).
  values: {
    shape: ["rect", "rhombus", "image"], edgeStyle: ["orthogonalEdgeStyle"], endArrow: ["none", "block"], startArrow: ["none"], endFill: ["1"],
    html: ["0"], aspect: ["fixed"], imageAspect: ["0"], overflow: ["fill"], rounded: ["0", "1"], absoluteArcSize: ["0", "1"],
    dashed: ["0", "1"], shadow: ["0", "1"], align: ["left", "center", "right"], verticalAlign: ["top", "middle", "bottom"],
    direction: ["south", "north", "east", "west"], fontFamily: ["Instrument Sans", "IBM Plex Mono"], fontSource: [/^https%3A%2F%2Ffonts\.googleapis\.com%2F/],
    jumpStyle: ["arc"], jumpSize: ["10"], // the arc is fitted against draw.io at jumpSize 10 only
  },
};

export class UnsupportedStyle extends Error {
  constructor(key, cellId, value) {
    super(`cell ${cellId}: style ${key}${value ? `=${value}` : ""} is outside the supported subset`);
    this.key = key;
    this.cellId = cellId;
  }
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); // also escapes attribute values, such as a group id taken from its title
const num = (v, d = 0) => (v == null || v === "" || Number.isNaN(Number(v)) ? d : Number(v));
const r2 = (n) => +n.toFixed(2);
const bare = (st, k) => st[k] === null;

function check(c) {
  for (const [k, v] of Object.entries(c.style)) {
    if (v === null ? !SUBSET.bare.includes(k) : !SUBSET.keys.includes(k)) throw new UnsupportedStyle(k, c.id);
    if (v !== null && SUBSET.values[k] && !SUBSET.values[k].some((a) => (a instanceof RegExp ? a.test(v) : a === v))) throw new UnsupportedStyle(k, c.id, v);
  }
  const st = c.style;
  if (st.direction !== undefined && !bare(st, "line")) throw new UnsupportedStyle("direction", c.id, st.direction); // drawn on a line only
  if (st.rotation !== undefined && (bare(st, "line") || bare(st, "text") || st.shape === "image")) throw new UnsupportedStyle("rotation", c.id, st.rotation);
  if (num(c.style.fontStyle) & 6) throw new UnsupportedStyle("fontStyle", c.id, c.style.fontStyle); // italic, underline
  if (c.kind === "edge" && c.style.endArrow === undefined) throw new UnsupportedStyle("endArrow", c.id); // draw.io would draw "classic"
}

const pair = /light-dark\(\s*((?:rgba?\([^)]*\)|[^,()])+?)\s*,\s*((?:rgba?\([^)]*\)|[^,()])+?)\s*\)/g;
const colour = (v, theme, dflt = "none") => {
  if (v === undefined || v === "" || v === null) return dflt;
  v = v.replace(pair, (_, l, d) => (theme === "dark" ? d : l)).trim();
  return v === "default" ? dflt : v;
};

// Glyph outlines from the same fonts: resvg takes ~15 ms to shape every <text>, outlines are instant (kerning kept).
function glyphPath(fonts, str, mono, bold, size, x, y, anchor) {
  const f = fonts[`${mono ? "mono" : "sans"}${bold ? 600 : 400}`], run = f.layout(str), k = size / f.unitsPerEm;
  const w = run.positions.reduce((t, p) => t + p.xAdvance, 0) * k;
  let pen = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x, d = "";
  run.glyphs.forEach((g, i) => {
    const p = run.positions[i], ox = pen + p.xOffset * k, oy = y - p.yOffset * k;
    const X = (v) => r2(ox + v * k), Y = (v) => r2(oy - v * k);
    for (const { command, args: a } of g.path.commands) {
      if (command === "moveTo") d += `M${X(a[0])} ${Y(a[1])}`;
      else if (command === "lineTo") d += `L${X(a[0])} ${Y(a[1])}`;
      else if (command === "quadraticCurveTo") d += `Q${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])}`;
      else if (command === "bezierCurveTo") d += `C${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])} ${X(a[4])} ${Y(a[5])}`;
      else if (command === "closePath") d += "Z";
    }
    pen += p.xAdvance * k;
  });
  return d;
}

// draw.io, html=0: line height round(1.2 * size); first baseline centre + fontSize/2 - 1, fitted against its export
function textSvg(ctx, c, box, opts = {}) {
  const { st, value } = { st: c.style, value: c.value };
  if (!value) return "";
  const lines = value.split("\n"), size = num(st.fontSize, 12), bold = num(st.fontStyle) & 1, lh = Math.round(size * 1.2);
  const align = opts.align || st.align || "center", va = opts.valign || st.verticalAlign || "middle", sp = num(st.spacing, 2);
  const left = num(st.spacingLeft) + sp, right = num(st.spacingRight) + sp, top = num(st.spacingTop) + sp, bot = num(st.spacingBottom) + sp;
  const H = lines.length * lh;
  let x, anchor;
  if (align === "left") { x = box.x + left; anchor = "start"; } else if (align === "right") { x = box.x + box.w - right; anchor = "end"; } else { x = box.x + box.w / 2 + (left - right) / 2; anchor = "middle"; }
  const top0 = va === "top" ? box.y + top : va === "bottom" ? box.y + box.h - bot - H : box.y + box.h / 2 - H / 2 + (top - bot) / 2;
  const b0 = size / 2 - 1 + lh / 2;
  const fam = st.fontFamily || "Helvetica", mono = /mono/i.test(fam), fill = colour(st.fontColor, ctx.theme, "#000000");
  if (ctx.mode === "png") return `<path d="${lines.map((l, i) => glyphPath(ctx.fonts, l, mono, bold, size, x, top0 + b0 + i * lh, anchor)).join("")}" fill="${fill}"/>`;
  const ts = lines.map((l, i) => `<text x="${r2(x)}" y="${r2(top0 + b0 + i * lh)}">${esc(l)}</text>`).join("");
  return `<g fill="${fill}" font-family="'${fam}'" ${bold ? 'font-weight="600" ' : ""}text-anchor="${anchor}" font-size="${size}px">${ts}</g>`;
}

const dashOf = (st, sw) => (st.dashed === "1" ? ` stroke-dasharray="${(st.dashPattern || "3 3").split(/[\s,]+/).map((n) => r2(+n * sw)).join(" ")}"` : "");
const strokeAttrs = (st, theme) => {
  const sc = colour(st.strokeColor, theme, "#000000"), sw = num(st.strokeWidth, 1);
  return sc === "none" ? ' stroke="none"' : ` stroke="${sc}"${sw !== 1 ? ` stroke-width="${sw}"` : ""}${dashOf(st, sw)}`;
};

// an icon becomes a nested <svg>, stretched to the cell like draw.io does
function inlineIcon(g, svgText) {
  const m = svgText && svgText.replace(/<!--[\s\S]*?-->|<\?xml[^>]*>/g, "").trim().match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/);
  if (!m) return null;
  const keep = [...m[1].matchAll(/\s(viewBox|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin)="[^"]*"/g)].map((x) => x[0]).join("");
  return `<svg x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}"${keep} preserveAspectRatio="none">${m[2]}</svg>`;
}

function vertexSvg(ctx, c, g) {
  const st = c.style, theme = ctx.theme, isText = bare(st, "text");
  const fillv = colour(st.fillColor, theme, isText ? "none" : "#ffffff");
  const fill = (fillv === "none" ? ' fill="none"' : ` fill="${fillv}"`) + (st.fillOpacity ? ` fill-opacity="${num(st.fillOpacity) / 100}"` : "");
  const rot = num(st.rotation), tr = rot ? ` transform="rotate(${rot},${r2(g.x + g.w / 2)},${r2(g.y + g.h / 2)})"` : "";
  const sa = strokeAttrs(st, theme), sw = num(st.strokeWidth, 1);
  const filt = st.shadow === "1" ? ` filter="url(#${ctx.shadow(st)})"` : "";
  let shape;
  if (st.shape === "image") {
    const m = (st.image || "").match(/^data:image\/svg\+xml[;,](?:base64,)?(.*)$/);
    shape = inlineIcon(g, m ? Buffer.from(m[1], "base64").toString("utf8") : null)
      || `<image x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" preserveAspectRatio="none" href="${m ? `data:image/svg+xml;base64,${m[1]}` : st.image}"/>`;
  } else if (st.shape === "rhombus") {
    shape = `<path d="M ${g.x + g.w / 2} ${g.y} L ${g.x + g.w} ${g.y + g.h / 2} L ${g.x + g.w / 2} ${g.y + g.h} L ${g.x} ${g.y + g.h / 2} Z"${fill}${sa}${filt}${tr}/>`;
  } else if (bare(st, "line")) {
    const vert = st.direction === "south" || st.direction === "north", cx = g.x + g.w / 2, cy = g.y + g.h / 2, hl = vert ? g.h : g.w;
    // draw.io draws the line along the middle, then rotates the cell
    shape = `<path d="M ${r2(cx - hl / 2)} ${r2(cy)} L ${r2(cx + hl / 2)} ${r2(cy)}" fill="none"${sa}${vert ? ` transform="rotate(90,${r2(cx)},${r2(cy)})"` : ""}/>`;
    if (sw % 2 === 1) shape = `<g transform="translate(0.5,0.5)">${shape}</g>`;
  } else if (!(isText && fillv === "none" && colour(st.strokeColor, theme, "none") === "none")) {
    let rx = 0;
    if (st.rounded === "1") rx = st.absoluteArcSize === "1" ? num(st.arcSize, 15) / 2 : (Math.min(g.w, g.h) * num(st.arcSize, 15)) / 100;
    rx = Math.min(rx, g.w / 2, g.h / 2);
    shape = `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}"${rx ? ` rx="${r2(rx)}" ry="${r2(rx)}"` : ""}${fill}${sa}${filt}${tr}/>`;
    if (sa !== ' stroke="none"' && sw % 2 === 1) shape = `<g transform="translate(0.5,0.5)">${shape}</g>`;
  } else shape = `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" fill="none" stroke="none"/>`;
  return shape + textSvg(ctx, c, g);
}

// ---- edges -------------------------------------------------------------------------------------------------------
const sideOf = (x, y) => (x === 0 ? "W" : x === 1 ? "E" : y === 0 ? "N" : y === 1 ? "S" : null); // a corner counts as its left or right side (fitted)
const axisOf = (side) => (side === "E" || side === "W" ? "H" : "V");
function pin(st, v, kind, other) {
  const X = st[`${kind}X`], Y = st[`${kind}Y`];
  if (X !== undefined && Y !== undefined) {
    const fx = +X, fy = +Y;
    const side = sideOf(fx, fy) || (Math.min(fx, 1 - fx) < Math.min(fy, 1 - fy) ? (fx < 0.5 ? "W" : "E") : fy < 0.5 ? "N" : "S");
    return { x: v.x + fx * v.w + num(st[`${kind}Dx`]), y: v.y + fy * v.h + num(st[`${kind}Dy`]), side };
  }
  // no constraint: the middle of the side that faces the other end
  const cx = v.x + v.w / 2, cy = v.y + v.h / 2, dx = other.x - cx, dy = other.y - cy;
  if (Math.abs(dx) * v.h > Math.abs(dy) * v.w) return dx > 0 ? { x: v.x + v.w, y: cy, side: "E" } : { x: v.x, y: cy, side: "W" };
  return dy > 0 ? { x: cx, y: v.y + v.h, side: "S" } : { x: cx, y: v.y, side: "N" };
}

export function route(c, vs, origin) {
  const sv = vs.get(c.source), tv = vs.get(c.target);
  const cen = (v) => ({ x: v.x + v.w / 2, y: v.y + v.h / 2 });
  const at = (p, name) => { if (!p) throw new Error(`edge ${c.id}: no ${name} and no ${name === "sourcePoint" ? "source" : "target"} cell`); return { x: p[0] + origin.x, y: p[1] + origin.y }; };
  const way = (c.geo.points || []).map(([x, y]) => ({ x: x + origin.x, y: y + origin.y }));
  if (c.style.edgeStyle !== "orthogonalEdgeStyle" || !sv || !tv) {
    // draw.io draws an edge without edgeStyle straight through its points; a free end is its sourcePoint / targetPoint
    const first = way[0] ?? (tv ? cen(tv) : at(c.geo.targetPoint, "targetPoint")), last = way.at(-1) ?? (sv ? cen(sv) : at(c.geo.sourcePoint, "sourcePoint"));
    const a = sv ? pin(c.style, sv, "exit", first) : at(c.geo.sourcePoint, "sourcePoint"), b = tv ? pin(c.style, tv, "entry", last) : at(c.geo.targetPoint, "targetPoint");
    return [{ x: a.x, y: a.y }, ...way, { x: b.x, y: b.y }];
  }
  const a = pin(c.style, sv, "exit", cen(tv)), b = pin(c.style, tv, "entry", cen(sv));
  // Waypoints are corners the line passes through (within 1 px it snaps to the pin's line). Legs that are not axis-aligned get
  // one L-bend, chosen so that the segments alternate in axis and the last one meets the entry pin head on.
  const near = (u, v) => Math.abs(u - v) <= 1;
  const P = [{ x: a.x, y: a.y }, ...way, { x: b.x, y: b.y }];
  const n = P.length;
  for (let i = 1; i < n - 1; i++) {
    if (near(P[i].y, P[i - 1].y)) P[i].y = P[i - 1].y; else if (near(P[i].x, P[i - 1].x)) P[i].x = P[i - 1].x;
  }
  if (near(P[n - 2].x, b.x) && axisOf(b.side) === "V") P[n - 2].x = b.x;
  if (near(P[n - 2].y, b.y) && axisOf(b.side) === "H") P[n - 2].y = b.y;
  let nextAxis = axisOf(b.side); // axis of the segment that follows the leg being built
  const legs = [];
  for (let i = n - 2; i >= 0; i--) {
    const p = P[i], q = P[i + 1];
    let corner = null, ax; // ax: axis of the leg's last segment
    if (near(p.x, q.x) && !near(p.y, q.y)) ax = "V"; else if (near(p.y, q.y) && !near(p.x, q.x)) ax = "H";
    else if (near(p.x, q.x) && near(p.y, q.y)) ax = nextAxis === "H" ? "V" : "H";
    else { ax = i === n - 2 ? axisOf(b.side) : nextAxis === "H" ? "V" : "H"; corner = ax === "H" ? { x: p.x, y: q.y } : { x: q.x, y: p.y }; }
    legs[i] = corner;
    nextAxis = corner ? (ax === "H" ? "V" : "H") : ax; // an L starts on the other axis than it ends
  }
  let pts = [];
  P.forEach((p, i) => { pts.push(p); if (legs[i]) pts.push(legs[i]); });
  if (way.length) {
    // Fitted against draw.io: with waypoints the first segment is vertical whatever the exit side, and the waypoints give the
    // coordinates of the following segments in turn (y1, x1, y2, x2, ...); two segments then reach the pin. A last coordinate
    // that would end on the wrong axis is dropped.
    let m = 2 * way.length;
    if ((m % 2 === 1) !== (axisOf(b.side) === "V")) m--;
    pts = [{ x: a.x, y: a.y }];
    let cur = pts[0];
    for (let k = 0; k < m; k++) {
      const w = way[k >> 1], c = k % 2 ? w.x : w.y;
      cur = k % 2 ? { x: c, y: cur.y } : { x: cur.x, y: c };
      pts.push(cur);
    }
    if (m % 2 === 0) pts.push({ x: cur.x, y: b.y }); else pts.push({ x: b.x, y: cur.y });
    pts.push({ x: b.x, y: b.y });
  }
  // arriving from the wrong side of the entry pin: go round it
  if (pts.length >= 2) {
    const l = pts.at(-1), p = pts.at(-2), dir = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[b.side];
    if (dir && (l.x - p.x) * dir[0] + (l.y - p.y) * dir[1] < -0.01) {
      const o = 10;
      if (axisOf(b.side) === "H") { const out = b.x + (b.side === "E" ? o : -o), mid = (a.y + (a.side === "S" ? tv.y : tv.y + tv.h)) / 2; pts = [pts[0], { x: pts[0].x, y: mid }, { x: out, y: mid }, { x: out, y: b.y }, l]; }
      else { const out = b.y + (b.side === "S" ? o : -o), mid = (a.x + b.x) / 2; pts = [pts[0], { x: mid, y: pts[0].y }, { x: mid, y: out }, { x: b.x, y: out }, l]; }
    }
  }
  const clean = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.01);
  // a Z (same-axis exit and arrival, no waypoint): jog halfway between the pins
  if (way.length === 0 && axisOf(a.side) === axisOf(b.side) && !near(a.x, b.x) && !near(a.y, b.y)) {
    const h = axisOf(a.side) === "V", mid = h ? (a.y + b.y) / 2 : (a.x + b.x) / 2;
    return h ? [clean[0], { x: a.x, y: mid }, { x: b.x, y: mid }, clean.at(-1)] : [clean[0], { x: mid, y: a.y }, { x: mid, y: b.y }, clean.at(-1)];
  }
  return clean;
}

/**
 * Where edge c's label lands on its drawn path rt: centre, box (draw.io draws it 2 px taller than stored) and the direction of
 * the stretch it sits on. An exactly centred label follows the pin-to-pin path, any other the path to the arrow tip (fitted);
 * geo.y moves it sideways, geo.offset in both axes.
 */
export function labelBox(c, rt) {
  const sw = num(c.style.strokeWidth, 1), tip = rt.map((p) => ({ ...p }));
  { const t = tip.at(-1), p = tip.at(-2), L = Math.hypot(t.x - p.x, t.y - p.y) || 1, k = 1.12 * sw; t.x -= ((t.x - p.x) / L) * k; t.y -= ((t.y - p.y) / L) * k; }
  const full = c.geo.x === 0 ? rt : tip, lens = full.slice(1).map((p, i) => Math.hypot(p.x - full[i].x, p.y - full[i].y));
  let want = (0.5 + c.geo.x / 2) * lens.reduce((s, x) => s + x, 0), i = 0;
  while (i < lens.length - 1 && want > lens[i]) { want -= lens[i]; i++; }
  const p0 = full[i], p1 = full[i + 1], l = lens[i] || 1, ux = (p1.x - p0.x) / l, uy = (p1.y - p0.y) / l;
  const [ox, oy] = c.geo.offset || [0, 0], gy = c.geo.y || 0;
  const size = num(c.style.fontSize, 12), nl = c.value.split("\n").length;
  const cx = p0.x + ux * want + ox - uy * gy, cy = p0.y + uy * want + oy + ux * gy;
  // ty: where the words sit vertically (fitted against draw.io); tip: the path to the arrow tip that a label off centre follows
  return { cx, cy, ty: cy + (Math.abs(ux) > 0.5 ? -1.25 : -0.2), w: c.geo.width, h: (c.geo.height || nl * size * 1.2) + 2, ux, uy, tip };
}

// draw.io's line jump (jumpStyle=arc, jumpSize=10), fitted: where an edge crosses an edge drawn before it, the line stops 5.5 px short,
// bulges 7.15 px (a vertical line to the right, a horizontal one upward, whichever way it runs) and goes on 5.5 px after.
const JUMP = 5.5, BULGE = 7.15;

// The drawn polyline of an edge: the tip stops 1.12 stroke widths short of the pin, and the line stops at the base of a block arrow.
function shortened(st, rt) {
  const sw = num(st.strokeWidth, 1), pts = rt.map((p) => ({ ...p })), n = pts.length;
  { const t = pts.at(-1), p = pts.at(-2), L = Math.hypot(t.x - p.x, t.y - p.y) || 1, k = 1.12 * sw; t.x -= ((t.x - p.x) / L) * k; t.y -= ((t.y - p.y) / L) * k; }
  let head = "";
  const stroke = (theme) => colour(st.strokeColor, theme, "#000000");
  if (st.endArrow === "block") { // length endSize + strokeWidth, half width length / 2; the line stops at its base
    const tip = pts[n - 1], p = pts[n - 2], L = Math.hypot(tip.x - p.x, tip.y - p.y) || 1;
    const ux = (tip.x - p.x) / L, uy = (tip.y - p.y) / L, len = num(st.endSize, 6) + sw, hw = len / 2;
    const bx = tip.x - ux * len, by = tip.y - uy * len;
    head = (theme) => `<path d="M ${r2(tip.x)} ${r2(tip.y)} L ${r2(bx - uy * hw)} ${r2(by + ux * hw)} L ${r2(bx + uy * hw)} ${r2(by - ux * hw)} Z" fill="${stroke(theme)}" stroke="${stroke(theme)}" stroke-width="${sw}" stroke-miterlimit="10"/>`;
    pts[n - 1] = { x: bx, y: by };
  }
  return { pts, head };
}

/**
 * The crossings of an edge with the edges drawn before it, one list per leg of its drawn line, and whether each gets an arc: it needs
 * 5.5 px of straight line on each side (clear of a rounded corner and of the arrow's head) and its own 11 px, so two crossings
 * closer than that leave the second without one. The renderer draws exactly the ones marked drawn; the check and the converter ask
 * the same question here.
 * @param {{ x: number, y: number }[]} rt the edge's route
 * @param {Record<string, string | null>} st its style
 * @param {{ x: number, y: number }[][]} before the routes drawn before it
 * @returns {{ by: number, t: number, drawn: boolean }[][]} by: index into `before`; t: distance along the leg
 */
export function jumpPlan(rt, st, before) {
  const { pts } = shortened(st, rt), n = pts.length, arc = st.rounded === "1" ? num(st.arcSize, 15) / 2 : 0;
  const out = [];
  let used = 0; // how much of the leg the previous corner already took
  for (let i = 1; i < n; i++) {
    const p = pts[i], q = pts[i - 1], nx = pts[i + 1], l1 = Math.hypot(p.x - q.x, p.y - q.y) || 1, end = nx && arc ? Math.min(arc, (l1 - used) / 2) : 0;
    const recs = [];
    if (p.x === q.x || p.y === q.y) before.forEach((other, by) => other.slice(1).forEach((w, j) => {
      const o = other[j];
      if (p.x === q.x ? !(o.y === w.y && Math.min(o.x, w.x) < p.x - 1 && Math.max(o.x, w.x) > p.x + 1 && Math.min(p.y, q.y) < o.y - 1 && Math.max(p.y, q.y) > o.y + 1)
        : !(o.x === w.x && Math.min(o.y, w.y) < p.y - 1 && Math.max(o.y, w.y) > p.y + 1 && Math.min(p.x, q.x) < o.x - 1 && Math.max(p.x, q.x) > o.x + 1)) return;
      recs.push({ by, t: p.x === q.x ? Math.abs(o.y - q.y) : Math.abs(o.x - q.x), drawn: false });
    }));
    recs.sort((a, b) => a.t - b.t);
    let last = -Infinity;
    for (const r of recs) if (r.t - JUMP >= used + 1 && r.t + JUMP <= l1 - end - 1 && r.t - last >= 2 * JUMP) { r.drawn = true; last = r.t; }
    out.push(recs);
    used = nx && arc ? Math.min(arc, Math.hypot(nx.x - p.x, nx.y - p.y) / 2) : 0;
  }
  return out;
}

function edgeSvg(ctx, c, rt) {
  const st = c.style, sw = num(st.strokeWidth, 1), stroke = colour(st.strokeColor, ctx.theme, "#000000");
  const { pts, head: headOf } = shortened(st, rt), n = pts.length, head = headOf ? headOf(ctx.theme) : "";
  const jumps = st.jumpStyle === "arc" ? jumpPlan(rt, st, ctx.before) : null;
  const arc = st.rounded === "1" ? num(st.arcSize, 15) / 2 : 0; // corner radius arcSize / 2, clipped on each side of the corner
  let d = `M ${r2(pts[0].x)} ${r2(pts[0].y)}`, used = 0; // used: how much of the leg the previous corner already took
  for (let i = 1; i < n; i++) {
    const p = pts[i], q = pts[i - 1], nx = pts[i + 1];
    if (jumps) {
      const l1 = Math.hypot(p.x - q.x, p.y - q.y) || 1;
      for (const { t, drawn } of jumps[i - 1]) {
        if (!drawn) continue;
        const ux = (p.x - q.x) / l1, uy = (p.y - q.y) / l1, [bx, by] = ux === 0 ? [BULGE, 0] : [0, -BULGE], a = { x: q.x + ux * (t - JUMP), y: q.y + uy * (t - JUMP) }, b = { x: q.x + ux * (t + JUMP), y: q.y + uy * (t + JUMP) };
        d += ` L ${r2(a.x)} ${r2(a.y)} C ${r2(a.x + bx)} ${r2(a.y + by)} ${r2(b.x + bx)} ${r2(b.y + by)} ${r2(b.x)} ${r2(b.y)} L ${r2(b.x)} ${r2(b.y)}`;
      }
    }
    if (nx && arc) {
      const l1 = Math.hypot(p.x - q.x, p.y - q.y), l2 = Math.hypot(nx.x - p.x, nx.y - p.y), ra = Math.min(arc, (l1 - used) / 2), rb = Math.min(arc, l2 / 2);
      const a = { x: p.x - ((p.x - q.x) / l1) * ra, y: p.y - ((p.y - q.y) / l1) * ra }, b = { x: p.x + ((nx.x - p.x) / l2) * rb, y: p.y + ((nx.y - p.y) / l2) * rb };
      d += ` L ${r2(a.x)} ${r2(a.y)} Q ${r2(p.x)} ${r2(p.y)} ${r2(b.x)} ${r2(b.y)}`; used = rb;
    } else { d += ` L ${r2(p.x)} ${r2(p.y)}`; used = 0; }
  }
  let out = `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-miterlimit="10"${dashOf(st, sw)}/>${head}`;
  if (!c.value) return out;
  // Label: an exactly centred one follows the pin-to-pin path, any other the path to the arrow tip (fitted); geo.y moves it
  // sideways, geo.offset in both axes.
  const { cx, cy, ty, w, h } = labelBox(c, rt);
  const bg = colour(st.labelBackgroundColor, ctx.theme, "none");
  if (bg !== "none") out += `<rect x="${Math.floor(cx - w / 2)}" y="${Math.ceil(cy - h / 2)}" width="${r2(w)}" height="${r2(h)}" fill="${bg}" stroke="none"/>`; // snaps to whole pixels
  const tcy = ty;
  return out + textSvg(ctx, c, { x: cx - w / 2, y: tcy, w, h: 0 }, { align: "center", valign: "middle" });
}

/** Absolute boxes of a page's vertices (a child's geometry is relative to its parent vertex), and the origin of each cell's points. */
export function pageBoxes(page) {
  const byId = new Map(page.cells.map((c) => [c.id, c])), vs = new Map();
  const place = (c) => {
    if (vs.has(c.id)) return vs.get(c.id);
    const p = byId.get(c.parent), o = p?.kind === "vertex" ? place(p) : { x: 0, y: 0 };
    const v = { x: c.geo.x + o.x, y: c.geo.y + o.y, w: c.geo.width, h: c.geo.height };
    vs.set(c.id, v);
    return v;
  };
  page.cells.filter((c) => c.kind === "vertex").forEach(place);
  return { vs, origin: (c) => { const p = byId.get(c.parent); return p?.kind === "vertex" ? vs.get(p.id) : { x: 0, y: 0 }; } };
}

/**
 * @param {import("./drawio.mjs").Page} page
 * @param {{ theme: "light" | "dark", fonts: any, mode: "svg" | "png", title: string, desc: string }} o
 * @returns {string} an SVG
 */
export function renderPage(page, { theme, fonts, mode, title, desc }) {
  page.cells.forEach(check);
  const byId = new Map(page.cells.map((c) => [c.id, c]));
  for (const c of page.cells) for (const k of ["source", "target"]) if (c[k] && byId.get(c[k])?.kind !== "vertex") throw new Error(`edge ${c.id}: ${k} "${c[k]}" names no vertex`);
  const { vs, origin } = pageBoxes(page);
  const routes = new Map(page.cells.filter((c) => c.kind === "edge").map((c) => [c.id, route(c, vs, origin(c))]));

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const v of vs.values()) { add(v.x, v.y); add(v.x + v.w, v.y + v.h); }
  for (const r of routes.values()) r?.forEach((p) => add(p.x, p.y));
  const W = Math.ceil(x1 - x0) + 1 + 2 * PAD, H = Math.ceil(y1 - y0) + 1 + 2 * PAD;

  const defs = new Map();
  const ctx = {
    theme, mode, fonts,
    shadow(st) {
      const op = num(st.shadowOpacity, 100) / 100, dx = num(st.shadowOffsetX, 3), dy = num(st.shadowOffsetY, 3), bl = num(st.shadowBlur);
      const col = colour(st.shadowColor, theme, "#000000"), key = `${op}|${dx}|${dy}|${bl}|${col}`;
      if (!defs.has(key)) defs.set(key, { id: `sh${defs.size}`, svg: "" });
      const d = defs.get(key);
      d.svg = `<filter id="${d.id}" x="-20%" y="-20%" width="140%" height="150%" color-interpolation-filters="sRGB"><feDropShadow dx="${dx}" dy="${dy}" stdDeviation="${bl / 2}" flood-color="${col}" flood-opacity="${op}"/></filter>`;
      return d.id;
    },
  };
  let body = "";
  ctx.before = []; // the routes drawn so far: a jumping edge hops over these
  for (const c of page.cells) {
    const inner = c.kind === "vertex" ? vertexSvg(ctx, c, vs.get(c.id)) : routes.get(c.id) ? edgeSvg(ctx, c, routes.get(c.id)) : "";
    if (c.kind === "edge" && routes.get(c.id)) ctx.before.push(routes.get(c.id));
    if (inner) body += `<g data-cell-id="${esc(c.id)}">${inner}</g>`;
  }
  const face = (family, key, weight) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${fonts.woff2[key]}) format('woff2')}`;
  const css = mode === "svg" ? `<style type="text/css">${face("Instrument Sans", "sans400", 400)}${face("Instrument Sans", "sans600", 600)}${face("IBM Plex Mono", "mono400", 400)}${face("IBM Plex Mono", "mono600", 600)}</style>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${W}px" height="${H}px" viewBox="${-PAD} ${-PAD} ${W} ${H}" style="color-scheme: ${theme}">`
    + `<title>${esc(title)}</title><desc>${esc(desc)}</desc>${css}<defs>${[...defs.values()].map((d) => d.svg).join("")}</defs>`
    + `<rect x="${-PAD}" y="${-PAD}" width="${W}" height="${H}" fill="${theme === "dark" ? "#000000" : "#FFFFFF"}"/><g transform="translate(${-x0},${-y0})">${body}</g></svg>`;
}

/** @returns {Buffer} */
export const pngFromSvg = (svg, Resvg, scale = 2) =>
  Buffer.from(new Resvg(svg, { font: { loadSystemFonts: false }, fitTo: { mode: "zoom", value: scale } }).render().asPng());
