---
name: zumen-diagrams
description: Draws C4 architecture diagrams (system context, container, component, dynamic and deployment views) from a LikeC4 model that the agent writes from the codebase and keeps with the diagram, laid out by LikeC4 and drawn in the bento look, cards with a coloured icon tile, a C4 type line and a short description joined by grey labelled arrows, as one .drawio with a page per view plus light and dark PNG and SVG, checked on geometry so nothing overlaps, and regenerated after an edit to the model without moving what the edit left alone. Use it whenever someone asks for C4 diagrams, a system context, container or component diagram, a LikeC4 model, a deployment view, a C4 dynamic view or a sequence of a flow across the system's containers, or to update such a diagram, even if they name no tool. A C4 diagram wanted as Mermaid text in a note or a pull request goes to sumi-diagrams; a picture of an architecture not framed as C4 goes to bento-diagrams.
---

# Zumen diagrams

The architecture lives in a LikeC4 model (`.c4` files) that you write from the project and keep with the diagram.
The run, `scripts/zumen.mjs` in this skill's folder, lays out every view of the model with LikeC4, draws it in the
bento look, writes one `.drawio` with a page per view, renders light and dark PNG and SVG itself, and checks the
geometry. You never draw a cell: the model is the only thing you write.

Run it from the user's project root, as `node <skill folder>/scripts/zumen.mjs`, never from the skill's folder: the
run finds the project, its `diagrams/<name>/` and where `--save` writes, from the folder you run it in. Run from
elsewhere, it saves into the wrong repository or into Downloads, and the next run drafts the diagram anew.

The target is in [samples/](samples/): reviewed pictures of each kind of view, in both themes (`context`,
`containers`, `component-focus` for a component view scoped to one container, `sequence` for a dynamic view drawn as
a sequence, `deployment` for a Kubernetes cluster).

Four rules carry the rest:

- **Intent before drawing.** Settle who reads the diagram and what it answers before you write a model.
- **The model is the source; the `.drawio` is output.** Every change, yours or the user's, goes into the `.c4` files,
  and the run regenerates the pictures. A change then joins the existing picture: what it did not touch stays where
  it was. An edit made in draw.io is lost on the next run.
- **Facts from the project only.** Every element, relation and technology comes from a file you read or from what the
  user said. A version, a number or a relation the project does not show stays out.
- **The picture is shown, then saved.** Show the light PNG of each view in the chat; save the folder when the user
  approves it.

## Process

1. **Settle the intent.** From the request and the conversation, fix five things: who will read the diagram (a
   manager, a new engineer, operations), the question it answers, the scope (the whole system, one container, one
   flow), the views that answer it, and what to stress or leave out. Ask only about what the request leaves open and
   what would change the picture, one question at a time, each with your recommended answer, and write no file
   before the answer. When the request names neither the reader nor the question and someone can answer, that
   question is your whole first turn: read files if you need to, but write no map and no model yet. With nobody to
   ask (a scheduled run, an evaluation), state your assumptions in the reply and go on. Done when all five are
   settled or stated.
2. **Map a whole codebase first.** Once the intent is settled, when the request covers a whole codebase, or a repository with no LikeC4 model,
   read [references/mapping.md](references/mapping.md) and write `map.md` in the draft folder (see
   [The output folder](#the-output-folder)) before any `.c4` file: every deployable unit, store, queue, external
   service and user, and the relations among them, each with the file that shows it. Then send the checkpoint: a
   short summary of the map and the views you will make, with what each shows and leaves out, and wait for a yes or
   corrections. A request whose intent and scope are already clear goes straight on.
3. **Install once.** Run `node <skill folder>/scripts/zumen.mjs --install` before the first run, with a 10-minute
   timeout or in the background: the first install downloads about 190 MB and outlasts a default command timeout. It
   prints `Installed in <folder>`, and is instant once done. Exit 3 means Node, npm or the network failed: say what
   the message says and stop.
4. **Find or write the model.** Read [references/likec4.md](references/likec4.md) before writing any `.c4`, and
   [references/views.md](references/views.md) to choose the views. A question that cuts across the levels (who owns
   what, what is exposed, where personal data goes, what breaks if one part fails) is a lens: tags and a view that
   picks by them, as its [Lenses](references/views.md#lenses) section shows.
   A model's home is `diagrams/<name>/model/`, unless the user keeps one elsewhere. Look in this order:
   - A LikeC4 model the user keeps elsewhere in the project (`.c4` files or a `likec4.config.json` outside
     `diagrams/`): edit it in place, and pass its folder to the run. The run makes no copy of it: the model stays
     where it is, and `diagrams/<name>/` holds only the generated files.
   - A saved diagram (`diagrams/<name>/model/`) and no model elsewhere: edit its `.c4` files in place. Read its
     `map.md` first, and update the lines your change touches.
   - Otherwise, a new model in the draft folder's `model/`, which `--save` moves to `diagrams/<name>/model/`: copy
     `assets/spec.c4` there unchanged, then write `model.c4`, `views.c4` and, for a deployment, `deployment.c4`, from
     the map when there is one.
5. **Run.** From the project root, `node <skill folder>/scripts/zumen.mjs <model folder> --name <name>`. See
   [The run](#the-run) for what it prints and what each exit code asks of you.
6. **Read and fix.** Read the light PNG of every view the run printed. Fix what the check reports and what your eye
   finds (a wrong fact, a misleading label, a tangle, a page too wide) in the model, never in the `.drawio`, and run
   again. [references/views.md](references/views.md) lists the model's layout knobs, and
   [references/look.md](references/look.md) says what the look intends; turning a view with the `autoLayout`
   direction is one of those fixes, and the run lays a turned view out afresh and says so. A view still unclean after three rounds of model fixes is too busy for one
   picture: split it, as [references/views.md](references/views.md) says. Read the dark PNGs once before
   delivering. Done when every view's check prints `clean` and both themes look right, or each remaining problem has
   a reason you will name.
7. **Deliver.** Show the light PNG of each view (attach it; when the interface shows no images, give its absolute
   path). Give a one-sentence caption and an alt text per view, the elements the run moved and the routes it routed
   again (in a sentence, from its `moved:` and `routed again:` lines), your assumptions when nobody was asked, and any
   problem left with its reason.
8. **Save.** On the user's approval, or at the end of a run with nobody to ask, run the same command with `--save`.
   A run on a saved diagram writes in place and needs no `--save`.

## Which views

- **No focus named.** A context view and a container view; a deployment view too when the project has
  infrastructure files (compose, Kubernetes, Terraform) or the user asks. The model holds what those views need.
- **A focus named** ("concentrate on the agent loop"). Deepen the model only where the focus lies: the components of
  the container that holds it and the relations among them. Make a component view scoped to it, keeping only what
  the focus touches, and a dynamic view of its behaviour with its loops, branches and optional steps, drawn as a
  sequence when the order matters and as a diagram when the paths do. Keep the context view for orientation unless
  the user says otherwise. Each focused view's title names the focus.
- **Shaping in words.** "Hide the external systems", "only what talks to the database", "left to right", "make the
  queue stand out" become a few lines of the view: a predicate, the `autoLayout` direction, a `style` colour.
- **Provider icons only on request.** When the user names a cloud provider ("a C4 deployment on AWS"), put LikeC4's
  `icon aws:<name>` (or `azure:`, `gcp:`, `tech:`) on the elements that are its services. Otherwise, the tiles keep the
  colour by kind.

The per-level contents, element limits, focus recipes and the phrase-to-predicate table are in
[references/views.md](references/views.md).

## Edits and layout stability

Every run keeps the last positions of every element and route, per view, in `layout.json`. On the next run, an
element the edit did not touch stays where it was; a new element takes the nearest free place by its neighbours, and
only an element in its way shifts. Only routes that touch a new or shifted element are drawn again. A removed element
leaves its place empty. A sequence is drawn afresh every run, since its rows follow the steps.

- Keep ids stable: a renamed id counts as one element removed and one added. Change the title instead.
- `--relayout <view-id>` (or `--relayout all`) takes a fresh layout for that view. Offer it when the user asks for a
  cleaner arrangement, after many edits, or when a merged view keeps a problem a fresh layout would not have.
- When the user has edited the `.drawio` in draw.io, say that the next run replaces it, and carry their change into
  the model.

## The output folder

While you work, everything lives in a draft folder, `<temp>/shuji/zumen-diagrams/<name>/`, where `<temp>` is what
`node -p "process.env.TEMP || process.env.TMP || process.env.TMPDIR || require('os').tmpdir()"` prints, the same
rule the run uses. `<name>` is the software system's id followed by `-c4` (`webshop-c4`)
unless the user names it; pass it as `--name <name>` on every run, so each run finds the same folder. A draft folder
that already holds files you did not write in this conversation is left from another run: delete it before you start,
or `--save` carries those files into the project.

```
<name>/
  model/            spec.c4, model.c4, views.c4 (and deployment.c4, kinds.c4): the source
  map.md            the map the model was written from, when there is one
  layout.json       the last positions of every element and route, per view
  <name>.drawio     one page per view, generated
  views/            <view-id>-light.png, <view-id>-dark.png, <view-id>-light.svg, <view-id>-dark.svg
```

`--save` moves the folder to `diagrams/<name>/` at the project root (the nearest folder with a `.git` above the folder
you run from), or to `~/Downloads/diagrams/<name>/` outside a project, deletes the draft, and prints the final path.
It refuses to replace a folder that holds a different diagram (exit 2, "holds different files; pass --force"): ask
the user before adding `--force`. A run does the same with an existing `diagrams/<name>/` whose `model/` has `.c4`
files the run's model lacks or holds differently (exit 2, "holds a different diagram"): use another `--name`, or ask
before `--force`. A model kept outside the project trips this after each edit, since its copy is older: pass `--force`
when the folder is that model's own diagram.
Once saved, a run without `--out` writes into `diagrams/<name>/` in place, and `diagrams/<name>/model/` is the model's
home from then on. When the user keeps the model elsewhere in the project, no copy is made: the model stays where it
is, and you edit those files. A model outside the project (a draft, another repository) is copied into
`diagrams/<name>/model/`. The installed
packages live in `~/.cache/shuji/zumen-diagrams/` (`ZUMEN_CACHE` moves it); folders there named by an older hash can
be deleted. Leave nothing else behind: no copies,
previews or notes outside the diagram's folder.

## The run

Run from the project root:

```
node <skill folder>/scripts/zumen.mjs <model folder> [--name <name>] [--view <id>] [--relayout <view-id>|all]
  [--save [--force]] [--out <folder>]
node <skill folder>/scripts/zumen.mjs --install
```

The model folder is read relative to the folder you run from, and so are the project and its `diagrams/`.

- `--view <id>` renders and checks one view only, for a quicker round on it; the `.drawio` still holds every view.
- `--relayout` may be given more than once.
- `--out <folder>` writes somewhere other than the draft or saved folder; a normal run needs it never.

For each view the run prints `<view-id> (<title>): clean` or `<n> problems`, then one `problem:` line per problem,
`moved: <element-id> (added)` or `(shifted)`, `routed again: <arrows>`, and the paths of the light and dark PNGs.
`Note:` lines say when a view was laid out afresh instead of merged with `layout.json`, and why. It ends with
`Output folder: <path>` and `Run time: <seconds> s`.

| Exit | Meaning | What you do |
| --- | --- | --- |
| 0 | every drawn view is clean | read the PNGs, deliver |
| 1 | check problems | fix the model, run again |
| 2 | the model or the arguments are wrong: a validation error (`file:line: message`), an unknown `--view` (the views are listed), a model with no view of its own, a layout LikeC4 could not compute, an unknown glyph name (the message names the element and lists close names), a save or a run that would replace a different diagram | fix the line named, or the glyph, or pick a listed view, or split the view named |
| 3 | the environment: Node older than 22, npm or the network, packages that do not load; also any stack trace from the skill's own scripts or a style outside the drawing subset | for the environment, say what failed and stop; for a stack trace or a style outside the subset, see [When the skill is at fault](#when-the-skill-is-at-fault) |
| 4 | LikeC4's output has a shape the run does not know | remove a `break`, `try`, `catch`, `finally` or `else` block (see [references/likec4.md](references/likec4.md)); otherwise it is a defect of the skill |

A problem line names what is wrong and where. The usual fixes, all in the model:

| The problem says | Change |
| --- | --- |
| a title, technology or description is too long | shorten it to the limit in [Words](#words) |
| a label has no straight stretch, or no clear place | more spacing in `autoLayout`, another direction, or fewer relations between the same boxes |
| an arrow crosses, detours, runs side by side or meets a card along its side | `rank` the ends, turn the direction, drop a relation the view does not need |
| words overlap, or a line passes within 12 px of words | more spacing, or split the view |
| reads as a credit, or as AI slop | say the plain fact |

## Words

- A card title is up to 22 characters; a technology one or two words, up to 20 characters; a description one plain
  sentence, up to 60 characters (wrapped to three lines at most). The run reports anything longer.
- A relation's label is a verb phrase from the source's side ("Reads and writes", "Charges cards"), its technology in
  the body (`{ technology 'SQL' }`).
- Use the project's own names for things, and the words a reader already knows.
- The caption and the alt text go in your reply, not in the picture.

The picture must read as made by a careful engineer:

- Write no credit, signature or watermark anywhere (no "generated by", model or tool names), in the model, the
  caption, the alt text or the file names, even when asked to brand the picture. When a request asks for one, draw
  without it and say so in one line.
- Keep words plain and specific: no buzzwords (seamless, robust, powerful, leverage, next-generation), no emoji, no
  exclamation marks, no filler. The check refuses them in any text.
- A number, a version or a size appears only when the project states it.

## Checklist

Copy this into your work and tick it for each diagram:

```
- [ ] Intent settled or assumptions stated; for a whole codebase, map.md written and the checkpoint answered
- [ ] Every element and relation traceable to a file or to the user's words; libraries left out
- [ ] Every element of a kind from spec.c4, or from kinds.c4 when no C4 kind fits; technology in each relation's body
- [ ] The views answer the question: the standard set, or the focus views with titles naming the focus
- [ ] Every view prints "clean", or each remaining problem is named with its reason
- [ ] A view still unclean after three rounds was split
- [ ] Light and dark PNGs read; nothing overlapping, every label readable, no page far too wide
- [ ] Changes made only in the model; moved elements and routes routed again reported
- [ ] No credit, watermark or tool name; no buzzword, emoji or exclamation mark
- [ ] The light PNG shown, with a caption and an alt text per view
- [ ] Saved on approval (or at the end of an unattended run); nothing left in temp
```

## Gotchas

- The first install outlasts a default command timeout: run `--install` alone, with a long timeout or in the
  background, before the first run.
- A relation's second quoted string is its description, not its technology; the technology goes in the body.
- Every box is fixed at LikeC4's 240 x 135 by `assets/spec.c4`. Copy it unchanged; a changed `size`, `sizing` or
  `shape` breaks the cards. A kind C4 lacks (an ML model, a pipeline) goes in your own `kinds.c4` beside it, with its
  colour, glyph and name, as [references/likec4.md](references/likec4.md) shows.
- A dynamic step with a relation behind it in the model shows the relation's technology; a step without one shows
  the `technology` in its body, or none.
- LikeC4's automatic `index` view is never drawn; define your own views.
- Keep `--name` the same on every run of one diagram, or the run writes into another draft folder.

## When the skill is at fault

When something fails because of this skill, not because of the request, the project or the machine, offer to report it
where the skill is kept. A fault of the skill is a script that crashes or rejects valid input, a check that passes
what a rule here forbids, two instructions or an instruction and a sample that disagree, or a rule followed to the
letter that gives a wrong result. A missing Node, browser or network, a fact the request lacks, or a slip of yours
that a second try fixes is not one.

1. Finish the user's task, or set it aside, first: the report never replaces it.
2. Look for the same report: `gh issue list --repo exdsgift/shuji-skills --state all --search "<words of the error>"`.
   When one exists, offer a comment with what is new instead of a new issue.
3. Draft it: the title `zumen-diagrams: <what fails, in a few words>`, and a body with what you ran, what happened (the
   error text), what you expected and the rule or file here that says so, the agent and system, and a diff when you
   know the cause. Leave the user's work out: no path outside the skill, and no code, names, numbers or diagram text
   from their project. Describe the input in general words ("a flowchart with a quoted label holding a colon") or
   write a minimal one of your own.
4. Show the draft and ask once: "This looks like a defect in zumen-diagrams. Open this issue on
   github.com/exdsgift/shuji-skills?" Post nothing before a yes. A no ends it, and you do not ask again about the same
   fault.
5. On a yes, run `gh issue create --repo exdsgift/shuji-skills --title "<title>" --body-file -` with the draft and
   give the link. Without `gh`, or signed out, give the user
   `https://github.com/exdsgift/shuji-skills/issues/new?template=skill-defect.yml&skill=zumen-diagrams` to open, with
   the draft to paste.
