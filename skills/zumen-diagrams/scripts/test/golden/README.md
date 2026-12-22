# Golden exports

Made once with draw.io desktop 32.4.1 (Windows). Tests compare the renderer against them and never run draw.io.

- `shop.drawio`: the fixture `scripts/test/fixtures/shop/` laid out by LikeC4 (`likec4 export json`), converted to bento's
  C4 look with the spike converter (`--variant v2`), edge label boxes sized from the fonts.
  The legend's free-standing arrow (no source or target, drawn from sourcePoint and targetPoint) is kept.
- `roadmap.drawio`: bento's `showcase/roadmap.drawio`, unchanged.
- `<name>-p<N>.drawio.svg`: draw.io's SVG export of page N, the geometry reference
  (`draw.io.exe -x -f svg -e -b 0 -p <N> -o <name>-p<N>.drawio.svg <name>.drawio`).
- `<name>-p<N>-light.png`: the pixel reference. draw.io's own PNG lacks the web fonts, so it is bento's render
  (`node skills/bento-diagrams/scripts/render.mjs <name>.drawio --out <dir>`): the draw.io SVG shown in Chrome with
  Instrument Sans, 16 px padding, scale 2. Only the light PNG is kept.
- `jump.drawio`: four free-standing edges with `jumpStyle=arc;jumpSize=10`, made with the converter's style (finished the same way as `shop.drawio`), one jump each way: a rightward, a leftward and an upward line hopping edges drawn before them. Fits the renderer's line jump: the line stops 5.5 px short, bulges 7.15 px (a vertical line right, a horizontal line up, whichever way it runs) and resumes 5.5 px after; only `jumpSize=10` is fitted.
