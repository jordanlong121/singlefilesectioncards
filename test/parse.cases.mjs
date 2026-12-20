import { parseSections, sortSections, applyPinned, insertIntoSection, insertAfterBlock, insertionLine, detectDirection, normalizeHeading, isTodayTitle, titleHasDate, applyTemplatePlaceholders, toggleTaskLine, taskLineIndexes, resolveViewSettings, wheelDeltaToPixels, canScrollVertically, splitLinktext, pickHeadingLevel, planCardReuse, trimTrailingBlankLines, sectionDeleteRange, computeTabEdit, moveSection, moveSectionUnderHeading, moveHeadingRange, EditorHistory, sectionBlocks, movableBlocks, moveBlock, moveBlockBetween, rectsCollide, findFreeSpot, snapRect, sectionFromEdited, unfiledSection, parseCards, UNFILED_KEY, propertiesSection, propertiesMarkdown, PROPERTIES_KEY, parseYamlProperties, setYamlProperty, yamlScalar, removeBlock, bodyForRender, hexToTriplet, normalizePalette, PALETTE_PRESETS, contrastForeground, parseAncestorHeadings, hierarchyColumnItems, HIER_GAP_KEY, openTaskCount, headingLevelsIn, groupByAncestor, reverseGroups, blockStarred, toggleStarInLine, sectionHasStar, starInfo, titleToIso, dateHeadingLevel, titleDetectDate, mergeSections, retitledDateTitle, backgroundLightLayer, backgroundDesatLayer, gradientStops, gradientCss, gradientEndpoints , imageLinksIn, imageLinkSpans, urlLinksIn, heatmapDays, heatmapStreaks, deckExcerpt, sortTasksLayout, firstBodyTag, sectionTaskCount, splitCardFaces, flipMarkerLine, pickNearViewport, dueTaskSummary, groupCards, plannerBlockKey, plannerCards, wholeNoteSection, parsePeriod, shiftPeriod, formatPeriod, detectLevelSetup, alphanumericCompare, bareMonthIndex, firstDueTaskIndex, plannerColumnSplit, plannerCardWeight, structuredNoteMarkdown, structuredPlacements, structuredTitles, STRUCTURED_FORMATS, structuredNoteContent, headingsOnlyFormat, presetFromNote, levelCoverage, snapshotCanvasLayout, applyCanvasLayout, canvasLayoutEquals } from "./.tmp/main.js";
import fs from "fs";
import { fileURLToPath } from "url";

// The repo's sample vault stands in for a real single-file daily-notes vault.
const SAMPLE_NOTE = fileURLToPath(new URL("../sample-vault/Daily Notes 2026.md", import.meta.url));
import assert from "assert";

import { t } from "./harness.mjs";

const L = (s) => s.split("\n");

t("splits H3 sections and keeps nested content", () => {
  const secs = parseSections(L(`## Month
### 2026-08-06
- [ ] a
	- [ ] nested
#### sub
text
### 2026-08-05
- [ ] b`), 3);
  assert.equal(secs.length, 2);
  assert.equal(secs[0].title, "2026-08-06");
  assert.ok(secs[0].body.includes("#### sub"), "nested H4 stays inside the card");
  assert.equal(secs[1].body, "- [ ] b");
});

t("a higher-rank heading closes the section", () => {
  const secs = parseSections(L(`### one
body1
## New Month
### two
body2`), 3);
  assert.equal(secs[0].body, "body1");
  assert.equal(secs[0].endLine, 2);
});

t("ignores headings inside code fences", () => {
  const secs = parseSections(L(`### real
\`\`\`md
### fake
\`\`\`
tail`), 3);
  assert.equal(secs.length, 1);
  assert.ok(secs[0].body.includes("### fake"));
});

t("skips frontmatter", () => {
  const secs = parseSections(L(`---
title: x
### notaheading
---
### real`), 3);
  assert.equal(secs.length, 1);
  assert.equal(secs[0].title, "real");
});

t("raw round-trips exactly with the source lines", () => {
  const lines = L(`### h\na\nb\n\n### i\nc`);
  const secs = parseSections(lines, 3);
  for (const s of secs)
    assert.equal(s.raw, lines.slice(s.startLine, s.endLine).join("\n"));
});

t("alphanumeric sort is natural (2 before 10) both directions", () => {
  const mk = (t) => ({ title: t });
  const asc = sortSections(["Item 10", "Item 2", "item 1"].map(mk), "asc").map((s) => s.title);
  assert.deepEqual(asc, ["item 1", "Item 2", "Item 10"]);
  const desc = sortSections(["Item 10", "Item 2", "item 1"].map(mk), "desc").map((s) => s.title);
  assert.deepEqual(desc, ["Item 10", "Item 2", "item 1"]);
  const doc = sortSections(["b", "a"].map(mk), "doc").map((s) => s.title);
  assert.deepEqual(doc, ["b", "a"]);
});

t("sample vault: parses every H3 date section and sorts them chronologically", () => {
  const data = fs.readFileSync(SAMPLE_NOTE, "utf8");
  const lines = data.split(/\r?\n/);
  const secs = parseSections(lines, 3);
  assert.ok(secs.length >= 15, "expected the sample days, got " + secs.length);

  // Ascending sort must be monotonic, and must not add/drop/alter any section.
  const asc = sortSections(secs, "asc");
  const cmp = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  for (let i = 1; i < asc.length; i++)
    assert.ok(cmp.compare(asc[i - 1].title, asc[i].title) <= 0,
      "out of order: " + asc[i - 1].title + " then " + asc[i].title);
  assert.equal(asc.length, secs.length);
  assert.deepEqual([...asc].map(s => s.raw).sort(), [...secs].map(s => s.raw).sort());
  assert.deepEqual(sortSections(secs, "desc").map(s => s.title), [...asc].reverse().map(s => s.title));

  // Every section's raw text is exactly its own slice of the file.
  for (const s of secs) assert.equal(s.raw, lines.slice(s.startLine, s.endLine).join("\n"));
  assert.ok(parseSections(lines, 2).length >= 1, "H2 month grouping also parses");
});

t("simulated edit replaces only the target section", () => {
  const lines = L(`### a\n1\n### b\n2\n### c\n3`);
  const secs = parseSections(lines, 3);
  const target = secs[1];
  const out = lines.slice();
  out.splice(target.startLine, target.endLine - target.startLine, ...L("### b renamed\n22\n33"));
  assert.equal(out.join("\n"), "### a\n1\n### b renamed\n22\n33\n### c\n3");
});


// ---------- Create New Card: placement ----------

t("detects a descending (newest-first) file", () => {
  assert.equal(detectDirection(["2026-08-06", "2026-08-05", "2026-07-31"]), "desc");
  assert.equal(detectDirection(["2026-01-01", "2026-02-01", "2026-03-01"]), "asc");
});

t("normalizeHeading keeps typed #'s, otherwise applies the view level", () => {
  assert.equal(normalizeHeading("## Sprint 4", 3), "## Sprint 4");
  assert.equal(normalizeHeading("Sprint 4", 3), "### Sprint 4");
  assert.equal(normalizeHeading("  #### Deep  ", 3), "#### Deep");
  assert.equal(normalizeHeading("###", 2), "## ");
});

t("placement: top inserts before the first section, after frontmatter", () => {
  const lines = L(`---\nkey: v\n---\n## Month\n### 2026-08-06\na\n### 2026-08-05\nb`);
  assert.equal(insertionLine(lines, 3, "2026-08-07", "top"), 4);
  const noSections = L(`---\nkey: v\n---\nprose`);
  assert.equal(insertionLine(noSections, 3, "x", "top"), 3);
});

t("placement: bottom inserts after the last section's content", () => {
  const lines = L(`### a\n1\n### b\n2`);
  assert.equal(insertionLine(lines, 3, "c", "bottom"), 4);
});

t("placement: logical follows a descending file (new newest date goes to top)", () => {
  const lines = L(`### 2026-08-06\na\n### 2026-08-05\nb\n### 2026-07-31\nc`);
  assert.equal(insertionLine(lines, 3, "2026-08-07", "logical"), 0);  // before 08-06
  assert.equal(insertionLine(lines, 3, "2026-08-01", "logical"), 4);  // between 08-05 and 07-31
  assert.equal(insertionLine(lines, 3, "2026-01-01", "logical"), 6);  // oldest -> end
});

t("placement: logical follows an ascending file", () => {
  const lines = L(`### 2026-01-01\na\n### 2026-02-01\nb`);
  assert.equal(insertionLine(lines, 3, "2026-01-15", "logical"), 2);
  assert.equal(insertionLine(lines, 3, "2026-03-01", "logical"), 4);
  assert.equal(insertionLine(lines, 3, "2025-12-01", "logical"), 0);
});

t("sample vault: a newer date lands logically at the top of the newest-first file", () => {
  const data = fs.readFileSync(SAMPLE_NOTE, "utf8");
  const lines = data.split(/\r?\n/);
  const secs = parseSections(lines, 3);
  assert.equal(detectDirection(secs.map((s) => s.title)), "desc");

  // A date newer than anything in the file, so the expectation can't drift as the note grows.
  const title = "2099-12-31, Friday";
  assert.ok(!secs.some((s) => s.title === title), "fixture date must not already exist");

  const at = insertionLine(lines, 3, title, "logical");
  assert.equal(at, secs[0].startLine, "should go directly above the current newest section");

  const after = lines.slice();
  after.splice(at, 0, "### " + title, "");
  const reparsed = parseSections(after, 3);
  assert.equal(reparsed.length, secs.length + 1);
  assert.equal(reparsed[0].title, title);
  assert.equal(reparsed[0].body, "");
  assert.equal(reparsed[1].raw, secs[0].raw, "the previously-first section is unchanged");
  assert.equal(reparsed[reparsed.length - 1].raw, secs[secs.length - 1].raw, "last section unchanged");

  // A mid-range date lands between the right neighbours.
  const mid = insertionLine(lines, 3, "2026-07-25", "logical");
  const midAfter = lines.slice();
  midAfter.splice(mid, 0, "### 2026-07-25", "");
  const midParsed = parseSections(midAfter, 3);
  const i = midParsed.findIndex((s) => s.title === "2026-07-25");
  assert.ok(i > 0, "not first");
  assert.ok(midParsed[i - 1].title > "2026-07-25", "previous is newer: " + midParsed[i - 1].title);
  assert.ok(midParsed[i + 1].title < "2026-07-25", "next is older: " + midParsed[i + 1].title);
});

t("bottom/top on the real note keep every existing section intact", () => {
  const data = fs.readFileSync(SAMPLE_NOTE, "utf8");
  const lines = data.split(/\r?\n/);
  const before = parseSections(lines, 3);
  for (const placement of ["top", "bottom"]) {
    const at = insertionLine(lines, 3, "### zzz test", placement);
    const out = lines.slice();
    out.splice(at, 0, "### zzz test", "");
    const after = parseSections(out, 3);
    assert.equal(after.length, before.length + 1, placement + ": one new section");
    const kept = after.filter((s) => s.title !== "zzz test").map((s) => s.raw);
    assert.deepEqual(kept, before.map((s) => s.raw), placement + ": existing sections byte-identical");
  }
});

// ---------- today highlighting ----------

t("isTodayTitle matches an ISO date inside a heading", () => {
  assert.ok(isTodayTitle("2026-08-06, Thursday", "2026-08-06", "2026-08-06, Thursday"));
  assert.ok(isTodayTitle("2026-08-06", "2026-08-06", "2026-08-06, Thursday"));
  assert.ok(!isTodayTitle("2026-08-05, Wednesday", "2026-08-06", "2026-08-06, Thursday"));
});

t("isTodayTitle matches the configured non-ISO format", () => {
  assert.ok(isTodayTitle("Thursday, August 6", "2026-08-06", "Thursday, August 6"));
  assert.ok(isTodayTitle("Thursday, August 6 — travel", "2026-08-06", "Thursday, August 6"));
  assert.ok(!isTodayTitle("Wednesday, August 5", "2026-08-06", "Thursday, August 6"));
});

t("isTodayTitle ignores a too-short format so text headings never all match", () => {
  assert.ok(!isTodayTitle("Ideas", "2026-08-06", "6"));
  assert.ok(!isTodayTitle("Backlog", "2026-08-06", ""));
});

t("sample vault: exactly one card is today (2026-08-06)", () => {
  const data = fs.readFileSync(SAMPLE_NOTE, "utf8");
  const secs = parseSections(data.split(/\r?\n/), 3);
  const hits = secs.filter((s) => isTodayTitle(s.title, "2026-08-06", "2026-08-06, Thursday"));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].title, "2026-08-06, Thursday");
  // A day with no section yields no highlight rather than a wrong one.
  assert.equal(secs.filter((s) => isTodayTitle(s.title, "2026-08-07", "2026-08-07, Friday")).length, 0);
});

// ---------- clickable task checkboxes ----------

t("toggleTaskLine checks a task and appends the done date", () => {
  assert.equal(toggleTaskLine("- [ ] water the plants", "2026-08-06", true),
               "- [x] water the plants ✅ 2026-08-06");
  assert.equal(toggleTaskLine("- [ ] water the plants", "2026-08-06", false),
               "- [x] water the plants");
});

t("toggleTaskLine unchecks and strips the done date", () => {
  assert.equal(toggleTaskLine("- [x] file the expense report ✅ 2026-07-30", "2026-08-06", true),
               "- [ ] file the expense report");
  assert.equal(toggleTaskLine("- [X] upper case mark ✅ 2026-07-30", "2026-08-06", true),
               "- [ ] upper case mark");
});

t("toggleTaskLine preserves indentation, bullet style and inline metadata", () => {
  assert.equal(toggleTaskLine("\t- [ ] nested subtask", "2026-08-06", false), "\t- [x] nested subtask");
  assert.equal(toggleTaskLine("    * [ ] deep task", "2026-08-06", false), "    * [x] deep task");
  assert.equal(toggleTaskLine("1. [ ] numbered", "2026-08-06", false), "1. [x] numbered");
  assert.equal(toggleTaskLine("- [ ] tidy the shared drive #admin ", "2026-08-06", true),
               "- [x] tidy the shared drive #admin ✅ 2026-08-06");
  assert.equal(toggleTaskLine("- [ ] task [[Project Notes]] #writing", "2026-08-06", true),
               "- [x] task [[Project Notes]] #writing ✅ 2026-08-06");
});

t("toggleTaskLine round-trips: check then uncheck restores the original", () => {
  for (const line of ["- [ ] plain", "\t- [ ] nested #tag ", "- [ ] with [[link]]"]) {
    const checked = toggleTaskLine(line, "2026-08-06", true);
    assert.ok(/\[x\]/.test(checked));
    assert.equal(toggleTaskLine(checked, "2026-08-06", true), line.replace("[ ]", "[ ]").trimEnd());
  }
});

t("toggleTaskLine never rewrites a non-task line", () => {
  for (const line of ["plain text", "- bullet", "### 2026-08-06", "- [ incomplete", "  - [] no space"])
    assert.equal(toggleTaskLine(line, "2026-08-06", true), line);
});

t("taskLineIndexes counts rendered checkboxes only, skipping code fences", () => {
  const body = L(`- [ ] a\n\t- [x] nested\nprose\n\`\`\`md\n- [ ] not rendered\n\`\`\`\n- [ ] b`);
  assert.deepEqual(taskLineIndexes(body), [0, 1, 6]);
});

t("sample vault: checkbox N maps to task line N for every card", () => {
  const data = fs.readFileSync(SAMPLE_NOTE, "utf8");
  const lines = data.split(/\r?\n/);
  const secs = parseSections(lines, 3);
  let totalTasks = 0;
  for (const s of secs) {
    const body = lines.slice(s.startLine + 1, s.endLine);
    const idx = taskLineIndexes(body);
    totalTasks += idx.length;
    // Every mapped line must really be a task, and in ascending order.
    for (let i = 1; i < idx.length; i++) assert.ok(idx[i] > idx[i-1], "ascending");
    for (const i of idx) assert.ok(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(body[i]), "is a task: " + body[i]);
  }
  assert.ok(totalTasks > 40, "found " + totalTasks + " tasks");

  // Toggling the 1st task of the newest section changes exactly one line in the file.
  const s0 = secs[0];
  const body = lines.slice(s0.startLine + 1, s0.endLine);
  const at = s0.startLine + 1 + taskLineIndexes(body)[0];
  const out = lines.slice();
  out[at] = toggleTaskLine(lines[at], "2026-08-06", true);
  assert.notEqual(out[at], lines[at]);
  assert.equal(out.filter((l, i) => l !== lines[i]).length, 1, "exactly one line changed");
  assert.equal(parseSections(out, 3).length, secs.length, "section count unchanged");
  assert.ok(out[at].includes("✅ 2026-08-06"));
});

// ---------- per-note view memory ----------

const DEFAULTS = { layout: "grid", headingLevel: 3, sortOrder: "asc" };

t("a note with no saved view falls back to the defaults (grid)", () => {
  assert.deepEqual(resolveViewSettings(undefined, {}, DEFAULTS), { ...DEFAULTS, hierarchy: false, sections: false, starredOnly: false, taskFilter: "all", groupBy: "none", calendarRange: "month" });
});

t("a note's saved view wins over restored tab state and defaults", () => {
  const saved = { layout: "vertical", headingLevel: 2, sortOrder: "desc", hierarchy: true, sections: false, starredOnly: true };
  const state = { layout: "tight", headingLevel: 4, sortOrder: "asc", hierarchy: false, sections: true, starredOnly: false };
  assert.deepEqual(resolveViewSettings(saved, state, DEFAULTS), { ...saved, taskFilter: "all", groupBy: "none", calendarRange: "month" });
});

t("restored tab state is used when the note has no saved view", () => {
  const state = { layout: "aligned", headingLevel: 2, sortOrder: "desc", hierarchy: false, sections: true, starredOnly: true };
  assert.deepEqual(resolveViewSettings(undefined, state, DEFAULTS), { ...state, taskFilter: "all", groupBy: "none", calendarRange: "month" });
});

t("partial saved views fall through field by field", () => {
  assert.deepEqual(
    resolveViewSettings({ layout: "horizontal" }, { sortOrder: "desc" }, DEFAULTS),
    { layout: "horizontal", headingLevel: 3, sortOrder: "desc", hierarchy: false, sections: false, starredOnly: false, taskFilter: "all", groupBy: "none", calendarRange: "month" },
  );
});

t("a stale 'hierarchy' layout becomes grid with the columns toggled on", () => {
  assert.deepEqual(
    resolveViewSettings({ layout: "hierarchy" }, {}, DEFAULTS),
    { layout: "grid", headingLevel: 3, sortOrder: "asc", hierarchy: true, sections: false, starredOnly: false, taskFilter: "all", groupBy: "none", calendarRange: "month" },
  );
});

t("stale 'heatmap' and 'dashboard' layouts (now in the dashboard sidebar) open on the Grid", () => {
  for (const old of ["heatmap", "dashboard"]) {
    assert.equal(resolveViewSettings({ layout: old }, {}, DEFAULTS).layout, "grid");
    assert.equal(resolveViewSettings(undefined, { layout: old }, DEFAULTS).layout, "grid");
  }
});

t("a stale 'sections' layout becomes grid with the dividers toggled on", () => {
  assert.deepEqual(
    resolveViewSettings({ layout: "sections" }, {}, DEFAULTS),
    { layout: "grid", headingLevel: 3, sortOrder: "asc", hierarchy: false, sections: true, starredOnly: false, taskFilter: "all", groupBy: "none", calendarRange: "month" },
  );
});

t("hierarchy and section dividers are never both on — the columns win", () => {
  const both = resolveViewSettings({ layout: "grid", hierarchy: true, sections: true }, {}, DEFAULTS);
  assert.deepEqual(both, { layout: "grid", headingLevel: 3, sortOrder: "asc", hierarchy: true, sections: false, starredOnly: false, taskFilter: "all", groupBy: "none", calendarRange: "month" });
});

// ---------- wheel panning ----------

t("wheelDeltaToPixels normalises deltaMode and picks the dominant axis", () => {
  assert.equal(wheelDeltaToPixels({ deltaX: 0, deltaY: 120, deltaMode: 0 }, 800), 120);
  assert.equal(wheelDeltaToPixels({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 800), 48);   // lines
  assert.equal(wheelDeltaToPixels({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 800), 800);  // pages
  assert.equal(wheelDeltaToPixels({ deltaX: -90, deltaY: 0, deltaMode: 0 }, 800), -90); // trackpad sideways
  assert.equal(wheelDeltaToPixels({ deltaX: 5, deltaY: -120, deltaMode: 0 }, 800), -120); // vertical dominates
  assert.equal(wheelDeltaToPixels({ deltaX: 0, deltaY: 0, deltaMode: 0 }, 800), 0);
});

t("canScrollVertically implements scroll chaining at both ends", () => {
  const mid = { scrollTop: 50, scrollHeight: 400, clientHeight: 200 };
  assert.ok(canScrollVertically(mid, 120), "can scroll down from the middle");
  assert.ok(canScrollVertically(mid, -120), "can scroll up from the middle");

  const top = { scrollTop: 0, scrollHeight: 400, clientHeight: 200 };
  assert.ok(canScrollVertically(top, 120), "down from the top");
  assert.ok(!canScrollVertically(top, -120), "up from the top hands off to the row");

  const bottom = { scrollTop: 200, scrollHeight: 400, clientHeight: 200 };
  assert.ok(!canScrollVertically(bottom, 120), "down from the bottom hands off to the row");
  assert.ok(canScrollVertically(bottom, -120), "up from the bottom");

  const fits = { scrollTop: 0, scrollHeight: 200, clientHeight: 200 };
  assert.ok(!canScrollVertically(fits, 120), "a card that fits never takes the wheel");
  assert.ok(!canScrollVertically(mid, 0), "no delta, no claim");
});

// ---------- wikilinks in cards ----------

t("splitLinktext separates the note from its heading", () => {
  assert.deepEqual(splitLinktext("Project Notes"), ["Project Notes", ""]);
  assert.deepEqual(splitLinktext("Project Notes#Sed Posuere"), ["Project Notes", "Sed Posuere"]);
  assert.deepEqual(splitLinktext("folder/Note#Heading With Spaces"), ["folder/Note", "Heading With Spaces"]);
  assert.deepEqual(splitLinktext("#Local Heading"), ["", "Local Heading"]);   // same-note link
  assert.deepEqual(splitLinktext("  Padded  #  Heading  "), ["Padded", "Heading"]);
  assert.deepEqual(splitLinktext("Note#^blockid"), ["Note", "^blockid"]);     // block ref, no card match
});

t("sample vault: its wikilinks resolve to sibling notes", () => {
  const data = fs.readFileSync(SAMPLE_NOTE, "utf8");
  const links = [...data.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => splitLinktext(m[1])[0]);
  assert.ok(links.length >= 4, "sample daily notes should link to other notes");
  const dir = SAMPLE_NOTE.replace(/[^/]+$/, "");
  for (const name of new Set(links))
    assert.ok(fs.existsSync(dir + name + ".md"), "link target exists: " + name);
});

// ---------- choosing a heading level for a note with no saved view ----------

t("pickHeadingLevel keeps the preferred level when the note has it", () => {
  const lines = L(`# Top\n## Mid\n### Deep\n### Deep 2`);
  assert.equal(pickHeadingLevel(lines, 3), 3);
  assert.equal(pickHeadingLevel(lines, 2), 2);
  assert.equal(pickHeadingLevel(lines, 1), 1);
});

t("pickHeadingLevel falls back to the densest level when the preferred one is absent", () => {
  const lines = L(`# One\nbody\n# Two\nbody\n# Three\nbody`);
  assert.equal(pickHeadingLevel(lines, 3), 1, "no H3s, so use the H1s");
  const mixed = L(`# Top\n## A\n## B\n## C`);
  assert.equal(pickHeadingLevel(mixed, 4), 2, "H2 is densest");
});

t("pickHeadingLevel leaves the preference alone for a note with no headings at all", () => {
  assert.equal(pickHeadingLevel(L("just prose\nand more prose"), 3), 3);
});

t("sample vault: every note opens at a level that renders cards", () => {
  const dir = SAMPLE_NOTE.replace(/[^/]+$/, "");
  // With a global preference of H3: notes that have H3s keep it, notes that don't
  // fall back to their densest level. Either way nothing opens empty.
  const expected = {
    "Daily Notes 2026.md": 3,   // has H3 days
    "Meeting Minutes.md": 3,    // has H3 subsections under two meetings
    "Field Log.md": 3,          // has H3 visits
    "Handbook.md": 3,           // has H3 sections
    "Reading List.md": 3,       // has H3 notes
    "Project Notes.md": 1,      // H1/H2 only -> densest level, H1
  };
  for (const [name, level] of Object.entries(expected)) {
    const lines = fs.readFileSync(dir + name, "utf8").split(/\r?\n/);
    const chosen = pickHeadingLevel(lines, 3);
    assert.equal(chosen, level, name + " should open at H" + level + ", got H" + chosen);
    assert.ok(parseSections(lines, chosen).length > 0, name + " must render at least one card");
  }
});

// ---------- incremental re-render planning ----------

t("planCardReuse keeps unchanged cards and rebuilds only what changed", () => {
  assert.deepEqual(planCardReuse(["a", "b", "c"], ["a", "b", "c"]), [0, 1, 2]);   // no change
  assert.deepEqual(planCardReuse(["a", "b", "c"], ["a", "B", "c"]), [0, -1, 2]);  // one edit
  assert.deepEqual(planCardReuse(["a", "b", "c"], ["c", "a", "b"]), [2, 0, 1]);   // resort reuses all
  assert.deepEqual(planCardReuse(["a", "b"], ["x", "a", "b"]), [-1, 0, 1]);       // insertion
  assert.deepEqual(planCardReuse(["a", "b", "c"], ["a", "c"]), [0, 2]);           // deletion
  assert.deepEqual(planCardReuse(["d", "d"], ["d", "d", "d"]), [0, 1, -1]);       // duplicates FIFO
  assert.deepEqual(planCardReuse([], ["a"]), [-1]);                               // first render
});

t("sample vault: a one-section edit reuses every other card", () => {
  const lines = fs.readFileSync(SAMPLE_NOTE, "utf8").split(/\r?\n/);
  const before = parseSections(lines, 3);
  const after = lines.slice();
  after.splice(before[4].startLine + 1, 0, "- [ ] a brand new task");
  const next = parseSections(after, 3);
  const plan = planCardReuse(before.map((s) => s.raw), next.map((s) => s.raw));
  assert.equal(plan.filter((i) => i === -1).length, 1, "exactly one card rebuilds");
  assert.equal(plan.length, before.length);
});

t("parseSections stays exact on a large doc with a closer between every section", () => {
  const lines = [];
  for (let i = 0; i < 1500; i++) lines.push("## month " + i, "### day " + i, "- [ ] item " + i, "");
  const secs = parseSections(lines, 3);
  assert.equal(secs.length, 1500);
  for (const s of secs) assert.equal(s.raw, lines.slice(s.startLine, s.endLine).join("\n"));
  assert.equal(secs[7].body, "- [ ] item 7");
});

// ---------- editor newline padding ----------

t("trimTrailingBlankLines strips the editor's padding and nothing else", () => {
  assert.equal(trimTrailingBlankLines("### h\n- [ ] a\n"), "### h\n- [ ] a");
  assert.equal(trimTrailingBlankLines("### h\n- [ ] a\n\n  \n"), "### h\n- [ ] a");
  assert.equal(trimTrailingBlankLines("### h\n\n- [ ] a"), "### h\n\n- [ ] a");  // interior blank kept
  assert.equal(trimTrailingBlankLines("### h"), "### h");
  assert.equal(trimTrailingBlankLines(""), "");
});

t("an untouched editor round-trips to no change", () => {
  const lines = fs.readFileSync(SAMPLE_NOTE, "utf8").split(/\r?\n/);
  for (const section of parseSections(lines, 3).slice(0, 5)) {
    const editorValue = section.raw + "\n";              // what startEditing shows
    assert.equal(trimTrailingBlankLines(editorValue), section.raw, "no-op edit saves nothing");
  }
});

// ---------- delete card ----------

t("sectionDeleteRange takes the section plus its trailing blank separators", () => {
  const lines = L(`### a\n1\n\n### b\n2\n\n\n### c\n3`);
  const secs = parseSections(lines, 3);
  assert.deepEqual(sectionDeleteRange(lines, secs[0]), [0, 3]);   // heading, body, one blank
  assert.deepEqual(sectionDeleteRange(lines, secs[1]), [3, 7]);   // heading, body, two blanks
  assert.deepEqual(sectionDeleteRange(lines, secs[2]), [7, 9]);   // last section, no trailing
});

t("deleting a middle section leaves the neighbours byte-identical, no doubled blanks", () => {
  const lines = L(`### a\n1\n\n### b\n2\n\n### c\n3`);
  const secs = parseSections(lines, 3);
  const [start, end] = sectionDeleteRange(lines, secs[1]);
  const out = lines.slice(); out.splice(start, end - start);
  assert.equal(out.join("\n"), "### a\n1\n\n### c\n3");
  const after = parseSections(out, 3);
  assert.equal(after.length, 2);
  assert.equal(after[0].raw, secs[0].raw);
  assert.equal(after[1].raw, secs[2].raw);
});

t("sample vault: deleting any one section keeps every other section intact", () => {
  const lines = fs.readFileSync(SAMPLE_NOTE, "utf8").split(/\r?\n/);
  const secs = parseSections(lines, 3);
  for (let i = 0; i < secs.length; i++) {
    const [start, end] = sectionDeleteRange(lines, secs[i]);
    const out = lines.slice(); out.splice(start, end - start);
    const after = parseSections(out, 3);
    assert.equal(after.length, secs.length - 1, "one fewer section when deleting #" + i);
    const kept = secs.filter((_, j) => j !== i).map((s) => s.raw);
    assert.deepEqual(after.map((s) => s.raw), kept, "others unchanged when deleting #" + i);
    // no run of 3+ blank lines introduced
    assert.ok(!/\n\s*\n\s*\n\s*\n/.test(out.join("\n")), "no blank pile-up when deleting #" + i);
  }
});

// ---------- Tab in the card editor ----------

const applyEdit = (text, e) => text.slice(0, e.start) + e.insert + text.slice(e.end);

t("Tab at a bare caret inserts a tab character", () => {
  const e = computeTabEdit("- [ ] task", 6, 6, false);
  assert.deepEqual(e, { start: 6, end: 6, insert: "\t", selStart: 7, selEnd: 7 });
  assert.equal(applyEdit("- [ ] task", e), "- [ ] \ttask");
});

t("Tab with a multi-line selection indents whole lines", () => {
  const text = "### h\n- [ ] a\n- [ ] b\n- [ ] c";
  const e = computeTabEdit(text, 8, 24, false);              // selection inside a..c
  assert.equal(applyEdit(text, e), "### h\n\t- [ ] a\n\t- [ ] b\n\t- [ ] c");
  assert.equal(e.selStart, 6, "whole region selected after");
});

t("a selection ending exactly at a line start leaves that line alone", () => {
  const text = "aa\nbb\ncc";
  const e = computeTabEdit(text, 0, 6, false);               // ends right after bb's newline
  assert.equal(applyEdit(text, e), "\taa\n\tbb\ncc");
});

t("Shift+Tab removes one tab or up to four leading spaces per line", () => {
  const text = "\t- [ ] a\n    - [ ] b\n- [ ] c";
  const e = computeTabEdit(text, 0, text.length, true);
  assert.equal(applyEdit(text, e), "- [ ] a\n- [ ] b\n- [ ] c");
});

t("Shift+Tab at a caret outdents its line and keeps the caret in place", () => {
  const text = "\t- [ ] nested";
  const e = computeTabEdit(text, 5, 5, true);
  assert.equal(applyEdit(text, e), "- [ ] nested");
  assert.equal(e.selStart, 4, "caret follows the text it sat in");
});

t("Shift+Tab on unindented text is a no-op, not a broken edit", () => {
  assert.equal(computeTabEdit("- [ ] plain", 3, 3, true), null);
});

t("indenting skips empty lines so blank separators stay blank", () => {
  const text = "aa\n\nbb";
  const e = computeTabEdit(text, 0, text.length, false);
  assert.equal(applyEdit(text, e), "\taa\n\n\tbb");
});

// ---------- drag to reorder ----------

const T3 = "### a\n1\n\n### b\n2\n\n### c\n3";

t("moveSection moves a section down, keeping every section's text exact", () => {
  const out = moveSection(L(T3), 3, 0, 2);              // a before c
  assert.equal(out.join("\n"), "### b\n2\n\n### a\n1\n\n### c\n3");
});

t("moveSection moves a section up", () => {
  const out = moveSection(L(T3), 3, 2, 0);              // c to the top
  assert.equal(out.join("\n"), "### c\n3\n\n### a\n1\n\n### b\n2");
});

t("moveSection to the end drops dangling separators; from the end gains one", () => {
  const toEnd = moveSection(L(T3), 3, 0, 3);            // a to the end
  assert.equal(toEnd.join("\n"), "### b\n2\n\n### c\n3\n\n### a\n1");
  const fromEnd = moveSection(L(T3), 3, 2, 1);          // c (no trailing blank) above b
  assert.equal(fromEnd.join("\n"), "### a\n1\n\n### c\n3\n\n### b\n2");
});

t("moveSection returns null for no-op or out-of-range moves", () => {
  assert.equal(moveSection(L(T3), 3, 1, 1), null);      // before itself
  assert.equal(moveSection(L(T3), 3, 1, 2), null);      // before its own successor
  assert.equal(moveSection(L(T3), 3, 5, 0), null);
  assert.equal(moveSection(L(T3), 3, 0, 9), null);
});

const CH = "## Ch 1\n\n### s11\na\n\n### s12\nb\n\n## Ch 2\n\n### s21\nc\n\n### s22\nd";

t("moveSection after a chapter's last card stays in that chapter (issue #6)", () => {
  const out = moveSection(L(CH), 3, 0, 2, true);        // s11 after s12
  assert.equal(out.join("\n"), "## Ch 1\n\n### s12\nb\n\n### s11\na\n\n## Ch 2\n\n### s21\nc\n\n### s22\nd");
  const up = moveSection(L(CH), 3, 3, 2, true);         // s22 after s12: up into chapter 1
  assert.equal(up.join("\n"), "## Ch 1\n\n### s11\na\n\n### s12\nb\n\n### s22\nd\n\n## Ch 2\n\n### s21\nc");
  const end = moveSection(L(CH), 3, 0, 4, true);        // s11 after the note's last card
  assert.equal(end.join("\n"), "## Ch 1\n\n### s12\nb\n\n## Ch 2\n\n### s21\nc\n\n### s22\nd\n\n### s11\na");
});

t("moveSection across a chapter heading: neighbours by index can still be a real move", () => {
  const down = moveSection(L(CH), 3, 1, 2);             // s12 before s21: into chapter 2
  assert.equal(down.join("\n"), "## Ch 1\n\n### s11\na\n\n## Ch 2\n\n### s12\nb\n\n### s21\nc\n\n### s22\nd");
  const up = moveSection(L(CH), 3, 2, 2, true);         // s21 after s12: into chapter 1
  assert.equal(up.join("\n"), "## Ch 1\n\n### s11\na\n\n### s12\nb\n\n### s21\nc\n\n## Ch 2\n\n### s22\nd");
  assert.equal(moveSection(L(CH), 3, 1, 2, true), null); // s12 after itself
  assert.equal(moveSection(L(CH), 3, 0, 1, true), null);
  assert.equal(moveSection(L(CH), 3, 1, 1, true), null); // s12 after s11: where it is
});

t("moveSectionUnderHeading: a card lands at the end of what the heading holds", () => {
  const note = "# one\n\n## a\n1\n\n## b\n2\n\n# two\n\n# three\nnote\n\n# four\n\n## c\n3";
  const into = moveSectionUnderHeading(L(note), 2, 0, 8);    // a under the empty "two"
  assert.equal(into.join("\n"), "# one\n\n## b\n2\n\n# two\n\n## a\n1\n\n# three\nnote\n\n# four\n\n## c\n3");
  const text = moveSectionUnderHeading(L(note), 2, 2, 10);   // c up under "three", below its own text
  assert.equal(text.join("\n"), "# one\n\n## a\n1\n\n## b\n2\n\n# two\n\n# three\nnote\n\n## c\n3\n\n# four");
  const last = moveSectionUnderHeading(L(note), 2, 0, 13);   // a under "four": after its last card
  assert.equal(last.join("\n"), "# one\n\n## b\n2\n\n# two\n\n# three\nnote\n\n# four\n\n## c\n3\n\n## a\n1");
  assert.equal(moveSectionUnderHeading(L(note), 2, 1, 0), null, "b is already the last card under one");
  assert.equal(moveSectionUnderHeading(L(note), 2, 9, 0), null);
});

t("moveHeadingRange: a heading moves with everything under it", () => {
  const note = "intro\n\n# one\n\n## a\n1\n\n# two\n\n# three\n\n## c\n3";
  const j = (x) => x && x.join("\n");
  assert.equal(j(moveHeadingRange(L(note), 2, 9, 2, true)), "intro\n\n# three\n\n## c\n3\n\n# one\n\n## a\n1\n\n# two");
  assert.equal(j(moveHeadingRange(L(note), 2, 2, 9, false)), "intro\n\n# two\n\n# three\n\n## c\n3\n\n# one\n\n## a\n1");
  assert.equal(j(moveHeadingRange(L(note), 2, 2, 7, false)), "intro\n\n# two\n\n# one\n\n## a\n1\n\n# three\n\n## c\n3");
  assert.equal(moveHeadingRange(L(note), 2, 2, 7, true), null, "one is already right before two");
  assert.equal(moveHeadingRange(L(note), 2, 7, 2, false), null, "two is already right after one");
  assert.equal(moveHeadingRange(L(note), 2, 2, 2, true), null);
  assert.equal(moveHeadingRange(L(note), 2, 4, 9, true), null, "a card-level heading is not a divider");
  // Two ranks of dividers: a part never lands inside another part, and a chapter
  // dragged after a part's own cards lands in front of that part's first chapter.
  const deep = "# p1\n\n### s0\n\n## c1\n\n### s1\n\n## c2\n\n### s2\n\n# p2\n\n## c3\n\n### s3";
  assert.equal(moveHeadingRange(L(deep), 3, 12, 4, true), null, "p2 onto a chapter of p1: the next part boundary is where it already is");
  assert.equal(j(moveHeadingRange(L(deep), 3, 12, 0, true)), "# p2\n\n## c3\n\n### s3\n\n# p1\n\n### s0\n\n## c1\n\n### s1\n\n## c2\n\n### s2");
  assert.equal(j(moveHeadingRange(L(deep), 3, 14, 0, false)), "# p1\n\n### s0\n\n## c3\n\n### s3\n\n## c1\n\n### s1\n\n## c2\n\n### s2\n\n# p2");
  assert.equal(j(moveHeadingRange(L(deep), 3, 4, 8, false)), "# p1\n\n### s0\n\n## c2\n\n### s2\n\n## c1\n\n### s1\n\n# p2\n\n## c3\n\n### s3");
  assert.equal(moveHeadingRange(L(deep), 3, 0, 4, true), null, "a part can't move into itself");
});

// ---------- calendar: drop on a day ----------

t("mergeSections appends the dragged card's body and removes its section", () => {
  const lines = L(T3);
  const secs = parseSections(lines, 3);
  const out = mergeSections(lines, secs[0], secs[2]);   // a into c
  assert.equal(out.join("\n"), "### b\n2\n\n### c\n3\n1");
});

t("mergeSections works downward too, keeping the file's tail byte-for-byte", () => {
  const lines = L("### a\n1\n\n### b\n2\n\n");
  const secs = parseSections(lines, 3);
  const out = mergeSections(lines, secs[1], secs[0]);   // b into a
  assert.equal(out.join("\n"), "### a\n1\n2\n\n");
});

t("mergeSections with an empty dragged card just deletes it", () => {
  const lines = L("### a\n\n### b\n2");
  const secs = parseSections(lines, 3);
  const out = mergeSections(lines, secs[0], secs[1]);
  assert.equal(out.join("\n"), "### b\n2");
});

t("retitledDateTitle rewrites a format title, keeping any trailing text", () => {
  assert.equal(retitledDateTitle("2026-08-06, Thursday", "YYYY-MM-DD, dddd", "2026-08-10"), "2026-08-10, Monday");
  assert.equal(retitledDateTitle("2026-08-06, Thursday — trip", "YYYY-MM-DD, dddd", "2026-08-10"), "2026-08-10, Monday — trip");
});

t("retitledDateTitle swaps a raw ISO date in place when the format doesn't match", () => {
  assert.equal(retitledDateTitle("Standup 2026-08-06 notes", "YYYY-MM-DD, dddd", "2026-08-10"), "Standup 2026-08-10 notes");
});

t("retitledDateTitle falls back to the formatted day when no date is found", () => {
  assert.equal(retitledDateTitle("no date here", "YYYY-MM-DD, dddd", "2026-08-10"), "2026-08-10, Monday");
});

t("retitledDateTitle carries a stale weekday word along with a raw ISO swap", () => {
  assert.equal(
    retitledDateTitle("Standup 2026-08-06, Thursday", "MMMM D", "2026-08-10"),
    "Standup 2026-08-10, Monday",
  );
});

t("retitledDateTitle swaps a detect-pattern date in place, in the note's own spelling", () => {
  assert.equal(
    retitledDateTitle("standup 2026.08.06 retro", "YYYY-MM-DD, dddd", "2026-08-10", "*YYYY.MM.DD*"),
    "standup 2026.08.10 retro",
  );
});

t("background adjust layers: black under 100, white over, empty at 100", () => {
  assert.equal(backgroundLightLayer(100), "");
  assert.equal(backgroundLightLayer(60), "rgba(0, 0, 0, 0.4)");
  assert.equal(backgroundLightLayer(150), "rgba(255, 255, 255, 0.5)");
  assert.equal(backgroundDesatLayer(100), "");
  assert.equal(backgroundDesatLayer(25), "rgba(128, 128, 128, 0.75)");
});

t("gradientStops spaces 2 and 3 colors evenly across 0..1", () => {
  assert.deepEqual(gradientStops(["#a", "#b"]), [{ color: "#a", at: 0 }, { color: "#b", at: 1 }]);
  assert.deepEqual(gradientStops(["#a", "#b", "#c"]),
    [{ color: "#a", at: 0 }, { color: "#b", at: 0.5 }, { color: "#c", at: 1 }]);
});

t("gradientCss builds the preview's linear and radial backgrounds", () => {
  assert.equal(gradientCss("linear", 135, ["#264653", "#2a9d8f"]),
    "linear-gradient(135deg, #264653 0%, #2a9d8f 100%)");
  assert.equal(gradientCss("radial", 0, ["#111111", "#222222", "#333333"]),
    "radial-gradient(circle, #111111 0%, #222222 50%, #333333 100%)");
});

t("gradientEndpoints matches CSS: 0° runs bottom-to-top, 90° left-to-right, through center", () => {
  const up = gradientEndpoints(0, 1920, 1080);
  assert.deepEqual([up.x0, up.y0, up.x1, up.y1].map(Math.round), [960, 1080, 960, 0]);
  const right = gradientEndpoints(90, 1920, 1080);
  assert.deepEqual([right.x0, right.y0, right.x1, right.y1].map(Math.round), [0, 540, 1920, 540]);
  // Any angle: endpoints stay symmetric about the canvas center.
  const d = gradientEndpoints(135, 1920, 1080);
  assert.equal(Math.round((d.x0 + d.x1) / 2), 960);
  assert.equal(Math.round((d.y0 + d.y1) / 2), 540);
});

t("sample vault: every (from, to) move preserves all sections and hits the right slot", () => {
  const lines = fs.readFileSync(SAMPLE_NOTE, "utf8").split(/\r?\n/);
  const before = parseSections(lines, 3);
  const raws = before.map((s) => s.raw);
  let moves = 0;
  for (let from = 0; from < before.length; from++) {
    for (const to of [0, Math.floor(before.length / 2), before.length]) {
      const out = moveSection(lines, 3, from, to);
      if (out === null) continue;                       // no-op combinations
      const after = parseSections(out, 3);
      assert.equal(after.length, before.length, `count kept for ${from}->${to}`);
      // same sections, byte-identical, just reordered
      assert.deepEqual([...after.map((s) => s.raw)].sort(), [...raws].sort(), `content kept for ${from}->${to}`);
      // the moved section landed where asked (index shifts down when passing its old slot)
      const expectedIndex = to > from ? to - 1 : to;
      assert.equal(after[expectedIndex].raw, raws[from], `position for ${from}->${to}`);
      assert.ok(!/\n\s*\n\s*\n\s*\n/.test(out.join("\n")), `no blank pile-up for ${from}->${to}`);
      moves++;
    }
  }
  assert.ok(moves > 40, "exercised " + moves + " real moves");
});

// ---------- the card editor's owned undo history ----------

const snap = (value, sel = value.length) => ({ value, selStart: sel, selEnd: sel });

t("undo walks back through recorded states; redo walks forward", () => {
  const h = new EditorHistory(snap("a"));
  h.record(snap("ab"));
  h.record(snap("abc"));
  assert.equal(h.undo().value, "ab");
  assert.equal(h.undo().value, "a");
  assert.equal(h.undo(), null, "stops at the initial state");
  assert.equal(h.redo().value, "ab");
  assert.equal(h.redo().value, "abc");
  assert.equal(h.redo(), null, "stops at the newest state");
});

t("a new edit after undo discards the redo branch", () => {
  const h = new EditorHistory(snap("a"));
  h.record(snap("ab"));
  h.undo();
  h.record(snap("aX"));
  assert.equal(h.redo(), null);
  assert.equal(h.undo().value, "a");
});

t("same-text records only refresh the selection", () => {
  const h = new EditorHistory(snap("abc", 0));
  h.record({ value: "abc", selStart: 2, selEnd: 3 });   // caret moved, no text change
  assert.equal(h.undo(), null, "no extra state was pushed");
});

t("a Tab edit round-trips through undo", () => {
  const text = "### h\n- [ ] a";
  const h = new EditorHistory(snap(text));
  const e = computeTabEdit(text, 8, 8, false);
  const after = text.slice(0, e.start) + e.insert + text.slice(e.end);
  h.record({ value: after, selStart: e.selStart, selEnd: e.selEnd });
  assert.equal(h.undo().value, text, "undo restores the pre-indent text");
  assert.equal(h.redo().value, after);
});

t("history is capped, dropping the oldest states", () => {
  const h = new EditorHistory(snap("0"));
  for (let i = 1; i <= 250; i++) h.record(snap("v" + i));
  let steps = 0;
  while (h.undo()) steps++;
  assert.ok(steps <= 200, "walked back " + steps + " steps");
});

// ---------- body blocks (drag a paragraph/task between cards) ----------

t("sectionBlocks: items take their indented children; paragraphs group prose lines", () => {
  const body = L("- [ ] a\n\t- [ ] a child\n\tnote under a\n- [ ] b\n\nSome prose that\nwraps two lines.\n\n- [ ] c");
  const blocks = sectionBlocks(body);
  assert.deepEqual(blocks.map((b) => [b.kind, b.start, b.end]), [
    ["item", 0, 3],        // a + two children
    ["item", 3, 4],        // b
    ["paragraph", 5, 7],   // the prose
    ["item", 8, 9],        // c
  ]);
});

t("sectionBlocks: fences, headings, blockquotes, tables, html are 'other' (not draggable)", () => {
  const body = L("```js\n- [ ] not a task\n```\n#### sub\n> quoted\n> more\n| a | b |\n<div>x</div>\n- [ ] real");
  const kinds = sectionBlocks(body).map((b) => b.kind);
  assert.deepEqual(kinds, ["other", "other", "other", "other", "other", "item"]);
  assert.equal(movableBlocks(body).length, 1);
});

t("sectionBlocks: thematic breaks are 'other', including the spaced and list-lookalike forms", () => {
  const body = L("---\n\n* * *\n\n___\n\n- - -\n\n- [ ] real");
  const kinds = sectionBlocks(body).map((b) => b.kind);
  assert.deepEqual(kinds, ["other", "other", "other", "other", "item"]);
});

t("sectionBlocks: a setext underline turns the paragraph run into 'other' (it renders a heading)", () => {
  assert.deepEqual(sectionBlocks(L("Title text\n---\nafter")).map((b) => [b.kind, b.start, b.end]), [
    ["other", 0, 2],       // setext h2
    ["paragraph", 2, 3],
  ]);
  assert.deepEqual(sectionBlocks(L("Two lines\nof title\n===")).map((b) => b.kind), ["other"]);
  assert.deepEqual(sectionBlocks(L("Short\n-")).map((b) => b.kind), ["other"]); // single dash is setext too
});

t("sectionBlocks: a '***' rule directly under a paragraph stays a separate <hr> block", () => {
  const blocks = sectionBlocks(L("prose line\n***\nmore prose"));
  assert.deepEqual(blocks.map((b) => [b.kind, b.start, b.end]), [
    ["paragraph", 0, 1],
    ["other", 1, 2],
    ["paragraph", 2, 3],
  ]);
});

t("unfiled card starts below a properties block even with stray leading blanks", () => {
  // Blanks, a ----fenced properties run, then a task. The properties are never part
  // of the card, so no unfiled write can land above or inside the --- fences.
  const lines = L("\n\n---\nStatus: Active\nTaskCount: 74\n\n---\n- [ ] put videos in presentation\n\n## July 2026\n- [ ] x");
  const s = unfiledSection(lines, "_Unfiled_");
  assert.equal(s.body, "- [ ] put videos in presentation");
  assert.equal(s.startLine, 7, "card begins on the task line, below the closing ---");
  const blocks = sectionBlocks(s.body.split("\n"));
  assert.deepEqual(blocks.map((b) => b.kind), ["item"]);
});

t("adding to the unfiled card never writes above the properties block", () => {
  const lines = L("\n---\nStatus: Active\n---\nunfiled text\n### 2026-08-20");
  const s = unfiledSection(lines, "_Unfiled_");
  assert.equal(s.body, "unfiled text", "the --- fences are not card content");
  const top = insertIntoSection(lines, s, "NEW LINE", "top");
  assert.deepEqual(top.slice(0, 6), ["", "---", "Status: Active", "---", "NEW LINE", "unfiled text"]);
  const bottom = insertIntoSection(lines, s, "NEW LINE", "bottom");
  assert.deepEqual(bottom.slice(3, 6), ["---", "unfiled text", "NEW LINE"]);
});

t("parseSections honors a properties block behind leading blank lines", () => {
  const secs = parseSections(L("\n\n---\ntags: x\n---\n### real\nbody"), 3);
  assert.equal(secs.length, 1);
  assert.equal(secs[0].title, "real");
});

t("bodyForRender: a plain line under a list item becomes its own paragraph", () => {
  // Lazy continuation: without the inserted blank, the renderer folds the line
  // into the task item — hover, drag, and justification all treat it wrongly.
  assert.equal(bodyForRender("- [ ] task\nplain line"), "- [ ] task\n\nplain line");
  assert.equal(bodyForRender("- a\n\tnested child\nplain"), "- a\n\tnested child\n\nplain");
  // Already separated, or not a paragraph: untouched.
  assert.equal(bodyForRender("- [ ] task\n\nplain"), "- [ ] task\n\nplain");
  assert.equal(bodyForRender("- a\n#### sub"), "- a\n#### sub");
  assert.equal(bodyForRender("```\n- a\ntext\n```"), "```\n- a\ntext\n```"); // fences stay byte-exact
});

t("sectionBlocks: a list item indented less than the previous item's content is a sibling, not a child", () => {
  // The renderer shows " - [ ] change tires" as the sixth item, so the blocks must agree.
  const b = ["- [ ] pickup twins", "- [ ] pickup logan", " - [ ] change tires"];
  assert.deepEqual(movableBlocks(b).map((x) => b.slice(x.start, x.end).join("|")), ["- [ ] pickup twins", "- [ ] pickup logan", " - [ ] change tires"]);
  // Two spaces (or a tab) reach the content column of "- ", so those ARE children.
  const c = ["- a", "  - a1", "\t- a2", "- b", " - b1?"];
  assert.deepEqual(movableBlocks(c).map((x) => b && c.slice(x.start, x.end).join("|")), ["- a|  - a1|\t- a2", "- b", " - b1?"]);
  // An item at one space indent under an item at one space indent: content column 3, so "   - x" nests.
  const d = [" - a", "   - a1", " - b"];
  assert.deepEqual(movableBlocks(d).map((x) => d.slice(x.start, x.end).join("|")), [" - a|   - a1", " - b"]);
  // Plain indented text under an item is still its continuation.
  const e = ["- a", " note", "- b"];
  assert.deepEqual(movableBlocks(e).map((x) => e.slice(x.start, x.end).join("|")), ["- a| note", "- b"]);
});

t("sectionBlocks: a comment-only line is its own block and ends the paragraph above it", () => {
  const b = ["- a", "", "last para", "%% flip %%", "back text", "<!-- note -->", "more"];
  assert.deepEqual(sectionBlocks(b), [
    { kind: "item", start: 0, end: 1 },
    { kind: "paragraph", start: 2, end: 3 },
    { kind: "other", start: 3, end: 4 },
    { kind: "paragraph", start: 4, end: 5 },
    { kind: "other", start: 5, end: 6 },
    { kind: "paragraph", start: 6, end: 7 },
  ]);
  assert.deepEqual(movableBlocks(b).map((x) => b.slice(x.start, x.end).join("|")), ["- a", "last para", "back text", "more"]);
  // The last front paragraph can now move: it no longer carries the marker with it.
  const doc = L("### T\n- a\nlast para\n%% flip %%\nback\n\n### U\nx");
  assert.deepEqual(moveBlock(doc, 3, 0, 1, 0, 0, "before").slice(0, 5), ["### T", "", "last para", "", "- a"]);
});

t("groupCards: buckets by tag, date, open tasks, stars, and length in fixed orders", () => {
  const doc = L([
    "### 2026-09-10, Thursday", "- [ ] a #work", "- [ ] b", "- [ ] c", "",
    "### 2026-09-09, Wednesday", "⭐ starred line", "",
    "### Notes", "some text #home", "seen 2026-08-01", "",
    "### Long one", ...Array.from({ length: 22 }, (_, i) => `line ${i}`), "",
    "### 2026-12-01, Tuesday", "future", "",
  ].join("\n"));
  const secs = parseSections(doc, 3);
  const opts = { emoji: "⭐", format: "YYYY-MM-DD, dddd", detect: "", todayIso: "2026-09-10" };
  const titles = (by) => groupCards(secs, by, opts).map((g) => [g.title, g.sections.map((s) => s.title.slice(0, 10))]);
  assert.deepEqual(titles("tag"), [["#home", ["Notes"]], ["#work", ["2026-09-10"]], ["No tag", ["2026-09-09", "Long one", "2026-12-01"]]]);
  assert.deepEqual(titles("date"), [["Upcoming", ["2026-12-01"]], ["Today", ["2026-09-10"]], ["Yesterday", ["2026-09-09"]], ["Older", ["Notes"]], ["No date", ["Long one"]]]);
  assert.deepEqual(titles("tasks"), [["3–5 open tasks", ["2026-09-10"]], ["No open tasks", ["2026-09-09", "Notes", "Long one", "2026-12-01"]]]);
  assert.deepEqual(titles("stars"), [["Starred", ["2026-09-09"]], ["Not starred", ["2026-09-10", "Notes", "Long one", "2026-12-01"]]]);
  assert.deepEqual(titles("length"), [["Long (20+ lines)", ["Long one"]], ["Short (≤5 lines)", ["2026-09-10", "2026-09-09", "Notes", "2026-12-01"]]]);
  // Group keys are namespaced so collapsed-state memory can't collide with ancestor headings.
  assert.equal(groupCards(secs, "stars", opts)[0].key, "group:stars:Starred");
});

t("dueTaskSummary: open tasks due before/on today, in Tasks or Dataview notation", () => {
  const body = ["- [ ] pay rent 📅 2026-09-01", "- [ ] call mum 📅 2026-09-10", "- [x] done one 📅 2026-08-01",
    "- [ ] dv style [due:: 2026-09-09]", "- [ ] later 📅 2026-12-25", "plain line 📅 2026-01-01", "- [ ] no date"].join("\n");
  assert.deepEqual(dueTaskSummary(body, "2026-09-10"), { overdue: 2, dueToday: 1 });
  assert.deepEqual(dueTaskSummary("- [ ] nothing here", "2026-09-10"), { overdue: 0, dueToday: 0 });
  // Nested tasks count too; a done task never does.
  assert.deepEqual(dueTaskSummary("- [ ] a\n\t- [ ] b 📅 2020-01-01\n\t- [X] c 📅 2020-01-01", "2026-09-10"), { overdue: 1, dueToday: 0 });
});

t("pickNearViewport: cards near the visible area render first, hidden ones wait", () => {
  const box = (top, h = 100, hidden = false) => hidden ? { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 } : { top, bottom: top + h, left: 0, right: 300, width: 300, height: h };
  const view = { top: 0, bottom: 800, left: 0, right: 1200, width: 1200, height: 800 };
  // 30 cards stacked 120px apart; the viewport plus one viewport of padding reaches y=1600.
  const rects = Array.from({ length: 30 }, (_, i) => box(i * 120));
  assert.deepEqual(pickNearViewport(rects, view, 4), [0, 1, 2, 3]);
  // Scrolled down (view at y 2800–3600, so reach starts at 1600): the first cards whose
  // bottom edge crosses 1600 are 13, 14, 15 — not the top of the document.
  const low = { ...view, top: 2800, bottom: 3600 };
  assert.deepEqual(pickNearViewport(rects, low, 3), [13, 14, 15]);
  // Hidden (zero-size) cards are skipped even when in range.
  const withHidden = rects.map((r, i) => (i < 2 ? box(0, 100, true) : r));
  assert.deepEqual(pickNearViewport(withHidden, view, 2), [2, 3]);
  // Nothing near at all: fall back to document order.
  const far = { ...view, top: 90000, bottom: 90800 };
  assert.deepEqual(pickNearViewport(rects, far, 3), [0, 1, 2]);
});

t("splitCardFaces: the marker line splits front from back", () => {
  assert.deepEqual(splitCardFaces("Q: capital of France?\n\n%% flip %%\nParis", "%% flip %%"),
    { front: "Q: capital of France?", back: "Paris" });
  // Marker matching is trimmed and case-insensitive; the back keeps its lines as written.
  assert.deepEqual(splitCardFaces("front\n  %% FLIP %%  \n\nback\nmore", "%% flip %%"),
    { front: "front", back: "\nback\nmore" });
  // Any marker text works — a horizontal rule, an HTML comment.
  assert.deepEqual(splitCardFaces("a\n---\nb", "---"), { front: "a", back: "b" });
  assert.deepEqual(splitCardFaces("a\n<!-- back -->\nb", " <!-- back --> "), { front: "a", back: "b" });
});

t("insertIntoSection with a back-side marker: front and back placements", () => {
  const doc = L("### Q\nfront line\n\n%% flip %%\nback line\n\n### Next\nx");
  const s = parseSections(doc, 3)[0];
  const M = "%% flip %%";
  assert.deepEqual(insertIntoSection(doc, s, "NEW", "top", M).slice(0, 3), ["### Q", "NEW", "front line"]);
  // Front bottom stops above the marker's blank gap, not at the section's end.
  assert.deepEqual(insertIntoSection(doc, s, "NEW", "bottom", M).slice(0, 5), ["### Q", "front line", "NEW", "", "%% flip %%"]);
  assert.deepEqual(insertIntoSection(doc, s, "NEW", "back-top", M).slice(3, 6), ["%% flip %%", "NEW", "back line"]);
  assert.deepEqual(insertIntoSection(doc, s, "NEW", "back-bottom", M).slice(4, 7), ["back line", "NEW", ""]);
  // No marker in force (empty marker, or none in the body): the back placements act on the whole body.
  assert.deepEqual(insertIntoSection(doc, s, "NEW", "back-bottom", "").slice(5, 7), ["NEW", ""]);
  assert.deepEqual(insertIntoSection(doc, s, "NEW", "bottom", "").slice(5, 7), ["NEW", ""]);
  const plain = L("### Q\nonly front\n\n### Next");
  const p = parseSections(plain, 3)[0];
  assert.deepEqual(insertIntoSection(plain, p, "NEW", "back-top", M).slice(0, 3), ["### Q", "NEW", "only front"]);
  assert.equal(flipMarkerLine(["a", "  %% FLIP %%", "b"], M), 1);
  assert.equal(flipMarkerLine(["```", "%% flip %%", "```"], M), -1);
});

t("splitCardFaces: no marker, an empty marker, or a marker inside a code fence leaves one face", () => {
  assert.deepEqual(splitCardFaces("just text", "%% flip %%"), { front: "just text", back: null });
  assert.deepEqual(splitCardFaces("a\n%% flip %%\nb", ""), { front: "a\n%% flip %%\nb", back: null });
  assert.deepEqual(splitCardFaces("```\n%% flip %%\n```\ntext", "%% flip %%"),
    { front: "```\n%% flip %%\n```\ntext", back: null });
  // A marker after the fence closes still splits; only the first marker counts.
  assert.deepEqual(splitCardFaces("```\n%% flip %%\n```\n%% flip %%\nb\n%% flip %%\nc", "%% flip %%"),
    { front: "```\n%% flip %%\n```", back: "b\n%% flip %%\nc" });
  // An empty front (marker first) is allowed: the card is all back.
  assert.deepEqual(splitCardFaces("%% flip %%\nanswer", "%% flip %%"), { front: "", back: "answer" });
});

t("bodyForRender: a blank line stops a leading '---' being swallowed as frontmatter", () => {
  assert.equal(bodyForRender("---\na: b\n---\ntext"), "\n---\na: b\n---\ntext");
  assert.equal(bodyForRender("plain text"), "plain text");
  assert.equal(bodyForRender("text\n---\nmore"), "text\n---\nmore"); // only a leading --- needs it
});

t("hexToTriplet parses #rrggbb and #rgb; rejects everything else", () => {
  assert.equal(hexToTriplet("#e05252"), "224, 82, 82");
  assert.equal(hexToTriplet("4C82EB"), "76, 130, 235");   // bare and uppercase
  assert.equal(hexToTriplet("#f00"), "255, 0, 0");
  assert.equal(hexToTriplet("red"), null);
  assert.equal(hexToTriplet("#12345"), null);
  assert.equal(hexToTriplet(""), null);
});

t("normalizePalette: always nine slots; blank labels and bad colors fall back per field", () => {
  const defaults = normalizePalette(undefined);
  assert.equal(defaults.length, 9);
  assert.deepEqual(defaults[0], { label: "Red", hex: "#e05252" });
  const merged = normalizePalette([{ label: "Urgent", hex: "#ff0000" }, { label: "  ", hex: "nope" }]);
  assert.deepEqual(merged[0], { label: "Urgent", hex: "#ff0000" });
  assert.deepEqual(merged[1], { label: "Orange", hex: "#eb8c34" }); // both fields fell back
  assert.deepEqual(merged[8], defaults[8]);                          // missing entries fall back
});

t("contrastForeground stays light except on genuinely pale colors", () => {
  assert.equal(contrastForeground("#d4aa14"), "#ffffff"); // default yellow: mid-tone, stays white
  assert.equal(contrastForeground("#4c82eb"), "#ffffff"); // default blue
  assert.equal(contrastForeground("#f0bcd5"), "#000000"); // pastel blush flips to black
  assert.equal(contrastForeground("#ffffff"), "#000000");
  assert.equal(contrastForeground("#000000"), "#ffffff");
  assert.equal(contrastForeground("not-a-color"), "#ffffff"); // safe fallback
});

t("every palette preset has nine parseable colors and non-empty labels", () => {
  for (const preset of PALETTE_PRESETS) {
    assert.equal(preset.colors.length, 9, preset.name);
    for (const c of preset.colors) {
      assert.ok(hexToTriplet(c.hex), `${preset.name}: ${c.hex}`);
      assert.ok(c.label.trim().length, `${preset.name}: empty label`);
    }
  }
});

t("moveBlock: a task moves to the end of another section, byte-identical", () => {
  const lines = L("### A\n- [ ] one\n\t- [ ] child\n- [ ] two\n\n### B\n- [ ] bee");
  const out = moveBlock(lines, 3, 0, 0, 1, null);   // A's first item -> end of B
  assert.equal(out.join("\n"), "### A\n- [ ] two\n\n### B\n- [ ] bee\n- [ ] one\n\t- [ ] child");
});

t("moveBlock: before a specific block in the target", () => {
  const lines = L("### A\n- [ ] one\n- [ ] two\n\n### B\n- [ ] bee1\n- [ ] bee2");
  const out = moveBlock(lines, 3, 0, 1, 1, 1);      // A's 'two' before B's 'bee2'
  assert.equal(out.join("\n"), "### A\n- [ ] one\n\n### B\n- [ ] bee1\n- [ ] two\n- [ ] bee2");
});

t("moveBlock: paragraphs gain blank separators; tasks don't", () => {
  const lines = L("### A\nA standalone thought.\n\n### B\n- [ ] task");
  const out = moveBlock(lines, 3, 0, 0, 1, null);
  assert.equal(out.join("\n"), "### A\n\n### B\n- [ ] task\n\nA standalone thought.");
});

t("moveBlock: reorder within the same section, both directions", () => {
  const lines = L("### A\n- [ ] one\n- [ ] two\n- [ ] three");
  assert.equal(moveBlock(lines, 3, 0, 0, 0, 2).join("\n"), "### A\n- [ ] two\n- [ ] one\n- [ ] three");
  assert.equal(moveBlock(lines, 3, 0, 2, 0, 0).join("\n"), "### A\n- [ ] three\n- [ ] one\n- [ ] two");
});

t("moveBlock: dropping a block on its own position is a no-op", () => {
  const lines = L("### A\n- [ ] one\n- [ ] two");
  assert.equal(moveBlock(lines, 3, 0, 0, 0, 0), null);
  assert.equal(moveBlock(lines, 3, 0, 0, 0, 1), null);  // before its own successor
  assert.equal(moveBlock(lines, 3, 0, 0, 0, 0, "after"), null); // below itself
});

t("moveBlock: 'after' a block stays on its side of a following subheading", () => {
  // Dropping B's task on the bottom half of para1 must land between para1 and
  // "#### Sub" — not below the subheading, where "before para2" would put it.
  const lines = L("### A\npara1\n\n#### Sub\npara2\n\n### B\n- [ ] task");
  const after = moveBlock(lines, 3, 1, 0, 0, 0, "after");
  assert.equal(after.join("\n"), "### A\npara1\n- [ ] task\n\n#### Sub\npara2\n\n### B");
  // The top half of para2 still means "under the subheading, above para2".
  const before = moveBlock(lines, 3, 1, 0, 0, 1, "before");
  assert.equal(before.join("\n"), "### A\npara1\n\n#### Sub\n- [ ] task\npara2\n\n### B");
});

t("moveBlock: the 'start' anchor lands above a leading subheading", () => {
  // Dropping on the top half of a heading that opens the card: no movable block
  // sits above it, so the drop anchors to the body's very top.
  const lines = L("### A\n#### Sub\npara\n\n### B\n- [ ] task");
  const out = moveBlock(lines, 3, 1, 0, 0, "start");
  assert.equal(out.join("\n"), "### A\n- [ ] task\n#### Sub\npara\n\n### B");
});

t("moveBlock: same-card 'after' across a subheading, and blank-gap no-ops", () => {
  const lines = L("### A\npara1\n\n#### Sub\npara2");
  // para2 dragged to just under para1 climbs above the subheading.
  assert.equal(moveBlock(lines, 3, 0, 1, 0, 0, "after").join("\n"), "### A\npara1\n\npara2\n\n#### Sub");
  // Dropping para2 right below itself, or right above across only a blank, is a no-op.
  assert.equal(moveBlock(lines, 3, 0, 1, 0, 1, "after"), null);
  assert.equal(moveBlock(L("### A\npara1\n\npara2"), 3, 0, 1, 0, 0, "after"), null);
});

t("sample vault: moving any task of the newest day to another day touches only those two sections", () => {
  const lines = fs.readFileSync(SAMPLE_NOTE, "utf8").split(/\r?\n/);
  const before = parseSections(lines, 3);
  const src = 0, dst = 5;
  const srcBody = lines.slice(before[src].startLine + 1, before[src].endLine);
  const blocks = movableBlocks(srcBody);
  assert.ok(blocks.length >= 2, "newest day has movable blocks");
  for (let b = 0; b < blocks.length; b++) {
    const out = moveBlock(lines, 3, src, b, dst, null);
    const after = parseSections(out, 3);
    assert.equal(after.length, before.length, "section count kept");
    for (let i = 0; i < before.length; i++) {
      if (i === src || i === dst) continue;
      assert.equal(after[i].raw, before[i].raw, "section " + i + " untouched moving block " + b);
    }
    const movedText = srcBody.slice(blocks[b].start, blocks[b].end).join("\n");
    assert.ok(after[dst].raw.includes(movedText), "target gained block " + b);
    assert.ok(!after[src].raw.includes(movedText) || srcBody.join("\n").split(movedText).length > 2,
      "source lost block " + b);
    assert.ok(!/\n\s*\n\s*\n\s*\n/.test(out.join("\n")), "no blank pile-up for block " + b);
  }
});

// ---------- Custom Grid placement ----------

const R = (x, y, w, h) => ({ x, y, w, h });

t("rectsCollide: overlap, touching, and near-touching all count within the gap", () => {
  assert.ok(rectsCollide(R(0, 0, 100, 100), R(50, 50, 100, 100), 12), "overlap");
  assert.ok(rectsCollide(R(0, 0, 100, 100), R(100, 0, 100, 100), 12), "edge-touching");
  assert.ok(rectsCollide(R(0, 0, 100, 100), R(108, 0, 100, 100), 12), "inside the gap");
  assert.ok(!rectsCollide(R(0, 0, 100, 100), R(113, 0, 100, 100), 12), "clear of the gap");
  assert.ok(!rectsCollide(R(0, 0, 100, 100), R(0, 300, 100, 100), 12), "far apart");
});

t("rectsCollide with a zero gap: overlap collides, flush edges and corners don't", () => {
  assert.ok(rectsCollide(R(0, 0, 100, 100), R(99, 0, 100, 100), 0), "1px overlap");
  assert.ok(!rectsCollide(R(0, 0, 100, 100), R(100, 0, 100, 100), 0), "edge-touching is allowed");
  assert.ok(!rectsCollide(R(0, 0, 100, 100), R(0, 100, 100, 100), 0), "stacked flush is allowed");
  assert.ok(!rectsCollide(R(0, 0, 100, 100), R(100, 100, 100, 100), 0), "corner-touching is allowed");
});

t("findFreeSpot with a zero gap lands a card flush below an obstacle", () => {
  const placed = [R(0, 0, 288, 192)];
  const spot = findFreeSpot(R(0, 24, 288, 192), placed, 0, 24);
  assert.deepEqual(spot, R(0, 192, 288, 192));
  assert.ok(!placed.some((o) => rectsCollide(spot, o, 0)));
});

t("findFreeSpot with a zero gap and no step still makes progress", () => {
  const spot = findFreeSpot(R(0, 0, 288, 192), [R(0, 0, 288, 192)], 0);
  assert.ok(spot.y >= 192, "cleared the obstacle, got y=" + spot.y);
});

t("findFreeSpot returns the request when it's legal, clamped to the canvas", () => {
  assert.deepEqual(findFreeSpot(R(40, 60, 280, 200), [], 12), R(40, 60, 280, 200));
  assert.deepEqual(findFreeSpot(R(-30, -5, 280, 200), [], 12), R(0, 0, 280, 200));
});

t("findFreeSpot marches down past occupied space", () => {
  const placed = [R(0, 0, 300, 220)];
  const spot = findFreeSpot(R(10, 10, 280, 200), placed, 12);
  assert.equal(spot.x, 10, "x is kept");
  assert.ok(spot.y >= 232, "cleared below the obstacle plus gap, got y=" + spot.y);
  assert.ok(!placed.some((o) => rectsCollide(spot, o, 12)));
});

t("findFreeSpot threads a gap between two cards when one exists", () => {
  const placed = [R(0, 0, 280, 100), R(0, 400, 280, 100)];
  const spot = findFreeSpot(R(0, 90, 280, 150), placed, 12);
  assert.ok(spot.y >= 112 && spot.y + 150 + 12 <= 400, "landed between, got y=" + spot.y);
});

// ---------- canvas snapping ----------

t("snapRect rounds onto the 24px grid and respects minimums", () => {
  assert.deepEqual(snapRect(R(101, 130, 275, 190), 24, 192, 120), R(96, 120, 264, 192));
  assert.deepEqual(snapRect(R(-15, 5, 100, 40), 24, 192, 120), R(0, 0, 192, 120));
  assert.deepEqual(snapRect(R(48, 72, 288, 192), 24, 192, 120), R(48, 72, 288, 192), "already snapped is unchanged");
});

t("findFreeSpot with a snap step keeps snapped rects on the grid", () => {
  const placed = [R(48, 0, 288, 192)];
  const want = snapRect(R(50, 10, 280, 190), 24, 192, 120);
  const spot = findFreeSpot(want, placed, 12, 24);
  assert.equal(spot.x % 24, 0, "x on grid");
  assert.equal(spot.y % 24, 0, "y on grid, got " + spot.y);
  assert.ok(!placed.some((o) => rectsCollide(spot, o, 12)));
});

// ---------- pinned cards ----------

const PINNED_DOC = L(`### 2026-08-01
a
### 2026-08-02
b
### 2026-08-03
c
### 2026-08-04
d`);

t("applyPinned pulls pinned sections to the front, keeping sort order in both groups", () => {
  const secs = sortSections(parseSections(PINNED_DOC, 3), "desc");
  const out = applyPinned(secs, ["### 2026-08-03", "### 2026-08-01"]);
  assert.deepEqual(out.map((s) => s.title), ["2026-08-03", "2026-08-01", "2026-08-04", "2026-08-02"],
    "pinned lead in desc order, the rest follow in desc order");
});

t("applyPinned ignores pins that match no section and leaves order alone when none match", () => {
  const secs = sortSections(parseSections(PINNED_DOC, 3), "asc");
  assert.deepEqual(applyPinned(secs, ["### gone"]).map((s) => s.title),
    secs.map((s) => s.title));
  assert.deepEqual(applyPinned(secs, ["### gone", "### 2026-08-04"]).map((s) => s.title),
    ["2026-08-04", "2026-08-01", "2026-08-02", "2026-08-03"]);
});

t("applyPinned with every section pinned is the plain sort order", () => {
  const secs = sortSections(parseSections(PINNED_DOC, 3), "asc");
  const all = secs.map((s) => s.headingRaw);
  assert.deepEqual(applyPinned(secs, all).map((s) => s.title), secs.map((s) => s.title));
});

// ---------- quick add ----------

const QUICK_DOC = L(`### 2026-08-02
- [ ] first
- [ ] last

### 2026-08-01
old`);

t("insertIntoSection bottom lands after the last content line, before the blank separator", () => {
  const secs = parseSections(QUICK_DOC, 3);
  const out = insertIntoSection(QUICK_DOC, secs[0], "- [ ] new task", "bottom");
  assert.deepEqual(out.slice(0, 5), ["### 2026-08-02", "- [ ] first", "- [ ] last", "- [ ] new task", ""]);
  assert.equal(out.length, QUICK_DOC.length + 1);
});

t("insertIntoSection top lands right under the heading", () => {
  const secs = parseSections(QUICK_DOC, 3);
  const out = insertIntoSection(QUICK_DOC, secs[0], "urgent", "top");
  assert.deepEqual(out.slice(0, 3), ["### 2026-08-02", "urgent", "- [ ] first"]);
});

t("insertIntoSection keeps multi-line text and strips trailing whitespace", () => {
  const secs = parseSections(QUICK_DOC, 3);
  const out = insertIntoSection(QUICK_DOC, secs[1], "line one\nline two\n\n", "bottom");
  assert.deepEqual(out.slice(-3), ["old", "line one", "line two"]);
});

t("insertIntoSection round-trips: the other section is untouched", () => {
  const secs = parseSections(QUICK_DOC, 3);
  const out = insertIntoSection(QUICK_DOC, secs[0], "x", "bottom");
  const after = parseSections(out, 3);
  assert.equal(after[1].raw, secs[1].raw);
});

// ---------- paste (insertAfterBlock) ----------

const PASTE_DOC = L(`### 2026-08-02
- [ ] first
para one

- [ ] last

### 2026-08-01
old`);

t("insertAfterBlock puts a list item directly under the clicked block, no padding", () => {
  const secs = parseSections(PASTE_DOC, 3);
  const out = insertAfterBlock(PASTE_DOC, secs[0], 0, "- [ ] pasted");
  assert.deepEqual(out.slice(0, 4), ["### 2026-08-02", "- [ ] first", "- [ ] pasted", "para one"]);
});

t("insertAfterBlock pads a pasted paragraph with blank lines on both sides", () => {
  const secs = parseSections(PASTE_DOC, 3);
  // Pasted between "- [ ] first" and "para one" — without padding the paragraph
  // would merge into "para one" below (and read as part of the list above).
  const out = insertAfterBlock(PASTE_DOC, secs[0], 0, "pasted para");
  assert.deepEqual(out.slice(0, 5), ["### 2026-08-02", "- [ ] first", "", "pasted para", ""]);
});

t("insertAfterBlock keeps multi-line pastes together and returns null for a bad index", () => {
  const secs = parseSections(PASTE_DOC, 3);
  const out = insertAfterBlock(PASTE_DOC, secs[0], 2, "- [ ] a\n\t- [ ] child\n");
  assert.deepEqual(out.slice(4, 7), ["- [ ] last", "- [ ] a", "\t- [ ] child"]);
  assert.equal(insertAfterBlock(PASTE_DOC, secs[0], 9, "x"), null);
});

t("insertAfterBlock leaves the other section untouched", () => {
  const secs = parseSections(PASTE_DOC, 3);
  const out = insertAfterBlock(PASTE_DOC, secs[0], 1, "pasted");
  const after = parseSections(out, 3);
  assert.equal(after[1].raw, secs[1].raw);
});

t("sectionFromEdited re-describes the section, heading edits included", () => {
  const [orig] = parseSections(L(`### 2026-08-06
- [ ] a`), 3);
  const edited = "### renamed\n- [ ] a\n- [ ] b";
  const next = sectionFromEdited(orig, edited);
  assert.equal(next.headingRaw, "### renamed");
  assert.equal(next.title, "renamed");
  assert.equal(next.raw, edited);
  assert.equal(next.body, "- [ ] a\n- [ ] b");
  assert.equal(next.endLine, orig.startLine + 3);
});

t("sectionFromEdited predicts what parseSections yields after the write", () => {
  const lines = L(`### one
a
### two
b`);
  const secs = parseSections(lines, 3);
  const edited = "### one\na\nc";
  lines.splice(secs[0].startLine, secs[0].endLine - secs[0].startLine, ...edited.split("\n"));
  const after = parseSections(lines, 3);
  const predicted = sectionFromEdited(secs[0], edited);
  assert.equal(after[0].raw, predicted.raw);
  assert.equal(after[0].headingRaw, predicted.headingRaw);
  assert.equal(after[0].endLine, predicted.endLine);
  assert.equal(after[1].raw, secs[1].raw);
});

t("unfiledSection grabs text above the first heading, below frontmatter", () => {
  const pre = unfiledSection(L(`---
title: x
---

- [ ] loose task
note line

### 2026-08-06
body`), "_Unfiled_");
  assert.equal(pre.title, "_Unfiled_");
  assert.equal(pre.headingRaw, UNFILED_KEY);
  assert.equal(pre.raw, "- [ ] loose task\nnote line");
  assert.equal(pre.startLine, 4);
  assert.equal(pre.endLine, 6);
  assert.ok(pre.unfiled);
});

t("unfiledSection: any heading rank ends the preamble; fenced headings don't", () => {
  const pre = unfiledSection(L(`\`\`\`
### fenced
\`\`\`
tail
## real`), "_Unfiled_");
  assert.equal(pre.raw, "```\n### fenced\n```\ntail");
});

t("unfiledSection is null when the file starts at a heading or is blank", () => {
  assert.equal(unfiledSection(L(`### top
body`), "_Unfiled_"), null);
  assert.equal(unfiledSection(L(`---
a: 1
---

### top`), "_Unfiled_"), null);
});

t("parseCards prepends the unfiled card; null title turns it off", () => {
  const lines = L(`loose
### one
a`);
  const cards = parseCards(lines, 3, "_Unfiled_");
  assert.equal(cards.length, 2);
  assert.ok(cards[0].unfiled);
  assert.equal(cards[1].title, "one");
  assert.equal(parseCards(lines, 3, null).length, 1);
});

t("sortSections keeps the unfiled card first in every order", () => {
  const cards = parseCards(L(`loose
### 2026-08-05
a
### 2026-08-07
b`), 3, "_Unfiled_");
  for (const order of ["asc", "desc", "doc"]) {
    assert.ok(sortSections(cards, order)[0].unfiled, `unfiled first under ${order}`);
  }
});

t("moveBlockBetween moves a task out of the unfiled preamble into a section", () => {
  const lines = L(`- [ ] loose
### one
- [ ] a`);
  const [pre, one] = parseCards(lines, 3, "_Unfiled_");
  const out = moveBlockBetween(lines, pre, 0, one, null);
  assert.equal(out.join("\n"), `### one
- [ ] a
- [ ] loose`);
});

t("moveBlockBetween moves a task into the unfiled preamble's top", () => {
  const lines = L(`loose
### one
- [ ] a`);
  const [pre, one] = parseCards(lines, 3, "_Unfiled_");
  const out = moveBlockBetween(lines, one, 0, pre, 0);
  assert.equal(out.join("\n"), `- [ ] a
loose
### one`);
});

t("sectionFromEdited on the unfiled card treats every line as body", () => {
  const pre = unfiledSection(L(`loose
### one`), "_Unfiled_");
  const edited = "loose\nmore";
  const after = sectionFromEdited(pre, edited);
  assert.equal(after.raw, edited);
  assert.equal(after.body, edited);
  assert.equal(after.headingRaw, UNFILED_KEY);
  assert.equal(after.title, "_Unfiled_");
  assert.equal(after.endLine, 2);
});

t("removeBlock deletes a task with its sub-items", () => {
  const lines = L(`### one
- [ ] a
	- [ ] nested
- [ ] b`);
  const [one] = parseSections(lines, 3);
  const out = removeBlock(lines, one, 0);
  assert.equal(out.join("\n"), `### one
- [ ] b`);
});

t("removeBlock collapses the doubled blank a deleted paragraph leaves", () => {
  const lines = L(`### one
first

middle

last`);
  const [one] = parseSections(lines, 3);
  const out = removeBlock(lines, one, 1);
  assert.equal(out.join("\n"), `### one
first

last`);
});

t("removeBlock refuses an out-of-range block", () => {
  const lines = L(`### one
- [ ] a`);
  const [one] = parseSections(lines, 3);
  assert.equal(removeBlock(lines, one, 5), null);
});

t("titleHasDate spots an ISO date anywhere in the title", () => {
  assert.ok(titleHasDate("2026-08-06, Thursday", "YYYY-MM-DD, dddd"));
  assert.ok(titleHasDate("prefix 2026-08-06 suffix", ""));
  assert.ok(!titleHasDate("Groceries", "YYYY-MM-DD, dddd"), "plain title is not a date");
  assert.ok(!titleHasDate("Meeting 12-34", ""), "partial numbers are not a date");
});

t("template placeholders fill title, the card's own date, and formats", () => {
  const out = applyTemplatePlaceholders(
    "# {{title}}\n- [ ] plan {{date}}\n- [ ] recap {{ date : MM-DD }}\nat {{time:HH}}",
    "2026-08-20, Thursday",
    "YYYY-MM-DD, dddd",
  );
  assert.ok(out.includes("# 2026-08-20, Thursday"), "title replaced");
  assert.ok(out.includes("plan 2026-08-20"), "{{date}} uses the heading's date, not today");
  assert.ok(out.includes("recap STUB-MM-DD"), "custom date format passed through");
  assert.ok(out.includes("at STUB-HH"), "custom time format passed through");
});

t("a template without placeholders passes through untouched", () => {
  const raw = "- [ ] standing item\n\ttab-indented note";
  assert.equal(applyTemplatePlaceholders(raw, "Groceries", "YYYY-MM-DD, dddd"), raw);
});

// ---------- hierarchy layout ----------

const HIER_NOTE = L(`intro card text
# Alpha
## A1
### card1
- a
### card2
## A2
### card3
# Beta
### card4
## B1
### card5`);

t("parseAncestorHeadings collects only headings above the card level", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  assert.deepEqual(heads.map((h) => [h.level, h.title]), [
    [1, "Alpha"], [2, "A1"], [2, "A2"], [1, "Beta"], [2, "B1"],
  ]);
  assert.equal(heads[0].line, 1);
});

t("parseAncestorHeadings skips fences and frontmatter", () => {
  const heads = parseAncestorHeadings(L(`---
title: x
---
\`\`\`
# fake
\`\`\`
# real`), 3);
  assert.deepEqual(heads.map((h) => h.title), ["real"]);
});

t("hierarchy column 1 lists H1s with ranges to the next H1", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const cards = parseSections(HIER_NOTE, 3).map((s) => s.headingLine);
  const items = hierarchyColumnItems(heads, 1, 0, HIER_NOTE.length, cards);
  assert.deepEqual(items.map((i) => i.label), ["Alpha", "Beta"]);
  assert.equal(items[0].start, 1);
  assert.equal(items[0].end, 8, "Alpha ends where Beta starts");
  assert.equal(items[1].end, HIER_NOTE.length);
});

t("a drilled column lists only the selected branch's children", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const cards = parseSections(HIER_NOTE, 3).map((s) => s.headingLine);
  const alpha = hierarchyColumnItems(heads, 1, 0, HIER_NOTE.length, cards)[0];
  const items = hierarchyColumnItems(heads, 2, alpha.start, alpha.end, cards);
  assert.deepEqual(items.map((i) => i.label), ["A1", "A2"]);
  // cards under A1 are card1+card2, under A2 just card3
  assert.equal(cards.filter((l) => l >= items[0].start && l < items[0].end).length, 2);
  assert.equal(cards.filter((l) => l >= items[1].start && l < items[1].end).length, 1);
});

t("cards before the level's first heading get a synthetic gap item", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const cards = parseSections(HIER_NOTE, 3).map((s) => s.headingLine);
  const beta = hierarchyColumnItems(heads, 1, 0, HIER_NOTE.length, cards)[1];
  const items = hierarchyColumnItems(heads, 2, beta.start, beta.end, cards);
  assert.equal(items[0].key, HIER_GAP_KEY, "card4 has no H2, so Beta leads with the gap item");
  assert.ok(cards.some((l) => l >= items[0].start && l < items[0].end), "card4 falls in the gap");
  assert.deepEqual(items.slice(1).map((i) => i.label), ["B1"]);
});

t("the unfiled preamble reaches the cards pane through gap items", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const pre = unfiledSection(HIER_NOTE, "Unfiled");
  const cards = [pre.headingLine, ...parseSections(HIER_NOTE, 3).map((s) => s.headingLine)];
  const items = hierarchyColumnItems(heads, 1, 0, HIER_NOTE.length, cards);
  assert.equal(items[0].key, HIER_GAP_KEY);
  assert.ok(pre.headingLine >= items[0].start && pre.headingLine < items[0].end);
});

t("headingLevelsIn lists only levels present, skipping fences and frontmatter", () => {
  assert.deepEqual(headingLevelsIn(L(HIER_NOTE.join("\n"))), [1, 2, 3]);
  assert.deepEqual(headingLevelsIn(L("---\ntags: x\n---\n\`\`\`\n# fake\n\`\`\`\n## real\n##### deep")), [2, 5]);
  assert.deepEqual(headingLevelsIn(L("no headings here")), []);
});

t("openTaskCount counts unchecked tasks only, skipping fences", () => {
  assert.equal(openTaskCount("- [ ] a\n- [x] done\n\t- [ ] nested\nplain text\n1. [ ] numbered"), 3);
  assert.equal(openTaskCount("```\n- [ ] fenced\n```\n- [ ] real"), 1);
  assert.equal(openTaskCount("no tasks here"), 0);
});

t("a range with no headings at the level yields only the gap item (or nothing)", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const cards = parseSections(HIER_NOTE, 3).map((s) => s.headingLine);
  const withCards = hierarchyColumnItems(heads, 2, 9, 10, cards); // Beta's headingless start
  assert.deepEqual(withCards.map((i) => i.key), [HIER_GAP_KEY]);
  const empty = hierarchyColumnItems(heads, 2, 0, 1, []); // just the intro text
  assert.equal(empty.length, 0);
});

t("groupByAncestor groups cards under their nearest ancestor heading", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const cards = parseSections(HIER_NOTE, 3);
  const groups = groupByAncestor(cards, heads);
  assert.deepEqual(groups.map((g) => g.title), ["A1", "A2", "Beta", "B1"]);
  assert.deepEqual(groups.map((g) => g.sections.map((s) => s.title)), [
    ["card1", "card2"], ["card3"], ["card4"], ["card5"],
  ], "card4 has no H2, so its nearest ancestor is the H1 Beta");
  assert.ok(groups.every((g) => g.key.startsWith("#")), "keys are the raw heading lines");
});

t("groupByAncestor: groups follow their first card's order; no ancestor means key \"\"", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const cards = sortSections(parseSections(HIER_NOTE, 3), "desc");
  const groups = groupByAncestor(cards, heads);
  assert.deepEqual(groups.map((g) => g.title), ["B1", "Beta", "A2", "A1"]);
  assert.deepEqual(groups[3].sections.map((s) => s.title), ["card2", "card1"], "in-group sort order kept");
  const pre = unfiledSection(HIER_NOTE, "Unfiled");
  const withPre = groupByAncestor([pre, ...parseSections(HIER_NOTE, 3)], heads);
  assert.equal(withPre[0].key, "", "the preamble card has no ancestor");
});

t("groupByAncestor with the card lines: headings holding no cards get empty groups, in place", () => {
  const note = L("# one\n## a\n## b\n# two\n# three\n## c\n# four\n## sub\ntext\n# five");
  const cards = parseSections(note, 2);
  const lines = cards.map((s) => s.headingLine);
  const heads = parseAncestorHeadings(note, 2);
  assert.deepEqual(groupByAncestor(cards, heads).map((g) => g.title), ["one", "three", "four"], "without the lines, as before");
  const groups = groupByAncestor(cards, heads, lines);
  assert.deepEqual(groups.map((g) => [g.title, g.sections.length]), [["one", 2], ["two", 0], ["three", 1], ["four", 1], ["five", 0]]);
  const desc = groupByAncestor(sortSections(cards, "desc"), heads, lines);
  assert.deepEqual(desc.map((g) => g.title), ["four", "five", "three", "one", "two"], "an empty group follows the heading above it");
  // A heading whose cards all sit under sub-headings leads them, with their count; an
  // empty sub-heading shows too, and a card that is pinned (not in the list) still counts.
  const deep = L("# part\n## ch1\n### s1\n## ch2\n# empty part\n## empty ch");
  const dc = parseSections(deep, 3);
  const dh = parseAncestorHeadings(deep, 3);
  assert.deepEqual(groupByAncestor(dc, dh, dc.map((s) => s.headingLine)).map((g) => [g.title, g.total]), [["part", 1], ["ch1", undefined], ["ch2", 0], ["empty part", 0], ["empty ch", 0]]);
  assert.deepEqual(groupByAncestor([], dh, dc.map((s) => s.headingLine)).map((g) => g.title), ["part", "ch1", "ch2", "empty part", "empty ch"]);
});

t("reverseGroups: bars run last-first, in-group order kept, the preamble still leads", () => {
  const heads = parseAncestorHeadings(HIER_NOTE, 3);
  const groups = groupByAncestor(parseSections(HIER_NOTE, 3), heads);
  const reversed = reverseGroups(groups);
  assert.deepEqual(reversed.map((g) => g.title), groups.map((g) => g.title).reverse());
  assert.deepEqual(reversed[reversed.length - 1].sections, groups[0].sections, "cards keep their order inside a group");
  const pre = unfiledSection(HIER_NOTE, "Unfiled");
  const withPre = reverseGroups(groupByAncestor([pre, ...parseSections(HIER_NOTE, 3)], heads));
  assert.equal(withPre[0].key, "", "the bar-less preamble stays first");
  assert.deepEqual(withPre.slice(1).map((g) => g.title), groups.map((g) => g.title).reverse());
  assert.equal(resolveViewSettings({ sectionsReversed: true }, {}, { layout: "grid", headingLevel: 2, sortOrder: "doc" }).sectionsReversed, true);
  assert.equal(resolveViewSettings(undefined, {}, { layout: "grid", headingLevel: 2, sortOrder: "doc" }).sectionsReversed, undefined);
});


t("toggleStarInLine adds and removes the emoji on paragraphs, list items, and tasks", () => {
  assert.equal(toggleStarInLine("plain paragraph", "\u2b50"), "\u2b50 plain paragraph");
  assert.equal(toggleStarInLine("\u2b50 plain paragraph", "\u2b50"), "plain paragraph");
  assert.equal(toggleStarInLine("- item text", "\u2b50"), "- \u2b50 item text");
  assert.equal(toggleStarInLine("- \u2b50 item text", "\u2b50"), "- item text");
  assert.equal(toggleStarInLine("- [ ] task text", "\u2b50"), "- [ ] \u2b50 task text");
  assert.equal(toggleStarInLine("- [x] done \u2705 2026-01-01", "\u2b50"), "- [x] \u2b50 done \u2705 2026-01-01");
  assert.equal(toggleStarInLine("1. [/] in progress", "\u2b50"), "1. [/] \u2b50 in progress");
  assert.equal(toggleStarInLine("2) numbered", "\u2b50"), "2) \u2b50 numbered");
});

t("toggleStarInLine round-trips with a multi-codepoint emoji", () => {
  const emoji = "\u2b50\ufe0f";
  const starred = toggleStarInLine("- [ ] task", emoji);
  assert.equal(starred, "- [ ] \u2b50\ufe0f task");
  assert.equal(toggleStarInLine(starred, emoji), "- [ ] task");
});

t("blockStarred sees the emoji only after the marker/checkbox, not mid-line", () => {
  assert.ok(blockStarred("\u2b50 paragraph", "\u2b50"));
  assert.ok(blockStarred("- [ ] \u2b50 task", "\u2b50"));
  assert.ok(!blockStarred("- [ ] rate it \u2b50", "\u2b50"));
  assert.ok(!blockStarred("- [ ] task", "\u2b50"));
  assert.ok(!blockStarred("anything", ""), "a blank emoji never matches");
});

t("sectionHasStar checks movable blocks only, ignoring fences and blockquotes", () => {
  assert.ok(sectionHasStar(L("intro\n\n- \u2b50 starred item"), "\u2b50"));
  assert.ok(!sectionHasStar(L("intro\n\n- plain item"), "\u2b50"));
  assert.ok(!sectionHasStar(L("```\n\u2b50 in a fence\n```\n\n> \u2b50 in a quote"), "\u2b50"));
});


t("starInfo: hidden only when starred-only would actually hide something", () => {
  assert.deepEqual(starInfo(L("\u2b50 only starred line"), "\u2b50"), { has: true, hidden: false, count: 1 });
  assert.deepEqual(starInfo(L("- \u2b50 starred\n- \u2b50 also starred"), "\u2b50"), { has: true, hidden: false, count: 2 });
  assert.deepEqual(starInfo(L("- \u2b50 starred\n- plain sibling"), "\u2b50"), { has: true, hidden: true, count: 1 });
  assert.deepEqual(starInfo(L("\u2b50 starred\n\n> a quote hides too"), "\u2b50"), { has: true, hidden: true, count: 1 });
  assert.deepEqual(starInfo(L("no stars here"), "\u2b50"), { has: false, hidden: true, count: 0 });
  assert.deepEqual(starInfo(L(""), "\u2b50"), { has: false, hidden: false, count: 0 }, "an empty body hides nothing");
});


t("titleToIso reads ISO dates anywhere in a title, and strict-format titles", () => {
  assert.equal(titleToIso("2026-08-26, Wednesday", "YYYY-MM-DD, dddd"), "2026-08-26");
  assert.equal(titleToIso("Notes for 2026-01-05", ""), "2026-01-05");
  assert.equal(titleToIso("Groceries", "YYYY-MM-DD, dddd"), null);
  assert.equal(titleToIso("2026-13-99 nonsense", ""), null, "an impossible date is not a date");
  assert.ok(!titleHasDate("2026-13-99 nonsense", ""), "titleHasDate agrees an impossible date is not a date");
  assert.equal(
    titleToIso("2026.08.26 (was 2026-13-99)", "YYYY.MM.DD"),
    "2026-08-26",
    "an invalid ISO falls back to the format parse instead of vetoing it",
  );
});

t("dateHeadingLevel picks the heading level whose titles name days", () => {
  const note = L("# Year\n## Month 1\n### 2026-08-17, Monday\nx\n### 2026-08-20, Thursday\ny\n## Month 2\n### 2026-08-21, Friday\nz");
  assert.equal(dateHeadingLevel(note, "YYYY-MM-DD, dddd"), 3);
  assert.equal(dateHeadingLevel(L("# A\n## B\ntext"), "YYYY-MM-DD, dddd"), null);
});


t("titleHasDate and titleToIso accept a heading that STARTS with the date", () => {
  assert.ok(titleHasDate("2026.08.26 planning day", "YYYY.MM.DD"));
  assert.equal(titleToIso("2026.08.26 planning day", "YYYY.MM.DD"), "2026-08-26");
  assert.equal(titleToIso("2026.08.26 — review, then retro", "YYYY.MM.DD"), "2026-08-26");
  assert.equal(titleToIso("planning 2026.08.26", "YYYY.MM.DD"), null, "mid-title is not a date heading");
  assert.ok(!titleHasDate("no dates here", "YYYY.MM.DD"));
});


t("titleDetectDate: * wildcards allow text before and/or after the date", () => {
  const iso = (m) => (m ? m.format("YYYY-MM-DD") : null);
  assert.equal(iso(titleDetectDate("meeting notes 2026.08.26", "*YYYY.MM.DD")), "2026-08-26");
  assert.equal(iso(titleDetectDate("2026.08.26 planning", "YYYY.MM.DD*")), "2026-08-26");
  assert.equal(iso(titleDetectDate("notes — 2026.08.26 — retro", "*YYYY.MM.DD*")), "2026-08-26");
  assert.equal(iso(titleDetectDate("2026.08.26 planning", "*YYYY.MM.DD")), null, "no trailing * means the date ends the title");
  assert.equal(iso(titleDetectDate("notes 2026.08.26", "YYYY.MM.DD*")), null, "no leading * means the date starts the title");
  assert.equal(iso(titleDetectDate("2026.08.26", "YYYY.MM.DD")), "2026-08-26", "no wildcards: the whole title");
  assert.equal(iso(titleDetectDate("anything", "")), null, "empty pattern never matches");
});

t("titleHasDate and titleToIso consult the custom detection pattern last", () => {
  assert.ok(titleHasDate("standup 2026.08.26", "YYYY-MM-DD, dddd", "*YYYY.MM.DD*"));
  assert.equal(titleToIso("standup 2026.08.26", "YYYY-MM-DD, dddd", "*YYYY.MM.DD*"), "2026-08-26");
  assert.ok(!titleHasDate("standup 2026.08.26", "YYYY-MM-DD, dddd"), "without the pattern it is not a date");
});

t("imageLinksIn finds wiki and markdown images in document order", () => {
  const links = imageLinksIn(
    [
      "Intro text with ![[shot one.png]] inline.",
      "![alt text](assets/diagram.jpg \"a title\")",
      "![[sub/photo.webp|300]] and ![[notes/deep dive#section]]",
      "![](https://example.com/pic)",
      "![spaced](<my folder/spaced name.png>)",
    ].join("\n"),
  );
  assert.deepEqual(links, [
    { target: "shot one.png", external: false },
    { target: "assets/diagram.jpg", external: false },
    { target: "sub/photo.webp", external: false },
    { target: "notes/deep dive", external: false },
    { target: "https://example.com/pic", external: true },
    { target: "my folder/spaced name.png", external: false },
  ]);
});

t("imageLinksIn: markdown links need a media extension unless external; plain links don't count", () => {
  const links = imageLinksIn(
    ["[not an image](picture.png)", "![](document.pdf)", "![](HTTPS://Example.com/x?raw=1)", "![](chart.SVG)"].join("\n"),
  );
  assert.deepEqual(links, [
    { target: "HTTPS://Example.com/x?raw=1", external: true },
    { target: "chart.SVG", external: false },
  ]);
});

t("imageLinkSpans reports exact ranges, so removal can excise the markup", () => {
  const content = "before ![[a.png]] middle ![x](b.jpg) and <img src=\"c.gif\"> after";
  const spans = imageLinkSpans(content);
  assert.deepEqual(
    spans.map((s) => content.slice(s.start, s.end)),
    ["![[a.png]]", "![x](b.jpg)", '<img src="c.gif">'],
  );
});

t("sortTasksLayout: dates lead, then first tag, then title; desc flips; doc keeps", () => {
  const lines = [
    "### Untagged notes",
    "- [ ] plain",
    "### 2026-08-05, Wednesday",
    "- [ ] dated later",
    "### Errands",
    "- [ ] buy stamps #admin",
    "### 2026-08-03, Monday",
    "- [ ] dated earlier",
    "### Writing",
    "- [ ] draft post #writing and #admin second",
  ];
  const sections = parseCards(lines, 3, null);
  const titles = (order) => sortTasksLayout(sections, "YYYY-MM-DD, dddd", "", order).map((s) => s.title);
  assert.deepEqual(titles("asc"), [
    "2026-08-03, Monday",
    "2026-08-05, Wednesday",
    "Errands",
    "Writing",
    "Untagged notes",
  ]);
  assert.deepEqual(titles("desc"), [...titles("asc")].reverse());
  assert.deepEqual(titles("doc"), sections.map((s) => s.title), "doc keeps the note's order");
  assert.equal(firstBodyTag("- [ ] buy stamps #admin"), "admin");
  assert.equal(firstBodyTag("no tags here"), null);
  // Task-count sorts: fewest first ascending, stable on ties, fences don't count.
  const byCount = sortTasksLayout(sections, "YYYY-MM-DD, dddd", "", "count-asc").map((se) => sectionTaskCount(se.body));
  assert.deepEqual(byCount, [...byCount].sort((a, b) => a - b));
  const descCount = sortTasksLayout(sections, "YYYY-MM-DD, dddd", "", "count-desc").map((se) => sectionTaskCount(se.body));
  assert.deepEqual(descCount, [...byCount].reverse());
});

t("deckExcerpt: frontmatter dropped, markers stripped, capped with an ellipsis", () => {
  const excerpt = deckExcerpt(
    ["---", "tag: x", "---", "", "## Heading", "> quoted line", "- [x] a done task", "1. ordered", "plain text"].join("\n"),
  );
  assert.equal(excerpt, "Heading\nquoted line\na done task\nordered\nplain text");
  const long = deckExcerpt("x".repeat(500), 8, 40);
  assert.equal(long.length, 40);
  assert.ok(long.endsWith("…"));
  assert.equal(deckExcerpt(""), "");
});

t("heatmapDays tallies tasks per dated section; same-day sections pool", () => {
  const lines = [
    "### 2026-08-05, Wednesday",
    "- [ ] open one",
    "- [x] done one",
    "- [X] done two",
    "prose doesn't count [x] even with brackets",
    "### Not a date",
    "- [x] ignored",
    "### 2026-08-05, Wednesday again",
    "- [ ] open two",
    "### 2026-08-06, Thursday",
    "just prose",
  ];
  const days = heatmapDays(parseCards(lines, 3, null), "YYYY-MM-DD, dddd");
  assert.deepEqual([...days.keys()].sort(), ["2026-08-05", "2026-08-06"]);
  assert.deepEqual((({ done, open, headingLine }) => ({ done, open, headingLine }))(days.get("2026-08-05")), { done: 2, open: 2, headingLine: 0 });
  assert.deepEqual((({ done, open, headingLine }) => ({ done, open, headingLine }))(days.get("2026-08-06")), { done: 0, open: 0, headingLine: 9 });
});

t("heatmapDays ignores tasks inside code fences", () => {
  const sections = parseCards(["### 2026-03-02", "```", "- [ ] fenced", "```", "- [ ] real"], 3, null);
  assert.deepEqual((({ done, open, headingLine }) => ({ done, open, headingLine }))(heatmapDays(sections, "YYYY-MM-DD").get("2026-03-02")), { done: 0, open: 1, headingLine: 0 });
});

t("heatmapStreaks: longest run wins; current forgives an unwritten today", () => {
  const days = ["2026-08-01", "2026-08-02", "2026-08-03", "2026-08-10", "2026-08-11"];
  assert.deepEqual(heatmapStreaks(days, "2026-08-11"), { current: 2, longest: 3 });
  assert.deepEqual(heatmapStreaks(days, "2026-08-12"), { current: 2, longest: 3 }, "today missing counts through yesterday");
  assert.deepEqual(heatmapStreaks(days, "2026-08-20"), { current: 0, longest: 3 }, "a stale note has no current streak");
  assert.deepEqual(heatmapStreaks([], "2026-08-20"), { current: 0, longest: 0 });
  // Month boundary: consecutive across 08-31 -> 09-01.
  assert.deepEqual(heatmapStreaks(["2026-08-31", "2026-09-01"], "2026-09-01"), { current: 2, longest: 2 });
});

t("urlLinksIn: markdown labels win, bare URLs dedupe, media embeds are skipped", () => {
  const links = urlLinksIn(
    [
      "# Model Options",
      "https://example.com/models/rack-model-1372065",
      "See [the docs](https://docs.example.com/guide) and https://docs.example.com/guide again.",
      "Autolinked: <https://example.org/page>.",
      "![preview](https://example.com/hosted.jpg)",
      "Trailing punctuation (https://example.net/x), stays off.",
    ].join("\n"),
  );
  assert.deepEqual(links, [
    { url: "https://example.com/models/rack-model-1372065", label: "example.com/models/rack-model-1372065" },
    { url: "https://docs.example.com/guide", label: "the docs" },
    { url: "https://example.org/page", label: "example.org/page" },
    { url: "https://example.net/x", label: "example.net/x" },
  ]);
});

t("imageLinksIn: HTML <img> tags, data: URIs, and video files all count", () => {
  const links = imageLinksIn(
    [
      '<img src="attachments/pasted.png" alt="pasted">',
      "<img src='https://example.com/hosted.jpg' width=200>",
      "<img class=\"x\" src=bare-src.gif>",
      "<img src=\"not-media.txt\">",
      "![](data:image/png;base64,iVBORw0KGgo=)",
      "![[demo clip.mp4]]",
      "![](walkthrough.webm)",
    ].join("\n"),
  );
  assert.deepEqual(links, [
    { target: "attachments/pasted.png", external: false },
    { target: "https://example.com/hosted.jpg", external: true },
    { target: "bare-src.gif", external: false },
    { target: "data:image/png;base64,iVBORw0KGgo=", external: true },
    { target: "demo clip.mp4", external: false },
    { target: "walkthrough.webm", external: false },
  ]);
});

t("propertiesSection: the lines between the fences, tolerating leading blanks", () => {
  const lines = L("\n---\ntitle: Hello\ntags: [a, b]\n---\nintro\n### one");
  const s = propertiesSection(lines, "Properties");
  assert.equal(s.headingRaw, PROPERTIES_KEY);
  assert.equal(s.body, "title: Hello\ntags: [a, b]");
  assert.equal(s.raw, s.body, "body-only: the fences are never card content");
  assert.deepEqual([s.startLine, s.endLine], [2, 4]);
  assert.ok(s.unfiled && s.properties);
});

t("propertiesSection: null without a block, with an unclosed block, or an empty one", () => {
  assert.equal(propertiesSection(L("### one\nbody"), "P"), null);
  assert.equal(propertiesSection(L("---\ntitle: x\n### one"), "P"), null);
  assert.equal(propertiesSection(L("---\n\n---\n### one"), "P"), null);
});

t("parseCards puts the properties card first, then the unfiled card", () => {
  const lines = L("---\nstatus: Active\n---\nloose text\n### one\nbody");
  const cards = parseCards(lines, 3, "_Unfiled_", "Properties");
  assert.deepEqual(cards.map((c) => c.title), ["Properties", "_Unfiled_", "one"]);
  assert.equal(parseCards(lines, 3, "_Unfiled_").length, 2, "off by default");
  const sorted = sortSections(cards, "asc");
  assert.deepEqual(sorted.map((c) => c.title), ["Properties", "_Unfiled_", "one"], "sorting keeps them first");
});

t("propertiesMarkdown: scalars, inline and block lists, tags, quotes, and pipes", () => {
  const md = propertiesMarkdown(["title: \"[[Some Note]]\"", "tags: [work, home]", "people:", "  - Ann", "  - Bob", "note: a | b", "empty:", "aliases:", "  - x"].join("\n"));
  const rows = md.split("\n");
  assert.equal(rows[0], "| Property | Value |");
  assert.ok(rows.includes("| title | [[Some Note]] |"), "quotes shed so links render");
  assert.ok(rows.includes("| tags | #work, #home |"), "tags become tags");
  assert.ok(rows.includes("| people | Ann, Bob |"), "block lists join");
  assert.ok(rows.includes("| note | a \\| b |"), "pipes escaped");
  assert.ok(rows.includes("| empty |  |"), "empty value keeps its row");
  assert.ok(rows.includes("| aliases | x |"));
});

t("propertiesMarkdown falls back to a code block when nothing parses", () => {
  assert.ok(propertiesMarkdown("- just\n- a list").startsWith("```yaml"));
});

t("sectionFromEdited keeps the properties card body-only", () => {
  const s = propertiesSection(L("---\na: 1\n---\n### one"), "P");
  const e = sectionFromEdited(s, "a: 2\nb: 3");
  assert.equal(e.raw, "a: 2\nb: 3");
  assert.equal(e.headingRaw, PROPERTIES_KEY, "the key never changes");
  assert.equal(e.endLine, 3);
});

t("parseYamlProperties records each property's shape and lines", () => {
  const props = parseYamlProperties(["title: \"[[Note]]\"", "tags: [a, b]", "people:", "  - Ann", "  - Bob", "", "note: |", "  line one", "  line two", "count: 3"].join("\n"));
  assert.deepEqual(props.map((p) => [p.key, p.shape, p.start, p.end]), [
    ["title", "scalar", 0, 1], ["tags", "inline", 1, 2], ["people", "block", 2, 5], ["note", "folded", 6, 9], ["count", "scalar", 9, 10],
  ]);
  assert.equal(props[0].quote, '"');
  assert.equal(props[3].text, "line one\nline two");
});

t("setYamlProperty rewrites one property in its original shape and nothing else", () => {
  const yaml = ["title: \"[[Note]]\"", "tags: [a, b]", "people:", "  - Ann", "", "count: 3"].join("\n");
  assert.equal(setYamlProperty(yaml, "title", "[[Other]]").split("\n")[0], "title: \"[[Other]]\"", "quotes kept");
  assert.equal(setYamlProperty(yaml, "tags", "#x, y").split("\n")[1], "tags: [x, y]", "inline list, # shed from tags");
  const block = setYamlProperty(yaml, "people", "Cy, Di").split("\n");
  assert.deepEqual(block.slice(2, 6), ["people:", "  - Cy", "  - Di", ""], "block list keeps its indent and the blank after it");
  assert.equal(setYamlProperty(yaml, "count", "").split("\n")[5], "count:", "empty clears the value");
  assert.equal(setYamlProperty(yaml, "missing", "x"), yaml, "unknown key is a no-op");
});

t("yamlScalar quotes only what YAML would misread", () => {
  assert.equal(yamlScalar("plain words"), "plain words");
  assert.equal(yamlScalar("true"), "true");
  assert.equal(yamlScalar("[[Note]]"), "\"[[Note]]\"");
  assert.equal(yamlScalar("a: b"), "\"a: b\"");
  assert.equal(yamlScalar("#tag"), "\"#tag\"");
  assert.equal(yamlScalar("- dash"), "\"- dash\"");
  assert.equal(yamlScalar("x, y", "", true), "\"x, y\"", "commas quoted inside inline lists");
  assert.equal(yamlScalar("say \"hi\""), "say \"hi\"", "quotes mid-string are plain YAML");
  assert.equal(yamlScalar("say \"hi\"", '"'), "\"say \\\"hi\\\"\"", "a quoted original escapes inner quotes");
});

t("plannerBlockKey: the marker, checkbox, and Tasks fields go; the words stay", () => {
  assert.equal(plannerBlockKey("- [ ] Pack   snacks"), "pack snacks");
  assert.equal(plannerBlockKey("- [x] pack snacks ✅ 2026-09-12"), "pack snacks");
  assert.equal(plannerBlockKey("- [ ] pack snacks 📅 2026-09-14 🔺"), "pack snacks");
  assert.equal(plannerBlockKey("- [ ] pack snacks 🔁 every week ⏳ 2026-09-13 ^abc12"), "pack snacks");
  assert.equal(plannerBlockKey("1. pack snacks #home"), "pack snacks #home");
  assert.equal(plannerBlockKey("A plain paragraph\nwith a second line"), "a plain paragraph");
});

t("plannerBlockKey: ticking a task off keeps its key", () => {
  const open = "- [ ] call the vendor about the quote 📅 2026-09-14";
  const done = "- [x] call the vendor about the quote 📅 2026-09-14 ✅ 2026-09-14";
  assert.equal(plannerBlockKey(open), plannerBlockKey(done));
});

t("plannerBlockKey: a sub-heading keys by its text, #'s gone", () => {
  assert.equal(plannerBlockKey("#### Morning  block"), "morning block");
  assert.equal(plannerBlockKey("#### Morning\n- [ ] run"), "morning");
});

t("plannerCards: no sub-headings — one line card per movable block", () => {
  const cards = plannerCards(L("- [ ] a\n- [ ] b\n\npara\n> quote"));
  assert.deepEqual(cards.map((c) => [c.kind, c.start, c.end, c.blockIndex]), [
    ["line", 0, 1, 0],
    ["line", 1, 2, 1],
    ["line", 3, 4, 2],
  ]);
});

t("plannerCards: one loose card above the first heading, then a subcard per heading; deeper headings stay inside", () => {
  const body = L("\n- [ ] loose\n- [ ] also loose\n\n#### Morning\n- [ ] run\n##### detail\ntext\n\n#### Afternoon\n- [ ] dentist");
  const cards = plannerCards(body);
  assert.deepEqual(cards.map((c) => [c.kind, c.start, c.end, c.title, c.level]), [
    ["loose", 1, 4, undefined, undefined],
    ["sub", 4, 9, "Morning", 4],
    ["sub", 9, 11, "Afternoon", 4],
  ]);
});

t("plannerCards: days above the first week heading are cards; days under a week nest inside it", () => {
  const body = L("### 2026-09-02\n- [ ] a\n\n### 2026-09-01\n- [ ] b\n\n## August 2026\n### 2026-08-31\n- [ ] c");
  assert.deepEqual(plannerCards(body).map((c) => [c.kind, c.title, c.level]), [
    ["sub", "2026-09-02", 3],
    ["sub", "2026-09-01", 3],
    ["sub", "August 2026", 2],
  ]);
  assert.equal(plannerCards(body)[2].end, body.length, "the week runs to the end, its day inside");
});

t("plannerCards: a shallower heading after nested ones opens a new card", () => {
  const body = L("## Week 1\n### Mon\n- a\n### Tue\n- b\n## Week 2\n### Wed\n- c");
  assert.deepEqual(plannerCards(body).map((c) => [c.title, c.start, c.end]), [["Week 1", 0, 5], ["Week 2", 5, 8]]);
});

t("plannerCards: nothing (or only blanks) above the first sub-heading — no loose card", () => {
  assert.deepEqual(plannerCards(L("#### A\n- x")).map((c) => c.kind), ["sub"]);
  assert.deepEqual(plannerCards(L("\n\n#### A\n- x")).map((c) => c.kind), ["sub"]);
});

t("plannerCards: a heading inside a fence doesn't split", () => {
  const body = L("##### Only fives\n- x\n```\n#### not a heading\n```\n##### Two\n- y");
  const cards = plannerCards(body);
  assert.deepEqual(cards.map((c) => [c.kind, c.title]), [["sub", "Only fives"], ["sub", "Two"]]);
  assert.deepEqual(cards.map((c) => [c.start, c.end]), [[0, 5], [5, 7]]);
});

t("plannerCards: lines after the first sub-heading never form a loose card", () => {
  const cards = plannerCards(L("#### A\n- [ ] inside a\n#### B\n- [ ] inside b"));
  assert.deepEqual(cards.map((c) => c.kind), ["sub", "sub"]);
});

t("wholeNoteSection: the note below its properties, headless, spanning to the end", () => {
  const lines = L("---\ntitle: x\n---\n\n# Sept\n### 2026-09-14\n- [ ] a\n# Aug\n### 2026-08-31\n- [ ] b");
  const s = wholeNoteSection(lines);
  assert.equal(s.startLine, 4);
  assert.equal(s.endLine, lines.length);
  assert.ok(s.unfiled && s.whole);
  assert.equal(s.body.split("\n")[0], "# Sept");
  assert.deepEqual(plannerCards(s.body.split("\n")).map((c) => c.title), ["Sept", "Aug"], "each month a card, its day inside");
});

t("parsePeriod: years, months, and weeks in each supported spelling", () => {
  assert.equal(parsePeriod("2026", "year", "YYYY"), "2026");
  assert.equal(parsePeriod("September 2026", "month", "MMMM YYYY"), "2026-09");
  assert.equal(parsePeriod("Sep 2026", "month", "MMM YYYY"), "2026-09");
  assert.equal(parsePeriod("2026-09", "month", "YYYY-MM"), "2026-09");
  assert.equal(parsePeriod("September 2026", "month", "MMM YYYY"), null, "spelling must match the format");
  assert.equal(parsePeriod("Week 38, 2026", "week", "[Week] W, YYYY"), "2026-W38");
  assert.equal(parsePeriod("Week 38 2026", "week", "[Week] W YYYY"), "2026-W38");
  assert.equal(parsePeriod("2026-W38", "week", "YYYY-[W]WW"), "2026-W38");
  assert.equal(parsePeriod("Week of 2026-09-14", "week", "[Week of] YYYY-MM-DD"), "D:2026-09-14");
  assert.equal(parsePeriod("Week 60, 2026", "week", "[Week] W, YYYY"), null);
  assert.equal(parsePeriod("Notes", "month", "MMMM YYYY"), null);
});

t("shiftPeriod / formatPeriod: stepping rolls over years and 52/53-week years", () => {
  assert.equal(shiftPeriod("2026", "year", 1), "2027");
  assert.equal(shiftPeriod("2026-12", "month", 1), "2027-01");
  assert.equal(shiftPeriod("2026-01", "month", -1), "2025-12");
  assert.equal(formatPeriod("2027-01", "month", "MMMM YYYY"), "January 2027");
  assert.equal(formatPeriod("2027-01", "month", "MMM YYYY"), "Jan 2027");
  assert.equal(formatPeriod("2027-01", "month", "YYYY-MM"), "2027-01");
  // 2026 has 53 ISO weeks (Jan 1 2026 is a Thursday); 2027 has 52.
  assert.equal(shiftPeriod("2026-W53", "week", 1), "2027-W01");
  assert.equal(shiftPeriod("2027-W01", "week", -1), "2026-W53");
  assert.equal(shiftPeriod("2025-W52", "week", 1), "2026-W01");
  assert.equal(formatPeriod("2026-W05", "week", "[Week] W, YYYY"), "Week 5, 2026");
  assert.equal(formatPeriod("2026-W05", "week", "YYYY-[W]WW"), "2026-W05");
  assert.equal(shiftPeriod("D:2026-09-14", "week", 1), "D:2026-09-21");
  assert.equal(formatPeriod("D:2026-09-21", "week", "[Week of] YYYY-MM-DD"), "Week of 2026-09-21");
});

t("detectLevelSetup: months at H1, days at H3, nothing at H2; text when Dates is off", () => {
  const lines = L("# September 2026\n### 2026-09-14, Monday\n- a\n### 2026-09-13, Sunday\n# August 2026\n### 2026-08-31, Monday\n#### Notes");
  const dated = detectLevelSetup(lines, "YYYY-MM-DD, dddd", "", true);
  assert.deepEqual(dated["1"], { role: "month", format: "MMMM YYYY" });
  assert.deepEqual(dated["2"], { role: "none" });
  assert.deepEqual(dated["3"], { role: "day" });
  assert.deepEqual(dated["4"], { role: "text" });
  const plain = detectLevelSetup(lines, "YYYY-MM-DD, dddd", "", false);
  assert.deepEqual(plain["1"], { role: "text" });
  assert.deepEqual(plain["3"], { role: "text" });
});

t("alphanumericCompare: numbers order by value", () => {
  assert.deepEqual(["Week 10", "Week 2", "week 1"].sort(alphanumericCompare), ["week 1", "Week 2", "Week 10"]);
});

t("bareMonthIndex: a lone month name, long or short; anything else is 0", () => {
  assert.equal(bareMonthIndex("August"), 8);
  assert.equal(bareMonthIndex(" aug "), 8);
  assert.equal(bareMonthIndex("Sept."), 0, "only the three-letter short form");
  assert.equal(bareMonthIndex("August 2026"), 0);
  assert.equal(bareMonthIndex("Notes"), 0);
});

t("firstDueTaskIndex: the first open overdue task's checkbox position, else the first due today", () => {
  const body = "- [ ] no date\n- [x] done late 📅 2026-09-01\n- [ ] due today 📅 2026-09-14\n\t- [ ] nested overdue 📅 2026-09-10\n- [ ] later 📅 2026-09-20";
  assert.equal(firstDueTaskIndex(body, "2026-09-14"), 3, "the nested overdue task is the 4th checkbox");
  assert.equal(firstDueTaskIndex("- [ ] a\n- [ ] due today 📅 2026-09-14\n- [ ] later 📅 2026-09-20", "2026-09-14"), 1, "nothing overdue: the first due today");
  assert.equal(firstDueTaskIndex(body, "2026-09-09"), null, "nothing overdue or due today");
  assert.equal(firstDueTaskIndex(body, "2026-08-01"), null);
  assert.equal(firstDueTaskIndex("- [ ] x [due:: 2026-09-01]", "2026-09-14"), 0, "Dataview due fields count too");
});

t("plannerColumnSplit: free cards flow left until about half the height, then right", () => {
  assert.deepEqual(plannerColumnSplit([{ weight: 3 }, { weight: 3 }, { weight: 3 }, { weight: 3 }]), [0, 0, 1, 1]);
  assert.deepEqual(plannerColumnSplit([{ weight: 5 }, { weight: 1 }, { weight: 1 }, { weight: 1 }]), [0, 1, 1, 1], "one tall card fills the left");
  assert.deepEqual(plannerColumnSplit([{ weight: 1 }]), [0]);
  assert.deepEqual(plannerColumnSplit([]), []);
});

t("plannerColumnSplit: placed cards keep their column and count toward it", () => {
  // The first card is pinned right: the left has room for the next two before the split.
  assert.deepEqual(plannerColumnSplit([{ col: 1, weight: 3 }, { weight: 3 }, { weight: 3 }, { weight: 3 }]), [1, 0, 0, 1]);
  // A card pinned left already fills half: the free cards go right.
  assert.deepEqual(plannerColumnSplit([{ weight: 2 }, { col: 0, weight: 6 }, { weight: 2 }, { weight: 2 }]), [1, 0, 1, 1]);
});

t("plannerCardWeight: lines, wrapped long lines, a subcard title, or the saved height", () => {
  const lines = L("- [ ] short\n#### Sub\n- [ ] a\n\n" + "x".repeat(170));
  assert.equal(plannerCardWeight(lines, { kind: "line", start: 0, end: 1 }), 1);
  assert.equal(plannerCardWeight(lines, { kind: "sub", start: 1, end: 5, title: "Sub" }), 1 + 1 + 3);
  assert.equal(plannerCardWeight(lines, { kind: "sub", start: 1, end: 5, title: "Sub" }, 130), 5);
});

t("structured notes: one heading per section at the level, hints as an italic line, intro and notes optional", () => {
  const spec = { format: "kanban", level: 2, sections: ["To do", "Doing", "Done"], intro: true, notes: true, hints: true };
  const md = structuredNoteMarkdown(spec);
  assert.deepEqual(structuredTitles(spec), ["Introduction", "To do", "Doing", "Done", "Additional notes"]);
  const headings = md.split("\n").filter((l) => l.startsWith("#"));
  assert.deepEqual(headings, ["## Introduction", "## To do", "## Doing", "## Done", "## Additional notes"]);
  assert.ok(md.includes("## Doing\n\n*Work under way right now"), "a renamed section keeps its position's hint, a blank line on each side");
  const doing = parseSections(L(md), 2).find((s) => s.title === "Doing");
  assert.deepEqual(movableBlocks(doing.body.split("\n")).map((b) => b.kind), ["paragraph"], "the hint is one block of its own");
  const bare = structuredNoteMarkdown({ ...spec, intro: false, notes: false, hints: false, level: 3 });
  assert.equal(bare, "### To do\n\n### Doing\n\n### Done\n");
  assert.equal(parseSections(L(md), 2).length, 5, "the note parses back into five cards");
});

t("structured notes: every format's defaults produce a note with its sections", () => {
  for (const def of STRUCTURED_FORMATS) {
    const spec = { format: def.id, level: 2, sections: def.sections.map((s) => s.title), intro: false, notes: false, hints: true };
    const titles = parseSections(L(structuredNoteMarkdown(spec)), 2).map((s) => s.title);
    assert.deepEqual(titles, def.sections.map((s) => s.title), def.id);
  }
});

t("structured notes: a matrix places its quadrants 2×2 with intro and notes as bands; others place nothing", () => {
  const spec = { format: "swot", level: 2, sections: ["Strengths", "Weaknesses", "Opportunities", "Threats"], intro: true, notes: true, hints: false };
  const p = structuredPlacements(spec);
  assert.deepEqual(Object.keys(p), ["## Introduction", "## Strengths", "## Weaknesses", "## Opportunities", "## Threats", "## Additional notes"]);
  assert.equal(p["## Strengths"].y, p["## Weaknesses"].y, "top row");
  assert.equal(p["## Opportunities"].x, p["## Strengths"].x, "left column");
  assert.ok(p["## Introduction"].y < p["## Strengths"].y && p["## Additional notes"].y > p["## Threats"].y);
  const rects = Object.values(p);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!rectsCollide(rects[i], rects[j]), "no overlap");
  assert.ok(rects.every((r) => r.x % 24 === 0 && r.y % 24 === 0 && r.w % 24 === 0 && r.h % 24 === 0), "on the snap grid");
  assert.equal(structuredPlacements({ ...spec, format: "kanban" }), null);
});

t("saved layouts: a snapshot copies placements, zoom, and background; apply replaces and clears", () => {
  const entry = {
    layout: "custom", headingLevel: 2, sortOrder: "doc",
    customGrid: { "## A": { x: 24, y: 24, w: 288, h: 192 } }, customZoom: 1.25,
    backgroundImage: "img/a.png", backgroundDim: 30,
  };
  const saved = snapshotCanvasLayout(entry, 5);
  assert.deepEqual(saved, { customGrid: { "## A": { x: 24, y: 24, w: 288, h: 192 } }, customZoom: 1.25, backgroundImage: "img/a.png", backgroundDim: 30, savedAt: 5 });
  entry.customGrid["## A"].x = 48; // a later drag
  assert.equal(saved.customGrid["## A"].x, 24, "the saved copy is its own");
  // Another arrangement with no background: applying it clears the note's.
  applyCanvasLayout(entry, { customGrid: { "## B": { x: 0, y: 0, w: 192, h: 192 } }, savedAt: 6 });
  assert.deepEqual(Object.keys(entry.customGrid), ["## B"]);
  assert.equal(entry.customZoom, undefined);
  assert.equal(entry.backgroundImage, undefined);
  assert.equal(entry.backgroundDim, undefined);
  // And back: the first snapshot restores everything, as a copy.
  applyCanvasLayout(entry, saved);
  assert.equal(entry.customGrid["## A"].x, 24);
  assert.equal(entry.customZoom, 1.25);
  assert.equal(entry.backgroundImage, "img/a.png");
  entry.customGrid["## A"].y = 999;
  assert.equal(saved.customGrid["## A"].y, 24);
});

t("saved layouts: equality ignores savedAt and treats a missing zoom as 100%; any drift counts", () => {
  const a = { customGrid: { "## A": { x: 24, y: 24, w: 288, h: 192 } }, backgroundImage: "b.png", savedAt: 1 };
  assert.ok(canvasLayoutEquals(a, { ...a, savedAt: 2 }));
  assert.ok(canvasLayoutEquals(a, { ...a, customZoom: 1 }));
  assert.ok(!canvasLayoutEquals(a, { ...a, customZoom: 1.5 }));
  assert.ok(!canvasLayoutEquals(a, { ...a, customGrid: { "## A": { x: 48, y: 24, w: 288, h: 192 } } }));
  assert.ok(!canvasLayoutEquals(a, { ...a, customGrid: { ...a.customGrid, "## B": { x: 0, y: 0, w: 192, h: 192 } } }));
  assert.ok(!canvasLayoutEquals(a, { customGrid: a.customGrid, savedAt: 1 }), "a background removed is a change");
  assert.ok(!canvasLayoutEquals(a, { ...a, backgroundDim: 20 }));
});

t("new note from a vault note: its headings only — no hints, no bodies — at their level, placeholders filled", () => {
  const body = "\n### Plan for {{title}}\n*a hint line*\n- [ ] first step\n\n### Log\nsome text\n";
  const format = headingsOnlyFormat("T", "T.md", body);
  assert.equal(format.level, 3);
  assert.deepEqual(format.sections, [{ title: "Plan for {{title}}", hint: "" }, { title: "Log", hint: "" }]);
  const spec = { format: "note", templatePath: "T.md", preset: format, level: 3, sections: format.sections.map((s) => s.title), intro: true, notes: true, hints: true };
  const md = structuredNoteContent(spec, "Launch", "YYYY-MM-DD, dddd");
  assert.deepEqual(md.split("\n").filter((l) => l.startsWith("#")), ["### Introduction", "### Plan for Launch", "### Log", "### Additional notes"]);
  assert.ok(!md.includes("first step") && !md.includes("some text") && !md.includes("a hint line"), "the note's text stays behind");
  assert.equal(headingsOnlyFormat("P", "P.md", "just text"), null);
  const kanban = structuredNoteContent({ format: "kanban", level: 2, sections: ["Now {{title}}"], intro: false, notes: false, hints: false }, "Q4", "YYYY-MM-DD");
  assert.equal(kanban, "## Now Q4\n", "built-in formats take placeholders too");
});

t("presets: a note's headings, italic hints, kept bodies, and frontmatter keys become a format", () => {
  const body = "---\ncards-preset: true\n---\n\n## Went well\n*Wins worth repeating.*\n\n## Went badly\n_What to stop._\n\n- [ ] one change\n- [ ] another\n\n## Blocked\nno hint here\n";
  const fm = { "cards-preset": true, "cards-description": "Weekly review.", "cards-layout": "custom", "cards-matrix": "true" };
  const def = presetFromNote("Weekly review", "Templates/Weekly review.md", body, fm);
  assert.equal(def.id, "preset:Templates/Weekly review.md");
  assert.equal(def.level, 2);
  assert.deepEqual(def.sections, [
    { title: "Went well", hint: "Wins worth repeating." },
    { title: "Went badly", hint: "What to stop.", body: "- [ ] one change\n- [ ] another" },
    { title: "Blocked", hint: "", body: "no hint here" },
  ]);
  assert.equal(def.layout, "custom");
  assert.equal(def.matrix, true);
  assert.equal(def.description, "Weekly review.");
  // Unknown layout falls back; no description gets a generated one; no headings: null.
  const bare = presetFromNote("P", "P.md", "## A\n", { "cards-layout": "nope" });
  assert.equal(bare.layout, "grid");
  assert.ok(bare.description.includes("1 section"));
  assert.equal(presetFromNote("P", "P.md", "just text", {}), null);
  // Generating from the preset: renamed sections keep their hint and body; hints off drops only the hints.
  const spec = { format: "preset", preset: def, level: 3, sections: ["Good", "Bad", "Blocked"], intro: false, notes: false, hints: true };
  const md = structuredNoteContent(spec, "Week 38", "YYYY-MM-DD");
  assert.equal(md, "### Good\n\n*Wins worth repeating.*\n\n### Bad\n\n*What to stop.*\n\n- [ ] one change\n- [ ] another\n\n### Blocked\n\nno hint here\n");
  const quiet = structuredNoteContent({ ...spec, hints: false }, "W", "YYYY-MM-DD");
  assert.ok(!quiet.includes("Wins") && quiet.includes("- [ ] one change"));
});

t("new note: the None template is blank, or just the sections and optional parts typed in", () => {
  assert.equal(structuredNoteContent({ format: "none", level: 2, sections: [], intro: false, notes: false, hints: true }, "Blank", "YYYY-MM-DD"), "");
  const md = structuredNoteContent({ format: "none", level: 2, sections: ["Ideas", "Links"], intro: true, notes: false, hints: false }, "Scratch", "YYYY-MM-DD");
  assert.equal(md, "## Introduction\n\n## Ideas\n\n## Links\n");
});

t("levelCoverage: text under shallower headings that isn't on a card, and the level that would show most", () => {
  const body = L("preamble\n# Month\nintro line\n\n## Week 1\nweek note\n### Day 1\n- [ ] task\n#### Detail\ndeep text\n### Day 2\ntext\n## Week 2\n### Day 3\n- [ ] more");
  const h3 = levelCoverage(body, 3);
  assert.equal(h3.sections, 3);
  assert.equal(h3.hiddenLines, 2, "the month intro and the week note");
  assert.deepEqual(h3.hiddenLevels, [1, 2]);
  assert.equal(h3.bestLevel, 1, "one line under each of H1 and H2 — the shallower on a tie");
  const h4 = levelCoverage(body, 4);
  assert.equal(h4.sections, 1);
  assert.equal(h4.hiddenLines, 5, "intro, week note, task, text, more — everything but the H4's own line");
  assert.deepEqual(h4.hiddenLevels, [1, 2, 3]);
  assert.equal(h4.bestLevel, 3, "three of the five sit directly under H3 headings");
  const h1 = levelCoverage(body, 1);
  assert.equal(h1.hiddenLines, 0, "nothing hidden — the preamble isn't counted");
  assert.deepEqual(levelCoverage(L("just text"), 2), { sections: 0, hiddenLines: 0, hiddenLevels: [], bestLevel: null });
});
