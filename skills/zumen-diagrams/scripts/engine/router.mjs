// Orthogonal router: A* on a grid, cost = (crossings + steps along a line within clearance) x 10000 + bends x 6 + length / grid. The spike's router only priced crossings.
// Turns happen only on the grid (or on the ends' own coordinates); obstacle edges are snapped outward to it.
// shortcut: lines are taken as orthogonal polylines (other routes); obstacles thinner than 2 x clearance + grid can be stepped over.

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // E W S N
const OUT = { E: 0, W: 1, S: 2, N: 3 };
const CROSS = 10000, BEND = 6, MARGIN = 40, EPS = 1e-6;
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * @param {{ x: number, y: number, side: "N"|"S"|"E"|"W" }} start where the route leaves its box, and the side it leaves by
 * @param {{ x: number, y: number, side: "N"|"S"|"E"|"W" }} end where it arrives
 * @param {{ x: number, y: number, w: number, h: number }[]} obstacles boxes to keep `clearance` away from
 * @param {{ clearance?: number, stub?: number, grid?: number, lines?: ([number, number][])[], labels?: { x: number, y: number, w: number, h: number }[],
 *   ends?: { x: number, y: number, w: number, h: number }[], bounds?: { x: number, y: number, w: number, h: number } }} o
 *   ends: the boxes the route joins, obstacles too except for the stub on the pinned side. bounds: the area the route may use
 *   (the page); default the box of the ends, obstacles, labels and lines, plus 40 px.
 * @returns {[number, number][] | null} the corners between the ends (none for a straight line), or null when no route exists
 */
export function route(start, end, obstacles, { clearance = 12, stub = 20, grid = 10, lines = [], labels = [], ends = [], bounds } = {}) {
  if (!(start.side in OUT) || !(end.side in OUT)) throw new Error(`route: side must be N, S, E or W, got ${start.side} and ${end.side}`);
  const od = DIRS[OUT[start.side]], id = DIRS[OUT[end.side]], inward = OUT[end.side] ^ 1; // E,W and S,N are pairs: ^ 1 reverses
  const s = { x: start.x + od[0] * stub, y: start.y + od[1] * stub }, e = { x: end.x + id[0] * stub, y: end.y + id[1] * stub };
  const down = (v) => Math.floor(v / grid + 1e-9) * grid, up = (v) => Math.ceil(v / grid - 1e-9) * grid; // obstacle edges snap outward to the grid
  const inner = (b, p) => p.x > b.x0 + EPS && p.x < b.x1 - EPS && p.y > b.y0 + EPS && p.y < b.y1 - EPS;
  const blocks = [...ends, ...obstacles, ...labels].map((o) => {
    const raw = { x0: o.x - clearance, x1: o.x + o.w + clearance, y0: o.y - clearance, y1: o.y + o.h + clearance };
    const b = { x0: down(raw.x0), x1: up(raw.x1), y0: down(raw.y0), y1: up(raw.y1) };
    for (const p of [s, e]) { // snapping must not swallow a stub point the exact block leaves free: stop the nearest side at it
      if (inner(raw, p) || !inner(b, p)) continue;
      const d = [[p.x - b.x0, "x0", p.x], [b.x1 - p.x, "x1", p.x], [p.y - b.y0, "y0", p.y], [b.y1 - p.y, "y1", p.y]].sort((u, v) => u[0] - v[0])[0];
      b[d[1]] = d[2];
    }
    return b;
  });
  const pts = lines.map((l) => l.map((p) => (Array.isArray(p) ? p : [p.x, p.y])));
  const all = pts.flat();
  const win = bounds ? { x0: bounds.x, x1: bounds.x + bounds.w, y0: bounds.y, y1: bounds.y + bounds.h } : {
    x0: Math.min(s.x, e.x, ...blocks.map((b) => b.x0), ...all.map((p) => p[0])) - MARGIN, x1: Math.max(s.x, e.x, ...blocks.map((b) => b.x1), ...all.map((p) => p[0])) + MARGIN,
    y0: Math.min(s.y, e.y, ...blocks.map((b) => b.y0), ...all.map((p) => p[1])) - MARGIN, y1: Math.max(s.y, e.y, ...blocks.map((b) => b.y1), ...all.map((p) => p[1])) + MARGIN };
  const bx0 = Math.min(win.x0, s.x, e.x, start.x, end.x), bx1 = Math.max(win.x1, s.x, e.x, start.x, end.x);
  const by0 = Math.min(win.y0, s.y, e.y, start.y, end.y), by1 = Math.max(win.y1, s.y, e.y, start.y, end.y);

  // lattice lines: the grid, plus the ends and the corners of the lines (nodes where a line is crossed; no turns there)
  const lattice = (lo, hi, extra) => {
    const set = new Set(extra.filter((v) => v >= lo && v <= hi).map(r3));
    for (let v = Math.ceil(lo / grid) * grid; v <= hi; v += grid) set.add(r3(v));
    return [...set].sort((a, b) => a - b);
  };
  const xs = lattice(bx0, bx1, [s.x, e.x, ...all.map((p) => p[0])]);
  const ys = lattice(by0, by1, [s.y, e.y, ...all.map((p) => p[1])]);
  const nx = xs.length, ny = ys.length, N = nx * ny;
  const onGrid = (v) => Math.abs(v / grid - Math.round(v / grid)) < 1e-6;
  const turnX = xs.map((v) => onGrid(v) || Math.abs(v - s.x) < EPS || Math.abs(v - e.x) < EPS), turnY = ys.map((v) => onGrid(v) || Math.abs(v - s.y) < EPS || Math.abs(v - e.y) < EPS);
  const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
  const above = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m + 1; else hi = m; } return lo; }; // first index with arr[i] > v

  const blocked = new Uint8Array(N);
  for (const b of blocks) for (let iy = above(ys, b.y0 + EPS); iy < ny && ys[iy] < b.y1 - EPS; iy++) {
    for (let ix = above(xs, b.x0 + EPS); ix < nx && xs[ix] < b.x1 - EPS; ix++) blocked[iy * nx + ix] = 1;
  }
  // nodes on a line's interior, per axis; a move crosses the line when it arrives at such a node going right/down or leaves one going left/up
  const vthru = new Uint8Array(N), hthru = new Uint8Array(N); // vertical segments pass horizontal moves (vthru), and the reverse
  for (const l of pts) for (let i = 1; i < l.length; i++) {
    const [ax, ay] = l[i - 1], [bx, by] = l[i];
    if (Math.abs(ax - bx) < EPS && xi.has(r3(ax))) { const ix = xi.get(r3(ax)); for (let iy = above(ys, Math.min(ay, by) + EPS); iy < ny && ys[iy] < Math.max(ay, by) - EPS; iy++) vthru[iy * nx + ix]++; }
    else if (Math.abs(ay - by) < EPS && yi.has(r3(ay))) { const iy = yi.get(r3(ay)); for (let ix = above(xs, Math.min(ax, bx) + EPS); ix < nx && xs[ix] < Math.max(ax, bx) - EPS; ix++) hthru[iy * nx + ix]++; }
  }

  // steps that run along a line within `clearance` of it (or on it): charged like a crossing, per step; hrun[n] is the step from node n to the one on its right, vrun[n] the one below
  const hrun = new Uint8Array(N), vrun = new Uint8Array(N);
  for (const l of pts) for (let i = 1; i < l.length; i++) {
    const [ax, ay] = l[i - 1], [bx, by] = l[i];
    if (Math.abs(ay - by) < EPS) for (let iy = 0; iy < ny; iy++) { if (Math.abs(ys[iy] - ay) >= clearance - EPS) continue; for (let ix = above(xs, Math.min(ax, bx) - EPS) - 1; ix + 1 < nx && xs[ix] < Math.max(ax, bx) - EPS; ix++) if (ix >= 0 && xs[ix + 1] > Math.min(ax, bx) + EPS) hrun[iy * nx + ix] = 1; }
    else if (Math.abs(ax - bx) < EPS) for (let ix = 0; ix < nx; ix++) { if (Math.abs(xs[ix] - ax) >= clearance - EPS) continue; for (let iy = above(ys, Math.min(ay, by) - EPS) - 1; iy + 1 < ny && ys[iy] < Math.max(ay, by) - EPS; iy++) if (iy >= 0 && ys[iy + 1] > Math.min(ay, by) + EPS) vrun[iy * nx + ix] = 1; }
  }

  const sn = yi.get(r3(s.y)) * nx + xi.get(r3(s.x)), en = yi.get(r3(e.y)) * nx + xi.get(r3(e.x));
  if (blocked[sn] || blocked[en]) return null;
  const ex = xs[en % nx], ey = ys[(en / nx) | 0];
  const g = new Float64Array(N * 4).fill(Infinity), prev = new Int32Array(N * 4).fill(-1), done = new Uint8Array(N * 4);
  const hf = [], hk = []; // binary heap of (f, state)
  const push = (f, k) => { let i = hf.length; hf.push(f); hk.push(k); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hf[i] = hf[p]; hk[i] = hk[p]; i = p; } hf[i] = f; hk[i] = k; };
  const pop = () => {
    const k = hk[0], lf = hf.pop(), lk = hk.pop(), n = hf.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hf[i] = hf[c]; hk[i] = hk[c]; i = c; } hf[i] = lf; hk[i] = lk; }
    return k;
  };
  const h = (n) => (Math.abs(xs[n % nx] - ex) + Math.abs(ys[(n / nx) | 0] - ey)) / grid;
  const relax = (k, from, cost) => { if (cost < g[k]) { g[k] = cost; prev[k] = from; push(cost + h((k / 4) | 0), k); } };
  relax(sn * 4 + OUT[start.side], -1, 0);
  let goal = -1;
  while (hf.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    const n = k >> 2, d = k & 3, c = g[k];
    if (n === en) {
      if (d === inward) { goal = k; break; }
      if (d !== (inward ^ 1)) relax(n * 4 + inward, k, c + BEND); // turn in place onto the last leg; going round is not allowed
      continue;
    }
    const ix = n % nx, iy = (n / nx) | 0;
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d ^ 1) || (nd !== d && !(turnX[ix] && turnY[iy]))) continue; // no U-turn, and no turn off the grid
      const jx = ix + DIRS[nd][0], jy = iy + DIRS[nd][1];
      if (jx < 0 || jy < 0 || jx >= nx || jy >= ny) continue;
      const m = jy * nx + jx;
      if (blocked[m]) continue;
      const len = nd < 2 ? Math.abs(xs[jx] - xs[ix]) : Math.abs(ys[jy] - ys[iy]);
      const cross = (nd === 0 ? vthru[m] : nd === 1 ? vthru[n] : nd === 2 ? hthru[m] : hthru[n]) * CROSS; // half-open: a line is crossed once, going over it or on and off the other side
      const along = (nd === 0 ? hrun[n] : nd === 1 ? hrun[m] : nd === 2 ? vrun[n] : vrun[m]) * CROSS;
      relax(m * 4 + nd, k, c + len / grid + (nd === d ? 0 : BEND) + cross + along);
    }
  }
  if (goal < 0) return null;
  const path = [[start.x, start.y]];
  const chain = []; for (let k = goal; k >= 0; k = prev[k]) chain.push(k >> 2);
  for (let i = chain.length - 1; i >= 0; i--) path.push([xs[chain[i] % nx], ys[(chain[i] / nx) | 0]]);
  path.push([end.x, end.y]);
  const same = (a, b) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
  const clean = path.filter((p, i) => i === 0 || !same(p, path[i - 1]));
  const corners = clean.filter((p, i) => i > 0 && i < clean.length - 1 && !((Math.abs(clean[i - 1][0] - p[0]) < EPS && Math.abs(clean[i + 1][0] - p[0]) < EPS) || (Math.abs(clean[i - 1][1] - p[1]) < EPS && Math.abs(clean[i + 1][1] - p[1]) < EPS)));
  return corners;
}
