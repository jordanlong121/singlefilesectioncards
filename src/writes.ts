// Every write to the note: sections, blocks, and ranges, re-located and verified at write time.

import { App, Notice, TFile } from "obsidian";
import { processNote } from "./history";
import { Placement } from "./settings";
import {
	Section,
	HEADING_RE,
	TitleKey,
	parseSections,
	parseAncestorHeadings,
	bodyStartLine,
	insertionLine,
	insertionLineAmong,
	detectDirection,
	collator,
	locateSection,
	locateCard,
} from "./sections";
import {
	TOP_ITEM_RE,
	sectionBlocks,
	movableBlocks,
	toggleStarInLine,
	flipMarkerLine,
	moveBlockBetween,
	removeBlock,
	trimTrailingBlankLines,
} from "./blocks";
import { plannerCards } from "./planner";
import { mergeFeedLines } from "./icalfeed";
import { demoteSection, nestBoundaries, nestInsertLine, spliceSection, textBoundaries } from "./nesting";
import { LinkEdit, applyLinkEdits } from "./headinglinks";

/** Delete a block at write time, re-locating the section and verifying the block's text. */
export async function deleteBlockInFile(
	app: App,
	file: TFile,
	level: number,
	from: Section,
	blockIndex: number,
	expectedBlockText: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Delete line", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, from);
		if (!target) {
			ok = false;
			return data;
		}
		const body = lines.slice(bodyStartLine(target), target.endLine);
		const block = movableBlocks(body)[blockIndex];
		if (!block || body.slice(block.start, block.end).join("\n") !== expectedBlockText) {
			ok = false; // the block moved or changed since the menu opened — refuse
			return data;
		}
		const result = removeBlock(lines, target, blockIndex);
		return result ? result.join(eol) : data;
	});

	return ok;
}

/** Move a block at write time, re-locating both sections and verifying the block's text. */
export async function moveBlockInFile(
	app: App,
	file: TFile,
	level: number,
	moved: Section,
	blockIndex: number,
	expectedBlockText: string,
	targetSection: Section,
	anchorIndex: number | "start" | null,
	anchorSide: "before" | "after" = "before",
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Move line", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const from = locateCard(lines, level, moved);
		const to = locateCard(lines, level, targetSection);
		if (!from || !to) {
			ok = false;
			return data;
		}
		const body = lines.slice(bodyStartLine(from), from.endLine);
		const block = movableBlocks(body)[blockIndex];
		if (!block || body.slice(block.start, block.end).join("\n") !== expectedBlockText) {
			ok = false; // the block moved or changed since the drag started — refuse
			return data;
		}
		const result = moveBlockBetween(lines, from, blockIndex, to, anchorIndex, anchorSide);
		return result ? result.join(eol) : data;
	});

	return ok;
}

/** Star or unstar a block at write time, re-locating the section and verifying the
 * block's text the same way delete and move do. */
export async function toggleStarInFile(
	app: App,
	file: TFile,
	level: number,
	from: Section,
	blockIndex: number,
	expectedBlockText: string,
	emoji: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Star line", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, from);
		if (!target) {
			ok = false;
			return data;
		}
		const bodyStart = bodyStartLine(target);
		const body = lines.slice(bodyStart, target.endLine);
		const block = movableBlocks(body)[blockIndex];
		if (!block || body.slice(block.start, block.end).join("\n") !== expectedBlockText) {
			ok = false; // the block moved or changed since the menu opened — refuse
			return data;
		}
		lines[bodyStart + block.start] = toggleStarInLine(lines[bodyStart + block.start], emoji);
		return lines.join(eol);
	});

	return ok;
}

/** The folder a vault path sits in — "" for a note at the vault root, which has no "/".
 * (Slicing to the last "/" there would keep all but the last character: a note's own
 * name, minus its "d", once became a folder that way.) */
export function folderOfPath(path: string): string {
	const slash = path.lastIndexOf("/");
	return slash > 0 ? path.slice(0, slash) : "";
}

/** A note's folder prefix ("Senstar/" or "" at the vault root), for sibling paths. */
export function noteFolderOf(file: TFile): string {
	return file.parent && file.parent.path !== "/" ? `${file.parent.path}/` : "";
}

/**
 * [start, end) covering a section plus the blank separator lines that followed it, so
 * deleting a card doesn't leave doubled blank lines between its neighbours.
 */
export function sectionDeleteRange(lines: string[], target: Section): [number, number] {
	let end = target.endLine;
	while (end < lines.length && lines[end].trim() === "") end++;
	return [target.startLine, end];
}

/**
 * Move the section at fromIndex so it sits before the section at toBeforeIndex
 * (toBeforeIndex === sections.length means the end of the file). The moved chunk keeps
 * its own lines byte-for-byte; blank separators are added or dropped only at the seams.
 * Returns null for out-of-range indices or a move that changes nothing.
 *
 * `after` says the slot was named by the section above it (a drop on that card's far
 * side): the chunk then lands right where that section ends, not at the next section's
 * heading. The two differ when a heading above the card level sits between them — a
 * card dropped after a chapter's last scene stays in that chapter, instead of
 * crossing the next chapter's heading.
 */
export function moveSection(
	lines: string[],
	level: number,
	fromIndex: number,
	toBeforeIndex: number,
	after = false,
): string[] | null {
	const sections = parseSections(lines, level);
	if (fromIndex < 0 || fromIndex >= sections.length) return null;
	if (toBeforeIndex < 0 || toBeforeIndex > sections.length) return null;

	const insertLine =
		after && toBeforeIndex > 0
			? sectionDeleteRange(lines, sections[toBeforeIndex - 1])[1]
			: toBeforeIndex === sections.length
				? lines.length
				: sections[toBeforeIndex].startLine;
	return moveSectionToLine(lines, sections[fromIndex], insertLine);
}

/**
 * Move a section to the end of what an ancestor heading (one above the card level)
 * holds directly: just above the next heading above the card level, or the note's
 * end. That is where a card dropped on a heading's divider bar goes — the only way
 * into a heading that has no cards yet to drop beside. Null when it is already there.
 */
export function moveSectionUnderHeading(lines: string[], level: number, fromIndex: number, headingLine: number): string[] | null {
	const sections = parseSections(lines, level);
	if (fromIndex < 0 || fromIndex >= sections.length) return null;
	const next = parseAncestorHeadings(lines, level).find((a) => a.line > headingLine);
	return moveSectionToLine(lines, sections[fromIndex], next ? next.line : lines.length);
}

/** The move itself: `section`'s lines, cut out and put back so they start at what is
 * now line `insertLine`. Null when that is where they already are. */
function moveSectionToLine(lines: string[], section: Section, insertLine: number): string[] | null {
	const [start, end] = sectionDeleteRange(lines, section);
	return moveRangeToLine(lines, start, end, insertLine);
}

/** Cut lines [start, end) and put them back so they start at what is now line
 * `insertLine`, with one blank line at each seam. Null when they are already there. */
function moveRangeToLine(lines: string[], start: number, end: number, insertLine: number): string[] | null {
	// Reordering must not change how the file ends (e.g. its trailing newline).
	let tailBlanks = 0;
	while (tailBlanks < lines.length && lines[lines.length - 1 - tailBlanks].trim() === "") tailBlanks++;

	const chunk = lines.slice(start, end);
	// Already there. Judged by lines, not indices: a card can be its neighbour's
	// successor and still have a higher heading between them to cross.
	if (insertLine >= start && insertLine <= end) return null;
	const rest = lines.slice(0, start).concat(lines.slice(end));
	const target = Math.min(insertLine > start ? insertLine - (end - start) : insertLine, rest.length);

	// Blank separators exist at both seams of the new position...
	if (chunk.length && chunk[chunk.length - 1].trim() !== "") chunk.push("");
	if (target > 0 && rest[target - 1].trim() !== "") chunk.unshift("");
	rest.splice(target, 0, ...chunk);

	// ...and the file's tail is normalised back to what it was.
	while (rest.length && rest[rest.length - 1].trim() === "") rest.pop();
	for (let i = 0; i < tailBlanks; i++) rest.push("");
	return rest;
}

/** Reorder at write time, re-locating both sections like every other write. */
export async function moveSectionInFile(
	app: App,
	file: TFile,
	level: number,
	moved: Section,
	targetSection: Section,
	before: boolean,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Move card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const sections = parseSections(lines, level);
		const from = locateSection(sections, moved);
		const to = locateSection(sections, targetSection);
		if (!from || !to) {
			ok = false;
			return data;
		}
		const result = moveSection(lines, level, from.index, to.index + (before ? 0 : 1), !before);
		return result ? result.join(eol) : data; // null = no-op move, not an error
	});

	return ok;
}

/**
 * Merge one section into another: `from`'s body lines land at the bottom of `into`'s
 * body (like a Quick Add), and `from`'s section — heading included — is removed.
 * Both sections must come from a fresh parse of `lines`.
 */
export function mergeSections(lines: string[], from: Section, into: Section): string[] {
	// Merging must not change how the file ends (e.g. its trailing newline).
	let tailBlanks = 0;
	while (tailBlanks < lines.length && lines[lines.length - 1 - tailBlanks].trim() === "") tailBlanks++;

	const body = lines.slice(bodyStartLine(from), from.endLine);
	while (body.length && body[body.length - 1].trim() === "") body.pop();
	const [delStart, delEnd] = sectionDeleteRange(lines, from);
	const out = lines.slice(0, delStart).concat(lines.slice(delEnd));
	// into.endLine excludes the blank separator; shift it when `from` sat above it.
	const at = delEnd <= into.endLine ? into.endLine - (delEnd - delStart) : into.endLine;
	out.splice(at, 0, ...body);

	while (out.length && out[out.length - 1].trim() === "") out.pop();
	for (let i = 0; i < tailBlanks; i++) out.push("");
	return out;
}

/** Calendar merge at write time, re-locating both sections like every other write. */
export async function mergeSectionsInFile(
	app: App,
	file: TFile,
	level: number,
	fromOriginal: Section,
	intoOriginal: Section,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Merge cards", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const from = locateCard(lines, level, fromOriginal);
		const into = locateCard(lines, level, intoOriginal);
		if (!from || !into || from.unfiled || into.unfiled || from.startLine === into.startLine) {
			ok = false;
			return data;
		}
		return mergeSections(lines, from, into).join(eol);
	});

	return ok;
}

/** Rewrite a card's heading line (a rename, or a Calendar day move); the body stays
 * byte-for-byte but for `linkEdits` — the note's own links to the heading, rewritten in
 * the same write so a rename is one undo step. They change no line count, so the card
 * located before them is still where it was. */
export async function retitleSectionInFile(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	newHeading: string,
	linkEdits: LinkEdit[] = [],
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Rename card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const target = locateCard(data.split(/\r?\n/), level, original);
		if (!target || target.unfiled) {
			ok = false;
			return data;
		}
		const out = applyLinkEdits(data, linkEdits).text.split(/\r?\n/);
		out[target.startLine] = newHeading;
		return out.join(eol);
	});

	return ok;
}

/** Where Quick Add drops its text within the section body. The "back-" pair targets
 * the text below the card's back-side marker (Card Flip); without one they act on the
 * whole body like their front counterparts. */
export type QuickAddPlacement = "top" | "bottom" | "back-top" | "back-bottom";

/**
 * Insert text lines into a section's body: "top" goes right under the heading, "bottom"
 * right after the last content line (before the blank separator, which endLine excludes).
 * With a back-side `marker` present in the body, "bottom" stops above the marker (and
 * the blank gap before it), "back-top" lands right under the marker, and "back-bottom"
 * at the section's end.
 */
export function insertIntoSection(
	lines: string[],
	section: Section,
	text: string,
	where: QuickAddPlacement,
	marker = "",
): string[] {
	const insert = text.replace(/\s+$/, "").split(/\r?\n/);
	const bodyStart = bodyStartLine(section);
	const body = lines.slice(bodyStart, section.endLine);
	const m = marker ? flipMarkerLine(body, marker) : -1;
	let at: number;
	if (m < 0) {
		at = where === "top" || where === "back-top" ? bodyStart : section.endLine;
	} else if (where === "top") {
		at = bodyStart;
	} else if (where === "bottom") {
		let end = m;
		while (end > 0 && body[end - 1].trim() === "") end--;
		at = bodyStart + end;
	} else if (where === "back-top") {
		at = bodyStart + m + 1;
	} else {
		at = section.endLine;
	}
	const out = lines.slice();
	out.splice(at, 0, ...insert);
	return out;
}

/** Quick Add's write: re-locates the section at write time like every other write. */
export async function quickAddToSection(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	text: string,
	where: QuickAddPlacement,
	marker = "",
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Add line", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, original);
		if (!target) {
			ok = false;
			return data;
		}
		return insertIntoSection(lines, target, text, where, marker).join(eol);
	});

	return ok;
}

/**
 * Insert text right after a movable block. Paragraph content gets blank-line separation
 * from non-blank neighbours — the same padding a block move applies — so a pasted
 * paragraph doesn't merge into the block above or the paragraph below.
 */
export function insertAfterBlock(lines: string[], section: Section, blockIndex: number, text: string): string[] | null {
	const bodyStart = bodyStartLine(section);
	const body = lines.slice(bodyStart, section.endLine);
	const block = movableBlocks(body)[blockIndex];
	if (!block) return null;
	const ins = text.replace(/\s+$/, "").split(/\r?\n/);
	const kinds = sectionBlocks(ins);
	const at = bodyStart + block.end;
	const out = lines.slice();
	if (kinds[0]?.kind === "paragraph" && at > 0 && out[at - 1].trim() !== "") ins.unshift("");
	if (kinds[kinds.length - 1]?.kind === "paragraph" && at < out.length && out[at].trim() !== "") ins.push("");
	out.splice(at, 0, ...ins);
	return out;
}

/** Paste at a section's end: like Quick Add's bottom insert, but a pasted paragraph
 * gets a blank line above it so it doesn't merge into the last line of the body. */
export async function pasteAtSectionEnd(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	text: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Paste", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, original);
		if (!target) {
			ok = false;
			return data;
		}
		const ins = text.replace(/\s+$/, "").split(/\r?\n/);
		const at = target.endLine;
		if (sectionBlocks(ins)[0]?.kind === "paragraph" && at > 0 && lines[at - 1].trim() !== "") ins.unshift("");
		const out = lines.slice();
		out.splice(at, 0, ...ins);
		return out.join(eol);
	});

	return ok;
}

/**
 * Paste above a section's first sub-heading — into the Day Planner's loose card — so
 * new body text doesn't fall under the last subcard; at the section's end when it has
 * no sub-headings. Paragraph content gets a blank line from a non-blank line above,
 * and the sub-heading keeps a blank line before it.
 */
export async function pasteAboveSubheadings(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	text: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Paste", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, original);
		if (!target) {
			ok = false;
			return data;
		}
		const bodyStart = bodyStartLine(target);
		const body = lines.slice(bodyStart, target.endLine);
		const firstSub = plannerCards(body).find((c) => c.kind === "sub");
		const ins = text.replace(/\s+$/, "").split(/\r?\n/);
		let at: number;
		if (firstSub) {
			// Above the heading, closing up the blank lines that separate it from the loose
			// text, then restoring one below what's inserted.
			let end = firstSub.start;
			while (end > 0 && body[end - 1].trim() === "") end--;
			at = bodyStart + end;
			ins.push("");
		} else {
			at = target.endLine;
		}
		if (sectionBlocks(ins)[0]?.kind === "paragraph" && at > 0 && lines[at - 1].trim() !== "") ins.unshift("");
		const out = lines.slice();
		out.splice(at, 0, ...ins);
		return out.join(eol);
	});

	return ok;
}

/** Replace one movable block's lines at write time, re-locating the section and
 * verifying the block's text the same way delete and move do. */
export async function replaceBlockInFile(
	app: App,
	file: TFile,
	level: number,
	from: Section,
	blockIndex: number,
	expectedBlockText: string,
	newText: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Edit line", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, from);
		if (!target) {
			ok = false;
			return data;
		}
		const bodyStart = bodyStartLine(target);
		const body = lines.slice(bodyStart, target.endLine);
		const block = movableBlocks(body)[blockIndex];
		if (!block || body.slice(block.start, block.end).join("\n") !== expectedBlockText) {
			ok = false; // the block moved or changed since the menu opened — refuse
			return data;
		}
		lines.splice(bodyStart + block.start, block.end - block.start, ...newText.replace(/\s+$/, "").split(/\r?\n/));
		return lines.join(eol);
	});

	return ok;
}

/**
 * Day Planner: move a run of a section's body lines — a sub-heading with what's under
 * it, or a lone line — to `insertAt` (a body line of `to`, which may be the same
 * section), verifying the run's text first. A drop back inside its own range is a
 * no-op. Blank lines are added at the seams where the join would otherwise merge
 * prose into a neighbour or butt a heading against the line above.
 */
export async function moveRangeInFile(
	app: App,
	file: TFile,
	level: number,
	from: Section,
	start: number,
	end: number,
	expectedText: string,
	to: Section,
	insertAt: number,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Move lines", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const fromT = locateCard(lines, level, from);
		const toT = from.startLine === to.startLine ? fromT : locateCard(lines, level, to);
		if (!fromT || !toT) {
			ok = false;
			return data;
		}
		const fromStart = bodyStartLine(fromT);
		if (lines.slice(fromStart + start, fromStart + end).join("\n") !== expectedText) {
			ok = false; // the run moved or changed since the drag started — refuse
			return data;
		}
		const absStart = fromStart + start;
		const absEnd = fromStart + end;
		const toStart = bodyStartLine(toT);
		const absAt = toStart + Math.max(0, Math.min(insertAt, toT.endLine - toStart));
		if (fromT === toT && absAt >= absStart && absAt <= absEnd) return data;

		const run = lines.slice(absStart, absEnd);
		const out = lines.slice(0, absStart).concat(lines.slice(absEnd));
		const at = absAt > absStart ? absAt - run.length : absAt;
		const prose = (line: string | undefined) =>
			line !== undefined && line.trim() !== "" && !TOP_ITEM_RE.test(line) && !HEADING_RE.test(line);
		const first = run[0];
		const last = run[run.length - 1];
		if (at > 0 && out[at - 1].trim() !== "" && (prose(first) || HEADING_RE.test(first) || prose(out[at - 1]))) run.unshift("");
		if (last !== undefined && last.trim() !== "" && at < out.length && out[at].trim() !== "") run.push("");
		out.splice(at, 0, ...run);
		return out.join(eol);
	});

	return ok;
}

/** Day Planner: rewrite a run of a section's body lines (a subcard's text), verifying
 * the run first the way the block writers do. */
export async function replaceRangeInFile(
	app: App,
	file: TFile,
	level: number,
	from: Section,
	start: number,
	end: number,
	expectedText: string,
	newText: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Edit lines", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, from);
		if (!target) {
			ok = false;
			return data;
		}
		const bodyStart = bodyStartLine(target);
		if (lines.slice(bodyStart + start, bodyStart + end).join("\n") !== expectedText) {
			ok = false;
			return data;
		}
		lines.splice(bodyStart + start, end - start, ...newText.replace(/\s+$/, "").split(/\r?\n/));
		return lines.join(eol);
	});

	return ok;
}

/**
 * Delete a body-relative line range of a card — a Day Planner subcard, heading and all —
 * after checking the text there is still what the view showed. A blank line the range
 * leaves doubled (one above it, one below) is dropped so the neighbours don't drift apart.
 */
export async function deleteRangeInFile(
	app: App,
	file: TFile,
	level: number,
	from: Section,
	start: number,
	end: number,
	expectedText: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Delete lines", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, from);
		if (!target) {
			ok = false;
			return data;
		}
		const at = bodyStartLine(target) + start;
		if (lines.slice(at, at + end - start).join("\n") !== expectedText) {
			ok = false;
			return data;
		}
		lines.splice(at, end - start);
		if (at > 0 && at < lines.length && lines[at - 1].trim() === "" && lines[at].trim() === "") lines.splice(at, 1);
		return lines.join(eol);
	});

	return ok;
}

/** Insert text right after a given movable block, verifying the block's text first. */
export async function insertAfterBlockInFile(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	blockIndex: number,
	expectedBlockText: string,
	text: string,
): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Add line", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, original);
		if (!target) {
			ok = false;
			return data;
		}
		const body = lines.slice(bodyStartLine(target), target.endLine);
		const block = movableBlocks(body)[blockIndex];
		if (!block || body.slice(block.start, block.end).join("\n") !== expectedBlockText) {
			ok = false;
			return data;
		}
		const result = insertAfterBlock(lines, target, blockIndex, text);
		return result ? result.join(eol) : data;
	});

	return ok;
}

/** Remove a section from the file, re-locating it at write time like every other write. */
export async function deleteSection(app: App, file: TFile, level: number, original: Section): Promise<boolean> {
	let ok = true;

	await processNote(app, file, "Delete card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, original);
		if (!target) {
			ok = false;
			return data;
		}
		const [start, end] = sectionDeleteRange(lines, target);
		lines.splice(start, end - start);
		return lines.join(eol);
	});

	return ok;
}

/** Delete several sections in one write; each is re-located by content before its splice. */
export async function deleteSectionsInFile(app: App, file: TFile, level: number, targets: Section[]): Promise<number> {
	let removed = 0;
	await processNote(app, file, "Delete cards", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		for (const original of targets) {
			const target = locateCard(lines, level, original);
			if (!target) continue;
			const [start, end] = sectionDeleteRange(lines, target);
			lines.splice(start, end - start);
			removed++;
		}
		return lines.join(eol);
	});
	return removed;
}

/**
 * Move a heading above the card level — with everything under it, down to the next
 * heading of its own rank or higher — to sit before or after the heading at `toLine`:
 * a divider bar dragged onto another. "After" means past that heading's direct cards,
 * in front of the next heading above the card level. The landing spot then slides
 * forward past any deeper headings, so a moved chapter never lands inside another
 * chapter and adopts its sub-headings. Null for a move that changes nothing, or one
 * into the moved range itself.
 */
export function moveHeadingRange(lines: string[], cardLevel: number, fromLine: number, toLine: number, before: boolean): string[] | null {
	const all = parseAncestorHeadings(lines, 7);
	const source = all.find((h) => h.line === fromLine);
	if (!source || source.level >= cardLevel) return null;
	const closer = all.find((h) => h.line > fromLine && h.level <= source.level);
	const end = closer ? closer.line : lines.length;
	const above = all.filter((h) => h.level < cardLevel);
	const target = above.find((h) => h.line === toLine);
	if (!target) return null;
	const landing = above.find((h) => (before ? h.line >= toLine : h.line > toLine) && h.level <= source.level && (h.line < fromLine || h.line >= end));
	return moveRangeToLine(lines, fromLine, end, landing ? landing.line : lines.length);
}

/** The heading a divider bar stands for, found again in the note as it is now: by its
 * line when the text there still matches, else the first heading with that text. */
function locateAncestor(lines: string[], level: number, heading: { raw: string; line: number }) {
	const same = parseAncestorHeadings(lines, level).filter((h) => h.raw === heading.raw);
	return same.find((h) => h.line === heading.line) ?? same[0];
}

/** A divider bar dragged onto another, at write time. */
export async function moveHeadingInFile(
	app: App,
	file: TFile,
	level: number,
	from: { raw: string; line: number },
	to: { raw: string; line: number },
	before: boolean,
): Promise<boolean> {
	let ok = true;
	await processNote(app, file, "Move heading", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const source = locateAncestor(lines, level, from);
		const target = locateAncestor(lines, level, to);
		if (!source || !target) {
			ok = false;
			return data;
		}
		const result = moveHeadingRange(lines, level, source.line, target.line, before);
		return result ? result.join(eol) : data;
	});
	return ok;
}

/** A new card at the end of what an ancestor heading holds — a divider bar's "+". */
export async function insertSectionUnderHeading(
	app: App,
	file: TFile,
	headingRaw: string,
	heading: { raw: string; line: number },
	body?: string,
): Promise<{ ok: boolean; duplicate: boolean }> {
	const level = (/^#+/.exec(headingRaw)?.[0] ?? "###").length;
	const title = headingRaw.replace(/^#+\s*/, "").trim();
	const bodyLines = body?.trim() ? body.replace(/^(?:[ \t]*\r?\n)+/, "").replace(/\s+$/, "").split(/\r?\n/) : [];
	let ok = true;
	let duplicate = false;
	await processNote(app, file, "New card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateAncestor(lines, level, heading);
		if (!target) {
			ok = false;
			return data;
		}
		duplicate = parseSections(lines, level).some((s) => s.title === title);
		const next = parseAncestorHeadings(lines, level).find((h) => h.line > target.line);
		let at = next ? next.line : lines.length;
		// Above the blank lines that separate the heading's range from the next one.
		while (at > target.line + 1 && lines[at - 1].trim() === "") at--;
		const tail = at < lines.length && lines[at].trim() !== "" ? [""] : [];
		lines.splice(at, 0, ...blankBefore(lines, at), headingRaw, ...bodyLines, ...tail);
		return lines.join(eol);
	});
	return { ok, duplicate };
}

/**
 * Move sections, in their document order, to the end of the ancestor heading a
 * divider bar stands for — one write. The heading is found again at write time: by
 * its line when the text there still matches, else by its text.
 */
export async function moveSectionsUnderHeadingInFile(
	app: App,
	file: TFile,
	level: number,
	moved: Section[],
	heading: { raw: string; line: number },
): Promise<boolean> {
	let ok = true;
	await processNote(app, file, moved.length > 1 ? "Move cards" : "Move card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		let lines = data.split(/\r?\n/);
		// Which of the headings with this text: moving cards never reorders the headings
		// above them, so the ordinal holds from one move to the next.
		const same = (ls: string[]) => parseAncestorHeadings(ls, level).filter((h) => h.raw === heading.raw);
		const ordinal = Math.max(0, same(lines).findIndex((h) => h.line === heading.line));
		for (const m of [...moved].sort((x, y) => x.startLine - y.startLine)) {
			const target = same(lines)[ordinal];
			const from = locateSection(parseSections(lines, level), m);
			if (!from || !target) {
				ok = false;
				return data;
			}
			// Null: already the heading's last card. It stays; the others still move.
			const next = moveSectionUnderHeading(lines, level, from.index, target.line);
			if (next) lines = next;
		}
		return lines.join(eol);
	});
	return ok;
}

/**
 * Move several sections to sit, in their document order, before or after `target` —
 * one write. Placing before: each in order lands right before the target; after: each
 * in reverse order lands right after it, so the run keeps its order either way.
 */
export async function moveSectionsInFile(
	app: App,
	file: TFile,
	level: number,
	moved: Section[],
	target: Section,
	before: boolean,
): Promise<boolean> {
	let ok = true;
	await processNote(app, file, "Move cards", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		let lines = data.split(/\r?\n/);
		const order = [...moved].sort((a, b) => a.startLine - b.startLine);
		for (const m of before ? order : order.reverse()) {
			const sections = parseSections(lines, level);
			const from = locateSection(sections, m);
			const to = locateSection(sections, target);
			if (!from || !to || from === to) {
				ok = false;
				return data;
			}
			// Null means the card already sits where it's going (a selection with one
			// member in place), not a failure: it stays and the others still move.
			const next = moveSection(lines, level, sections.indexOf(from), sections.indexOf(to) + (before ? 0 : 1), !before);
			if (next) lines = next;
		}
		return lines.join(eol);
	});
	return ok;
}

/** The blank line a heading spliced in at `at` needs above it: one when the line
 * before isn't blank (a card's last body line, say), else none — so a card added at
 * the bottom doesn't butt against the card above. */
function blankBefore(lines: string[], at: number): string[] {
	return at > 0 && lines[at - 1].trim() !== "" ? [""] : [];
}

/** Insert a new section — empty, or with a template body — and return the heading level written. */
export async function insertSection(
	app: App,
	file: TFile,
	headingRaw: string,
	placement: Placement,
	body?: string,
	key?: TitleKey,
): Promise<{ level: number; duplicate: boolean }> {
	const level = (/^#+/.exec(headingRaw)?.[0] ?? "###").length;
	const title = headingRaw.replace(/^#+\s*/, "").trim();
	// Shed blank lines at either end (but not first-line indentation) before splicing.
	const bodyLines = body?.trim() ? body.replace(/^(?:[ \t]*\r?\n)+/, "").replace(/\s+$/, "").split(/\r?\n/) : [];
	let duplicate = false;

	await processNote(app, file, "New card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		duplicate = parseSections(lines, level).some((s) => s.title === title);
		const at = insertionLine(lines, level, title, placement, key);
		lines.splice(at, 0, ...blankBefore(lines, at), headingRaw, ...bodyLines, "");
		return lines.join(eol);
	});

	return { level, duplicate };
}

/**
 * A line dragged onto a day with no card: start that day's card (as insertSection
 * does, template body and all) and move the block into it — one write, one undo step.
 * The block lands at the end of the new card's front: before a template's back-side
 * marker when there is one, so a dropped line never lands on the back. False when the
 * dragged block can't be found as it was — nothing is written then, not even the card.
 */
export async function insertSectionWithBlock(
	app: App,
	file: TFile,
	headingRaw: string,
	placement: Placement,
	body: string | undefined,
	from: Section,
	blockIndex: number,
	expectedBlockText: string,
	flipMarker: string,
	key?: TitleKey,
): Promise<boolean> {
	const level = (/^#+/.exec(headingRaw)?.[0] ?? "###").length;
	const title = headingRaw.replace(/^#+\s*/, "").trim();
	const bodyLines = body?.trim() ? body.replace(/^(?:[ \t]*\r?\n)+/, "").replace(/\s+$/, "").split(/\r?\n/) : [];
	let ok = true;

	await processNote(app, file, "New card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const source = locateCard(lines, level, from);
		const sourceBody = source ? lines.slice(bodyStartLine(source), source.endLine) : null;
		const block = sourceBody ? movableBlocks(sourceBody)[blockIndex] : null;
		if (!source || !sourceBody || !block || sourceBody.slice(block.start, block.end).join("\n") !== expectedBlockText) {
			ok = false;
			return data;
		}
		let at = insertionLine(lines, level, title, placement, key);
		const pad = blankBefore(lines, at);
		lines.splice(at, 0, ...pad, headingRaw, ...bodyLines, "");
		at += pad.length;
		// Both cards re-located after the splice: the source may have shifted down.
		const after = parseSections(lines, level);
		const target = after.find((s) => s.startLine === at && s.headingRaw === headingRaw);
		const moved = locateSection(after, from);
		if (!target || !moved) {
			ok = false;
			return data;
		}
		// End of the front: after its last movable block, or at the top when the
		// template has nothing movable before its back-side marker.
		const targetBody = lines.slice(bodyStartLine(target), target.endLine);
		const marker = flipMarkerLine(targetBody, flipMarker);
		let anchor: number | "start" | null = null;
		let side: "before" | "after" = "before";
		if (marker >= 0) {
			const frontBlocks = movableBlocks(targetBody.slice(0, marker));
			if (frontBlocks.length) {
				anchor = frontBlocks.length - 1;
				side = "after";
			} else {
				anchor = "start";
			}
		}
		const result = moveBlockBetween(lines, moved, blockIndex, target, anchor, side);
		if (!result) {
			ok = false;
			return data;
		}
		return result.join(eol);
	});

	return ok;
}

/** What a guarded card save did: wrote it, couldn't find the card, or found the card
 * changed on disk since the editor opened (and wrote nothing). */
export type SectionWriteResult = "ok" | "missing" | "conflict";

/** Whether two takes on a card say the same thing — trailing blank lines (the gap
 * before the next heading) and line endings aside. */
export function sameSectionText(a: string, b: string): boolean {
	return trimTrailingBlankLines(a.replace(/\r\n/g, "\n")) === trimTrailingBlankLines(b.replace(/\r\n/g, "\n"));
}

/**
 * Save an edited card over `original`. Unless `force`, the card on disk must still
 * read as `original` did when the editor opened: if something else changed it since —
 * Sync, another pane, another app, an AI agent — nothing is written and "conflict"
 * comes back, so the caller can ask before replacing those changes.
 */
export async function writeSectionChecked(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	newRaw: string,
	force = false,
): Promise<SectionWriteResult> {
	let result = "ok" as SectionWriteResult;
	await processNote(app, file, "Edit card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, original);
		if (!target) {
			result = "missing";
			return data;
		}
		if (!force && !sameSectionText(target.raw, original.raw)) {
			result = "conflict";
			return data;
		}
		const replacement = newRaw.split(/\r?\n/);
		lines.splice(target.startLine, target.endLine - target.startLine, ...replacement);
		return lines.join(eol);
	}, `edit:${original.startLine}:${original.headingRaw}`);
	if (result === "missing") new Notice("Couldn't find that section — the file changed on disk. Edit not saved.");
	return result;
}

/** Whether the card on disk no longer reads as `original` (false when it can't be found
 * at all — the save itself reports that). Reads the file fresh, not from the cache. */
export async function sectionChangedOnDisk(app: App, file: TFile, level: number, original: Section): Promise<boolean> {
	const lines = (await app.vault.read(file)).split(/\r?\n/);
	const target = locateCard(lines, level, original);
	return !!target && !sameSectionText(target.raw, original.raw);
}

/** Save an edited card over `original` whatever is on disk now — for callers that
 * already checked (or asked) about changes made elsewhere. */
export async function writeSection(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	newRaw: string,
): Promise<boolean> {
	return (await writeSectionChecked(app, file, level, original, newRaw, true)) === "ok";
}

/**
 * Put a day's calendar-feed lines under the feed heading in its card (mergeFeedLines),
 * re-locating the card on disk like every other write. "unchanged" when the note
 * already says exactly that, so a refresh with nothing new writes nothing.
 */
export async function syncFeedIntoSection(
	app: App,
	file: TFile,
	level: number,
	original: Section,
	heading: string,
	feedLines: string[],
	flipMarker: string,
	placement: "top" | "bottom" = "bottom",
): Promise<"changed" | "unchanged" | "missing"> {
	let result: "changed" | "unchanged" | "missing" = "unchanged";
	await processNote(app, file, "Update from calendar feed", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const target = locateCard(lines, level, original);
		if (!target) {
			result = "missing";
			return data;
		}
		const start = bodyStartLine(target);
		const body = lines.slice(start, target.endLine);
		const merged = mergeFeedLines(body, level, heading, feedLines, flipMarker, placement);
		if (!merged) return data;
		result = "changed";
		return [...lines.slice(0, start), ...merged, ...lines.slice(target.endLine)].join(eol);
	});
	return result;
}

/**
 * Put calendar-feed lines into many cards in one write (mergeFeedLines for each):
 * "update every day in the note". Cards are handled from the bottom of the file up, so
 * each one's position is still true when it's reached. Returns how many cards changed,
 * and how many of the given cards weren't found (the file changed under the update).
 */
export async function syncFeedIntoSections(
	app: App,
	file: TFile,
	level: number,
	targets: { section: Section; lines: string[] }[],
	heading: string,
	flipMarker: string,
	placement: "top" | "bottom" = "bottom",
): Promise<{ changed: number; missing: number }> {
	let changed = 0;
	let missing = 0;
	await processNote(app, file, "Update from calendar feed", (data) => {
		changed = 0;
		missing = 0;
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		let lines = data.split(/\r?\n/);
		const found = targets
			.map((t) => ({ ...t, at: locateCard(lines, level, t.section) }))
			.filter((t): t is { section: Section; lines: string[]; at: Section } => {
				if (!t.at) missing++;
				return !!t.at;
			})
			.sort((a, b) => b.at.startLine - a.at.startLine);
		for (const { lines: feedLines, at } of found) {
			const start = bodyStartLine(at);
			const merged = mergeFeedLines(lines.slice(start, at.endLine), level, heading, feedLines, flipMarker, placement);
			if (!merged) continue;
			lines = [...lines.slice(0, start), ...merged, ...lines.slice(at.endLine)];
			changed++;
		}
		return changed ? lines.join(eol) : data;
	});
	return { changed, missing };
}

/**
 * Add many cards in one write — the days a calendar feed has that the note doesn't.
 * Each goes where a new card of its own would (insertionLine, per `placement`), in the
 * order given; a card whose title is already there is skipped rather than doubled.
 * Returns how many were added.
 */
export async function insertSections(
	app: App,
	file: TFile,
	items: { headingRaw: string; bodyLines: string[] }[],
	placement: Placement,
	key: TitleKey = (t) => t,
): Promise<number> {
	let added = 0;
	await processNote(app, file, "New cards", (data) => {
		added = 0;
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		// The note is parsed once per heading level, and every card's place found against
		// that one parse; the splices then run bottom-up so no line number shifts under
		// a later one. A year of feed days costs one parse, not a parse per day.
		const parsed = new Map<number, { sections: Section[]; titles: Set<string>; direction: "asc" | "desc" }>();
		const groups = new Map<number, { headingRaw: string; bodyLines: string[]; title: string }[]>();
		for (const { headingRaw, bodyLines } of items) {
			const level = (/^#+/.exec(headingRaw)?.[0] ?? "###").length;
			const title = headingRaw.replace(/^#+\s*/, "").trim();
			let p = parsed.get(level);
			if (!p) {
				const sections = parseSections(lines, level);
				p = { sections, titles: new Set(sections.map((s) => s.title)), direction: detectDirection(sections.map((s) => key(s.title))) };
				parsed.set(level, p);
			}
			if (p.titles.has(title)) continue; // already there, or given twice
			p.titles.add(title);
			const at = insertionLineAmong(p.sections, lines, title, placement, key);
			const group = groups.get(at) ?? [];
			group.push({ headingRaw, bodyLines, title });
			groups.set(at, group);
			added++;
		}
		if (!added) return data;
		for (const at of [...groups.keys()].sort((a, b) => b - a)) {
			const group = groups.get(at) ?? [];
			// Cards sharing a spot keep the note's order among themselves (logical
			// placement), or the order they were given (top and bottom).
			if (placement === "logical") {
				const dir = detectDirection(parsed.get((/^#+/.exec(group[0].headingRaw)?.[0] ?? "###").length)?.sections.map((s) => key(s.title)) ?? []);
				group.sort((a, b) => (dir === "asc" ? 1 : -1) * collator.compare(key(a.title), key(b.title)));
			}
			const spliced = group.flatMap(({ headingRaw, bodyLines }) => [headingRaw, ...bodyLines, ""]);
			lines.splice(at, 0, ...blankBefore(lines, at), ...spliced);
		}
		return lines.join(eol);
	});
	return added;
}

/** Why a nest was refused, or that it happened. */
export type NestResult =
	| { ok: true; level: number }
	| { ok: false; reason: "missing" | "too-deep" | "has-back" | "same"; title?: string };

/**
 * Nest cards into another: each moved card leaves its place and becomes a section of
 * `target`, its heading (and every heading within it) one level down. They go in together,
 * in document order, at the boundary nestInsertLine picks for a drop before target body
 * line `dropLine` — so they never split text away from its heading. Refused, with nothing
 * written, when a card has a Card Flip back (its marker would split the target's faces),
 * when a heading would pass H6, or when the target is one of the moved cards.
 */
export async function nestSectionsInFile(
	app: App,
	file: TFile,
	level: number,
	moved: Section[],
	target: Section,
	dropLine: number,
	flipMarker: string,
): Promise<NestResult> {
	let result: NestResult = { ok: false, reason: "missing" };
	await processNote(app, file, "Nest card", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		const into = locateCard(lines, level, target);
		const found = moved.map((m) => locateCard(lines, level, m));
		if (!into || found.some((f) => !f)) {
			result = { ok: false, reason: "missing" };
			return data;
		}
		const cards = (found as Section[]).sort((a, b) => a.startLine - b.startLine);
		if (cards.some((c) => c.startLine === into.startLine)) {
			result = { ok: false, reason: "same" };
			return data;
		}
		const blocks: string[][] = [];
		for (const card of cards) {
			const text = lines.slice(card.startLine, card.endLine);
			if (flipMarker && flipMarkerLine(text.slice(1), flipMarker) >= 0) {
				result = { ok: false, reason: "has-back", title: card.title };
				return data;
			}
			const demoted = demoteSection(text);
			if (!demoted || level >= 6) {
				result = { ok: false, reason: "too-deep", title: card.title };
				return data;
			}
			while (demoted.length && demoted[demoted.length - 1].trim() === "") demoted.pop();
			blocks.push(demoted);
		}
		// Out of their places, bottom-up so each range is still where it was found. Where a
		// card leaves a blank line on both sides of its gap, one of them goes too.
		let out = lines.slice();
		for (const card of [...cards].reverse()) {
			out.splice(card.startLine, card.endLine - card.startLine);
			const at = card.startLine;
			if (at > 0 && at < out.length && out[at - 1].trim() === "" && out[at].trim() === "") out.splice(at, 1);
		}
		const again = locateCard(out, level, target);
		if (!again) {
			result = { ok: false, reason: "missing" };
			return data;
		}
		const start = bodyStartLine(again);
		const body = out.slice(start, again.endLine);
		const markerAt = flipMarker ? flipMarkerLine(body, flipMarker) : -1;
		const at = nestInsertLine(nestBoundaries(body, level + 1, markerAt < 0 ? body.length : markerAt), dropLine);
		const joined = blocks.flatMap((b, i) => (i ? ["", ...b] : b));
		out = spliceSection(out, start + at, joined);
		result = { ok: true, level: level + 1 };
		return out.join(eol);
	});
	return result;
}

/**
 * Move the unfiled card's text — what sits above the first heading — into a card. It has
 * no heading, and none is made up for it: the text goes in as it is, at the boundary
 * nestInsertLine picks among textBoundaries for a drop before target body line `dropLine`.
 * Refused, with nothing written, when the text holds a Card Flip marker, as nesting is.
 */
export async function moveUnfiledIntoSection(
	app: App,
	file: TFile,
	level: number,
	unfiled: Section,
	target: Section,
	dropLine: number,
	flipMarker: string,
): Promise<NestResult> {
	let result: NestResult = { ok: false, reason: "missing" };
	await processNote(app, file, "Move unfiled text", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const out = data.split(/\r?\n/);
		const from = locateCard(out, level, unfiled);
		if (!from || !locateCard(out, level, target)) {
			result = { ok: false, reason: "missing" };
			return data;
		}
		const text = out.slice(from.startLine, from.endLine);
		if (flipMarker && flipMarkerLine(text, flipMarker) >= 0) {
			result = { ok: false, reason: "has-back", title: unfiled.title };
			return data;
		}
		out.splice(from.startLine, text.length);
		// The blank lines that set the text off from the first heading go with it, but for
		// one below the properties.
		const gap = from.startLine;
		const blank = (i: number) => i < 0 || (i < out.length && out[i].trim() === "");
		while (gap < out.length && blank(gap) && (blank(gap - 1) || blank(gap + 1))) out.splice(gap, 1);
		const into = locateCard(out, level, target);
		if (!into) {
			result = { ok: false, reason: "missing" };
			return data;
		}
		const start = bodyStartLine(into);
		const body = out.slice(start, into.endLine);
		const markerAt = flipMarker ? flipMarkerLine(body, flipMarker) : -1;
		const front = markerAt < 0 ? body : body.slice(0, markerAt);
		result = { ok: true, level };
		return spliceSection(out, start + nestInsertLine(textBoundaries(front), dropLine), text).join(eol);
	});
	return result;
}

/**
 * Replace a line range of the note — the Table and Tree layouts' cells, which address
 * a heading's own text by line — after checking the text there is still what the view
 * showed. An empty replacement removes the lines; an empty range inserts at `start`.
 */
export async function replaceLinesInFile(
	app: App,
	file: TFile,
	start: number,
	end: number,
	expectedText: string,
	newText: string,
): Promise<boolean> {
	let ok = true;
	await processNote(app, file, "Edit text", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		const lines = data.split(/\r?\n/);
		if (end > lines.length || lines.slice(start, end).join("\n") !== expectedText) {
			ok = false;
			return data;
		}
		const text = newText.replace(/\s+$/, "");
		lines.splice(start, end - start, ...(text ? text.split(/\r?\n/) : []));
		return lines.join(eol);
	});
	return ok;
}

/**
 * Rename a heading of any rank by its line — the Table's heading cells — after checking
 * the line still reads as the view showed it. Links to the heading in this note are
 * rewritten in the same pass (see headingLinkEdits); other notes' links are the caller's.
 */
export async function retitleHeadingInFile(
	app: App,
	file: TFile,
	line: number,
	expectedHeading: string,
	newHeading: string,
	linkEdits: LinkEdit[] = [],
): Promise<boolean> {
	let ok = true;
	await processNote(app, file, "Rename heading", (data) => {
		const eol = data.indexOf("\r\n") !== -1 ? "\r\n" : "\n";
		if (data.split(/\r?\n/)[line] !== expectedHeading) {
			ok = false;
			return data;
		}
		const out = applyLinkEdits(data, linkEdits).text.split(/\r?\n/);
		out[line] = newHeading;
		return out.join(eol);
	});
	return ok;
}
