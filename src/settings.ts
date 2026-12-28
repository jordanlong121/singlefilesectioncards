// Settings, layouts, palettes, and the constants the views share.

import { Platform } from "obsidian";
import { PlannerSlot } from "./planner";
import { DocumentLevels } from "./periods";
import { CardRect, SavedCanvasLayout } from "./canvas";

export const VIEW_TYPE_SECTION_CARDS = "section-cards-view";

export const GITHUB_REPO_URL = "https://github.com/jordanlong121/singlefilesectioncards";

/** Bodies rendered synchronously on open — roughly two screenfuls. The rest render in
 * idle-time batches so a year-long note paints its first cards immediately. A phone
 * shows a single column, so two screenfuls is far fewer cards there. */
export const INITIAL_RENDER_COUNT = Platform.isPhone ? 8 : 24;

export const DEFERRED_RENDER_BATCH = Platform.isPhone ? 6 : 12;
/** The hierarchy columns pane can't be dragged narrower than this. */
export const HIER_MIN_WIDTH = 150;

/** Modifier-key name used in tooltip shortcut hints, matching the platform. */
export const MOD_LABEL = Platform.isMacOS ? "⌘" : "Ctrl";

export const DECK_ICON = "section-cards-deck";

/**
 * A deck of cards: three offset card layers. Drawn on Lucide's 24px grid (2px round
 * strokes) and scaled into the 100x100 box Obsidian's addIcon expects. The back layers
 * are drawn as top+right edges only, so no strokes overlap and it stays legible at 16px.
 */
export const DECK_SVG = `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
	<rect x="2.5" y="9" width="12" height="12.5" rx="2"/>
	<path d="M5.5 6h10a2 2 0 0 1 2 2v10"/>
	<path d="M8.5 3h10a2 2 0 0 1 2 2v10"/>
</g>`;

/** The card-flip button: a circle seen edge-on — a horizontal ellipse arrow running
 * around a vertical axis, the way the card itself turns. Lucide has no such glyph. */
/** The Rolodex's icon: a card with its tab strip above — a square under a line. */
export const ROLODEX_ICON = "sfsc-rolodex";
export const ROLODEX_SVG = `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
	<path d="M4 4h16"/>
	<rect x="4" y="8" width="16" height="13" rx="2"/>
</g>`;

export const FLIP_ICON = "sfsc-flip";

export const FLIP_SVG = `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
	<path d="M16.75 8.54A9.5 4 0 1 1 7.25 8.54"/>
	<path d="M4.7 11.6 7.25 8.54 3.6 7"/>
</g>`;

export type SortOrder = "doc" | "asc" | "desc" | "count-asc" | "count-desc";

/** Where a newly created section is inserted into the file. */
export type Placement = "top" | "logical" | "bottom";

/** How far ahead future calendar events are added: to the end of this calendar year,
 * 365 days from today, or over a range of dates (feedFutureStart to feedFutureEnd). */
export type FeedFutureLimit = "year" | "days" | "range";

/**
 * How cards are arranged.
 * - grid: masonry columns
 * - aligned: uniform grid — every row starts at the same height
 * - tight: denser masonry columns
 * - horizontal: one card per row, full width
 * - vertical: full-height cards in a row, scrolling sideways
 *
 * Hierarchy is not a layout but a toolbar toggle (ViewSettings.hierarchy): drill-down
 * heading columns on the left, with the selected branch's cards rendered in whichever
 * of these layouts is active.
 */
export type Layout =
	| "grid"
	| "aligned"
	| "tight"
	| "horizontal"
	| "vertical"
	| "tasks"
	| "custom"
	| "images"
	| "links"
	| "calendar"
	| "rolodex"
	| "planner"
	| "table"
	| "tree"
	| "binder";

export const SORT_LABELS: Record<SortOrder, string> = {
	asc: "A → Z",
	desc: "Z → A",
	doc: "Document order",
	"count-asc": "Task count ascending",
	"count-desc": "Task count descending",
};

/** [value, toolbar label, tooltip], in the order the picker, the ☰ menu, and the L cycle
 * show them: alphabetical by label. */
export const LAYOUT_OPTIONS: [Layout, string, string][] = [
	["binder", "Binder", "One card at a time, filling the pane; every card's title is a tab down the right edge, like a binder's inserts"],
	["calendar", "Calendar", "Date cards on a calendar grid — a month, two weeks, a week, or one day — needs the Dates checkbox (C)"],
	["custom", "Custom Grid", "Freeform canvas: drag cards on from the tray, place and resize them"],
	[
		"planner",
		"Day Planner",
		"One card at a time: its title up top, arrows to its neighbours, and its lines as cards in two columns to arrange and resize",
	],
	["grid", "Grid", "Masonry columns"],
	["aligned", "Grid Aligned", "Uniform grid: every row starts at the same height"],
	["horizontal", "Horizontal", "One card per row, full width"],
	["images", "Images", "Freeform canvas of the note's images: drag previews on from the tray, place and resize them"],
	["links", "Links", "Freeform canvas of the note's web links: drag page previews on from the tray, place and resize them"],
	["rolodex", "Rolodex", "One card at a time, filling the pane; every card's title is a tab across the top"],
	[
		"table",
		"Table",
		"The whole note as a table: a row per heading, a heading spanning its sub-headings' rows, its text on one line — click a cell to edit",
	],
	["tasks", "Tasks Only", "Just the tasks: each card shows only its task lines, ordered by date and tag"],
	["tight", "Tight", "Denser, narrower masonry columns"],
	["tree", "Tree", "The whole note as a tree of its headings, branching left to right — click a node to edit its text"],
	["vertical", "Vertical", "Full-height cards side by side, scrolling sideways"],
];

/** How the Deck orders its note thumbnails. "recent" is the working-set order:
 * pinned notes first, then most recently opened. */
/** The fields a background is made of, as stored on a note's entry or on the Deck. */
export interface BackgroundStore {
	backgroundImage?: string;
	backgroundDim?: number;
	backgroundBrightness?: number;
	backgroundSaturation?: number;
}

/** The pseudo-path the Deck's background is read and written under (never a vault path). */
export const DECK_BACKGROUND_KEY = "\u0000deck";

/** A Lucide icon per layout (and an older name to fall back to), for the toolbar's picker. */
export const LAYOUT_ICONS: Record<Layout, [string, string]> = {
	grid: ["layout-grid", "grid"],
	aligned: ["grid-2x2", "layout-grid"],
	tight: ["layout-dashboard", "layout-grid"],
	tasks: ["list-checks", "check-square"],
	horizontal: ["rows-3", "rows"],
	vertical: ["columns-3", "columns"],
	rolodex: [ROLODEX_ICON, "book-open"],
	planner: ["notebook-pen", "clipboard-list"],
	custom: ["shapes", "move"],
	images: ["image", "image"],
	links: ["link", "link"],
	calendar: ["calendar", "calendar"],
	table: ["table", "table-2"],
	tree: ["git-fork", "network"],
	binder: ["book-marked", "bookmark"],
};

/** Icons for the Deck's sort picker and the Group picker (name, older fallback). */
export const DECK_SORT_ICONS: Record<string, [string, string]> = {
	recent: ["clock", "clock"],
	"name-asc": ["arrow-down-a-z", "sort-asc"],
	"name-desc": ["arrow-up-z-a", "sort-desc"],
	modified: ["file-pen", "edit"],
	created: ["file-plus", "file-plus"],
};

export const GROUP_BY_ICONS: Record<string, [string, string]> = {
	none: ["minus", "minus"],
	tag: ["tag", "tag"],
	date: ["calendar-days", "calendar"],
	tasks: ["list-checks", "check-square"],
	stars: ["star", "star"],
	length: ["ruler", "align-left"],
};

/** How much of the note the Heatmap shows: every dated day, or one year, quarter, or month. */
export type HeatRange = "all" | "year" | "quarter" | "month";

export const HEAT_RANGE_OPTIONS: [HeatRange, string][] = [
	["all", "All"],
	["year", "Year"],
	["quarter", "Quarter"],
	["month", "Month"],
];

/** What shades a Heatmap day: tasks done, tasks completed that day (by their ✅ done
 * date, whichever card they sit in), all tasks, words written, or one #tag's uses. */
export type HeatMetric = "done" | "completed" | "tasks" | "words" | "tag";

export const HEAT_METRIC_OPTIONS: [HeatMetric, string][] = [
	["done", "Tasks done"],
	["completed", "Tasks completion date"],
	["tasks", "All tasks"],
	["words", "Words written"],
	["tag", "A tag"],
];

/** How much of the calendar the Calendar layout shows at once. "month" is the
 * scrolling wall of whole months; "2weeks", "week", "5days" and "day" show one range with
 * arrows. "5days" is a week too, laid out as a planner page: the weekdays big, the weekend small. */
export type CalendarRange = "month" | "2weeks" | "week" | "5days" | "day";

/** The range picker's choices, widest first: value, label, and the tooltip hint. */
export const CALENDAR_RANGE_OPTIONS: [CalendarRange, string, string][] = [
	["month", "Month", "Every month between the first and last dated card, scrolling (M)"],
	["2weeks", "2 weeks", "Two weeks side by side — the arrows, and , and ., step one week at a time (2)"],
	["week", "Week", "One week at a time — , and . step weeks (W)"],
	["5days", "Work week", "One week as a planner page: Monday to Wednesday down the left, Thursday and Friday down the right, the weekend sharing the last slot — , and . step weeks (5)"],
	["day", "Day", "One day at a time, filling the pane — , and . step days (D)"],
];

export const CALENDAR_RANGE_ICONS: Record<CalendarRange, [string, string]> = {
	month: ["calendar", "calendar"],
	"2weeks": ["columns-2", "calendar-range"],
	week: ["calendar-range", "calendar-days"],
	"5days": ["layout-panel-left", "calendar-days"],
	day: ["calendar-days", "calendar"],
};

/** The key that picks each range while the Calendar is showing. */
export const CALENDAR_RANGE_KEYS: Record<CalendarRange, string> = {
	month: "M",
	"2weeks": "2",
	week: "W",
	"5days": "5",
	day: "D",
};

export type DeckSort = "recent" | "name-asc" | "name-desc" | "modified" | "created";

export const DECK_SORT_LABELS: [DeckSort, string][] = [
	["recent", "Recent"],
	["name-asc", "File name A → Z"],
	["name-desc", "File name Z → A"],
	["modified", "Modified"],
	["created", "Created"],
];

/** "live" renders markdown while editing, "source" shows it highlighted — both via
 * Obsidian's editor, falling back to "plain" (a bare textarea) if it's unavailable. */
export type EditorMode = "live" | "source" | "plain";

export interface SectionCardsSettings {
	filePath: string;
	/** A note with a remembered cards view reopens in the cards view, not the editor. */
	autoOpenCards: boolean;
	/** Set once the reopen-as-cards default (on) has been applied to this install: it
	 * shipped off, and every install saved that off, so it's switched on a single time. */
	autoOpenCardsDefaulted?: boolean;
	/** An "Open as cards" button in every note's top-right, swapping that tab to the cards view. */
	noteCardsButton: boolean;
	/** "Open section card file" and "Open default note as cards" on Obsidian's New tab screen. */
	newTabActions: boolean;
	/** The core Daily notes plugin's command opens today's card in the default note. */
	dailyNotesCommand: boolean;
	headingLevel: number;
	/** Heading dropdown lists only the levels the open note contains (else always H1–H6). */
	dynamicLevelOptions: boolean;
	sortOrder: SortOrder;
	cardMaxHeight: number;
	/** Card text size as a percentage of the theme's sizes (100 = theme default). */
	fontScale: number;
	/** Divider-bar text size, percent — independent of the card text scale. */
	dividerFontScale: number;
	newCardFormat: string;
	newCardPlacement: Placement;
	/** "Open today's section" in a note that doesn't use dates opens (creating if
	 * needed) the card with this title instead. Empty: just open the note. */
	undatedSection: string;
	/** Show text above the file's first heading as its own card. */
	unfiledEnabled: boolean;
	/** Set once the unfiled card's default (on) has been applied to this install, as with
	 * autoOpenCardsDefaulted: it shipped off, and every install saved that off. */
	unfiledDefaulted?: boolean;
	/** Show the note's properties (frontmatter) as a card of their own, first on the wall. */
	propertiesEnabled: boolean;
	/** That card's display-only title. */
	propertiesTitle: string;
	/** Display-only title for that card; never written into the note. */
	unfiledTitle: string;
	/** Scroll today's card into view when a note first renders in the view. */
	jumpToToday: boolean;
	/** Keep the pinned band on screen while the rest of the cards scroll. */
	stickyPinned: boolean;
	/** Mark cards holding open tasks due today (amber) or overdue (red): a badge and an edge. */
	dueTaskMarks: boolean;
	/** Cards with a back-side marker in their body get a flip button; the text below
	 * the marker is hidden from the front and shown on the back. */
	flipEnabled: boolean;
	/** The line that, on its own, starts a card's back (trimmed, exact match). */
	flipMarker: string;
	taskDoneDate: boolean;
	/** Route task toggles through the Tasks plugin when it's installed, so recurring
	 * tasks spawn their next occurrence and done dates follow its settings. */
	tasksToggle: boolean;
	/** Whether ticking a task also strikes through the items nested beneath it. */
	strikeNestedUnderDone: boolean;
	/** Emoji written at the start of a line by right-click → "Add star"; the starred-only
	 * toggle and the block tagging match against it. Stored in the note as literal text. */
	starEmoji: string;
	/** Full toolbar with text labels, or the compact one-line version for narrow panes. */
	toolbarStyle: "full" | "compact";
	/** First day of the Calendar layout's weeks; "language" follows the language default.
	 * Monday by default, so the Week range's weekend band holds a Saturday and its Sunday. */
	weekStart: "language" | "sunday" | "monday";
	/** Calendar feeds: the heading a day's events go under, inside the day's card. */
	feedHeading: string;
	/** Calendar feeds: where a card's feed heading goes when it doesn't have one yet. */
	feedPlacement: "top" | "bottom";
	/** Calendar feeds: events written as open tasks ("- [ ]") rather than plain bullets. */
	feedAsTasks: boolean;
	/** Calendar feeds: update today's card from the note's feed when the note opens. */
	feedAutoUpdate: boolean;
	/** Calendar feeds: when the note opens, fill every day from today on from its feed,
	 * making cards for the days with events that have none. */
	feedAutoAdd: boolean;
	/** Calendar feeds: how far ahead "add all future events" goes — the last choice made
	 * in its dialog, and what the automatic update uses. */
	feedFutureLimit: FeedFutureLimit;
	/** Calendar feeds: the range's first and last day (ISO days) when the limit is
	 * "range". Empty or unreadable: 365 days from today instead. */
	feedFutureStart: string;
	feedFutureEnd: string;
	/** Extra date-detection pattern: a moment format, optionally wrapped in `*`
	 * wildcards standing for text before/after the date. Empty = built-ins only. */
	dateDetectFormat: string;
	/** Card editor flavour: Obsidian's live-preview editor, or the plain textarea. */
	editorMode: EditorMode;
	/** Commit an open card editor whenever the wall re-renders out from under it
	 * (switching notes or layouts, opening the Deck, an external change) instead of
	 * discarding the typing. Escape on an edited card asks before discarding. */
	saveOnLeave: boolean;
	/** Ask before a card dragged onto another's body is nested into it. */
	confirmNest: boolean;
	/** Periodically write an open card editor's content back to the note. */
	autosaveEnabled: boolean;
	/** Minutes between autosaves while a card editor is open. */
	autosaveMinutes: number;
	layout: Layout;
	/** Hierarchy layout: show a second badge per column row counting its unfinished tasks. */
	hierTaskCounts: boolean;
	/** The nine card colors as configured (label + hex per slot); see CARD_COLORS. */
	palette: PaletteColor[];
	/** How many note thumbnails the Deck shows (pinned first, then most recent). */
	deckCount: number;
	/** How the Deck's thumbnails are ordered. */
	deckSort: DeckSort;
	/** The Deck's own background (image, veil, brightness, saturation) — a look of its
	 * own, apart from whichever note the toolbar's picker holds. */
	deckBackground?: BackgroundStore;
	/** Notes recently opened in the cards view, newest first — the right-click menu's
	 * quick-switch section shows the top of this list. */
	recentFiles: string[];
	/** Quick-switch entries pinned in place; only unpinned slots rotate with history. */
	pinnedRecentFiles: string[];
	/** Remembered view per note, keyed by vault path. Lives here, never in the note. */
	perFile: Record<string, PerFileView>;
}

/** A note's remembered view plus, for the canvas layouts, its placements: Custom Grid
 * cards by heading line, Images previews by image path (or URL, for external images). */
export interface PerFileView extends ViewSettings {
	customGrid?: Record<string, CardRect>;
	customZoom?: number;
	imagesGrid?: Record<string, CardRect>;
	imagesZoom?: number;
	linksGrid?: Record<string, CardRect>;
	linksZoom?: number;
	/** Day Planner: per card (heading line), each line's column and height by line key. */
	planner?: Record<string, Record<string, PlannerSlot>>;
	/** Layouts switched off for this note: left out of the dropdown, the menus, and the L cycle. */
	hiddenLayouts?: Layout[];
	/** The canvases' tray (the list of what isn't on the canvas) folded to a slim strip. */
	trayCollapsed?: boolean;
	/** The hierarchy columns pane's width in px, set by dragging its edge; unset means
	 * the columns' natural width. */
	hierWidth?: number;
	/** Table: cell text wraps onto several lines instead of one clipped line. */
	tableWrap?: boolean;
	/** Tree: nodes show as much of their text as fits the pane, not one clipped line. */
	treeFull?: boolean;
	/** Heatmap: the span shown, what shades a day, and the tag when that's a tag. */
	heatRange?: HeatRange;
	heatMetric?: HeatMetric;
	heatTag?: string;
	/** Custom Grid arrangements saved under a name (tray → save), with their backgrounds. */
	savedLayouts?: Record<string, SavedCanvasLayout>;
	/** The saved layout last applied or saved, shown in the tray's switcher. */
	activeSavedLayout?: string;
	/** Document setup: what each heading level holds (☰ → Document setup…). */
	levels?: DocumentLevels;
	/** Headings pinned to the top of the card wall, in the order they were pinned. */
	pinned?: string[];
	/** Whether this note's headings name dates (today highlight, jump-to-date). Unset
	 * means "decide from the note": on when any heading looks like a date. */
	containsDates?: boolean;
	/** Per-card colors by heading line; values are CARD_COLORS names. */
	colors?: Record<string, string>;
	/** The color of this note's cards tab, a CARD_COLORS name (right-click the tab). */
	tabColor?: string;
	/** Cards showing their back (Card Flip), by heading line. */
	flipped?: string[];
	/** Cards collapsed to their title bar, by heading line. */
	collapsed?: string[];
	/** Divider groups folded to their bar, by the bar's key (heading line or bucket). */
	collapsedDividers?: string[];
	/** Dated cards hidden relative to today (menu → Hide future / past dates). */
	hideFutureDates?: boolean;
	hidePastDates?: boolean;
	/** Note whose contents pre-fill the body of every new card made for this note. */
	templatePath?: string;
	/** Vault path of the image shown behind this note's card wall (menu → Background). */
	backgroundImage?: string;
	/** How faded the background image is, 0 (fully visible) to 100 (invisible). */
	backgroundDim?: number;
	/** Background image brightness in percent, 0–200; unset = 100 (untouched). */
	backgroundBrightness?: number;
	/** Background image saturation in percent, 0–100; unset = 100 (untouched). */
	backgroundSaturation?: number;
	/** This note's heading-name format for new cards, overriding the global default. */
	newCardFormat?: string;
	/** This note's calendar feed: an iCal (.ics) address whose events fill a day's card.
	 * Kept here, in the plugin's data, not in the note — it's usually a secret address. */
	calendarFeed?: string;
}

/** The bit of view state that is remembered per note. */
export interface ViewSettings {
	layout: Layout;
	headingLevel: number;
	sortOrder: SortOrder;
	/** Hierarchy columns toggled on: drill-down heading columns beside the card pane. */
	hierarchy?: boolean;
	/** Section dividers toggled on: a collapsible bar per heading above the card level. */
	sections?: boolean;
	/** Starred-only toggled on: only starred lines (and the cards holding them) show. */
	starredOnly?: boolean;
	/** Tasks layout: which task states show — everything, open only, or done only. */
	taskFilter?: TaskFilter;
	/** Divider bars over buckets: first tag, date, open-task count, stars, or length. */
	groupBy?: GroupBy;
	/** Divider bars in reverse order: the last heading (or bucket) leads the wall. */
	sectionsReversed?: boolean;
	/** Calendar layout: whole months, one week, or one day. */
	calendarRange?: CalendarRange;
}

/** The Tasks layout's complete/incomplete filter. */
export type TaskFilter = "all" | "open" | "done";

/** Group-by: divider bars over buckets of cards, instead of (or as well as) ancestor headings. */
export type GroupBy = "none" | "tag" | "date" | "tasks" | "stars" | "length";

export const GROUP_BY_LABELS: [GroupBy, string][] = [
	["none", "None"],
	["tag", "Tag"],
	["date", "Date"],
	["tasks", "Open tasks"],
	["stars", "Stars"],
	["length", "Length"],
];

/**
 * The card color palette's nine slots. Slot names key the stored per-card choice and the
 * CSS swatch rules, so they never change — the settings can restyle a slot's label and
 * color, and every card already wearing it follows along.
 */
export const CARD_COLORS: [name: string, label: string, hex: string][] = [
	["red", "Red", "#e05252"],
	["orange", "Orange", "#eb8c34"],
	["yellow", "Yellow", "#d4aa14"],
	["green", "Green", "#4ca85a"],
	["cyan", "Cyan", "#2ca0c6"],
	["blue", "Blue", "#4c82eb"],
	["purple", "Purple", "#9b6ee6"],
	["pink", "Pink", "#e26eaa"],
	["gray", "Grey", "#848c94"],
];

/** One palette slot as the user configured it. */
export interface PaletteColor {
	label: string;
	hex: string;
}

/** Ready-made palettes for the settings' preset dropdown, nine colors each. */
export const PALETTE_PRESETS: { name: string; colors: PaletteColor[] }[] = [
	{ name: "Default", colors: CARD_COLORS.map(([, label, hex]) => ({ label, hex })) },
	{
		name: "Catppuccin Mocha",
		colors: [
			{ label: "Red", hex: "#f38ba8" },
			{ label: "Peach", hex: "#fab387" },
			{ label: "Yellow", hex: "#f9e2af" },
			{ label: "Green", hex: "#a6e3a1" },
			{ label: "Sky", hex: "#89dceb" },
			{ label: "Blue", hex: "#89b4fa" },
			{ label: "Mauve", hex: "#cba6f7" },
			{ label: "Pink", hex: "#f5c2e7" },
			{ label: "Overlay", hex: "#7f849c" },
		],
	},
	{
		name: "Nord",
		colors: [
			{ label: "Aurora red", hex: "#bf616a" },
			{ label: "Aurora orange", hex: "#d08770" },
			{ label: "Aurora yellow", hex: "#ebcb8b" },
			{ label: "Aurora green", hex: "#a3be8c" },
			{ label: "Frost teal", hex: "#8fbcbb" },
			{ label: "Frost blue", hex: "#5e81ac" },
			{ label: "Aurora purple", hex: "#b48ead" },
			{ label: "Frost light", hex: "#88c0d0" },
			{ label: "Polar night", hex: "#4c566a" },
		],
	},
	{
		name: "Solarized",
		colors: [
			{ label: "Red", hex: "#dc322f" },
			{ label: "Orange", hex: "#cb4b16" },
			{ label: "Yellow", hex: "#b58900" },
			{ label: "Green", hex: "#859900" },
			{ label: "Cyan", hex: "#2aa198" },
			{ label: "Blue", hex: "#268bd2" },
			{ label: "Violet", hex: "#6c71c4" },
			{ label: "Magenta", hex: "#d33682" },
			{ label: "Base", hex: "#839496" },
		],
	},
	{
		name: "Gruvbox",
		colors: [
			{ label: "Red", hex: "#cc241d" },
			{ label: "Orange", hex: "#d65d0e" },
			{ label: "Yellow", hex: "#d79921" },
			{ label: "Green", hex: "#98971a" },
			{ label: "Aqua", hex: "#689d6a" },
			{ label: "Blue", hex: "#458588" },
			{ label: "Purple", hex: "#b16286" },
			{ label: "Bright purple", hex: "#d3869b" },
			{ label: "Gray", hex: "#928374" },
		],
	},
	{
		name: "Dracula",
		colors: [
			{ label: "Red", hex: "#ff5555" },
			{ label: "Orange", hex: "#ffb86c" },
			{ label: "Yellow", hex: "#f1fa8c" },
			{ label: "Green", hex: "#50fa7b" },
			{ label: "Cyan", hex: "#8be9fd" },
			{ label: "Comment", hex: "#6272a4" },
			{ label: "Purple", hex: "#bd93f9" },
			{ label: "Pink", hex: "#ff79c6" },
			{ label: "Current line", hex: "#44475a" },
		],
	},
	{
		name: "Pastel",
		colors: [
			{ label: "Rose", hex: "#eaa1a6" },
			{ label: "Peach", hex: "#f5c39a" },
			{ label: "Lemon", hex: "#efe1a0" },
			{ label: "Mint", hex: "#a8d8b9" },
			{ label: "Sky", hex: "#a3d5e8" },
			{ label: "Periwinkle", hex: "#aab8e8" },
			{ label: "Lilac", hex: "#c9aee5" },
			{ label: "Blush", hex: "#f0bcd5" },
			{ label: "Stone", hex: "#b8bcc2" },
		],
	},
];

/** "#rgb"/"#rrggbb" → "r, g, b" for the rgba(var(--sfsc-c), α) rules; null when invalid. */
export function hexToTriplet(hex: string): string | null {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
	if (!m) return null;
	let digits = m[1];
	if (digits.length === 3) digits = digits.replace(/./g, (c) => c + c);
	const n = parseInt(digits, 16);
	return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/**
 * Black or white, whichever reads better on the given color (YIQ perceived brightness).
 * Biased strongly toward white: mid-tone colors read as dark bars inside a dark theme,
 * so only genuinely pale colors (pastels, near-whites) flip the foreground to black.
 */
export function contrastForeground(hex: string): string {
	const triplet = hexToTriplet(hex);
	if (!triplet) return "#ffffff";
	const [r, g, b] = triplet.split(", ").map(Number);
	return (r * 299 + g * 587 + b * 114) / 1000 >= 200 ? "#000000" : "#ffffff";
}

/**
 * The light-theme counterpart: dark text like the theme's own bars, unless the color
 * is genuinely dark. Colored bars sit on a light page there, so the bias reverses —
 * the threshold sits near the point where black and white text read equally well.
 */
export function contrastForegroundLight(hex: string): string {
	const triplet = hexToTriplet(hex);
	if (!triplet) return "#000000";
	const [r, g, b] = triplet.split(", ").map(Number);
	return (r * 299 + g * 587 + b * 114) / 1000 >= 110 ? "#000000" : "#ffffff";
}

/**
 * The palette as configured: saved entries over the slot defaults, always nine slots.
 * Blank labels and unparseable colors fall back per field, so old or hand-edited data
 * can't blank out a slot.
 */
export function normalizePalette(saved: Partial<PaletteColor>[] | undefined): PaletteColor[] {
	return CARD_COLORS.map(([, label, hex], i) => {
		const entry = saved?.[i];
		return {
			label: entry?.label?.trim() || label,
			hex: entry?.hex && hexToTriplet(entry.hex) ? entry.hex : hex,
		};
	});
}

export const DEFAULT_SETTINGS: SectionCardsSettings = {
	filePath: "Daily Notes 2026.md",
	autoOpenCards: true,
	noteCardsButton: true,
	newTabActions: true,
	dailyNotesCommand: false,
	headingLevel: 3,
	dynamicLevelOptions: true,
	sortOrder: "asc",
	cardMaxHeight: 320,
	fontScale: 100,
	dividerFontScale: 100,
	newCardFormat: "YYYY-MM-DD, dddd",
	newCardPlacement: "logical",
	undatedSection: "",
	unfiledEnabled: true,
	propertiesEnabled: false,
	propertiesTitle: "Properties",
	unfiledTitle: "_Unfiled_",
	jumpToToday: true,
	stickyPinned: true,
	dueTaskMarks: true,
	flipEnabled: true,
	flipMarker: "%% flip %%",
	taskDoneDate: true,
	tasksToggle: true,
	strikeNestedUnderDone: true,
	starEmoji: "⭐",
	toolbarStyle: "compact",
	weekStart: "monday",
	feedHeading: "Calendar",
	feedPlacement: "bottom",
	feedAsTasks: false,
	feedAutoUpdate: false,
	feedAutoAdd: false,
	feedFutureLimit: "days",
	feedFutureStart: "",
	feedFutureEnd: "",
	dateDetectFormat: "",
	editorMode: "live",
	saveOnLeave: true,
	confirmNest: true,
	autosaveEnabled: true,
	autosaveMinutes: 5,
	layout: "grid",
	hierTaskCounts: true,
	palette: CARD_COLORS.map(([, label, hex]) => ({ label, hex })),
	deckCount: 5,
	deckSort: "recent",
	recentFiles: [],
	pinnedRecentFiles: [],
	perFile: {},
};

/**
 * Which view a note opens with: its remembered settings first, then whatever the
 * workspace restored for this tab, then the global defaults (layout "grid" out of the box).
 */
export function resolveViewSettings(
	saved: Partial<ViewSettings> | undefined,
	fromState: Partial<ViewSettings>,
	defaults: ViewSettings,
): ViewSettings {
	const resolved: ViewSettings = {
		layout: saved?.layout ?? fromState.layout ?? defaults.layout,
		headingLevel: saved?.headingLevel ?? fromState.headingLevel ?? defaults.headingLevel,
		sortOrder: saved?.sortOrder ?? fromState.sortOrder ?? defaults.sortOrder,
		hierarchy: saved?.hierarchy ?? fromState.hierarchy ?? defaults.hierarchy ?? false,
		sections: saved?.sections ?? fromState.sections ?? defaults.sections ?? false,
		starredOnly: saved?.starredOnly ?? fromState.starredOnly ?? defaults.starredOnly ?? false,
		taskFilter: saved?.taskFilter ?? fromState.taskFilter ?? defaults.taskFilter ?? "all",
		groupBy: saved?.groupBy ?? fromState.groupBy ?? defaults.groupBy ?? "none",
		calendarRange: saved?.calendarRange ?? fromState.calendarRange ?? defaults.calendarRange ?? "month",
	};
	// Only stored when on, so views saved before the option existed read the same.
	if (saved?.sectionsReversed ?? fromState.sectionsReversed ?? defaults.sectionsReversed) resolved.sectionsReversed = true;
	// Hierarchy briefly shipped as a layout; stored views from then become grid + columns.
	if ((resolved.layout as string) === "hierarchy") {
		resolved.layout = "grid";
		resolved.hierarchy = true;
	}
	// Sections did too; stored views from then become grid + divider bars.
	if ((resolved.layout as string) === "sections") {
		resolved.layout = "grid";
		resolved.sections = true;
	}
	// The Heatmap and the Dashboard were layouts too; they're in the dashboard sidebar
	// now, beside any layout.
	if ((resolved.layout as string) === "heatmap" || (resolved.layout as string) === "dashboard") resolved.layout = "grid";
	// The divider bars and the hierarchy columns both group by the ancestor headings —
	// never both at once. The columns win a stale both-on state.
	if (resolved.hierarchy) resolved.sections = false;
	return resolved;
}
