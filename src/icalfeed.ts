// Calendar feeds: a day's events from an iCal (.ics) feed, written as lines under a
// heading in that day's card. One way only — the feed is read, never written.

import ICAL from "ical.js";
import { HEADING_RE } from "./sections";
import { flipMarkerLine } from "./blocks";

/** One event's appearance on the day asked for. */
export interface FeedEvent {
	/** Identifies this occurrence across refreshes: the event's UID, and for a repeating
	 * event which occurrence it is. Hashed into the line's block id. */
	key: string;
	title: string;
	allDay: boolean;
	/** Timed events: the instants, local to this machine. All-day: unset. */
	start?: Date;
	end?: Date;
	/** A timed event that began on an earlier day, or runs on past midnight. */
	startsBefore: boolean;
	endsAfter: boolean;
}

/** The tag a feed line carries at its end, so a refresh knows which lines are the
 * feed's to replace. An Obsidian block id: hidden in reading view, harmless in source. */
export const FEED_TAG_RE = /\s\^ical-([a-z0-9]+)\s*$/;

/** Iterations allowed per repeating event, so a pathological rule (every minute since
 * 1990) can't hang the view; far past anything a real calendar needs. */
const MAX_OCCURRENCES = 50_000;

/** A feed read once: its events sorted into one-offs, repeating series (each with its
 * moved or cancelled occurrences related to it), and those occurrences themselves. */
export interface ParsedFeed {
	singles: ICAL.Event[];
	series: ICAL.Event[];
	exceptions: ICAL.Event[];
}

/**
 * The feed as a component tree. ical.js refuses a whole document over one bad value
 * (an RRULE with BYMONTH=13, say), so when the feed won't parse, each event is tried
 * on its own and the ones the reader can't take are left out; the rest of the feed
 * still parses. A feed that fails even then throws its original error.
 */
function parseCalendar(ics: string): ICAL.Component {
	try {
		// ICAL.parse is typed `any`; one VCALENDAR parses to one jCal component array.
		return new ICAL.Component(ICAL.parse(ics) as unknown[]);
	} catch (err) {
		const lines = ics.split(/\r?\n/);
		const kept: string[] = [];
		let block: string[] | null = null;
		let dropped = 0;
		for (const line of lines) {
			if (line === "BEGIN:VEVENT") block = [];
			if (block) {
				block.push(line);
				if (line === "END:VEVENT") {
					try {
						ICAL.parse(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//probe//EN", ...block, "END:VCALENDAR"].join("\r\n"));
						kept.push(...block);
					} catch (bad) {
						dropped++;
						console.error("Single File Section Cards: skipping a calendar event the feed reader can't parse", bad);
					}
					block = null;
				}
				continue;
			}
			kept.push(line);
		}
		if (!dropped) throw err;
		return new ICAL.Component(ICAL.parse(kept.join("\r\n")) as unknown[]);
	}
}

/** Read a feed's text once, for any number of days. Throws when it isn't iCalendar. */
export function parseFeed(ics: string): ParsedFeed {
	const root = parseCalendar(ics);
	// The feed's zones first, so every TZID it uses resolves (Google's carry their own).
	for (const zone of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(zone);
	// Occurrences moved or cancelled one at a time arrive as their own VEVENTs, sharing
	// the series' UID with a RECURRENCE-ID. They're related to their series (so it skips
	// them) and then judged on their own dates, wherever they were moved to.
	const series = new Map<string, ICAL.Event>();
	const singles: ICAL.Event[] = [];
	const exceptions: ICAL.Event[] = [];
	for (const component of root.getAllSubcomponents("vevent")) {
		// One event ical.js can't read (a rule with BYMONTH=13, say) is left out alone;
		// the rest of the feed still reaches its days.
		try {
			const event = new ICAL.Event(component);
			if (event.isRecurrenceException()) exceptions.push(event);
			else if (event.isRecurring()) series.set(event.uid, event);
			else singles.push(event);
		} catch (err) {
			console.error("Single File Section Cards: skipping a calendar event the feed reader can't parse", err);
		}
	}
	for (const exception of exceptions) series.get(exception.uid)?.relateException(exception);
	return { singles, series: [...series.values()], exceptions };
}

/**
 * The events a feed has on each of the given days, each day's in the order they should
 * be listed: all-day events first, then by start time, then by title. Handles repeating
 * events (their rules, skipped dates, and occurrences moved or cancelled one at a time),
 * multi-day and overnight events, and the feed's own time zones; cancelled events are
 * left out. The feed is read once and each series walked once, across the days' span —
 * so a year of days costs about what one does. Every asked-for day gets an entry.
 */
export function feedEventsByDays(feed: ParsedFeed | string, dayIsos: string[]): Map<string, FeedEvent[]> {
	const parsed = typeof feed === "string" ? parseFeed(feed) : feed;
	const out = new Map<string, FeedEvent[]>(dayIsos.map((iso) => [iso, []]));
	if (!dayIsos.length) return out;
	const sorted = [...new Set(dayIsos)].sort();
	const spanStart = localDay(sorted[0]);
	const spanEnd = localDay(isoOf(dayAfter(sorted[sorted.length - 1])));
	const spanEndIso = isoOf(spanEnd);

	const consider = (event: ICAL.Event, start: ICAL.Time, end: ICAL.Time, recurrence: ICAL.Time | null) => {
		if (cancelled(event)) return;
		const key = `${event.uid}|${recurrence ? recurrence.toString() : ""}`;
		const title = feedTitleText(event.summary) || "(no title)";
		if (start.isDate) {
			// All-day: dates, end exclusive; a missing or empty span means the one day.
			const from = start.toString();
			const to = end && end.compare(start) > 0 ? end.toString() : isoOf(dayAfter(from));
			for (let i = lowerBound(sorted, from); i < sorted.length && sorted[i] < to; i++) {
				out.get(sorted[i])?.push({ key, title, allDay: true, startsBefore: false, endsAfter: false });
			}
			return;
		}
		const s = start.toJSDate();
		const e = end && end.compare(start) > 0 ? end.toJSDate() : s;
		if (s >= spanEnd || (e > s ? e <= spanStart : s < spanStart)) return;
		// From the day it starts on (or the first day asked for), until it's over.
		for (let i = lowerBound(sorted, isoOf(s)); i < sorted.length; i++) {
			const iso = sorted[i];
			const dayStart = localDay(iso);
			const dayEnd = dayAfter(iso);
			if (dayStart >= (e > s ? e : dayAfter(isoOf(s)))) break;
			// A zero-length event belongs to the day it starts on; anything else to every
			// day it overlaps.
			const overlaps = e > s ? s < dayEnd && e > dayStart : s >= dayStart && s < dayEnd;
			if (overlaps) out.get(iso)?.push({ key, title, allDay: false, start: s, end: e, startsBefore: s < dayStart, endsAfter: e > dayEnd });
		}
	};

	for (const event of parsed.singles) consider(event, event.startDate, event.endDate, null);
	for (const event of parsed.exceptions) consider(event, event.startDate, event.endDate, event.recurrenceId);
	for (const event of parsed.series) {
		// A series over before the span, or starting after it, has no occurrence to find:
		// skipped before its rule is walked from its start (a daily series since 2000 is
		// thousands of steps otherwise).
		if (event.startDate.toJSDate() >= spanEnd) continue;
		const rule = event.component.getFirstPropertyValue("rrule") as { until?: { toJSDate: () => Date } | null } | null;
		if (rule?.until && rule.until.toJSDate() < spanStart) continue;
		// A rule ical.js can't walk (BYMONTH=13, an unknown FREQ) is that series' problem
		// alone: it's skipped, and every other event still reaches its day.
		try {
			const expand = event.iterator();
			// Occurrences are walked from the series' start until one begins after the span
			// ends; a long event that began earlier still overlaps, so the stop is on the
			// start alone. The day after is compared as a date for all-day series.
			for (let n = 0, next = expand.next(); next && n < MAX_OCCURRENCES; n++, next = expand.next()) {
				if (next.isDate ? next.toString() >= spanEndIso : next.toJSDate() >= spanEnd) break;
				const details = event.getOccurrenceDetails(next);
				// A moved occurrence is its exception's to report, on its own dates.
				if (details.item !== event) continue;
				consider(event, details.startDate, details.endDate, details.recurrenceId);
			}
		} catch (err) {
			console.error("Single File Section Cards: skipping a calendar series its rule can't expand", err);
		}
	}

	for (const list of out.values()) {
		list.sort(
			(a, b) =>
				Number(b.allDay) - Number(a.allDay) ||
				(a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0) ||
				a.title.localeCompare(b.title),
		);
	}
	return out;
}

/** The events a feed has on one day (feedEventsByDays for a single day). */
export function feedDayEvents(feed: ParsedFeed | string, dayIso: string): FeedEvent[] {
	return feedEventsByDays(feed, [dayIso]).get(dayIso) ?? [];
}

/** The first index in a sorted list of ISO days at or after `iso`. */
function lowerBound(sorted: string[], iso: string): number {
	let lo = 0;
	let hi = sorted.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (sorted[mid] < iso) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/** The earliest day any event in the feed starts on (a series by its first occurrence),
 * or null for a feed with no events. */
export function feedFirstDay(feed: ParsedFeed): string | null {
	let first: string | null = null;
	for (const event of [...feed.singles, ...feed.series, ...feed.exceptions]) {
		const start = event.startDate;
		if (!start) continue;
		const iso = start.isDate ? start.toString() : isoOf(start.toJSDate());
		if (first === null || iso < first) first = iso;
	}
	return first;
}

/** Every ISO day from `from` up to (not including) `to`. */
export function daysBetween(from: string, to: string): string[] {
	const out: string[] = [];
	for (let d = localDay(from), end = localDay(to); d < end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(isoOf(d));
	return out;
}

function localDay(iso: string): Date {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y, m - 1, d);
}

function cancelled(event: ICAL.Event): boolean {
	return String(event.component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED";
}

function isoOf(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dayAfter(iso: string): Date {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y, m - 1, d + 1);
}

/** A 24-hour "HH:MM", the leading-time spelling the Day Planner and Tasks users write. */
function hhmm(date: Date): string {
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** The block id a feed event's line carries: a short, stable hash of its key. */
export function feedEventTag(key: string): string {
	// FNV-1a, 32-bit: collisions within one day's handful of events are not a concern.
	let hash = 0x811c9dc5;
	for (let i = 0; i < key.length; i++) {
		hash ^= key.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return `ical-${(hash >>> 0).toString(36).padStart(7, "0")}`;
}

/**
 * An event's title as one line of plain text. The calendar's text is someone else's:
 * anyone who can put an event on the calendar writes it, and iCal lets a SUMMARY carry
 * line breaks. Control characters and text-direction overrides go, and every run of whitespace (line breaks
 * included) becomes one space, so a title can never add lines to the note.
 */
export function feedTitleText(summary: string | null | undefined): string {
	return (summary ?? "")
		.replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]/gu, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * A title made inert for the note: the characters that start a link, an embed, an
 * image, inline code or HTML are backslash-escaped (they still read as themselves),
 * and `%%` is split so it can't open a comment that would swallow the line's block id.
 */
export function feedTitleMarkdown(title: string): string {
	return feedTitleText(title)
		.replace(/[\\`[\]<>]/g, "\\$&")
		.replace(/%(?=%)/g, "%\\");
}

/**
 * An event as a line: its time span and title, as a bullet or an open task, tagged
 * with its block id. "09:00–09:30 Stand-up"; "All day: Holiday"; an event that began
 * the day before reads "…–10:00", one that runs on past midnight "22:00–…".
 */
export function feedEventLine(event: FeedEvent, asTask: boolean): string {
	let when: string;
	if (event.allDay || !event.start || !event.end) when = "All day:";
	else if (event.end.getTime() === event.start.getTime()) when = hhmm(event.start);
	else when = `${event.startsBefore ? "…" : hhmm(event.start)}–${event.endsAfter ? "…" : hhmm(event.end)}`;
	return `${asTask ? "- [ ] " : "- "}${when} ${feedTitleMarkdown(event.title)} ^${feedEventTag(event.key)}`;
}

/**
 * A card's body with its feed heading's lines replaced: `lines` (from feedEventLine)
 * become the heading's feed lines. Lines under the heading without a feed tag are the
 * user's and stay, after the feed's (a blank line between them stays too). A task line
 * keeps its tick when its event is still there. The heading is found at any level below
 * the card's, case-insensitively; missing, it's added — only when there's something to
 * put under it — at the card's top (right under its title) or the end of its front
 * (before a Card Flip marker), per `placement`. An existing heading stays where it is.
 * Returns null when nothing changes.
 */
export function mergeFeedLines(
	body: string[],
	cardLevel: number,
	heading: string,
	lines: string[],
	flipMarker: string,
	placement: "top" | "bottom" = "bottom",
): string[] | null {
	const want = heading.trim().toLowerCase();
	if (!want) return null;
	const markerAt = flipMarkerLine(body, flipMarker);
	const frontEnd = markerAt < 0 ? body.length : markerAt;

	// Find the heading on the front, skipping fenced code.
	let at = -1;
	let level = 0;
	let fence: string | null = null;
	for (let i = 0; i < frontEnd; i++) {
		const open = /^\s*(`{3,}|~{3,})/.exec(body[i]);
		if (fence) {
			if (open && open[1][0] === fence[0] && open[1].length >= fence.length) fence = null;
			continue;
		}
		if (open) {
			fence = open[1];
			continue;
		}
		const h = HEADING_RE.exec(body[i]);
		if (h && h[1].length > cardLevel && h[2].trim().toLowerCase() === want) {
			at = i;
			level = h[1].length;
			break;
		}
	}

	if (at < 0) {
		if (!lines.length) return null;
		const subLevel = Math.min(6, cardLevel + 1);
		if (placement === "top") {
			// Right under the card's title, a blank line before what the card already says.
			const title = `${"#".repeat(subLevel)} ${heading.trim()}`;
			return [title, ...lines, ...(body.length && body[0].trim() !== "" ? [""] : []), ...body];
		}
		let end = frontEnd;
		while (end > 0 && body[end - 1].trim() === "") end--;
		const block = [...(end > 0 ? [""] : []), `${"#".repeat(subLevel)} ${heading.trim()}`, ...lines];
		// The blank lines the front ended with — the gap before the next card's heading,
		// or before the flip marker — stay after the new block; a marker gets one anyway.
		const trailing = body.slice(end, frontEnd);
		const rest = body.slice(frontEnd);
		return [...body.slice(0, end), ...block, ...(rest.length && !trailing.length ? [""] : trailing), ...rest];
	}

	// The heading's extent: up to the next heading at its level or above, the flip
	// marker, or the body's end.
	let stop = frontEnd;
	fence = null;
	for (let i = at + 1; i < frontEnd; i++) {
		const open = /^\s*(`{3,}|~{3,})/.exec(body[i]);
		if (fence) {
			if (open && open[1][0] === fence[0] && open[1].length >= fence.length) fence = null;
			continue;
		}
		if (open) {
			fence = open[1];
			continue;
		}
		const h = HEADING_RE.exec(body[i]);
		if (h && h[1].length <= level) {
			stop = i;
			break;
		}
	}
	const inside = body.slice(at + 1, stop);
	// Keep the blank lines that separated the section from what follows.
	let tail = inside.length;
	while (tail > 0 && inside[tail - 1].trim() === "") tail--;
	const trailingBlanks = inside.slice(tail);
	const content = inside.slice(0, tail);

	// Ticks the user gave feed tasks, by tag, carried onto the same events' new lines.
	const ticks = new Map<string, string>();
	const own: string[] = [];
	for (const line of content) {
		const tag = FEED_TAG_RE.exec(line);
		if (!tag) {
			own.push(line);
			continue;
		}
		const box = /^\s*[-*+]\s+\[(.)\]/.exec(line);
		if (box && box[1] !== " ") ticks.set(tag[1], box[1]);
	}
	// A blank line between the feed's lines and the user's is kept (at the card's top, it
	// separates the events from the rest of the card) — but only one, and only if there was.
	const gap = own.length > 0 && own[0].trim() === "";
	while (own.length && own[0].trim() === "") own.shift();
	const fresh = lines.map((line) => {
		const tag = FEED_TAG_RE.exec(line);
		const tick = tag ? ticks.get(tag[1]) : undefined;
		return tick ? line.replace(/^(\s*[-*+]\s+)\[ \]/, `$1[${tick}]`) : line;
	});
	const next = [...fresh, ...(gap && fresh.length && own.length ? [""] : []), ...own, ...trailingBlanks];
	if (next.length === inside.length && next.every((line, i) => line === inside[i])) return null;
	return [...body.slice(0, at + 1), ...next, ...body.slice(stop)];
}
