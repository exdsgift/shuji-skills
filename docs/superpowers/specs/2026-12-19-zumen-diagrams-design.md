# zumen-diagrams: design

Date: 2026-12-19. Status: draft 2, after the spike on a real AI repository; for review before the implementation plan.

## Intent

The user needs C4 diagrams of real projects. Both diagram skills in this repository draw C4 badly:

- bento-diagrams has no layout engine. The agent writes every draw.io cell at absolute coordinates on a hand grid
  ([references/drawio.md](../../../skills/bento-diagrams/references/drawio.md)), and the skill knows no C4 notation
  (element type and technology, person, system boundary, technology on a relationship). A C4 view, whose arrangement
  follows its relationships, is where hand placement fails. Its render loop costs about 23 s a run, almost all of it
  starting draw.io desktop once and headless Chrome four times.
- sumi-diagrams draws Mermaid C4 through Pele, which places elements in source order, four to a row, with no graph
  layout.

zumen-diagrams draws C4 views in bento's look on LikeC4's engine. The architecture is a LikeC4 model kept in the
project; LikeC4 parses it and lays out each view with Graphviz; a script of ours dresses the laid-out view in the bento
style, writes the `.drawio`, and renders its previews itself. No generative image model is involved, and no third-party
application runs in the loop: no draw.io desktop, no browser.

The skill works for a coding agent in a chat or a terminal: the agent shows the picture in the conversation, the user
reacts, and the approved diagram is saved as one folder the user can open, with every file needed to change it later.
A later change is a small edit to the model, and regenerating keeps everything the edit did not touch where it was.

Success: the reader accepts the context and container views of a real work project at first sight (correct C4
notation, nothing overlapping, every label readable, both themes right); a request with a focus ("the agent loop")
gets views about that focus; and a later edit to the model is regenerated in seconds without the picture moving
around.

## Goals

- C4 views from one model: system context, container, component, dynamic (as a diagram or as a sequence) and
  deployment. A standard set by default, and views shaped by what the user asks to focus on (see
  [Views](#views-the-standard-and-the-focus)).
- The source of truth is a LikeC4 model (`.c4` files). The agent writes it from the project (code, deployment and
  infrastructure files, docs) and from what the user says, and on later runs updates the existing model in place.
- The diagram output standard shared by the diagram skills (see [Where the files go](#where-the-files-go)): a draft
  folder while working, the light PNG shown in the chat, then one folder saved in the project or in Downloads.
- Edits happen in the model only. Regenerating keeps every element and route the edit did not touch where it was
  (see [Layout stability](#layout-stability)).
- The bento look in its "V2" variant (see [Look](#look)).
- A fast loop: after the first install, one run (validate, lay out, convert, render, check) of a two-view model takes
  a few seconds. The spike measured about 5 s against about 68 s for the same views through draw.io desktop and
  Chrome.
- Deterministic output: with the same pins (LikeC4, resvg, the fonts, the icons), the same model and layout file give
  the same files.
- Windows, macOS and Linux, like the sibling skills; dependencies come from npm only (JavaScript, WASM, or a prebuilt
  binary npm picks per platform), nothing is compiled.

## Non-goals (first version)

- Edits made in draw.io carried back into the model. The `.drawio` is generated; a person changes the model, or asks
  the agent to. (Decided with the user; it may come later for positions only.)
- Scanning code with scripts. LikeC4's `code-to-likec4` skill scans imports at file and module level, which yields
  components, not containers or context. The agent writes every element from reading the project.
- Product logos on tiles (see [Look](#look)).

## Anti-goals

- A picture that reads as generated: a credit or watermark, buzzwords, emoji, invented facts. bento's "No AI
  watermark, no AI slop" rules apply in full.
- A model that drifts from the project: invented containers, versions, numbers or relations.
- A `.drawio` that needs hand fixing before it can be shown.
- A third-party application in the loop (draw.io desktop, a browser), or a dependency beyond Node and npm.
- Files left behind outside the diagram's folder and the skill's cache.
- A regenerated view that moves elements the edit did not touch.

## Decisions taken with the user

| Question | Decision |
| --- | --- |
| Source of the diagrams | A LikeC4 `.c4` model kept with the diagram in the project; the views are generated from it |
| Who writes the model | The agent, from the project and the user's words; an existing model is updated in place |
| Which views | A plain "C4 diagrams" request gives context and container. A request with a focus gets views about the focus (a component view scoped to it, a dynamic view of its behaviour), with the model deepened only there. Wording such as "hide the externals" or "left to right" shapes a view. Deployment when infrastructure files exist or on request |
| Hand edits | Only in the model. The `.drawio` is generated; draw.io edits are lost on regeneration |
| Stability | Regenerating keeps what an edit did not touch where it was |
| Deliverables | One folder: the model, the `.drawio` (a page per view), and per view light and dark SVG and PNG; compact density by default |
| Where it goes | Drafted in a temporary folder, the light PNG shown in the chat; saved on approval (or at the end of an unattended run) as `diagrams/<name>/` at the project root, or `~/Downloads/diagrams/<name>/` outside a project; the draft deleted |
| Rendering | No draw.io desktop and no browser: our renderer draws the `.drawio` itself, matching draw.io; draw.io is only the reference in the skill's own tests |
| Look | V2: colour by C4 element kind, external systems with a grey tile on a normal card, a three-line C4 card |
| Instructions | `SKILL.md` and `references/` hold instructions only; the name's meaning and the story go in the README |
| Name | `zumen-diagrams` |

## Approaches

1. **LikeC4 as the engine, our converter and renderer for the look (chosen).** LikeC4 parses the `.c4`, computes each
   view (which elements and relations it holds, relations rolled up to visible ancestors) and lays it out with
   Graphviz `dot` compiled to WASM. Our code turns the laid-out views into a bento `.drawio`, renders it, and checks
   it. The spike ran it end to end on two real projects, A and B.
2. **Our own engine on Graphviz WASM, with a model format of the skill's own.** Lighter, but it rewrites what LikeC4
   already does (DOT building, node sizing, view computation, dynamic views and their sequence layout), and the `.c4`
   model needs LikeC4's parser anyway. Ruled out.
3. **LikeC4's own `likec4 export drawio`, restyled.** It draws plain rounded rectangles with no icon tile and no type
   line, and its edge labels came out nearly unreadable in the prototype. Restyling its XML afterwards is brittle.
   Ruled out.

Rust was considered for speed and set aside: there is no mature pure-Rust layout for compound graphs, a binary per
platform is a distribution burden for a skill folder, and the spike showed the time going into starting Electron and
Chrome, not into computing. In one Node process, text metrics and PNGs take milliseconds.

## How it works

### Before drawing: what the user wants, and a map of the codebase

The agent writes no model until it knows what the picture is for. (The user's request, 2026-12-19.)

- **Intent.** From the request and the conversation the agent settles five things:
  - who will read the diagram (a manager, a new engineer, operations);
  - the question it answers;
  - the scope (the whole system, one container, one flow);
  - the views that answer it;
  - what to stress and what to leave out.

  It asks only about what the request leaves open and what would change the picture. It asks one question at a time,
  each with its recommended answer. With nobody to ask (a scheduled run, an evaluation), it states its assumptions in
  the reply and goes on.
- **A map of the codebase.** When the request covers a whole codebase, or a repository with no LikeC4 model, the agent
  maps it before writing the model. The map covers, each with the file that shows it:
  - the deployable units and their technology (manifests, Dockerfiles, compose, Kubernetes, Terraform, entry points);
  - the data stores and queues;
  - the external services (configuration, environment variables, client libraries);
  - the people and other systems that use it;
  - the relations among them.

  Libraries and internal modules stay out unless a focus needs them. The map goes into `map.md` in the draft folder:
  elements grouped by C4 kind, one line each with its evidence. The model is then written from the map. In a large
  repository the agent may map the top-level areas in parallel when it can run subagents.
- **The checkpoint.** For a whole codebase, the agent shows a short summary of the map and the views it will make, with
  what each shows and leaves out. It waits for the user's yes or corrections before writing the model. A request whose
  intent and scope are already clear goes straight on.
- **Keeping the map.** `map.md` is saved with the diagram and updated on later edits, so the next change starts from it
  instead of from a new reading of the code.

### Views: the standard and the focus

- **No focus named.** Context and container views. Deployment too when the project has infrastructure files
  (compose, Kubernetes, Terraform). The model holds what those views need and no more.
- **A focus named** ("concentrate on the agent loop"). The agent deepens the model only where the focus lies: the
  components of the container that holds it, and the relations among them. Then it makes the views that answer the
  focus: a component view scoped to it, keeping only the elements the focus touches (`include` / `exclude`
  predicates), and a dynamic view of its behaviour, with numbered steps and `loop`, `alt`, `opt` and `parallel` blocks,
  drawn as a sequence when the order matters and as a diagram when the paths do. A context view stays for orientation
  unless the user says otherwise. Each focused view's title names the focus ("Project A: the agent loop").
- **Shaping a view in words.** "Hide the external systems", "only what talks to the database", "left to right", "make
  the queue stand out" become a few lines of the view (predicates, `autoLayout` direction, a `with { }` style
  override), never an edit of the `.drawio`. The converter honours a small set of LikeC4 style keys, mapped onto the
  bento palette so the look holds: an element's `color` (one of the palette's colours, which makes it stand out from
  the colour by kind), and a boundary's `border dashed` (a dashed outline for a logical grouping); a relation's `line`
  (solid, dashed, dotted). Opacity, a card's border, a relation's colour and shapes are ignored: every element stays a
  card. (My call.)
- The spike did this on project A: components added inside the CLI, a scoped component view "the agent loop",
  and a dynamic view "one iteration" as a sequence with a LOOP frame around ask-model, run-tools, record-results, an
  ALT between shell tools and the CAD desk, and an OPT for the result review. Both came out readable.

### Where the files go

While the agent drafts, everything lives in a draft folder, `<OS temp>/shuji/zumen-diagrams/<name>/`; the agent shows
the light PNG of each view in the chat (attached, or its absolute path when the interface shows no images). On the
user's approval, or at the end of a run with nobody to ask, `--save` moves the folder to `diagrams/<name>/` at the
project root (found by walking up to `.git`), or to `~/Downloads/diagrams/<name>/` outside a project, refusing to
replace another diagram's folder without `--force`, and deletes the draft. A saved diagram is later edited in place:
when `--out` is absent, the run writes into the existing `diagrams/<name>/` if there is one, and otherwise into the
draft folder, and a run in place needs no `--save`. `<name>` is the system's id followed by `-c4` (for example
`<system>-c4`) unless the user names it. Paths are built from `os.homedir()` and `os.tmpdir()`, so they hold on
Windows. (My calls.)

```
diagrams/<name>/
  model/            spec.c4, model.c4, views.c4 (and deployment.c4): the source
  map.md            the map of the codebase the model was written from, when there is one (see Before drawing)
  layout.json       the last positions of every element and route, per view (see Layout stability)
  <name>.drawio     one page per view, generated
  views/            <view-id>-light.png, <view-id>-dark.png, <view-id>-light.svg, <view-id>-dark.svg
```

A project that already has a LikeC4 model elsewhere keeps it there; the skill finds it by its `.c4` files or its
LikeC4 config, edits it in place, and writes only the generated files and `layout.json` into `diagrams/<name>/`. The
pinned packages and the icon set live in `~/.cache/shuji/zumen-diagrams/` (`ZUMEN_CACHE` moves it). Nothing else is
written anywhere.

### The run

`node scripts/zumen.mjs <model folder> [--out <folder>] [--view <id>] [--relayout <view-id>|all] [--save [--force]]`,
and `node scripts/zumen.mjs --install` for the first install alone.

1. Check Node: 22 or later, with a warning below the 22.24 that `likec4@1.62.0` asks for (it ran on 22.23).
2. Install the pinned packages on first use into `~/.cache/shuji/zumen-diagrams/<pins>/` with
   `npm install --ignore-scripts` (tested in the spike: `@resvg/resvg-js` installs its prebuilt binary that way in
   about 9 s), writing a marker file only when npm finishes, so a half-finished install is redone rather than trusted.
   Pins, exact: `likec4@1.62.0`, `@resvg/resvg-js@2.6.2`, `fontkit@3.1.1` (the spike's versions) and a
   `lucide-static` version chosen in the first spike; the skill ships their `package-lock.json` in `assets/` and
   installs with `npm ci`, so every install resolves the same tree, and `<pins>` in the cache path is a hash of the
   lockfile. The first `likec4` install took 3 min 19 s and 188 MB, longer than an agent's default command timeout:
   SKILL.md tells the agent to run `--install` once with a long timeout or in the background. Without network: say so
   and stop.
3. Load the model with LikeC4's documented Model API in the same process (`LikeC4.fromWorkspace`, then
   `layoutedModel()`, see LikeC4's "Model API" docs): the spike measured about 1.5 s to import the library and 0.45 s
   to parse and lay out project A, where the CLI needs one call to validate and another to export, about 2 s each.
   Print each validation error with its file and line and stop. Read the laid-out views through one `normalize()` that takes only the keys the converter uses; a
   missing key stops the run with "LikeC4 version drift" and the key, never a stack trace. A committed fixture and the
   cells expected from it form a golden test; raising the pin means running it and the evaluations again.
4. Merge each view with `layout.json` (see [Layout stability](#layout-stability)).
5. Convert each view the model defines into bento cells and write `<name>.drawio`, one page per view. The converter
   finishes the model itself: label backgrounds sized from the font metrics, soft shadows, everything bento's
   `render.mjs` used to add in a second pass. Routes carry every corner as a waypoint and both ends pinned, so draw.io
   draws exactly what the renderer draws. LikeC4's automatic `index` view is skipped unless the model defines it.
6. Render each page with our renderer (see [Rendering](#rendering-without-a-browser)) into light and dark SVG and PNG.
7. Check every view on the geometry (see [Checks](#checks)) and write `layout.json`.

Exit codes: 0 clean; 1 check problems (fix the model and run again); 2 the model is wrong (a validation error, an
unknown `--view`, which lists the views, a model with no view of its own, a layout that fails or times out on a view,
which names it and suggests splitting it); 3 the environment (Node, npm, network, install); 4 LikeC4 version drift.

The agent reads the light PNG of each view (and the dark one before delivering), fixes the model (never the `.drawio`)
and runs again until the check is clean and both themes look right. A view that is still not clean after three rounds
of model fixes is too busy for one picture: the agent splits it (a container view per group, or a scoped view per
focus), as C4 practice suggests, and when the user wants it whole after all, delivers it with each remaining problem
named in the reply. (My call.)

### Layout stability

Graphviz lays a view out from scratch every time. In the spike, renaming a relation moved nothing, but adding one
container to project A moved about half the elements of the container view. LikeC4's saved manual layouts do not solve
it: its `applyManualLayout` is marked a proof of concept, keeps the saved positions and only reports added elements as
drift.

So the skill keeps its own memory of each view in `layout.json`:
`{ version, views: { <view-id>: { nodes: { <element-id>: { x, y, w, h } }, edges: { <source>-><target>#<n>: { points,
label } } } } }`, with LikeC4's boxes (fixed at 240 x 135 for a card, so a longer description, which changes the card
heights of the whole view, does not count as a change) and each route as last drawn. A renamed element id counts as
one element removed and one added; a `layout.json` of an unknown version is ignored with a notice, as if
`--relayout all`. On a run:

- Same elements: the saved geometry is used as it is; cards are re-centred in their boxes, texts and label boxes
  refreshed.
- Elements added: saved elements stay where they were. Each new element goes to the nearest free place, 40 px clear of
  its siblings, among the places the fresh Graphviz layout suggests relative to its closest saved neighbours and those
  places slid along the rank onto a row (or column) its siblings already use. Only when no such place is free do the
  elements in its way shift, across the rank, by the least distance that clears it. Routes that touch a new or
  shifted element, or whose saved path now crosses one, are routed again; every other route keeps its waypoints.
- Elements removed: they disappear with their routes, and their place stays empty.
- `--relayout <view-id>` (or `all`) takes the fresh Graphviz layout for a view, when the user asks for a cleaner
  arrangement or the view has changed too much.

The check reports how many elements moved and why, and the agent says so in its reply. Re-routing needs an orthogonal
router of our own (obstacle-avoiding, on the cards' grid), which label placement and bento's future generator need
too. Container, component, deployment and dynamic views drawn as diagrams use this merge; a sequence is recomputed
every run, since its rows follow the steps' order and an unchanged model gives the same picture.

This was the hardest part of the design, so it was the first spike and a gate (2026-12-19). Feeding Graphviz the saved
order (same-rank groups, node order and invisible edges, which LikeC4's `layoutView` accepts as layout hints) kept the
order but not the coordinates: 7 to 13 elements moved on each edit, even in a view whose model had not changed. The
merge as first written, the fresh offset and then a push, moved 2 to 7 elements when a container was added to a full
row. The merge above, with the free place and the re-routing of crossed routes, moved no untouched element on any of
the three edits (a container added, a container removed, an external system added to the context); the last two had a
clean check, and the first had three new problems from the spike's simple router (two crossings and a line through a
label), which the engine's router must avoid: a route crosses another only when no route without the crossing
exists. A merged view whose problems persist is reported like any other, and `--relayout <view-id>` remains the way
out.

### Rendering without a browser

The spike built a renderer for the subset of draw.io that bento's files use: rounded boxes, `html=0` text with
explicit line breaks, icon images, rhombuses, shadows, dashed lines, and orthogonal edges with waypoints, pinned ends,
block heads and filled labels. It resolves `light-dark()` per theme, embeds the WOFF2 fonts in the SVGs, and makes PNGs
at 2x with resvg, giving it glyph outlines from the TTFs through fontkit (resvg spends about 15 ms per `<text>`) and
inlining icons as nested SVG.

Against draw.io's own export of the same files, every box, baseline and route agreed within 1.6 px, and 0.04 to 0.11 %
of pixels differed. Users open the `.drawio` in draw.io, so that agreement is part of what the user sees, not only a
test. Its line-height, label-box and arrow-head rules were fitted to draw.io's output, not derived, so:

- the renderer accepts a closed subset of draw.io styles, listed in `references/look.md`, and stops with an error on
  any style key or shape outside it, rather than drawing it wrong; the converter writes only that subset;
- draw.io's own exports of a set of fixture files are committed as golden files, and the engine's tests compare the
  renderer against them without needing draw.io installed (see [Checks](#checks));
- every SVG carries a `<title>` (the view's title) and a `<desc>` (the alt text), for screen readers.

The renderer, the finishing pass and the checks form an engine meant for every diagram skill that writes `.drawio`.
Each skill installs on its own, so each will keep its own copy under `scripts/engine/`. This change gives the engine to
zumen only; bento-diagrams moves onto it later, in its own change, once the engine has passed zumen's evaluations, and
that change adds the comparison of the copies to AGENTS.md.

### Layout knobs, in the `.c4`

- `autoLayout TopBottom ortho` (or `LeftRight`) on each view: orthogonal routes, which bento's arrows need.
- `rank source` / `rank sink` to put people on top and data stores at the bottom.
- Spacing (`nodeSep`, `rankSep`) and `include` / `exclude` predicates to keep a view small.
- The specification sets `style { size small; sizing fixed }` on every element kind: every box is then 240 x 135,
  which holds the C4 card. A template `spec.c4` ships in the skill's `assets/`.

## Look

The page, header, tokens, fonts, compartments, arrows and legend start from bento's, copied into the skill. From then
on the look is zumen's own and may move apart from bento's; only the font files must stay identical, which the
before-finishing checks compare. What C4 adds or changes:

- **Header.** Eyebrow `C4 · SYSTEM CONTEXT`, `C4 · CONTAINERS`, `C4 · COMPONENTS`, `C4 · DYNAMIC` or
  `C4 · DEPLOYMENT`; title "<System>: <level or focus>"; an optional muted subtitle.
- **Card.** 240 wide; one height per view, `58 + 17 x (most description lines in the view, 1 to 3) + 12`, centred in
  LikeC4's 240 x 135 box, with routes extended from the box to the card. Tile 32 x 32 with a white Lucide glyph at
  (14, 14); title 14/600 at (56, 12); type line `[Container: FastAPI]` 11 muted at (56, 32); description 12 muted from
  (14, 58), wrapped to at most three lines measured with the font's metrics.
- **Colour by C4 kind.** Person indigo; software system, container and component blue; database teal; queue purple;
  external system a grey tile on a normal card. In this skill grey means external, not bento's "a flow of its own".
- **Glyphs.** Kind defaults (person `user`, system `box`, container `server`, database `database`, queue `layers`,
  component `puzzle`, external `globe`); the agent may set a better glyph per element (a web UI `app-window`, a worker
  `cpu`) and stores it in the model, so regeneration keeps it. Product logos are left out of the first version: a
  brand-tinted tile would break colour by kind.
- **Boundaries.** The system boundary is a bento compartment: grey, round corners, no outline, a header row with the
  kind's glyph in its colour and `NAME · SOFTWARE SYSTEM` in small capitals. A boundary inside another, and
  deployment nodes inside an environment, follow bento's nested containers: the outer one filled, inner ones outlined,
  dashed for a logical boundary.
- **Relationships.** Grey, 1.5 px, orthogonal with rounded corners, small solid head. The label is the verb on one
  line and `[technology]` on a second, 11 px, sitting on the line with the colour of the surface under it behind it.
  A merged edge (LikeC4's `[...]`) lists the titles and technologies of the relations it stands for.
- **Sequence.** One header card per actor in a row at the top, thin dashed grey lifelines, each step a horizontal
  arrow with its number, verb and technology ("3. Asks for a turn [Provider.stream]"); a LOOP frame dashed in bento's
  yellow with its condition, ALT and OPT frames dashed grey, a dashed divider between ALT branches. Rows are computed
  by the converter (LikeC4's sequence coordinates are too loose), and an arrow crossing a lifeline jumps it.
- **Dynamic view as a diagram.** Cards and arrows as in the other views, each arrow's label numbered as in the
  sequence ("3. Asks for a turn [Provider.stream]").
- **Deployment.** Environments and deployment nodes are nested compartments by bento's nested-containers rules, with
  the deployed containers as cards inside them.
- **Cloud provider icons, only on request.** When the user names a provider ("a C4 deployment on AWS", "on Azure"),
  the agent writes LikeC4's own `icon aws:<name>`, `icon azure:<name>`, `icon gcp:<name>` or `icon tech:<name>` on the
  elements, and the card's tile shows that official icon instead of the kind-coloured tile and glyph; everything else
  keeps the look above. The icons come from `@likec4/icons`, which the pinned `likec4` install already brings (309 AWS,
  616 Azure, 218 GCP, 2002 technology icons), so nothing is added to the lockfile and no icon is committed: the
  providers' terms allow the icons in architecture diagrams but not their redistribution, so `samples/` and
  `showcase/` use none. In the `.drawio` the icon is an embedded SVG image, so draw.io and the PNGs show the same. An
  unknown icon name is a check problem naming it. Without a named provider the default look is used. bento-diagrams
  gets the same option when it moves onto this engine (project C), not before.
- **Legend.** One row: a sample of each element kind the view uses, then the relationship line with
  `Relationship [technology]`.
- **Words.** Title up to about 22 characters, technology one or two words (about 20 characters at most), description
  up to about 60 characters (a warning past it; the three-line wrap is the hard limit), facts from the project only. The caption and the alt text go in the reply, not in the
  picture.

## Converter notes from the spikes

- The laid-out view holds `nodes[]` (`x`, `y`, `width`, `height`, `parent`, `children`, `kind`, `level`, `title`,
  `technology`, `description` as `{ txt }`) and `edges[]` (`source`, `target`, `label`, `technology`, `points` as
  `[x, y]` Bezier points, `labelBBox`, `relations`); a top-level `relations` map resolves merged edges.
- A dynamic view with `variant sequence` adds `sequenceLayout` (`actors[]` with ports, `steps[]` without coordinates,
  `subflows[]` with frame bounds) and `flow`, the tree of steps and frames (`loop`, `opt`, `alt`, `alt-when`). Step
  numbers come from walking `flow` in order.
- An orthogonal route's corners are its on-curve points (every third point from the first) with collinear ones
  dropped; they become draw.io waypoints. Each end is pinned: the side from LikeC4's box, the position along that side
  from the card as drawn, kept between 0.15 and 0.85.
- Label placement is the main work left. The container view of project A, with many relations mostly converging on the
  CLI, came out with 14 check problems: labels on top of each other, labels on the system boundary's edge, and lines
  within 7 to 11 px of labels. The converter must search along each route for a straight stretch at least the label's
  width plus 40, at least 12 px from other lines and words and off any compartment edge, try the router's alternatives
  when there is none, and only then report it, so the agent changes the model (direction, ranks, spacing, or a split
  view).
- Icons were fetched one subprocess at a time in the spike (5.4 s for two views); the skill reads them from the pinned
  `lucide-static` package in the same process.

## Checks

A checker in the same process, on the cell geometry with text measured from the font files. It ports the rules and
thresholds of bento's `render.mjs`, which reads draw.io's export in a browser:

- overlaps of cards, words and compartments; a line through words; words wider than their cell; a line within 12 px
  of words it does not carry; two words closer than 6 px on a row; uneven page margins;
- every element has a kind the specification declares and a type line; technology and description within their
  limits; no `[...]` left on an edge; the legend shows each kind the view uses and nothing else;
- bento's credit, buzzword, emoji and exclamation checks on every text;
- how many elements moved since `layout.json`, and why.

The engine's own tests, in `scripts/test/` with `node --test`, run by the skill's maintainers and not by the agent: a
set of `.drawio` fixtures (bento showcase files and zumen outputs) rendered by our renderer and compared with
draw.io's exports of the same files, committed beside them, cell by cell within 1.5 px and pixel by pixel within
0.2 %. Refreshing the golden exports needs draw.io desktop; running the tests does not. Raising a pin, adding a style
to the subset or touching the renderer means running them.

## DSL rules and gotchas for the references

- `routing ortho` inside a view is documented but rejected by 1.62.0; `autoLayout TopBottom ortho` works.
- A relationship's technology goes in its body, `a -> b 'Reads and writes' { technology 'SQL' }`; a second inline
  string becomes its description.
- LikeC4 adds an `index` view automatically.
- `likec4@1.62.0` asks for Node 22.24 or later; it ran on 22.23 with a warning.
- A library is not a container (a pinned library inside the backend). Entry points that
  run the same process (two servers that run the CLI in process) are drawn as containers
  only when they run or deploy separately.

## The skill's files

```
skills/zumen-diagrams/
  SKILL.md            rules on top: process, which views (standard and focus), words, look, output folder,
                      checklist, "When the skill is at fault"
  references/         likec4.md (the DSL subset, views and predicates, dynamic views, the gotchas above),
                      look.md (tokens, card, boundaries, arrows, sequence, legend),
                      views.md (per C4 level and per kind of focus: what to include, element limits, layout knobs)
  assets/spec.c4      the C4 specification template
  assets/fonts/       Instrument Sans and IBM Plex Mono: WOFF2 copied from bento (embedded in the SVGs) and TTF
                      static instances 400 and 600 from the upstream OFL releases (metrics and PNGs), with their
                      OFL notices; the README names the TTFs' source
  assets/package-lock.json   the pinned install
  scripts/zumen.mjs   the run above
  scripts/engine/     the shared engine: renderer, finishing pass, checks, router
  scripts/test/       the golden tests: a LikeC4 fixture with the cells expected from it, and the draw.io comparison
  samples/            PNGs picked from reviewed evaluation results
  showcase/           the README's pictures
  evals/evals.json    the cases below
  README.md  CHANGELOG.md  LICENSE
```

## Repository changes in the same change

- The root README table gains the row, sorted by name; `.claude-plugin/marketplace.json` adds
  `./skills/zumen-diagrams` to the `shuji` plugin and its description; `CITATION.cff` abstract and keywords.
- bento-diagrams and sumi-diagrams: their descriptions send C4 requests to zumen-diagrams, with a line in each
  CHANGELOG. A C4 diagram asked for as Mermaid text (in a note or a pull request) stays with sumi-diagrams; a picture
  of an architecture that is not framed as C4 stays with bento-diagrams. zumen-diagrams' own description says the
  same, so the routing lives where agents read it.
- zumen-diagrams' README tells the name's meaning, credits LikeC4 (MIT) as the engine it installs, and names the
  fonts' OFL and Lucide's ISC.
- Before finishing: `claude plugin validate .`, the LICENSE comparison, the font comparison
  (`for f in skills/bento-diagrams/assets/fonts/*.woff2; do cmp -s "$f" "skills/zumen-diagrams/assets/fonts/$(basename "$f")" || echo "$f differs"; done`),
  `git diff --check`; the engine's tests; the evaluations. AGENTS.md's before-finishing list gains the font comparison.
- Everything ships as one pull request from the `zumen-diagrams` branch, so the sibling skills only point at
  zumen-diagrams once it works. The output standard and the no-story rule for instruction files land first, in their
  own branch (`output-folder`), for bento and sumi; zumen follows them, and its SKILL.md states the output standard in
  its own words, since each skill is read alone. The branch is rebased on `output-folder` once that merges.

## Evaluations

`evals/evals.json`, run by fresh agents that read only the skill, results in `eval-results/zumen-diagrams/round-<n>/`:

1. Context and container views from a written description of a small system.
2. Context and container views from a fixture repository (`evals/fixtures/`, a compose file, a backend, a frontend,
   a database and two external services), testing that the agent reads infrastructure files and keeps libraries out.
3. A focus: "C4 of this repo, focused on how a request is retried" on a fixture with a retry loop; the agent deepens
   only that container and makes a scoped component view and a dynamic view as a sequence with a LOOP frame.
4. Shaping in words: "the container view without the external systems, left to right".
5. Stability: add a container and a relation to a saved model; ids, views and knobs stay as they were, and no
   existing element moves unless the new one needs its space.
6. A deployment view from a Kubernetes or compose fixture.
7. A system too large for one view (about 25 elements): the agent splits it into views.
8. Output: a run in a project ends with `diagrams/<name>/` holding model, `.drawio`, `layout.json` and the views, the
   light PNG shown in the reply, and nothing new in the OS temp folder.
9. Triggers: "C4 diagram of this repo", "container diagram", "LikeC4 model", "sequence of the login across services"
   trigger it; a flowchart, a roadmap and a Mermaid C4 block for a pull request do not.
10. Intent first: "draw the architecture of my project", with nothing else said, on the compose fixture. Before
    writing any file, the agent asks one question (who reads it, or what it should answer) with its recommended answer.
11. A map first: "C4 of this whole repo" on the compose fixture. `map.md` lists every deployable unit, store and
    external service with its evidence file before any `.c4` exists. The reply shows the map's summary and the proposed
    views and waits.

Cases 1 to 9 tell the agent that nobody will answer, so it states its assumptions and goes on; cases 10 and 11 check
its first turn.

The fixtures are small invented projects written for the cases, with no code or names from real projects.

## Spike results (project A, 2026-12-19)

| What | Today (draw.io desktop and Chrome) | Spike |
| --- | --- | --- |
| zumen, context and container views | export 2 s, convert 5.4 s, render 61 s | export 2 s, convert 5.4 s (icons by subprocess; in process well under 1 s), finish and render 2.5 s |
| bento, a six-stage pipeline (generated from 51 lines of JSON) | about 23 s a render | generate 31 ms, finish and render 1.7 s |
| renderer against draw.io's export | | boxes, baselines and routes within 1.6 px; 0.04 to 0.11 % of pixels |
| zumen edit: rename a relation | | no element moved |
| zumen edit: add a container | | about half the elements moved, hence [Layout stability](#layout-stability) |
| container view of project A | | 14 check problems, hence the label placement work |
| focused views (agent loop, one iteration) | | sequence clean; component view one label 9 px from a line |

## Order of the work and when it is done

1. Spikes. First, the gate: layout stability on the project A edit (add a container; only the new element and the
   ones in its way may move), see [Layout stability](#layout-stability). Then label placement on the container view of
   project A (from 14 problems to none, or each reported with a cause); how a glyph is stored in the `.c4`;
   `lucide-static` and the lockfile in the pinned install.
2. The engine, hardened from the spike: renderer (nested cells, label offsets, the closed style subset), finishing
   pass, checks, router, with the golden draw.io exports as its tests.
3. Context and container views end to end, with the draft folder, the chat preview and `--save`, on the fixtures, on
   project A and on project B.
4. Focus: scoped component views and dynamic views as diagram and as sequence.
5. Deployment views.
6. SKILL.md and references, then the evaluation rounds, then samples, showcase, README and the repository changes.

Done means: every evaluation case ends with a clean check; the context and container views of project A and
project B are clean (a container view may be split into clean views, as the run allows); the agent-loop views of
project A are clean; the stability case moves no element it should not; and the user has approved the look.

## Risks

- The renderer's rules are fitted to draw.io's output on the files tested so far; a style the converter starts to use
  may render differently. The draw.io comparison in the engine's tests catches it, and the converter sticks to the
  subset the tests cover.
- `@resvg/resvg-js` brings a prebuilt binary per platform through npm's optional packages; where none exists, the
  WASM build `@resvg/resvg-wasm` is the fallback, slower but the same output.
- The `likec4` package is large (188 MB) and asks for Node 22.24; its first install outlasts a default command
  timeout, hence `--install`.
- Graphviz orthogonal routing has known weak spots with clusters and labels; the label search, the router and the
  checks catch them, and the model's knobs fix them.
- Keeping positions across edits can leave a view less tidy than a fresh layout after many edits; `--relayout` is the
  way out, and the check's count of moved elements tells the agent when to offer it.
- LikeC4's data shape may change between versions: the pin, `normalize()`, and the golden test.
- The spike's timings leave out the label search, the router and the stability merge; the full run will be slower
  than the 5 s measured, and the evaluations report its real time.

## Left to the builder

- The label placement search and the router, within the rules above.
- How the stability merge picks a new element's place and which neighbours shift, within the rules above.
- How a glyph is stored per element in the `.c4` (an `icon` LikeC4 accepts, or a metadata key), after its spike.
- The detailed geometry of deployment views and of nested boundaries, within bento's nested-containers rules.
- Splitting `zumen.mjs` and the engine into modules as they grow.

## How the work is run

As in EGM: the main session keeps the context and decides; implementation tasks, evaluation runs and reviews go to
fresh subagents on cheaper models with self-contained briefs.
