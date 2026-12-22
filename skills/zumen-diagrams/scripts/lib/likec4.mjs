import path from "node:path";

export class DriftError extends Error {
  exitCode = 4;
  constructor(key) {
    super(`LikeC4 output changed: "${key}" is missing. The pinned LikeC4 version no longer matches this skill.`);
    this.key = key;
  }
}

// shortcut: curves wobble a few px off the axis and count as straight within this; raise it if tiny jogs show up.
const TOL = 8;
const INSET = 12; // arrows meet a box this far from its corners
const LABEL_MAX = 60; // the word limit of a merged label, a description's
const FLOW = { loop: "loop", opt: "opt", alt: "alt", "alt-when": "when", "alt-else": "else", parallel: "par", par: "par" };

function need(obj, key, label) {
  if (obj?.[key] === undefined || obj[key] === null) throw new DriftError(label ? `${label}.${key}` : key);
  return obj[key];
}

const text = (d) => (d == null ? null : typeof d === "string" ? d : (d.txt ?? d.md ?? null));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Puts `pt` on the side of `box` that faces `other`, off the corners; `other` follows when pt slides along the side.
function onSide(pt, other, box, shift) {
  const inset = Math.min(INSET, box.w / 2, box.h / 2);
  if (pt[0] === other[0]) {
    pt[0] = clamp(pt[0], box.x + inset, box.x + box.w - inset);
    pt[1] = other[1] > pt[1] ? box.y + box.h : box.y;
    if (shift) other[0] = pt[0];
  } else {
    pt[1] = clamp(pt[1], box.y + inset, box.y + box.h - inset);
    pt[0] = other[0] > pt[0] ? box.x + box.w : box.x;
    if (shift) other[1] = pt[1];
  }
}

// Drops repeated points and points in the middle of a straight run.
function simplify(out) {
  return out.filter((pt, i) => {
    const a = out[i - 1], b = out[i + 1];
    if (!a) return true;
    if (a[0] === pt[0] && a[1] === pt[1]) return false;
    return !b || !((a[0] === pt[0] && pt[0] === b[0]) || (a[1] === pt[1] && pt[1] === b[1]));
  });
}

// Bezier control points -> orthogonal corners, from the source box's side to the target box's side.
function orthogonal(points, vertFirst, src, dst) {
  let p = points.filter((_, i) => i % 3 === 0).map(([x, y]) => [x, y]);
  if (p.length < 2) p = points.map(([x, y]) => [x, y]);
  const near = (a, b) => Math.abs(a[0] - b[0]) <= TOL && Math.abs(a[1] - b[1]) <= TOL;
  while (p.length > 2 && near(p.at(-1), p.at(-2))) p.pop(); // a stub at the end only muddles the side it arrives on
  while (p.length > 2 && near(p[0], p[1])) p.shift();
  for (let i = 1; i < p.length; i++) {
    if (Math.abs(p[i][0] - p[i - 1][0]) <= TOL) p[i][0] = p[i - 1][0];
    else if (Math.abs(p[i][1] - p[i - 1][1]) <= TOL) p[i][1] = p[i - 1][1];
  }
  // The end segments leave and enter through the side their point sits on; the others follow the view's direction.
  const horiz = (pt, box) => !box ? null : Math.min(Math.abs(pt[0] - box.x), Math.abs(pt[0] - box.x - box.w))
    < Math.min(Math.abs(pt[1] - box.y), Math.abs(pt[1] - box.y - box.h));
  const out = [p[0]];
  p.slice(1).forEach((q, i, rest) => {
    const [px, py] = out.at(-1);
    if (px !== q[0] && py !== q[1]) {
      let h = !vertFirst; // does the segment leaving (px,py) run horizontally?
      const dep = i === 0 ? horiz(p[0], src) : null, arr = i === rest.length - 1 ? horiz(q, dst) : null;
      if (dep !== null) h = dep;
      else if (arr !== null) h = !arr;
      if (dep !== null && arr !== null && dep === arr) { // both ends want the same direction: jog in the middle
        out.push(h ? [Math.round((px + q[0]) / 2), py] : [px, Math.round((py + q[1]) / 2)]);
        out.push(h ? [Math.round((px + q[0]) / 2), q[1]] : [q[0], Math.round((py + q[1]) / 2)]);
      } else out.push(h ? [q[0], py] : [px, q[1]]);
    }
    out.push(q);
  });
  let c = simplify(out);
  if (c.length < 2) return c;
  if (src) onSide(c[0], c[1], src, c.length > 2);
  if (dst) onSide(c.at(-1), c.at(-2), dst, c.length > 2);
  // clamping a two-point edge can leave it diagonal: jog in the middle along the departure axis
  const fixed = [c[0]];
  for (let i = 1; i < c.length; i++) {
    const [ax, ay] = fixed.at(-1), [bx, by] = c[i];
    if (ax !== bx && ay !== by) {
      const h = fixed.length === 1 ? horiz(c[0], src) ?? !vertFirst : fixed.at(-2)[1] === ay ? false : true;
      if (h) fixed.push([Math.round((ax + bx) / 2), ay], [Math.round((ax + bx) / 2), by]);
      else fixed.push([ax, Math.round((ay + by) / 2)], [bx, Math.round((ay + by) / 2)]);
    }
    fixed.push(c[i]);
  }
  return simplify(fixed);
}

function flowOf(items) {
  return items.map((it) => {
    if (typeof it === "string") return it;
    const type = FLOW[it._type];
    if (!type) throw new DriftError(`flow._type=${it._type}`);
    return { type, title: it.title ?? null, flow: flowOf(need(it, "flow", "flow")) };
  });
}

// raw: LikeC4's laid-out view. rels: relation id -> { title, technology }, read from the model.
// elements: model element id -> { kind, glyph }; a deployed instance is drawn as the element it deploys
// kinds: element kind -> { color, glyph, notation }, what the specification gives a kind (kinds.c4)
export function normalize(raw, rels = {}, elements = {}, kinds = {}) {
  for (const k of ["id", "_type", "nodes", "edges"]) need(raw, k, ""); // title is optional: it falls back to the id
  // a view group (LikeC4 numbers them @gr1, @gr2 in view order) is keyed by its title, so a group added or moved in the view
  // does not take another one's saved box; a repeated title is numbered
  const ids = new Map(), taken = new Set();
  for (const n of raw.nodes) if (n.kind === "@group") {
    let id = `@group:${n.title ?? n.id}`;
    for (let i = 2; taken.has(id); i++) id = `@group:${n.title ?? n.id}#${i}`;
    taken.add(id); ids.set(n.id, id);
  }
  const idOf = (id) => ids.get(id) ?? id;
  const nodes = raw.nodes.map((n) => {
    for (const k of ["id", "x", "y", "width", "height"]) need(n, k, "nodes[]");
    const kind = (n.kind === "instance" && elements[n.modelRef]?.kind) || n.kind || "";
    return {
      id: idOf(n.id), parent: n.parent ? idOf(n.parent) : null, kind, ...(kinds[kind] && { spec: kinds[kind] }), title: n.title ?? n.id,
      technology: n.technology ?? null, description: text(n.description),
      x: n.x, y: n.y, w: n.width, h: n.height, compound: (n.children?.length ?? 0) > 0 || kind === "@group", // an empty group is still a box
      icon: n.metadata?.glyph ?? elements[n.modelRef]?.glyph ?? null, // LikeC4's `icon` rejects lucide: names; the glyph rides in metadata
      ...(/^(aws|azure|gcp|tech):/.test(n.icon ?? "") && { brand: n.icon }), // a provider's own icon, drawn in place of the tile
      style: Object.fromEntries(Object.entries({ color: n.color, border: n.style?.border, opacity: n.style?.opacity })
        .filter(([, v]) => v !== undefined)),
    };
  });
  const box = new Map(nodes.map((n) => [n.id, n]));
  const dir = raw.autoLayout?.direction ?? raw.autoLayout;
  const vertFirst = dir === "TB" || dir === "BT" || dir === "TopBottom" || dir === "BottomTop";
  const edges = raw.edges.map((e) => {
    for (const k of ["id", "source", "target", "points"]) need(e, k, "edges[]");
    const relations = (e.relations ?? []).map((id) => {
      const r = rels[id];
      if (!r) throw new DriftError(`relations[${id}]`);
      return { title: r.title ?? "", technology: r.technology ?? null, source: r.source, target: r.target, line: r.line ?? null };
    });
    const merged = e.label === "[...]";
    const titles = [...new Set(relations.map((r) => r.title).filter(Boolean))];
    const joined = titles.join(", ");
    const label = !merged ? e.label : titles.length > 1 && joined.length > LABEL_MAX ? `${titles[0]} and ${titles.length - 1} more` : joined;
    // technologies of exactly the relations that make the label: the direct one when unmerged
    const direct = relations.filter((r) => r.source === e.source && r.target === e.target);
    const shown = merged ? relations : direct.length ? direct : relations.filter((r) => r.title === label);
    const techs = [...new Set(shown.map((r) => r.technology).filter(Boolean))];
    return {
      id: e.id, source: idOf(e.source), target: idOf(e.target), label: label || null,
      technology: relations.length ? (techs.join(", ") || null) : (e.technology ?? null),
      relations: relations.map(({ title, technology }) => ({ title, technology })),
      points: orthogonal(e.points, vertFirst, box.get(idOf(e.source)), box.get(idOf(e.target))),
      // the layout always carries a line (dashed unless set): only what the model's relation sets is a choice
      style: Object.fromEntries(Object.entries({ color: e.color, line: relations.find((r) => r.line)?.line }).filter(([, v]) => v !== undefined && v !== null)),
    };
  });
  const dynamic = raw._type === "dynamic", sequence = dynamic && raw.variant === "sequence";
  if (sequence) { need(raw, "sequenceLayout", ""); need(raw, "flow", ""); } // a sequence is drawn from both: without them LikeC4 has changed
  const flow = dynamic && raw.flow ? flowOf(raw.flow) : null;
  for (const id of stepNumbers(flow ?? []).keys()) if (!edges.some((e) => e.id === id)) throw new DriftError(`flow[${id}]`);
  const actors = dynamic && raw.sequenceLayout ? need(raw.sequenceLayout, "actors", "sequenceLayout").map((a) => a.id) : null;
  return {
    id: raw.id, title: raw.title ?? raw.id, type: raw._type === "element" || dynamic ? raw._type : "deployment",
    variant: dynamic && raw.variant === "sequence" ? "sequence" : "diagram",
    viewOf: raw.viewOf ?? null, direction: dir ?? null, nodes, edges,
    flow, actors,
  };
}

// Never calls process.exit; model errors are returned, environment problems throw.
export async function loadViews(modelDir, deps) {
  const likec4 = await deps.LikeC4.fromWorkspace(modelDir, { logger: false, printErrors: false });
  try {
    const errors = likec4.getErrors().map((e) => ({
      message: e.message,
      file: path.relative(modelDir, e.sourceFsPath ?? "").replaceAll("\\", "/"),
      line: (e.line ?? 0) + 1, // LikeC4 counts lines from 0
    }));
    if (errors.length) return { errors, views: [] };
    const model = await likec4.layoutedModel();
    const rels = Object.fromEntries([...model.relationships(), ...model.deployment.relationships()].map((r) =>
      [r.id, { title: r.$relationship.title, technology: r.$relationship.technology ?? null,
        source: r.source.id, target: r.target.id, line: r.$relationship.line ?? null }]));
    const elements = Object.fromEntries([...model.elements()].map((e) => [e.id, { kind: e.kind, glyph: e.$element.metadata?.glyph ?? null }]));
    // only kinds that set a colour, glyph or name of their own
    const kinds = Object.fromEntries(Object.entries(model.specification.elements ?? {}).filter(([, s]) => s.style?.color || s.metadata?.glyph || s.notation)
      .map(([k, s]) => [k, { color: s.style?.color ?? null, glyph: s.metadata?.glyph ?? null, notation: s.notation ?? null }]));
    const views = [...model.views()].filter((v) => v.id !== "index").map((v) => normalize(v.$layouted, rels, elements, kinds));
    return { errors: [], views };
  } finally {
    await likec4.dispose?.();
  }
}

/** Step numbers of a dynamic view: edge id -> 1, 2, 3 ... in the order `flow` walks them, through loop, alt, opt and parallel blocks. */
export function stepNumbers(flow) {
  const out = new Map();
  const walk = (items) => items.forEach((it) => (typeof it === "string" ? out.set(it, out.size + 1) : walk(it.flow)));
  walk(flow);
  return out;
}
