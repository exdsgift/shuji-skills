# The look

Read this when you read a rendered PNG and want to know whether what you see is intended, or before you set a colour,
a line style or an icon in the model. The converter draws everything below from the model; nothing here is drawn by
hand, and the only levers are the model's words, kinds, glyphs, the style keys listed at the end, and the layout knobs
in [views.md](views.md).

## Page and header

- One `.drawio` holds every view, one page each; each colour is a `light-dark()` pair, so one file serves both themes.
  The renderer writes `<view-id>-light` and `<view-id>-dark`, as SVG and as PNG at 2x.
- Top left: a blue eyebrow in capitals, then the view's title, bold, 24 px. The eyebrow follows the view:
  `C4 · SYSTEM CONTEXT` for an unscoped element view, `C4 · CONTAINERS` for a view `of` a software system,
  `C4 · COMPONENTS` for a view `of` a container, `C4 · DYNAMIC`, `C4 · DEPLOYMENT`.
- The caption and the alt text are not drawn: they go in your reply.

## Tokens

| Role | Light | Dark |
| --- | --- | --- |
| page | `#FFFFFF` | `#000000` |
| compartment (a boundary) | `#F2F2F7` | `#1C1C1E` |
| card | `#FFFFFF` | `#2C2C2E` |
| ink (titles) | `#1D1D1F` | `#FFFFFF` |
| muted (type line, description, boundary name, legend) | `#6E6E73` | `#98989F` |
| arrow | `#AEAEB2` | `#8E8E93` |
| arrow label | `#48484A` | `#D1D1D6` |
| loop frame | `#FFCC00` | `#FFD60A` |

Type is Instrument Sans at 400 and 600, embedded in the SVGs; the PNGs are drawn from the same font files.

## Cards

A card is 240 px wide and all cards of a view share one height: 58 + 17 for each line of the longest description in
the view (one to three) + 12. A longer description therefore makes every card of the view taller.

- A 32 px tile in the kind's colour with a white glyph, top left.
- The title, 14 px bold, beside the tile.
- The type line under it, 11 px muted: `[Container: FastAPI]`, the kind's word, then the technology when there is one.
- The description, 12 px muted, wrapped to at most three lines under the tile.

| Kind | Tile | Default glyph | Type word |
| --- | --- | --- | --- |
| `person` | indigo `#5856D6` / `#5E5CE6` | `user` | Person |
| `softwareSystem` | blue `#007AFF` / `#0A84FF` | `box` | Software System |
| `container` | blue | `server` | Container |
| `component` | blue | `puzzle` | Component |
| `database` | teal `#30B0C7` / `#40C8E0` | `database` | Database |
| `queue` | purple `#AF52DE` / `#BF5AF2` | `layers` | Queue |
| `externalSystem` | grey `#8E8E93` | `globe` | External System |

A kind of your own (declared in `kinds.c4`, see [likec4.md](likec4.md)) takes its `color`, its `glyph` and its
`notation` as the type word; without them, the container's blue, `server` and its id title-cased.

Grey means external, and only that. A better glyph per element (`app-window` for a web UI, `cpu` for a worker,
`smartphone` for a mobile app, `clock` for a scheduler) goes in the model as `metadata { glyph '<name>' }`; the glyph
is any Lucide icon name.

## Boundaries

A software system or container drawn with its children is a compartment: grey, round corners, no outline, a header
row with the kind's glyph in its colour and `NAME · SOFTWARE SYSTEM` in small capitals. A boundary inside another is
outlined instead of filled. Arrow labels inside a compartment take its grey behind them.

A view's `group` is a compartment too, always with a dashed outline, headed `NAME · GROUP` with the `group` glyph in
grey. It holds no kind, so the legend leaves it out.

## Arrows

Grey, 1.5 px, orthogonal with rounded corners and a small solid head, pinned to the card's sides. The label sits on
the line on two rows, the verb and then `[technology]`, 11 px, with the surface's colour behind it so the line breaks
around the words. An arrow that stands for several relations lists their labels and technologies. Where two arrows
must cross, the later one jumps the other with a small arc.

## Dynamic views

- As a sequence: one header card per actor in a row on top, thin dashed grey lifelines, each step a horizontal arrow
  labelled with its number, its verb and its technology ("3. Charges the card [HTTPS]"). A loop frame is dashed in
  the loop yellow with `LOOP` and its condition; `alt`, `opt` and `par` frames are dashed grey, with a dashed divider
  between the branches of an `alt`. Rows follow the order of the steps, so a sequence is drawn afresh every run.
- As a diagram: cards and arrows as in the other views, each arrow's label numbered the same way.

## Deployment views

Environments and nodes are nested compartments: the outer one filled, the inner ones outlined, each headed
`NAME · <KIND>`. The deployed containers are cards inside the innermost node.

## Provider icons

Only when the user names a provider ("a C4 deployment on AWS"), write `icon aws:<name>`, `icon azure:<name>`,
`icon gcp:<name>` or `icon tech:<name>` on the elements that are that provider's services. The card's tile then shows
the official icon, embedded in the `.drawio` as an image, instead of the coloured tile and glyph; the rest of the card
is unchanged. An unknown name is a check problem, `unknown icon "aws:<name>"`. Without a named provider, leave icons
out: the colour by kind is the default look.

## Legend

One row under the picture: a tile and the type word of each kind the view draws, then a sample arrow and
`Relationship [technology]`. It is built from the view, so it never needs editing. A sequence page (a dynamic view
shown as a sequence) has no legend.

Two things to look at in the PNGs:

- A brand logo from the cloud icons can be dark on the dark cards of the dark theme (the user asked for them): check the
  dark PNG.
- A page far wider than tall reads badly: turn the view (`autoLayout`) or split it.

## Style keys the converter honours

| Where | Key | Effect |
| --- | --- | --- |
| element or kind, in the model, `kinds.c4` or a view's `style` / `with` | `color` | the tile takes that colour instead of the kind's: `amber` or `orange` (amber `#FF9500` / `#FF9F0A`), `blue`, `indigo`, `green` (`#34C759` / `#30D158`), `red` (`#FF3B30` / `#FF453A`), `pink` (`#FF2D55` / `#FF375F`), `teal` or `sky` (teal), `purple`, `gray`, `muted` or `slate` (grey). `orange`, `teal`, `purple` and `pink` need their `color` line in `kinds.c4` first ([likec4.md](likec4.md)). Any other name keeps the kind's colour |
| relation, in the model | `line` | `dashed` or `dotted`; solid when unset |
| boundary (an element that holds others), in the model or a view's `style` / `with` | `border` | `dashed` draws a dashed outline, for a logical grouping; any other value, and `border` on a card, changes nothing |

Use `color amber` to make one element stand out ("make the queue stand out"); keep grey for external systems, since a
reader takes grey to mean external. Red reads as danger or failure: keep it for what the user calls critical. Green,
pink and the others suit a kind of your own. Use a dashed line for an asynchronous relation when the view mixes both kinds and
the difference matters. Every other style key (shape, size, opacity, a card's border, a relation's colour, icons other
than the provider icons above) leaves the picture unchanged: every element stays a card.

## The drawing subset

The renderer draws a closed subset of draw.io styles and stops with an error on anything outside it, so a page never
renders wrong in silence. The converter writes only this subset; an error naming a style outside it is a defect of the
skill, not of the model.

`SUBSET`, as the renderer declares it:

- bare styles: `text`, `line`
- keys: `fillColor`, `fillOpacity`, `strokeColor`, `strokeWidth`, `dashed`, `dashPattern`, `rounded`, `arcSize`,
  `absoluteArcSize`, `shadow`, `shadowColor`, `shadowOpacity`, `shadowOffsetX`, `shadowOffsetY`, `shadowBlur`,
  `rotation`, `direction`, `shape`, `image`, `imageAspect`, `aspect`, `overflow`, `html`, `fontFamily`, `fontSource`,
  `fontSize`, `fontColor`, `fontStyle`, `align`, `verticalAlign`, `spacing`, `spacingLeft`, `spacingRight`,
  `spacingTop`, `spacingBottom`, `labelBackgroundColor`, `edgeStyle`, `endArrow`, `endFill`, `endSize`,
  `startArrow`, `exitX`, `exitY`, `exitDx`, `exitDy`, `entryX`, `entryY`, `entryDx`, `entryDy`, `jumpStyle`,
  `jumpSize`
- restricted values: `shape` is `rect`, `rhombus` or `image`; `edgeStyle` is `orthogonalEdgeStyle`; `endArrow` is
  `none` or `block`; `startArrow` is `none`; `endFill` is `1`; `html` is `0`; `aspect` is `fixed`; `imageAspect` is
  `0`; `overflow` is `fill`; `rounded`, `absoluteArcSize`, `dashed` and `shadow` are `0` or `1`; `align` is `left`,
  `center` or `right`; `verticalAlign` is `top`, `middle` or `bottom`; `direction` is `south`, `north`, `east` or
  `west`, on a line only; `fontFamily` is `Instrument Sans` or `IBM Plex Mono`; `fontSource` is a Google Fonts URL;
  `jumpStyle` is `arc` and `jumpSize` is `10`
- also refused: italic or underlined `fontStyle`, `rotation` on a line, a text or an image, and an edge without an
  `endArrow`
