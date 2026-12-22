import fs from "node:fs";
import path from "node:path";

export const LAYOUT_VERSION = 1;
const FILE = "layout.json";
const G = 10, CLEAR = 40, GAP = 80, EDGE_CLEAR = 12, ANCHORS = 6, SLIDE = 80, TOL = 1, ROOM = 160; // ROOM: a label of about 120 px and 20 px each side

/**
 * @typedef {{ x: number, y: number, w: number, h: number }} Box
 * @typedef {{ nodes: Record<string, Box>, edges: Record<string, { points: number[][], label: { x: number, y: number } | null }> }} SavedView
 */

const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const goodBox = (b) => plain(b) && ["x", "y", "w", "h"].every((k) => finite(b[k]));
const goodRoute = (e) => plain(e) && Array.isArray(e.points) && e.points.length >= 2 && e.points.every((p) => Array.isArray(p) && p.length === 2 && finite(p[0]) && finite(p[1]))
  && (e.label == null || (plain(e.label) && finite(e.label.x) && finite(e.label.y)));

/**
 * The saved layout of a folder. Anything but a readable file of this version gives no views and one sentence for the reply. A view whose
 * boxes are not all numbers is dropped (laid out afresh), and so is a route whose corners or label are not; the sentence says which.
 */
export function readLayout(dir) {
  const file = path.join(dir, FILE);
  if (!fs.existsSync(file)) return { views: {}, notice: "layout.json does not exist yet; the views were laid out afresh." };
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch { data = null; }
  if (!plain(data) || !plain(data.views)) return { views: {}, notice: "layout.json is unreadable; the views were laid out afresh." };
  if (data.version !== LAYOUT_VERSION) return { views: {}, notice: "layout.json is from another version; the views were laid out afresh." };
  const views = {}, bad = [];
  for (const [id, v] of Object.entries(data.views)) {
    if (!plain(v) || !plain(v.nodes) || !Object.values(v.nodes).every(goodBox) || (v.edges !== undefined && !plain(v.edges))) { bad.push(`view "${id}"`); continue; }
    const edges = Object.fromEntries(Object.entries(v.edges ?? {}).filter(([, e]) => goodRoute(e)));
    const dropped = Object.keys(v.edges ?? {}).length - Object.keys(edges).length;
    if (dropped) bad.push(`${dropped} route${dropped > 1 ? "s" : ""} in "${id}"`);
    views[id] = { ...(typeof v.direction === "string" || v.direction === null ? { direction: v.direction } : {}), nodes: v.nodes, edges };
  }
  return { views, notice: bad.length ? `layout.json had unusable entries (${bad.join(", ")}); those were laid out afresh.` : null };
}

const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;

/** Writes `{ version, views }` with sorted keys and two-space indents, so a run without changes writes the same bytes. */
export function writeLayout(dir, views) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, FILE), `${JSON.stringify(sorted({ version: LAYOUT_VERSION, views }), null, 2)}\n`);
}

// "<source>-><target>#<n>": n counts the view's edges between the same pair in the order LikeC4 lists them, which is the model's order
// of their first relation (a view merges the relations of a pair into one edge, so n is 1 unless a dynamic view repeats the pair).
const keysOf = (edges) => { const seen = {}; return edges.map((e) => { const k = `${e.source}->${e.target}`; seen[k] = (seen[k] ?? 0) + 1; return `${k}#${seen[k]}`; }); };

/**
 * What a run saves for the next one: the view's boxes, and each route as the page drew it (after re-routing, ends included) with its
 * label's place, all in view coordinates (the page's offset undone).
 * @param {import("./likec4.mjs").View} view
 * @param {{ cells: any[], arrows: { id: string, points: number[][] }[], offset: { dx: number, dy: number } }} page the converted view
 * @returns {SavedView}
 */
export function snapshot(view, page) {
  const { dx, dy } = page.offset, keys = keysOf(view.edges), drawn = new Map(page.arrows.map((a) => [a.id, a.points]));
  const edges = {};
  view.edges.forEach((e, i) => {
    const c = page.cells.find((k) => k.id === `e:${e.id}`);
    edges[keys[i]] = { points: drawn.get(e.id).map(([x, y]) => [x - dx, y - dy]), label: c ? { x: c.geo.x, y: c.geo.y } : null };
  });
  return { direction: view.direction ?? null, nodes: Object.fromEntries(view.nodes.map((n) => [n.id, { x: n.x, y: n.y, w: n.w, h: n.h }])), edges };
}

/**
 * The labels of the edges whose saved route was not drawn as saved (released, routed again, or set free with the others).
 * @param {import("./likec4.mjs").View} view
 * @param {SavedView | undefined} saved
 * @param {SavedView} snap what this run saves, from `snapshot`
 */
export function routedAgain(view, saved, snap) {
  const keys = keysOf(view.edges);
  return view.edges.filter((e, i) => { const s = saved?.edges?.[keys[i]]; return s && JSON.stringify(s.points) !== JSON.stringify(snap.edges[keys[i]].points); })
    .map((e) => e.label ?? `${e.source} -> ${e.target}`);
}

const near = (a, b, c) => a.x - c < b.x + b.w && b.x - c < a.x + a.w && a.y - c < b.y + b.h && b.y - c < a.y + a.h;
const differs = (a, b) => Math.abs(a.x - b.x) > TOL || Math.abs(a.y - b.y) > TOL || Math.abs(a.w - b.w) > TOL || Math.abs(a.h - b.h) > TOL;

/**
 * Lays a fresh view out as the saved one: elements in both keep their saved box; a new element takes the free place nearest to where
 * the fresh layout puts it relative to its closest saved neighbours (or that place slid onto a row its siblings use); only when none is
 * free do the elements in its way move, across the rank, by the least distance. Elements gone from the model leave their place empty.
 * An edge whose ends kept their boxes and whose saved route stays 12 px clear of every new or moved box keeps that route and its label
 * (`fixed`, `points`, `labelAt`); the others get the fresh route moved with their ends, and viewToPage routes them again if they need it.
 * A sequence view, or one with nothing saved, is returned as it is; so is a view whose autoLayout direction differs from the saved one.
 * @param {import("./likec4.mjs").View} view
 * @param {SavedView | undefined} saved
 * @returns {{ view: import("./likec4.mjs").View, moved: { id: string, reason: "added" | "shifted" }[], notice: string | null }} notice: set when the merge gave up and the view is the fresh one
 */
export function mergeView(view, saved) {
  // a layout saved before directions were kept has none: it merges as before
  if (saved && "direction" in saved && saved.direction !== (view.direction ?? null))
    return { view, moved: [], notice: `The direction of "${view.id}" changed; the view was laid out afresh.` };
  try { return { ...merge(view, saved), notice: null }; } catch (e) {
    if (e instanceof Unsettled) return { view, moved: [], notice: `The elements pushed aside in "${view.id}" did not settle; the view was laid out afresh.` };
    throw e;
  }
}

class Unsettled extends Error {}

function merge(view, saved) {
  if (view.variant === "sequence" || !saved?.nodes) return { view, moved: [] };
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const parentOf = (id) => { const p = byId.get(id).parent; return p && byId.has(p) ? p : null; };
  const kids = new Map(view.nodes.map((n) => [n.id, []]));
  for (const n of view.nodes) if (parentOf(n.id)) kids.get(parentOf(n.id)).push(n.id);
  const ancestors = (id) => { const out = []; for (let p = parentOf(id); p; p = parentOf(p)) out.push(p); return out; };
  const depth = (id) => ancestors(id).length;
  const descendants = (id) => kids.get(id).flatMap((k) => [k, ...descendants(k)]);

  const rank = /^(LR|RL|LeftRight|RightLeft)$/.test(view.direction ?? "") ? "x" : "y", cross = rank === "x" ? "y" : "x", span = rank === "x" ? "w" : "h";
  const fresh = (id) => { const n = byId.get(id); return { x: n.x, y: n.y, w: n.w, h: n.h }; };
  const centre = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  const box = new Map(view.nodes.filter((n) => saved.nodes[n.id]).map((n) => { const s = saved.nodes[n.id]; return [n.id, { x: s.x, y: s.y, w: s.w, h: s.h }]; }));
  if (!box.size) return { view, moved: [] };
  const orig = new Map([...box].map(([k, b]) => [k, { ...b }]));
  const added = view.nodes.filter((n) => !box.has(n.id)).map((n) => n.id);

  // the padding a compound has round its children in the fresh layout
  const pad = new Map(view.nodes.filter((n) => kids.get(n.id).length).map((n) => {
    const c = kids.get(n.id).map(fresh), f = fresh(n.id);
    return [n.id, { l: Math.min(...c.map((k) => k.x)) - f.x, t: Math.min(...c.map((k) => k.y)) - f.y,
      r: f.x + f.w - Math.max(...c.map((k) => k.x + k.w)), b: f.y + f.h - Math.max(...c.map((k) => k.y + k.h)) }];
  }));
  const hull = (a, cb) => { const p = pad.get(a), ab = box.get(a), x = Math.min(ab.x, cb.x - p.l), y = Math.min(ab.y, cb.y - p.t);
    return { x, y, w: Math.max(ab.x + ab.w, cb.x + cb.w + p.r) - x, h: Math.max(ab.y + ab.h, cb.y + cb.h + p.b) - y }; };

  // the gap a new element keeps from a sibling on its row (or column): the smallest gap between the saved siblings there, 80 px at least,
  // so the corridors between them stay open for arrows; from a sibling off its row and column, 40 px
  const gapFor = (id, cb, b) => {
    const peers = [...orig].filter(([k]) => parentOf(k) === parentOf(id)).map(([, o]) => o);
    const along = (ax, sp, oax, osp) => {
      const line = peers.filter((o) => o[oax] < cb[oax] + cb[osp] && cb[oax] < o[oax] + o[osp]).sort((u, v) => u[ax] - v[ax]);
      const gaps = line.slice(1).map((o, i) => o[ax] - line[i][ax] - line[i][sp]).filter((g) => g > 0);
      return Math.max(GAP, ...(gaps.length ? [Math.min(...gaps)] : []));
    };
    return b.y < cb.y + cb.h && cb.y < b.y + b.h ? along("x", "w", "y", "h") : b.x < cb.x + cb.w && cb.x < b.x + b.w ? along("y", "h", "x", "w") : CLEAR;
  };

  // a place conflicts with each placed sibling closer than its gap, and, if its parents would have to grow, with each of their siblings within 40 px
  const conflicts = (id, cb) => {
    let c = 0;
    for (const [k, b] of box) if (k !== id && parentOf(k) === parentOf(id) && near(cb, b, gapFor(id, cb, b))) c++;
    for (const a of ancestors(id)) {
      const h = hull(a, cb);
      if (!differs(h, box.get(a))) continue;
      for (const [k, b] of box) if (k !== a && parentOf(k) === parentOf(a) && near(h, b, CLEAR)) c++;
    }
    return c;
  };

  // a labelled arrow between the new place and a placed element needs a straight stretch for its words: each px short of ROOM costs a px
  const short = (id, cb) => {
    const inside = new Set([id, ...descendants(id)]);
    let s = 0;
    for (const e of view.edges) {
      if (!e.label || inside.has(e.source) === inside.has(e.target)) continue;
      const o = box.get(inside.has(e.source) ? e.target : e.source);
      if (o) s += Math.max(0, ROOM - Math.max(0, cb.x - o.x - o.w, o.x - cb.x - cb.w, cb.y - o.y - o.h, o.y - cb.y - cb.h));
    }
    return s;
  };

  // 1. each new element, in model order, whose parent is saved (a new compound comes with its children at their fresh offsets)
  for (const id of added.filter((a) => !added.includes(parentOf(a)))) {
    const f = fresh(id), peers = [...box.keys()].filter((k) => parentOf(k) === parentOf(id)), pool = peers.length ? peers : [...box.keys()];
    // the rows its siblings use, and one more row after the last and before the first
    const lines = [...new Set([...peers.map((k) => box.get(k)[rank]), Math.max(...peers.map((k) => box.get(k)[rank] + box.get(k)[span])) + GAP, Math.min(...peers.map((k) => box.get(k)[rank])) - GAP - f[span]].filter(Number.isFinite))];
    const ranked = pool.map((k) => ({ k, d: Math.hypot(...centre(fresh(k)).map((v, i) => v - centre(f)[i])) })).sort((p, q) => p.d - q.d).slice(0, ANCHORS);
    let best = null;
    const tryAt = (cb, slide, d) => { const score = conflicts(id, cb) * 1e6 + short(id, cb) * 5 + slide + d; if (!best || score < best.score) best = { cb, score }; };
    for (const { k, d } of ranked) {
      const a = fresh(k), ab = box.get(k), base = { x: ab.x + (f.x - a.x), y: ab.y + (f.y - a.y), w: f.w, h: f.h };
      tryAt(base, 0, d);
      for (const ln of lines) for (let i = -SLIDE; i <= SLIDE; i++) {
        const slide = Math.abs(i) * G + Math.abs(ln - base[rank]);
        if (slide) tryAt({ ...base, [cross]: base[cross] + i * G, [rank]: ln }, slide, d);
      }
    }
    box.set(id, best.cb);
    for (const k of descendants(id)) { const b = fresh(k); box.set(k, { ...b, x: b.x + best.cb.x - f.x, y: b.y + best.cb.y - f.y }); }
  }

  // 2. bottom-up: grow each compound to hold its children, then push the siblings in the way of a new or grown one across the rank
  const shiftTree = (id, by) => { for (const k of [id, ...descendants(id)]) box.get(k)[rank] += by; };
  const dirty = new Set(added); // new, pushed or grown: a compound grows only for a descendant in here
  const grow = (id) => {
    if (!descendants(id).some((k) => dirty.has(k))) return false;
    const p = pad.get(id), cs = kids.get(id).map((k) => box.get(k)), b = box.get(id);
    const x0 = Math.min(b.x, Math.min(...cs.map((c) => c.x)) - p.l), y0 = Math.min(b.y, Math.min(...cs.map((c) => c.y)) - p.t);
    const x1 = Math.max(b.x + b.w, Math.max(...cs.map((c) => c.x + c.w)) + p.r), y1 = Math.max(b.y + b.h, Math.max(...cs.map((c) => c.y + c.h)) + p.b);
    const grown = differs({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, b);
    box.set(id, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    return grown;
  };
  const levels = [...new Set(view.nodes.map((n) => depth(n.id)))].sort((a, b) => b - a);
  for (const d of levels) {
    const groups = new Map();
    for (const n of view.nodes) if (depth(n.id) === d) groups.set(parentOf(n.id), [...(groups.get(parentOf(n.id)) ?? []), n.id]);
    for (const [p, sibs] of groups) {
      for (const id of sibs) if (kids.get(id).length && grow(id)) dirty.add(id);
      const queue = sibs.filter((id) => dirty.has(id));
      for (let guard = 0; queue.length; ) {
        if (++guard > 500) throw new Unsettled();
        const did = queue.shift(), D = box.get(did);
        for (const m of sibs) {
          const mb = box.get(m), c = added.includes(did) ? gapFor(did, D, mb) : CLEAR;
          if (box.get(m) === D || !near(D, mb, c)) continue;
          const by = mb[rank] + mb[span] / 2 >= D[rank] + D[span] / 2 ? D[rank] + D[span] + c - mb[rank] : -(mb[rank] + mb[span] + c - D[rank]);
          shiftTree(m, by); dirty.add(m);
          if (!queue.includes(m)) queue.push(m);
        }
      }
      if (p && grow(p)) dirty.add(p);
    }
  }

  const nodes = view.nodes.map((n) => ({ ...n, ...box.get(n.id) }));
  const moved = added.map((id) => ({ id, reason: "added" }));
  for (const [id, o] of orig) if (differs(o, box.get(id))) moved.push({ id, reason: "shifted" });

  // 3. edges: a saved route stays when both ends kept their boxes and it is 12 px clear of every new or moved card
  const keys = keysOf(view.edges), changed = new Set(moved.map((m) => m.id));
  const cards = nodes.filter((n) => changed.has(n.id) && !n.compound), boundaries = nodes.filter((n) => changed.has(n.id) && n.compound);
  const hit = (p, q, b, m) => Math.min(p[0], q[0]) < b.x + b.w + m && Math.max(p[0], q[0]) > b.x - m && Math.min(p[1], q[1]) < b.y + b.h + m && Math.max(p[1], q[1]) > b.y - m;
  // a route is clear of a new or moved card by 12 px; of a new or moved boundary when it neither runs along its border within 12 px nor,
  // having both ends outside it, goes through it
  const clear = (pts, e) => {
    const segs = pts.slice(1).map((q, i) => [pts[i], q]);
    if (cards.some((b) => segs.some(([p, q]) => hit(p, q, b, EDGE_CLEAR)))) return false;
    return !boundaries.some((b) => {
      const into = [e.source, e.target].some((id) => id === b.id || descendants(b.id).includes(id));
      const borders = [[b.x, b.y, b.w, 0], [b.x, b.y + b.h, b.w, 0], [b.x, b.y, 0, b.h], [b.x + b.w, b.y, 0, b.h]].map(([x, y, w, h]) => ({ x, y, w, h }));
      return segs.some(([p, q]) => (!into && hit(p, q, b, 0)) || borders.some((l) => (l.h === 0) === (p[1] === q[1]) && hit(p, q, l, EDGE_CLEAR)));
    });
  };
  const delta = (id) => { const b = box.get(id), f = byId.get(id); return [b.x - f.x, b.y - f.y]; };
  const edges = view.edges.map((e, i) => {
    const s = saved.edges?.[keys[i]];
    if (s?.points?.length >= 2 && !changed.has(e.source) && !changed.has(e.target) && clear(s.points, e)) {
      return { ...e, points: s.points.map(([x, y]) => [x, y]), labelAt: s.label ?? null, fixed: true };
    }
    // the fresh route moves with its ends; when they moved differently it keeps only its ends and the converter bends it in the middle
    const [sx, sy] = delta(e.source), [tx, ty] = delta(e.target), p = e.points;
    const points = sx === tx && sy === ty ? p.map(([x, y]) => [x + sx, y + sy]) : [[p[0][0] + sx, p[0][1] + sy], [p.at(-1)[0] + tx, p.at(-1)[1] + ty]];
    return { ...e, points, fixed: false };
  });
  return { view: { ...view, nodes, edges }, moved };
}
