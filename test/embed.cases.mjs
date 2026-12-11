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
	matchingEmbedBody,
	describeEmbedSet,
	embedDateRange,
	normalizeEmbedDate,
	followFolderRename,
	inEmbedFolder,
} from "./.tmp/main.js";
import { t } from "./harness.mjs";
import assert from "assert";

const spec = (over = {}) => ({ file: "A/Road.md", folder: "", level: 2, title: "Goals", nth: 1, tag: "", filter: "", notTag: "", notFilter: "", any: false, matchOnly: false, tasks: "", date: "", color: "", under: "", picks: [], sort: "", limit: 0, style: "card", view: "text", zoom: 100, showTitle: true, chain: [], ...over });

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

t("embed: every set rule is written to the block and read back", () => {
	const full = setSpec({ tag: "a", notTag: "b/c", filter: "x y", notFilter: "z", tasks: "due", date: "last-14", color: "red", under: "# Top", sort: "newest", limit: -5, view: "grid" });
	assert.deepStrictEqual(parseEmbedSpec(formatEmbedSpec(full)), full);
	const picked = setSpec({ picks: [{ title: "A", nth: 1 }, { title: "A", nth: 2 }, { title: "C: d", nth: 1 }] });
	assert.deepStrictEqual(parseEmbedSpec(formatEmbedSpec(picked)), picked);
	const folder = setSpec({ file: "", folder: "Projects/Open", tasks: "open" });
	assert.deepStrictEqual(parseEmbedSpec(formatEmbedSpec(folder)), folder);
	assert.strictEqual(parseEmbedSpec("folder: /\nlevel: 2").folder, "/");
	assert.strictEqual(parseEmbedSpec("file: A\nlevel: 2\ndate: Last 7 days\nlimit: 3\ntasks: nonsense").date, "last-7");
	assert.strictEqual(parseEmbedSpec("file: A\nlevel: 2\nlimit: last 3").limit, -3);
});

t("embed: date ranges", () => {
	const day = "2026-12-09"; // a Wednesday
	assert.deepStrictEqual(embedDateRange("today", day), [day, day]);
	assert.deepStrictEqual(embedDateRange("this-week", day), ["2026-12-07", "2026-12-13"]);
	assert.deepStrictEqual(embedDateRange("last-7", day), ["2026-12-03", day]);
	assert.deepStrictEqual(embedDateRange("next-30", day), [day, "2027-01-07"]);
	assert.deepStrictEqual(embedDateRange("this-month", day), ["2026-12-01", "2026-12-31"]);
	assert.deepStrictEqual(embedDateRange("past", day), ["", "2026-12-08"]);
	assert.strictEqual(embedDateRange("dated", day), null);
	assert.strictEqual(normalizeEmbedDate("This Week"), "this-week");
	assert.strictEqual(normalizeEmbedDate("whenever"), "");
});

const journal = [
	"# Work", "## 2026-12-09 Wed", "- [ ] call #a", "- [x] done",
	"## 2026-12-08 Tue", "- [ ] late 📅 2026-12-01", "- [ ] also", "- [ ] third",
	"## 2026-11-30 Mon", "- [x] all done",
	"# Home", "## 2026-12-10 Thu", "nothing #a", "## Someday", "- [ ] due 📅 2026-12-09",
];
const pickTitles = (over, opts = {}) => selectEmbedSections(journal, setSpec(over), { today: "2026-12-09", ...opts }).map((s) => s.title.replace(/^2026-/, ""));

t("embed: a set narrowed by tasks, dates, color, parent and exclusions", () => {
	assert.deepStrictEqual(pickTitles({ tasks: "open" }), ["12-09 Wed", "12-08 Tue", "Someday"]);
	assert.deepStrictEqual(pickTitles({ tasks: "overdue" }), ["12-08 Tue"]);
	assert.deepStrictEqual(pickTitles({ tasks: "due" }), ["12-08 Tue", "Someday"]);
	assert.deepStrictEqual(pickTitles({ tasks: "done" }), ["11-30 Mon"]);
	assert.deepStrictEqual(pickTitles({ tasks: "none" }), ["12-10 Thu"]);
	assert.deepStrictEqual(pickTitles({ date: "today" }), ["12-09 Wed"]);
	assert.deepStrictEqual(pickTitles({ date: "this-week" }), ["12-09 Wed", "12-08 Tue", "12-10 Thu"]);
	assert.deepStrictEqual(pickTitles({ date: "last-7" }), ["12-09 Wed", "12-08 Tue"]);
	assert.deepStrictEqual(pickTitles({ date: "dated" }).length, 4);
	assert.deepStrictEqual(pickTitles({ under: "Home" }), ["12-10 Thu", "Someday"]);
	assert.deepStrictEqual(pickTitles({ under: "# Work", tasks: "open" }), ["12-09 Wed", "12-08 Tue"]);
	assert.deepStrictEqual(pickTitles({ under: "## Work" }), []);
	assert.deepStrictEqual(pickTitles({ tag: "a", notFilter: "nothing" }), ["12-09 Wed"]);
	assert.deepStrictEqual(pickTitles({ notTag: "a", tasks: "open" }), ["12-08 Tue", "Someday"]);
	const colors = { "## Someday": "red", "## 2026-12-08 Tue": "blue" };
	assert.deepStrictEqual(pickTitles({ color: "red" }, { colors }), ["Someday"]);
	assert.deepStrictEqual(pickTitles({ color: "any" }, { colors }), ["12-08 Tue", "Someday"]);
	assert.deepStrictEqual(pickTitles({ color: "any" }), []);
});

t("embed: a set sorted, cut to a few, or picked by hand", () => {
	assert.deepStrictEqual(pickTitles({ limit: 2 }), ["12-09 Wed", "12-08 Tue"]);
	assert.deepStrictEqual(pickTitles({ limit: -2 }), ["12-10 Thu", "Someday"]);
	assert.deepStrictEqual(pickTitles({ sort: "reverse", limit: 1 }), ["Someday"]);
	assert.deepStrictEqual(pickTitles({ sort: "newest" }), ["12-10 Thu", "12-09 Wed", "12-08 Tue", "11-30 Mon", "Someday"]);
	assert.deepStrictEqual(pickTitles({ sort: "oldest", limit: 1 }), ["11-30 Mon"]);
	assert.deepStrictEqual(pickTitles({ sort: "tasks", limit: 1 }), ["12-08 Tue"]);
	assert.deepStrictEqual(pickTitles({ sort: "title" })[4], "Someday");
	assert.deepStrictEqual(pickTitles({ picks: [{ title: "Someday", nth: 1 }, { title: "2026-12-09 Wed", nth: 1 }, { title: "Gone", nth: 1 }], tag: "zzz", limit: 1 }), ["Someday", "12-09 Wed"]);
});

t("embed: sets say what they show", () => {
	assert.strictEqual(describeEmbedSet(setSpec({ tasks: "open", sort: "newest", limit: 5 })), "First 5 H2 sections with open tasks (newest first)");
	assert.strictEqual(describeEmbedSet(setSpec({ limit: -3 })), "Last 3 H2 sections");
	assert.strictEqual(describeEmbedSet(setSpec({ picks: [{ title: "A", nth: 1 }, { title: "B", nth: 1 }] })), "2 picked H2 sections");
	assert.strictEqual(describeEmbedSet(setSpec({ date: "last-14", notTag: "x", under: "# Work" })), "H2 sections not tagged #x from the last 14 days under “Work”");
});

t("embed: picks and the under rule follow a heading rename; folder sets follow the folder", () => {
	const picked = setSpec({ picks: [{ title: "A", nth: 1 }, { title: "B", nth: 1 }] });
	assert.deepStrictEqual(followHeadingRename(picked, 2, "B", "Bee").picks, [{ title: "A", nth: 1 }, { title: "Bee", nth: 1 }]);
	assert.strictEqual(followHeadingRename(picked, 3, "B", "Bee"), null);
	assert.strictEqual(followHeadingRename(setSpec({ under: "# Work" }), 1, "Work", "Job").under, "# Job");
	assert.strictEqual(followHeadingRename(setSpec({ under: "Work" }), 1, "Work", "Job").under, "Job");
	assert.strictEqual(followHeadingRename(setSpec({ under: "# Work" }), 2, "Work", "Job"), null);
	const folder = setSpec({ file: "", folder: "P/Open" });
	assert.strictEqual(followFolderRename(folder, "P", "Q").folder, "Q/Open");
	assert.strictEqual(followFolderRename(folder, "P/Open", "P/Shut").folder, "P/Shut");
	assert.strictEqual(followFolderRename(folder, "P/Op", "X"), null);
	assert.strictEqual(followFileRename(folder, "P/Open/a.md", "P/Open/b.md"), null);
	assert.ok(inEmbedFolder("P/Open/a.md", "P/Open") && inEmbedFolder("a.md", "/") && !inEmbedFolder("P/Opener/a.md", "P/Open"));
});

t("embed: set rules combine as all of them (AND) or any of them (OR)", () => {
	// All of them is the default: open tasks AND the tag.
	assert.deepStrictEqual(pickTitles({ tasks: "open", tag: "a" }), ["12-09 Wed"]);
	assert.deepStrictEqual(pickTitles({ tasks: "open", tag: "a", any: true }), ["12-09 Wed", "12-08 Tue", "12-10 Thu", "Someday"]);
	assert.deepStrictEqual(pickTitles({ tasks: "done", date: "today", any: true }), ["12-09 Wed", "11-30 Mon"]);
	assert.deepStrictEqual(pickTitles({ tasks: "done", under: "Home", any: true }), ["11-30 Mon", "12-10 Thu", "Someday"]);
	// Exclusions hold either way.
	assert.deepStrictEqual(pickTitles({ tasks: "open", tag: "a", any: true, notFilter: "nothing" }), ["12-09 Wed", "12-08 Tue", "Someday"]);
	assert.deepStrictEqual(pickTitles({ tasks: "overdue", date: "today", any: true, notTag: "a" }), ["12-08 Tue"]);
	// With one rule, or none, the choice changes nothing.
	assert.deepStrictEqual(pickTitles({ tasks: "open", any: true }), pickTitles({ tasks: "open" }));
	assert.deepStrictEqual(pickTitles({ any: true }).length, 5);
	// Several tags are a rule each.
	const multi = ["## A", "#x #y", "## B", "#x", "## C", "#y/z", "## D", "none"];
	const names = (over) => selectEmbedSections(multi, setSpec(over)).map((s) => s.title);
	assert.deepStrictEqual(names({ tag: "x y" }), ["A"]);
	assert.deepStrictEqual(names({ tag: "x y", any: true }), ["A", "B", "C"]);
	assert.deepStrictEqual(names({ notTag: "x y" }), ["D"]);
});

t("embed: the AND/OR choice and several tags are written, read back and described", () => {
	const or = setSpec({ any: true, tag: "waiting blocked", notTag: "done x", tasks: "open" });
	assert.strictEqual(formatEmbedSpec(or).split("\n").slice(2, 5).join("|"), "match: any|tag: #waiting #blocked|not_tag: #done #x");
	assert.deepStrictEqual(parseEmbedSpec(formatEmbedSpec(or)), or);
	assert.strictEqual(parseEmbedSpec("file: A\nlevel: 2\nmatch: OR\ntags: #a, b").any, true);
	assert.strictEqual(parseEmbedSpec("file: A\nlevel: 2\nmatch: OR\ntags: #a, b").tag, "a b");
	assert.strictEqual(parseEmbedSpec("file: A\nlevel: 2\nmatch: all").any, false);
	assert.strictEqual(describeEmbedSet(setSpec({ tag: "waiting", tasks: "open" })), "H2 sections tagged #waiting with open tasks");
	assert.strictEqual(describeEmbedSet(setSpec({ tag: "waiting", tasks: "open", any: true })), "H2 sections tagged #waiting or with open tasks");
	assert.strictEqual(describeEmbedSet(or), "H2 sections tagged #waiting or #blocked or with open tasks, not tagged #done or #x");
	assert.strictEqual(describeEmbedSet(setSpec({ tag: "a b" })), "H2 sections tagged #a and #b");
	assert.strictEqual(describeEmbedSet(setSpec({ tasks: "open", any: true })), "H2 sections with open tasks");
});

t("embed: a card can show only the paragraphs that meet the rules", () => {
	const lines = [
		"## Calls", "Intro text.", "", "- [ ] ring Ana #waiting", "  - nested note", "- [x] done one #waiting", "- [ ] plain open", "",
		"A paragraph #waiting", "still it.", "", "```", "- [ ] fenced #waiting", "```",
		"## Tagged #waiting", "- [ ] a", "", "words",
	];
	const [calls, tagged] = parseSections(lines, 2);
	const part = (section, over) => matchingEmbedBody(section, setSpec({ matchOnly: true, ...over }), "2026-12-09");
	// Off, hand-picked, or with nothing to narrow by: the section is drawn whole.
	assert.strictEqual(matchingEmbedBody(calls, setSpec({ tag: "waiting" })), null);
	assert.strictEqual(part(calls, {}), null);
	assert.strictEqual(part(calls, { date: "today", color: "red" }), null);
	assert.strictEqual(part(calls, { tag: "waiting", picks: [{ title: "Calls", nth: 1 }] }), null);
	// A tag: its items (with what is nested) and paragraphs; the list stays one list.
	assert.deepStrictEqual(part(calls, { tag: "waiting" }), {
		text: "- [ ] ring Ana #waiting\n  - nested note\n- [x] done one #waiting\n\nA paragraph #waiting\nstill it.",
		hidden: 3, // a tag inside a code fence is not a tag
		tasks: [0, 1],
	});
	// Open tasks AND the tag, in the same paragraph.
	assert.deepStrictEqual(part(calls, { tag: "waiting", tasks: "open" }), { text: "- [ ] ring Ana #waiting\n  - nested note", hidden: 5, tasks: [0] });
	// Open tasks OR the text.
	assert.deepStrictEqual(part(calls, { filter: "INTRO", tasks: "open", any: true }), { text: "Intro text.\n\n- [ ] ring Ana #waiting\n  - nested note\n- [ ] plain open", hidden: 3, tasks: [0, 2] });
	assert.deepStrictEqual(part(calls, { tasks: "done" }).tasks, [1]);
	assert.deepStrictEqual(part(calls, { tag: "nope" }), { text: "", hidden: 6, tasks: [] });
	// A rule the heading meets holds for the whole section.
	assert.strictEqual(part(tagged, { tag: "waiting" }), null);
	assert.deepStrictEqual(part(tagged, { tag: "waiting", tasks: "open" }), { text: "- [ ] a", hidden: 1, tasks: [0] });
	assert.strictEqual(part(tagged, { filter: "tagged" }), null);
	// A section whose rules are met only by different paragraphs has nothing to show: it is left out.
	const split = ["## A", "- [ ] open", "- [x] done #waiting", "## B", "- [ ] open #waiting", "## C #waiting", "- [ ] open"];
	const names = (over) => selectEmbedSections(split, setSpec({ tag: "waiting", tasks: "open", ...over })).map((x) => x.title);
	assert.deepStrictEqual(names({}), ["A", "B", "C #waiting"]);
	assert.deepStrictEqual(names({ matchOnly: true }), ["B", "C #waiting"]);
	assert.deepStrictEqual(names({ matchOnly: true, any: true }), ["A", "B", "C #waiting"]);
	// Written and read back.
	const s = setSpec({ tag: "waiting", matchOnly: true });
	assert.ok(formatEmbedSpec(s).includes("\nshow: matching\n"));
	assert.deepStrictEqual(parseEmbedSpec(formatEmbedSpec(s)), s);
	assert.strictEqual(parseEmbedSpec("file: A\nlevel: 2\nshow: all").matchOnly, false);
});
