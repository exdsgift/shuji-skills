# zumen-diagrams Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new skill, `skills/zumen-diagrams`, that turns a LikeC4 model into C4 views in bento's V2 look: one
`.drawio` plus light and dark SVG and PNG per view, rendered with no draw.io desktop and no browser, saved as one
folder, and stable across edits of the model.

**Architecture:** `scripts/zumen.mjs` loads the model with LikeC4's Model API (Graphviz WASM layout), normalizes each
laid-out view, merges it with the saved `layout.json`, converts it to bento cells, writes the `.drawio`, renders each
page through the engine (`scripts/engine/`: draw.io-subset renderer, finishing pass, checks, router, label placement)
and resvg, checks it, and writes `layout.json`. The engine works on draw.io cells only, so bento can adopt it later.

**Tech Stack:** Node 22+ (ES modules, `node --test`), `likec4@1.62.0`, `@resvg/resvg-js@2.6.2`, `fontkit@3.1.1`,
`lucide-static` (version fixed in Task 2), installed into a cache with `npm ci --ignore-scripts`.

**Spec:** `docs/superpowers/specs/2026-12-19-zumen-diagrams-design.md` (approved 2026-12-19). Executors read both.

## Global Constraints

- Node 22 or later; below 22.24 print a warning and go on (exit code unchanged).
- No draw.io desktop, no browser, no network at run time except the first install. draw.io desktop is used only by a
  maintainer to refresh golden exports.
- Install: `npm ci --ignore-scripts` from `assets/package.json` and `assets/package-lock.json` into
  `<cache>/<first 12 hex of sha256(package-lock.json)>/`, `<cache>` = `ZUMEN_CACHE` or
  `path.join(os.homedir(), ".cache", "shuji", "zumen-diagrams")`; a `.complete` marker written only after npm succeeds.
- Draft folder `path.join(os.tmpdir(), "shuji", "zumen-diagrams", <name>)`; saved folder `diagrams/<name>/` at the
  nearest ancestor with `.git`, else `path.join(os.homedir(), "Downloads", "diagrams", <name>)`. `<name>` =
  `<system id>-c4` unless given. Nothing else is written outside these and the cache.
- Saved folder layout: `model/*.c4`, `map.md` (when the model came from a map of a codebase), `layout.json`, `<name>.drawio`, `views/<view-id>-{light,dark}.{svg,png}`.
- Exit codes: 0 clean; 1 check problems; 2 model wrong (validation error, unknown `--view`, no view of its own, layout
  failure or timeout naming the view); 3 environment (Node, npm, network, install); 4 LikeC4 version drift.
- Edits happen only in the model; the `.drawio` is regenerated and never read back.
- Fonts: `assets/fonts/*.woff2` byte-identical to `skills/bento-diagrams/assets/fonts/*.woff2`; TTF static 400 and 600
  of Instrument Sans and IBM Plex Mono from the upstream OFL releases.
- Tokens, as `light-dark(light,dark)`: page `#FFFFFF,#000000`; compartment `#F2F2F7,#1C1C1E`; card `#FFFFFF,#2C2C2E`;
  ink `#1D1D1F,#FFFFFF`; muted `#6E6E73,#98989F`; arrow `#AEAEB2,#8E8E93`; arrow label `#48484A,#D1D1D6`; loop yellow
  `#FFCC00,#FFD60A`. Kind colours: person indigo `#5856D6,#5E5CE6`; system, container, component blue
  `#007AFF,#0A84FF`; database teal `#30B0C7,#40C8E0`; queue purple `#AF52DE,#BF5AF2`; external grey
  `#8E8E93,#8E8E93`.
- Card: 240 wide; height `58 + 17 × (most description lines in the view, 1..3) + 12`, centred in LikeC4's 240 × 135
  box; tile 32 × 32 at (14, 14); title 14/600 at (56, 12); type line 11 muted at (56, 32); description 12 muted from
  (14, 58), at most 3 lines. Text is `html=0` with explicit line breaks.
- Words: title ≤ 22 characters, technology ≤ 20, description ≤ 60 (a warning past it; the 3-line wrap is the hard
  limit). No credit, watermark, buzzword or emoji: reuse `CREDIT` and `SLOP` from
  `skills/bento-diagrams/scripts/render.mjs:40-41` verbatim.
- Check thresholds (from bento's `render.mjs`): a line within 12 px of words it does not carry; two words closer than
  6 px on a row; a label needs a straight stretch of its width + 40.
- `SKILL.md` and `references/` hold instructions only (no name story); frontmatter `name` and `description` only;
  `SKILL.md` under 500 lines, ending with "When the skill is at fault" copied from a sibling skill.
- Test fixtures and eval fixtures are invented projects: no code or names from real projects. Two real projects, A and B,
  are used only in the scratchpad, never committed.
- Work on branch `zumen-diagrams`; commit at the end of each task; never push.

## Review Focus

1. Titles and descriptions with characters the fonts lack (CJK, emoji, rare symbols): the check names the missing
   characters; nothing renders as empty boxes silently. Test in Task 3 (`missingGlyphs`) and Task 6.
2. A corrupt or hand-edited `layout.json` (bad JSON, unknown version, an element id that no longer exists): ignored
   with a notice, as `--relayout all`, never a crash. Test in Task 10.
3. Model and output paths with spaces, non-ASCII letters and Windows separators, and a project with no `.git`: save
   lands in Downloads and the printed path is absolute. Test in Task 9.
4. A model whose only view is LikeC4's automatic `index`, or a `--view` that does not exist: exit 2 listing the views.
   Test in Task 11.
5. Words past their limits (a 90-character description, a 40-character technology): a check warning and a 3-line
   wrap with an ellipsis, never text outside the card. Test in Task 8.

---

## Phase 0: the gate

### Task 1: Layout stability spike (gate)

Throwaway work in the session scratchpad (`<scratch>/stability-spike/`), not in the repository. Inputs from the
2026-12-19 spike: `<scratch>/c4-proto/project-a/model/` (baseline), `.../edit-b/` (one container added), the
LikeC4 install at `<scratch>/c4-proto/tool/`, the renderer at `<scratch>/render-proto/drawio2svg.mjs`, the converter
`<scratch>/c4-proto/convert.mjs`. If the scratchpad was cleared, rebuild the model from project A's repository
(read only) as the spike's report in the spec describes.

- [ ] **Step 1: Baseline.** Load both models with `LikeC4.fromWorkspace` + `layoutedModel()`; for each view record
  node boxes and edge corner points (on-curve points every third from the first, collinear ones dropped). Confirm the
  spec's numbers: renaming moves 0 nodes; adding `docs` moves 9 of 17 in `containers`.
- [ ] **Step 2: Method A, merge.** Prototype `merge(saved, fresh)` as the spec's Layout stability section describes:
  saved nodes keep their boxes; each new node takes its fresh position relative to its closest saved neighbour
  (offset measured in the fresh layout); nodes overlapping it (with 40 px clearance) shift along the layout direction
  by the least distance that clears it, cascading only along that axis; compounds grow to hold their children; edges
  touching a new or shifted node are re-routed with a minimal orthogonal router (corners on a 10 px grid, 12 px
  clearance from boxes), others keep their points.
- [ ] **Step 3: Method B, constraints.** Re-lay the edited model with Graphviz fed the saved order: same-rank groups
  and each rank's saved left-to-right order (through LikeC4's `rank` predicates in a temporary copy of the views, or
  through the DOT LikeC4 generates, whichever the library exposes). Record moved nodes.
- [ ] **Step 4: Three edits, both methods.** (a) add `docs` + one relation (`edit-b`); (b) remove `httpServer`;
  (c) add an external system to the `context` view. Convert each result with the spike converter, render with
  `drawio2svg.mjs`, and run bento's `render.mjs --out <scratch dir>` only to count overlap-check problems.
- [ ] **Step 5: Report** (`<scratch>/stability-spike/report.md`): per method and edit, untouched nodes moved (> 1 px),
  new check problems against the baseline's own problems, PNG paths, run time. A method passes when, on all three
  edits, no untouched node moves except those overlapping the new node's place, and no new check problem appears.
- [ ] **Step 6: Gate.** The main session reads the report and the PNGs. One method passes: write its algorithm into
  Task 10's Step 3 (replace the placeholder sentence there) and go on. None passes: stop and bring the report to the
  user before any further task.

---

## Phase 1: skeleton and engine

### Task 2: Skill skeleton and pinned install

**Files:**
- Create: `skills/zumen-diagrams/{LICENSE,CHANGELOG.md}`, `assets/package.json`, `assets/package-lock.json`,
  `assets/fonts/` (4 WOFF2 copied from bento, 4 TTF from upstream, 2 OFL notices), `assets/spec.c4`
- Create: `skills/zumen-diagrams/scripts/lib/install.mjs`, `scripts/engine/deps.mjs`
- Test: `skills/zumen-diagrams/scripts/test/install.test.mjs`

**Interfaces:**
- Produces: `cacheRoot(env = process.env) -> string`; `lockHash(lockText: string) -> string` (12 hex);
  `ensureInstalled({ assetsDir, env, run = runNpm }) -> Promise<string>` returns the install root, throws
  `EnvError` (exit 3) with npm's last 20 lines; `checkNode(version = process.versions.node) -> { ok: boolean,
  warn: string | null }`; `loadDeps(root) -> Promise<{ LikeC4, fontkit, Resvg, lucideDir: string }>` in
  `engine/deps.mjs` via `createRequire(path.join(root, "package.json"))`; `Resvg` comes from `@resvg/resvg-js` and,
  when its platform binary fails to load, from `@resvg/resvg-wasm@2.6.2` (also pinned), initialised once.

- [ ] **Step 1: Pick `lucide-static`.** Use its latest release on the day; write the exact version into
  `assets/package.json` with the other three pins, run `npm install --package-lock-only` in `assets/`, commit both.
- [ ] **Step 2: Write the failing tests.** `lockHash` is stable and 12 hex; `cacheRoot({ ZUMEN_CACHE: "X" })` is `X`;
  `ensureInstalled` with a fake `run` that succeeds writes `.complete` and returns `<cache>/<hash>`; with a fake `run`
  that fails it throws `EnvError`, leaves no `.complete`, and a second call runs npm again; `checkNode("22.23.0")`
  gives `ok: true` and a warning naming 22.24; `checkNode("20.11.0")` gives `ok: false`; `loadDeps` with the native
  `@resvg/resvg-js` made to throw on load returns a `Resvg` from the WASM build that renders a one-rect SVG.
- [ ] **Step 3: Run** `node --test skills/zumen-diagrams/scripts/test/install.test.mjs`. Expected: failures (module
  missing).
- [ ] **Step 4: Implement** `install.mjs` and `deps.mjs`. `runNpm(dir)` spawns `npm ci --ignore-scripts --no-audit
  --no-fund` with `shell: true` on Windows; a half-made folder without `.complete` is deleted before npm runs.
- [ ] **Step 5: Run** the tests (pass), then one real `ensureInstalled` and `loadDeps` (expect several minutes the
  first time); `LikeC4.fromWorkspace` must resolve.
- [ ] **Step 6:** `spec.c4`: the specification of the spike's `model-small/spec.c4` (kinds person, softwareSystem,
  externalSystem, container, database, queue, component, with `style { size small; sizing fixed }`), plus
  `deploymentNode` kinds `environment` and `node`. Validate it with a two-element model.
- [ ] **Step 7: Commit** `zumen: skeleton and pinned install`.

### Task 3: Cells, `.drawio` I/O and font metrics

**Files:**
- Create: `scripts/engine/drawio.mjs`, `scripts/engine/metrics.mjs`
- Test: `scripts/test/drawio.test.mjs`, `scripts/test/metrics.test.mjs`

**Interfaces:**
- Produces (JSDoc typedefs in `drawio.mjs`): `Cell = { id, parent, kind: "vertex" | "edge", value: string, style:
  Record<string,string>, geo: { x, y, width, height, relative?: boolean, points?: [number, number][], offset?: [number,
  number] }, source?, target? }`; `Page = { id, name, cells: Cell[] }`; `writeDrawio(pages: Page[]) -> string`;
  `parseDrawio(xml: string) -> Page[]`; `styleString(style) -> string`; `parseStyle(s) -> Record<string,string>`.
- Produces: `loadFonts(assetsDir, fontkit) -> Fonts` (TTF faces `sans400`, `sans600`, `mono400`, `mono600`, and
  base64 WOFF2 for embedding); `createMetrics(fonts) -> { width(text, { size, bold = false, mono = false }) -> number,
  wrap(text, maxWidth, font) -> string[], missingGlyphs(text, font) -> string[] }`.

- [ ] **Step 1: Failing tests.** Round trip: `parseDrawio(writeDrawio(pages))` deep-equals `pages` for a page with
  a vertex, an edge with two points and a label offset, and a value holding `&`, `<` and a line break (`&#xa;`).
  `width("Backend", { size: 14, bold: true })` is within 0.5 of 56.94 (the spike's measurement). `wrap` of a
  70-character description at 212 px, 12 px, gives at most 3 lines, each measuring ≤ 212. `missingGlyphs("Arena 図面",
  { size: 12 })` returns `["図", "面"]`.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/drawio.test.mjs
  skills/zumen-diagrams/scripts/test/metrics.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** both modules. `width` uses fontkit `layout(text).advanceWidth × size / unitsPerEm`
  (kerning kept); `wrap` breaks at spaces and, past 3 lines, ends the third with `…`.
- [ ] **Step 4: Run** the tests. Expected: pass.
- [ ] **Step 5: Commit** `zumen engine: cells, drawio I/O, metrics`.

### Task 4: Renderer

**Files:**
- Create: `scripts/engine/render.mjs`
- Create: `scripts/test/golden/` (see Step 1), `scripts/test/render.test.mjs`

**Interfaces:**
- Consumes: `Page`, `Fonts`, `createMetrics` (Task 3), `Resvg` (Task 2).
- Produces: `SUBSET` (the allowed style keys and shapes, exported, also listed in `references/look.md` in Task 15);
  `renderPage(page: Page, { theme: "light" | "dark", fonts, mode: "svg" | "png", title, desc }) -> string` (an SVG;
  in `"png"` mode texts are glyph outlines and icons inline SVG, for resvg's speed); `pngFromSvg(svg, Resvg, scale = 2)
  -> Buffer`; `UnsupportedStyle` error with `.key` and `.cellId`.

- [ ] **Step 1: Golden fixtures.** Write an invented model (`scripts/test/fixtures/shop/`: a customer, a shop system
  with web app, API, worker, database, queue, and two external systems; a `context` and a `containers` view). Produce
  `golden/shop.drawio` with the spike converter (`<scratch>/c4-proto/convert.mjs --variant v2`), then, on a machine
  with draw.io desktop, its exports: `golden/shop-p<N>.drawio.svg` (draw.io SVG export, the geometry reference) and
  `golden/shop-p<N>-light.png` (draw.io PNG export at scale 2). Add bento's `showcase/roadmap.drawio` (no shapes
  outside the subset) with its exports the same way. Record the draw.io version in `golden/README.md`.
- [ ] **Step 2: Failing tests.** For each golden page: every `data-cell-id` box, text baseline and edge path in our
  light SVG is within 1.5 px of draw.io's; `pixelmatch` on the light PNG (threshold 0.1) differs on ≤ 0.2 % of
  pixels (`pixelmatch` and `pngjs` as devDependencies in `assets/package.json`); a cell styled `shape=cloud` throws
  `UnsupportedStyle` with `key: "shape"`; the SVG contains `<title>` and `<desc>` with the given strings; a dark SVG
  contains `#000000` as page fill and no `light-dark(`.
- [ ] **Step 3: Run** `node --test skills/zumen-diagrams/scripts/test/render.test.mjs`. Expected: failures.
- [ ] **Step 4: Implement** `render.mjs` by porting `<scratch>/render-proto/drawio2svg.mjs`, keeping its fitted rules
  (spec, Rendering without a browser: arrow tip 1.12 × strokeWidth short of the pin; arrow length endSize +
  strokeWidth; corner radius arcSize/2 clipped per side; first baseline centre + fontSize/2 − 1; line height
  round(1.2 × fontSize); label box per the spike) and adding nested cells (child geometry relative to its parent) and
  edge label offsets (`geo.offset`). Any style key or shape outside `SUBSET` throws.
- [ ] **Step 5: Run** the tests. Expected: pass. Time `renderPage` + `pngFromSvg` on the shop container page: under
  0.5 s warm; print it.
- [ ] **Step 6: Commit** `zumen engine: renderer with golden draw.io tests`.

### Task 5: Finishing pass and checks

**Files:**
- Create: `scripts/engine/finish.mjs`, `scripts/engine/check.mjs`
- Test: `scripts/test/check.test.mjs`

**Interfaces:**
- Consumes: `Page`, `createMetrics`.
- Produces: `finishPage(page, metrics) -> void` (sizes every filled edge label: width ⌈max line width⌉ + 16, height
  fontSize + 2 + (lines − 1) × ⌈1.2 × fontSize⌉, `overflow=fill`; adds the soft shadow style bento's `render.mjs`
  adds); `checkPage(page, metrics, { kinds, legendKinds }) -> string[]`, each problem a sentence naming the cells as
  bento's `render.mjs` does.

- [ ] **Step 1: Failing tests,** each on a small synthetic page: two cards overlapping → one problem naming both;
  an edge passing 8 px from a label it does not carry → "passes 8 px from … keep 12 px"; two words 4 px apart on a
  row → "keep 6 px"; a description wider than its card → named; a value containing "made with Claude" → credit
  problem; "seamless" → buzzword problem; an edge label still reading `[...]` → named; a legend missing a kind the
  page uses → named; a clean page → `[]`. `finishPage` on an edge labelled "Uses\n[HTTPS]" at 11 px sets width
  `ceil(width("[HTTPS]")) + 16` and height 26.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/check.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** both modules, porting the rules and messages of bento's `render.mjs` checks from browser
  geometry to cell geometry (text boxes from `metrics.width`, edge segments from the cells' pinned points).
- [ ] **Step 4: Run** the tests. Expected: pass.
- [ ] **Step 5: Commit** `zumen engine: finishing pass and checks`.

### Task 6: Router and label placement

**Files:**
- Create: `scripts/engine/router.mjs`, `scripts/engine/labels.mjs`
- Test: `scripts/test/router.test.mjs`

**Interfaces:**
- Produces: `route(start: { x, y, side }, end: { x, y, side }, obstacles: { x, y, w, h }[], { clearance = 12,
  stub = 20, grid = 10, lines = [], labels = [] } = {}) -> [number, number][] | null` (the corner points, ends
  excluded; fewest crossings of `lines` (other routes' polylines) first, then fewest bends, then shortest; never
  within 12 px of a box in `labels`); `placeLabels(page, metrics) -> string[]` (moves each edge label along its route to the first
  straight stretch of label width + 40 that keeps 12 px from other lines and words and stays off compartment edges;
  tries both sides of a parallel bundle; returns a problem per label it cannot place, naming the edge and the reason).

- [ ] **Step 1: Failing tests:** a straight route when nothing is in the way (no corners); one obstacle between two
  boxes → a route that clears it by ≥ 12 px with ≤ 2 bends; boxed in on all sides → `null`; a vertical line in
  `lines` that a 2-bend detour can avoid → a route that does not cross it; the same line spanning the whole page →
  a route that crosses it exactly once; a label box in the direct path → a route ≥ 12 px from it; three parallel edges
  leaving one card → labels at least 12 px apart; an edge too short for its label → one problem naming it; a label
  of characters the fonts lack → problem naming the characters (from `missingGlyphs`).
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/router.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement.** `route`: A* on the grid, cost = crossings × 10000 + bends × 6 + length / grid, after
  the spike's router (`.superpowers/sdd/2026-12-19-zumen-diagrams/spike/merge.mjs` (gitignored copy)), which only penalised crossings; `placeLabels` walks each edge's segments
  longest-first.
- [ ] **Step 4: Run** the tests. Expected: pass.
- [ ] **Step 5: Commit** `zumen engine: router and label placement`.

---

## Phase 2: zumen core

### Task 7: Loading and normalizing the model

**Files:**
- Create: `scripts/lib/likec4.mjs`
- Create: `scripts/test/fixtures/shop/` (from Task 4) and `scripts/test/fixtures/shop.views.json` (golden)
- Test: `scripts/test/likec4.test.mjs`

**Interfaces:**
- Consumes: `loadDeps` (Task 2).
- Produces: `loadViews(modelDir, deps) -> Promise<{ errors: { message, file, line }[], views: View[] }>`;
  `normalize(raw) -> View`; `DriftError` with `.key` (exit 4). `View = { id, title, type: "element" | "dynamic" |
  "deployment", variant: "diagram" | "sequence", viewOf: string | null, nodes: Node[], edges: Edge[], flow:
  FlowItem[] | null, actors: string[] | null }`; `Node = { id, parent: string | null, kind, title, technology:
  string | null, description: string | null, x, y, w, h, compound: boolean, icon: string | null, style: { color?,
  border?, opacity? } }`; `Edge = { id, source, target, label: string | null, technology: string | null, relations:
  { title, technology }[], points: [number, number][], style: { color?, line? } }` where `points` is the orthogonal
  polyline from the source box's side to the target box's side, corners only; `FlowItem = string | { type: "loop" |
  "opt" | "alt" | "when" | "par", title: string | null, flow: FlowItem[] }`.

- [ ] **Step 1: Failing tests:** `loadViews` on `fixtures/shop` gives views `context` and `containers` (no `index`),
  deep-equal to `shop.views.json`; a model with a syntax error gives one error with its file name and line;
  `normalize` of a raw view missing `nodes[0].width` throws `DriftError` with `key: "nodes[].width"`; merged `[...]`
  labels come out as the relations' titles joined by ", " with technologies listed in `relations`.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/likec4.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement.** Bezier to corners: on-curve points (every third from the first), collinear ones dropped.
  The glyph is read from the element's `icon` if LikeC4 accepts a `lucide:` name there, else from a metadata key
  `glyph`; whichever Task 1's spike or this step's trial shows working, documented in `references/likec4.md` later.
- [ ] **Step 4: Run** the tests. Expected: pass; write `shop.views.json` from the first passing run and review it.
- [ ] **Step 5: Commit** `zumen: load and normalize LikeC4 views`.

### Task 8: Converting element views to cells

**Files:**
- Create: `scripts/lib/convert.mjs`, `scripts/lib/icons.mjs`
- Test: `scripts/test/convert.test.mjs`

**Interfaces:**
- Consumes: `View` (Task 7), `Page`/`Cell` (Task 3), `createMetrics`, `placeLabels` (Task 6), `finishPage` (Task 5).
- Produces: `viewToPage(view, { metrics, icons }) -> Page`; `iconSvg(name, lucideDir) -> string` (throws on an
  unknown name, listing three close names); `KIND_STYLE` (kind → colour, default glyph, type-line word).

- [ ] **Step 1: Failing tests** on the shop fixture's `containers` view: every card is 240 wide and
  `58 + 17 × L + 12` high with `L` the view's most description lines; each card's tile, title, type line and
  description sit at the Global Constraints offsets; the database card's tile is teal and the externals' grey; the
  system boundary is a compartment headed `SHOP · SOFTWARE SYSTEM`; the eyebrow reads `C4 · CONTAINERS` (and
  `C4 · SYSTEM CONTEXT` on the `context` view, `C4 · COMPONENTS` on a component view); every edge
  has pinned exit and entry (`exitX/Y`, `entryX/Y` between 0.15 and 0.85 along the side) and its corners as points;
  the legend lists exactly the kinds present plus `Relationship [technology]`; an element with `color: amber` gets
  the bento amber tokens; a relation with `line: dashed` is dashed; a 90-character description wraps to 3 lines
  ending in `…` and the page's check reports the length warning.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/convert.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** by porting `<scratch>/c4-proto/convert.mjs` (V2 variant) onto `View` and `Cell`, then
  `placeLabels` and `finishPage`. Icons inline from `lucide-static` in process.
- [ ] **Step 4: Run** the tests. Expected: pass.
- [ ] **Step 5: Commit** `zumen: convert element views`.

### Task 9: Output folder and save

**Files:**
- Create: `scripts/lib/output.mjs`
- Test: `scripts/test/output.test.mjs`

**Interfaces:**
- Produces: `draftDir(name, env) -> string`; `projectRoot(cwd) -> string | null`; `savedDir(name, cwd, env) ->
  string`; `resolveOut({ out, name, cwd, env }) -> string` (explicit `--out`, else an existing `savedDir`, else
  `draftDir`); `save(draft, { name, cwd, env, force = false }) -> string` (moves, refuses a folder whose
  `model/` differs unless `force`, deletes the draft, returns the absolute final path).

- [ ] **Step 1: Failing tests** in a temp sandbox with `HOME`/`USERPROFILE` and `TMPDIR`/`TEMP` pointed inside it:
  in a folder with `.git` two levels up, `savedDir` is `<root>/diagrams/<name>`; with no `.git`, it is
  `<home>/Downloads/diagrams/<name>`; `save` moves the draft and the draft is gone; a second `save` of a different
  model throws without `force` and replaces with it; paths with spaces and `é` work; `resolveOut` prefers an existing
  saved folder.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/output.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** with `fs.cpSync` + `fs.rmSync` (rename fails across drives on Windows).
- [ ] **Step 4: Run** the tests. Expected: pass.
- [ ] **Step 5: Commit** `zumen: output folder and save`.

### Task 10: Layout stability

**Files:**
- Create: `scripts/lib/stability.mjs`
- Test: `scripts/test/stability.test.mjs`, `scripts/test/fixtures/shop-plus/` (shop + one container + one relation),
  `scripts/test/fixtures/shop-minus/` (shop − the worker)

**Interfaces:**
- Consumes: `View`, `Edge` (Task 7), `route` (Task 6).
- Produces: `LAYOUT_VERSION = 1`; `readLayout(dir) -> { views: Record<string, SavedView>, notice: string | null }`;
  `writeLayout(dir, views: Record<string, SavedView>)`; `snapshot(view) -> SavedView` with `SavedView = { nodes:
  Record<id, { x, y, w, h }>, edges: Record<"<source>-><target>#<n>", { points }> }`; `mergeView(view, saved) ->
  { view, moved: { id, reason: "added" | "shifted" }[] }`. Sequence views are not merged.

- [ ] **Step 1: Failing tests:** merging `shop` with its own snapshot changes nothing; `shop-plus` merged with
  `shop`'s snapshot keeps every shop node's `x, y` within 1 px except those `moved` lists as `shifted`, and `moved`
  holds the new container as `added`; `shop-minus` drops the worker and its edges, and nothing else moves;
  `readLayout` on invalid JSON, on `version: 99` and on a missing file returns empty views and a notice; a renamed id
  shows as one `added` (the old one dropped); a container added to a full row of `shop` lands in a free place on
  another row with `moved` holding only it; the merged `shop-plus` page, converted, has no more check problems than
  `shop`'s.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/stability.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** the merge that passed Task 1's gate (spike code: `.superpowers/sdd/2026-12-19-zumen-diagrams/spike/merge.mjs` (gitignored copy),
  report: `.superpowers/sdd/2026-12-19-zumen-diagrams/task-1-report.md`), per view:
  1. Nodes in both `view` and `saved` keep the saved box. Rank axis: y for `TopBottom`/`BottomTop`, x otherwise;
     the cross axis is the other one.
  2. Each new leaf, in model order: candidates are, for each of the 6 saved leaves of the same parent closest to it
     in the fresh layout, `saved(anchor) + (fresh(new) − fresh(anchor))`, plus each of those slid along the cross
     axis (10 px steps, ±800 px) onto every rank line the parent's saved children use. A conflict is a placed box of
     the same parent within 40 px (or, when the parent would have to grow, a sibling of the parent within 40 px).
     Score = conflicts × 1e6 + slide distance + anchor distance; take the lowest. A new compound places the same
     way, with its children at their fresh offsets inside it.
  3. If the chosen place still conflicts, push each blocker across the rank, away from the new box (direction by
     centre order), by the least distance leaving 40 px, with its subtree; pushed boxes push in turn until stable.
     Then grow every compound, deepest first, to hold its children with the padding it had in the fresh layout;
     compounds never shrink. Pushed nodes, and nodes moved by a growing compound, are `moved` as `shifted`.
  4. Removed nodes and their edges disappear; their place stays empty.
  5. Edges: keep the saved points (and label position) when both ends kept their boxes and the saved route stays
     12 px clear of every new or shifted box; otherwise `route()` (Task 6) with every card but the two ends as
     obstacles, the kept routes as `lines` and the kept labels as `labels`, between ports at 25, 50 and 75 % of the
     three sides that do not face away from the other end, the cheapest pair kept; then `placeLabels` on the page.
  Edge keys are `<source>-><target>#<n>`, `n` counting the relations between the same pair in model order.
- [ ] **Step 4: Run** the tests. Expected: pass.
- [ ] **Step 5: Commit** `zumen: layout stability`.

### Task 11: The run

**Files:**
- Create: `scripts/zumen.mjs`
- Test: `scripts/test/run.test.mjs`

**Interfaces:**
- Consumes: everything above.
- Produces the CLI: `node scripts/zumen.mjs <model folder> [--out <dir>] [--name <name>] [--view <id>] [--relayout
  <view-id>|all] [--save [--force]]` and `node scripts/zumen.mjs --install`. Prints per view: problems, moved
  elements with reasons, the PNG paths; at the end the output folder and the run time. Exit codes per Global
  Constraints.

- [ ] **Step 1: Failing tests** (spawn the CLI on fixtures, sandboxed `HOME` and `TMP`): `shop` → exit 0, the draft
  holds `model/`, `layout.json`, `shop-c4.drawio` with 2 pages, and 8 files in `views/`; a broken model → exit 2 with
  file and line; `--view nope` → exit 2 listing `context, containers`; a model with only the automatic `index` view →
  exit 2 "no view of its own"; `ZUMEN_CACHE` pointing at an unwritable path → exit 3; a page with an injected
  overlap → exit 1; `--save` → the folder under the sandbox's Downloads and the draft gone; running `shop-plus`
  against the saved folder reports the added container and writes in place; `--relayout containers` on it takes the
  fresh layout for that view only (the `context` view's positions unchanged); after all runs, the sandbox's temp holds
  nothing but the cache.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/run.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** the pipeline of the spec's "The run": check Node, ensure install, load, merge, convert,
  write `.drawio`, render both themes per page (SVG title = view title, desc = a sentence naming the elements),
  check, write `layout.json`, save when asked. The model folder is copied into `<out>/model/` when it lives outside
  the output folder and is not an existing project model (the spec's Where the files go).
- [ ] **Step 4: Run** the tests. Expected: pass. Then the whole suite: `node --test skills/zumen-diagrams/scripts/test/`.
- [ ] **Step 5: Commit** `zumen: the run`.

### Task 12: Real projects (scratchpad only)

- [ ] **Step 1:** Run zumen on project A's model and project B's (`<scratch>/c4-proto/`), outputs in the
  scratchpad. Record wall time per run.
- [ ] **Step 2:** The main session reads every light and dark PNG. Each view must be clean; the container view of
  project A may be split into clean views by the model's knobs and `include` predicates, as the spec allows.
  Converter or label defects found here go back into Tasks 6 or 8 as new tests first, then fixes.
- [ ] **Step 3:** Stability on a real model: add a container to project A as in the spike; report moved elements.
- [ ] **Step 4:** Show the user the PNGs; their approval of the look is part of done. Commit only fixes (no real
  project content).

---

## Phase 3: focus and other views

### Task 13: Dynamic views

**Files:**
- Modify: `scripts/lib/convert.mjs` (add `sequenceToPage`, numbering in `viewToPage` for dynamic diagrams)
- Create: `scripts/test/fixtures/shop/dynamic.c4` (checkout: a loop over items, an alt for card or invoice, an opt
  for a coupon)
- Test: `scripts/test/sequence.test.mjs`

**Interfaces:**
- Consumes: `View.flow`, `View.actors` (Task 7).
- Produces: `sequenceToPage(view, { metrics, icons }) -> Page`.

- [ ] **Step 1: Failing tests:** actor header cards 230 wide on a 270 px pitch, in `actors` order; dashed grey
  lifelines; one row of 52 px per step; arrow labels `"<n>. <label> [<technology>]"` numbered by walking `flow` in
  order; the loop frame dashed in loop yellow with `LOOP` and `[<title>]`; alt and opt frames dashed grey with a
  dashed divider between `when` branches; an arrow crossing a lifeline has `jumpStyle=arc` (add it to `SUBSET`); the
  page's check is clean; a dynamic view with `variant diagram` keeps cards and numbers its edge labels the same way.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/sequence.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** by porting `<scratch>/c4-proto/project-a/focus/convert-focus.mjs`'s `seqPage`.
- [ ] **Step 4: Run** the tests, then the agent-loop views of project A in the scratchpad (clean, PNGs read).
- [ ] **Step 5: Commit** `zumen: dynamic views as sequence and diagram`.

### Task 14: Deployment views

**Files:**
- Modify: `scripts/lib/convert.mjs`
- Create: `scripts/test/fixtures/shop/deployment.c4` (production environment, a cluster node, two app nodes, a
  managed database node)
- Test: `scripts/test/deployment.test.mjs`

- [ ] **Step 1: Failing tests:** environments and nodes become nested compartments (outer filled, inner outlined,
  dashed when the node is logical), headed `NAME · <KIND>`; deployed containers are cards inside them; eyebrow
  `C4 · DEPLOYMENT`; the check is clean; stability merge keeps positions when a node is added.
- [ ] **Step 2: Run** `node --test skills/zumen-diagrams/scripts/test/deployment.test.mjs`. Expected: failures.
- [ ] **Step 3: Implement** within bento's nested-containers rules (`references/drawio.md`, "Nested containers").
- [ ] **Step 4: Run** the tests. Expected: pass.
- [ ] **Step 5: Commit** `zumen: deployment views`.
- [ ] **Step 6: Cloud icons, on request (failing tests first):** a fixture copy of `deployment.c4` with
  `icon aws:lambda`, `icon aws:rds` and `icon azure:app-services` on elements. The card's tile is the official icon
  (an embedded SVG image cell, no glyph, no kind-coloured tile), the rest of the card unchanged; the same page without
  icons is identical to Step 1's; an unknown name (`icon aws:nope`) gives the problem `unknown icon "aws:nope"`. The
  SVG comes from `@likec4/icons/<set>/<name>.js` in the cache: the module is a React component, so evaluate it with a
  tiny `react/jsx-runtime` stand-in that builds the SVG string (no React dependency). Gradient and clip ids are made
  unique per card. No icon file is committed; the fixture only names them. Commit `zumen: cloud provider icons on
  request`.


---

## Phase 4: the skill's text, evaluations and the repository

### Task 15: SKILL.md and references

**Files:**
- Create: `skills/zumen-diagrams/SKILL.md`, `references/likec4.md`, `references/look.md`, `references/views.md`,
  `references/mapping.md`

- [ ] **Step 1:** Load `superpowers:writing-skills` and `mattpocock-skills:writing-for-agents`, then write `SKILL.md`
  with the rules on top: the process (first the intent, and for a whole codebase the map in `map.md` and the
  checkpoint, as the spec's "Before drawing" says; run `--install` once with a long timeout or in the background,
  find or write the model from the map, run, read the PNGs, fix the model, split a view still unclean after three rounds, show the light PNG,
  save on approval or at the end), which views (standard; focus; shaping in words), edits only in the model, the
  output folder in its own words, words limits, the checklist, and "When the skill is at fault" copied from
  `skills/sumi-diagrams/SKILL.md` with the name changed. The description routes: C4 here; Mermaid C4 text to
  sumi-diagrams; architecture not framed as C4 to bento-diagrams. No name story.
- [ ] **Step 2:** `likec4.md`: the DSL subset, predicates, dynamic views with `loop`/`alt`/`opt`/`par` and `variant`,
  the gotchas of the spec, how a glyph is stored (Task 7). `look.md`: tokens, card, boundaries, arrows, sequence,
  legend, the honoured style keys, and `SUBSET` as a list. `views.md`: per C4 level and per kind of focus, what to
  include, element limits, layout knobs, when to split. `mapping.md`:
  - where to look per stack (manifests, Dockerfiles, compose, Kubernetes, Terraform, entry points, configuration and
    environment variables);
  - what makes a container, a data store, a queue or an external system, and what stays a library;
  - `map.md`'s format (grouped by C4 kind, one line per element with its evidence file);
  - how to split the mapping across subagents in a large repository;
  - the checkpoint message.
- [ ] **Step 3:** Check: `SKILL.md` under 500 lines; every reference linked from `SKILL.md` with when to read it;
  frontmatter `name: zumen-diagrams` and `description` (≤ 1024 characters, third person, main use first).
- [ ] **Step 4: Commit** `zumen: SKILL.md and references`.

### Task 16: Evaluations and samples

**Files:**
- Create: `skills/zumen-diagrams/evals/evals.json`, `evals/fixtures/<project>/` (invented), `samples/`

- [ ] **Step 1:** Write the spec's eleven cases with prompts, expected output and assertions, and the trigger and
  non-trigger queries. Fixtures: a compose project (backend, frontend, database, two externals), one with a retry
  loop (case 3), one with Kubernetes manifests (case 6), one with about 25 elements (case 7).
- [ ] **Step 2:** Run every case with a fresh agent that reads only the skill, outputs in
  `eval-results/zumen-diagrams/round-1/<case>/`. The main session reads every PNG and the transcripts; record
  failures, fix the skill or the code (tests first), and run a new round until all cases pass with clean checks.
- [ ] **Step 3:** Pick the samples from the last round (context, containers, a focused component view, a sequence,
  a deployment), light and dark PNG, into `samples/`; `SKILL.md` points at them.
- [ ] **Step 4: Commit** `zumen: evaluations and samples`.

### Task 17: README, showcase and repository changes

**Files:**
- Create: `skills/zumen-diagrams/README.md`, `showcase/`
- Modify: `README.md` (root table), `.claude-plugin/marketplace.json`, `CITATION.cff`, `AGENTS.md` (font comparison
  in Before finishing), `skills/bento-diagrams/SKILL.md` and `skills/sumi-diagrams/SKILL.md` descriptions (route C4
  to zumen) with a line in each CHANGELOG, `skills/zumen-diagrams/CHANGELOG.md`

- [ ] **Step 1:** README in the siblings' layout and voice: what it draws, the pictures, the name's meaning, how it
  works, the output folder, credits (LikeC4 MIT, fonts OFL with the TTFs' source, Lucide ISC). Showcase pictures
  rendered by the skill, diagram only (no title or legend added around them).
- [ ] **Step 2:** Repository files per the spec's "Repository changes in the same change". If `output-folder` has
  merged into `main`, rebase `zumen-diagrams` on it first.
- [ ] **Step 3:** Before finishing: `claude plugin validate .`; `for f in skills/*/LICENSE; do cmp -s LICENSE "$f" ||
  echo "$f differs"; done`; `for f in skills/bento-diagrams/assets/fonts/*.woff2; do cmp -s "$f"
  "skills/zumen-diagrams/assets/fonts/$(basename "$f")" || echo "$f differs"; done`; `node --test
  skills/zumen-diagrams/scripts/test/`; `git diff --check`. Expected: no output from the comparisons, all tests
  pass, validate succeeds.
- [ ] **Step 4: Commit** `zumen-diagrams: README, showcase and repository changes`. Then a whole-branch review
  before the pull request, which opens only on the user's word.
