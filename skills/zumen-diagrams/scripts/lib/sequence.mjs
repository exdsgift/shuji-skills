import { UnknownGlyph } from "./icons.mjs";
import { parseStyle } from "../engine/drawio.mjs";
import { finishPage } from "../engine/finish.mjs";
import { ALABEL, ARROW, CARD, DESC_MAX, FONT, INK, MUTED, PAGE, TECH_MAX, TEXT, TITLE_MAX, kindOf, ld, tileColour } from "./convert.mjs";
import { stepNumbers } from "./likec4.mjs";

const YEL = ld("#FFCC00", "#FFD60A");
const CW = 230, MIN_PITCH = 270, MAX_PITCH = 560, X0 = 20, TOP = 112, ROW = 52, LABEL = 30, FP = 28; // FP: a frame stands 28 px outside what it holds
const CLEAR = 32; // a label keeps 16 px from the lifeline on each side
const font = (size, bold = false) => ({ size, bold });

/**
 * Draws a dynamic view with variant `sequence` as one draw.io Page: the actors as header cards in `actors` order, a dashed lifeline
 * under each, one row of 52 px per step, and loop, alt, opt and par frames. Rows and frames are computed here, never taken from LikeC4.
 * @returns {import("../engine/drawio.mjs").Page & { problems: string[], kinds: string[], legendKinds: string[] }}
 */
export function sequenceToPage(view, { metrics, icons }) {
  const cells = [], problems = [], svgs = new Map();
  const svgOf = (name, colour, n) => {
    const k = `${name}|${colour}`;
    if (!svgs.has(k)) {
      let svg;
      try { svg = icons(name); } catch (e) { if (e instanceof UnknownGlyph) e.message += ` on "${n.title}"`; throw e; }
      svgs.set(k, `shape=image;aspect=fixed;imageAspect=0;image=data:image/svg+xml,${Buffer.from(svg.replaceAll("currentColor", colour)).toString("base64")};`);
    }
    return svgs.get(k);
  };
  const vertex = (id, value, style, x, y, w, h) => { cells.push({ id, parent: "1", kind: "vertex", value, style: parseStyle(style), geo: { x, y, width: w, height: h } }); return id; };
  const text = (id, value, size, bold, colour, x, y, w, h) => vertex(id, value, `${TEXT}fontSize=${size};${bold ? "fontStyle=1;" : ""}fontColor=${colour};`, x, y, w, h);
  const line = (id, style, x1, y1, x2, y2, extra = {}) => cells.push({ id, parent: "1", kind: "edge", value: "", style: parseStyle(style),
    geo: { x: 0, y: 0, width: 0, height: 0, relative: true, sourcePoint: [x1, y1], targetPoint: [x2, y2], ...extra } });
  const wide = (s, size, bold) => Math.ceil(metrics.width(s, font(size, bold)));

  const byId = new Map(view.nodes.map((n) => [n.id, n])), edges = new Map(view.edges.map((e) => [e.id, e]));
  const actors = view.actors.map((id) => byId.get(id));
  const col = new Map(view.actors.map((a, i) => [a, i]));
  const numbers = stepNumbers(view.flow);
  const valueOf = (e) => [`${numbers.get(e.id)}.`, e.label, e.technology && `[${e.technology}]`].filter(Boolean).join(" ");
  // the gap between lifelines holds the widest label that sits in it; a self-message's words stand to the right of its lifeline
  const need = view.edges.filter((e) => numbers.has(e.id)).map((e) => {
    const w = wide(valueOf(e), 11), self = e.source === e.target;
    const extra = self ? 44 + 8 + CLEAR / 2 : CLEAR; // a self-message's words start 44 px right of the lifeline
    return { e, w, extra, need: self && col.get(e.source) === actors.length - 1 ? 0 : w + extra };
  });
  const PITCH = Math.min(MAX_PITCH, Math.max(MIN_PITCH, ...need.map((n) => n.need)));
  for (const n of need) if (n.need > MAX_PITCH) problems.push(`The label of step ${numbers.get(n.e.id)} ("${valueOf(n.e)}") is ${n.w} px wide: keep it under ${MAX_PITCH - n.extra} px (about ${Math.floor((MAX_PITCH - n.extra) / 6)} characters), or shorten its technology.`);
  const cx = (a) => X0 + CW / 2 + col.get(a) * PITCH;
  const right = X0 + CW + (actors.length - 1) * PITCH;

  const warn = (n, what, len, max) => problems.push(`The ${what} of "${n.title}" is ${len} characters: keep it to ${max} or fewer.`);
  const wrapped = new Map(actors.map((n) => [n.id, n.description ? metrics.wrap(n.description, CW - 28, font(12)) : []]));
  for (const n of actors) {
    if (n.title.length > TITLE_MAX) warn(n, "title", n.title.length, TITLE_MAX);
    if ((n.technology ?? "").length > TECH_MAX) warn(n, "technology", n.technology.length, TECH_MAX);
    if ((n.description ?? "").length > DESC_MAX) warn(n, "description", n.description.length, DESC_MAX);
    const lacking = [...new Set([[n.title, true], [n.technology ?? "", false], [n.description ?? "", false]].flatMap(([s, bold]) => metrics.missingGlyphs(s, font(14, bold))))];
    if (lacking.length) problems.push(`The text of "${n.title}" uses characters the fonts lack: ${lacking.join(" ")}.`);
  }
  const H = 58 + 17 * Math.max(1, ...[...wrapped.values()].map((l) => l.length)) + 12;

  const bg = vertex("page", "", `rounded=0;fillColor=${PAGE};strokeColor=none;`, -20, -20, 1, 1);
  text("eyebrow", "C4 · DYNAMIC", 12, true, ld("#007AFF", "#0A84FF"), 20, 14, 300, 18);
  const headW = Math.max(right - 20, wide(view.title, 24, true) + 8);
  text("heading", view.title, 24, true, INK, 20, 32, headW, 34);
  for (const n of actors) {
    const k = kindOf(n), x = cx(n.id) - CW / 2, y = TOP, id = `n:${n.id}`;
    vertex(id, "", `rounded=1;absoluteArcSize=1;arcSize=26;fillColor=${CARD};strokeColor=none;shadow=1;`, x, y, CW, H);
    vertex(`${id}:tile`, "", `rounded=1;absoluteArcSize=1;arcSize=16;fillColor=${ld(...tileColour(n))};strokeColor=none;`, x + 14, y + 14, 32, 32);
    vertex(`${id}:glyph`, "", svgOf(n.icon ?? k.glyph, "#FFFFFF", n), x + 20, y + 20, 20, 20);
    text(`${id}:title`, n.title, 14, true, INK, x + 56, y + 12, CW - 70, 20);
    text(`${id}:type`, `[${k.label}${n.technology ? `: ${n.technology}` : ""}]`, 11, false, MUTED, x + 56, y + 32, CW - 70, 17);
    wrapped.get(n.id).forEach((l, i) => text(`${id}:d${i}`, l, 12, false, MUTED, x + 14, y + 58 + 17 * i, CW - 28, 17));
  }

  // walk the flow: a row per step, a label row per frame; a frame's width comes from the steps it holds
  let y = TOP + H;
  const msgs = [], frames = [], bands = [];
  let selfRight = 0; // the right edge of the furthest self-message label
  const walk = (items) => {
    let lo = Infinity, hi = -Infinity;
    for (const it of items) {
      if (typeof it === "string") {
        const e = edges.get(it), self = e.source === e.target;
        y += ROW;
        msgs.push({ e, y });
        const reach = self ? cx(e.source) + 44 + wide(valueOf(e), 11) + 8 : -Infinity;
        if (self) selfRight = Math.max(selfRight, reach);
        lo = Math.min(lo, cx(e.source), cx(e.target)); hi = Math.max(hi, cx(e.source), cx(e.target), reach);
        continue;
      }
      const f = { type: it.type, title: it.title, top: y + 16, lo: Infinity, hi: -Infinity, branches: [] };
      y = f.top + LABEL;
      const bodies = it.type === "alt" ? it.flow : [{ flow: it.flow, title: null }];
      bodies.forEach((b, i) => {
        if (i) y += ROW / 2; // the last arrow of the branch before it keeps clear of the divider
        f.branches.push({ title: b.title, top: i ? y : f.top });
        if (i) y += LABEL;
        const r = walk(b.flow);
        if (r.lo === Infinity) y += ROW; // a block with no step still has a body
        f.lo = Math.min(f.lo, r.lo); f.hi = Math.max(f.hi, r.hi);
      });
      y += 18; f.bottom = y;
      if (f.lo === Infinity) f.lo = f.hi = cx(actors[0].id);
      // wide enough for its own header: the keyword, its title, and the first branch of an alt
      const head = it.type.toUpperCase(), cond = f.title ? `[${f.title}]` : "", first = it.type === "alt" ? `[${f.branches[0].title || "else"}]` : "";
      const header = 18 + wide(head, 11, true) + 8 + 12 + (cond ? wide(cond, 11) + 16 : 0) + (first ? wide(first, 11) + 8 : 0) + 18;
      const rest = Math.max(0, ...f.branches.slice(1).map((br) => 18 + wide(`[${br.title || "else"}]`, 11) + 8 + 18));
      f.x = f.lo - FP; f.w = Math.max(f.hi - f.lo + 2 * FP, header, rest);
      frames.push(f);
      lo = Math.min(lo, f.x); hi = Math.max(hi, f.x + f.w);
    }
    return { lo, hi };
  };
  walk(view.flow);
  y += ROW / 2;
  const bottom = y;

  // frames (outer first), then lifelines cut around the label rows, then the messages
  frames.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  frames.forEach((f, k) => {
    const loop = f.type === "loop", id = `frame:${k}`;
    vertex(id, "", `rounded=1;absoluteArcSize=1;arcSize=28;fillColor=none;strokeColor=${loop ? YEL : ARROW};strokeWidth=1.5;dashed=1;dashPattern=6 4;`, f.x, f.top, f.w, f.bottom - f.top);
    const head = f.type.toUpperCase(), w1 = wide(head, 11, true) + 8, cond = f.title ? `[${f.title}]` : "";
    text(`${id}:head`, head, 11, true, loop ? ld("#9A7B00", "#FFD60A") : MUTED, f.x + 18, f.top + 8, w1, 18);
    let lx = f.x + 18 + w1 + 12;
    if (cond) { const w = wide(cond, 11) + 8; text(`${id}:title`, cond, 11, false, MUTED, lx, f.top + 8, w, 18); lx += w + 8; }
    bands.push({ x1: f.x, x2: f.x + f.w, y1: f.top - 4, y2: f.top + 8 + 18 + 12 });
    if (f.type !== "alt") return;
    f.branches.forEach((br, i) => {
      if (i) line(`${id}:divider${i}`, `endArrow=none;dashed=1;dashPattern=4 4;strokeColor=${ARROW};strokeWidth=1;`, f.x + 10, br.top, f.x + f.w - 10, br.top);
      const c = `[${br.title || "else"}]`, w = wide(c, 11) + 8;
      text(`${id}:branch${i}`, c, 11, false, MUTED, i ? f.x + 18 : lx, br.top + (i ? 12 : 8), w, 18);
      if (i) bands.push({ x1: f.x, x2: f.x + f.w, y1: br.top - 4, y2: br.top + 12 + 18 + 12 });
    });
  });
  const LL = `endArrow=none;dashed=1;dashPattern=4 4;strokeColor=${ARROW};strokeWidth=1;`;
  for (const a of actors) {
    const x = cx(a.id);
    let from = TOP + H, k = 0;
    for (const c of bands.filter((b) => x > b.x1 - 2 && x < b.x2 + 2).sort((p, q) => p.y1 - q.y1)) {
      if (c.y1 > from) line(`lifeline of ${a.title} (${a.id}) ${++k}`, LL, x, from, x, c.y1);
      from = Math.max(from, c.y2);
    }
    if (bottom > from) line(`lifeline of ${a.title} (${a.id}) ${++k}`, LL, x, from, x, bottom);
  }
  for (const m of msgs) {
    const { e } = m, sx = cx(e.source), tx = cx(e.target), L = Math.abs(tx - sx);
    const value = valueOf(e);
    const style = `${FONT}endArrow=block;endFill=1;endSize=5;strokeColor=${ARROW};strokeWidth=1.5;fontSize=11;fontColor=${ALABEL};labelBackgroundColor=${PAGE};`;
    if (!L) { // an arrow to its own lifeline: a short loop, its words beside it
      line(`m:${e.id}`, style, sx, m.y - 9, sx, m.y + 9, { points: [[sx + 36, m.y - 9], [sx + 36, m.y + 9]] });
      text(`m:${e.id}:label`, value, 11, false, ALABEL, sx + 44, m.y - 9, wide(value, 11) + 8, 18);
      continue;
    }
    const crosses = actors.some((a) => cx(a.id) > Math.min(sx, tx) + 1 && cx(a.id) < Math.max(sx, tx) - 1);
    cells.push({ id: `m:${e.id}`, parent: "1", kind: "edge", value, style: parseStyle(style + (crosses ? "jumpStyle=arc;jumpSize=10;" : "")),
      geo: { x: +(2 * Math.min(PITCH / 2, L / 2) / L - 1).toFixed(4), y: 0, width: 0, height: 0, relative: true, sourcePoint: [sx, m.y], targetPoint: [tx, m.y] } });
  }
  const pageRight = Math.max(right, 20 + headW, selfRight, ...frames.map((f) => f.x + f.w));
  Object.assign(cells.find((c) => c.id === bg).geo, { width: Math.round(pageRight + 60), height: Math.round(bottom + 60) });

  const page = { id: view.id, name: view.title, cells, problems, kinds: [], legendKinds: [] };
  finishPage(page, metrics);
  return page;
}
