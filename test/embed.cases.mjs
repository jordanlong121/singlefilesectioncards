// Section embeds (src/embed.ts): reading and writing a block's lines, finding its
// section, and keeping blocks pointed at a renamed note or heading.
import {
	parseEmbedSpec,
	formatEmbedSpec,
	findEmbedSection,
	embedBlocks,
	rewriteEmbeds,
	followFileRename,
	followHeadingRename,
	markNestedEmbeds,
	embedBlockText,
	embedSubsections,
	parseSections,
	clampEmbedZoom,
	EMBED_VIEWS,
	hasEmbedBlock,
	isEmbedSet,
	selectEmbedSections,
	textTags,
	describeEmbedSet,
} from "./.tmp/main.js";
import { t } from "./harness.mjs";
import assert from "assert";

const spec = (over = {}) => ({ file: "A/Road.md", level: 2, title: "Goals", nth: 1, tag: "", filter: "", style: "card", view: "text", zoom: 100, showTitle: true, chain: [], ...over });

t("embed: a written block reads back as the same spec", () => {
	for (const s of [spec(), spec({ style: "text", showTitle: false, nth: 3 }), spec({ view: "grid", zoom: 130 }), spec({ view: "horizontal", level: 0 }), spec({ level: 0 }), spec({ title: "C# notes: part 2" })]) {
		assert.deepStrictEqual(parseEmbedSpec(formatEmbedSpec(s)), s);
	}
});

t("embed: a hand-written block needs only file and heading", () => {
	assert.deepStrictEqual(parseEmbedSpec('file: "Road"\nheading: Goals'), spec({ file: "Road", level: 0 }));
	assert.deepStrictEqual(parseEmbedSpec("File: Road\nheading: Goals\nlevel: h3\nSTYLE: Text\ntitle: hide"), spec({ file: "Road", level: 3, style: "text", showTitle: false }));
	assert.strictEqual(parseEmbedSpec("nothing here").file, "");
});

const note = ["# Top", "", "## Goals", "one", "", "### Goals", "deep", "", "## Other", "x", "", "## Goals", "two"];

t("embed: the section is found at its level, by title and position", () => {
	assert.strictEqual(findEmbedSection(note, spec()).section.body, "one\n\n### Goals\ndeep");
	assert.strictEqual(findEmbedSection(note, spec({ nth: 2 })).section.body, "two");
	assert.strictEqual(findEmbedSection(note, spec({ level: 3 })).section.body, "deep");
	assert.strictEqual(findEmbedSection(note, spec({ title: "Missing" })), null);
});

t("embed: a block with no level takes the shallowest heading of that title", () => {
	const found = findEmbedSection(note, spec({ level: 0 }));
	assert.strictEqual(found.level, 2);
	assert.strictEqual(found.section.headingLine, 2);
});

t("embed: a namesake that no longer exists falls back to the last one", () => {
	assert.strictEqual(findEmbedSection(note, spec({ nth: 9 })).section.body, "two");
});

const host = ["Intro", "```section-card", "file: A/Road.md", "heading: ## Goals", "style: card", "```", "", "````md", "```section-card", "file: A/Road.md", "heading: ## Goals", "```", "````", "~~~section-card", "file: B.md", "heading: # X", "~~~"].join("\n");

t("embed: blocks are found; an example inside a longer fence is not one", () => {
	const blocks = embedBlocks(host.split("\n"));
	assert.deepStrictEqual(blocks.map((b) => [b.start, b.end, b.spec.file]), [[1, 5, "A/Road.md"], [13, 16, "B.md"]]);
});

t("embed: a renamed note takes its blocks along and leaves the rest byte for byte", () => {
	const out = rewriteEmbeds(host, (s) => followFileRename(s, "A/Road.md", "Plans/Roadmap.md"));
	const lines = out.split("\n");
	assert.strictEqual(lines[2], "file: Plans/Roadmap.md");
	assert.strictEqual(lines[9], "file: A/Road.md"); // the example stays as written
	assert.strictEqual(lines[14], "file: B.md");
	assert.strictEqual(rewriteEmbeds(host, (s) => followFileRename(s, "Nope.md", "X.md")), host);
	assert.ok(followFileRename(spec({ file: "A/Road" }), "A/Road.md", "Z.md"));
});

t("embed: CRLF notes keep their line endings", () => {
	const crlf = host.replace(/\n/g, "\r\n");
	const out = rewriteEmbeds(crlf, (s) => followFileRename(s, "B.md", "C.md"));
	assert.ok(out.includes("file: C.md\r\n"));
	assert.ok(!/[^\r]\n/.test(out));
});

t("embed: a renamed heading is followed at its level only", () => {
	assert.deepStrictEqual(followHeadingRename(spec(), 2, "Goals", "Aims"), spec({ title: "Aims" }));
	assert.strictEqual(followHeadingRename(spec(), 3, "Goals", "Aims"), null);
	assert.strictEqual(followHeadingRename(spec({ title: "Other" }), 2, "Goals", "Aims"), null);
	assert.deepStrictEqual(followHeadingRename(spec({ level: 0 }), 2, "Goals", "Aims"), spec({ level: 0, title: "Aims" }));
});

t("embed: renaming one of several namesakes keeps every block on its section", () => {
	// The first of two "Goals" becomes "Aims": the block on the second is now the first.
	assert.deepStrictEqual(followHeadingRename(spec({ nth: 2 }), 2, "Goals", "Aims", 1, 1), spec({ nth: 1 }));
	// The second is renamed: the block on the first is untouched.
	assert.strictEqual(followHeadingRename(spec({ nth: 1 }), 2, "Goals", "Aims", 2, 1), null);
	// A heading renamed to "Goals" ahead of the existing one pushes its block along.
	assert.deepStrictEqual(followHeadingRename(spec(), 2, "Old", "Goals", 1, 1), spec({ nth: 2 }));
	assert.strictEqual(followHeadingRename(spec(), 2, "Old", "Goals", 1, 2), null);
});

t("embed: nested blocks are told what they sit inside, and say so when read", () => {
	const body = "text\n" + embedBlockText(spec({ file: "B.md" }));
	const marked = markNestedEmbeds(body, ["A.md#2:Goals:1"]);
	assert.deepStrictEqual(embedBlocks(marked.split("\n"))[0].spec.chain, ["A.md#2:Goals:1"]);
	assert.strictEqual(markNestedEmbeds("no blocks", ["x"]), "no blocks");
});

t("embed: the view takes the cards view's layout names, and defaults to the text as written", () => {
	const view = (v) => parseEmbedSpec(`file: A\nheading: B\nview: ${v}`).view;
	assert.strictEqual(view("Vertical"), "vertical");
	assert.strictEqual(view("grid aligned"), "aligned");
	assert.strictEqual(view("aligned"), "aligned");
	assert.strictEqual(view("Tight"), "tight");
	assert.strictEqual(view("as written"), "text");
	assert.strictEqual(view("nonsense"), "text");
	assert.ok(!formatEmbedSpec(spec()).includes("view:"));
	for (const { view: v } of EMBED_VIEWS) assert.strictEqual(parseEmbedSpec(formatEmbedSpec(spec({ view: v }))).view, v);
});

const tree = ["# One", "intro", "", "### early", "e", "", "## A", "a", "### A1", "a1", "", "## B", "```", "## not a heading", "```", "", "# Two", "## C", "c"];

t("embed: sub-sections are the shallowest headings under the section, and stop at its end", () => {
	const one = parseSections(tree, 1)[0];
	const subs = embedSubsections(tree, one, 1);
	assert.strictEqual(subs.level, 2);
	assert.deepStrictEqual(subs.sections.map((s) => s.title), ["A", "B"]);
	// A deeper heading ahead of the first sub-section stays with the text above them.
	assert.strictEqual(subs.preamble, "intro\n\n### early\ne");
	assert.strictEqual(subs.sections[0].body, "a\n### A1\na1");
	assert.ok(subs.sections[1].body.includes("## not a heading"));
});

t("embed: a section with nothing headed under it has no sub-sections", () => {
	const c = parseSections(tree, 2).find((s) => s.title === "C");
	assert.strictEqual(embedSubsections(tree, c, 2), null);
	const a = parseSections(tree, 2).find((s) => s.title === "A");
	assert.deepStrictEqual(embedSubsections(tree, a, 2).sections.map((s) => s.title), ["A1"]);
});

t("embed: zoom is a whole percent kept in range, and unwritten at 100", () => {
	assert.strictEqual(parseEmbedSpec("file: A\nheading: B\nzoom: 125%").zoom, 125);
	assert.strictEqual(parseEmbedSpec("file: A\nheading: B\nzoom: 9000").zoom, 250);
	assert.strictEqual(parseEmbedSpec("file: A\nheading: B\nzoom: tiny").zoom, 100);
	assert.strictEqual(clampEmbedZoom(10), 50);
	assert.ok(!formatEmbedSpec(spec()).includes("zoom:"));
});

t("embed: a note counts as holding an embed only for a real block", () => {
	assert.ok(hasEmbedBlock(host));
	assert.ok(!hasEmbedBlock("Talks about section-card blocks, has none."));
	assert.ok(!hasEmbedBlock("````md\n```section-card\nfile: A\nheading: B\n```\n````"));
	assert.ok(!hasEmbedBlock("```js\nconst x = 'section-card';\n```"));
});

const setSpec = (over = {}) => spec({ title: "", ...over });

t("embed: a block with a level and no heading is a set, and reads back the same", () => {
	const parsed = parseEmbedSpec("file: A/Road.md\nlevel: 2\ntag: #Risk\nfilter: dead slow\nview: grid");
	assert.ok(isEmbedSet(parsed));
	assert.deepStrictEqual(parsed, setSpec({ tag: "Risk", filter: "dead slow", view: "grid" }));
	for (const s of [setSpec(), setSpec({ tag: "work/urgent" }), setSpec({ filter: "a: b #c" }), setSpec({ tag: "x", filter: "y", view: "tight" })]) {
		assert.deepStrictEqual(parseEmbedSpec(formatEmbedSpec(s)), s);
	}
	assert.ok(!isEmbedSet(spec()));
	assert.ok(!isEmbedSet(spec({ title: "", level: 0 })));
});

t("embed: tags are read from text, not from headings, code, or bare numbers", () => {
	const tags = textTags("## Heading #one\ntext #Two/deep, (#three) and #4 and a#b\n```\n#code\n```\n- [ ] task #four_4");
	assert.deepStrictEqual([...tags].sort(), ["four_4", "one", "three", "two/deep"]);
});

const tagged = ["# Top", "## A", "about probes #risk", "## B", "calm #risk/low", "## C", "a Probe, no tag", "## D", "#other"];

t("embed: a set is the sections at its level, narrowed by tag and by text", () => {
	const titles = (over) => selectEmbedSections(tagged, setSpec(over)).map((s) => s.title);
	assert.deepStrictEqual(titles({}), ["A", "B", "C", "D"]);
	assert.deepStrictEqual(titles({ tag: "risk" }), ["A", "B"]); // a nested tag counts
	assert.deepStrictEqual(titles({ tag: "#RISK/low" }), ["B"]);
	assert.deepStrictEqual(titles({ filter: "PROBE" }), ["A", "C"]);
	assert.deepStrictEqual(titles({ tag: "risk", filter: "probe" }), ["A"]);
	assert.deepStrictEqual(titles({ tag: "nope" }), []);
	assert.deepStrictEqual(selectEmbedSections(tagged, setSpec({ level: 1 })).map((s) => s.title), ["Top"]);
});

t("embed: a set says what it shows", () => {
	assert.strictEqual(describeEmbedSet(setSpec()), "All H2 sections");
	assert.strictEqual(describeEmbedSet(setSpec({ tag: "risk", filter: "probe" })), "H2 sections tagged #risk containing “probe”");
});

t("embed: a set is left alone by a heading rename and follows a file rename", () => {
	assert.strictEqual(followHeadingRename(setSpec(), 2, "A", "B"), null);
	assert.deepStrictEqual(followFileRename(setSpec({ tag: "risk" }), "A/Road.md", "Z.md"), setSpec({ file: "Z.md", tag: "risk" }));
});
