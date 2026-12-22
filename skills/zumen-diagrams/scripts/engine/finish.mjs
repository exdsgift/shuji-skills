import { parseStyle } from "./drawio.mjs";

// from skills/bento-diagrams/scripts/render.mjs (SOFT_SHADOW): one black layer, 4 px down with a 10 px blur
export const SOFT_SHADOW = "shadowColor=light-dark(#000000,#000000);shadowOpacity=8;shadowOffsetX=0;shadowOffsetY=4;shadowBlur=10;";

/** Sizes each filled edge label's background to its words and softens card shadows, in place. */
export function finishPage(page, metrics) {
  for (const c of page.cells) {
    const st = c.style;
    if (c.kind === "vertex" && st.shadow === "1" && st.shadowColor === undefined) Object.assign(st, parseStyle(SOFT_SHADOW));
    if (c.kind !== "edge" || !c.value.trim() || (st.labelBackgroundColor ?? "none") === "none") continue;
    const size = Number(st.fontSize) || 12, lines = c.value.trim().split("\n"), font = { size, bold: (Number(st.fontStyle) & 1) === 1, mono: /mono/i.test(st.fontFamily ?? "") };
    c.geo.width = Math.ceil(Math.max(...lines.map((l) => metrics.width(l, font)))) + 16;
    c.geo.height = size + 2 + (lines.length - 1) * Math.ceil(size * 1.2);
    st.overflow = "fill";
  }
}
