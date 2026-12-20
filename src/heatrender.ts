// The Heatmap: a graph of a note's dated cards, a square a day, with its span and
// shading controls and stats above. Drawn by the Heatmap layout in a cards tab and by
// the dashboard sidebar's Heatmap mode; each host supplies the note, where its
// options live, and what a click on a day does.

import { Component, MarkdownRenderer, moment, type App, type TFile } from "obsidian";
import type { Section } from "./sections";
import { mo } from "./sections";
import { bodyForRender } from "./blocks";
import { fastIcon } from "./icons";
import {
	heatmapDays,
	heatmapCompletions,
	heatmapStreaks,
	heatmapTags,
	heatLevel,
	heatRangeLabel,
	heatRangeSpan,
	heatValue,
	shiftHeatAnchor,
	shiftIso,
	type HeatDay,
} from "./dates";
import { HEAT_METRIC_OPTIONS, HEAT_RANGE_OPTIONS, type HeatMetric, type HeatRange, type SectionCardsSettings } from "./settings";

export interface HeatOptions {
	range: HeatRange;
	metric: HeatMetric;
	tag: string;
}

/** What the Heatmap needs from whoever draws it. */
export interface HeatmapHost {
	app: App;
	/** Owns the hover preview's rendered markdown while it's up. */
	owner: Component;
	file: TFile;
	sections: Section[];
	format: string;
	detect: string;
	weekStart: SectionCardsSettings["weekStart"];
	/** The note's remembered span, shading, and tag. */
	options: HeatOptions;
	/** Remember new options and redraw. */
	save(options: HeatOptions): void;
	/** A day inside the period on show; null = today's. */
	anchor: string | null;
	/** Move the period on show, and redraw unless told not to (a save redraws anyway). */
	setAnchor(anchor: string | null, redraw?: boolean): void;
	/** Open a day's card. */
	open(headingLine: number): void;
	/** Offer to create a card for a day that has none. */
	create(iso: string): void;
	/** Closes the hover preview that's up, if any. Shared with the host so a redraw
	 * or a layout change can take it down. */
	preview: { close: (() => void) | null };
}

/** Draw the Heatmap into `parent`. False when the note has no dated cards (an empty
 * message is drawn instead). */
export function renderHeatmap(parent: HTMLElement, host: HeatmapHost): boolean {
	const { file, sections, format, detect } = host;
	host.preview.close?.();
	const days = heatmapDays(sections, format, detect);
	if (!days.size) {
		const empty = parent.createDiv({ cls: "section-cards-empty" });
		empty.createEl("p", { text: `No date headings found in ${file.basename}.` });
		empty.createEl("p", { text: "Days whose headings name a date, like 2026-08-26, each get a cell." });
		return false;
	}

	const options = { ...host.options };
	const tags = heatmapTags(days.values());
	// A remembered tag the note no longer uses falls back to its most used one.
	if (options.metric === "tag" && !tags.includes(options.tag)) options.tag = tags[0] ?? "";
	const save = (next: Partial<typeof options>) => {
		host.save({ ...options, ...next });
	};

	// "Tasks completion date" shades the day in a task's ✅ date, not its card's —
	// so a day can count with no card of its own, and the span stretches to cover it.
	const byDone = options.metric === "completed";
	const completions = byDone ? heatmapCompletions(sections) : new Map<string, number>();

	const todayIso = mo().format("YYYY-MM-DD");
	const isos = [...days.keys()].sort();
	const shadedIsos = byDone ? [...new Set([...isos, ...completions.keys()])].sort() : isos;
	const firstIso = shadedIsos[0];
	const lastIso = shadedIsos[shadedIsos.length - 1] > todayIso ? shadedIsos[shadedIsos.length - 1] : todayIso;
	const anchor = host.anchor ?? todayIso;
	const { start: first, end: last } = heatRangeSpan(options.range, anchor, firstIso, lastIso);
	const inSpan = isos.filter((iso) => iso >= first && iso <= last);
	const shadedInSpan = shadedIsos.filter((iso) => iso >= first && iso <= last);
	const valueOn = (iso: string, day: HeatDay | undefined): number =>
		byDone ? (completions.get(iso) ?? 0) : day ? heatValue(day, options.metric, options.tag) : 0;

	let total = 0;
	let openTotal = 0;
	let maxValue = 1;
	let best: { iso: string; value: number } | null = null;
	for (const iso of shadedInSpan) {
		const day = days.get(iso);
		const v = valueOn(iso, day);
		total += v;
		openTotal += day?.open ?? 0;
		if (v > maxValue) maxValue = v;
		if (v > 0 && (!best || v > best.value)) best = { iso, value: v };
	}

	const wrap = parent.createDiv({ cls: `sc-heat-wrap is-range-${options.range}` });

	// Controls: the span (with arrows through its periods), then what shades a day.
	const controls = wrap.createDiv({ cls: "sc-heat-controls" });
	const ranges = controls.createDiv({ cls: "sc-heat-ranges", attr: { role: "group", "aria-label": "Heatmap span" } });
	for (const [range, label] of HEAT_RANGE_OPTIONS) {
		const btn = ranges.createEl("button", { cls: "sc-heat-range", text: label });
		btn.toggleClass("is-active", range === options.range);
		btn.setAttr("aria-pressed", String(range === options.range));
		btn.addEventListener("click", () => {
			if (range === options.range) return;
			host.setAnchor(null, false); // a new span opens on the period holding today
			save({ range });
		});
	}
	if (options.range !== "all") {
		const nav = controls.createDiv({ cls: "sc-heat-nav" });
		const step = (delta: number) => {
			host.setAnchor(shiftHeatAnchor(anchor, options.range, delta));
		};
		const back = nav.createEl("button", { cls: "clickable-icon sc-heat-step", attr: { "aria-label": "Previous" } });
		fastIcon(back, "chevron-left");
		back.addEventListener("click", () => step(-1));
		nav.createSpan({ cls: "sc-heat-period", text: heatRangeLabel(options.range, anchor) });
		const fwd = nav.createEl("button", { cls: "clickable-icon sc-heat-step", attr: { "aria-label": "Next" } });
		fastIcon(fwd, "chevron-right");
		fwd.addEventListener("click", () => step(1));
		const { start: todayStart } = heatRangeSpan(options.range, todayIso, firstIso, lastIso);
		if (todayStart !== first) {
			const now = nav.createEl("button", { cls: "sc-heat-today", text: "Today" });
			now.addEventListener("click", () => {
				host.setAnchor(null);
			});
		}
	}
	const metricWrap = controls.createDiv({ cls: "sc-heat-metric" });
	const metricSelect = metricWrap.createEl("select", { cls: "dropdown", attr: { "aria-label": "What shades a day" } });
	for (const [metric, label] of HEAT_METRIC_OPTIONS) {
		if (metric === "tag" && !tags.length) continue;
		metricSelect.createEl("option", { value: metric, text: label });
	}
	metricSelect.value = options.metric === "tag" && !tags.length ? "done" : options.metric;
	metricSelect.addEventListener("change", () => save({ metric: metricSelect.value as HeatMetric, tag: options.tag || tags[0] || "" }));
	if (options.metric === "tag" && tags.length) {
		const tagSelect = metricWrap.createEl("select", { cls: "dropdown", attr: { "aria-label": "Tag" } });
		for (const tag of tags) tagSelect.createEl("option", { value: tag, text: `#${tag}` });
		tagSelect.value = options.tag;
		tagSelect.addEventListener("change", () => save({ tag: tagSelect.value }));
	}

	// Stats for the span on show; the current streak is always as of today.
	const metricNoun = (n: number): string => {
		if (options.metric === "words") return n === 1 ? "word" : "words";
		if (options.metric === "tag") return `× #${options.tag}`;
		if (options.metric === "tasks") return n === 1 ? "task" : "tasks";
		if (byDone) return n === 1 ? "task completed" : "tasks completed";
		return n === 1 ? "task done" : "tasks done";
	};
	const stats = wrap.createDiv({ cls: "sc-heat-stats" });
	const stat = (shown: string, label: string, hint?: string) => {
		const box = stats.createDiv({ cls: "sc-heat-stat" });
		box.createDiv({ cls: "sc-heat-stat-value", text: shown });
		box.createDiv({ cls: "sc-heat-stat-label", text: label });
		if (hint) box.setAttr("title", hint);
	};
	const streakAll = heatmapStreaks(isos, todayIso);
	const streakSpan = heatmapStreaks(inSpan, todayIso);
	stat(String(streakAll.current), "day streak");
	stat(String(streakSpan.longest), options.range === "all" ? "longest streak" : "longest in span");
	stat(String(inSpan.length), inSpan.length === 1 ? "day with a card" : "days with cards");
	stat(total.toLocaleString(), metricNoun(total));
	if (byDone) {
		// Completions don't need a card, so the average is over the days that have some.
		const active = shadedInSpan.filter((iso) => (completions.get(iso) ?? 0) > 0).length;
		if (active) {
			const avg = total / active;
			stat(avg >= 10 ? String(Math.round(avg)) : avg.toFixed(1), "per day with completions");
		}
	} else if (inSpan.length) {
		const avg = total / inSpan.length;
		stat(avg >= 10 ? String(Math.round(avg)) : avg.toFixed(1), "per day with a card");
	}
	if (best) stat(best.value.toLocaleString(), "best day", `${best.iso}: ${best.value.toLocaleString()} ${metricNoun(best.value)}`);
	if (openTotal && (options.metric === "done" || options.metric === "tasks" || byDone)) stat(String(openTotal), "still open");

	// Week columns from the span's first week through its last. Same week-start
	// rule as the Calendar: the setting first, the locale otherwise.
	const locale = moment as unknown as {
		weekdaysShort: (localeSorted: boolean) => string[];
		localeData: () => { firstDayOfWeek: () => number };
	};
	const weekStartSetting = host.weekStart;
	const firstDow =
		weekStartSetting === "sunday" ? 0 : weekStartSetting === "monday" ? 1 : locale.localeData().firstDayOfWeek();
	const names = locale.weekdaysShort(false);
	let cursor = first;
	while (new Date(`${cursor}T00:00:00Z`).getUTCDay() !== firstDow) cursor = shiftIso(cursor, -1);

	const scroll = wrap.createDiv({ cls: "sc-heat-scroll" });
	const graph = scroll.createDiv({ cls: "sc-heat-graph" });
	const dowCol = graph.createDiv({ cls: "sc-heat-week sc-heat-dows" });
	dowCol.createDiv({ cls: "sc-heat-mlabel" });
	// The bigger cells of a month or quarter have room for every weekday's name.
	const everyName = options.range === "month" || options.range === "quarter";
	for (let i = 0; i < 7; i++) {
		dowCol.createDiv({ cls: "sc-heat-dow", text: everyName || i % 2 === 1 ? names[(firstDow + i) % 7] : "" });
	}

	let lastMonth = "";
	while (cursor <= last) {
		const week = graph.createDiv({ cls: "sc-heat-week" });
		// The label reads from the week's first REAL day — lead-in pads would
		// otherwise stamp the previous month on the first column.
		const month = mo(cursor < first ? first : cursor, "YYYY-MM-DD").format("MMM");
		week.createDiv({ cls: "sc-heat-mlabel", text: month !== lastMonth ? month : "" });
		lastMonth = month;
		for (let i = 0; i < 7; i++) {
			const iso = cursor;
			cursor = shiftIso(cursor, 1);
			const cell = week.createDiv({ cls: "sc-heat-cell" });
			if (iso < first || iso > last) {
				cell.addClass("is-pad");
				continue;
			}
			const day = days.get(iso);
			const v = valueOn(iso, day);
			// A day with completions but no card still shades: the count is the day's own.
			cell.addClass(`lv${heatLevel(day ?? (v > 0 ? {} : undefined), v, maxValue)}`);
			if (iso === todayIso) cell.addClass("is-today");
			if (iso > todayIso && !day && !v) cell.addClass("is-future");
			if (options.range === "month") cell.createSpan({ cls: "sc-heat-daynum", text: String(Number(iso.slice(8))) });
			const completedNote = byDone ? `${v} ${v === 1 ? "task" : "tasks"} completed` : "";
			const summary = day
				? `${iso} — ${byDone ? `${completedNote}; card: ` : ""}${day.done} done, ${day.open} open, ${day.words} ${day.words === 1 ? "word" : "words"}` +
					(options.metric === "tag" ? `, ${v} × #${options.tag}` : "")
				: `${iso} — ${byDone && v ? `${completedNote}, ` : ""}no card (click to create one)`;
			cell.setAttr("aria-label", summary);
			cell.addEventListener("click", () => {
				host.preview.close?.();
				if (day) host.open(day.headingLine);
				else host.create(iso);
			});
			if (day) bindHeatPreview(host, cell, day);
			else cell.setAttr("title", summary);
		}
	}

	const legend = wrap.createDiv({ cls: "sc-heat-legend" });
	legend.createSpan({ text: "Less" });
	for (let level = 0; level <= 4; level++) legend.createDiv({ cls: `sc-heat-cell lv${level}` });
	legend.createSpan({ text: "More" });

	// A graph wider than the pane (a phone, a long note) opens at its recent end —
	// today is what the streak-watcher came for, not last January.
	scroll.scrollLeft = scroll.scrollWidth;

	return true;
}

/**
 * Hovering a day with a card floats a preview of its text beside the cell — the
 * tallies up top, the markdown rendered beneath. One at a time; leaving the cell (or
 * the layout) takes it down, and its rendered markdown unloads with it.
 */
function bindHeatPreview(host: HeatmapHost, cell: HTMLElement, day: HeatDay): void {
	let timer: number | null = null;
	const show = () => {
		host.preview.close?.();
		const doc = cell.doc;
		const pop = doc.body.createDiv({ cls: "sc-heat-preview popover" });
		const head = pop.createDiv({ cls: "sc-heat-preview-head" });
		head.createDiv({ cls: "sc-heat-preview-title", text: day.title });
		head.createDiv({
			cls: "sc-heat-preview-meta",
			text: `${day.done} done · ${day.open} open · ${day.words.toLocaleString()} ${day.words === 1 ? "word" : "words"}`,
		});
		const body = pop.createDiv({ cls: "sc-heat-preview-body markdown-rendered" });
		const scope = new Component();
		host.owner.addChild(scope);
		const text = day.body.trim();
		if (text) void MarkdownRenderer.render(host.app, bodyForRender(text), body, host.file.path, scope);
		else body.createDiv({ cls: "sc-heat-preview-empty", text: "Nothing written yet." });
		// Beside the cell, flipped to the other side or above when it would run off-screen.
		const rect = cell.getBoundingClientRect();
		const win = cell.win;
		const width = Math.min(340, win.innerWidth - 16);
		let left = rect.right + 8;
		if (left + width > win.innerWidth - 8) left = Math.max(8, rect.left - width - 8);
		pop.setCssStyles({ left: `${left}px`, top: `${Math.max(8, rect.top - 8)}px`, width: `${width}px` });
		const fit = () => {
			const h = pop.offsetHeight;
			if (rect.top - 8 + h > win.innerHeight - 8) pop.setCssStyles({ top: `${Math.max(8, win.innerHeight - 8 - h)}px` });
		};
		win.requestAnimationFrame(fit);
		host.preview.close = () => {
			host.owner.removeChild(scope);
			pop.remove();
			host.preview.close = null;
		};
	};
	cell.addEventListener("mouseenter", () => {
		if (timer !== null) cell.win.clearTimeout(timer);
		timer = cell.win.setTimeout(show, 300);
	});
	cell.addEventListener("mouseleave", () => {
		if (timer !== null) cell.win.clearTimeout(timer);
		timer = null;
		host.preview.close?.();
	});
}
