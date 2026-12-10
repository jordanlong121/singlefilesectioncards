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
	Notice,
	Scope,
	SuggestModal,
	TFile,
	normalizePath,
	prepareFuzzySearch,
} from "obsidian";
import { createEmbeddedEditor, type EmbeddedEditor } from "../editor-embed";
import { CARD_COLORS, DECK_ICON, LAYOUT_ICONS, resolveViewSettings } from "./settings";
import { fastIcon } from "./icons";
import { Section, HEADING_RE, stepFence, parseSections, parseAncestorHeadings, headingLevelsIn, mo, deckExcerpt, searchFold } from "./sections";
import { bodyForRender, trimTrailingBlankLines, flipMarkerLine } from "./blocks";
import { toggleTaskInFile, toggleTaskWithTasksApi } from "./tasks";
import { processNote } from "./history";
import { quickAddToSection, retitleSectionInFile, sectionChangedOnDisk, writeSection, writeSectionChecked } from "./writes";
import { headingLinkEdits, applyLinkEditsElsewhere } from "./headinglinks";
import { buildPlainEditor } from "./editing";
import { FileSuggestModal, QuickAddModal, TextInputModal, UnsavedChangesModal, askEditConflict } from "./modals";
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
	 * carrying this tag (no "#"; a nested tag counts for its parent) … */
	tag: string;
	/** … and to those whose heading or text contains this, case and accents aside. */
	filter: string;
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
	const spec: EmbedSpec = { file: "", level: 0, title: "", nth: 1, tag: "", filter: "", style: "card", view: "text", zoom: 100, showTitle: true, chain: [] };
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
		else if (key === "tag" || key === "tags") spec.tag = value.replace(/^#+/, "").trim();
		else if (key === "filter" || key === "contains") spec.filter = value;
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

/** The sections a set block embeds, in note order. */
export function selectEmbedSections(lines: string[], spec: EmbedSpec): Section[] {
	const needle = searchFold(spec.filter.trim());
	return parseSections(lines, spec.level).filter(
		(s) => sectionHasTag(s, spec.tag) && (!needle || searchFold(s.raw).includes(needle)),
	);
}

/** What a set block shows, in words: "H2 sections tagged #risk containing “probe”". */
export function describeEmbedSet(spec: EmbedSpec): string {
	const parts = [`${spec.tag || spec.filter ? "" : "All "}H${spec.level} sections`];
	if (spec.tag) parts.push(`tagged #${spec.tag}`);
	if (spec.filter) parts.push(`containing “${spec.filter}”`);
	return parts.join(" ");
}

/** A spec as the block's inner lines — what the picker and the menu write. */
export function formatEmbedSpec(spec: EmbedSpec): string {
	const out = [`file: ${spec.file}`];
	if (isEmbedSet(spec)) {
		out.push(`level: ${spec.level}`);
		if (spec.tag) out.push(`tag: #${spec.tag}`);
		if (spec.filter) out.push(`filter: ${spec.filter}`);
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
	if (!spec.file || stripMd(spec.file) !== stripMd(oldPath)) return null;
	return { ...spec, file: newPath };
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
	if (spec.level && spec.level !== level) return null;
	if (oldTitle === newTitle) return null;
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

/** What the picker chose: one section (a title, and which of its namesakes), or a set
 * of the sections at a level (no title; a tag and a text filter, either may be empty). */
export interface EmbedTarget {
	file: TFile;
	level: number;
	title: string;
	nth: number;
	tag: string;
	filter: string;
}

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

type PickMode = "one" | "tag" | "text" | "all";

/** After the note and level: embed one section, or a set of them picked some way. */
class ModeSuggestModal extends SuggestModal<{ mode: PickMode; label: string; note: string }> {
	constructor(
		app: App,
		private readonly modes: { mode: PickMode; label: string; note: string }[],
		private readonly onChoose: (mode: PickMode) => void,
	) {
		super(app);
		this.setPlaceholder("What to embed…");
	}

	getSuggestions(query: string): { mode: PickMode; label: string; note: string }[] {
		const q = query.trim().toLowerCase();
		return q ? this.modes.filter((m) => m.label.toLowerCase().includes(q)) : this.modes;
	}

	renderSuggestion(item: { mode: PickMode; label: string; note: string }, el: HTMLElement): void {
		el.createDiv({ text: item.label });
		el.createEl("small", { cls: "sfsc-embed-pick-note", text: item.note });
	}

	onChooseSuggestion(item: { mode: PickMode; label: string; note: string }): void {
		this.onChoose(item.mode);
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

/**
 * The picker: the note, then a heading level (skipped when the note has only one), then
 * what to embed — one section, the sections with a tag, those containing some text, or
 * all of them — and that choice's own step. Each step can go back to the one before it.
 */
export function pickSection(plugin: SectionCardsPlugin, onPick: (target: EmbedTarget) => void): void {
	const app = plugin.app;

	const chooseFile = (): void => {
		const modal = new FileSuggestModal(app, plugin, (path) => void fileChosen(path));
		addPickerBack(modal, "Cancel", () => {});
		modal.open();
	};

	const fileChosen = async (path: string): Promise<void> => {
		const file = app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return;
		const lines = (await app.vault.cachedRead(file)).split(/\r?\n/);
		const levels = headingLevelsIn(lines).map((level) => ({ level, count: parseSections(lines, level).length }));
		if (!levels.length) {
			new Notice(`${file.basename} has no headings to embed — pick another note.`);
			chooseFile();
			return;
		}

		const chooseLevel = (): void => {
			const modal = new LevelSuggestModal(app, levels, chooseMode);
			modal.setPlaceholder(`Heading level in ${file.basename}…`);
			addPickerBack(modal, "Back", chooseFile);
			modal.open();
		};

		const chooseMode = (level: number): void => {
			const sections = parseSections(lines, level);
			const counts = new Map<string, number>();
			for (const section of sections) for (const tag of textTags(section.raw)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
			const tags = [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
			const again = (): void => chooseMode(level);
			const one = (section: Section): void => {
				const nth = sections.filter((s) => s.title === section.title && s.headingLine < section.headingLine).length + 1;
				onPick({ file, level, title: section.title, nth, tag: "", filter: "" });
			};
			const set = (tag: string, filter: string): void => onPick({ file, level, title: "", nth: 1, tag, filter });
			const n = sections.length;
			const modal = new ModeSuggestModal(
				app,
				[
					{ mode: "one", label: "One section", note: `Choose from the ${n} H${level} ${n === 1 ? "section" : "sections"}` },
					{ mode: "tag", label: "Sections with a tag", note: tags.length ? `${tags.length} ${tags.length === 1 ? "tag" : "tags"} in use: ${tags.slice(0, 4).map((t) => "#" + t.tag).join(" ")}` : "None of them has a tag yet" },
					{ mode: "text", label: "Sections containing text", note: "Type the text; the embed keeps up as the note changes" },
					{ mode: "all", label: `All H${level} sections`, note: `${n} now, and any added later` },
				],
				(mode) => {
					if (mode === "all") {
						set("", "");
						return;
					}
					const step = <T>(next: SuggestModal<T>, placeholder?: string): void => {
						if (placeholder) next.setPlaceholder(placeholder);
						addPickerBack(next, "Back", again);
						next.open();
					};
					if (mode === "one") step(new SectionSuggestModal(app, sections, one), `Section in ${file.basename}…`);
					else if (mode === "tag") step(new TagSuggestModal(app, tags, (tag) => set(tag, "")), `Tag on the H${level} sections of ${file.basename}…`);
					else {
						step(
							new TextFilterModal(app, sections, (choice) => {
								if ("section" in choice) one(choice.section);
								else set("", choice.filter);
							}),
						);
					}
				},
			);
			modal.setPlaceholder(`What to embed from ${file.basename}…`);
			// A note with one heading level skipped that step, so back is the note again.
			addPickerBack(modal, "Back", levels.length > 1 ? chooseLevel : chooseFile);
			modal.open();
		};

		if (levels.length === 1) chooseMode(levels[0].level);
		else chooseLevel();
	};

	chooseFile();
}

/** A pick as a block spec, keeping the look (`from`) of the block it replaces. A set
 * starts as a grid: its sections are cards whichever way it is drawn. */
export function specFromPick(pick: EmbedTarget, from?: EmbedSpec): EmbedSpec {
	const set = !pick.title;
	const keepView = from && isEmbedSet(from) === set;
	return {
		file: pick.file.path,
		level: pick.level,
		title: pick.title,
		nth: pick.nth,
		tag: pick.tag,
		filter: pick.filter,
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
	section: Section;
	level: number;
	/** What wears the editing ring: the embed's root, or the sub-card. */
	frame: HTMLElement;
	/** Where the section's text is drawn, and where its editor opens. */
	body: HTMLElement;
	sub: boolean;
}

/** What Obsidian draws for a task line — the boxes whose order names the line. */
const TASK_BOX = "input[type=checkbox]";
/** Clicks on these keep their own meaning instead of opening the editor. */
const OWN_CLICK = "a, button, input, select, textarea, summary, audio, video, .copy-code-button, .internal-embed, .sfsc-embed-editor, .sfsc-embed-footer, .sfsc-embed-toolbar";

/** One rendered embed block. */
export class SectionEmbed extends MarkdownRenderChild {
	/** The note the block names, once found. */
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
		this.plugin.embeds.add(this);
		void this.render();
	}

	onunload(): void {
		this.plugin.embeds.delete(this);
		this.closeViewPicker?.();
		this.session?.leave();
	}

	/** Whether a change to the note at `path` could change what this shows. */
	shows(path: string): boolean {
		return !this.file || this.file.path === path;
	}

	/** Redraw from the note as it now stands (a no-op while the text is being edited,
	 * and when the section reads as it did). */
	async refresh(): Promise<void> {
		await this.render();
	}

	/** True for a block rendered inside another embed: its text isn't in the note being
	 * read, so the items that rewrite the block are left out. */
	private get nested(): boolean {
		return this.spec.chain.length > 0;
	}

	private async render(force = false): Promise<void> {
		if (this.session) return;
		const seq = ++this.renderSeq;
		const spec = this.spec;
		const set = isEmbedSet(spec);
		if (!spec.file || (!spec.title && !set)) {
			this.showProblem("A section embed needs a “file:” line and a “heading:” line (or a “level:” line, for a set).");
			return;
		}
		const file = resolveEmbedFile(this.app, spec.file, this.ctx.sourcePath);
		this.file = file;
		if (!file) {
			this.showProblem(`The note “${spec.file}” wasn't found.`);
			return;
		}
		const text = await this.app.vault.cachedRead(file);
		if (seq !== this.renderSeq || this.session) return;
		const lines = text.split(/\r?\n/);

		// One section (with, perhaps, its sub-sections drawn as cards) — or a set, which
		// has no section of its own: just the matching ones, as cards.
		let section: Section | null = null;
		let level = spec.level;
		let below: EmbedSubsections | null;
		let subs: EmbedSubsections | null;
		let key: string;
		const label = set ? describeEmbedSet(spec) : spec.title;
		if (set) {
			key = embedKey(file.path, level, `*#${spec.tag}*${spec.filter}`, 0);
			below = subs = { level, preamble: "", sections: selectEmbedSections(lines, spec) };
		} else {
			const found = findEmbedSection(lines, spec);
			if (!found) {
				this.showProblem(`“${spec.title}” isn't a heading in ${file.basename}.`);
				return;
			}
			({ section, level } = found);
			key = embedKey(file.path, level, spec.title, spec.nth);
			below = embedSubsections(lines, section, level);
			subs = spec.view !== "text" ? below : null;
		}
		if (spec.chain.includes(key)) {
			this.showProblem(`“${label}” is embedded inside itself.`);
			return;
		}
		if (spec.chain.length >= EMBED_MAX_DEPTH) {
			this.showProblem("Embeds are nested too deeply to show this one.");
			return;
		}
		const colors = this.plugin.getCardColors(file.path);
		const colorOf = (headingRaw: string): string => {
			const saved = colors[headingRaw];
			return saved && CARD_COLORS.some(([name]) => name === saved) ? saved : "";
		};
		const drawn = [...(section ? [section] : []), ...(subs?.sections ?? [])];
		const shown = [file.path, set ? "set" : "one", ...drawn.map((d) => (d === section || set ? d.raw : "") + "\u0001" + colorOf(d.headingRaw))].join("\u0000");
		if (!force && shown === this.shownKey && this.root?.isConnected) {
			// Same text, but the lines may have moved: the units keep their places.
			drawn.forEach((d, i) => {
				if (this.units[i]) this.units[i].section = d;
			});
			return;
		}

		const card = spec.style === "card";
		const chain = [...spec.chain, key];
		const root = createDiv({ cls: `sfsc-embed is-${spec.style}` });
		if (spec.zoom !== 100) root.setCssProps({ "--sfsc-embed-zoom": String(spec.zoom / 100) });
		const scope = new Component();
		this.addChild(scope);
		const draw = async (markdown: string, into: HTMLElement): Promise<void> => {
			await MarkdownRenderer.render(this.app, bodyForRender(markNestedEmbeds(markdown, chain)), into, file.path, scope);
		};

		const color = section ? colorOf(section.headingRaw) : "";
		if (card && color) root.setAttr("data-sfsc-color", color);
		let toolbarHost: HTMLElement;
		if (spec.showTitle && card) {
			const header = root.createDiv({ cls: "sfsc-embed-header" });
			header.createDiv({ cls: "sfsc-embed-title", text: label || "(untitled)" });
			header.createDiv({ cls: "sfsc-embed-source", text: file.basename });
			toolbarHost = header.createDiv({ cls: "sfsc-embed-toolbar" });
		} else {
			// No title bar to sit in: the toolbar floats over the top right corner.
			toolbarHost = root.createDiv({ cls: "sfsc-embed-toolbar is-floating" });
			if (spec.showTitle) {
				const heading = root.createDiv({ cls: "sfsc-embed-heading" });
				if (section) await MarkdownRenderer.render(this.app, section.headingRaw, heading, file.path, scope);
				else heading.createDiv({ cls: "sfsc-embed-set-caption", text: `${label} · ${file.basename}` });
			}
		}
		const body = root.createDiv({ cls: "sfsc-embed-body" });
		const main: EmbedUnit | null = section ? { section, level, frame: root, body, sub: false } : null;
		const units: EmbedUnit[] = main ? [main] : [];
		if (section) {
			const ownText = subs ? subs.preamble : section.body;
			if (ownText.trim()) await draw(ownText, body);
			else if (!subs) body.createDiv({ cls: "sfsc-embed-empty", text: "Nothing in this section yet." });
		} else if (!subs?.sections.length) {
			body.createDiv({ cls: "sfsc-embed-empty", text: `No ${describeEmbedSet(spec).replace(/^All /, "")} in ${file.basename} yet.` });
		}

		if (subs) {
			// A set "as written" still has a frame per section (each is edited on its own),
			// just without the card around it.
			const holder = root.createDiv({ cls: `sfsc-embed-subs is-${spec.view === "text" ? "plain" : spec.view}` });
			for (const sub of subs.sections) {
				const frame = holder.createDiv({ cls: "sfsc-embed-sub" });
				const subColor = colorOf(sub.headingRaw);
				if (subColor) frame.setAttr("data-sfsc-color", subColor);
				const header = frame.createDiv({ cls: "sfsc-embed-sub-header" });
				header.createDiv({ cls: "sfsc-embed-sub-title", text: sub.title || "(untitled)" });
				const subBody = frame.createDiv({ cls: "sfsc-embed-sub-body" });
				if (sub.body.trim()) await draw(sub.body, subBody);
				const unit: EmbedUnit = { section: sub, level: subs.level, frame, body: subBody, sub: true };
				this.buildToolbar(header.createDiv({ cls: "sfsc-embed-toolbar" }), unit);
				units.push(unit);
			}
		}
		if (seq !== this.renderSeq || this.session) {
			this.removeChild(scope);
			return;
		}
		this.buildToolbar(toolbarHost, main);
		this.units = units;
		this.subLevel = below?.level ?? 0;
		this.wire(root);
		this.swap(root, scope);
		this.shownKey = shown;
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
		const file = this.file;
		if (!file) return;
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
		if (unit) button("external-link", "Open this section in the note", () => void this.plugin.revealSection(file, unit.section.headingLine));
		if (!unit?.sub) button(DECK_ICON, "Open the note as cards", () => void this.plugin.openCardsView(file.path, unit?.section.headingRaw));
		button("more-horizontal", "More", (evt) => (unit ? this.openMenu(evt, unit) : this.openSetMenu(evt)));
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
		const file = this.file;
		if (!file) return;
		// With sub-cards drawn, the section's own body shows only the text above them —
		// whose tasks are still the section's first, so the count holds either way.
		const nth = this.taskBoxes(unit).indexOf(box);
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
		const file = this.file;
		if (!file) return;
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
		if (!file) return;
		const menu = new Menu();
		menu.addItem((item) =>
			item
				.setTitle("Open the note as cards")
				.setIcon(DECK_ICON)
				.onClick(() => void this.plugin.openCardsView(file.path)),
		);
		if (!this.nested) {
			menu.addSeparator();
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
		const file = this.file;
		if (!file) return;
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
		if (!info || !(host instanceof TFile)) {
			stale();
			return;
		}
		const { lineStart, lineEnd } = info;
		const mine = (line: (n: number) => string | undefined): boolean => {
			if (!EMBED_OPEN_RE.test(line(lineStart) ?? "") || !/^\s*(`{3,}|~{3,})\s*$/.test(line(lineEnd) ?? "")) return false;
			const inner: string[] = [];
			for (let n = lineStart + 1; n < lineEnd; n++) inner.push(line(n) ?? "");
			return inner.join("\n").trim() === this.source.trim();
		};
		const inner = next ? formatEmbedSpec({ ...next, chain: [] }) : "";
		// A removed block set off by a blank line above and below leaves just one of them.
		const gapBothSides = (line: (n: number) => string | undefined): boolean =>
			line(lineStart - 1)?.trim() === "" && line(lineEnd + 1)?.trim() === "";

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
			if (!mine((n) => (n < ed.lineCount() ? ed.getLine(n) : undefined))) {
				stale();
				return;
			}
			if (next) {
				ed.replaceRange(inner + "\n", { line: lineStart + 1, ch: 0 }, { line: lineEnd, ch: 0 });
			} else {
				const count = ed.lineCount();
				const last = lineEnd + (gapBothSides((n) => (n >= 0 && n < count ? ed.getLine(n) : undefined)) ? 1 : 0);
				if (last + 1 < count) {
					ed.replaceRange("", { line: lineStart, ch: 0 }, { line: last + 1, ch: 0 });
				} else {
					// The block ends the note: take the line break before it instead.
					const from = lineStart > 0 ? { line: lineStart - 1, ch: ed.getLine(lineStart - 1).length } : { line: 0, ch: 0 };
					ed.replaceRange("", from, { line: last, ch: ed.getLine(last).length });
				}
			}
			return;
		}

		let ok = true;
		await processNote(this.app, host, next ? "Change embed" : "Remove embed", (data) => {
			const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			if (!mine((n) => lines[n])) {
				ok = false;
				return data;
			}
			if (next) lines.splice(lineStart + 1, lineEnd - lineStart - 1, ...inner.split("\n"));
			else lines.splice(lineStart, lineEnd - lineStart + (gapBothSides((n) => lines[n]) ? 2 : 1));
			return lines.join(eol);
		});
		if (!ok) stale();
	}

	private quickAdd(unit: EmbedUnit): void {
		const file = this.file;
		const { section, level } = unit;
		if (!file) return;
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
		const file = this.file;
		const { section, level } = unit;
		if (!file) return;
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
		const file = this.file;
		const root = this.root;
		if (!file || !root || this.session) return;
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
