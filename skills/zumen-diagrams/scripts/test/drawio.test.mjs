import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { writeDrawio, parseDrawio, styleString, parseStyle } from "../engine/drawio.mjs";

const pages = [{
  id: "p1", name: "Context & <more>",
  cells: [
    { id: "a", parent: "1", kind: "vertex", value: 'A & B <x> "q"\nline 2', style: { rounded: "1", fillColor: "#fff" }, geo: { x: 10, y: 20, width: 100, height: 50 } },
    { id: "b", parent: "1", kind: "vertex", value: "B", style: {}, geo: { x: 300, y: 20, width: 100, height: 50 } },
    { id: "e", parent: "1", kind: "edge", value: "uses", style: { endArrow: "block" }, source: "a", target: "b",
      geo: { x: 0, y: 0, width: 0, height: 0, relative: true, points: [[150, 45], [250, 45]], offset: [3, -4] } },
  ],
}];

test("round trip", () => {
  const xml = writeDrawio(pages);
  assert.match(xml, /<mxCell id="0"\/>/);
  assert.match(xml, /<mxCell id="1" parent="0"\/>/);
  assert.match(xml, /&#xa;/);
  assert.deepEqual(parseDrawio(xml), pages);
});

test("style helpers", () => {
  assert.equal(styleString({ a: "1", b: "x" }), "a=1;b=x;");
  assert.deepEqual(parseStyle("a=1;b=x;"), { a: "1", b: "x" });
  assert.deepEqual(parseStyle(""), {});
});

test("edge size, nested vertex, two pages round trip; bare style tokens", () => {
  const two = [
    { id: "p1", name: "One", cells: [
      { id: "g", parent: "1", kind: "vertex", value: "", style: { text: null, html: "1" }, geo: { x: 0, y: 0, width: 300, height: 200 } },
      { id: "n", parent: "g", kind: "vertex", value: "in", style: { line: null }, geo: { x: 5, y: 6, width: 50, height: 20 } },
      { id: "e", parent: "1", kind: "edge", value: "l", style: {}, source: "g", target: "n",
        geo: { x: 0, y: 0, width: 40, height: 16, relative: true, offset: [2, 3] } },
    ] },
    { id: "p2", name: "Two", cells: [] },
  ];
  assert.deepEqual(parseDrawio(writeDrawio(two)), two);
  assert.equal(styleString(parseStyle("text;html=1;fontSize=12;")), "text;html=1;fontSize=12;");
});

test("bare token is null, empty value stays empty", () => {
  assert.deepEqual(parseStyle("text;html=1;"), { text: null, html: "1" });
  assert.equal(styleString(parseStyle("text;")), "text;");
  assert.equal(styleString(parseStyle("fillColor=;")), "fillColor=;");
  assert.deepEqual(parseStyle("fillColor=;"), { fillColor: "" });
});

test("bento roadmap.drawio parses with bare tokens and round-trips every style", () => {
  const file = path.resolve(import.meta.dirname, "../../../bento-diagrams/showcase/roadmap.drawio");
  const xml = fs.readFileSync(file, "utf8");
  const cells = parseDrawio(xml).flatMap((p) => p.cells);
  assert.equal(cells.length, 111);
  assert.equal(cells.filter((c) => c.style.text === null).length, 38);
  assert.equal(cells.filter((c) => c.style.line === null).length, 44);
  for (const m of xml.matchAll(/ style="([^"]*)"/g)) {
    const s = m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    assert.equal(styleString(parseStyle(s)), s.endsWith(";") || !s ? s : s + ";", s); // only a missing trailing ";" is normalised
  }
});

test("free-standing edge keeps sourcePoint and targetPoint", () => {
  const free = [{ id: "p", name: "P", cells: [
    { id: "e", parent: "1", kind: "edge", value: "", style: { endArrow: "block" },
      geo: { x: 0, y: 0, width: 0, height: 0, relative: true, sourcePoint: [10, 20], targetPoint: [38.5, 20] } },
  ] }];
  const xml = writeDrawio(free);
  assert.match(xml, /as="sourcePoint"/);
  assert.deepEqual(parseDrawio(xml), free);
});
