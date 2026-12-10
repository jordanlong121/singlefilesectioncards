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
import { CARD_COLORS } from "./settings";
import { Section, HEADING_RE, stepFence, parseSections, headingLevelsIn, mo, deckExcerpt } from "./sections";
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
	style: EmbedStyle;
	/** Whether the heading itself is shown above the text. */
	showTitle: boolean;
	/** The embeds this one is rendered inside, outermost first — written only into the
	 * copies of nested blocks handed to the renderer, never into a note. */
	chain: string[];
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
	const spec: EmbedSpec = { file: "", level: 0, title: "", nth: 1, style: "card", showTitle: true, chain: [] };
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
		else if (key === "nth") spec.nth = Math.max(1, Math.floor(Number(value)) || 1);
		else if (key === "style") spec.style = /^(text|plain|inline)$/i.test(value) ? "text" : "card";
		else if (key === "title") spec.showTitle = !/^(hide|hidden|no|off|false)$/i.test(value);
	}
	if (!spec.level && level >= 1 && level <= 6) spec.level = level;
	return spec;
}

/** A spec as the block's inner lines — what the picker and the menu write. */
export function formatEmbedSpec(spec: EmbedSpec): string {
	const out = [`file: ${spec.file}`, `heading: ${spec.level ? "#".repeat(spec.level) + " " : ""}${spec.title}`];
	if (spec.nth > 1) out.push(`nth: ${spec.nth}`);
	out.push(`style: ${spec.style}`);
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

/** A picked section: where it is and which of its namesakes it is. */
export interface SectionPick {
	file: TFile;
	level: number;
	section: Section;
	nth: number;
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

/** The three-step picker: the note, then a heading level (skipped when the note has
 * only one), then the section. Each step can go back to the one before it. */
export function pickSection(plugin: SectionCardsPlugin, onPick: (pick: SectionPick) => void): void {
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
			const modal = new LevelSuggestModal(app, levels, chooseSection);
			modal.setPlaceholder(`Heading level in ${file.basename}…`);
			addPickerBack(modal, "Back", chooseFile);
			modal.open();
		};
		const chooseSection = (level: number): void => {
			const sections = parseSections(lines, level);
			const modal = new SectionSuggestModal(app, sections, (section) => {
				const nth = sections.filter((s) => s.title === section.title && s.headingLine < section.headingLine).length + 1;
				onPick({ file, level, section, nth });
			});
			modal.setPlaceholder(`Section in ${file.basename}…`);
			// A note with one heading level skipped that step, so back is the note again.
			addPickerBack(modal, "Back", levels.length > 1 ? chooseLevel : chooseFile);
			modal.open();
		};
		if (levels.length === 1) chooseSection(levels[0].level);
		else chooseLevel();
	};

	chooseFile();
}

/** A pick as a block spec, keeping the look (`from`) of the block it replaces. */
export function specFromPick(pick: SectionPick, from?: EmbedSpec): EmbedSpec {
	return {
		file: pick.file.path,
		level: pick.level,
		title: pick.section.title,
		nth: pick.nth,
		style: from?.style ?? "card",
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

/** An open in-place editor. */
interface EditSession {
	/** The embed is going away (its note closed or re-rendered): keep the typing. */
	leave(): void;
}

/** What Obsidian draws for a task line — the boxes whose order names the line. */
const TASK_BOX = "input[type=checkbox]";
/** Clicks on these keep their own meaning instead of opening the embed's menu. */
const OWN_CLICK = "a, button, input, select, textarea, summary, audio, video, .copy-code-button, .internal-embed, .sfsc-embed-editor, .sfsc-embed-footer";

/** One rendered embed block. */
export class SectionEmbed extends MarkdownRenderChild {
	/** The note the block names, once found. */
	file: TFile | null = null;
	private readonly app: App;
	private readonly spec: EmbedSpec;
	private section: Section | null = null;
	private level = 0;
	private root: HTMLElement | null = null;
	private renderScope: Component | null = null;
	private renderSeq = 0;
	private shownKey = "";
	private session: EditSession | null = null;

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
		if (!spec.file || !spec.title) {
			this.showProblem("A section embed needs a “file:” line and a “heading:” line.");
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
		const found = findEmbedSection(text.split(/\r?\n/), spec);
		if (!found) {
			this.showProblem(`“${spec.title}” isn't a heading in ${file.basename}.`);
			return;
		}
		const key = embedKey(file.path, found.level, spec.title, spec.nth);
		if (spec.chain.includes(key)) {
			this.showProblem(`“${spec.title}” is embedded inside itself.`);
			return;
		}
		if (spec.chain.length >= EMBED_MAX_DEPTH) {
			this.showProblem("Embeds are nested too deeply to show this one.");
			return;
		}
		const { section, level } = found;
		this.section = section;
		this.level = level;
		const saved = this.plugin.settings.perFile?.[file.path]?.colors?.[section.headingRaw];
		const color = saved && CARD_COLORS.some(([name]) => name === saved) ? saved : "";
		const shown = [file.path, section.raw, color].join("\u0000");
		if (!force && shown === this.shownKey && this.root?.isConnected) return;

		const card = spec.style === "card";
		const root = createDiv({ cls: `sfsc-embed is-${spec.style}` });
		if (card && color) root.setAttr("data-sfsc-color", color);
		const scope = new Component();
		this.addChild(scope);
		if (spec.showTitle) {
			if (card) {
				const header = root.createDiv({ cls: "sfsc-embed-header" });
				header.createDiv({ cls: "sfsc-embed-title", text: section.title || "(untitled)" });
				header.createDiv({ cls: "sfsc-embed-source", text: file.basename });
			} else {
				const heading = root.createDiv({ cls: "sfsc-embed-heading" });
				await MarkdownRenderer.render(this.app, section.headingRaw, heading, file.path, scope);
			}
		}
		const body = root.createDiv({ cls: "sfsc-embed-body" });
		if (section.body.trim()) {
			const markdown = markNestedEmbeds(section.body, [...spec.chain, key]);
			await MarkdownRenderer.render(this.app, bodyForRender(markdown), body, file.path, scope);
		} else {
			body.createDiv({ cls: "sfsc-embed-empty", text: "Nothing in this section yet." });
		}
		if (seq !== this.renderSeq || this.session) {
			this.removeChild(scope);
			return;
		}
		this.wire(root, body);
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
		this.section = null;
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

	private wire(root: HTMLElement, body: HTMLElement): void {
		const mine = (evt: Event): HTMLElement | null => {
			const target = evt.target instanceof HTMLElement ? evt.target : null;
			return target && target.closest(".sfsc-embed") === root ? target : null;
		};
		root.addEventListener("click", (evt) => {
			const target = mine(evt);
			if (!target || root.hasClass("is-editing")) return;
			const box = target.closest<HTMLInputElement>(TASK_BOX);
			if (box && body.contains(box)) {
				// The box is this embed's to answer: Obsidian's own handler would look for
				// the task in the note being read, where the line isn't.
				evt.preventDefault();
				evt.stopPropagation();
				void this.toggleTask(body, box);
				return;
			}
			if (target.closest(OWN_CLICK)) return;
			// A drag that selected text was a selection, not a click.
			const selection = root.win.getSelection();
			if (selection && !selection.isCollapsed && root.contains(selection.anchorNode)) return;
			evt.preventDefault();
			evt.stopPropagation();
			this.openMenu(evt);
		});
		root.addEventListener("contextmenu", (evt) => {
			const target = mine(evt);
			if (!target || root.hasClass("is-editing")) return;
			if (target.closest("a")) return; // links keep their own menu
			evt.preventDefault();
			evt.stopPropagation();
			this.openMenu(evt);
		});
	}

	/** The boxes that stand for this section's task lines, in line order — not those of
	 * a quoted task, an embedded note, or an embed nested in this one. */
	private taskBoxes(body: HTMLElement): HTMLInputElement[] {
		return Array.from(body.querySelectorAll<HTMLInputElement>(TASK_BOX)).filter(
			(box) => !box.closest(".internal-embed, blockquote") && box.closest(".sfsc-embed") === this.root,
		);
	}

	private async toggleTask(body: HTMLElement, box: HTMLInputElement): Promise<void> {
		const file = this.file;
		const section = this.section;
		if (!file || !section) return;
		const nth = this.taskBoxes(body).indexOf(box);
		if (nth < 0) return;
		const settings = this.plugin.settings;
		// Tasks' own toggle knows recurrence and its done-date settings; ours is the fallback.
		const api = settings.tasksToggle ? this.plugin.tasksApi() : null;
		const checked = api
			? await toggleTaskWithTasksApi(this.app, file, this.level, section, nth, api)
			: await toggleTaskInFile(this.app, file, this.level, section, nth, mo().format("YYYY-MM-DD"), settings.taskDoneDate);
		if (checked === null) new Notice("Couldn't find that task in the note — reloading.");
		await this.render(true);
	}

	private openMenu(evt: MouseEvent): void {
		const file = this.file;
		const section = this.section;
		if (!file || !section) return;
		const menu = new Menu();
		menu.addItem((item) => item.setTitle("Edit").setIcon("pencil").onClick(() => this.startEditing()));
		menu.addItem((item) => item.setTitle("Quick add…").setIcon("plus").onClick(() => this.quickAdd()));
		menu.addItem((item) => item.setTitle("Rename heading…").setIcon("text-cursor-input").onClick(() => this.promptRename()));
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
				.setIcon("layout-grid")
				.onClick(() => void this.plugin.openCardsView(file.path, section.headingRaw)),
		);
		menu.addItem((item) =>
			item
				.setTitle("Open in the note")
				.setIcon("external-link")
				.onClick(() => void this.plugin.revealSection(file, section.headingLine)),
		);
		if (!this.nested) {
			menu.addSeparator();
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
			this.addBlockItems(menu);
		}
		menu.showAtMouseEvent(evt);
	}

	/** The items that act on the block itself, offered even when its section is missing. */
	private addBlockItems(menu: Menu): void {
		menu.addItem((item) => item.setTitle("Embed a different section…").setIcon("replace").onClick(() => this.chooseSection()));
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

	private quickAdd(): void {
		const file = this.file;
		const section = this.section;
		if (!file || !section) return;
		const { flipEnabled, flipMarker } = this.plugin.settings;
		const marker = flipEnabled ? flipMarker : "";
		const hasBack = !!marker && flipMarkerLine(section.body.split("\n"), marker) >= 0;
		new QuickAddModal(this.plugin, section.title || "(untitled)", hasBack, async (text, where) => {
			const ok = await quickAddToSection(this.app, file, this.level, section, text, where, marker);
			if (!ok) new Notice("Couldn't find that section — the note changed on disk.");
			await this.render(true);
		}).open();
	}

	private promptRename(): void {
		const file = this.file;
		const section = this.section;
		const level = this.level;
		if (!file || !section) return;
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
			})();
		}).open();
	}

	/** Swap the rendered text for an editor holding the section's body; the heading stays
	 * above it, as it does on a card. */
	private startEditing(): void {
		const file = this.file;
		const level = this.level;
		const root = this.root;
		const section = this.section;
		if (!file || !section || !root || this.session) return;
		const bodyEl = root.querySelector<HTMLElement>(":scope > .sfsc-embed-body");
		if (!bodyEl) return;
		const title = section.title || "(untitled)";
		root.addClass("is-editing");
		if (this.renderScope) this.removeChild(this.renderScope);
		this.renderScope = null;
		bodyEl.empty();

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
