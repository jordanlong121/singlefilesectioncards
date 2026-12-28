// The Table and Tree layouts' model: the note's outline and its rows.
import { parseTableOutline, tableRows, tableLineText, tableWrapText, tableOneLineMarkdown, filterTableOutline, searchFold, fitTree } from "./.tmp/main.js";
import assert from "assert";
import { t } from "./harness.mjs";

const L = (s) => s.split("\n");

const NOTE = L(`---
tags: [a]
---
Intro line one.

Intro line two.

# Alpha
alpha text
## Alpha one
one text
## Alpha two
### Alpha two deep
deep text
# Beta
## Beta one
# Gamma
gamma text only
`);

t("parseTableOutline: nests by rank, keeps each heading's own text, skips frontmatter", () => {
  const o = parseTableOutline(NOTE);
  assert.equal(o.depth, 3);
  assert.deepEqual(o.roots.map((r) => r.title), ["Alpha", "Beta", "Gamma"]);
  const alpha = o.roots[0];
  assert.deepEqual(alpha.children.map((c) => c.title), ["Alpha one", "Alpha two"]);
  assert.equal(NOTE.slice(alpha.textStart, alpha.textEnd).join("\n"), "alpha text");
  const deep = alpha.children[1].children[0];
  assert.equal(deep.title, "Alpha two deep");
  assert.equal(deep.level, 3);
  assert.equal(NOTE.slice(deep.textStart, deep.textEnd).join("\n"), "deep text");
  // Beta one has no text: an empty range right after its heading.
  const betaOne = o.roots[1].children[0];
  assert.equal(betaOne.textStart, betaOne.headingLine + 1);
  assert.equal(betaOne.textEnd, betaOne.textStart);
  // The preamble is the text between the properties block and the first heading, trimmed.
  assert.equal(NOTE.slice(o.preamble.textStart, o.preamble.textEnd).join("\n"), "Intro line one.\n\nIntro line two.");
});

t("parseTableOutline: an H3 under an H1 nests directly (no empty H2 column); fenced #'s aren't headings", () => {
  const o = parseTableOutline(L("# Top\n### Deep\ntext\n```\n# not a heading\n```\n## Mid"));
  assert.equal(o.depth, 2);
  assert.deepEqual(o.roots[0].children.map((c) => c.title), ["Deep", "Mid"]);
  assert.equal(o.preamble, null);
});

t("parseTableOutline: no headings — just a preamble, or nothing", () => {
  const o = parseTableOutline(L("just text\nmore"));
  assert.equal(o.depth, 0);
  assert.deepEqual(o.roots, []);
  assert.deepEqual(o.preamble, { textStart: 0, textEnd: 2 });
  const empty = parseTableOutline(L("\n\n"));
  assert.equal(empty.preamble, null);
  assert.equal(empty.roots.length, 0);
});

t("tableRows: a parent spans its children's rows, plus one for its own text; leaves span the spare columns", () => {
  const o = parseTableOutline(NOTE);
  const rows = tableRows(o, NOTE);
  // preamble, Alpha(own) + Alpha one + Alpha two deep, Beta one, Gamma = 6 rows
  assert.equal(rows.length, 6);
  const [pre, alphaOwn, alphaOne, alphaTwo, betaOne, gamma] = rows;
  assert.deepEqual(pre.cells.map((c) => c.kind), ["preamble", "text"]);
  assert.equal(pre.cells[0].colSpan, 3);
  // Alpha's heading cell leads its first row and spans three rows: its own text, Alpha one, Alpha two deep.
  assert.equal(alphaOwn.cells[0].kind, "heading");
  assert.equal(alphaOwn.cells[0].text, "Alpha");
  assert.equal(alphaOwn.cells[0].rowSpan, 3);
  assert.deepEqual(alphaOwn.cells.slice(1).map((c) => [c.kind, c.colSpan]), [["pad", 2], ["text", 1]]);
  assert.equal(alphaOwn.cells[2].text, "alpha text");
  // Alpha one is a leaf under Alpha at column 1: its heading spans the two remaining heading columns.
  assert.deepEqual(alphaOne.cells.map((c) => [c.kind, c.text, c.rowSpan, c.colSpan]), [
    ["heading", "Alpha one", 1, 2],
    ["text", "one text", 1, 1],
  ]);
  // Alpha two has one child and no own text: its cell spans that one row, then the child's cells.
  assert.deepEqual(alphaTwo.cells.map((c) => [c.kind, c.text, c.rowSpan, c.colSpan]), [
    ["heading", "Alpha two", 1, 1],
    ["heading", "Alpha two deep", 1, 1],
    ["text", "deep text", 1, 1],
  ]);
  assert.deepEqual(betaOne.cells.map((c) => [c.kind, c.text, c.rowSpan, c.colSpan]), [
    ["heading", "Beta", 1, 1],
    ["heading", "Beta one", 1, 2],
    ["text", "", 1, 1],
  ]);
  assert.deepEqual(gamma.cells.map((c) => [c.kind, c.text, c.colSpan]), [
    ["heading", "Gamma", 3],
    ["text", "gamma text only", 1],
  ]);
  // Every text cell names the lines it shows, so an edit can write them back.
  const deepText = alphaTwo.cells[2];
  assert.deepEqual(NOTE.slice(...deepText.range), ["deep text"]);
});

t("tableRows: every row fills the same number of columns", () => {
  const o = parseTableOutline(NOTE);
  const width = o.depth + 1;
  // Replay the rowspans: a grid of occupied cells, row by row.
  const taken = [];
  tableRows(o, NOTE).forEach((row, r) => {
    let col = 0;
    for (const cell of row.cells) {
      while (taken[r]?.[col]) col++;
      for (let dr = 0; dr < cell.rowSpan; dr++) {
        taken[r + dr] = taken[r + dr] ?? [];
        for (let dc = 0; dc < cell.colSpan; dc++) taken[r + dr][col + dc] = true;
      }
      col += cell.colSpan;
    }
    while (taken[r]?.[col]) col++;
    assert.equal(col, width, `row ${r} ends at column ${col}`);
  });
});

t("tableLineText: blank lines dropped, the rest on one line", () => {
  assert.equal(tableLineText("- [ ] a   task\n\n  second\t line \n"), "- [ ] a task · second line");
  assert.equal(tableLineText(""), "");
  assert.equal(tableLineText("\n \n"), "");
});

t("tableWrapText: blank lines dropped, the rest kept as lines", () => {
  assert.equal(tableWrapText("- [ ] a   task\n\n  second\t line \n"), "- [ ] a task\nsecond line");
  assert.equal(tableWrapText(""), "");
});

t("tableOneLineMarkdown: continuation lines join their block; lists, blanks, fences and headings keep theirs", () => {
  assert.equal(tableOneLineMarkdown("Slow start, which\napparently counts.\n- [ ] task one\n  continued\n- [x] task two"), "Slow start, which apparently counts.\n- [ ] task one continued\n- [x] task two");
  assert.equal(tableOneLineMarkdown("para\n\nnext para\n#### Head\n> quote\nmore quote"), "para\n\nnext para\n#### Head\n> quote more quote");
  assert.equal(tableOneLineMarkdown("```\ncode\nmore\n```\nafter"), "```\ncode\nmore\n```\nafter");
});

t("filterTableOutline: rows that fit by name, text, a name above, or something below; empty query is the whole outline", () => {
  const o = parseTableOutline(NOTE);
  assert.strictEqual(filterTableOutline(o, NOTE, "  "), o);
  // "deep" sits only in Alpha two deep's text: Alpha and Alpha two stay as its path, without their own text rows.
  const f = filterTableOutline(o, NOTE, "DEEP");
  assert.deepEqual(f.roots.map((r) => r.title), ["Alpha"]);
  assert.equal(f.roots[0].textEnd, f.roots[0].textStart, "Alpha's own text row goes");
  assert.deepEqual(f.roots[0].children.map((c) => c.title), ["Alpha two"]);
  assert.equal(f.roots[0].children[0].children[0].title, "Alpha two deep");
  assert.equal(f.depth, 3);
  // A heading matched by name keeps everything under it, text rows included.
  const g = filterTableOutline(o, NOTE, "alpha");
  assert.deepEqual(g.roots.map((r) => r.title), ["Alpha"]);
  assert.ok(g.roots[0].textEnd > g.roots[0].textStart);
  assert.deepEqual(g.roots[0].children.map((c) => c.title), ["Alpha one", "Alpha two"]);
  // The preamble stays only when its own text fits.
  assert.ok(filterTableOutline(o, NOTE, "intro").preamble);
  assert.equal(filterTableOutline(o, NOTE, "gamma").preamble, null);
  assert.deepEqual(filterTableOutline(o, NOTE, "gamma").roots.map((r) => r.title), ["Gamma"]);
  const none = filterTableOutline(o, NOTE, "zzz");
  assert.deepEqual(none.roots, []);
  assert.equal(none.depth, 0);
});

t("filterTableOutline and searchFold: accents don't matter, as in Obsidian 1.15's suggestions", () => {
  assert.equal(searchFold("Café RÉSUMÉ Ωμέγα"), "cafe resume ωμεγα");
  const N = L("# Café plans\nespresso notes\n# Other\ntext");
  const o = parseTableOutline(N);
  assert.deepEqual(filterTableOutline(o, N, "cafe").roots.map((r) => r.title), ["Café plans"]);
  assert.deepEqual(filterTableOutline(o, N, "CAFÉ").roots.map((r) => r.title), ["Café plans"]);
});

t("fitTree: the cards share the pane's height, each branch by its own crowding", () => {
  const n = (natural, kids = []) => ({ natural, min: Math.min(natural, 48), pad: 8, kids });
  const height = (x) => x.pad + Math.max(x.cap, x.kids.reduce((s, k) => s + height(k), 0));
  const sum = (list) => list.reduce((s, x) => s + height(x), 0);
  // Room for all: nothing is held back.
  const roomy = [n(100, [n(60), n(200)])];
  fitTree(roomy, 700);
  assert.deepEqual([roomy[0].cap, ...roomy[0].kids.map((k) => k.cap)], [100, 60, 200]);
  // Too tall: the short one keeps its height, the long two split the rest, and it fits.
  const tight = [n(2000, [n(60), n(900), n(1500)])];
  fitTree(tight, 700);
  const [a, b, c] = tight[0].kids.map((k) => k.cap);
  assert.equal(a, 60);
  assert.ok(Math.abs(b - c) < 0.1 && b > 300, `${b} ${c}`);
  assert.ok(sum(tight) <= 700 && sum(tight) > 699, String(sum(tight)));
  assert.ok(tight[0].cap > 680, "the parent has its whole column to itself");
  // One crowded branch leaves the other's card its share.
  const mixed = [n(50, Array.from({ length: 6 }, () => n(400))), n(50, [n(400)])];
  fitTree(mixed, 700);
  assert.ok(sum(mixed) <= 700);
  // More headings than fit: the least of each, and the pane has to scroll.
  const many = Array.from({ length: 40 }, () => n(300));
  fitTree(many, 700);
  assert.ok(many.every((x) => x.cap === 48));
  fitTree([], 700);
});
