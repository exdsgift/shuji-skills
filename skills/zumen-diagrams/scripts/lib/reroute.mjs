import { crossedNear, detour, facingSides, headOn, roomOn, sideBySide, turnsBack } from "../engine/check.mjs";
import { jumpPlan } from "../engine/render.mjs";
import { route } from "../engine/router.mjs";

// How an arrow is drawn, as the converter styles it: what jumpPlan needs to know where a jump fits.
const ARROW = { strokeWidth: "1.5", endArrow: "block", endSize: "5", rounded: "1", arcSize: "24" };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const xy = (pts) => pts.map(([x, y]) => ({ x, y }));
const len = (pts) => pts.slice(1).reduce((t, q, i) => t + Math.abs(q[0] - pts[i][0]) + Math.abs(q[1] - pts[i][1]), 0);
const across = (p, q, r) => Math.min(p[0], q[0]) < r.x + r.w && Math.max(p[0], q[0]) > r.x && Math.min(p[1], q[1]) < r.y + r.h && Math.max(p[1], q[1]) > r.y;
const cut = (pts, r) => pts.slice(1).some((q, i) => { const p = pts[i];
  return Math.min(p[0], q[0]) < r.x + r.w - 1 && Math.max(p[0], q[0]) > r.x + 1 && Math.min(p[1], q[1]) < r.y + r.h - 1 && Math.max(p[1], q[1]) > r.y + 1; });
const crosses = (pts, l) => pts.slice(1).some((q, i) => l.slice(1).some((w, j) => {
  const p = pts[i], o = l[j];
  return Math.min(p[0], q[0]) < Math.max(o[0], w[0]) && Math.min(o[0], w[0]) < Math.max(p[0], q[0]) && Math.min(p[1], q[1]) < Math.max(o[1], w[1]) && Math.min(o[1], w[1]) < Math.max(p[1], q[1]) && (p[0] === q[0]) !== (o[0] === w[0]);
}));

/** The side of `b` that point p is on. */
export const sideOf = (p, b) => { const d = { N: Math.abs(p[1] - b.y), S: Math.abs(p[1] - b.y - b.h), W: Math.abs(p[0] - b.x), E: Math.abs(p[0] - b.x - b.w) }; return Object.keys(d).sort((a, b2) => d[a] - d[b2])[0]; };

/** A port on `side` of rect r nearest to p, kept between 0.15 and 0.85 along the side: its point and its exit/entry pin. */
export const pinAt = (p, side, r) => {
  if (side === "N" || side === "S") { const x = Math.round(clamp(p[0], r.x + 0.15 * r.w, r.x + 0.85 * r.w)); return { pt: [x, side === "N" ? r.y : r.y + r.h], pin: [+((x - r.x) / r.w).toFixed(4), side === "N" ? 0 : 1] }; }
  const y = Math.round(clamp(p[1], r.y + 0.15 * r.h, r.y + 0.85 * r.h));
  return { pt: [side === "W" ? r.x : r.x + r.w, y], pin: [side === "W" ? 0 : 1, +((y - r.y) / r.h).toFixed(4)] };
};

// two ends on one side of a card keep 20 px apart; a leg between two bends (not a stub at a card) is at least 20 px
const crowdedWith = (arrows, b, pts) => [[b.source, b.sr, pts[0]], [b.target, b.tr, pts.at(-1)]].some(([id, r, p]) => {
  const side = sideOf(p, r), k = side === "N" || side === "S" ? 0 : 1;
  return arrows.some((o) => o !== b && [[o.source, o.ss, o.a.pt], [o.target, o.ts, o.z.pt]].some(([oid, os, q]) => oid === id && os === side && Math.abs(q[k] - p[k]) < 20));
});
const shortLeg = (pts) => pts.slice(1, -1).some((p, i, mid) => i + 1 < mid.length && Math.abs(mid[i + 1][0] - p[0]) + Math.abs(mid[i + 1][1] - p[1]) < 20);
// the first and last legs leave and meet their cards square to the side, and are 20 px at least (a stub for the head)
const skew = (b, pts) => {
  const l = pts.filter((p, i) => i === 0 || i === pts.length - 1 || !((pts[i - 1][0] === p[0] && p[0] === pts[i + 1][0]) || (pts[i - 1][1] === p[1] && p[1] === pts[i + 1][1])));
  return [[l[0], l[1], b.sr], [l.at(-1), l.at(-2), b.tr]].some(([p, q, r]) => !!headOn(...xy([p, q]), sideOf(p, r)));
};
// the long way round (check.mjs's detour), a turn back round its own card, or an end by a side that does not face the other card while a side facing it has room
const endsOn = (arrows, b, id, side) => arrows.filter((o) => o !== b).flatMap((o) => [[o.source, o.ss, o.a.pt], [o.target, o.ts, o.z.pt]])
  .filter(([oid, os]) => oid === id && os === side).map(([, , q]) => (side === "N" || side === "S" ? q[0] : q[1]));
// a loop back to its own card is long by nature, and faces nothing
const astray = (arrows, b, pts, room) => b.source !== b.target && (!!detour(xy(pts)) || [[b.source, b.sr, b.tr, pts[0]], [b.target, b.tr, b.sr, pts.at(-1)]].some(([id, r, o, p]) => {
  const face = facingSides(r, o), l = p === pts[0] ? pts : [...pts].reverse();
  if (turnsBack(xy(l), r, sideOf(p, r))) return true;
  return face.length > 0 && !face.includes(sideOf(p, r)) && face.some((f) => roomOn(r, f, endsOn(arrows, b, id, f), o, { ...room, need: b.label ? b.label.w + 40 : 0 }));
}));
// two ends on one side of a card cross near it: their ports are in the wrong order
const crossedWith = (arrows, b, pts) => b.source !== b.target && [[b.source, b.sr, pts], [b.target, b.tr, [...pts].reverse()]].some(([id, r, l]) => {
  const side = sideOf(l[0], r);
  return arrows.some((o) => o !== b && [[o.source, o.ss, poly(o)], [o.target, o.ts, [...poly(o)].reverse()]].some(([oid, os, m]) => oid === id && os === side && crossedNear(xy(l), xy(m))));
});
// a route cuts a card, its own two included: a stub leaves its card's border outward, so only a route back through the words cuts it
const hits = (cards, pts) => cards.some((c) => cut(pts, c.rect));
// the compartments that hold neither end of arrow b (nor sit inside an end that is itself a compartment): a route goes round them
const within = (r, o) => r.x >= o.x - 0.5 && r.y >= o.y - 0.5 && r.x + r.w <= o.x + o.w + 0.5 && r.y + r.h <= o.y + o.h + 0.5;
const foreign = (boxes, b) => boxes.filter((c) => !within(b.sr, c) && !within(b.tr, c) && !within(c, b.sr) && !within(c, b.tr));
// a route over a compartment's border passes it as much as one through it: 6 px of the router's 12 px clearance count as the inside
const passes = (boxes, b, pts) => foreign(boxes, b).some((c) => cut(pts, { x: c.x - 6, y: c.y - 6, w: c.w + 12, h: c.h + 12 }));
// a label needs one straight stretch 20 px longer than its words on each side (placeLabels' rule)
const roomy = (b, pts) => !b.label || pts.slice(1).some((q, i) => len([pts[i], q]) >= b.label.w + 40);

/**
 * A kept route stays only while it is clean itself: a fixed arrow that cuts a card, crowds another kept arrow's end, has a short leg,
 * leaves or meets a card along its side, detours, crosses another kept arrow near a card side they share, or leaves its label (as it now reads) no stretch long enough loses `fixed`, so the re-routing treats it like any other.
 * Run it before `rerouteArrows`.
 * @param {Arrow[]} arrows
 * @param {{ id: string, rect: Rect }[]} cards
 * @param {{ words?: Rect[], boxes?: Rect[] }} room what a straight way out of a card keeps off (words such as compartment titles) and the compartments it crosses
 */
export function releaseBroken(arrows, cards, room = {}) {
  for (const b of arrows) {
    const pts = poly(b);
    // only kept ends count: a new arrow's end is provisional, and the re-routing moves it clear of the kept ones
    const kept = arrows.filter((o) => o.fixed);
    if (b.fixed && (hits(cards, pts) || passes(room.boxes ?? [], b, pts) || crowdedWith(kept, b, pts) || shortLeg(pts) || skew(b, pts) || !roomy(b, pts) || astray(kept, b, pts, room) || crossedWith(kept, b, pts))) b.fixed = false;
  }
}

/**
 * What a route costs, in tiers compared in order (`cheaper`): a card it cuts and its crossings no jump can draw; its label's problems
 * (on a kept label, no room); its other defects, where among as many the more of its own (not crossed ports or a route across another
 * label's place, which a move of the other arrow clears too) are worse; then crossings that jump, bends and length, weighed as before.
 * @param {{ cuts: boolean, undrawn: number, onLabel: boolean, noRoom: boolean, crowded: boolean, shortLeg: boolean, skew: boolean, sbs: boolean,
 *   astray: boolean, crossed: boolean, blocks: boolean, drawn: number, bends: number, length: number }} d
 * @returns {number[]}
 */
export const rank = (d) => {
  const own = [d.crowded, d.shortLeg, d.skew, d.sbs, d.astray].filter(Boolean).length;
  return [+d.cuts + d.undrawn, +d.onLabel + +d.noRoom, own + +d.crossed + +d.blocks, own, d.drawn * 6 + d.bends * 6 + d.length / 10];
};
/** Whether cost u is below cost v: the first tier that differs decides (1e-6 of slack). */
export const cheaper = (u, v) => { const i = u.findIndex((x, k) => Math.abs(x - v[k]) > 1e-6); return i >= 0 && u[i] < v[i]; };
const sum = (cs) => cs.reduce((t, c) => t.map((x, k) => x + c[k]));

/** The corner points of an arrow, exit port to entry port. */
export const poly = (b) => [b.a.pt, ...b.mid, b.z.pt];

/**
 * Indices of the arrows that need a line jump: the later-drawn one of each pair that crosses.
 * @param {Arrow[]} arrows in draw order
 */
export function jumpers(arrows) {
  const out = new Set();
  arrows.forEach((later, j) => arrows.slice(0, j).forEach((earlier) => { if (crosses(poly(later), poly(earlier))) out.add(j); }));
  return out;
}

/**
 * Fixes arrows in place: those that cut a card (their own two included), cross another arrow where no jump can be drawn, run side by side with one they share
 * no end with, leave or meet a card along its side (or with a first or last leg under 20 px), detour (check.mjs), cross another arrow near a card side they share, or have no clear stretch for their label try the router (every side but the one facing away, ports at 25, 50 and 75 %,
 * within 100 px of the two cards; then anywhere in their compartment or the page from the middle ports). A crossing-free route is taken
 * only if it is at most twice the shortest route that ignores the other arrows, and a route keeps off the place another arrow's label will take. Legs under 20 px between bends are then straightened.
 * The work is bounded: `budget` counts router area in 100 x 100 px units (30000 is about 0.8 s here), so the result does not depend on the machine's speed.
 *
 * @typedef {{ source: string, target: string, a: { pt: number[], pin: number[] }, z: { pt: number[], pin: number[] }, ss: string, ts: string,
 *   mid: number[][], sr: Rect, tr: Rect, label: { w: number, h: number } | null }} Arrow
 * @typedef {{ x: number, y: number, w: number, h: number }} Rect
 * An arrow with `fixed` set (a route kept from an earlier run) is never changed, but the others still avoid it.
 * @param {Arrow[]} arrows in draw order; the ends' ports, corners and side are updated in place
 * @param {{ cards: { id: string, rect: Rect }[], compartments: Rect[], home: (b: Arrow) => Rect | null, bounds: Rect, labels?: Rect[], words?: Rect[], budget?: number }} o
 *   labels: the words a route keeps 12 px from (kept labels, compartment titles)
 *   words: the words a straight way out of a card keeps off when a side is weighed for room: the compartment titles, as releaseBroken and the check read them
 *   home: the innermost compartment holding both ends of an arrow (it stays 12 px inside), or null for the page
 * @returns {{ arrow: Arrow, why: string }[]} the defects that remain
 */
export function rerouteArrows(arrows, { cards, compartments, home, bounds, labels = [], words = [], budget = 30000 }) {
  let units = budget;
  const borders = compartments.flatMap((r) => [[[r.x, r.y], [r.x + r.w, r.y]], [[r.x + r.w, r.y], [r.x + r.w, r.y + r.h]], [[r.x + r.w, r.y + r.h], [r.x, r.y + r.h]], [[r.x, r.y + r.h], [r.x, r.y]]]);
  const ways = { words, boxes: compartments }; // what a straight way out of a card keeps off, and crosses
  const shares = (b, o) => b.source === o.source || b.source === o.target || b.target === o.source || b.target === o.target;
  const index = new Map(arrows.map((b, i) => [b, i]));

  // crossings of pts (standing in for arrow b) with the others: how many can be drawn as jumps and how many cannot
  const crossing = (b, pts) => {
    let drawn = 0, undrawn = 0;
    const bi = index.get(b);
    for (const o of arrows) {
      if (o === b || !crosses(pts, poly(o))) continue;
      const [lateP, earlyP] = index.get(o) > bi ? [poly(o), pts] : [pts, poly(o)];
      const recs = jumpPlan(xy(lateP), ARROW, [xy(earlyP)]).flat();
      if (!recs.length) { undrawn++; continue; }
      for (const r of recs) r.drawn ? drawn++ : undrawn++;
    }
    return { drawn, undrawn };
  };
  const sbs = (b, pts) => arrows.some((o) => o !== b && !shares(b, o) && sideBySide(xy(pts), xy(poly(o))));
  // a label fits where a box of its words, 12 px larger on every side, meets no card, no compartment border, no other arrow and no kept label;
  // spot is that box, looked for as placeLabels looks: the longest stretch first, from its middle out
  const spot = (b, pts) => {
    const { w, h } = b.label, need = w + 40, others = arrows.filter((o) => o !== b).map(poly);
    const legs = pts.slice(1).map((q, i) => [pts[i], q, Math.abs(q[0] - pts[i][0]) + Math.abs(q[1] - pts[i][1])]).filter((l) => l[2] >= need).sort((u, v) => v[2] - u[2]);
    for (const [p, q, L] of legs) for (let k = 0; k <= (L - need) / 2 + 1e-6; k += 10) for (const at of k ? [L / 2 + k, L / 2 - k] : [L / 2]) {
      const f = at / L, c = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      const r = { x: c[0] - w / 2 - 12, y: c[1] - h / 2 - 12, w: w + 24, h: h + 24 }, inner = { x: r.x + 12, y: r.y + 12, w, h };
      if (!cards.some((k2) => across([inner.x, inner.y], [inner.x + w, inner.y + h], k2.rect)) && !borders.some(([u, v]) => across(u, v, r)) && !others.some((l) => l.slice(1).some((o, j) => across(l[j], o, r)))
        && !labels.some((k2) => across([k2.x, k2.y], [k2.x + k2.w, k2.y + k2.h], r))) return r;
    }
    return null;
  };
  const fits = (b, pts) => !b.label || !!spot(b, pts);
  // where the other arrows' labels will go, for a route to keep off; forgotten whenever an arrow moves
  const spots = new Map();
  const spotOf = (o) => { if (!spots.has(o)) spots.set(o, o.label && !(o.fixed && o.e?.labelAt) ? spot(o, poly(o)) : null); return spots.get(o); };
  const blocks = (b, pts) => arrows.some((o) => { const r = o !== b && spotOf(o); return r && pts.slice(1).some((q, i) => across(pts[i], q, r)); });
  const crowded = (b, pts) => crowdedWith(arrows, b, pts);
  const onLabel = (pts) => labels.some((r) => pts.slice(1).some((q, i) => across(pts[i], q, { x: r.x - 12, y: r.y - 12, w: r.w + 24, h: r.h + 24 })));
  const cost = (b, pts) => {
    const x = crossing(b, pts);
    return rank({ cuts: hits(cards, pts) || passes(compartments, b, pts), undrawn: x.undrawn, onLabel: onLabel(pts), noRoom: !fits(b, pts), crowded: crowded(b, pts), shortLeg: shortLeg(pts), skew: skew(b, pts),
      sbs: sbs(b, pts), astray: astray(arrows, b, pts, ways), crossed: crossedWith(arrows, b, pts), blocks: blocks(b, pts), drawn: x.drawn, bends: pts.length - 2, length: len(pts) });
  };
  const defects = (b, pts) => cost(b, pts).slice(0, 4); // the tiers of defects, without the drawn crossings, bends and length
  const bad = (b, pts) => defects(b, pts).some(Boolean);

  const facing = (r, o) => { const dx = o.x + o.w / 2 - r.x - r.w / 2, dy = o.y + o.h / 2 - r.y - r.h / 2; return Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? "N" : "S") : (dx > 0 ? "W" : "E"); }; // the side facing away
  const probe = (side, r, h) => pinAt(side === "N" || side === "S" ? [r.x + h * r.w, 0] : [0, r.y + h * r.h], side, r);
  const clip = (u, v) => { const x = Math.max(u.x, v.x), y = Math.max(u.y, v.y); return { x, y, w: Math.min(u.x + u.w, v.x + v.w) - x, h: Math.min(u.y + u.h, v.y + v.h) - y }; };
  const go = (area, args) => { units -= Math.max(1, Math.ceil((area.w * area.h) / 10000)); return route(...args); };
  const shortestOf = new Map();

  // the ports to try on one side of a card: those of `list` that keep 20 px from the other arrows' ends there, topped up from between them
  const SPARE = [0.35, 0.65, 0.15, 0.85, 0.4, 0.6, 0.3, 0.7];
  const portsOf = (b, side, r, id, list) => {
    const free = (f) => { const p = probe(side, r, f).pt, k = side === "N" || side === "S" ? 0 : 1;
      return !arrows.some((o) => o !== b && [[o.source, o.ss, o.a.pt], [o.target, o.ts, o.z.pt]].some(([oid, os, q]) => oid === id && os === side && Math.abs(q[k] - p[k]) < 20)); };
    const ok = list.filter(free);
    for (const f of SPARE) if (ok.length < list.length + 1 && !ok.includes(f) && free(f)) ok.push(f);
    return ok.length ? ok : list;
  };
  const search = (b, area, ports) => {
    let best = { c: cost(b, poly(b)), b };
    const obstacles = [...cards.filter((c) => c.id !== b.source && c.id !== b.target).map((c) => c.rect), ...foreign(compartments, b)];
    const lines = arrows.filter((o) => o !== b).map(poly);
    const away = [facing(b.sr, b.tr), facing(b.tr, b.sr)];
    // the sides facing the other card that have room (any other side is astray); without one, every side but the one facing away
    const toward = (r, o, id) => facingSides(r, o).filter((x) => roomOn(r, x, endsOn(arrows, b, id, x), o, { ...ways, need: b.label ? b.label.w + 40 : 0 }));
    const sides = [[b.sr, b.tr, b.source, away[0]], [b.tr, b.sr, b.target, away[1]]].map(([r, o, id, aw]) => { const t = toward(r, o, id); return t.length ? t : ["N", "S", "E", "W"].filter((x) => x !== aw); });
    const key = `${index.get(b)}|${[area.x, area.y, area.w, area.h]}`;
    if (!shortestOf.has(key)) {
      let shortest = Infinity;
      for (const ss of sides[0]) for (const ts of sides[1]) {
        if (units <= 0) return false;
        const a = probe(ss, b.sr, 0.5), z = probe(ts, b.tr, 0.5), mid = go(area, [{ x: a.pt[0], y: a.pt[1], side: ss }, { x: z.pt[0], y: z.pt[1], side: ts }, obstacles, { ends: [b.sr, b.tr], bounds: area }]);
        if (mid) shortest = Math.min(shortest, len([a.pt, ...mid, z.pt]));
      }
      shortestOf.set(key, shortest);
    }
    const limit = 2 * shortestOf.get(key);
    // a port 12 px clear of a compartment title between the cards, on the router's 10 px grid, lets a straight arrow pass beside it
    const beside = (side, r, o) => { const v = side === "N" || side === "S", [u, d] = v ? [r.x, r.w] : [r.y, r.h];
      return words.filter((w) => (v ? w.y + w.h > Math.min(r.y, o.y) && w.y < Math.max(r.y + r.h, o.y + o.h) : w.x + w.w > Math.min(r.x, o.x) && w.x < Math.max(r.x + r.w, o.x + o.w)))
        .flatMap((w) => (v ? [Math.ceil((w.x + w.w + 12) / 10) * 10, Math.floor((w.x - 12) / 10) * 10] : [Math.ceil((w.y + w.h + 12) / 10) * 10, Math.floor((w.y - 12) / 10) * 10]).map((q) => (q - u) / d)).filter((f) => f >= 0.15 && f <= 0.85); };
    const plus = (side, r, o) => [...ports, ...beside(side, r, o)];
    for (const ss of sides[0]) for (const ts of sides[1]) for (const f of portsOf(b, ss, b.sr, b.source, plus(ss, b.sr, b.tr))) for (const g of portsOf(b, ts, b.tr, b.target, plus(ts, b.tr, b.sr))) {
      if (units <= 0) break;
      const a = probe(ss, b.sr, f), z = probe(ts, b.tr, g);
      const mid = go(area, [{ x: a.pt[0], y: a.pt[1], side: ss }, { x: z.pt[0], y: z.pt[1], side: ts }, obstacles, { lines, labels, ends: [b.sr, b.tr], bounds: area }]);
      if (!mid) continue;
      const pts = [a.pt, ...mid, z.pt];
      if (len(pts) > limit + 1e-6) continue;
      const c = cost(b, pts);
      if (cheaper(c, best.c)) best = { c, b: { ...b, a, z, ss, ts, mid } };
    }
    if (best.b === b) return false;
    Object.assign(b, best.b); spots.clear();
    return true;
  };
  for (let pass = 0; pass < 3 && units > 0; pass++) {
    let moved = false;
    for (const b of arrows) {
      if (units <= 0) break;
      if (b.fixed || !bad(b, poly(b))) continue;
      const near = { x: Math.max(bounds.x, Math.min(b.sr.x, b.tr.x) - 100), y: Math.max(bounds.y, Math.min(b.sr.y, b.tr.y) - 100) };
      near.w = Math.min(bounds.x + bounds.w, Math.max(b.sr.x + b.sr.w, b.tr.x + b.tr.w) + 100) - near.x; near.h = Math.min(bounds.y + bounds.h, Math.max(b.sr.y + b.sr.h, b.tr.y + b.tr.h) + 100) - near.y;
      const h = home(b), room = h ? { x: h.x + 12, y: h.y + 12, w: h.w - 24, h: h.h - 24 } : bounds;
      moved = search(b, clip(near, room), [0.25, 0.5, 0.75]) || moved;
      if (bad(b, poly(b))) moved = search(b, room, [0.5]) || moved;
    }
    if (!moved) break;
  }

  // the ends on one side of a card are ordered along it by where their arrows go (the way to the other end, swept round from one corner
  // of the side to the other), and routed again; the new order stays when those arrows cost less
  const redo = (b) => {
    const h = home(b), area = h ? { x: h.x + 12, y: h.y + 12, w: h.w - 24, h: h.h - 24 } : bounds;
    const mid = go(area, [{ x: b.a.pt[0], y: b.a.pt[1], side: b.ss }, { x: b.z.pt[0], y: b.z.pt[1], side: b.ts }, [...cards.filter((c) => c.id !== b.source && c.id !== b.target).map((c) => c.rect), ...foreign(compartments, b)],
      { lines: arrows.filter((o) => o !== b).map(poly), labels, ends: [b.sr, b.tr], bounds: area }]);
    if (mid) b.mid = mid;
    return !!mid;
  };
  const NORMAL = { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 };
  const groups = new Map();
  for (const b of arrows) if (!b.fixed && b.source !== b.target) for (const [k, id, side, r, far] of [["a", b.source, b.ss, b.sr, "z"], ["z", b.target, b.ts, b.tr, "a"]]) {
    const v = side === "N" || side === "S", mid = v ? [r.x + r.w / 2, side === "N" ? r.y : r.y + r.h] : [side === "W" ? r.x : r.x + r.w, r.y + r.h / 2], d = b[far].pt;
    let phi = Math.atan2(d[1] - mid[1], d[0] - mid[0]) - NORMAL[side];
    while (phi > Math.PI) phi -= 2 * Math.PI;
    while (phi <= -Math.PI) phi += 2 * Math.PI;
    const key = `${id}|${side}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ b, k, at: b[k].pt[v ? 0 : 1], rank: side === "S" || side === "W" ? -phi : phi });
  }
  for (const g of groups.values()) {
    if (g.length < 2 || units <= 0) continue;
    const slots = g.map((x) => x.b[x.k]).sort((p, q) => (p.pt[0] - q.pt[0]) || (p.pt[1] - q.pt[1])), want = [...g].sort((p, q) => p.rank - q.rank);
    if (want.every((x, i) => x.b[x.k] === slots[i])) continue;
    const moved = [...new Set(g.map((x) => x.b))], old = moved.map((b) => ({ ...b })), before = sum(moved.map((b) => cost(b, poly(b))));
    want.forEach((x, i) => { x.b[x.k] = slots[i]; });
    spots.clear();
    const routed = moved.every(redo);
    if (routed && cheaper(sum(moved.map((b) => cost(b, poly(b)))), before)) continue;
    moved.forEach((b, i) => Object.assign(b, old[i])); spots.clear();
  }
  // no leg shorter than the stub (20 px) between two bends: slide the exit or the entry along its side onto the next leg, which drops the jog
  const dropFlat = (b) => { b.mid = b.mid.filter((m, i) => { const q = i ? b.mid[i - 1] : b.a.pt, r = i + 1 < b.mid.length ? b.mid[i + 1] : b.z.pt; return !((q[0] === m[0] && m[0] === r[0]) || (q[1] === m[1] && m[1] === r[1])); }); };
  for (const b of arrows.filter((a) => !a.fixed)) {
    for (let again = true; again && b.mid.length >= 2;) {
      again = false;
      for (let i = 0; i + 1 < b.mid.length && !again; i++) {
        const [u, w] = [b.mid[i], b.mid[i + 1]], k = u[0] === w[0] ? 1 : 0; // k: the axis the leg runs along
        if (Math.abs(u[k] - w[k]) >= 20 || !(i === 0 || i + 2 === b.mid.length)) continue;
        const old = { a: b.a, z: b.z, mid: b.mid }, before = defects(b, poly(b));
        for (const end of i === 0 ? ["a", "z"] : ["z"]) {
          const side = end === "a" ? b.ss : b.ts, r = end === "a" ? b.sr : b.tr, vertical = side === "N" || side === "S";
          if (end === "z" && i !== b.mid.length - 2) continue;
          const want = end === "a" ? w : u, pin = pinAt(vertical ? [want[0], 0] : [0, want[1]], side, r), c = vertical ? 0 : 1;
          if (pin.pt[c] !== want[c]) continue; // the port cannot reach it
          b[end] = pin; b.mid = b.mid.filter((m) => m !== (end === "a" ? u : w)); dropFlat(b); spots.clear();
          if (!cheaper(before, defects(b, poly(b)))) { again = true; break; }
          Object.assign(b, old); spots.clear();
        }
      }
    }
  }

  const left = [];
  for (const b of arrows) {
    const pts = poly(b), x = crossing(b, pts);
    if (hits(cards, pts)) left.push({ arrow: b, why: "crosses a card" });
    else if (passes(compartments, b, pts)) left.push({ arrow: b, why: "passes through a compartment that holds neither end" });
    else if (x.undrawn) left.push({ arrow: b, why: "crosses another arrow where no jump fits" });
    else if (sbs(b, pts)) left.push({ arrow: b, why: "runs side by side with another arrow" });
    else if (crowded(b, pts)) left.push({ arrow: b, why: "meets a card within 20 px of another arrow" });
    else if (shortLeg(pts)) left.push({ arrow: b, why: "has a leg under 20 px between two bends" });
    else if (skew(b, pts)) left.push({ arrow: b, why: "leaves or meets a card along its side, or with a leg under 20 px" });
    else if (astray(arrows, b, pts, ways)) left.push({ arrow: b, why: "detours, or leaves or meets a card by a side that does not face the other card" });
    else if (crossedWith(arrows, b, pts)) left.push({ arrow: b, why: "crosses another arrow near a card side they share: swap their ports" });
  }
  return left;
}
