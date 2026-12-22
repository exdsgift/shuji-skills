# Changelog

What changed in zumen-diagrams, newest first. There are no version numbers: each push to `main` is a release, and
`npx skills update` or `claude plugin update shuji@shuji` brings it.

## 2026-12-22

- Lenses: the agent can answer a question across the C4 levels (who owns what, what is exposed, where personal data
  goes, what is asynchronous, what breaks if one part fails) with tags in the model and a view that picks by them. A
  view one card wide now widens to its title instead of cutting it.
- A view's `group 'Name' { include ... }` is drawn as a dashed compartment headed `NAME · GROUP`, nested groups
  included, and keeps its place across runs like any boundary. Before, a group was headed `@GROUP` with a container
  glyph, called "@Group" in the legend, and an empty one was drawn as a card.
- A kind C4 lacks (an ML model, a serverless function, a data pipeline) can be declared in the model's `kinds.c4` with
  its own tile colour, glyph and name, shown on the card's type line and in the legend. Green, red and pink join the
  tile colours; the docs no longer offer `teal`, `purple` or `orange` without the `color` line LikeC4 needs for them.
- First release. The agent writes a LikeC4 model of your project, and the skill lays out and draws C4 context,
  container, component, dynamic (as a sequence or a diagram) and deployment views in the bento look, as one `.drawio`
  with a page per view plus light and dark PNG and SVG.
- The pictures are checked on geometry, so nothing overlaps; a view is done when the check prints `clean`.
- After an edit to the model, only what the edit touched moves: positions are kept per view in `layout.json`.
- A run ends with `diagrams/<name>/` holding the model, the `.drawio`, `layout.json` and the views.
- A model kept inside your project is not copied into `diagrams/<name>/`: it stays where it is. A run never writes into a
  `diagrams/<name>/` that holds a different diagram (`--force` overrides), and removes the pictures of views the model no
  longer has.
- An unknown glyph is reported as a model error (exit 2) naming the element, not as a crash.
- Before it draws, the agent asks who reads the diagram and what it answers, and for a whole codebase it writes a map
  first. Cloud provider icons are used only when you name the provider.
- A C4 diagram asked for as Mermaid text, or an architecture picture not framed as C4, stays with sumi-diagrams and
  bento-diagrams.
