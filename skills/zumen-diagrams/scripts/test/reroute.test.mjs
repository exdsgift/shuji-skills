import { test } from "node:test";
import assert from "node:assert/strict";
import { cheaper, rank, rerouteArrows } from "../lib/reroute.mjs";

const card = (id, x, y) => ({ id, rect: { x, y, w: 240, h: 135 } });
const arrow = (s, d, ss, ts, a, z, mid, label = null) => {
  const pin = (p, r) => [+((p[0] - r.x) / r.w).toFixed(4), +((p[1] - r.y) / r.h).toFixed(4)];
  return { source: s.id, target: d.id, sr: s.rect, tr: d.rect, ss, ts, a: { pt: a, pin: pin(a, s.rect) }, z: { pt: z, pin: pin(z, d.rect) }, mid, label };
};
const run = (arrows, cards, extra = {}) => rerouteArrows(arrows, { cards, compartments: [], home: () => null, bounds: { x: -200, y: -200, w: 1200, h: 800 }, ...extra });

test("a self-loop is no detour: the converter leaves it as it is", () => {
  const a = card("a", 100, 100), mid = [[380, 167], [380, 60], [60, 60], [60, 167]];
  const loop = arrow(a, a, "E", "W", [340, 167], [100, 167], structuredClone(mid));
  assert.deepEqual(run([loop], [a]), []);
  assert.deepEqual([loop.ss, loop.ts, loop.mid], ["E", "W", mid]);
});

test("the converter reads the words in the way as the check does, compartment titles and no arrow's label: it leaves by the facing side", () => {
  // Alpha and Beta side by side; a kept label stands between their facing sides, taller than the ports' span, as the check's
  // "reads no arrow's label as words in the way" case; the new arrow goes under both, by sides that do not face
  const a = card("a", 0, 0), b = card("b", 400, 0);
  const u = arrow(a, b, "S", "S", [120, 135], [520, 135], [[120, 175], [520, 175]]);
  assert.deepEqual(run([u], [a, b], { labels: [{ x: 300, y: 25, w: 40, h: 85 }], words: [] }), []);
  assert.deepEqual([u.ss, u.ts], ["E", "W"]);
});

test("route costs compare in tiers: a cut card or an undrawn crossing, then label problems, then the other defects, then crossings, bends and length", () => {
  const none = { cuts: false, undrawn: 0, onLabel: false, noRoom: false, crowded: false, shortLeg: false, skew: false, sbs: false, astray: false, crossed: false, blocks: false, drawn: 0, bends: 0, length: 0 };
  const r = (d) => rank({ ...none, ...d });
  // the old weights took an undrawn crossing (1000) over a crowded end and a short leg (1600)
  assert.ok(cheaper(r({ crowded: true, shortLeg: true, length: 5000 }), r({ undrawn: 1 })));
  // and a label without room (500) over crossed ports, a detour and a skewed end (2099)
  assert.ok(cheaper(r({ crossed: true, astray: true, skew: true }), r({ noRoom: true })));
  assert.ok(cheaper(r({ onLabel: true }), r({ cuts: true })));
  assert.ok(cheaper(r({ bends: 9, drawn: 4, length: 3000 }), r({ blocks: true })));
  // among as many defects, one a move of the other arrow clears too (crossed ports, a route across its label's place) beats one of its own
  assert.ok(cheaper(r({ blocks: true, length: 900 }), r({ crowded: true })));
  assert.ok(cheaper(r({ crowded: true }), r({ crossed: true, blocks: true })));
  assert.ok(cheaper(r({ length: 100 }), r({ length: 101 })));
  assert.ok(!cheaper(r({ length: 100 }), r({ length: 100 })), "a tie is not cheaper");
});

test("what the re-routing leaves is named: a side that does not face the other card, ports crossed near a card", () => {
  const a = card("a", 0, 0), b = card("b", 400, 0);
  const u = arrow(a, b, "S", "S", [120, 135], [520, 135], [[120, 175], [520, 175]]);
  assert.deepEqual(run([u], [a, b], { budget: 0 }).map((l) => l.why), ["detours, or leaves or meets a card by a side that does not face the other card"]);
  // two arrows out of Hub's left side: the upper one turns down first, across the lower one
  const hub = card("hub", 600, 100), near = card("near", 300, 400), far = card("far", 0, 400);
  const asks = arrow(hub, near, "W", "N", [600, 130], [420, 400], [[420, 130]]), reads = arrow(hub, far, "W", "N", [600, 200], [120, 400], [[120, 200]]);
  assert.deepEqual(run([asks, reads], [hub, near, far], { budget: 0 }).map((l) => l.why), Array(2).fill("crosses another arrow near a card side they share: swap their ports"));
});

test("an arrow into the first card of a boundary drops straight past the boundary's heading, not round it", () => {
  const a = { id: "a", rect: { x: 60, y: 127, w: 240, h: 104 } }, b = { id: "b", rect: { x: 60, y: 429, w: 240, h: 104 } };
  const title = { x: 62, y: 366.5, w: 183.656, h: 13 }, boundary = { x: 20, y: 353, w: 320, h: 822 };
  const hook = arrow(a, b, "S", "N", [180, 231], [180, 429], [], { w: 99, h: 28 }) // the layout's own drop runs through the heading;
  const left = run([hook], [a, b], { compartments: [boundary], labels: [title], words: [title], bounds: { x: 0, y: 80, w: 800, h: 1200 } });
  assert.deepEqual(left, []);
  assert.deepEqual([hook.ss, hook.ts, hook.mid], ["S", "N", []]);
  assert.equal(hook.a.pt[0], hook.z.pt[0]);
  assert.ok(hook.a.pt[0] >= title.x + title.w + 12, "the drop keeps 12 px from the heading's end");
});

test("an arrow goes round a compartment that holds neither end, and keeps a route that does so", () => {
  const a = card("a", 0, 200), b = card("b", 700, 200), other = { x: 300, y: 150, w: 240, h: 240 };
  const straight = () => arrow(a, b, "E", "W", [240, 267], [700, 267], []);
  const cuts = (u) => [u.a.pt, ...u.mid, u.z.pt].slice(1).some((q, i) => { const p = [u.a.pt, ...u.mid, u.z.pt][i];
    return Math.min(p[0], q[0]) < other.x + other.w && Math.max(p[0], q[0]) > other.x && Math.min(p[1], q[1]) < other.y + other.h && Math.max(p[1], q[1]) > other.y; });
  const u = straight();
  const left = run([u], [a, b], { compartments: [other], bounds: { x: -50, y: 0, w: 1100, h: 600 } });
  assert.deepEqual(left, []);
  assert.ok(!cuts(u), JSON.stringify(u.mid));
  // a compartment that holds an end is passable as before
  const v = straight();
  run([v], [a, b], { compartments: [{ x: -20, y: 150, w: 300, h: 240 }], bounds: { x: -50, y: 0, w: 1100, h: 600 } });
  assert.deepEqual(v.mid, []);
});
