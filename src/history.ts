// Undo and redo for the cards' writes to a note. Every card operation goes through
// processNote, which reports the note's text before and after to a recorder; the
// plugin keeps a NoteHistory of those changes, per note. An undo puts the "before"
// text back only while the note still reads exactly as the change left it — an edit
// from elsewhere in between (the editor, another plugin, sync) makes it refuse.

import { App, TFile } from "obsidian";

/** Called after a write that changed a note, with its text before and after. */
export type NoteRecorder = (file: TFile, before: string, after: string, label: string, key?: string) => void;

let recorder: NoteRecorder | null = null;

/** Install (or with null, remove) the recorder every processNote write reports to. */
export function setNoteRecorder(next: NoteRecorder | null): void {
	recorder = next;
}

/**
 * app.vault.process, reporting the change to the recorder under `label` (what the
 * Undo item says: "Undo Move card"). Writes with the same `key` a moment apart — the
 * saves of one card edit — merge into one undo step. A write that changes nothing
 * isn't recorded.
 */
export async function processNote(app: App, file: TFile, label: string, fn: (data: string) => string, key?: string): Promise<string> {
	let before: string | null = null;
	let after = "";
	const out = await app.vault.process(file, (data) => {
		before = data;
		after = fn(data);
		return after;
	});
	if (recorder && before !== null && before !== after) recorder(file, before, after, label, key);
	return out;
}

export interface NoteChange {
	label: string;
	/** A note-text change: the note's text. A view change: the note's remembered view
	 * (its per-note settings) as JSON. */
	before: string;
	after: string;
	/** "view": a change to how the note shows as cards — layout, level, colors, pins,
	 * placements — not to its text. Unset: a change to the note's text. */
	kind?: "view";
	/** Changes that were one action — a card renamed and its color re-keyed with it —
	 * share a group, and are undone and redone together. */
	group?: number;
	key?: string;
	/** When it was recorded (ms), for merging a key's writes. */
	at: number;
}

/** How long apart two writes with the same key can be and still merge. */
export const MERGE_WINDOW_MS = 60_000;

/** The same for view changes: a slider dragged or a zoom stepped is one change, but
 * two deliberate clicks a moment apart are two. */
export const VIEW_MERGE_WINDOW_MS = 800;

/** A text change and a view change this close together were one action. */
export const LINK_WINDOW_MS = 500;

/** Per-note undo and redo stacks, bounded in steps and in total text kept. */
export class NoteHistory {
	private undos = new Map<string, NoteChange[]>();
	private redos = new Map<string, NoteChange[]>();

	constructor(
		readonly maxSteps = 30,
		readonly maxChars = 20_000_000,
	) {}

	private groups = 0;

	record(path: string, before: string, after: string, label: string, key?: string, now = Date.now()): void {
		this.push(path, before, after, label, key, now, undefined);
	}

	/** Record a change to the note's remembered view: `before` and `after` are its
	 * per-note settings as JSON. Stacked with the note's text changes, in order. */
	recordView(path: string, before: string, after: string, label: string, key?: string, now = Date.now()): void {
		this.push(path, before, after, label, key, now, "view");
	}

	private push(path: string, before: string, after: string, label: string, key: string | undefined, now: number, kind: "view" | undefined): void {
		const stack = this.undos.get(path) ?? [];
		const top = stack[stack.length - 1];
		const window = kind === "view" ? VIEW_MERGE_WINDOW_MS : MERGE_WINDOW_MS;
		if (key && top && top.kind === kind && top.key === key && top.after === before && now - top.at < window) {
			top.after = after;
			top.at = now;
			if (top.after === top.before) stack.pop();
		} else {
			// A text change and a view change a moment apart are one action's two halves.
			let group: number | undefined;
			if (top && top.kind !== kind && now - top.at < LINK_WINDOW_MS) group = top.group ??= ++this.groups;
			stack.push({ label, before, after, key, at: now, kind, group });
		}
		this.undos.set(path, stack);
		this.redos.delete(path);
		this.trim(path);
	}

	/** The change the next undo would reverse, if any. */
	peekUndo(path: string): NoteChange | null {
		const s = this.undos.get(path);
		return s?.length ? s[s.length - 1] : null;
	}

	/** The change the next redo would repeat, if any. */
	peekRedo(path: string): NoteChange | null {
		const s = this.redos.get(path);
		return s?.length ? s[s.length - 1] : null;
	}

	/**
	 * Step back: given the note's current text, the text to write instead — or
	 * "changed" when the note no longer reads as the last change left it (the stacks
	 * for it are dropped: nothing older can be undone safely), or null with nothing to undo.
	 */
	undo(path: string, current: string): { change: NoteChange; text: string } | "changed" | null {
		return this.step(path, current, this.undos, this.redos, "after", "before");
	}

	/** Step forward again; the mirror of undo. */
	redo(path: string, current: string): { change: NoteChange; text: string } | "changed" | null {
		return this.step(path, current, this.redos, this.undos, "before", "after");
	}

	/** Keep a renamed note's history. */
	rename(from: string, to: string): void {
		for (const map of [this.undos, this.redos]) {
			const s = map.get(from);
			if (!s) continue;
			map.delete(from);
			map.set(to, s);
		}
	}

	forget(path: string): void {
		this.undos.delete(path);
		this.redos.delete(path);
	}

	private step(
		path: string,
		current: string,
		from: Map<string, NoteChange[]>,
		to: Map<string, NoteChange[]>,
		expect: "before" | "after",
		write: "before" | "after",
	): { change: NoteChange; text: string } | "changed" | null {
		const stack = from.get(path);
		const change = stack?.[stack.length - 1];
		if (!stack || !change) return null;
		if (current !== change[expect]) {
			this.forget(path);
			return "changed";
		}
		stack.pop();
		const other = to.get(path) ?? [];
		other.push({ ...change, key: undefined });
		to.set(path, other);
		return { change, text: change[write] };
	}

	/** Drop the oldest steps past the limits (the newest always stays). */
	private trim(path: string): void {
		const stack = this.undos.get(path);
		if (!stack) return;
		while (stack.length > this.maxSteps) stack.shift();
		let total = 0;
		for (const map of [this.undos, this.redos]) for (const s of map.values()) for (const c of s) total += c.before.length + c.after.length;
		while (total > this.maxChars && stack.length > 1) {
			const old = stack.shift();
			if (old) total -= old.before.length + old.after.length;
		}
	}
}

/** The top-level settings that differ between two of a note's remembered views (JSON). */
export function changedViewKeys(before: string, after: string): string[] {
	const a = (JSON.parse(before) ?? {}) as Record<string, unknown>;
	const b = (JSON.parse(after) ?? {}) as Record<string, unknown>;
	return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key])).sort();
}

/** What the Undo item calls a view change, from the settings it touched. */
const VIEW_LABELS: [RegExp, string][] = [
	[/^layout$/, "Layout change"],
	[/^calendarRange$/, "Calendar range change"],
	[/^headingLevel$|^levels$/, "Card level change"],
	[/^sortOrder$/, "Sort order change"],
	[/^(hierarchy|sections)$/, "View mode change"],
	[/^(starredOnly|taskFilter|hideFutureDates|hidePastDates)$/, "Filter change"],
	[/^groupBy$/, "Grouping change"],
	[/^sectionsReversed$/, "Divider order change"],
	[/^collapsedDividers$/, "Divider fold"],
	[/^(customGrid|imagesGrid|linksGrid|planner)$/, "Card placement"],
	[/^(savedLayouts|activeSavedLayout)$/, "Saved layout change"],
	[/Zoom$/, "Zoom change"],
	[/^treeFull$/, "Full text change"],
	[/^pinned$/, "Pin change"],
	[/^colors$/, "Color change"],
	[/^tabColor$/, "Tab color change"],
	[/^flipped$/, "Card flip"],
	[/^collapsed$/, "Collapse change"],
	[/^background/, "Background change"],
	[/^hiddenLayouts$/, "Layout list change"],
	[/^calendarFeed$/, "Calendar feed change"],
];

export function viewChangeLabel(keys: string[]): string {
	for (const [pattern, label] of VIEW_LABELS) if (keys.some((key) => pattern.test(key))) return label;
	return "View change";
}
