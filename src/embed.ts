// Section embeds: a ```section-card block in an ordinary note shows one section of
// another note, as a card or as plain text, kept current and editable in place.

import {
	App,
	Component,
	type Editor,
	type MarkdownPostProcessorContext,
	MarkdownRenderChild,
	MarkdownRenderer,
	MarkdownView,
	Menu,
	Platform,
	Modal,
	Notice,
	Scope,
	Setting,
	SuggestModal,
	TFile,
	TFolder,
	normalizePath,
	prepareFuzzySearch,
} from "obsidian";
import { createEmbeddedEditor, type EmbeddedEditor } from "../editor-embed";
import { CARD_COLORS, DECK_ICON, LAYOUT_ICONS, resolveViewSettings } from "./settings";
import { fastIcon } from "./icons";
import { Section, HEADING_RE, stepFence, parseSections, parseAncestorHeadings, headingLevelsIn, mo, deckExcerpt, searchFold, ISO_DATE_RE, validIsoDate } from "./sections";
import { bodyForRender, sectionBlocks, trimTrailingBlankLines, flipMarkerLine } from "./blocks";
import { TASK_RE, taskDone, taskLineIndexes, dueTaskSummary, toggleTaskInFile, toggleTaskWithTasksApi } from "./tasks";
import { processNote } from "./history";
import { deleteSection, quickAddToSection, retitleSectionInFile, sectionChangedOnDisk, writeSection, writeSectionChecked } from "./writes";
import { headingLinkEdits, applyLinkEditsElsewhere } from "./headinglinks";
import { buildPlainEditor } from "./editing";
import { ConfirmDeleteModal, FileSuggestModal, QuickAddModal, TextInputModal, UnsavedChangesModal, askEditConflict } from "./modals";
import type SectionCardsPlugin from "../main";

/** The code block's language: ```section-card. */
export const EMBED_LANG = "section-card";

export type EmbedStyle = "card" | "text";

/** How the section's own sub-sections are laid out: as written (plain text, headings and
 * all), or each as a small card in one of the cards view's layouts — same names, same
 * meanings, same icons. */
export type EmbedView = "text" | "grid" | "aligned" | "tight" | "horizontal" | "vertical";

/** The views in picker order: name, what it does, and its icon (with an older fallback). */
export const EMBED_VIEWS: { view: EmbedView; label: string; hint: string; icon: [string, string] }[] = [
	{ view: "text", label: "As written", hint: "The section's text as it is in the note, sub-headings and all", icon: ["text", "align-left"] },
	{ view: "grid", label: "Grid", hint: "Sub-sections as cards in columns, each as tall as its text", icon: LAYOUT_ICONS.grid },
	{ view: "aligned", label: "Grid Aligned", hint: "Uniform grid: every card in a row is the same height", icon: LAYOUT_ICONS.aligned },
	{ view: "tight", label: "Tight", hint: "Denser, narrower columns with smaller text", icon: LAYOUT_ICONS.tight },
	{ view: "horizontal", label: "Horizontal", hint: "One card per row, full width", icon: LAYOUT_ICONS.horizontal },
	{ view: "vertical", label: "Vertical", hint: "Cards side by side, scrolling sideways", icon: LAYOUT_ICONS.vertical },
];

/** What one embed block says. */
export interface EmbedSpec {
	/** The source note: a vault path (what the picker writes), or a bare note name. */
	file: string;
	/** The heading's rank, 1–6; 0 when the block names no rank (any level matches). */
	level: number;
	/** The heading's text. */
	title: string;
	/** Which of several same-titled headings at that level, 1-based. */
	nth: number;
	/** A block with no heading embeds a set: every section at `level`, narrowed to those
	 * carrying this tag (no "#"; a nested tag counts for its parent; several are kept
	 * with spaces between, each a rule of its own) … */
	tag: string;
	/** … and to those whose heading or text contains this, case and accents aside. */
	filter: string;
	/** A set over every note in a folder (and its sub-folders) instead of one `file`;
	 * "/" is the whole vault. */
	folder: string;
	/** Leave out sections carrying this tag (any of several), or containing this text.
	 * Exclusions always apply, whichever way the other rules combine. */
	notTag: string;
	notFilter: string;
	/** How the narrowing rules (tags, text, tasks, date, color, under) combine: a section
	 * must pass all of them (AND, the default), or any one of them (OR). */
	any: boolean;
	/** Draw, in each card, only the paragraphs and list items that themselves meet the
	 * tag, text and task rules — the rest of the section stays in the note, unshown, and
	 * a section with no such paragraph is left out of the set. */
	matchOnly: boolean;
	/** Narrow by task state: with open tasks, with tasks due today or overdue, with
	 * overdue tasks, with every task done, or with no tasks at all. */
	tasks: EmbedTasks;
	/** Narrow by the ISO date in the heading: "today", "yesterday", "tomorrow",
	 * "this-week", "this-month", "last-N", "next-N", "past", "future", "dated". */
	date: string;
	/** Narrow by card color: a color name, or "any" for every colored card. */
	color: string;
	/** Narrow to the sections under this heading (as written: "## Title" or "Title"). */
	under: string;
	/** Hand-picked sections, in the order they are shown; when set, nothing else narrows. */
	picks: EmbedPick[];
	sort: EmbedSort;
	/** Keep the first N (positive) or the last N (negative) after sorting; 0 keeps all. */
	limit: number;
	style: EmbedStyle;
	view: EmbedView;
	/** Text size, as a percentage of the note's own (100 = the same). */
	zoom: number;
	/** Whether the heading itself is shown above the text. */
	showTitle: boolean;
	/** The embeds this one is rendered inside, outermost first — written only into the
	 * copies of nested blocks handed to the renderer, never into a note. */
	chain: string[];
}

export type EmbedTasks = "" | "open" | "due" | "overdue" | "done" | "none";
export const EMBED_TASKS: { value: EmbedTasks; label: string; words: string }[] = [
	{ value: "open", label: "With open tasks", words: "with open tasks" },
	{ value: "due", label: "With tasks due today or overdue", words: "with tasks due" },
	{ value: "overdue", label: "With overdue tasks", words: "with overdue tasks" },
	{ value: "done", label: "With every task done", words: "with every task done" },
	{ value: "none", label: "With no tasks", words: "with no tasks" },
];

export type EmbedSort = "" | "reverse" | "title" | "tasks" | "newest" | "oldest";
export const EMBED_SORTS: { value: EmbedSort; label: string; words: string }[] = [
	{ value: "", label: "In note order", words: "" },
	{ value: "reverse", label: "In reverse note order", words: "last first" },
	{ value: "title", label: "By title", words: "by title" },
	{ value: "tasks", label: "Most open tasks first", words: "most open tasks first" },
	{ value: "newest", label: "Newest heading date first", words: "newest first" },
	{ value: "oldest", label: "Oldest heading date first", words: "oldest first" },
];

/** The fixed date ranges; "last-N" and "next-N" (days, today included) are also read. */
export const EMBED_DATES: { value: string; label: string; words: string }[] = [
	{ value: "today", label: "Today", words: "dated today" },
	{ value: "yesterday", label: "Yesterday", words: "dated yesterday" },
	{ value: "tomorrow", label: "Tomorrow", words: "dated tomorrow" },
	{ value: "this-week", label: "This week", words: "dated this week" },
	{ value: "last-7", label: "Last 7 days", words: "from the last 7 days" },
	{ value: "last-30", label: "Last 30 days", words: "from the last 30 days" },
	{ value: "next-7", label: "Next 7 days", words: "in the next 7 days" },
	{ value: "this-month", label: "This month", words: "dated this month" },
	{ value: "past", label: "Before today", words: "dated before today" },
	{ value: "future", label: "After today", words: "dated after today" },
	{ value: "dated", label: "Any date", words: "with a date" },
];

/** One hand-picked section: its title, and which of its namesakes (1-based). */
export interface EmbedPick {
	title: string;
	nth: number;
}

/** What a block embeds, without how it looks. */
export type EmbedCriteria = Omit<EmbedSpec, "style" | "view" | "zoom" | "showTitle" | "chain">;

/** Criteria that name nothing and narrow nothing. */
export function blankCriteria(): EmbedCriteria {
	return { file: "", folder: "", level: 0, title: "", nth: 1, tag: "", filter: "", notTag: "", notFilter: "", any: false, matchOnly: false, tasks: "", date: "", color: "", under: "", picks: [], sort: "", limit: 0 };
}

/** The tags in a rule's value ("#a, #b" or "a b"), without "#", in the order written. */
export function embedTagList(value: string): string[] {
	const out: string[] = [];
	for (const part of value.split(/[\s,]+/)) {
		const tag = part.replace(/^#+/, "");
		if (tag && !out.includes(tag)) out.push(tag);
	}
	return out;
}

/** A date range as it is stored: "Last 7 days" → "last-7"; "" for anything unreadable. */
export function normalizeEmbedDate(value: string): string {
	const v = value.trim().toLowerCase().replace(/\s*days?$/, "").replace(/[\s_]+/g, "-");
	if (EMBED_DATES.some((d) => d.value === v)) return v;
	const m = /^(last|next)-(\d{1,4})$/.exec(v);
	return m && Number(m[2]) > 0 ? `${m[1]}-${Number(m[2])}` : "";
}

const isoOf = (d: Date): string =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The first and last day (ISO, inclusive; "" = open-ended) a date range covers, or
 * null for "dated" and anything unreadable. Weeks run Monday to Sunday. */
export function embedDateRange(range: string, todayIso: string): [string, string] | null {
	const y = Number(todayIso.slice(0, 4));
	const m = Number(todayIso.slice(5, 7)) - 1;
	const d = Number(todayIso.slice(8, 10));
	const day = (offset: number): string => isoOf(new Date(y, m, d + offset));
	if (range === "today") return [todayIso, todayIso];
	if (range === "yesterday") return [day(-1), day(-1)];
	if (range === "tomorrow") return [day(1), day(1)];
	if (range === "past") return ["", day(-1)];
	if (range === "future") return [day(1), ""];
	if (range === "this-month") return [isoOf(new Date(y, m, 1)), isoOf(new Date(y, m + 1, 0))];
	if (range === "this-week") {
		const monday = -((new Date(y, m, d).getDay() + 6) % 7);
		return [day(monday), day(monday + 6)];
	}
	const n = /^(last|next)-(\d+)$/.exec(range);
	if (!n) return null;
	const days = Number(n[2]) - 1;
	return n[1] === "last" ? [day(-days), todayIso] : [todayIso, day(days)];
}

/** The real ISO date in a heading's text, or "". */
export function headingDate(title: string): string {
	const iso = ISO_DATE_RE.exec(title)?.[0] ?? "";
	return iso && validIsoDate(iso) ? iso : "";
}

/** A section's tasks: how many are open, done, due today, and overdue. */
export function sectionTaskStats(body: string, todayIso: string): { open: number; done: number; dueToday: number; overdue: number } {
	const lines = body.split("\n");
	let open = 0;
	let done = 0;
	for (const i of taskLineIndexes(lines)) {
		if (taskDone(TASK_RE.exec(lines[i])?.[2])) done++;
		else open++;
	}
	return { open, done, ...dueTaskSummary(body, todayIso) };
}

/** The text-size range and the step the zoom buttons take, in percent. */
export const EMBED_ZOOM_MIN = 50;
export const EMBED_ZOOM_MAX = 250;
export const EMBED_ZOOM_STEP = 10;

/** A text size kept in range and on a whole percent (anything unreadable is 100). */
export function clampEmbedZoom(zoom: number): number {
	if (!Number.isFinite(zoom) || zoom <= 0) return 100;
	return Math.min(EMBED_ZOOM_MAX, Math.max(EMBED_ZOOM_MIN, Math.round(zoom)));
}

/** How deep embeds may nest (an embed whose section holds an embed, and so on). */
export const EMBED_MAX_DEPTH = 3;

const unquote = (value: string): string => {
	const m = /^"(.*)"$/.exec(value) ?? /^'(.*)'$/.exec(value);
	return m ? m[1] : value;
};

/** Read a block's `key: value` lines. Unknown keys are ignored; anything missing takes
 * its default, so a hand-written block needs only `file:` and `heading:`. */
export function parseEmbedSpec(source: string): EmbedSpec {
	const spec: EmbedSpec = { ...blankCriteria(), style: "card", view: "text", zoom: 100, showTitle: true, chain: [] };
	let level = 0;
	for (const line of source.split(/\r?\n/)) {
		const m = /^\s*([A-Za-z_]+)\s*:\s*(.*?)\s*$/.exec(line);
		if (!m) continue;
		const key = m[1].toLowerCase();
		if (key === "_chain") {
			try {
				const chain: unknown = JSON.parse(m[2]);
				if (Array.isArray(chain)) spec.chain = chain.filter((c): c is string => typeof c === "string");
			} catch {
				// a mangled chain reads as none
			}
			continue;
		}
		const value = unquote(m[2]);
		if (key === "file" || key === "note") spec.file = value;
		else if (key === "heading" || key === "section") {
			const h = HEADING_RE.exec(value);
			if (h) {
				spec.level = h[1].length;
				spec.title = h[2].trim();
			} else {
				spec.title = value.replace(/^#+\s*/, "").trim();
			}
		} else if (key === "level") level = Number(value.replace(/^h/i, "")) || 0;
		else if (key === "folder") spec.folder = value.trim() === "/" ? "/" : value.trim().replace(/^\/+|\/+$/g, "");
		else if (key === "tag" || key === "tags") spec.tag = embedTagList(value).join(" ");
		else if (key === "match" || key === "combine") spec.any = /^(any|or|either)$/i.test(value.trim());
		else if (key === "show" || key === "paragraphs") spec.matchOnly = /^(matching|matches|matched|match)$/i.test(value.trim());
		else if (key === "filter" || key === "contains") spec.filter = value;
		else if (key === "nottag" || key === "not_tag") spec.notTag = embedTagList(value).join(" ");
		else if (key === "notfilter" || key === "not_filter" || key === "without") spec.notFilter = value;
		else if (key === "tasks") spec.tasks = EMBED_TASKS.find((o) => o.value === value.toLowerCase())?.value ?? "";
		else if (key === "date") spec.date = normalizeEmbedDate(value);
		else if (key === "color" || key === "colour") spec.color = value.toLowerCase();
		else if (key === "under") spec.under = value;
		else if (key === "pick") {
			const p = /^(.*?)\s+\^(\d+)$/.exec(value);
			const title = (p ? p[1] : value).replace(/^#+\s+/, "").trim();
			if (title) spec.picks.push({ title, nth: p ? Math.max(1, Number(p[2])) : 1 });
		} else if (key === "sort") spec.sort = EMBED_SORTS.find((o) => o.value === value.toLowerCase())?.value ?? "";
		else if (key === "limit") {
			const l = /^(first|last)?\s*(-?\d+)$/i.exec(value);
			if (l) spec.limit = (l[1]?.toLowerCase() === "last" ? -1 : 1) * Math.trunc(Number(l[2]));
		}
		else if (key === "nth") spec.nth = Math.max(1, Math.floor(Number(value)) || 1);
		else if (key === "style") spec.style = /^(text|plain|inline)$/i.test(value) ? "text" : "card";
		else if (key === "zoom") spec.zoom = clampEmbedZoom(Number(value.replace(/%$/, "")));
		else if (key === "view") {
			const v = value.toLowerCase().replace(/[\s_-]+/g, "");
			spec.view = EMBED_VIEWS.find((o) => o.view === v || o.label.toLowerCase().replace(/\s+/g, "") === v)?.view ?? "text";
		}
		else if (key === "title") spec.showTitle = !/^(hide|hidden|no|off|false)$/i.test(value);
	}
	if (!spec.level && level >= 1 && level <= 6) spec.level = level;
	return spec;
}

/** Whether a block embeds a set of sections (a level, with an optional tag and text
 * filter) rather than one named heading. */
export function isEmbedSet(spec: EmbedSpec): boolean {
	return !spec.title && spec.level >= 1 && spec.level <= 6;
}

const TAG_RE = /(?:^|[\s(>[])#([\p{L}\p{N}_/-]*[\p{L}_][\p{L}\p{N}_/-]*)/gu;

/** The tags written in some text (lower-cased, no "#"), skipping fenced code. */
export function textTags(text: string): Set<string> {
	const tags = new Set<string>();
	let fence: string | null = null;
	for (const line of text.split(/\r?\n/)) {
		const step = stepFence(line, fence);
		fence = step.open;
		if (step.marker || fence) continue;
		for (const m of line.matchAll(TAG_RE)) tags.add(m[1].replace(/\/+$/, "").toLowerCase());
	}
	return tags;
}

/** Whether a section carries a tag — itself, or nested under it (#work/urgent is #work). */
export function sectionHasTag(section: Section, tag: string): boolean {
	const want = tag.replace(/^#+/, "").toLowerCase();
	if (!want) return true;
	for (const have of textTags(section.raw)) if (have === want || have.startsWith(want + "/")) return true;
	return false;
}

/** What narrowing needs besides the note's lines. */
export interface EmbedSelectOptions {
	/** Today, as YYYY-MM-DD — for the task and date rules. */
	today?: string;
	/** The note's card colors, keyed by heading line. */
	colors?: Record<string, string>;
}

/** The titles of the headings each section at `level` sits under, nearest last. */
function ancestorsByLine(lines: string[], level: number): Map<number, { level: number; title: string }[]> {
	const heads = parseAncestorHeadings(lines, level);
	const out = new Map<number, { level: number; title: string }[]>();
	let stack: { level: number; title: string }[] = [];
	let h = 0;
	for (const section of parseSections(lines, level)) {
		while (h < heads.length && heads[h].line < section.headingLine) {
			const head = heads[h++];
			const title = HEADING_RE.exec(lines[head.line])?.[2].trim() ?? "";
			stack = [...stack.filter((x) => x.level < head.level), { level: head.level, title }];
		}
		out.set(section.headingLine, stack);
	}
	return out;
}

/** The sections of one note a set block's rules let through, in note order — before
 * any sorting or limit. Hand-picked sections come in pick order instead. */
export function filterEmbedSections(lines: string[], spec: EmbedCriteria, opts: EmbedSelectOptions = {}): Section[] {
	const all = parseSections(lines, spec.level);
	if (spec.picks.length) {
		const out: Section[] = [];
		for (const pick of spec.picks) {
			const same = all.filter((s) => s.title === pick.title);
			const found = same[Math.min(pick.nth, same.length) - 1];
			if (found && !out.includes(found)) out.push(found);
		}
		return out;
	}
	const today = opts.today ?? isoOf(new Date());
	const needle = searchFold(spec.filter.trim());
	const notNeedle = searchFold(spec.notFilter.trim());
	const range = spec.date && spec.date !== "dated" ? embedDateRange(spec.date, today) : null;
	const underHead = HEADING_RE.exec(spec.under.trim());
	const underTitle = underHead ? underHead[2].trim() : spec.under.trim();
	const ancestors = underTitle ? ancestorsByLine(lines, spec.level) : null;
	const tags = embedTagList(spec.tag);
	const notTags = embedTagList(spec.notTag);
	// The narrowing rules, one test each; a section passes all of them, or any of them.
	const rules: ((s: Section) => boolean)[] = tags.map((tag) => (s: Section) => sectionHasTag(s, tag));
	if (needle) rules.push((s) => searchFold(s.raw).includes(needle));
	if (spec.tasks) {
		rules.push((s) => {
			const t = sectionTaskStats(s.body, today);
			if (spec.tasks === "open") return t.open > 0;
			if (spec.tasks === "due") return t.dueToday + t.overdue > 0;
			if (spec.tasks === "overdue") return t.overdue > 0;
			if (spec.tasks === "done") return t.done > 0 && !t.open;
			return t.open + t.done === 0;
		});
	}
	if (spec.date) {
		rules.push((s) => {
			const iso = headingDate(s.title);
			if (!iso) return false;
			return !(range && ((range[0] && iso < range[0]) || (range[1] && iso > range[1])));
		});
	}
	if (spec.color) {
		rules.push((s) => {
			const color = opts.colors?.[s.headingRaw] ?? "";
			return spec.color === "any" ? !!color : color === spec.color;
		});
	}
	if (ancestors) {
		rules.push((s) => (ancestors.get(s.headingLine) ?? []).some((x) => x.title === underTitle && (!underHead || x.level === underHead[1].length)));
	}
	return all.filter((s) => {
		if (notTags.some((tag) => sectionHasTag(s, tag))) return false;
		if (notNeedle && searchFold(s.raw).includes(notNeedle)) return false;
		if (rules.length && !(spec.any ? rules.some((rule) => rule(s)) : rules.every((rule) => rule(s)))) return false;
		// Showing only the matching paragraphs, a section with none has nothing to show:
		// its rules were met by different paragraphs, not by any one of them.
		const part = spec.matchOnly ? matchingEmbedBody(s, spec, today) : null;
		return !part || part.text !== "";
	});
}

/** What a card shows of its section when only the matching paragraphs are drawn. */
export interface MatchingBody {
	/** The paragraphs and list items kept, as markdown. */
	text: string;
	/** How many paragraphs and list items were left out. */
	hidden: number;
	/** For each task drawn, in order, its place among all of the section's tasks. */
	tasks: number[];
}

/**
 * The parts of a section that themselves meet the set's tag, text and task rules: each
 * paragraph, and each top-level list item with what is nested under it, is tested on its
 * own — against all of the rules, or any of them, as the set says. A rule the heading
 * itself meets (a tag or the text in the title) holds for the whole section. The other
 * rules (date, color, parent, exclusions) are about the section, not its paragraphs.
 * Null when there is nothing to narrow by: the section is drawn whole.
 */
export function matchingEmbedBody(section: Section, spec: EmbedCriteria, today?: string): MatchingBody | null {
	if (!spec.matchOnly || spec.picks.length) return null;
	const day = today ?? isoOf(new Date());
	const title = section.title;
	const titleTags = textTags(title);
	const needle = searchFold(spec.filter.trim());
	const rules: ((text: string) => boolean)[] = [];
	for (const tag of embedTagList(spec.tag)) {
		const want = tag.toLowerCase();
		const has = (tags: Set<string>): boolean => [...tags].some((have) => have === want || have.startsWith(want + "/"));
		if (!has(titleTags)) rules.push((text) => has(textTags(text)));
	}
	if (needle && !searchFold(title).includes(needle)) rules.push((text) => searchFold(text).includes(needle));
	if (spec.tasks) {
		rules.push((text) => {
			const t = sectionTaskStats(text, day);
			if (spec.tasks === "open") return t.open > 0;
			if (spec.tasks === "due") return t.dueToday + t.overdue > 0;
			if (spec.tasks === "overdue") return t.overdue > 0;
			if (spec.tasks === "done") return t.done > 0 && !t.open;
			return t.open + t.done === 0;
		});
	}
	if (!rules.length) return null;
	const lines = section.body.split("\n");
	const blocks = sectionBlocks(lines);
	const kept: string[] = [];
	const keptLines = new Set<number>();
	let hidden = 0;
	let last: { kind: string } | null = null;
	for (const block of blocks) {
		const text = lines.slice(block.start, block.end).join("\n");
		if (!(spec.any ? rules.some((rule) => rule(text)) : rules.every((rule) => rule(text)))) {
			hidden++;
			continue;
		}
		// Items that were one list stay one list; anything else is set apart.
		if (last && !(last.kind === "item" && block.kind === "item")) kept.push("");
		kept.push(text);
		for (let i = block.start; i < block.end; i++) keptLines.add(i);
		last = block;
	}
	const tasks: number[] = [];
	taskLineIndexes(lines).forEach((line, nth) => {
		if (keptLines.has(line)) tasks.push(nth);
	});
	return { text: kept.join("\n"), hidden, tasks };
}

/** Sort what was let through and keep the first or last few. Ties, and sections with no
 * heading date, stay in the order they came. */
export function arrangeEmbedSections<T extends { section: Section }>(items: T[], spec: EmbedCriteria, today?: string): T[] {
	if (spec.picks.length) return items;
	let out = items.slice();
	const day = today ?? isoOf(new Date());
	if (spec.sort === "reverse") out.reverse();
	else if (spec.sort === "title") out.sort((a, b) => a.section.title.localeCompare(b.section.title, undefined, { numeric: true, sensitivity: "base" }));
	else if (spec.sort === "tasks") {
		const open = new Map(out.map((x) => [x, sectionTaskStats(x.section.body, day).open]));
		out.sort((a, b) => (open.get(b) ?? 0) - (open.get(a) ?? 0));
	} else if (spec.sort === "newest" || spec.sort === "oldest") {
		const dir = spec.sort === "newest" ? -1 : 1;
		const date = new Map(out.map((x) => [x, headingDate(x.section.title)]));
		out.sort((a, b) => {
			const da = date.get(a) ?? "";
			const db = date.get(b) ?? "";
			if (!da || !db) return da ? -1 : db ? 1 : 0;
			return da < db ? -dir : da > db ? dir : 0;
		});
	}
	if (spec.limit > 0) out = out.slice(0, spec.limit);
	else if (spec.limit < 0) out = out.slice(spec.limit);
	return out;
}

/** The sections a set block embeds from one note. */
export function selectEmbedSections(lines: string[], spec: EmbedCriteria, opts: EmbedSelectOptions = {}): Section[] {
	return arrangeEmbedSections(filterEmbedSections(lines, spec, opts).map((section) => ({ section })), spec, opts.today).map((x) => x.section);
}

/** How many narrowing rules a set has — each tag counts, exclusions do not. */
export function embedRuleCount(spec: EmbedCriteria): number {
	return embedTagList(spec.tag).length + [spec.filter.trim(), spec.tasks, spec.date, spec.color, spec.under.trim()].filter(Boolean).length;
}

/** What a set block shows, in words: "H2 sections tagged #risk containing “probe”". */
export function describeEmbedSet(spec: EmbedCriteria): string {
	const n = spec.picks.length;
	if (n) return `${n} picked H${spec.level} ${n === 1 ? "section" : "sections"}`;
	const hash = (value: string, joiner: string): string => embedTagList(value).map((tag) => `#${tag}`).join(joiner);
	// "Any" only says something when there is more than one rule to choose between.
	const or = spec.any && embedRuleCount(spec) > 1;
	const tagged = spec.tag ? `tagged ${hash(spec.tag, or ? " or " : " and ")}` : "";
	const notTagged = spec.notTag ? `not tagged ${hash(spec.notTag, " or ")}` : "";
	const containing = spec.filter ? `containing “${spec.filter}”` : "";
	const without = spec.notFilter ? `without “${spec.notFilter}”` : "";
	const rest: string[] = [];
	if (spec.tasks) rest.push(EMBED_TASKS.find((o) => o.value === spec.tasks)?.words ?? "");
	if (spec.date) {
		const fixed = EMBED_DATES.find((o) => o.value === spec.date)?.words;
		const m = /^(last|next)-(\d+)$/.exec(spec.date);
		rest.push(fixed ?? (m ? `${m[1] === "last" ? "from the last" : "in the next"} ${m[2]} days` : ""));
	}
	if (spec.color) rest.push(spec.color === "any" ? "with a color" : `colored ${spec.color}`);
	if (spec.under) rest.push(`under “${spec.under.replace(/^#+\s+/, "")}”`);
	let parts: string[];
	if (or) {
		// Any of them is spelled out with "or"; the exclusions, which hold either way, follow.
		const nots = [notTagged, without].filter(Boolean).join(" and ");
		const wants = [tagged, containing, ...rest].filter(Boolean).join(" or ");
		parts = nots ? [`${wants},`, nots] : [wants];
	} else {
		parts = [tagged, notTagged, containing, without, ...rest].filter(Boolean);
	}
	const narrowed = parts.length > 0;
	const sort = EMBED_SORTS.find((o) => o.value === spec.sort)?.words;
	if (sort) parts.push(`(${sort})`);
	const count = spec.limit ? `${spec.limit > 0 ? "First" : "Last"} ${Math.abs(spec.limit)} ` : narrowed ? "" : "All ";
	return [`${count}H${spec.level} ${Math.abs(spec.limit) === 1 ? "section" : "sections"}`, ...parts.filter(Boolean)].join(" ");
}

/** A spec as the block's inner lines — what the picker and the menu write. */
export function formatEmbedSpec(spec: EmbedSpec): string {
	const out = [spec.folder ? `folder: ${spec.folder}` : `file: ${spec.file}`];
	if (isEmbedSet(spec)) {
		out.push(`level: ${spec.level}`);
		if (spec.picks.length) {
			for (const pick of spec.picks) out.push(`pick: ${pick.title}${pick.nth > 1 ? ` ^${pick.nth}` : ""}`);
		} else {
			if (spec.any) out.push("match: any");
			if (spec.matchOnly) out.push("show: matching");
			if (spec.tag) out.push(`tag: ${embedTagList(spec.tag).map((tag) => `#${tag}`).join(" ")}`);
			if (spec.notTag) out.push(`not_tag: ${embedTagList(spec.notTag).map((tag) => `#${tag}`).join(" ")}`);
			if (spec.filter) out.push(`filter: ${spec.filter}`);
			if (spec.notFilter) out.push(`not_filter: ${spec.notFilter}`);
			if (spec.tasks) out.push(`tasks: ${spec.tasks}`);
			if (spec.date) out.push(`date: ${spec.date}`);
			if (spec.color) out.push(`color: ${spec.color}`);
			if (spec.under) out.push(`under: ${spec.under}`);
			if (spec.sort) out.push(`sort: ${spec.sort}`);
			if (spec.limit) out.push(`limit: ${spec.limit < 0 ? "last " : ""}${Math.abs(spec.limit)}`);
		}
	} else {
		out.push(`heading: ${spec.level ? "#".repeat(spec.level) + " " : ""}${spec.title}`);
		if (spec.nth > 1) out.push(`nth: ${spec.nth}`);
	}
	out.push(`style: ${spec.style}`);
	if (spec.view !== "text") out.push(`view: ${spec.view}`);
	if (spec.zoom !== 100) out.push(`zoom: ${spec.zoom}`);
	if (!spec.showTitle) out.push("title: hide");
	if (spec.chain.length) out.push(`_chain: ${JSON.stringify(spec.chain)}`);
	return out.join("\n");
}

/** Whether a note at `path` is inside a set's folder. */
export function inEmbedFolder(path: string, folder: string): boolean {
	return !!folder && (folder === "/" || path.startsWith(folder + "/"));
}

/** The section a spec names among a note's lines, with the level it was found at. */
export function findEmbedSection(lines: string[], spec: EmbedSpec): { section: Section; level: number } | null {
	const levels = spec.level ? [spec.level] : headingLevelsIn(lines);
	for (const level of levels) {
		const same = parseSections(lines, level).filter((s) => s.title === spec.title);
		if (same.length) return { section: same[Math.min(spec.nth, same.length) - 1], level };
	}
	return null;
}

/** A section's own sub-sections: the shallowest heading level found under it. */
export interface EmbedSubsections {
	level: number;
	/** The text between the section's heading and its first sub-section. */
	preamble: string;
	sections: Section[];
}

/** The sub-sections of `section` (a section at `level` of a note's `lines`), or null
 * when nothing under it has a heading. */
export function embedSubsections(lines: string[], section: Section, level: number): EmbedSubsections | null {
	const inside = (line: number): boolean => line > section.headingLine && line < section.endLine;
	const ranks = parseAncestorHeadings(lines, 7).filter((h) => inside(h.line) && h.level > level).map((h) => h.level);
	if (!ranks.length) return null;
	const sub = Math.min(...ranks);
	const sections = parseSections(lines, sub).filter((s) => inside(s.headingLine));
	if (!sections.length) return null;
	const preamble = trimTrailingBlankLines(lines.slice(section.headingLine + 1, sections[0].headingLine).join("\n"));
	return { level: sub, preamble, sections };
}

/** One embed block among a note's lines. */
export interface EmbedBlock {
	/** The opening fence line. */
	start: number;
	/** The closing fence line (the line count when the fence never closes). */
	end: number;
	spec: EmbedSpec;
}

const EMBED_OPEN_RE = new RegExp("^\\s*(?:`{3,}|~{3,})\\s*" + EMBED_LANG + "\\s*$");

/** Every embed block in a note. Blocks shown as examples inside a longer fence are
 * that fence's text, not blocks, and are skipped. */
export function embedBlocks(lines: string[]): EmbedBlock[] {
	const out: EmbedBlock[] = [];
	for (let i = 0; i < lines.length; i++) {
		const open = stepFence(lines[i], null).open;
		if (!open) continue;
		let end = i + 1;
		while (end < lines.length && stepFence(lines[end], open).open !== null) end++;
		if (EMBED_OPEN_RE.test(lines[i])) {
			out.push({ start: i, end, spec: parseEmbedSpec(lines.slice(i + 1, end).join("\n")) });
		}
		i = end;
	}
	return out;
}

/** Whether a note's text holds at least one embed block. */
export function hasEmbedBlock(text: string): boolean {
	return text.includes(EMBED_LANG) && embedBlocks(text.split(/\r?\n/)).length > 0;
}

/** Rewrite a note's embed blocks: `change` returns a block's new spec, or null to leave
 * the block exactly as written. */
export function rewriteEmbeds(text: string, change: (spec: EmbedSpec) => EmbedSpec | null): string {
	if (!text.includes(EMBED_LANG)) return text;
	const eol = text.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	let changed = false;
	for (const block of embedBlocks(lines).reverse()) {
		const next = change(block.spec);
		if (!next) continue;
		const indent = /^\s*/.exec(lines[block.start])?.[0] ?? "";
		const inner = formatEmbedSpec(next).split("\n").map((l) => indent + l);
		lines.splice(block.start + 1, block.end - block.start - 1, ...inner);
		changed = true;
	}
	return changed ? lines.join(eol) : text;
}

const stripMd = (path: string): string => path.replace(/\.md$/i, "");

/** A block's spec after the note it names moved from `oldPath` to `newPath` (null when
 * it names some other note). */
export function followFileRename(spec: EmbedSpec, oldPath: string, newPath: string): EmbedSpec | null {
	if (spec.folder) return null;
	if (!spec.file || stripMd(spec.file) !== stripMd(oldPath)) return null;
	return { ...spec, file: newPath };
}

/** A folder set's spec after a folder moved from `oldPath` to `newPath` (null when the
 * set's folder isn't that one or inside it). */
export function followFolderRename(spec: EmbedSpec, oldPath: string, newPath: string): EmbedSpec | null {
	if (!spec.folder || spec.folder === "/" || !oldPath || !newPath) return null;
	if (spec.folder === oldPath) return { ...spec, folder: newPath };
	if (spec.folder.startsWith(oldPath + "/")) return { ...spec, folder: newPath + spec.folder.slice(oldPath.length) };
	return null;
}

/**
 * A block's spec after a heading at `level` in its note was renamed (null when the
 * block is unaffected). `oldNth` is where the heading stood among those sharing its old
 * title; `newNth` is where it now stands among those sharing its new one — so blocks
 * naming a later namesake of either title keep pointing at the same section.
 */
export function followHeadingRename(
	spec: EmbedSpec,
	level: number,
	oldTitle: string,
	newTitle: string,
	oldNth = 1,
	newNth = 1,
): EmbedSpec | null {
	if (oldTitle === newTitle) return null;
	if (isEmbedSet(spec)) {
		// A set names headings only in its hand-picked list and its "under" rule.
		let changed = false;
		let picks = spec.picks;
		if (spec.level === level && picks.length) {
			picks = picks.map((pick) => {
				const next = followHeadingRename({ ...spec, title: pick.title, nth: pick.nth, picks: [] }, level, oldTitle, newTitle, oldNth, newNth);
				if (!next) return pick;
				changed = true;
				return { title: next.title, nth: next.nth };
			});
		}
		let under = spec.under;
		const head = HEADING_RE.exec(under.trim());
		if (level < spec.level && (head ? head[1].length === level && head[2].trim() === oldTitle : under.trim() === oldTitle)) {
			under = head ? `${head[1]} ${newTitle}` : newTitle;
			changed = true;
		}
		return changed ? { ...spec, picks, under } : null;
	}
	if (spec.level && spec.level !== level) return null;
	if (spec.title === oldTitle) {
		if (spec.nth === oldNth) return { ...spec, title: newTitle, nth: newNth };
		return spec.nth > oldNth ? { ...spec, nth: spec.nth - 1 } : null;
	}
	if (spec.title === newTitle && spec.nth >= newNth) return { ...spec, nth: spec.nth + 1 };
	return null;
}

/** What names one embedded section in a chain of nested embeds. */
export function embedKey(path: string, level: number, title: string, nth: number): string {
	return `${path}#${level}:${title}:${nth}`;
}

/** A section's text with every embed block in it told which embeds it sits inside, so
 * a block can refuse to show a section that (in the end) embeds itself. */
export function markNestedEmbeds(body: string, chain: string[]): string {
	return rewriteEmbeds(body, (spec) => ({ ...spec, chain }));
}

/** The note a block names: its path, else whatever a link of that name from `sourcePath`
 * would open — so a note moved to another folder is still found by its name. */
export function resolveEmbedFile(app: App, name: string, sourcePath: string): TFile | null {
	const path = normalizePath(name);
	const exact = app.vault.getAbstractFileByPath(path) ?? app.vault.getAbstractFileByPath(`${path}.md`);
	if (exact instanceof TFile) return exact;
	const linked = app.metadataCache.getFirstLinkpathDest(stripMd(path), sourcePath);
	if (linked) return linked;
	const base = stripMd(path).split("/").pop() ?? "";
	return base ? app.metadataCache.getFirstLinkpathDest(base, sourcePath) : null;
}

/** One note a block draws from. */
export interface EmbedSource {
	file: TFile;
	lines: string[];
	colors: Record<string, string>;
}

/** One section a set shows, and the note it is in. */
export interface EmbedMatch {
	file: TFile;
	section: Section;
}

/** The most notes a folder set reads, and the most sections any set draws. */
export const EMBED_MAX_FILES = 300;
export const EMBED_MAX_SHOWN = 100;

/** The notes a folder set covers, in path order — never the note holding the block. */
export function embedFolderFiles(app: App, folder: string, except = ""): TFile[] {
	return app.vault
		.getMarkdownFiles()
		.filter((f) => inEmbedFolder(f.path, folder) && f.path !== except)
		.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

async function loadEmbedSources(plugin: SectionCardsPlugin, files: TFile[]): Promise<EmbedSource[]> {
	const out: EmbedSource[] = [];
	for (const file of files.slice(0, EMBED_MAX_FILES)) {
		out.push({ file, lines: (await plugin.app.vault.cachedRead(file)).split(/\r?\n/), colors: plugin.getCardColors(file.path) });
	}
	return out;
}

const todayIso = (): string => mo().format("YYYY-MM-DD");

/** The sections a set shows across its notes, sorted and cut to its limit. */
function matchEmbedSet(sources: EmbedSource[], spec: EmbedCriteria): EmbedMatch[] {
	const today = todayIso();
	const found = sources.flatMap((src) =>
		filterEmbedSections(src.lines, spec, { today, colors: src.colors }).map((section) => ({ file: src.file, section })),
	);
	return arrangeEmbedSections(found, spec, today);
}

const plural = (n: number, one = "section", many = "sections"): string => `${n} ${n === 1 ? one : many}`;

class LevelSuggestModal extends SuggestModal<{ level: number; count: number }> {
	constructor(
		app: App,
		private readonly levels: { level: number; count: number }[],
		private readonly onChoose: (level: number) => void,
	) {
		super(app);
		this.setPlaceholder("Heading level…");
	}

	getSuggestions(query: string): { level: number; count: number }[] {
		const q = query.trim().toLowerCase().replace(/^h/, "");
		return q ? this.levels.filter((l) => String(l.level) === q) : this.levels;
	}

	renderSuggestion(item: { level: number; count: number }, el: HTMLElement): void {
		el.createDiv({ text: `Heading ${item.level}` });
		el.createEl("small", { cls: "sfsc-embed-pick-note", text: `${item.count} ${item.count === 1 ? "section" : "sections"}` });
	}

	onChooseSuggestion(item: { level: number; count: number }): void {
		this.onChoose(item.level);
	}
}

class SectionSuggestModal extends SuggestModal<Section> {
	constructor(
		app: App,
		private readonly sections: Section[],
		private readonly onChoose: (section: Section) => void,
	) {
		super(app);
		this.setPlaceholder("Section…");
		this.emptyStateText = "No matching section.";
		this.limit = 200;
	}

	getSuggestions(query: string): Section[] {
		if (!query.trim()) return this.sections;
		const match = prepareFuzzySearch(query.trim());
		return this.sections
			.map((section) => ({ section, result: match(section.title) }))
			.filter((hit) => hit.result !== null)
			.sort((a, b) => (b.result?.score ?? 0) - (a.result?.score ?? 0))
			.map((hit) => hit.section);
	}

	renderSuggestion(section: Section, el: HTMLElement): void {
		el.createDiv({ text: section.title || "(untitled)" });
		const excerpt = deckExcerpt(section.body, 1, 90);
		if (excerpt) el.createEl("small", { cls: "sfsc-embed-pick-note", text: excerpt });
	}

	onChooseSuggestion(section: Section): void {
		this.onChoose(section);
	}
}

/**
 * A button at the left of a picker's footer that steps back: `label` is "Back" on the
 * later steps and "Cancel" on the first, which has nothing before it. On the later
 * steps Backspace in an empty search box does the same. The picker closes first, then
 * `onBack` runs.
 */
function addPickerBack<T>(modal: SuggestModal<T>, label: string, onBack: () => void): void {
	const footer = (): HTMLElement | null => modal.modalEl.querySelector<HTMLElement>(".prompt-instructions");
	// The footer only exists once a picker has instructions to show.
	if (!footer()) {
		modal.setInstructions([
			{ command: "↵", purpose: "choose" },
			{ command: "esc", purpose: "close" },
		]);
	}
	const back = (): void => {
		modal.close();
		onBack();
	};
	const btn = createEl("button", { cls: "sfsc-embed-pick-back", text: label });
	btn.addEventListener("click", (evt) => {
		evt.preventDefault();
		back();
	});
	footer()?.prepend(btn);
	modal.inputEl.addEventListener("keydown", (evt) => {
		// Not on the first step (there it would only close the picker), and not for a
		// held key that has just finished clearing the search.
		if (label !== "Back" || evt.repeat) return;
		if (evt.key !== "Backspace" || modal.inputEl.value !== "" || evt.isComposing) return;
		evt.preventDefault();
		back();
	});
}

/** A step that offers a short fixed list. */
class ChoiceModal<T> extends SuggestModal<{ value: T; label: string; note: string }> {
	constructor(
		app: App,
		private readonly choices: { value: T; label: string; note: string }[],
		private readonly onChoose: (value: T) => void,
	) {
		super(app);
		this.limit = 100;
	}

	getSuggestions(query: string): { value: T; label: string; note: string }[] {
		const q = query.trim().toLowerCase();
		return q ? this.choices.filter((m) => m.label.toLowerCase().includes(q)) : this.choices;
	}

	renderSuggestion(item: { value: T; label: string; note: string }, el: HTMLElement): void {
		el.createDiv({ text: item.label });
		if (item.note) el.createEl("small", { cls: "sfsc-embed-pick-note", text: item.note });
	}

	onChooseSuggestion(item: { value: T; label: string; note: string }): void {
		this.onChoose(item.value);
	}
}

class FolderSuggestModal extends SuggestModal<string> {
	private readonly folders: string[];

	constructor(app: App, private readonly onChoose: (folder: string) => void) {
		super(app);
		this.setPlaceholder("Folder…");
		this.limit = 200;
		this.folders = app.vault
			.getAllLoadedFiles()
			.filter((f): f is TFolder => f instanceof TFolder)
			.map((f) => (f.isRoot() ? "/" : f.path))
			.sort((a, b) => a.localeCompare(b));
	}

	getSuggestions(query: string): string[] {
		const q = query.trim().toLowerCase();
		return q ? this.folders.filter((f) => f.toLowerCase().includes(q)) : this.folders;
	}

	renderSuggestion(folder: string, el: HTMLElement): void {
		el.createDiv({ text: folder === "/" ? "The whole vault" : folder });
		el.createEl("small", { cls: "sfsc-embed-pick-note", text: plural(embedFolderFiles(this.app, folder).length, "note", "notes") });
	}

	onChooseSuggestion(folder: string): void {
		this.onChoose(folder);
	}
}

/** Tick several sections; they are embedded in the order they were ticked. */
class PickSectionsModal extends Modal {
	private picked: Section[];
	private done = false;

	constructor(
		app: App,
		private readonly name: string,
		private readonly sections: Section[],
		initial: EmbedPick[],
		private readonly onBack: (() => void) | null,
		private readonly onDone: (picks: EmbedPick[]) => void,
	) {
		super(app);
		this.picked = initial
			.map((pick) => {
				const same = sections.filter((s) => s.title === pick.title);
				return same[Math.min(pick.nth, same.length) - 1];
			})
			.filter((x): x is Section => !!x);
	}

	onOpen(): void {
		this.setTitle(`Pick sections of ${this.name}`);
		this.modalEl.addClass("sfsc-embed-set-modal");
		const search = this.contentEl.createEl("input", { cls: "sfsc-embed-set-search", type: "text", placeholder: "Filter the list…" });
		const list = this.contentEl.createDiv({ cls: "sfsc-embed-set-list" });
		const buttons = this.contentEl.createDiv({ cls: "modal-button-container" });
		if (this.onBack) {
			const back = buttons.createEl("button", { cls: "sfsc-embed-pick-back", text: "Back" });
			back.addEventListener("click", () => {
				this.done = true;
				this.close();
				this.onBack?.();
			});
		}
		const go = buttons.createEl("button", { cls: "mod-cta" });
		const draw = (): void => {
			list.empty();
			const needle = searchFold(search.value.trim());
			for (const section of this.sections) {
				if (needle && !searchFold(section.raw).includes(needle)) continue;
				const at = this.picked.indexOf(section);
				const row = list.createEl("label", { cls: "sfsc-embed-set-row" });
				const box = row.createEl("input", { type: "checkbox" });
				box.checked = at >= 0;
				row.createSpan({ cls: "sfsc-embed-set-order", text: at >= 0 ? String(at + 1) : "" });
				const text = row.createDiv({ cls: "sfsc-embed-set-text" });
				text.createDiv({ text: section.title || "(untitled)" });
				const excerpt = deckExcerpt(section.body, 1, 90);
				if (excerpt) text.createEl("small", { cls: "sfsc-embed-pick-note", text: excerpt });
				box.addEventListener("change", () => {
					if (box.checked) this.picked.push(section);
					else this.picked = this.picked.filter((s) => s !== section);
					draw();
				});
			}
			if (!list.childElementCount) list.createDiv({ cls: "sfsc-embed-empty", text: "No matching section." });
			go.setText(this.picked.length ? `Embed ${plural(this.picked.length)}` : "Embed");
			go.disabled = !this.picked.length;
		};
		search.addEventListener("input", draw);
		go.addEventListener("click", () => {
			this.done = true;
			this.close();
			this.onDone(
				this.picked.map((section) => ({
					title: section.title,
					nth: this.sections.filter((s) => s.title === section.title && s.headingLine < section.headingLine).length + 1,
				})),
			);
		});
		draw();
		search.focus();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Every rule a set can have, on one form, with a running count of what matches. */
class SetFilterModal extends Modal {
	private readonly draft: EmbedCriteria;

	constructor(
		app: App,
		private readonly name: string,
		private readonly sources: EmbedSource[],
		initial: EmbedCriteria,
		private readonly onBack: (() => void) | null,
		private readonly onDone: (criteria: EmbedCriteria) => void,
	) {
		super(app);
		this.draft = { ...initial, picks: [] };
	}

	onOpen(): void {
		const d = this.draft;
		this.setTitle(`H${d.level} sections of ${this.name}`);
		this.modalEl.addClass("sfsc-embed-set-modal", "sfsc-embed-rules-modal");
		const el = this.contentEl;
		const preview = createDiv({ cls: "sfsc-embed-set-preview" });
		const update = (): void => {
			const found = matchEmbedSet(this.sources, d);
			preview.empty();
			preview.createDiv({ cls: "sfsc-embed-set-count", text: `${describeEmbedSet(d)}: ${found.length ? plural(found.length) : "none"} now` });
			if (found.length) {
				const titles = found.slice(0, 8).map((m) => m.section.title || "(untitled)");
				preview.createEl("small", { cls: "sfsc-embed-pick-note", text: titles.join(" · ") + (found.length > 8 ? " …" : "") });
			}
		};

		const everything = this.sources.flatMap((src) => parseSections(src.lines, d.level));
		const tagIds = `sfsc-embed-tags-${Date.now()}`;
		const tagList = el.createEl("datalist", { attr: { id: tagIds } });
		const tags = new Set<string>();
		for (const section of everything) for (const tag of textTags(section.raw)) tags.add(tag);
		for (const tag of [...tags].sort()) tagList.createEl("option", { value: `#${tag}` });
		const cleanTag = (v: string): string => embedTagList(v).join(" ");
		const showTags = (v: string): string => embedTagList(v).map((tag) => `#${tag}`).join(" ");

		// Two fields that belong together share a line, each in its own column.
		const pair = (): HTMLElement => el.createDiv({ cls: "sfsc-embed-set-pair" });
		const text = (name: string, desc: string, get: () => string, set: (v: string) => void, list = "", into: HTMLElement = el): void => {
			new Setting(into).setName(name).setDesc(desc).addText((t) => {
				t.setValue(get()).onChange((v) => {
					set(v);
					update();
				});
				if (list) t.inputEl.setAttr("list", list);
			});
		};
		const pick = (name: string, desc: string, options: [string, string][], get: () => string, set: (v: string) => void, into: HTMLElement = el): void => {
			new Setting(into).setName(name).setDesc(desc).addDropdown((dd) => {
				for (const [value, label] of options) dd.addOption(value, label);
				dd.setValue(get()).onChange((v) => {
					set(v);
					update();
				});
			});
		};

		const matching = pair();
		pick(
			"Match",
			"How the rules below combine. Exclusions (“Not tagged”, “Not containing”) always apply.",
			[["all", "All of the rules (AND)"], ["any", "Any of the rules (OR)"]],
			() => (d.any ? "any" : "all"),
			(v) => (d.any = v === "any"),
			matching,
		);
		new Setting(matching)
			.setName("Only the matching paragraphs")
			.setDesc("In each card, show just the paragraphs and list items that meet the tag, text and task rules themselves; a section with none is left out. Click a card to see and edit all of it.")
			.addToggle((t) =>
				t.setValue(d.matchOnly).onChange((v) => {
					d.matchOnly = v;
					update();
				}),
			);
		const tagging = pair();
		text("Tagged", "Sections carrying this tag; a nested tag counts. Several tags, with spaces between, are a rule each.", () => showTags(d.tag), (v) => (d.tag = cleanTag(v)), tagIds, tagging);
		text("Not tagged", "Leave out sections carrying this tag, or any of several.", () => showTags(d.notTag), (v) => (d.notTag = cleanTag(v)), tagIds, tagging);
		const containing = pair();
		text("Containing", "Text in the heading or the section, case aside.", () => d.filter, (v) => (d.filter = v.trim()), "", containing);
		text("Not containing", "Leave out sections with this text.", () => d.notFilter, (v) => (d.notFilter = v.trim()), "", containing);
		const tasksDates = pair();
		pick("Tasks", "Narrow by the section's tasks.", [["", "Any"], ...EMBED_TASKS.map((o): [string, string] => [o.value, o.label])], () => d.tasks, (v) => (d.tasks = v as EmbedTasks), tasksDates);
		const dates: [string, string][] = [["", "Any"], ...EMBED_DATES.map((o): [string, string] => [o.value, o.label])];
		if (d.date && !dates.some(([v]) => v === d.date)) dates.push([d.date, d.date.replace("-", " ") + " days"]);
		pick("Heading date", "For headings holding a date like 2026-12-09.", dates, () => d.date, (v) => (d.date = v), tasksDates);
		const colors: [string, string][] = [["", "Any"], ["any", "Any color (not plain)"], ...CARD_COLORS.map(([name]): [string, string] => [name, name.charAt(0).toUpperCase() + name.slice(1)])];
		const colorUnder = pair();
		pick("Card color", "The color given to the card in the cards view.", colors, () => d.color, (v) => (d.color = v), colorUnder);
		if (!d.folder && this.sources.length === 1) {
			const lines = this.sources[0].lines;
			const heads = parseAncestorHeadings(lines, d.level).map((h) => lines[h.line].trim());
			const options: [string, string][] = [["", "Anywhere"], ...[...new Set(heads)].map((h): [string, string] => [h, h])];
			if (d.under && !options.some(([v]) => v === d.under)) options.push([d.under, d.under]);
			if (options.length > 1) pick("Under the heading", "Only sections beneath this heading.", options, () => d.under, (v) => (d.under = v), colorUnder);
		}
		pick("Order", "How the sections are sorted.", EMBED_SORTS.map((o): [string, string] => [o.value, o.label]), () => d.sort, (v) => (d.sort = v as EmbedSort));
		const keep = d.limit ? `${d.limit < 0 ? "last " : ""}${Math.abs(d.limit)}` : "";
		text("Cards to show", "A number for the first few, or “last 5” for the last few. Empty shows all.", () => keep, (v) => {
			const m = /^(first|last)?\s*(\d+)$/i.exec(v.trim());
			d.limit = m ? (m[1]?.toLowerCase() === "last" ? -1 : 1) * Number(m[2]) : 0;
		});

		el.appendChild(preview);
		const buttons = el.createDiv({ cls: "modal-button-container" });
		if (this.onBack) {
			const back = buttons.createEl("button", { cls: "sfsc-embed-pick-back", text: "Back" });
			back.addEventListener("click", () => {
				this.close();
				this.onBack?.();
			});
		}
		const go = buttons.createEl("button", { cls: "mod-cta", text: this.onBack ? "Embed" : "Save" });
		go.addEventListener("click", () => {
			this.close();
			this.onDone({ ...d });
		});
		update();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Type a tag: the note's own tags are suggested, most used first. A tag nothing
 * carries yet can still be chosen — the embed fills as sections gain it. */
class TagSuggestModal extends SuggestModal<{ tag: string; count: number }> {
	constructor(
		app: App,
		private readonly tags: { tag: string; count: number }[],
		private readonly onChoose: (tag: string) => void,
	) {
		super(app);
		this.setPlaceholder("Tag…");
		this.emptyStateText = "Type a tag.";
	}

	getSuggestions(query: string): { tag: string; count: number }[] {
		const q = query.trim().replace(/^#+/, "").toLowerCase();
		if (!q) return this.tags;
		const found = this.tags.filter((t) => t.tag.includes(q));
		if (/^[\p{L}\p{N}_/-]+$/u.test(q) && !this.tags.some((t) => t.tag === q)) found.push({ tag: q, count: 0 });
		return found;
	}

	renderSuggestion(item: { tag: string; count: number }, el: HTMLElement): void {
		el.createDiv({ text: `#${item.tag}` });
		const note = item.count ? `${item.count} ${item.count === 1 ? "section" : "sections"}` : "No section has it yet";
		el.createEl("small", { cls: "sfsc-embed-pick-note", text: note });
	}

	onChooseSuggestion(item: { tag: string; count: number }): void {
		this.onChoose(item.tag);
	}
}

/** Type some text: the sections containing it are listed as you type. The first row
 * embeds them all, as a set that follows the note; any other row embeds that one section. */
class TextFilterModal extends SuggestModal<{ all: number } | Section> {
	constructor(
		app: App,
		private readonly sections: Section[],
		private readonly onChoose: (choice: { filter: string } | { section: Section }) => void,
	) {
		super(app);
		this.setPlaceholder("Text the sections contain…");
		this.emptyStateText = "Type the text to look for.";
		this.limit = 200;
	}

	private needle(): string {
		return this.inputEl.value.trim();
	}

	getSuggestions(query: string): ({ all: number } | Section)[] {
		const needle = searchFold(query.trim());
		if (!needle) return [];
		const found = this.sections.filter((s) => searchFold(s.raw).includes(needle));
		return [{ all: found.length }, ...found];
	}

	renderSuggestion(item: { all: number } | Section, el: HTMLElement): void {
		if ("all" in item) {
			const n = item.all;
			el.createDiv({ text: `Embed every section containing “${this.needle()}”` });
			el.createEl("small", { cls: "sfsc-embed-pick-note", text: n ? `${n} ${n === 1 ? "section" : "sections"} now` : "None yet" });
			return;
		}
		el.createDiv({ text: item.title || "(untitled)" });
		el.createEl("small", { cls: "sfsc-embed-pick-note", text: "Embed just this section" });
	}

	onChooseSuggestion(item: { all: number } | Section): void {
		this.onChoose("all" in item ? { filter: this.needle() } : { section: item });
	}
}

/** A button in a picker's footer, after Back. */
function addPickerButton<T>(modal: SuggestModal<T>, label: string, run: () => void): void {
	const btn = createEl("button", { cls: "sfsc-embed-pick-back", text: label });
	btn.addEventListener("click", (evt) => {
		evt.preventDefault();
		modal.close();
		run();
	});
	modal.modalEl.querySelector(".prompt-instructions .sfsc-embed-pick-back")?.after(btn);
}

/**
 * The picker: the note (or a folder of notes), then a heading level (skipped when there
 * is only one), then what to embed — one section, several picked by hand, or a set that
 * follows a rule — and that choice's own step. Each step can go back to the one before.
 */
export function pickSection(plugin: SectionCardsPlugin, onPick: (criteria: EmbedCriteria) => void): void {
	const app = plugin.app;

	const chooseFile = (): void => {
		const modal = new FileSuggestModal(app, plugin, (path) => {
			const file = app.vault.getAbstractFileByPath(path);
			if (file instanceof TFile) void sourceChosen(file, "");
		});
		addPickerBack(modal, "Cancel", () => {});
		addPickerButton(modal, "A whole folder…", chooseFolder);
		modal.open();
	};

	const chooseFolder = (): void => {
		const modal = new FolderSuggestModal(app, (folder) => void sourceChosen(null, folder));
		addPickerBack(modal, "Back", chooseFile);
		modal.open();
	};

	const sourceChosen = async (file: TFile | null, folder: string): Promise<void> => {
		const backToSource = file ? chooseFile : chooseFolder;
		const name = file ? file.basename : folder === "/" ? "the vault" : (folder.split("/").pop() ?? folder);
		const sources = await loadEmbedSources(plugin, file ? [file] : embedFolderFiles(app, folder));
		const levels = [1, 2, 3, 4, 5, 6]
			.map((level) => ({
				level,
				count: sources.reduce((n, src) => n + (headingLevelsIn(src.lines).includes(level) ? parseSections(src.lines, level).length : 0), 0),
			}))
			.filter((l) => l.count > 0);
		if (!levels.length) {
			new Notice(`${file ? file.basename : "That folder"} has no headings to embed — pick another.`);
			backToSource();
			return;
		}

		const chooseLevel = (): void => {
			const modal = new LevelSuggestModal(app, levels, chooseMode);
			modal.setPlaceholder(`Heading level in ${name}…`);
			addPickerBack(modal, "Back", backToSource);
			modal.open();
		};

		const chooseMode = (level: number): void => {
			const base: EmbedCriteria = { ...blankCriteria(), file: file?.path ?? "", folder, level };
			const all = matchEmbedSet(sources, base);
			const sections = all.map((m) => m.section);
			const fileOf = new Map(all.map((m) => [m.section, m.file]));
			const count = (over: Partial<EmbedCriteria>): number => matchEmbedSet(sources, { ...base, ...over }).length;
			const again = (): void => chooseMode(level);
			const set = (over: Partial<EmbedCriteria>): void => onPick({ ...base, ...over });
			const one = (section: Section): void => {
				const from = fileOf.get(section);
				if (!from) return;
				const nth = all.filter((m) => m.file === from && m.section.title === section.title && m.section.headingLine < section.headingLine).length + 1;
				onPick({ ...blankCriteria(), file: from.path, level, title: section.title, nth });
			};
			const step = <T>(next: SuggestModal<T>, placeholder?: string): void => {
				if (placeholder) next.setPlaceholder(placeholder);
				addPickerBack(next, "Back", again);
				next.open();
			};
			const choices = <T>(placeholder: string, items: { value: T; label: string; note: string }[], run: (value: T) => void): void =>
				step(new ChoiceModal(app, items, run), placeholder);

			const counts = new Map<string, number>();
			for (const section of sections) for (const tag of textTags(section.raw)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
			const tags = [...counts].map(([tag, n]) => ({ tag, count: n })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
			const colored = new Map<string, number>();
			for (const m of all) {
				const color = plugin.getCardColors(m.file.path)[m.section.headingRaw];
				if (color) colored.set(color, (colored.get(color) ?? 0) + 1);
			}
			const parents = file ? [...new Set(parseAncestorHeadings(sources[0].lines, level).map((h) => sources[0].lines[h.line].trim()))] : [];
			const dated = count({ date: "dated" });
			const n = sections.length;

			const modes: { value: () => void; label: string; note: string }[] = [];
			if (file) {
				modes.push({ label: "One section", note: `Choose from the ${plural(n, `H${level} section`, `H${level} sections`)}`, value: () => step(new SectionSuggestModal(app, sections, one), `Section in ${name}…`) });
				modes.push({
					label: "Several sections, picked by hand",
					note: "Tick the ones you want; they keep the order you tick them in",
					value: () =>
						new PickSectionsModal(app, name, sections, [], again, (picks) => {
							if (picks.length === 1) onPick({ ...blankCriteria(), file: file.path, level, title: picks[0].title, nth: picks[0].nth });
							else set({ picks });
						}).open(),
				});
			}
			modes.push({
				label: "Sections with a tag",
				note: tags.length ? `${plural(tags.length, "tag", "tags")} in use: ${tags.slice(0, 4).map((t) => "#" + t.tag).join(" ")}` : "None of them has a tag yet",
				value: () => step(new TagSuggestModal(app, tags, (tag) => set({ tag })), `Tag on the H${level} sections of ${name}…`),
			});
			modes.push({
				label: "Sections containing text",
				note: "Type the text; the embed keeps up as the note changes",
				value: () =>
					step(
						new TextFilterModal(app, sections, (choice) => {
							if ("section" in choice) one(choice.section);
							else set({ filter: choice.filter });
						}),
					),
			});
			modes.push({
				label: "Sections by their tasks",
				note: `${plural(count({ tasks: "open" }))} with open tasks`,
				value: () =>
					choices(
						"Which sections, by their tasks…",
						EMBED_TASKS.map((o) => ({ value: o.value, label: o.label, note: `${plural(count({ tasks: o.value }))} now` })),
						(tasks) => set({ tasks }),
					),
			});
			modes.push({
				label: "Sections by the date in their heading",
				note: dated ? `${plural(dated)} with a date like 2026-12-09` : "No heading here holds a date yet",
				value: () =>
					choices(
						"Which dates…",
						EMBED_DATES.map((o) => ({ value: o.value, label: o.label, note: `${plural(count({ date: o.value }))} now` })),
						(date) => set({ date, sort: date === "dated" || date === "past" || date.startsWith("last") ? "newest" : "" }),
					),
			});
			modes.push({
				label: "Sections by card color",
				note: colored.size ? `In use: ${[...colored.keys()].join(", ")}` : "No card here has a color yet",
				value: () =>
					choices(
						"Which color…",
						[
							{ value: "any", label: "Any color", note: `${plural(count({ color: "any" }))} now` },
							...CARD_COLORS.map(([color]) => ({ value: color, label: color.charAt(0).toUpperCase() + color.slice(1), note: `${plural(colored.get(color) ?? 0)} now` })),
						],
						(color) => set({ color }),
					),
			});
			if (parents.length) {
				modes.push({
					label: "Sections under a heading",
					note: `${plural(parents.length, "heading", "headings")} above H${level}`,
					value: () =>
						choices(
							"Under which heading…",
							parents.map((under) => ({ value: under, label: under.replace(/^#+\s+/, ""), note: `${under.replace(/\s.*$/, "").length === 1 ? "H1" : "H" + under.replace(/\s.*$/, "").length} · ${plural(count({ under }))}` })),
							(under) => set({ under }),
						),
				});
			}
			modes.push({
				label: "The first or last few",
				note: "By position, so the newest entries stay in view",
				value: () =>
					choices(
						"How many…",
						[3, 5, 10, -3, -5, -10].map((limit) => ({ value: limit, label: `${limit > 0 ? "First" : "Last"} ${Math.abs(limit)}`, note: limit > 0 ? "From the top of the note" : "From the end of the note" })),
						(limit) => set({ limit }),
					),
			});
			modes.push({ label: `All H${level} sections`, note: `${n} now, and any added later`, value: () => set({}) });
			modes.push({
				label: "Combine rules…",
				note: "Tags, text, tasks, dates and color together — all of them (AND) or any of them (OR) — plus exclusions, order and how many",
				value: () => new SetFilterModal(app, name, sources, base, again, onPick).open(),
			});

			const modal = new ChoiceModal(app, modes, (run) => run());
			modal.setPlaceholder(`What to embed from ${name}…`);
			// With one heading level that step was skipped, so back is the note again.
			addPickerBack(modal, "Back", levels.length > 1 ? chooseLevel : backToSource);
			modal.open();
		};

		if (levels.length === 1) chooseMode(levels[0].level);
		else chooseLevel();
	};

	chooseFile();
}

/** A pick as a block spec, keeping the look (`from`) of the block it replaces. A set
 * starts as a grid: its sections are cards whichever way it is drawn. */
export function specFromPick(pick: EmbedCriteria, from?: EmbedSpec): EmbedSpec {
	const set = !pick.title;
	const keepView = from && isEmbedSet(from) === set;
	return {
		...pick,
		style: from?.style ?? "card",
		view: keepView ? from.view : set ? "grid" : "text",
		zoom: from?.zoom ?? 100,
		showTitle: from?.showTitle ?? true,
		chain: [],
	};
}

/** The whole block, fences and all. */
export function embedBlockText(spec: EmbedSpec): string {
	return "```" + EMBED_LANG + "\n" + formatEmbedSpec(spec) + "\n```";
}

/** The command's flow: pick a section, then write its block at the cursor, on lines of
 * its own. */
export function insertSectionEmbed(plugin: SectionCardsPlugin, editor: Editor): void {
	pickSection(plugin, (pick) => {
		const cursor = editor.getCursor();
		const before = editor.getLine(cursor.line).slice(0, cursor.ch);
		// A line break after it too: the cursor lands below the block, so live preview
		// draws the embed straight away instead of showing its source.
		editor.replaceSelection(`${before.trim() ? "\n" : ""}${embedBlockText(specFromPick(pick))}\n`);
		editor.focus();
	});
}

/** Draw a Lucide icon, or its older name where this Obsidian doesn't have it yet. */
function iconOr(el: HTMLElement, [icon, fallback]: [string, string]): void {
	fastIcon(el, icon);
	if (!el.querySelector("svg")) fastIcon(el, fallback);
}

/** An open in-place editor. */
interface EditSession {
	/** The embed is going away (its note closed or re-rendered): keep the typing. */
	leave(): void;
}

/** Something in an embed that is edited, added to, and colored as one: the embedded
 * section itself, or one of its sub-sections drawn as a small card. */
interface EmbedUnit {
	/** The note the section is in. */
	file: TFile;
	section: Section;
	level: number;
	/** What wears the editing ring: the embed's root, or the sub-card. */
	frame: HTMLElement;
	/** Where the section's text is drawn, and where its editor opens. */
	body: HTMLElement;
	sub: boolean;
	/** When only some paragraphs are drawn: each drawn task's place among the section's. */
	tasks?: number[];
}

/** What Obsidian draws for a task line — the boxes whose order names the line. */
const TASK_BOX = "input[type=checkbox]";
/** Clicks on these keep their own meaning instead of opening the editor. */
const OWN_CLICK = "a, button, input, select, textarea, summary, audio, video, .copy-code-button, .internal-embed, .sfsc-embed-editor, .sfsc-embed-footer, .sfsc-embed-toolbar, .sfsc-embed-sub-actions, .sfsc-embed-filter";

/** One rendered embed block. */
export class SectionEmbed extends MarkdownRenderChild {
	/** The note the block names, once found (null for a set over a folder). */
	file: TFile | null = null;
	private readonly app: App;
	private readonly spec: EmbedSpec;
	/** The embedded section, and then its sub-sections when they are drawn as cards. */
	private units: EmbedUnit[] = [];
	/** The heading level of the section's sub-sections (0 when it has none). */
	private subLevel = 0;
	private root: HTMLElement | null = null;
	private renderScope: Component | null = null;
	private renderSeq = 0;
	private shownKey = "";
	private session: EditSession | null = null;
	private started = false;
	private adopted = false;
	/** What the filter box holds: only cards containing it are shown. Like the cards
	 * view's filter it is a way of looking, not part of the note — never written down. */
	private query = "";
	/** Closes the open view picker, if there is one. */
	private closeViewPicker: (() => void) | null = null;

	constructor(
		private readonly plugin: SectionCardsPlugin,
		el: HTMLElement,
		private readonly source: string,
		private readonly ctx: MarkdownPostProcessorContext,
	) {
		super(el);
		this.app = plugin.app;
		this.spec = parseEmbedSpec(source);
	}

	onload(): void {
		this.started = true;
		this.plugin.embeds.add(this);
		void this.render();
	}

	/**
	 * Start drawing when whoever rendered the block never will. A block is normally
	 * started by the view that owns it; the editor inside a card of the cards view has
	 * no such owner, and its blocks would stay blank. Nobody ends one started this way
	 * either, so it ends itself once its place in the page is gone.
	 */
	adopt(): void {
		if (this.started || !this.containerEl.isConnected) return;
		this.adopted = true;
		this.load();
	}

	onunload(): void {
		this.plugin.embeds.delete(this);
		this.closeViewPicker?.();
		this.session?.leave();
	}

	/** Whether a change to the note at `path` could change what this shows. */
	shows(path: string): boolean {
		if (this.spec.folder && isEmbedSet(this.spec)) return this.spec.folder === path || inEmbedFolder(path, this.spec.folder);
		return !this.file || this.file.path === path;
	}

	/** Whether the note at `path` is one this draws from. */
	watches(path: string): boolean {
		if (this.spec.folder && isEmbedSet(this.spec)) return inEmbedFolder(path, this.spec.folder);
		return this.file?.path === path;
	}

	/** Redraw from the note as it now stands (a no-op while the text is being edited,
	 * and when the section reads as it did). */
	async refresh(): Promise<void> {
		if (this.adopted && !this.containerEl.isConnected) {
			this.unload();
			return;
		}
		await this.render();
	}

	/** True for a block rendered inside another embed: its text isn't in the note being
	 * read, so the items that rewrite the block are left out. */
	private get nested(): boolean {
		return this.spec.chain.length > 0 || this.adopted;
	}

	private async render(force = false): Promise<void> {
		if (this.session) return;
		const seq = ++this.renderSeq;
		const spec = this.spec;
		const set = isEmbedSet(spec);
		const overFolder = set && !!spec.folder;
		if (overFolder ? false : !spec.file || (!spec.title && !set)) {
			this.showProblem("A section embed needs a “file:” line and a “heading:” line (or a “level:” line, for a set).");
			return;
		}
		let file: TFile | null = null;
		let files: TFile[];
		if (overFolder) {
			this.file = null;
			if (spec.folder !== "/" && !(this.app.vault.getAbstractFileByPath(spec.folder) instanceof TFolder)) {
				this.showProblem(`The folder “${spec.folder}” wasn't found.`);
				return;
			}
			files = embedFolderFiles(this.app, spec.folder, this.ctx.sourcePath);
		} else {
			file = resolveEmbedFile(this.app, spec.file, this.ctx.sourcePath);
			this.file = file;
			if (!file) {
				this.showProblem(`The note “${spec.file}” wasn't found.`);
				return;
			}
			files = [file];
		}
		const sources = await loadEmbedSources(this.plugin, files);
		if (seq !== this.renderSeq || this.session) return;
		const sourceName = file ? file.basename : spec.folder === "/" ? "The vault" : (spec.folder.split("/").pop() ?? spec.folder);
		const sourcePath = file ? file.path : spec.folder;

		// One section (with, perhaps, its sub-sections drawn as cards) — or a set, which
		// has no section of its own: just the matching ones, as cards.
		let section: Section | null = null;
		let level = spec.level;
		let subLevel = 0;
		let preamble = "";
		let cards: EmbedMatch[] | null = null;
		let more = 0;
		let key: string;
		const label = set ? describeEmbedSet(spec) : spec.title;
		if (set) {
			key = embedKey(sourcePath, level, `*${formatEmbedSpec({ ...spec, style: "card", view: "text", zoom: 100, showTitle: true, chain: [] })}`, 0);
			const found = matchEmbedSet(sources, spec);
			more = Math.max(0, found.length - EMBED_MAX_SHOWN);
			cards = found.slice(0, EMBED_MAX_SHOWN);
			subLevel = level;
		} else if (file) {
			const lines = sources[0].lines;
			const found = findEmbedSection(lines, spec);
			if (!found) {
				this.showProblem(`“${spec.title}” isn't a heading in ${file.basename}.`);
				return;
			}
			({ section, level } = found);
			key = embedKey(file.path, level, spec.title, spec.nth);
			const below = embedSubsections(lines, section, level);
			subLevel = below?.level ?? 0;
			if (below && spec.view !== "text") {
				preamble = below.preamble;
				cards = below.sections.map((sub) => ({ file, section: sub }));
			}
		} else return;
		if (spec.chain.includes(key)) {
			this.showProblem(`“${label}” is embedded inside itself.`);
			return;
		}
		if (spec.chain.length >= EMBED_MAX_DEPTH) {
			this.showProblem("Embeds are nested too deeply to show this one.");
			return;
		}
		const colorOf = (path: string, headingRaw: string): string => {
			const saved = this.plugin.getCardColors(path)[headingRaw];
			return saved && CARD_COLORS.some(([name]) => name === saved) ? saved : "";
		};
		const drawn: EmbedMatch[] = [...(section && file ? [{ file, section }] : []), ...(cards ?? [])];
		const shown = [sourcePath, set ? "set" : "one", String(more), ...drawn.map((d) => `${d.file.path}\u0001${d.section === section || set ? d.section.raw : ""}\u0001${colorOf(d.file.path, d.section.headingRaw)}`)].join("\u0000");
		if (!force && shown === this.shownKey && this.root?.isConnected) {
			// Same text, but the lines may have moved: the units keep their places.
			drawn.forEach((d, i) => {
				if (this.units[i]) this.units[i].section = d.section;
			});
			return;
		}

		const card = spec.style === "card";
		const chain = [...spec.chain, key];
		const root = createDiv({ cls: `sfsc-embed is-${spec.style}` });
		if (spec.zoom !== 100) root.setCssProps({ "--sfsc-embed-zoom": String(spec.zoom / 100) });
		const scope = new Component();
		this.addChild(scope);
		const draw = async (markdown: string, into: HTMLElement, path: string): Promise<void> => {
			await MarkdownRenderer.render(this.app, bodyForRender(markNestedEmbeds(markdown, chain)), into, path, scope);
		};

		const color = section && file ? colorOf(file.path, section.headingRaw) : "";
		if (card && color) root.setAttr("data-sfsc-color", color);
		let toolbarHost: HTMLElement;
		let filterHost: HTMLElement | null = null;
		if (spec.showTitle && card) {
			const header = root.createDiv({ cls: "sfsc-embed-header" });
			header.createDiv({ cls: "sfsc-embed-title", text: label || "(untitled)" });
			header.createDiv({ cls: "sfsc-embed-source", text: sourceName });
			if (cards?.length) filterHost = header;
			toolbarHost = header.createDiv({ cls: "sfsc-embed-toolbar" });
		} else {
			// No title bar to sit in: the toolbar floats over the top right corner.
			toolbarHost = root.createDiv({ cls: "sfsc-embed-toolbar is-floating" });
			if (spec.showTitle) {
				const heading = root.createDiv({ cls: "sfsc-embed-heading" });
				if (section && file) await MarkdownRenderer.render(this.app, section.headingRaw, heading, file.path, scope);
				else heading.createDiv({ cls: "sfsc-embed-set-caption", text: `${label} · ${sourceName}` });
			}
		}
		const body = root.createDiv({ cls: "sfsc-embed-body" });
		const main: EmbedUnit | null = section && file ? { file, section, level, frame: root, body, sub: false } : null;
		const units: EmbedUnit[] = main ? [main] : [];
		if (section && file) {
			const ownText = cards ? preamble : section.body;
			if (ownText.trim()) await draw(ownText, body, file.path);
			else if (!cards) body.createDiv({ cls: "sfsc-embed-empty", text: "Nothing in this section yet." });
		} else if (!cards?.length) {
			body.createDiv({ cls: "sfsc-embed-empty", text: `Nothing in ${sourceName} matches yet.` });
		}

		if (cards) {
			// A set "as written" still has a frame per section (each is edited on its own),
			// just without the card around it.
			// With no title bar the filter box takes a slim row of its own above the cards.
			if (cards.length && !filterHost) filterHost = root.createDiv({ cls: "sfsc-embed-filter-row" });
			const holder = root.createDiv({ cls: `sfsc-embed-subs is-${spec.view === "text" ? "plain" : spec.view}` });
			const frames: { frame: HTMLElement; text: string }[] = [];
			for (const sub of cards) {
				const frame = holder.createDiv({ cls: "sfsc-embed-sub" });
				const subColor = colorOf(sub.file.path, sub.section.headingRaw);
				if (subColor) frame.setAttr("data-sfsc-color", subColor);
				const header = frame.createDiv({ cls: "sfsc-embed-sub-header" });
				header.createDiv({ cls: "sfsc-embed-sub-title", text: sub.section.title || "(untitled)" });
				if (overFolder) header.createDiv({ cls: "sfsc-embed-sub-source", text: sub.file.basename });
				const subBody = frame.createDiv({ cls: "sfsc-embed-sub-body" });
				const part = set ? matchingEmbedBody(sub.section, spec, todayIso()) : null;
				const text = part ? part.text : sub.section.body;
				if (text.trim()) await draw(text, subBody, sub.file.path);
				if (part?.hidden) {
					frame.addClass("is-partial");
					frame.createDiv({ cls: "sfsc-embed-sub-hidden", text: `${part.hidden} more not shown`, attr: { "aria-label": "Only the paragraphs meeting the set's rules are shown. Click the card to see and edit all of it." } });
				}
				const unit: EmbedUnit = { file: sub.file, section: sub.section, level: subLevel, frame, body: subBody, sub: true, tasks: part?.tasks };
				// Drawn as a card, it has a card's action strip — along its bottom edge, shown
				// on hover — as in the cards view. On touch, and "as written", the buttons
				// stay in the title row.
				if (spec.view !== "text" && !Platform.isMobile) this.buildCardStrip(header, unit);
				else this.buildToolbar(header.createDiv({ cls: "sfsc-embed-toolbar" }), unit);
				units.push(unit);
				// Title and text, folded once — what the cards view's filter looks through.
				frames.push({ frame, text: searchFold(sub.section.title + "\n" + (part ? part.text : sub.section.raw)) });
			}
			if (filterHost) this.buildFilter(filterHost, toolbarHost, holder, frames);
			if (more) root.createDiv({ cls: "sfsc-embed-empty", text: `…and ${more} more not shown. Narrow the set to see them.` });
		}
		if (seq !== this.renderSeq || this.session) {
			this.removeChild(scope);
			return;
		}
		this.buildToolbar(toolbarHost, main);
		this.units = units;
		this.subLevel = subLevel;
		this.wire(root);
		// A redraw while the filter box is in use (a source note changed) keeps the typing going.
		const typing = this.root?.ownerDocument.activeElement;
		const refocus = !!typing && typing.hasClass("sfsc-embed-filter-input") && !!this.root?.contains(typing);
		this.swap(root, scope);
		if (refocus) {
			const input = root.querySelector<HTMLInputElement>(".sfsc-embed-filter-input");
			input?.focus();
			input?.setSelectionRange(input.value.length, input.value.length);
		}
		this.shownKey = shown;
	}

	/**
	 * The filter box: typing shows only the cards containing the text (heading or body,
	 * case and accents aside), as in the cards view; the X or Escape clears it.
	 */
	private buildFilter(host: HTMLElement, before: HTMLElement, holder: HTMLElement, frames: { frame: HTMLElement; text: string }[]): void {
		const wrap = createDiv({ cls: "sfsc-embed-filter" });
		if (before.parentElement === host) host.insertBefore(wrap, before);
		else host.appendChild(wrap);
		const input = wrap.createEl("input", {
			cls: "sfsc-embed-filter-input",
			attr: { type: "text", placeholder: "Filter…", "aria-label": "Show only cards containing this text", spellcheck: "false" },
		});
		input.value = this.query;
		const clear = wrap.createEl("button", { cls: "sfsc-embed-filter-clear clickable-icon" });
		fastIcon(clear, "x");
		clear.setAttr("aria-label", "Clear the filter and show all cards (Esc)");
		const none = createDiv({ cls: "sfsc-embed-empty sfsc-embed-filter-none" });
		holder.after(none);
		const apply = (): void => {
			const q = searchFold(this.query.trim());
			let shown = 0;
			for (const { frame, text } of frames) {
				const hidden = !!q && !text.includes(q) && !frame.hasClass("is-editing");
				frame.toggleClass("is-filtered-out", hidden);
				if (!hidden) shown++;
			}
			wrap.toggleClass("has-query", this.query.length > 0);
			none.toggle(shown === 0);
			if (shown === 0) none.setText(`No cards contain “${this.query.trim()}”.`);
		};
		const set = (q: string): void => {
			this.query = q;
			if (input.value !== q) input.value = q;
			apply();
		};
		input.addEventListener("input", () => set(input.value));
		input.addEventListener("keydown", (evt) => {
			// Keys typed here are for the box, not for the note's editor around it.
			evt.stopPropagation();
			if (evt.key !== "Escape") return;
			evt.preventDefault();
			if (this.query) set("");
			else input.blur();
		});
		clear.addEventListener("click", (evt) => {
			evt.preventDefault();
			evt.stopPropagation();
			set("");
			input.focus();
		});
		apply();
	}

	/** Put a freshly built root in place of whatever the block was showing. */
	private swap(root: HTMLElement, scope: Component | null): void {
		if (this.renderScope) this.removeChild(this.renderScope);
		this.renderScope = scope;
		this.root = root;
		this.containerEl.replaceChildren(root);
	}

	private showProblem(message: string): void {
		this.units = [];
		this.subLevel = 0;
		this.shownKey = "";
		const root = createDiv({ cls: "sfsc-embed is-problem" });
		root.createDiv({ cls: "sfsc-embed-problem", text: message });
		if (!this.nested) {
			const pick = root.createEl("button", { text: "Choose a section…" });
			pick.addEventListener("click", (evt) => {
				evt.preventDefault();
				evt.stopPropagation();
				this.chooseSection();
			});
			root.addEventListener("contextmenu", (evt) => {
				evt.preventDefault();
				evt.stopPropagation();
				const menu = new Menu();
				this.addBlockItems(menu);
				menu.showAtMouseEvent(evt);
			});
		}
		this.swap(root, null);
	}

	/**
	 * A unit's buttons — the embed's counterpart of a card's action strip. The embedded
	 * section gets the full set; a sub-card (edited with a click, like its parent) the
	 * short one that fits its narrower title bar.
	 */
	private buildToolbar(host: HTMLElement, unit: EmbedUnit | null): void {
		const file = unit?.file ?? this.file;
		const button = (icon: string | [string, string], label: string, run: (evt: MouseEvent, btn: HTMLElement) => void): void => {
			const btn = host.createEl("button", { cls: "sfsc-embed-tool clickable-icon" });
			if (typeof icon === "string") fastIcon(btn, icon);
			else iconOr(btn, icon);
			btn.setAttr("aria-label", label);
			btn.addEventListener("click", (evt) => {
				evt.preventDefault();
				evt.stopPropagation();
				run(evt, btn);
			});
		};
		const ownsBlock = !unit?.sub && !this.nested;
		if (ownsBlock) {
			// Always the left-most button, wearing the current layout's icon as the cards
			// view's picker does.
			const current = EMBED_VIEWS.find((o) => o.view === this.spec.view) ?? EMBED_VIEWS[0];
			button(current.icon, `Sub-section layout: ${current.label}`, (_evt, btn) => {
				const at = btn.getBoundingClientRect();
				this.openViewPicker(at.left, at.bottom, btn);
			});
			// A set's rules (or its hand-picked list), one click away.
			if (isEmbedSet(this.spec)) button("eye", this.spec.picks.length ? "Change the picked sections" : "Change what this set shows", () => void this.editSet());
		}
		if (unit) {
			if (!unit.sub) button("pencil", "Edit this section", () => this.startEditing(unit));
			button("plus", "Quick add", () => this.quickAdd(unit));
			button("palette", "Set this card's color", (evt) => this.openColorMenu(evt, unit));
		}
		if (ownsBlock) {
			const zoom = this.spec.zoom;
			if (zoom > EMBED_ZOOM_MIN) button("zoom-out", `Smaller text (now ${zoom}%)`, () => this.zoomBy(-EMBED_ZOOM_STEP));
			if (zoom < EMBED_ZOOM_MAX) button("zoom-in", `Bigger text (now ${zoom}%)`, () => this.zoomBy(EMBED_ZOOM_STEP));
		}
		if (unit) button("external-link", "Open this section in the note", () => void this.plugin.revealSection(unit.file, unit.section.headingLine));
		if (!unit?.sub && file) button(DECK_ICON, "Open the note as cards", () => void this.plugin.openCardsView(file.path, unit?.section.headingRaw));
		button("more-horizontal", "More", (evt) => (unit ? this.openMenu(evt, unit) : this.openSetMenu(evt)));
	}

	/** The cards whose strip was moved up under the title bar (it rides the bottom edge
	 * otherwise) — remembered while the embed lives, as the cards view does. */
	private readonly stripTop = new Set<string>();

	/**
	 * A card's action strip, as on a card of the cards view: the same buttons in the same
	 * order, at the same size, along the card's bottom edge until moved under its title.
	 * What a card there does in place (make it big, drag) opens the cards view here.
	 */
	private buildCardStrip(header: HTMLElement, unit: EmbedUnit): void {
		// A child of the title bar, as on a card: it hangs under the bar, or — the bar
		// stepping aside as its anchor — along the card's bottom edge.
		const frame = unit.frame;
		frame.addClass("has-strip");
		const strip = header.createDiv({ cls: "sfsc-embed-sub-actions" });
		// Acting closes the strip: a clicked button would otherwise hold it open by focus.
		strip.addEventListener("click", (evt) => (evt.target as HTMLElement | null)?.closest("button")?.blur(), { capture: true });
		const button = (cls: string, icon: string | [string, string], label: string, run: (evt: MouseEvent) => void): HTMLElement => {
			const btn = strip.createEl("button", { cls: `sfsc-embed-tool ${cls}` });
			if (typeof icon === "string") fastIcon(btn, icon);
			else iconOr(btn, icon);
			btn.setAttr("aria-label", label);
			btn.addEventListener("click", (evt) => {
				evt.preventDefault();
				evt.stopPropagation();
				run(evt);
			});
			return btn;
		};
		const { file } = unit;
		button("is-quickadd", "plus", "Quick add text to this card", () => this.quickAdd(unit));
		button("is-color", "palette", "Set this card's color", (evt) => this.openColorMenu(evt, unit));
		button("is-delete", "trash-2", "Delete this card", () => this.confirmDelete(unit));
		button("is-big", DECK_ICON, "Open this card in the cards view", () => void this.plugin.openCardsView(file.path, unit.section.headingRaw));
		button("is-sticky", "sticky-note", "Open in a sticky window", () => void this.plugin.openSticky(file.path, unit.section.headingRaw));
		button("is-open", "external-link", "Open this section in the note", () => void this.plugin.revealSection(file, unit.section.headingLine));
		const key = `${file.path}\u0001${unit.section.headingRaw}`;
		const move = button("is-movestrip", "arrow-up-to-line", "", () => {
			if (this.stripTop.has(key)) this.stripTop.delete(key);
			else this.stripTop.add(key);
			place();
		});
		const place = (): void => {
			const top = this.stripTop.has(key);
			frame.toggleClass("is-actions-top", top);
			move.empty();
			iconOr(move, top ? ["arrow-down-to-line", "arrow-down"] : ["arrow-up-to-line", "arrow-up"]);
			move.setAttr("aria-label", top ? "Move these buttons to the bottom" : "Move these buttons back to the top");
		};
		place();
		button("is-more", "more-horizontal", "More", (evt) => this.openMenu(evt, unit));
	}

	/** Delete a card's section from its note, after asking — with an Undo on the notice. */
	private confirmDelete(unit: EmbedUnit): void {
		const { file, section, level } = unit;
		const title = section.title || "(untitled)";
		new ConfirmDeleteModal(this.app, title, async () => {
			const ok = await deleteSection(this.app, file, level, section);
			if (ok) {
				const notice = new Notice(
					createFragment((frag) => {
						frag.createSpan({ text: `Deleted “${title}” from ${file.basename}` });
						const btn = frag.createEl("button", { cls: "sfsc-notice-undo", text: "Undo" });
						btn.addEventListener("click", (evt) => {
							evt.stopPropagation();
							notice.hide();
							void this.plugin.stepHistory(file, false).then(() => this.render(true));
						});
					}),
					8000,
				);
			} else new Notice("Couldn't find that section — the note changed on disk.");
			await this.render(true);
		}).open();
	}

	/** The unit a click landed in: a sub-card, else the embedded section. Null for a
	 * click that belongs to an embed nested inside this one. */
	private unitAt(evt: Event): { target: HTMLElement; unit: EmbedUnit | null } | null {
		const target = evt.target instanceof HTMLElement ? evt.target : null;
		if (!target || !this.root || this.root.hasClass("is-problem") || target.closest(".sfsc-embed") !== this.root) return null;
		const frame = target.closest(".sfsc-embed-sub");
		// A set has no section of its own: between its cards there is nothing to edit.
		return { target, unit: this.units.find((u) => u.sub && u.frame === frame) ?? this.units.find((u) => !u.sub) ?? null };
	}

	private wire(root: HTMLElement): void {
		// A click opens the editor on what was clicked — the section, or one sub-card.
		root.addEventListener("click", (evt) => {
			const hit = this.unitAt(evt);
			if (!hit || this.session) return;
			const { target, unit } = hit;
			if (!unit) return;
			const box = target.closest<HTMLInputElement>(TASK_BOX);
			if (box && unit.body.contains(box)) {
				// The box is this embed's to answer: Obsidian's own handler would look for
				// the task in the note being read, where the line isn't.
				evt.preventDefault();
				evt.stopPropagation();
				void this.toggleTask(unit, box);
				return;
			}
			if (target.closest(OWN_CLICK)) return;
			// A drag that selected text was a selection, not a click.
			const selection = root.win.getSelection();
			if (selection && !selection.isCollapsed && root.contains(selection.anchorNode)) return;
			evt.preventDefault();
			evt.stopPropagation();
			this.startEditing(unit);
		});
		root.addEventListener("contextmenu", (evt) => {
			const hit = this.unitAt(evt);
			if (!hit || this.session) return;
			if (hit.target.closest("a")) return; // links keep their own menu
			evt.preventDefault();
			evt.stopPropagation();
			if (hit.unit) this.openMenu(evt, hit.unit);
			else this.openSetMenu(evt);
		});
	}

	/** The boxes that stand for a unit's task lines, in line order — not those of a
	 * quoted task, an embedded note, or an embed nested in this one. */
	private taskBoxes(unit: EmbedUnit): HTMLInputElement[] {
		return Array.from(unit.body.querySelectorAll<HTMLInputElement>(TASK_BOX)).filter(
			(box) => !box.closest(".internal-embed, blockquote") && box.closest(".sfsc-embed") === this.root,
		);
	}

	private async toggleTask(unit: EmbedUnit, box: HTMLInputElement): Promise<void> {
		const file = unit.file;
		// With sub-cards drawn, the section's own body shows only the text above them —
		// whose tasks are still the section's first, so the count holds either way.
		const drawn = this.taskBoxes(unit).indexOf(box);
		// A card showing only its matching paragraphs skips tasks: count the section's own.
		const nth = drawn < 0 ? -1 : unit.tasks ? (unit.tasks[drawn] ?? -1) : drawn;
		if (nth < 0) return;
		const { section, level } = unit;
		const settings = this.plugin.settings;
		// Tasks' own toggle knows recurrence and its done-date settings; ours is the fallback.
		const api = settings.tasksToggle ? this.plugin.tasksApi() : null;
		const checked = api
			? await toggleTaskWithTasksApi(this.app, file, level, section, nth, api)
			: await toggleTaskInFile(this.app, file, level, section, nth, mo().format("YYYY-MM-DD"), settings.taskDoneDate);
		if (checked === null) new Notice("Couldn't find that task in the note — reloading.");
		await this.render(true);
	}

	/** The right-click menu, and the toolbar's "More". */
	private openMenu(evt: MouseEvent, unit: EmbedUnit): void {
		const file = unit.file;
		const { section } = unit;
		const menu = new Menu();
		menu.addItem((item) => item.setTitle("Edit").setIcon("pencil").onClick(() => this.startEditing(unit)));
		menu.addItem((item) => item.setTitle("Quick add…").setIcon("plus").onClick(() => this.quickAdd(unit)));
		menu.addItem((item) => item.setTitle("Rename heading…").setIcon("text-cursor-input").onClick(() => this.promptRename(unit)));
		menu.addItem((item) => item.setTitle("Color…").setIcon("palette").onClick(() => this.openColorMenu(evt, unit)));
		menu.addItem((item) =>
			item
				.setTitle("Copy text")
				.setIcon("copy")
				.onClick(() => {
					void navigator.clipboard.writeText(section.body).then(() => new Notice("Copied the section's text."));
				}),
		);
		menu.addSeparator();
		menu.addItem((item) =>
			item
				.setTitle("Open as cards")
				.setIcon(DECK_ICON)
				.onClick(() => void this.plugin.openCardsView(file.path, section.headingRaw)),
		);
		menu.addItem((item) =>
			item
				.setTitle("Open in the note")
				.setIcon("external-link")
				.onClick(() => void this.plugin.revealSection(file, section.headingLine)),
		);
		if (!unit.sub && !this.nested) {
			menu.addSeparator();
			this.addLookItems(menu, evt);
			this.addBlockItems(menu);
		}
		menu.showAtMouseEvent(evt);
	}

	/** A set's menu: there is no one section to act on, only the block. */
	private openSetMenu(evt: MouseEvent): void {
		const file = this.file;
		const menu = new Menu();
		if (file) {
			menu.addItem((item) =>
				item
					.setTitle("Open the note as cards")
					.setIcon(DECK_ICON)
					.onClick(() => void this.plugin.openCardsView(file.path)),
			);
		}
		if (!this.nested) {
			if (file) menu.addSeparator();
			menu.addItem((item) =>
				item
					.setTitle(this.spec.picks.length ? "Change the picked sections…" : "Change what this set shows…")
					.setIcon("eye")
					.onClick(() => void this.editSet()),
			);
			this.addLookItems(menu, evt);
			this.addBlockItems(menu);
		}
		menu.showAtMouseEvent(evt);
	}

	/** The items that change how the block is drawn. */
	private addLookItems(menu: Menu, evt: MouseEvent): void {
		const card = this.spec.style === "card";
		menu.addItem((item) =>
			item
				.setTitle(card ? "Show as text" : "Show as a card")
				.setIcon(card ? "align-left" : "square")
				.onClick(() => void this.updateBlock({ ...this.spec, style: card ? "text" : "card" })),
		);
		menu.addItem((item) =>
			item
				.setTitle(this.spec.showTitle ? "Hide the heading" : "Show the heading")
				.setIcon("heading")
				.onClick(() => void this.updateBlock({ ...this.spec, showTitle: !this.spec.showTitle })),
		);
		menu.addItem((item) =>
			item
				.setTitle("Sub-section layout…")
				.setIcon("layout-grid")
				.onClick(() => this.openViewPicker(evt.clientX, evt.clientY, null)),
		);
		if (this.spec.zoom !== 100) {
			menu.addItem((item) =>
				item
					.setTitle(`Reset text size (now ${this.spec.zoom}%)`)
					.setIcon("rotate-ccw")
					.onClick(() => void this.updateBlock({ ...this.spec, zoom: 100 })),
			);
		}
	}

	/** One step bigger or smaller, written into the block so it is kept. */
	private zoomBy(step: number): void {
		const zoom = clampEmbedZoom(this.spec.zoom + step);
		if (zoom !== this.spec.zoom) void this.updateBlock({ ...this.spec, zoom });
	}

	/**
	 * The layout picker: the cards view's own — a grid of tiles, an icon and a name each,
	 * the current one ringed — dropped under the toolbar button (or at the pointer, from
	 * the menu). Escape, a click elsewhere, or a scroll closes it.
	 */
	private openViewPicker(x: number, y: number, anchor: HTMLElement | null): void {
		if (this.closeViewPicker) {
			const wasHere = !!anchor && anchor.hasClass("is-open");
			this.closeViewPicker();
			if (wasHere) return; // the button toggles its own picker
		}
		const root = this.root;
		if (!root) return;
		const doc = root.doc;
		const win = root.win;
		const pop = doc.body.createDiv({ cls: "sfsc-picker-pop sfsc-embed-view-pop" });
		pop.setAttr("role", "menu");
		const columns = 3;
		pop.setCssProps({ "--sfsc-picker-cols": String(columns) });
		pop.createDiv({
			cls: "sfsc-embed-view-head",
			text: isEmbedSet(this.spec)
				? "Lay out the sections"
				: this.subLevel
					? `Show the H${this.subLevel} sections`
					: "This section has no sub-headings to lay out",
		});
		for (const option of EMBED_VIEWS) {
			const tile = pop.createEl("button", { cls: "sfsc-picker-tile" });
			const active = option.view === this.spec.view;
			tile.setAttr("role", "menuitemradio");
			tile.setAttr("aria-checked", String(active));
			tile.setAttr("title", option.hint);
			tile.toggleClass("is-active", active);
			iconOr(tile.createSpan({ cls: "sfsc-picker-tile-icon" }), option.icon);
			tile.createSpan({ cls: "sfsc-picker-tile-label", text: option.label });
			if (!this.subLevel && option.view !== "text") tile.toggleAttribute("disabled", true);
			tile.addEventListener("click", (evt) => {
				evt.preventDefault();
				evt.stopPropagation();
				close();
				if (!active) void this.updateBlock({ ...this.spec, view: option.view });
			});
		}
		// Under the button, kept inside the window; above it when there's no room below.
		const width = columns * 84 + (columns - 1) * 6 + 18;
		const height = pop.offsetHeight;
		const left = Math.max(8, Math.min(x, win.innerWidth - width - 8));
		const top = y + 4 + height > win.innerHeight - 8 ? Math.max(8, y - height - (anchor?.offsetHeight ?? 0) - 4) : y + 4;
		pop.setCssStyles({ left: `${left}px`, top: `${top}px` });
		anchor?.addClass("is-open");

		const onDown = (evt: PointerEvent): void => {
			const target = evt.target as Node | null;
			if (pop.contains(target) || anchor?.contains(target)) return;
			close();
		};
		const onKey = (evt: KeyboardEvent): void => {
			if (evt.key !== "Escape") return;
			evt.preventDefault();
			evt.stopPropagation();
			close();
			anchor?.focus();
		};
		const onScroll = (evt: Event): void => {
			if (!pop.contains(evt.target as Node | null)) close();
		};
		const close = (): void => {
			doc.removeEventListener("pointerdown", onDown, true);
			doc.removeEventListener("keydown", onKey, true);
			doc.removeEventListener("scroll", onScroll, true);
			pop.remove();
			anchor?.removeClass("is-open");
			if (this.closeViewPicker === close) this.closeViewPicker = null;
		};
		doc.addEventListener("pointerdown", onDown, true);
		doc.addEventListener("keydown", onKey, true);
		doc.addEventListener("scroll", onScroll, true);
		this.closeViewPicker = close;
		(pop.querySelector<HTMLElement>(".sfsc-picker-tile.is-active") ?? pop.querySelector<HTMLElement>(".sfsc-picker-tile"))?.focus();
	}

	/** The card colors — the same ones, kept in the same place, as the note's cards. */
	private openColorMenu(evt: MouseEvent, unit: EmbedUnit): void {
		const file = unit.file;
		const headingRaw = unit.section.headingRaw;
		const current = this.plugin.getCardColors(file.path)[headingRaw];
		const palette = this.plugin.palette();
		const set = (color: string | null): void => {
			const base = resolveViewSettings(this.plugin.settings.perFile?.[file.path], {}, this.plugin.settings);
			void this.plugin.setCardColor(file.path, headingRaw, color, base);
		};
		const menu = new Menu();
		CARD_COLORS.forEach(([name], i) => {
			menu.addItem((item) => {
				const title = createFragment();
				title.createSpan({ cls: `sfsc-swatch sfsc-swatch-${name}` });
				title.appendText(palette[i].label);
				item
					.setTitle(title)
					.setChecked(current === name)
					.onClick(() => set(name));
			});
		});
		menu.addSeparator();
		menu.addItem((item) =>
			item
				.setTitle("No color")
				.setChecked(!current)
				.onClick(() => set(null)),
		);
		menu.showAtMouseEvent(evt);
	}

	/** The items that act on the block itself, offered even when its section is missing. */
	private addBlockItems(menu: Menu): void {
		menu.addItem((item) => item.setTitle("Embed something else…").setIcon("replace").onClick(() => this.chooseSection()));
		menu.addItem((item) => item.setTitle("Remove this embed").setIcon("trash-2").onClick(() => void this.updateBlock(null)));
	}

	/** Reopen a set's rules (or its hand-picked list) with what the block says now. */
	private async editSet(): Promise<void> {
		const spec = this.spec;
		const files = spec.folder ? embedFolderFiles(this.app, spec.folder, this.ctx.sourcePath) : this.file ? [this.file] : [];
		const sources = await loadEmbedSources(this.plugin, files);
		if (!sources.length) {
			new Notice("There is nothing to choose from yet.");
			return;
		}
		const name = this.file ? this.file.basename : spec.folder === "/" ? "the vault" : (spec.folder.split("/").pop() ?? spec.folder);
		const { style, view, zoom, showTitle, chain, ...criteria } = spec;
		const save = (next: EmbedCriteria): void => void this.updateBlock({ ...next, style, view, zoom, showTitle, chain });
		if (spec.picks.length && this.file) {
			new PickSectionsModal(this.app, name, parseSections(sources[0].lines, spec.level), spec.picks, null, (picks) => save({ ...criteria, picks })).open();
		} else {
			new SetFilterModal(this.app, name, sources, criteria, null, save).open();
		}
	}

	private chooseSection(): void {
		pickSection(this.plugin, (pick) => void this.updateBlock(specFromPick(pick, this.spec)));
	}

	/**
	 * Rewrite this block in the note that holds it (`next`), or take the block out (null).
	 * The lines are checked first: if the note moved on since the block was drawn, nothing
	 * is written. A note being edited is changed through its editor, so typing that hasn't
	 * been saved yet isn't raced by a write to the file; a note only being read has its
	 * file written (a reading view doesn't save or redraw what its hidden editor is told).
	 */
	private async updateBlock(next: EmbedSpec | null): Promise<void> {
		const info = this.ctx.getSectionInfo(this.containerEl);
		const host = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
		const stale = (): void => {
			new Notice("Couldn't find this embed's block in the note — it changed. Nothing was written.");
		};
		if (!(host instanceof TFile)) {
			stale();
			return;
		}
		const written = this.source.trim();
		// Where the block is among a note's lines. A note's own view says which lines it
		// drew the block from, and they are checked against what was drawn. Anywhere else
		// (a card of the cards view) nothing says, so the block is found by its text — and
		// when the note holds that very text more than once, by which of those this one is
		// on screen.
		const locate = (lines: string[]): { lineStart: number; lineEnd: number } | null => {
			const same = embedBlocks(lines).filter((block) => block.end < lines.length && lines.slice(block.start + 1, block.end).join("\n").trim() === written);
			if (info) {
				const at = same.find((block) => block.start === info.lineStart && block.end === info.lineEnd);
				return at ? { lineStart: at.start, lineEnd: at.end } : null;
			}
			if (!same.length) return null;
			const view = this.containerEl.closest(".view-content, .workspace-leaf-content");
			const twins = Array.from(view?.querySelectorAll<HTMLElement>(".sfsc-embed") ?? [])
				.map((root) => [...this.plugin.embeds].find((embed) => embed.root === root))
				.filter((embed): embed is SectionEmbed => !!embed && !embed.nested && embed.ctx.sourcePath === host.path && embed.source.trim() === written);
			const block = same[Math.min(Math.max(0, twins.indexOf(this)), same.length - 1)];
			return { lineStart: block.start, lineEnd: block.end };
		};
		const inner = next ? formatEmbedSpec({ ...next, chain: [] }) : "";

		let editor: Editor | null = null;
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const view = leaf.view;
			if (view instanceof MarkdownView && view.file?.path === host.path && view.getMode() === "source") {
				editor = view.editor;
				break;
			}
		}
		if (editor) {
			const ed = editor;
			const count = ed.lineCount();
			const lines: string[] = [];
			for (let n = 0; n < count; n++) lines.push(ed.getLine(n));
			const found = locate(lines);
			if (!found) {
				stale();
				return;
			}
			const { lineStart, lineEnd } = found;
			if (next) {
				ed.replaceRange(inner + "\n", { line: lineStart + 1, ch: 0 }, { line: lineEnd, ch: 0 });
			} else {
				// A removed block set off by a blank line above and below leaves just one of them.
				const gap = lineStart > 0 && lines[lineStart - 1].trim() === "" && lines[lineEnd + 1]?.trim() === "";
				const last = lineEnd + (gap ? 1 : 0);
				if (last + 1 < count) {
					ed.replaceRange("", { line: lineStart, ch: 0 }, { line: last + 1, ch: 0 });
				} else {
					// The block ends the note: take the line break before it instead.
					const from = lineStart > 0 ? { line: lineStart - 1, ch: lines[lineStart - 1].length } : { line: 0, ch: 0 };
					ed.replaceRange("", from, { line: last, ch: lines[last].length });
				}
			}
			return;
		}

		let ok = true;
		await processNote(this.app, host, next ? "Change embed" : "Remove embed", (data) => {
			const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			const found = locate(lines);
			if (!found) {
				ok = false;
				return data;
			}
			const { lineStart, lineEnd } = found;
			if (next) lines.splice(lineStart + 1, lineEnd - lineStart - 1, ...inner.split("\n"));
			else {
				const gap = lineStart > 0 && lines[lineStart - 1].trim() === "" && lines[lineEnd + 1]?.trim() === "";
				lines.splice(lineStart, lineEnd - lineStart + (gap ? 2 : 1));
			}
			return lines.join(eol);
		});
		if (!ok) stale();
	}

	private quickAdd(unit: EmbedUnit): void {
		const file = unit.file;
		const { section, level } = unit;
		const { flipEnabled, flipMarker } = this.plugin.settings;
		const marker = flipEnabled ? flipMarker : "";
		const hasBack = !!marker && flipMarkerLine(section.body.split("\n"), marker) >= 0;
		new QuickAddModal(this.plugin, section.title || "(untitled)", hasBack, async (text, where) => {
			const ok = await quickAddToSection(this.app, file, level, section, text, where, marker);
			if (!ok) new Notice("Couldn't find that section — the note changed on disk.");
			await this.render(true);
		}).open();
	}

	private promptRename(unit: EmbedUnit): void {
		const file = unit.file;
		const { section, level } = unit;
		new TextInputModal(this.app, "Rename heading", section.title, "Rename", (value) => {
			const title = value.trim();
			if (!title || title === section.title) return;
			void (async () => {
				const hashes = /^#+/.exec(section.headingRaw)?.[0] ?? "#".repeat(level);
				const newHeading = `${hashes} ${title}`;
				// Links to the heading, here and in other notes, follow it to its new name.
				const linkEdits = headingLinkEdits(this.app, file, section.headingLine, section.title, title);
				const own = linkEdits.get(file.path) ?? [];
				const ok = await retitleSectionInFile(this.app, file, level, section, newHeading, own);
				if (!ok) {
					new Notice("Couldn't find that section — the note changed on disk.");
					await this.render(true);
					return;
				}
				const elsewhere = await applyLinkEditsElsewhere(this.app, linkEdits, file.path);
				const links = own.length + elsewhere.links;
				if (links) new Notice(`Updated ${links} ${links === 1 ? "link" : "links"} to this heading.`);
				await this.plugin.renameCardKey(file.path, section.headingRaw, newHeading);
				// This block, and any other that names the heading, is rewritten to follow it.
				await this.plugin.embedsFollowHeading(file, level, section.title, title, section.headingLine);
				await this.render(true);
			})();
		}).open();
	}

	/** Swap a unit's rendered text for an editor holding its body; the heading stays above
	 * it, as it does on a card. Editing the embedded section itself while its sub-sections
	 * are drawn as cards takes them into the editor too — they are part of its text. */
	private startEditing(unit: EmbedUnit): void {
		const file = unit.file;
		const root = this.root;
		if (!root || this.session) return;
		const { section, level, frame, body: bodyEl } = unit;
		const title = section.title || "(untitled)";
		frame.addClass("is-editing");
		bodyEl.empty();
		if (!unit.sub) root.querySelector(":scope > .sfsc-embed-subs")?.remove();

		// Padded with a newline so typing starts on a fresh line; trimmed back off on save.
		const initial = section.body.trim() ? section.body + "\n" : "";
		const original = section;
		const toRaw = (value: string): string => {
			const body = trimTrailingBlankLines(value);
			return body ? `${original.headingRaw}\n${body}` : original.headingRaw;
		};
		const startRaw = trimTrailingBlankLines(section.raw);

		let embedded: EmbeddedEditor | null = null;
		let readValue: () => string = () => initial;
		let refocus: () => void = () => {};
		let settled = false;
		let asking: Promise<void> | null = null;
		const keys = new Scope(this.app.scope);
		let scoped = false;
		const setScoped = (on: boolean): void => {
			if (on === scoped) return;
			scoped = on;
			if (on) this.app.keymap.pushScope(keys);
			else this.app.keymap.popScope(keys);
		};

		const close = (): void => {
			settled = true;
			setScoped(false);
			embedded?.destroy();
			embedded = null;
			this.session = null;
		};
		const finish = async (save: boolean, force = false): Promise<void> => {
			if (settled) return;
			if (asking) return asking;
			const edited = toRaw(readValue());
			const dirty = edited !== startRaw;
			// Saving over a section that changed on disk since the editor opened would
			// silently drop those changes: ask first.
			if (save && dirty && !force && (await sectionChangedOnDisk(this.app, file, level, original))) {
				if (settled) return;
				asking = (async () => {
					const choice = await askEditConflict(this.app, title, true);
					asking = null;
					if (settled) return;
					if (choice === "keep") refocus();
					else await finish(choice === "overwrite", true);
				})();
				return asking;
			}
			if (settled) return;
			close();
			if (save && dirty) {
				const written = await writeSection(this.app, file, level, original, edited);
				if (written) new Notice(`Saved “${title}” to ${file.basename}`);
			}
			await this.render(true);
		};
		// Escape: an untouched editor just closes; one with unsaved typing asks first.
		const cancel = (): void => {
			if (settled) return;
			if (toRaw(readValue()) === startRaw) {
				void finish(false);
				return;
			}
			new UnsavedChangesModal(this.app, title, (choice) => {
				if (settled) return;
				if (choice === "save") void finish(true);
				else if (choice === "discard") void finish(false);
				else refocus();
			}).open();
		};
		keys.register(["Mod"], "Enter", () => {
			void finish(true);
			return false;
		});

		const host = bodyEl.createDiv({ cls: "sfsc-embed-editor" });
		// The editor sits inside the note's own editor: nothing typed or clicked in it
		// may reach the outer one, which would move its cursor or read keys as its own.
		for (const type of ["mousedown", "mouseup", "click", "dblclick", "contextmenu", "dragstart", "drop", "paste", "cut", "copy"]) {
			host.addEventListener(type, (evt) => evt.stopPropagation());
		}
		host.addEventListener("focusin", () => setScoped(true));
		host.addEventListener("focusout", () => setScoped(false));

		if (this.plugin.settings.editorMode !== "plain") {
			const mount = host.createDiv({ cls: "section-card-editor-embed" });
			embedded = createEmbeddedEditor(this.app, mount, {
				value: initial,
				file,
				mode: this.plugin.settings.editorMode === "source" ? "source" : "live",
				onSave: () => void finish(true),
				onCancel: cancel,
				onChange: () => {},
			});
			if (embedded) {
				const editor = embedded;
				readValue = () => editor.value;
				refocus = () => editor.focus();
			} else {
				mount.remove(); // internal editor unavailable: fall back to the textarea
			}
		}
		if (!embedded) {
			const textarea = buildPlainEditor(host, initial, finish, cancel);
			readValue = () => textarea.value;
			refocus = () => textarea.focus();
		}

		const footer = bodyEl.createDiv({ cls: "sfsc-embed-footer" });
		footer.createSpan({ cls: "sfsc-embed-hint", text: "Ctrl/⌘+Enter to save · Esc to cancel" });
		const cancelBtn = footer.createEl("button", { text: "Cancel" });
		const saveBtn = footer.createEl("button", { cls: "mod-cta", text: "Save" });
		saveBtn.addEventListener("click", (evt) => {
			evt.stopPropagation();
			void finish(true);
		});
		cancelBtn.addEventListener("click", (evt) => {
			evt.stopPropagation();
			void finish(false);
		});

		this.session = {
			// The block is being torn down, so there is no editor to come back to: save what
			// was typed, asking only when the section changed elsewhere meanwhile.
			leave: () => {
				if (settled) return;
				const edited = toRaw(readValue());
				close();
				if (edited === startRaw) return;
				void (async () => {
					let result = await writeSectionChecked(this.app, file, level, original, edited);
					if (result === "conflict") {
						const choice = await askEditConflict(this.app, title, false);
						if (choice !== "overwrite") return;
						result = await writeSectionChecked(this.app, file, level, original, edited, true);
					}
					if (result === "ok") new Notice(`Saved “${title}” to ${file.basename}`);
				})();
			},
		};

		if (embedded) {
			embedded.focusEnd();
		} else {
			const textarea = host.querySelector<HTMLTextAreaElement>("textarea");
			textarea?.focus();
			textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
		}
	}
}
