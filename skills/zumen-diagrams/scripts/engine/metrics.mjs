import fs from "node:fs";
import path from "node:path";

const FACES = { sans400: "instrument-sans-400", sans600: "instrument-sans-600", mono400: "ibm-plex-mono-400", mono600: "ibm-plex-mono-600" };

/** fontkit reads the WOFF2 directly; the base64 is kept for embedding in SVGs. */
export function loadFonts(assetsDir, fontkit) {
  const fonts = { woff2: {} };
  for (const [key, file] of Object.entries(FACES)) {
    const buf = fs.readFileSync(path.join(assetsDir, "fonts", `${file}.woff2`));
    fonts[key] = fontkit.create(buf);
    fonts.woff2[key] = buf.toString("base64");
  }
  return fonts;
}

export function createMetrics(fonts) {
  const face = ({ bold = false, mono = false }) => fonts[`${mono ? "mono" : "sans"}${bold ? 600 : 400}`];
  const width = (text, font) => {
    const f = face(font);
    return (f.layout(text).advanceWidth * font.size) / f.unitsPerEm;
  };
  const fit = (line, maxWidth, font) => {
    let t = line;
    while (t && width(t + "…", font) > maxWidth) t = t.slice(0, -1).trimEnd();
    return t + "…";
  };
  // A word wider than maxWidth is cut at the character that keeps each piece within it.
  const split = (word, maxWidth, font) => {
    const out = [];
    let cur = "";
    for (const ch of word) {
      if (cur && width(cur + ch, font) > maxWidth) { out.push(cur); cur = ch; } else cur += ch;
    }
    return [...out, cur];
  };
  // Breaks at spaces; over-wide words are cut. Past 3 lines the third ends with "…".
  const wrap = (text, maxWidth, font) => {
    const lines = [];
    for (const word of text.split(/\s+/).filter(Boolean).flatMap((w) => split(w, maxWidth, font))) {
      const last = lines.length - 1;
      if (last >= 0 && width(`${lines[last]} ${word}`, font) <= maxWidth) lines[last] += ` ${word}`;
      else lines.push(word);
    }
    if (lines.length <= 3) return lines;
    const third = lines.slice(2).join(" ");
    return [lines[0], lines[1], fit(third, maxWidth, font)];
  };
  const missingGlyphs = (text, font) => {
    const f = face(font);
    return [...new Set([...text])].filter((ch) => /\S/.test(ch) && !f.hasGlyphForCodePoint(ch.codePointAt(0)));
  };
  return { width, wrap, missingGlyphs };
}
