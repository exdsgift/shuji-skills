import { UnknownGlyph } from "./icons.mjs";
import { UnknownIcon } from "./cloudicons.mjs";
import { checkPage, lineBoxes } from "../engine/check.mjs";
import { parseStyle } from "../engine/drawio.mjs";
import { finishPage } from "../engine/finish.mjs";
import { placeLabels, wordsBox } from "../engine/labels.mjs";
import { jumpPlan, pageBoxes, route as drawn } from "../engine/render.mjs";
import { stepNumbers } from "./likec4.mjs";
import { jumpers, pinAt, poly, releaseBroken, rerouteArrows, sideOf } from "./reroute.mjs";

const ld = (l, d) => `light-dark(${l},${d})`;
const PAGE = ld("#FFFFFF", "#000000"), COMP = ld("#F2F2F7", "#1C1C1E"), CARD = ld("#FFFFFF", "#2C2C2E");
const INK = ld("#1D1D1F", "#FFFFFF"), MUTED = ld("#6E6E73", "#98989F"), ARROW = ld("#AEAEB2", "#8E8E93"), ALABEL = ld("#48484A", "#D1D1D6");
const GREEN = ["#34C759", "#30D158"], RED = ["#FF3B30", "#FF453A"], PINK = ["#FF2D55", "#FF375F"];
const BLUE = ["#007AFF", "#0A84FF"], INDIGO = ["#5856D6", "#5E5CE6"], TEAL = ["#30B0C7", "#40C8E0"], PURPLE = ["#AF52DE", "#BF5AF2"], GREY = ["#8E8E93", "#8E8E93"], AMBER = ["#FF9500", "#FF9F0A"];

/** C4 kind (LikeC4's element kind) -> tile colour [light, dark], default glyph, and the word in the type line and legend. */
export const KIND_STYLE = {
  person: { colour: INDIGO, glyph: "user", label: "Person" },
  softwareSystem: { colour: BLUE, glyph: "box", label: "Software System" },
  container: { colour: BLUE, glyph: "server", label: "Container" },
  database: { colour: TEAL, glyph: "database", label: "Database" },
  queue: { colour: PURPLE, glyph: "layers", label: "Queue" },
  component: { colour: BLUE, glyph: "puzzle", label: "Component" },
  externalSystem: { colour: GREY, glyph: "globe", label: "External System" },
  "@group": { colour: GREY, glyph: "group", label: "Group" }, // a view's `group`: always a compartment, never in the legend
};
// LikeC4 colour names that pick a tile colour (bento's system colours); "primary" and any other name keep the kind's own.
// LikeC4 knows amber, blue, indigo, green, red, sky, gray, slate and muted; teal, purple, orange and pink need a `color` line in kinds.c4
const COLOURS = { amber: AMBER, orange: AMBER, blue: BLUE, indigo: INDIGO, teal: TEAL, sky: TEAL, purple: PURPLE, green: GREEN, red: RED, pink: PINK,
  grey: GREY, gray: GREY, muted: GREY, slate: GREY };
// any other kind takes what its specification gives it (`spec`: colour name, glyph, notation), else the container's colour and glyph,
// and is called by its notation, else its id, title-cased
const kindStyle = (kind, spec) => KIND_STYLE[kind] ?? { colour: COLOURS[spec?.color] ?? KIND_STYLE.container.colour, glyph: spec?.glyph ?? KIND_STYLE.container.glyph,
  label: spec?.notation ?? kind.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) };
const kindOf = (n) => kindStyle(n.kind, n.spec);
const tileColour = (n) => COLOURS[n.style?.color] ?? kindOf(n).colour;

const FONT = "html=0;fontFamily=Instrument Sans;fontSource=https%3A%2F%2Ffonts.googleapis.com%2Fcss2%3Ffamily%3DInstrument%2BSans%3Awght%40400%3B600;";
const TEXT = `${FONT}text;fillColor=none;strokeColor=none;align=left;verticalAlign=middle;`;
const CARD_W = 240, BOX_H = 135, TITLE_MAX = 22, TECH_MAX = 20, DESC_MAX = 60;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Dresses a laid-out View as one draw.io Page in the bento C4 look. `icons(name)` returns a Lucide SVG.
 * Beside `cells`, the page carries `problems` (word limits, missing glyphs, labels that found no place), `kinds` and `legendKinds`,
 * and `arrows` (each edge's final corners) with `offset`, for saving a layout; `leftovers` counts the arrow problems the re-routing left (each also a
 * problem the check finds). An edge with `fixed` is drawn on its `points`, never re-routed,
 * and its label stays at `labelAt` ({ x, y }: the label cell's geo) when that still fits. If kept routes leave the page with problems
 * (its own or `checkPage`'s), it is drawn again with every route free to move and the elements where they are; the page with fewer
 * problems is returned, the one with kept routes on a tie.
 * @returns {import("../engine/drawio.mjs").Page & { problems: string[], kinds: string[], legendKinds: string[], arrows: { id: string, points: number[][] }[], offset: { dx: number, dy: number }, leftovers: number }}
 */
export function viewToPage(view, opts) {
  const page = drawView(view, opts);
  if (!view.edges.some((e) => e.fixed)) return page;
  // an arrow the re-routing could not fix is told twice, by the converter and by the check: count it once
  const count = (p) => p.problems.length - p.leftovers + checkPage(p, opts.metrics, { kinds: p.kinds, legendKinds: p.legendKinds }).length;
  const n = count(page);
  if (!n) return page;
  const loose = drawView({ ...view, edges: view.edges.map((e) => ({ ...e, fixed: false })) }, opts);
  return count(loose) < n ? loose : page;
}

function drawView(view, { metrics, icons, cloud }) {
  if (view.variant === "sequence") throw new Error(`view "${view.id}" is a sequence view: this converter draws element views`);
  const cells = [], problems = [];
  const svgs = new Map();
  const svgOf = (name, colour, n) => {
    const k = `${name}|${colour}`;
    if (!svgs.has(k)) {
      let svg;
      try { svg = icons(name); } catch (e) { if (e instanceof UnknownGlyph) e.message += ` on "${n.title}"`; throw e; }
      svgs.set(k, `shape=image;aspect=fixed;imageAspect=0;image=data:image/svg+xml,${Buffer.from(svg.replaceAll("currentColor", colour)).toString("base64")};`);
    }
    return svgs.get(k);
  };
  // a provider's icon (`icon aws:lambda` in the model) is an image of its own SVG, its ids unique per element; an unknown name is a problem and the default look stays
  const brandStyle = (n) => {
    if (!n.brand || !cloud) return null;
    try { return `shape=image;aspect=fixed;imageAspect=0;image=data:image/svg+xml,${Buffer.from(cloud.svg(n.brand, n.id.replace(/[^A-Za-z0-9]/g, "_"))).toString("base64")};`; } catch (e) {
      if (!(e instanceof UnknownIcon)) throw e; // anything else is the icon package changing shape: version drift
      problems.push(`${e.message} on "${n.title}": use a name from @likec4/icons, or leave the icon out.`);
      return null;
    }
  };
  const vertex = (id, value, style, x, y, w, h) => { cells.push({ id, parent: "1", kind: "vertex", value, style: parseStyle(style), geo: { x, y, width: w, height: h } }); return id; };
  const text = (id, value, size, bold, colour, x, y, w, h) => vertex(id, value, `${TEXT}fontSize=${size};${bold ? "fontStyle=1;" : ""}fontColor=${colour};`, x, y, w, h);
  const font = (size, bold = false) => ({ size, bold });

  const nodes = view.nodes, edges = view.edges;
  const xs = nodes.flatMap((n) => [n.x, n.x + n.w]).concat(edges.flatMap((e) => e.points.map((p) => p[0])));
  const ys = nodes.flatMap((n) => [n.y, n.y + n.h]).concat(edges.flatMap((e) => e.points.map((p) => p[1])));
  const dx = Math.round(20 - Math.min(...xs)), dy = Math.round(112 - Math.min(...ys));
  const right = Math.max(...xs) + dx;
  const box = new Map(nodes.map((n) => [n.id, { x: n.x + dx, y: n.y + dy, w: n.w, h: n.h }]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const leaves = nodes.filter((n) => !n.compound);

  // one card height per view: the description of most lines sets it
  const wrapped = new Map(leaves.map((n) => [n.id, n.description ? metrics.wrap(n.description, CARD_W - 28, font(12)) : []]));
  const H = 58 + 17 * Math.max(1, ...[...wrapped.values()].map((l) => l.length)) + 12;
  const rect = new Map(nodes.map((n) => { const b = box.get(n.id); return [n.id, n.compound ? b : { x: b.x, y: b.y + Math.floor((b.h - H) / 2), w: CARD_W, h: H }]; }));

  // words and characters
  const warn = (n, what, len, max) => problems.push(`The ${what} of "${n.title}" is ${len} characters: keep it to ${max} or fewer.`);
  for (const n of nodes) {
    if (n.title.length > TITLE_MAX) warn(n, "title", n.title.length, TITLE_MAX);
    if ((n.technology ?? "").length > TECH_MAX) warn(n, "technology", n.technology.length, TECH_MAX);
    if ((n.description ?? "").length > DESC_MAX) warn(n, "description", n.description.length, DESC_MAX);
    const lacking = [...new Set([[n.title, true], [n.technology ?? "", false], [n.description ?? "", false]].flatMap(([s, bold]) => metrics.missingGlyphs(s, font(14, bold))))];
    if (lacking.length) problems.push(`The text of "${n.title}" uses characters the fonts lack: ${lacking.join(" ")}.`);
  }

  // header
  const depth = (n) => (n.parent && byId.get(n.parent) ? 1 + depth(byId.get(n.parent)) : 0);
  const root = view.viewOf && byId.get(view.viewOf);
  const level = view.type === "dynamic" ? "DYNAMIC" : view.type === "deployment" ? "DEPLOYMENT"
    : !view.viewOf ? "SYSTEM CONTEXT" : (root?.kind ?? (view.viewOf.includes(".") ? "container" : "")) === "container" ? "COMPONENTS" : "CONTAINERS"; // an undrawn root is a container when its id is nested (a system is top level)
  // a title that names the system already shows it once; "Shopping flow" does not name "Shop"
  const names = root && view.title.toLowerCase().startsWith(root.title.toLowerCase()) && !/[\p{L}\p{N}]/u.test(view.title[root.title.length] ?? "");
  const heading = root && !names ? `${root.title}: ${view.title}` : view.title;
  const cell = (id) => cells.find((c) => c.id === id);
  const bg = vertex("page", "", `rounded=0;fillColor=${PAGE};strokeColor=none;`, -20, -20, 1, 1);
  text("eyebrow", `C4 · ${level}`, 12, true, ld("#007AFF", "#0A84FF"), 20, 14, 300, 18);
  const headW = Math.max(right - 20, Math.ceil(metrics.width(heading, font(24, true))) + 4); // a narrow view's long title widens the page
  text("heading", heading, 24, true, INK, 20, 32, headW, 34);

  // compartments outer first, then cards
  for (const n of [...nodes].sort((a, b) => depth(a) - depth(b))) {
    const b = box.get(n.id), k = kindOf(n);
    if (n.compound) {
      const nested = n.parent && byId.get(n.parent)?.compound;
      const dashed = n.style?.border === "dashed" || n.kind === "@group" ? "dashed=1;dashPattern=6 4;" : ""; // a logical grouping, not a machine
      vertex(`n:${n.id}`, "", `rounded=1;absoluteArcSize=1;arcSize=28;${dashed}${nested ? `fillColor=none;strokeColor=${ld("#D1D1D6", "#3A3A3C")};strokeWidth=1.5;` : `fillColor=${COMP};strokeColor=${dashed ? ld("#D1D1D6", "#3A3A3C") : "none"};${dashed ? "strokeWidth=1.5;" : ""}`}`, b.x, b.y, b.w, b.h);
      vertex(`n:${n.id}:glyph`, "", brandStyle(n) ?? svgOf(n.icon ?? k.glyph, tileColour(n)[0], n), b.x + 16, b.y + 12, 18, 18);
      text(`n:${n.id}:title`, `${n.title.toUpperCase()} · ${k.label.toUpperCase()}`, 11, true, MUTED, b.x + 40, b.y + 11, b.w - 56, 18);
      continue;
    }
    const r = rect.get(n.id), id = `n:${n.id}`;
    vertex(id, "", `rounded=1;absoluteArcSize=1;arcSize=26;fillColor=${CARD};strokeColor=none;shadow=1;`, r.x, r.y, r.w, r.h);
    const brand = brandStyle(n);
    if (brand) vertex(`${id}:tile`, "", brand, r.x + 14, r.y + 14, 32, 32); // the official icon is the tile: no kind colour, no glyph
    else {
      vertex(`${id}:tile`, "", `rounded=1;absoluteArcSize=1;arcSize=16;fillColor=${ld(...tileColour(n))};strokeColor=none;`, r.x + 14, r.y + 14, 32, 32);
      vertex(`${id}:glyph`, "", svgOf(n.icon ?? k.glyph, "#FFFFFF", n), r.x + 20, r.y + 20, 20, 20);
    }
    text(`${id}:title`, n.title, 14, true, INK, r.x + 56, r.y + 12, r.w - 70, 20);
    text(`${id}:type`, `[${k.label}${n.technology ? `: ${n.technology}` : ""}]`, 11, false, MUTED, r.x + 56, r.y + 32, r.w - 70, 17);
    wrapped.get(n.id).forEach((line, i) => text(`${id}:d${i}`, line, 12, false, MUTED, r.x + 14, r.y + 58 + 17 * i, r.w - 28, 17));
  }

  // arrows: LikeC4's route, its ends moved from the box to the card and pinned; then re-routed where it cuts a card, crosses another
  // arrow where no jump fits, runs side by side with one, or leaves its label no room (reroute.mjs)
  const steps = view.type === "dynamic" && view.flow ? stepNumbers(view.flow) : null; // a dynamic view numbers its arrows in step order
  const labelOf = (e) => [steps?.has(e.id) ? `${steps.get(e.id)}. ${e.label ?? ""}`.trim() : e.label, e.technology ? `[${e.technology}]` : ""].filter(Boolean).join("\n");
  const labelSize = (e) => { const lines = labelOf(e).split("\n"); return labelOf(e) ? { w: Math.ceil(Math.max(...lines.map((l) => metrics.width(l, font(11))))), h: 13 * lines.length + 2 } : null; };
  const built = edges.map((e) => {
    const pts = e.points.map(([x, y]) => [Math.round(x + dx), Math.round(y + dy)]);
    const sb = box.get(e.source), tb = box.get(e.target), sr = rect.get(e.source), tr = rect.get(e.target);
    const ss = sideOf(pts[0], sb), ts = sideOf(pts.at(-1), tb);
    const a = pinAt(pts[0], ss, sr), z = pinAt(pts.at(-1), ts, tr);
    const mid = pts.slice(1, -1);
    if (mid[0]) { if (ss === "N" || ss === "S") mid[0][0] = a.pt[0]; else mid[0][1] = a.pt[1]; }
    if (mid.length) { const l = mid.at(-1); if (ts === "N" || ts === "S") l[0] = z.pt[0]; else l[1] = z.pt[1]; }
    if (!mid.length && a.pt[0] !== z.pt[0] && a.pt[1] !== z.pt[1]) { // clamping a straight edge left it diagonal: jog in the middle
      const v = (s) => s === "N" || s === "S";
      if (v(ss) !== v(ts)) mid.push(v(ss) ? [a.pt[0], z.pt[1]] : [z.pt[0], a.pt[1]]); // ends on sides of two axes: one corner, square to both
      else if (v(ss)) { const m = Math.round((a.pt[1] + z.pt[1]) / 2); mid.push([a.pt[0], m], [z.pt[0], m]); }
      else { const m = Math.round((a.pt[0] + z.pt[0]) / 2); mid.push([m, a.pt[1]], [m, z.pt[1]]); }
    }
    return { e, source: e.source, target: e.target, a, z, ss, ts, mid, sr, tr, label: labelSize(e), fixed: !!e.fixed };
  });
  const holders = (id) => { const out = []; for (let n = byId.get(id); n?.parent; n = byId.get(n.parent)) out.push(n.parent); return out; };
  const home = (b) => { const up = holders(b.target), h = holders(b.source).find((x) => up.includes(x)); return h ? box.get(h) : null; };
  // a compartment's title is words too, measured as the check measures them: the one list of words a straight way out of a card keeps off
  const titles = nodes.filter((n) => n.compound).flatMap((n) => { const c = cell(`n:${n.id}:title`), g = c.geo; return lineBoxes(c, { x: g.x, y: g.y, w: g.width, h: g.height }, metrics, "left", "middle"); });
  releaseBroken(built, leaves.map((n) => ({ id: n.id, rect: rect.get(n.id) })), { words: titles, boxes: nodes.filter((n) => n.compound).map((n) => box.get(n.id)) }); // a kept route that breaks a rule is routed again, label and all
  // where the kept labels of fixed arrows sit (along the route, then sideways), for the others to keep away from
  const keptLabels = built.filter((b) => b.fixed && b.e.labelAt && b.label).map((b) => {
    const pts = poly(b), lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
    let want = (0.5 + b.e.labelAt.x / 2) * lens.reduce((t, l) => t + l, 0), i = 0;
    while (i < lens.length - 1 && want > lens[i]) { want -= lens[i]; i++; }
    const l = lens[i] || 1, ux = (pts[i + 1][0] - pts[i][0]) / l, uy = (pts[i + 1][1] - pts[i][1]) / l, gy = b.e.labelAt.y;
    const cx = pts[i][0] + ux * want - uy * gy, cy = pts[i][1] + uy * want + ux * gy;
    return { x: cx - b.label.w / 2, y: cy - b.label.h / 2, w: b.label.w, h: b.label.h };
  });
  const left = rerouteArrows(built, { labels: [...keptLabels, ...titles], words: titles, cards: leaves.map((n) => ({ id: n.id, rect: rect.get(n.id) })), compartments: nodes.filter((n) => n.compound).map((n) => box.get(n.id)), home,
    bounds: { x: 0, y: 80, w: right + 20, h: Math.max(...ys) + dy + 20 - 80 } });
  for (const { arrow, why } of left) problems.push(`The arrow from "${byId.get(arrow.source).title}" to "${byId.get(arrow.target).title}" ${why}: change the layout in the model.`);
  const jumps = jumpers(built); // a crossing that stays is bridged by a jump on the arrow drawn later

  for (const b of built) {
    const { e } = b, line = e.style?.line; // only a line the model sets
    const label = labelOf(e);
    cells.push({ id: `e:${e.id}`, parent: "1", kind: "edge", value: label, source: `n:${e.source}`, target: `n:${e.target}`,
      style: parseStyle(`${FONT}edgeStyle=orthogonalEdgeStyle;rounded=1;arcSize=24;endArrow=block;endFill=1;endSize=5;strokeColor=${ARROW};strokeWidth=1.5;`
        + `${line === "dashed" ? "dashed=1;" : line === "dotted" ? "dashed=1;dashPattern=1 3;" : ""}fontSize=11;fontColor=${ALABEL};labelBackgroundColor=${PAGE};${jumps.has(built.indexOf(b)) ? "jumpStyle=arc;jumpSize=10;" : ""}`
        + `exitX=${b.a.pin[0]};exitY=${b.a.pin[1]};exitDx=0;exitDy=0;entryX=${b.z.pin[0]};entryY=${b.z.pin[1]};entryDx=0;entryDy=0;`),
      geo: { x: 0, y: 0, width: 0, height: 0, relative: true, ...(b.mid.length ? { points: b.mid } : {}) } });
  }

  // legend: a sample of each kind the view draws, then the relationship line; text is measured at the size it is drawn
  const kinds = [...new Set(leaves.map((n) => n.kind))];
  const bottom = Math.max(...ys) + dy, ly = bottom + 28;
  const words = (id, label, x) => { const w = Math.ceil(metrics.width(label, font(12))) + 4; text(`legend:${id}:text`, label, 12, false, MUTED, x, ly, w, 22); return w; };
  let lx = 20;
  for (const kind of kinds) {
    const k = kindStyle(kind, leaves.find((n) => n.kind === kind).spec);
    vertex(`legend:${kind}:tile`, "", `rounded=1;absoluteArcSize=1;arcSize=10;fillColor=${ld(...k.colour)};strokeColor=none;`, lx, ly + 2, 18, 18);
    lx += 26 + words(kind, k.label, lx + 26) + 28;
  }
  cells.push({ id: "legend:arrow", parent: "1", kind: "edge", value: "", style: parseStyle(`endArrow=block;endFill=1;endSize=5;strokeColor=${ARROW};strokeWidth=1.5;`),
    geo: { x: 0, y: 0, width: 0, height: 0, relative: true, sourcePoint: [lx, ly + 11], targetPoint: [lx + 28, ly + 11] } });
  const pageRight = Math.max(right, 20 + headW, lx + 36 + words("relationship", "Relationship [technology]", lx + 36));
  Object.assign(cell(bg).geo, { width: Math.round(pageRight + 60), height: Math.round(ly + 22 + 60) });

  // `arrows` and `offset` let stability.mjs save what was drawn, in the view's own coordinates (offset = page minus view)
  const page = { id: view.id, name: view.title, cells, problems, kinds, legendKinds: kinds, arrows: built.map((b) => ({ id: b.e.id, points: poly(b) })), offset: { dx, dy }, leftovers: left.length };
  // a kept route keeps its label where it was, unless that spot no longer fits
  const keep = new Map(built.filter((b) => b.fixed && b.e.labelAt).map((b) => [`e:${b.e.id}`, b.e.labelAt]));
  problems.push(...placeLabels(page, metrics, { keep }));
  // a label sits on the surface under it: a compartment's grey inside one, the page's white elsewhere
  const compartments = nodes.filter((n) => n.compound).map((n) => box.get(n.id));
  const { vs, origin } = pageBoxes(page);
  for (const c of cells.filter((c) => c.kind === "edge" && c.value)) {
    const w = wordsBox(c, drawn(c, vs, origin(c)), metrics), cx = w.x + w.w / 2, cy = w.y + w.h / 2;
    if (compartments.some((b) => cx > b.x && cx < b.x + b.w && cy > b.y && cy < b.y + b.h)) c.style.labelBackgroundColor = COMP;
  }
  // a jump the renderer cannot draw leaves a crossing the check would report: say so here
  const routes = cells.filter((c) => c.kind === "edge" && c.source).map((c) => [c, drawn(c, vs, origin(c))]);
  routes.forEach(([c, rt], j) => {
    if (c.style.jumpStyle === "arc" && jumpPlan(rt, c.style, routes.slice(0, j).map((r) => r[1])).flat().some((h) => !h.drawn)) problems.push(`The arrow labelled "${c.value.split("\n")[0]}" crosses another arrow where no jump fits: change the layout in the model.`);
  });
  finishPage(page, metrics);
  return page;
}

// shared with sequence.mjs
export { ALABEL, ARROW, CARD, DESC_MAX, FONT, INK, MUTED, PAGE, TECH_MAX, TEXT, TITLE_MAX, kindOf, tileColour, ld };
