<!--
  The showcase of zumen-diagrams, for the people deciding whether to use it. When the skill changes, update this file
  in place (AGENTS.md): keep its layout, its order and its voice, and change only what the change touched.

  Pictures: showcase/<name>-model/ is the LikeC4 model of showcase/<name>.drawio, which the skill wrote from it:
      node scripts/zumen.mjs showcase/<name>-model --out <a temporary folder> --name <name>
  (shop: context and containers, ingest: retry and retry_flow, bookshelf: production). The .drawio pages are drawn
  without the eyebrow, the heading and the legend a run adds, as light and dark SVGs, by
      node showcase/render.mjs showcase/<name>.drawio showcase [page id...]
  A run on the same model may lay a view out differently from the committed .drawio, which is the picture's source.

  Keep the pictures few and large, each a different view. A pair sits on one row at one height: each picture's width
  is 99 % times its aspect ratio (the width and height of its SVG) over the sum of the pair's ratios: context 0.862
  and containers 0.937.
-->

<h1 align="center">🏗️ Zumen diagrams · 図面</h1>

<p align="center">
  <b>C4 diagrams your coding agent models, lays out with LikeC4 and checks.</b><br>
  Context, container, component, dynamic and deployment views, in the bento look, one draw.io file for the light and
  the dark theme.
</p>

<p align="center">
  <a href="#install">Install</a> &nbsp;·&nbsp;
  <a href="#a-model-not-a-drawing">How it works</a> &nbsp;·&nbsp;
  <a href="#one-view-per-question">What it draws</a> &nbsp;·&nbsp;
  <a href="SKILL.md">SKILL.md</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
</p>

<br>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="showcase/retry_flow-dark.svg">
    <img src="showcase/retry_flow-light.svg" width="100%" alt="A sequence of how a webhook delivery is retried: the consumer takes an event from the queue and hands it to the retry component, which tries the partner up to five attempts with backoff; if every attempt fails, the event is handed to the dead letter writer and pushed to a dead queue.">
  </picture>
</p>

<p align="center"><sub>How an event is delivered and retried, as a C4 dynamic view drawn as a sequence, with its loop,
its branch and its optional step. Every picture on this page was drawn by a coding agent with this skill, from a model
it wrote.</sub></p>

<br>

## 図面

図面 (zumen) is a technical drawing, the blueprint an engineer builds from. A blueprint is not a sketch of one
afternoon: it is kept, read by the next person, and redrawn when the building changes. These diagrams are kept the same
way. The architecture is a text model in the project, and the picture is drawn from it.

## A model, not a drawing

The agent reads your project and writes a [LikeC4](https://likec4.dev) model: the elements, the relations and the views,
as `.c4` files that stay with the diagram. The skill's script lays every view out with LikeC4 and draws it in the
[bento](../bento-diagrams) look: cards with a coloured icon tile, a C4 type line and a short description, joined by
grey labelled arrows, with compartments for the boundaries. The agent never places a box.

- **Edits stay small.** Positions are kept per view. Add a container and a relation, and what you did not touch stays
  where it was; only an element in the new one's way moves.
- **Checked on geometry.** Text that runs past its card, a line through words or through a card it does not connect,
  and labels too close to a line are problems the run names. A view is done when it prints `clean`.
- **Nothing to open.** One `.drawio` with a page per view, plus a light and a dark PNG and SVG of each, are written
  by the skill itself. The model's own `.c4` files travel with them, so the next edit starts from the source.

## One view per question

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="showcase/context-dark.svg">
    <img src="showcase/context-light.svg" width="47.4%" alt="System context of a small web shop: a customer uses the shop, which charges cards through a payment provider and sends receipts through an email service.">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="showcase/containers-dark.svg">
    <img src="showcase/containers-light.svg" width="51.6%" alt="The shop's containers: a web app calls an API, which reads and writes a database, charges cards through the payment provider and sends receipts through the email service.">
  </picture>
</p>

<p align="center"><sub>A context view and a container view of the same small shop.</sub></p>

With no focus named, the agent draws a context view and a container view, and a deployment view when the project has
infrastructure files. Name a focus, "how a request is retried", and it deepens only that part: the components of the
one container, and the flow through them.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="showcase/retry-dark.svg">
    <img src="showcase/retry-light.svg" width="100%" alt="The components of the delivery worker: a queue consumer hands an event to the delivery retry, which delivers it to a partner webhook, or hands it to the dead letter writer that pushes it to the dead queue.">
  </picture>
</p>

<p align="center"><sub>A component view scoped to one container, the retry.</sub></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="showcase/production-dark.svg">
    <img src="showcase/production-light.svg" width="100%" alt="A deployment view of a bookshelf in Kubernetes: an ingress node routes to a web node with two replicas and a catalog node with three, which reads and writes a database node with one.">
  </picture>
</p>

<p align="center"><sub>A deployment view: what runs where, with its replicas.</sub></p>

Words shape a view: "without the external systems", "left to right", "make the queue stand out" become a line of the
model. A system too big for one page is split into views. Cloud provider icons appear only when you name the provider.

The C4 kinds come first, but the skill is not limited to them. A thing C4 has no word for, an ML model or a data
pipeline, gets a kind of its own with its own colour, glyph and name in the legend. A view can box elements into
groups, a trust zone or a team, drawn as dashed compartments that keep their place from run to run. And a question
that cuts across the levels, "who owns which service", "what is exposed to the internet", "what breaks if the database
goes down", gets a view of its own built from tags in the model.

## In the project

A run ends with a folder you keep, `diagrams/<name>/`:

```text
diagrams/webshop-c4/
  model/          the .c4 files: the source, when the model is not kept elsewhere in the project
  map.md          the map the model was written from, when there is one
  webshop-c4.drawio
  layout.json     the last positions, so an edit does not shuffle the picture
  views/          <view>-light.png, <view>-dark.png, and the same as SVG
```

## Install

Any agent ([Claude Code, Codex, Cursor, Gemini CLI, Copilot and more](https://github.com/vercel-labs/skills)), with
Node.js:

```bash
npx skills add exdsgift/shuji-skills --skill zumen-diagrams
```

Claude Code, as the `shuji` plugin, which brings every shuji skill and runs this one as `/shuji:zumen-diagrams`:

```bash
claude plugin install shuji --marketplace exdsgift/shuji-skills
```

Then ask in plain words:

> Draw the C4 of this repo.<br>
> Container diagram of the checkout, left to right.<br>
> C4 of this repo, focused on how a request is retried.

The agent asks who reads the diagram and what it should answer, maps a large codebase before it models it, runs the
skill and shows you the pictures. The scripts need Node 22 or later. The first run installs LikeC4 and the rendering
packages once, about 190 MB, into `~/.cache/shuji/zumen-diagrams/`; neither draw.io nor a browser is needed.

When the skill itself fails, not your request or your machine, the agent offers to report it here as an issue. It
shows you the draft, which leaves out your code and your words, and posts it only after you say yes.

<br>

<p align="center"><sub>The skill is under the <a href="LICENSE">MIT license</a>; a diagram's layout and words are yours
to use without its notice. The layout engine is <a href="https://likec4.dev">LikeC4</a> (MIT), which the skill installs
on first use. The fonts it embeds, Instrument Sans and IBM Plex Mono, are the files bento-diagrams carries, under the
SIL Open Font License (the notices are in <a href="assets/fonts">assets/fonts</a>); the glyphs are Lucide (ISC). Product
logos remain their owners' trademarks. The pictures are drawn from small invented systems.</sub></p>
