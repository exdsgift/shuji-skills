---
name: bento-diagrams
description: Designs any engineering or software diagram in the bento style, Apple's system look on a white or black page, picking the composition that fits the request, from swimlanes, stage columns, nested topologies, hub and spoke, trees, layered stacks, sequences, data models and state machines to roadmaps, comparison matrices and mind maps, all built from the same cards with a coloured icon tile, a bold title and short lines, with yellow decisions and loops, green outcomes, Instrument Sans, one .drawio file that follows the light and dark themes, checked so nothing overlaps. Use it whenever someone asks to draw, design, redraw, restyle or tidy up a diagram, flowchart, architecture, process, pipeline, org chart, roadmap or map of anything, even if they name no style. Not for Mermaid or for a diagram kept as text in Markdown, which sumi-diagrams draws. C4 diagrams (context, container, component, dynamic, deployment) go to zumen-diagrams.
---

# Bento diagrams

Each thing sits in its own compartment, and the arrangement carries the meaning: soft grey compartments hold the
things, cards say what each thing is, thin arrows say what moves, and a few coloured outlines say how a path ends. The
look is Apple's system UI, minimal, tidy and quiet. The composition changes with the question: a swimlane for who does what, a tree for who reports to whom, nested boxes for
where things run, a timeline for when.

The target is in [samples/](samples/): reviewed pictures, most named after their composition (`-compact` marks the
compact density, `-light` the light theme, the rest are dark), and three from a large real system: a decision ladder
(`provisioning-failover`), a tree with hanging columns (`skypilot-cluster-on-kubernetes`) and a data model
(`skypilot-state-model`). Look at the one closest to the request before you start. Every rule below gives its reason, so you can judge the cases it does not
cover.

## The language every composition shares

- The page is white in the light theme and black in the dark one, drawn as a background so the picture looks the
  same wherever it is shown.
- A header sits top left: a small blue eyebrow in capitals ("RELEASE FLOW", or "FLOW 2 OF 6" in a series), a bold
  title that says what the picture shows, and one muted line under it.
- Compartments (lanes, columns, regions, layers) are soft grey with round corners and no outline. Each has a name in
  small capitals, after a Lucide glyph in its colour.
- Cards are white on the light page and dark grey on the black one, with no outline and a soft shadow in the light
  theme only. A card has a solid tile in a system colour with a white glyph, a bold title and one or two short muted
  lines. Cards carry no numbers: the arrows and the reading direction give the order, and the caption tells it in
  prose. Cards in one picture share one size.
- An outline is the only place colour marks a card: green for an outcome, red for a stop, a grey dash for a step that
  is a flow of its own, an orange dash for an option still open or an optional part, blue for work in progress. An
  ending's tile may repeat its outline's colour (a red tile on a stop), one way for every ending in a picture. A
  decision is a diamond with a yellow outline.
- Arrows are grey, 2 px, orthogonal with rounded corners and a small solid head; one that goes back to an earlier
  step is yellow and dashed. A label sits on its arrow with the compartment's colour behind it, so the line breaks
  around the words.
- A caption under the picture tells the story in a sentence or two, and a legend row shows every kind of card,
  outline and line the picture uses, and nothing else.
- Type is Instrument Sans at 400 and 600, IBM Plex Mono for a command, a path, a field or a value. One file serves
  both themes: every colour is a light and dark pair.
- Two densities share this language. The regular one has tall cards with two lines of detail, for a picture of up to
  about eight cards where each step needs explaining. The compact one has low cards with one line on a tighter grid,
  about 30 % smaller, for a picture with more cards, a wide pipeline, or one bound for a slide or a document page.
  Pick by those rules unless the request names one; when both apply, the number of cards decides, and a few cards
  whose facts need two lines stay regular even on a document page.

## Choose the composition

Read the request for its question, then pick the composition that answers it. Do not force a request into the
composition you used last: a roadmap drawn as swimlanes or an org chart drawn as a flow hides the answer.

| The question | Composition | Shape |
| --- | --- | --- |
| Who does what, in what order? A process, workflow, approval, release, incident response | Swimlanes | one horizontal band per actor, cards in columns by turn |
| What happens at each stage? A CI/CD or data pipeline, a funnel, a board | Stage columns | one vertical column per stage, its cards stacked inside, arrows from column to column |
| Where does each thing run? Deployment, network, cloud topology, Kubernetes | Nested containers | boxes inside boxes (cloud, region, network, subnet), cards inside the innermost |
| What does it connect to? Integrations, an event bus, a system in its context | Hub and spoke | one central card, its neighbours around it on a ring, one labelled arrow each |
| Who reports to whom, or what breaks down into what? Org chart, taxonomy, work breakdown | Tree | the root on top, each level a row below, elbow connectors with no heads |
| Which way do we go? Triage, a decision procedure, a troubleshooting guide | Decision tree | yellow diamonds for questions, answers on the arrows, outcome cards at the leaves |
| What sits on what? A tech stack, a layered architecture, a platform | Layered stack | full-width layers top to bottom, each a band of cards side by side, few or no arrows |
| Who calls whom, when? An API exchange, a protocol, an auth flow | Sequence | participants in a row on top, dashed lifelines, messages top to bottom |
| What holds what? A database, a domain model | Data model | entity cards with their fields in mono, crow's-foot relations with a verb |
| What states can it be in? An order, a ticket, a job | State machine | state cards with their status code in mono, transitions labelled with the event |
| When does it happen? A roadmap, a migration plan, a release calendar | Roadmap | a month axis on top, one band per workstream, bars as long as the work, milestones, a line for today |
| Which option is best? Vendors, databases, designs | Comparison matrix | options as column heads, criteria as rows, a verdict glyph and a few words per cell, a verdict row |
| What are the parts of an idea? Onboarding topics, a brainstorm, a domain overview | Mind map | the idea in the middle, branches to both sides in their colours, leaves as small cards |
| What does it consist of, side by side? Strategy pillars, a capability map, team charters | Pillars | one column per group, its cards stacked inside, no arrows and no numbers |
| How does a person get there? Signup, onboarding, support | Journey | stages as columns, rows for what the person does, sees and feels, pain points in red |

A request can mix two compositions: an architecture whose arrows tell a flow keeps its containers and lets its
arrows tell the order. When a process fits both swimlanes and stage columns, pick stage columns if every stage can end the process or
there are more than about seven steps, and swimlanes if the hand-offs between people are the point. When none fits,
use the language above on the plainest grid that answers the question. The exact geometry of each composition is in
[references/drawio.md](references/drawio.md).

## Tokens

These are Apple's system colours. Use them in any renderer.

| Role | Light | Dark | Used for |
| --- | --- | --- | --- |
| page | `#FFFFFF` | `#000000` | the background |
| compartment | `#F2F2F7` | `#1C1C1E` | lanes, columns, regions, layers, the label background on them |
| card | `#FFFFFF` | `#2C2C2E` | cards, diamonds, bars |
| divider | `#E5E5EA` | `#3A3A3C` | hairlines, a nested container's outline |
| ink | `#1D1D1F` | `#FFFFFF` | titles |
| muted | `#6E6E73` | `#98989F` | lines, compartment names, caption, legend |
| arrow | `#AEAEB2` | `#8E8E93` | arrows, the grey dash |
| arrow label | `#48484A` | `#D1D1D6` | words on an arrow |

| System colour | Light | Dark |
| --- | --- | --- |
| blue | `#007AFF` | `#0A84FF` |
| orange | `#FF9500` | `#FF9F0A` |
| green | `#34C759` | `#30D158` |
| purple | `#AF52DE` | `#BF5AF2` |
| indigo | `#5856D6` | `#5E5CE6` |
| teal | `#30B0C7` | `#40C8E0` |
| pink | `#FF2D55` | `#FF375F` |
| red | `#FF3B30` | `#FF453A` |
| yellow | `#FFCC00` | `#FFD60A` |
| grey | `#8E8E93` | `#8E8E93` |

Colour follows the actor or the group first, then the meaning. Give each compartment a system colour, and its cards'
tiles take that colour. Green, red, yellow and grey keep one meaning each in every picture (outcome, stop, decision or
loop, a flow of its own), so do not give them to a compartment. A card whose work differs from its group may take the
colour of its function: teal for data that moves, indigo for compute, pink for a screen or media. Never use colour
only to decorate. That leaves six colours for compartments (blue, orange, purple, indigo, teal, pink): with more
groups than that, group them further, or let groups of one kind share a colour and say so in the legend. A series of
pictures keeps one colour per actor, place or stage name throughout. With no compartments, colour follows the kind of
step, one colour per kind named in the legend, or blue for every tile when there is one kind. When every card carries
a product's icon, the icons carry no group colour and the compartments' glyphs and names carry the grouping. A timer's
orange tile clashes with an orange compartment: give that compartment another colour.

Cards cast a soft shadow: black at 8 %, 4 px down, blurred over 10 px. It reads on the white page and all but vanishes on
the black one, so a dark card never glows and stands out by its fill.

## Words

A card says what it is in a bold title of up to about 18 characters ("Run the checks") and one or two lines of up to
about 22 characters each ("lint, unit tests, build" / "in about six minutes"): who, how long, what goes in or out.
Use the words a reader already knows and plain verbs on arrows ("deploys", "if safe"); anything longer goes in the
caption. A name of code, a path or a value goes in mono (`status: paid`).

## No AI watermark, no AI slop

The picture must read as made by a careful engineer, never as generated.

- Never put a credit, a signature or a watermark anywhere: no "generated by AI", "made with Claude", "created with
  draw.io", "AI-generated", model names or tool names, in the picture, the caption, the alt text or the file name,
  for any reason, even when asked to brand the picture. The render script refuses such words.
- Words stay plain and specific. No buzzwords (seamless, robust, powerful, cutting-edge, leverage, empower, unlock,
  next-generation, AI-powered for something that is not), no emojis, no exclamation marks, no rhetorical or cute
  titles ("The magic of…", "Your journey to…"), no filler lines that say nothing ("and much more", "best practices").
  Every line on a card says a fact about that card.
- The visuals stay flat and quiet: no gradients, glows, neon, glassy or 3D effects, drop shadows in the dark theme,
  rainbow palettes or decorative icons. Never use sparkles, magic wands or stars to mean "AI": a model gets the
  glyph of what it does (a chat bubble, a brain, a bot) or its product's logo.
- No invented precision: a number, a version, a size or a date appears only when the source states it, and "no
  limit" only when the source shows a loop with no cap. When the
  source contradicts itself (five waits for eight attempts), draw what it states and point out the gap in your reply. An ending or
  a step that follows plainly from what the source says may be drawn; a claim, a target or a relation it does not
  make may not.
- Naming a product that is part of the system (a Claude card in an assistant's architecture) is a fact, not a
  credit. A company's own logo, when asked for, is fine; the tool or the model that drew the picture never is.
- A request for a tone ("inspiring", "make it pop", "futuristic") gets clarity, not effects: a direct title, a well
  told caption, and emphasis only from what the style already has (an outline, a milestone, today's line). When a
  request asks for a credit or for effects, draw without them and say so in one line in your reply; attribution, if
  it is needed, belongs in the deck's notes.
- The render script refuses a credit, the common buzzwords, an exclamation mark and an emoji in any text.

## Icons

- Lucide is the one glyph family (https://lucide.dev/icons, ISC licence): about 1,500 line icons with the same 2 px
  stroke and round ends, close to SF Symbols. On a tile the glyph is white; beside a compartment's name it is drawn in
  the compartment's colour. Never mix a second glyph family into the same picture.
- A product keeps its own logo, on a tile tinted with its brand colour at 13 % instead of a solid one, because a logo
  cannot turn white. Look in draw.io's own libraries for cloud services and Kubernetes, then LobeHub for AI brands and
  the cloud companies (https://icons.lobehub.com/), then Simple Icons for any other (https://simpleicons.org/). When
  no source has the logo, the card takes the Lucide glyph of its function and names the product in its title.
- Always draw the tile tinted: render.mjs measures each logo against it in both themes and turns it into a chip when
  the mark would fade, a light chip under a black or navy mark in the dark theme, a dark one under a yellow mark in
  the light theme.
- [scripts/icon.mjs](scripts/icon.mjs) fetches any of these and prints the draw.io style with the SVG embedded and
  recoloured.

The marks remain their owners' trademarks: use each one to name its product and never restyle it.

## Patterns inside a flow

- A decision is a diamond with a short question ("Healthy?"); each answer leaves by its own side, labelled with the
  answer. Keep it to two or three answers.
- A loop back is a yellow dashed arrow from the decision to the step it repeats, routed along a free band above the
  cards. Several loops share that line into one entry.
- A merge joins its arrows into one trunk before the card, so the card has one way in; a fan-out is the same trunk
  the other way. Parallel work forks from one card and joins at one card.
- A timer or an escalation is an arrow labelled with its condition ("after 24 h") into a card with an orange tile and
  a clock, timer or hourglass glyph.
- A retry with backoff is that timer card with two ways out: a yellow dashed loop back to the step it repeats, and an
  arrow labelled with the limit ("after attempt 8 fails") to the red ending that gives up. A retry with no limit has
  one way out, the loop, and its line says so ("every 30 s, no limit").
- A step that picks one of several alternatives (cost or time) is one card whose line is a row of grey pills, one per
  alternative, never a chain of cards that reads as more steps.
- An event that can happen in any state (a cancel) is one arrow that starts with a dot on the edge of the band and
  says so in its label ("cancel, from any running state"), never one arrow per state.
- A failure in swimlanes is a red ending in the band of the actor who stops the flow, in the first free column after
  the step that fails, however far along. A part that runs inside another actor's process is an outline box inside
  that actor's band, not a band of its own.
- A loop back runs along the top of the band it returns to, never through bands it does not touch.
- Boxes side by side take their own heights, and their cards stack from the top: a hole inside a box reads as
  something missing.
- A side step that leads back into the flow (block the failed choice, then try again) is an ordinary card, and the
  loop leaves it.
- A decision sits in the band of the actor whose answer decides it (the customer's endpoint answers, so "2xx within
  10 s?" sits in the customer's band); its answers then rise or fall into the bands that act on them.
- A step that is a flow of its own is a grey dashed card whose line names that flow ("replays: flow 3"); an option
  still open is an orange dashed card.
- An ending is an outlined card that says what the reader gets ("Promote to 100%: the release is done"): green when
  it succeeds, red when it stops. An outcome followed by more work is not an ending; draw the work, then the ending.
- Never number the cards, not even in a long flow: numbers turn a picture into a list and send the eye back and
  forth between the cards and the caption. The order comes from the arrows, the main path reading left to right or
  top to bottom, and a caption that tells it in prose without step numbers.

## Before drawing

Draw nothing until you know what the picture is for.

1. **Settle the intent.** From the request and the conversation, fix who will read the diagram, the question it
   answers, the scope (the whole system, one part, one flow), the kind of diagram, and what to stress and what to
   leave out. Ask only about what the request leaves open and what would change the picture. Ask one question at a
   time, each with your recommended answer, and write no file before the answer. With nobody to ask (a scheduled
   run, an evaluation), state your assumptions in the reply and go on.
2. **Map a whole codebase first.** When the request covers a whole codebase or repository, read
   [references/mapping.md](references/mapping.md) and write `map.md` in the draft folder (step 6 below) before any diagram file: the
   parts that run, the data stores, queues, external services, the people and systems that use it, and the flows
   between them, each with the file that shows it. Draw the picture from the map, not from a second reading of the code.
3. **Check in.** For a whole codebase, show a short summary of the map and of what you will draw (each picture, its
   question, what it leaves out) and wait for a yes or corrections before drawing. A request whose intent and scope
   are already clear goes straight on.

## Process

1. Fix the one question the picture answers and who reads it, and choose the composition. List the pieces, then cut:
   a piece the question does not need goes, and two pieces that always travel together become one card. A flow past
   about fourteen steps (endings included) splits into pictures, one question each, and the eyebrow numbers them
   ("FLOW 2 OF 5"). The pictures of a split flow share one density, the one the largest needs, and hand over through
   a grey dashed card that names the next picture ("continues: flow 2"); the next one opens with the same card, its
   line naming the picture before ("from flow 1"). Two pictures that answer two questions about one subject are not a
   split flow: each takes its own density. A map, a tree,
   a matrix or a pipeline whose stages a reader wants side by side may hold more, as long as every card keeps its size
   and nothing crowds.
2. Choose the density, name the compartments and give each its colour and glyph.
3. Lay the cards on the composition's grid in [references/drawio.md](references/drawio.md). Never shift a card off
   the grid to save space: the regular grid is most of what makes the picture calm.
4. Place every arrow last. Pin its exit and entry sides, and route it through the gaps with waypoints, so it crosses
   no card and as few other arrows as possible. A label needs a straight stretch of its own: put it where an arrow
   changes compartment or where a column is left free for it, never in a 22 px gap between two cards.
5. Write the caption, telling the order in prose with no step numbers, and build the legend from what the picture
   uses, sizing every word of it in one `node scripts/measure.mjs` call, not one call per word.
6. Work in a draft folder named for the picture (`<temp>/<name>/<name>.drawio`), not in the project. Iterate with
   `node scripts/render.mjs <name>.drawio --check`: it finishes the model in place (label backgrounds, soft shadows),
   exports and checks every page, and takes no screenshots, so a pass is quick. Fix what it reports and run it again
   until it prints "overlap check: clean".
7. Run `node scripts/render.mjs <name>.drawio` once, without `--check`. It writes the light and dark SVG and PNG into
   the draft folder beside the source. Read both PNGs, and fix what your eye finds (then `--check` again, and the full
   render once more).
8. Deliver: show the light PNG in your reply (attach it; when the interface cannot show images, give its absolute
   path), name the draft folder, and give the caption and a one-sentence alt text. When the user approves, save it with
   `node scripts/save.mjs <draft folder>`: it moves the folder to `diagrams/<name>/` at the project root (the nearest
   folder with a `.git`), or to `~/Downloads/diagrams/<name>/` outside a project, deletes the draft, and prints the
   final path. It refuses to replace a different diagram's folder unless you pass `--force`. When nobody can be asked,
   save at the end of the run. `map.md` is saved with the diagram, and a later edit of a saved diagram updates it. Leave nothing else behind: no previews, close-ups or copies elsewhere.

## Checklist

Copy this into your work and tick it for each picture, in both themes:

```
- [ ] The composition answers the question the request asks
- [ ] render.mjs prints "overlap check: clean"
- [ ] No arrow crosses a card, a compartment name or another arrow without need
- [ ] Every card has a tile and a glyph, from one glyph family; products keep their logos
- [ ] Every card holds a title and one or two short lines, and nothing wraps or spills
- [ ] No card carries a number, and the caption tells the order in prose without numbers
- [ ] Green, red, yellow and grey dash appear only with their meaning
- [ ] The legend shows every kind of card, outline and line in the picture, and nothing else
- [ ] The dark theme has no glow, no invisible logo and no unreadable text
- [ ] No credit, watermark or tool name anywhere; no buzzword, emoji or sparkle glyph
- [ ] The light PNG shown in the reply, the draft folder saved after approval, nothing left in temp
```

## Gotchas

- A label in the 22 px gap between two cards, or in the gap between two compartments, touches both sides. Give it a
  stretch of its own.
- A logo can vanish in one of the two themes. A white-only mark takes its brand colour; render.mjs puts a dark one
  (black, navy, a deep blue) on a light chip in the dark theme and a pale one (yellow, light cyan) on a dark chip in
  the light theme, and names a logo it leaves half faded.
- Near misses read as crowding even when nothing touches: render.mjs reports two words closer than 6 px on a row, a
  line within 12 px of words it does not carry, and a page whose margins differ because a cell is wider than its
  words.
- A gridline or a today line drawn as an ordinary arrow is reported for every card it crosses. Give it
  `bento=guide`, and stop it short of any words.
- A glyph drawn in `currentColor` turns black once embedded. The icon script colours it for you.
- An image of the picture takes its theme from the page around it or from the operating system, so check the themes
  with the previews the script writes, not with an `<img>`.
- A picture regenerated from scratch loses every hand fix. Once it exists, edit the cells in place.
- `--zoom` close-ups are for looking: `save.mjs` leaves them out of the saved folder.

## When the skill is at fault

When something fails because of this skill, not because of the request, the project or the machine, offer to report it
where the skill is kept. A fault of the skill is a script that crashes or rejects valid input, a check that passes
what a rule here forbids, two instructions or an instruction and a sample that disagree, or a rule followed to the
letter that gives a wrong result. A missing Node, draw.io app, browser or network, a fact the request lacks, or a slip
of yours that a second try fixes is not one.

1. Finish the user's task, or set it aside, first: the report never replaces it.
2. Look for the same report: `gh issue list --repo exdsgift/shuji-skills --state all --search "<words of the error>"`.
   When one exists, offer a comment with what is new instead of a new issue.
3. Draft it: the title `bento-diagrams: <what fails, in a few words>`, and a body with what you ran, what happened
   (the error text), what you expected and the rule or file here that says so, the agent and system, and a diff when
   you know the cause. Leave the user's work out: no path outside the skill, and no code, names, numbers or diagram
   text from their project. Describe the input in general words ("a swimlane with two decisions in one lane") or write
   a minimal one of your own.
4. Show the draft and ask once: "This looks like a defect in bento-diagrams. Open this issue on
   github.com/exdsgift/shuji-skills?" Post nothing before a yes. A no ends it, and you do not ask again about the same
   fault.
5. On a yes, run `gh issue create --repo exdsgift/shuji-skills --title "<title>" --body-file -` with the draft and
   give the link. Without `gh`, or signed out, give the user
   `https://github.com/exdsgift/shuji-skills/issues/new?template=skill-defect.yml&skill=bento-diagrams` to open, with
   the draft to paste.
