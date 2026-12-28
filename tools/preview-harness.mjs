// Renders the plugin's real DOM structure into standalone HTML files — one per layout —
// so they can be screenshotted in headless Chrome with Obsidian's app.css loaded.
//
// Usage:
//   node test/run.mjs                      # builds test/.tmp/main.js (the parse bundle)
//   node tools/asar-extract.mjs <obsidian.asar> app.css   # run inside the out dir
//   node tools/preview-harness.mjs <outdir>
//   chrome --headless=new --screenshot=grid.png --window-size=1280,760 <outdir>/grid.html
//
// The HTML mirrors the classes and nesting main.ts builds (toolbar with the filter box,
// pinned band, grid/tray/zoom for the Custom Grid) plus an inline script that replays
// layoutMasonry/insertRowRules, so styles.css lays the cards out exactly like the app.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parseCards, sortSections, parseAncestorHeadings, hierarchyColumnItems, groupByAncestor, HIER_GAP_KEY, openTaskCount, plannerCards, plannerColumnSplit, plannerCardWeight } from "../test/.tmp/main.js";

const OUT_DIR = process.argv[2] ?? "harness-out";
const here = path.dirname(fileURLToPath(import.meta.url));
const notePath = process.env.NOTE ?? path.join(here, "..", "sample-vault", "Daily Notes 2026.md");
const LEVEL = Number(process.env.LEVEL ?? 3);
const SORT = process.env.SORT ?? "desc";
/** The card highlighted as "today" — the newest date in the sample vault. */
const TODAY = process.env.TODAY ?? "2026-08-06";

const note = fs.readFileSync(notePath, "utf8");
const sections = sortSections(parseCards(note.split(/\r?\n/), LEVEL, null), SORT);
/** Whether the note's headings name days — drives the toolbar's dates controls. */
const NOTE_HAS_DATES = sections.some((s) => /\d{4}-\d{2}-\d{2}/.test(s.title));
/** Whether the note has a starred line — the toolbar's star button shows only then. */
const NOTE_HAS_STARS = note.includes("⭐");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s) =>
	// A trailing ^block-id (a calendar feed's tag, say) is hidden in reading view.
	esc(s.replace(/\s\^[A-Za-z0-9-]+\s*$/, ""))
		.replace(/\[\[([^\]]+)\]\]/g, (_, t) => `<a class="internal-link" data-href="${t}" href="${t}">${t}</a>`)
		.replace(/(^|\s)(#[\w/-]+)/g, (_, sp, tag) => `${sp}<a href="${tag}" class="tag" target="_blank" rel="noopener">${tag}</a>`)
		.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
		.replace(/\*([^*]+)\*/g, "<em>$1</em>");

const TASK = /^(\s*)- (?:\[([ x])\] )?(.*)$/;

/** Approximate Obsidian's reading-view DOM for the constructs in the sample vault:
 * paragraphs, task lists with one level of nesting, #tags, [[wikilinks]]. */
function renderBody(md) {
	const lines = md.split("\n");
	const out = [];
	let i = 0;
	const li = (mark, text, kidsHtml = "") => {
		const isTask = mark !== undefined;
		const checked = mark === "x";
		const box = isTask ? `<input type="checkbox" class="task-list-item-checkbox"${checked ? " checked" : ""}> ` : "";
		const cls = isTask ? ` class="task-list-item${checked ? " is-checked" : ""}" data-task="${checked ? "x" : " "}"` : "";
		return `<li${cls}>${box}${inline(text)}${kidsHtml}</li>`;
	};
	while (i < lines.length) {
		if (!lines[i].trim()) {
			i++;
			continue;
		}
		// A heading inside the body (a calendar feed's "#### Calendar", a subsection).
		const h = /^(#{1,6})\s+(.*)$/.exec(lines[i]);
		if (h) {
			out.push(`<h${h[1].length} dir="auto">${inline(h[2])}</h${h[1].length}>`);
			i++;
			continue;
		}
		const m = TASK.exec(lines[i]);
		if (m && !m[1]) {
			out.push('<ul class="contains-task-list">');
			while (i < lines.length) {
				const t = TASK.exec(lines[i]);
				if (!t || t[1]) break;
				const kids = [];
				let j = i + 1;
				for (; j < lines.length; j++) {
					const k = TASK.exec(lines[j]);
					if (k && k[1]) kids.push(k);
					else break;
				}
				const kidsHtml = kids.length
					? '<ul class="contains-task-list">' + kids.map((k) => li(k[2], k[3])).join("") + "</ul>"
					: "";
				out.push(li(t[2], t[3], kidsHtml));
				i = j;
			}
			out.push("</ul>");
		} else {
			const para = [];
			while (i < lines.length && lines[i].trim() && !TASK.exec(lines[i]) && !/^#{1,6}\s/.test(lines[i])) para.push(lines[i++]);
			out.push(`<p dir="auto">${inline(para.join(" "))}</p>`);
		}
	}
	return out.join("\n");
}

/** Header buttons exist on every card (hidden until hover), in renderCard's order: the
 * due badge, collapse, pin, and untray (which hugs the title's left in Custom Grid), then
 * the action strip that overlays from the right edge. Cards with a back (see splitFaces)
 * get the flip button too. */
/* The title bar's icons, copied from a live card: hidden until hover on the desktop, but
   shown in the title row on a phone, where there's no hover. */
const CARD_ICONS = {
	collapse: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-chevron-up"><path d="m18 15-6-6-6 6"></path></svg>`,
	pin: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-pin"><path d="M12 17v5"></path><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"></path></svg>`,
	untray: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-x"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>`,
	quickadd: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-plus"><path d="M5 12h14"></path><path d="M12 5v14"></path></svg>`,
	color: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-palette"><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"></path><circle cx="13.5" cy="6.5" r="0.5" fill="currentColor"></circle><circle cx="17.5" cy="10.5" r="0.5" fill="currentColor"></circle><circle cx="6.5" cy="12.5" r="0.5" fill="currentColor"></circle><circle cx="8.5" cy="7.5" r="0.5" fill="currentColor"></circle></svg>`,
	del: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-trash-2"><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`,
	big: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-zoom-in"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line><line x1="11" y1="8" x2="11" y2="14"></line><line x1="8" y1="11" x2="14" y2="11"></line></svg>`,
	open: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-external-link"><path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path></svg>`,
};
const headerButtons = (flip) =>
	`<div class="sfsc-due-badge is-hidden"></div><button class="section-card-collapse">${CARD_ICONS.collapse}</button><button class="section-card-pin">${CARD_ICONS.pin}</button>${MOBILE ? `<button class="section-card-more">${MORE_ICON}</button>` : ""}<button class="section-card-untray">${CARD_ICONS.untray}</button><div class="section-card-actions"><button class="section-card-quickadd">${CARD_ICONS.quickadd}</button><button class="section-card-color">${CARD_ICONS.color}</button><button class="section-card-delete">${CARD_ICONS.del}</button><button class="section-card-big">${CARD_ICONS.big}</button>${MOBILE ? "" : `<button class="section-card-sticky">${STICKY_BTN_ICON}</button>`}<button class="section-card-open">${CARD_ICONS.open}</button>${flip ? '<button class="section-card-flip"></button>' : ""}</div>`;

/** Card Flip: the back-side marker (settings default) and, for staging, the titles of
 * the cards to show flipped over — FLIPPED="mitochondrion,Ohm" matches by substring. */
const FLIP_MARKER = (process.env.FLIP_MARKER ?? "%% flip %%").trim().toLowerCase();
const FLIPPED = (process.env.FLIPPED ?? "").split(",").map((t) => t.trim()).filter(Boolean);

/** Mirrors splitCardFaces (minus the fence skipping the sample notes don't need). */
function splitFaces(body) {
	const lines = body.split("\n");
	const at = lines.findIndex((l) => l.trim().toLowerCase() === FLIP_MARKER);
	if (at < 0) return { front: body, back: null };
	return { front: lines.slice(0, at).join("\n").replace(/\s+$/, ""), back: lines.slice(at + 1).join("\n") };
}

function cardHtml(s, { maxHeight = null, placed = null, hierHidden = false } = {}) {
	const today = s.title.includes(TODAY) ? " is-today" : "";
	const placedCls = (placed ? " is-placed" : "") + (hierHidden ? " is-hier-hidden" : "");
	const style = placed ? ` style="left:${placed.x}px;top:${placed.y}px;width:${placed.w}px;height:${placed.h}px"` : "";
	const bodyStyle = maxHeight ? ` style="max-height: ${maxHeight}px;"` : "";
	const faces = splitFaces(s.body);
	const flipped = faces.back !== null && FLIPPED.some((t) => s.title.includes(t));
	const placeholder = faces.back !== null ? "Nothing on the front — flip the card over." : "Empty section — click to add content.";
	const backHtml =
		faces.back !== null
			? `\n\t<div class="section-card-body section-card-back markdown-rendered"${bodyStyle}>${renderBody(faces.back)}</div>`
			: "";
	return `<div class="section-card${today}${placedCls}${flipped ? " is-flipped" : ""}"${style} draggable="true">
	<div class="section-card-header is-click-select">
		<div class="section-card-title">${esc(s.title || "(untitled)")}</div><div class="sfsc-task-count">${(s.body.match(/^\s*- \[[ x]\]/gm) || []).length}</div>${headerButtons(faces.back !== null)}
	</div>
	<div class="section-card-body markdown-rendered"${bodyStyle}>${renderBody(faces.front) || `<div class="section-card-placeholder">${placeholder}</div>`}</div>${backHtml}
</div>`;
}

const DECK_ICON = `<svg viewBox="0 0 100 100" class="svg-icon" width="16" height="16"><g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="9" width="12" height="12.5" rx="2"/><path d="M5.5 6h10a2 2 0 0 1 2 2v10"/><path d="M8.5 3h10a2 2 0 0 1 2 2v10"/></g></svg>`;

const LAYOUT_LABELS = { grid: "Grid", aligned: "Grid Aligned", tight: "Tight", tasks: "Tasks Only", horizontal: "Horizontal", vertical: "Vertical", rolodex: "Rolodex", planner: "Day Planner", custom: "Custom Grid", images: "Images", links: "Links", calendar: "Calendar", heatmap: "Heatmap" };
const SORT_LABELS = { asc: "A → Z", desc: "Z → A", doc: "Document order" };
/* On the Calendar the sort control orders the months instead of the cards. */
const CAL_SORT_LABELS = { asc: "Ascending", desc: "Descending", doc: "Ascending" };
/* CAL_RANGE=month|week|day stages the Calendar's range picker — the whole scrolling
   wall of months, one week, or one day. CAL_ANCHOR=<ISO> picks which one. */
const CAL_RANGE = process.env.CAL_RANGE ?? "month";
const CAL_RANGE_LABELS = { month: "Month", "2weeks": "2 weeks", week: "Week", "5days": "Work week", day: "Day" };

/* The canvas tray's fold, save-layout and delete-layout icons, and the Day Planner's
   sticky-window icon, copied from the live app. */
const TRAY_TOGGLE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-chevron-right"><path d="m9 18 6-6-6-6"></path></svg>`;
const SAVE_LAYOUT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"></path><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"></path><path d="M7 3v4a1 1 0 0 0 1 1h7"></path></svg>`;
const DELETE_LAYOUT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-trash-2"><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>`;
const STICKY_BTN_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-sticky-note"><path d="M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z"></path><path d="M15 3v5a1 1 0 0 0 1 1h5"></path></svg>`;
/** The layouts that place every card themselves: no Group picker in their toolbar. */
const OWNS_PLACEMENT = ["custom", "images", "links", "calendar", "heatmap", "rolodex", "planner"];
/* The star and hide-dates icons, copied from the live toolbar's markup. */
const STAR_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-star"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"></path></svg>`;
const HIDE_FUTURE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-calendar-arrow-down"><path d="m14 18 4 4 4-4"></path><path d="M16 2v4"></path><path d="M18 14v8"></path><path d="M21 11.354V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.343"></path><path d="M3 10h18"></path><path d="M8 2v4"></path></svg>`;
const HIDE_PAST_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-calendar-arrow-up"><path d="m14 18 4-4 4 4"></path><path d="M16 2v4"></path><path d="M18 22v-8"></path><path d="M21 11.343V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9"></path><path d="M3 10h18"></path><path d="M8 2v4"></path></svg>`;
const CAL_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-calendar-days"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/></svg>`;
const CHEVRON_LEFT = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-chevron-left"><path d="m15 18-6-6 6-6"/></svg>`;
const CHEVRON_RIGHT = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-chevron-right"><path d="m9 18 6-6-6-6"/></svg>`;
const MINUS_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-minus"><path d="M5 12h14"/></svg>`;
const PLUS_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-plus"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`;
const MENU_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-menu"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></svg>`;
const TEMPLATE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-layout-template"><rect width="18" height="7" x="3" y="3" rx="1"/><rect width="9" height="7" x="3" y="14" rx="1"/><rect width="5" height="7" x="16" y="14" rx="1"/></svg>`;

/** Mirrors buildToolbar: Heading+Filter on the left, date controls mid-bar, then the
 * View mode toggle, Layout/Sort, and the action buttons on the right.
 * mode: "default" | "hier" | "sections" — which View mode segment is active. */
function toolbarHtml(layout, mode = "default") {
	const seg = (label, key) =>
		`<button${mode === key ? ' class="is-active"' : ""}${["custom", "images", "links", "calendar", "heatmap"].includes(layout) ? " disabled" : ""}>${label}</button>`;
	// The Calendar hides the dates checkbox (redundant there), as does the Images
	// canvas (dates mean nothing to pictures); styles.css hides the Card level and
	// filter controls via the layout class.
	const datesHidden = ["calendar", "heatmap", "images", "links"].includes(layout) ? " is-hidden" : "";
	return `<div class="section-cards-toolbar${MOBILE ? " is-compact" : ""}">
	<div class="section-cards-cluster section-cards-cluster-left">
	<button class="section-cards-icon-btn section-cards-menu-btn">${MENU_ICON}</button>
	<button class="section-cards-icon-btn section-cards-deck-btn">${DECK_ICON}</button>
	<button class="section-cards-file-btn"><span>${path.basename(notePath)}</span></button>
	<button class="sfsc-picker-btn section-cards-layout-btn${process.env.LAYOUT_POP ? " is-open" : ""}"><span class="sfsc-picker-btn-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg></span><span class="sfsc-picker-btn-label">${LAYOUT_LABELS[layout]}</span><span class="sfsc-picker-btn-chevron"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m6 9 6 6 6-6"/></svg></span></button>
	${layout === "calendar" ? `<div class="section-cards-control section-cards-calrange-control"><button class="sfsc-picker-btn section-cards-calrange-btn"><span class="sfsc-picker-btn-icon">${CAL_ICON}</span><span class="sfsc-picker-btn-label">${CAL_RANGE_LABELS[CAL_RANGE]}</span><span class="sfsc-picker-btn-chevron">${CHEVRON_ICON}</span></button></div>` : ""}
	<div class="section-cards-control section-cards-level-control"><button class="sfsc-picker-btn section-cards-level-btn"${["calendar", "heatmap"].includes(layout) ? " disabled" : ""}><span class="sfsc-picker-btn-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="M6 12h12"/><path d="M6 20V4"/><path d="M18 20V4"/></svg></span><span class="sfsc-picker-btn-label">H${LEVEL}</span><span class="sfsc-picker-btn-chevron"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m6 9 6 6 6-6"/></svg></span></button></div>
	<div class="section-cards-control section-cards-filter"><input type="text" class="section-cards-filter-input" placeholder="Filter…" spellcheck="false"><button class="section-cards-filter-clear"></button></div>
	${NOTE_HAS_STARS ? `<button class="section-cards-icon-btn section-cards-star-btn">${STAR_ICON}</button>` : ""}
	<div class="section-cards-spacer"></div>
	</div>
	<div class="section-cards-cluster section-cards-cluster-mid">
	<div class="section-cards-control">
		<div class="section-cards-jump-date${NOTE_HAS_DATES && !["heatmap", "images", "links"].includes(layout) ? "" : " is-hidden"}"><span class="section-cards-jump-anchor"><button class="section-cards-icon-btn section-cards-jump-btn">${CAL_ICON}</button><input class="section-cards-jump-input" type="date" aria-hidden="true" tabindex="-1"></span><button class="section-cards-icon-btn section-cards-datehide-btn">${HIDE_FUTURE_ICON}</button><button class="section-cards-icon-btn section-cards-datehide-btn">${HIDE_PAST_ICON}</button></div>
		<label class="section-cards-dates-label${datesHidden}"><span class="section-cards-label section-cards-dates-text">Dates</span><input type="checkbox" class="section-cards-dates-toggle"${NOTE_HAS_DATES ? " checked" : ""}></label>
	</div>
	</div>
	<div class="section-cards-cluster section-cards-cluster-right">
	<div class="section-cards-spacer"></div>
	<button class="section-cards-new-btn mod-cta">${MOBILE ? "+" : "+ New card"}</button>
	<div class="section-cards-control section-cards-mode-control"><button class="sfsc-picker-btn section-cards-mode-btn"><span class="sfsc-picker-btn-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><rect width="7" height="18" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/></svg></span><span class="sfsc-picker-btn-label">${mode === "hier" ? "Hierarchy view" : mode === "sections" ? "Divider view" : "Default view"}</span><span class="sfsc-picker-btn-chevron"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m6 9 6 6 6-6"/></svg></span></button></div>
	${layout === "calendar" && CAL_RANGE !== "month" ? "" : `<div class="section-cards-control section-cards-sort-control"><button class="sfsc-picker-btn section-cards-sort-btn"><span class="sfsc-picker-btn-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg></span><span class="sfsc-picker-btn-label">${(layout === "calendar" ? CAL_SORT_LABELS : SORT_LABELS)[SORT]}</span><span class="sfsc-picker-btn-chevron"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m6 9 6 6 6-6"/></svg></span></button></div>`}
	${OWNS_PLACEMENT.includes(layout) ? "" : `<div class="section-cards-control section-cards-group-control"><button class="sfsc-picker-btn section-cards-group-btn"><span class="sfsc-picker-btn-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg></span><span class="sfsc-picker-btn-label">None</span><span class="sfsc-picker-btn-chevron"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m6 9 6 6 6-6"/></svg></span></button></div>`}
	${layout === "tasks" ? `<div class="section-cards-control"><span class="section-cards-label">Tasks</span><select class="dropdown"><option>All</option></select></div>` : ""}
	<button class="section-cards-icon-btn section-cards-template-btn">${TEMPLATE_ICON}</button>
	
	${MOBILE ? "" : `<button class="section-cards-help-btn">?</button>`}
	</div>
</div>`;
}

/** Custom Grid: placed cards (snap 24, gap ≥12), the rest listed in the tray.
 * Override with PLACEMENTS='[{"x":48,"y":48,"w":312,"h":216},…]' to stage other scenes;
 * placements map onto the sorted sections in order. */
const PLACEMENTS = process.env.PLACEMENTS
	? JSON.parse(process.env.PLACEMENTS)
	: [
			{ x: 48, y: 48, w: 408, h: 480 },
			{ x: 480, y: 48, w: 312, h: 216 },
			{ x: 480, y: 288, w: 312, h: 240 },
		];

const CHEVRON_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-chevron-down"><path d="m6 9 6 6 6-6"/></svg>`;

/** The nav row the Week and Day ranges wear: an arrow each way, the range's name
 * between them, and the way back once it has walked off today. */
function calNavHtml(days) {
	const at = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
	const label = days.length === 1
		? at(days[0]).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })
		: `${at(days[0]).toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${at(days[days.length - 1]).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
	const today = days.includes(TODAY) ? "" : `<button class="sc-cal-nav-today">Today</button>`;
	return `<div class="sc-cal-nav"><button class="sc-cal-nav-arrow is-prev">${CHEVRON_LEFT}</button><div class="sc-cal-nav-label">${label}</div><button class="sc-cal-nav-arrow is-next">${CHEVRON_RIGHT}</button>${today}</div>`;
}

/** Replays layoutCalendar: a weekday header row, then per month a full-width label,
 * leading pads to the 1st's weekday column, and a cell per day — card or blank.
 * CAL_RANGE=week|day narrows that to one range under a nav row instead. */
function calendarHtml() {
	const byIso = new Map();
	for (const s of sections) {
		const iso = /\d{4}-\d{2}-\d{2}/.exec(s.title)?.[0];
		if (iso && !byIso.has(iso)) byIso.set(iso, s);
	}
	const isos = [...byIso.keys()].sort();
	// A note with no dated headings can't stage a calendar; an empty grid keeps the
	// page valid when another note is rendered via NOTE=.
	if (!isos.length) return `<div class="section-cards-pinned"></div>\n<div class="section-cards-grid"></div>\n<div class="section-cards-tray"></div>`;
	const [y0, m0] = isos[0].split("-").map(Number);
	const [y1, m1] = isos[isos.length - 1].split("-").map(Number);
	const months = [];
	for (let year = y0, month = m0; year < y1 || (year === y1 && month <= m1); month++, month > 12 && (month = 1, year++)) {
		months.push([year, month]);
	}
	if (SORT === "desc") months.reverse();
	const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
	// 2 weeks, Week and Day: one range, anchored on CAL_ANCHOR (today, held inside the note's span).
	if (CAL_RANGE !== "month") {
		const anchor = process.env.CAL_ANCHOR ?? (TODAY < isos[0] ? isos[0] : TODAY > isos[isos.length - 1] ? isos[isos.length - 1] : TODAY);
		const shift = (iso, delta) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + delta); return d.toISOString().slice(0, 10); };
		const dowOf = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).getDay(); };
		// WEEK_START=monday mirrors the plugin's "Start the week on" setting.
		const firstDow = process.env.WEEK_START === "monday" ? 1 : 0;
		const start = shift(anchor, -((dowOf(anchor) - firstDow + 7) % 7));
		const span = CAL_RANGE === "2weeks" ? 14 : CAL_RANGE === "week" || CAL_RANGE === "5days" ? 7 : 0;
		const days = span ? Array.from({ length: span }, (_, i) => shift(start, i)) : [anchor];
		const weekend = (iso) => dowOf(iso) === 0 || dowOf(iso) === 6;
		// 2 weeks: the second week's first cell in each run starts past the spacer track.
		const second = new Set(CAL_RANGE === "2weeks" ? days.slice(7) : []);
		const cell = (iso, wknd, split = false) => {
			const s = byIso.get(iso);
			const mark = (wknd ? " is-cal-wknd" : "") + (split ? " is-cal-split" : "");
			if (s) return cardHtml(s).replace('class="section-card', `class="section-card${mark}`);
			const label = span ? String(Number(iso.slice(8))) : "No card for this day yet — click to write one";
			return `<div class="sc-cal-blank${mark}${iso === TODAY ? " is-today" : ""}" role="button">${label}</div>`;
		};
		if (!span) {
			return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid">
${calNavHtml(days)}
${cell(days[0], false)}
</div>
<div class="section-cards-tray"></div>`;
		}
		// Work week: each day under its own name, weekdays first — the grid flows them down
		// the left column, then the right, the weekend sharing the last slot.
		if (CAL_RANGE === "5days") {
			const ordered = [...days.filter((iso) => !weekend(iso)), ...days.filter(weekend)];
			return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid">
${calNavHtml(days)}
${ordered.map((iso) => `<div class="sc-cal-dow${weekend(iso) ? " is-wknd" : ""}">${DOW[dowOf(iso)]}</div>\n${cell(iso, weekend(iso))}`).join("\n")}
</div>
<div class="section-cards-tray"></div>`;
		}
		// The weekdays across the top, the weekend along the bottom — each run named above it.
		const run = (isos) => {
			const split = isos.find((iso) => second.has(iso));
			return [
				...isos.map((iso) => `<div class="sc-cal-dow${weekend(iso) ? " is-wknd" : ""}${iso === split ? " is-cal-split" : ""}">${DOW[dowOf(iso)]}</div>`),
				...isos.map((iso) => cell(iso, weekend(iso), iso === split)),
			].join("\n");
		};
		return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid">
${calNavHtml(days)}
${run(days.filter((iso) => !weekend(iso)))}
${run(days.filter(weekend))}
${CAL_RANGE === "2weeks" ? '<div class="sc-cal-divider" aria-hidden="true"></div>' : ""}
</div>
<div class="section-cards-tray"></div>`;
	}
	const parts = DOW.map((n) => `<div class="sc-cal-dow">${n}</div>`);
	for (const [year, month] of months) {
		const label = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
		parts.push(`<div class="sc-cal-month">${label}</div>`);
		const lead = new Date(year, month - 1, 1).getDay();
		for (let i = 0; i < lead; i++) parts.push(`<div class="sc-cal-blank sc-cal-pad"></div>`);
		const days = new Date(year, month, 0).getDate();
		for (let day = 1; day <= days; day++) {
			const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
			const s = byIso.get(iso);
			parts.push(s ? cardHtml(s) : `<div class="sc-cal-blank" role="button">${day}</div>`);
		}
	}
	return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid">
${parts.join("\n")}
</div>
<div class="section-cards-tray"></div>`;
}

/** Images canvas: a few images placed at mixed sizes, the rest as thumbnail tiles
 * in the tray. Stage real photos (screenshots/images.png uses royalty-free ones)
 * by copying them into the out dir and passing IMAGES="a.jpg,b.jpg,…" — the first
 * four land on the canvas (spots sized 8:5, 11:7, 11:10, 16:9), the rest fill the
 * tray. Without the override the harness's abstract background SVGs stand in. */
function imagesHtml() {
	const files = process.env.IMAGES
		? process.env.IMAGES.split(",").map((f) => f.trim())
		: ["bg-sunset.svg", "bg-ocean.svg", "bg-forest.svg", "bg-plum.svg", "bg-aurora.svg", "bg-dunes.svg", "bg-meadow.svg"];
	const IMG_SPOTS = [
		{ x: 48, y: 48, w: 384, h: 240 },
		{ x: 456, y: 48, w: 264, h: 168 },
		{ x: 456, y: 240, w: 264, h: 240 },
		{ x: 48, y: 312, w: 384, h: 216 },
	];
	const placed = IMG_SPOTS.slice(0, files.length).map(
		(r, i) =>
			`<div class="sc-image-card is-placed" style="left: ${r.x}px; top: ${r.y}px; width: ${r.w}px; height: ${r.h}px;">` +
			`<img class="sc-image-card-img" src="${files[i]}" alt="${files[i]}" draggable="false">` +
			`<div class="sc-image-card-name">${files[i]}</div>` +
			`<button class="sc-image-untray">✕</button></div>`,
	);
	const tiles = files.slice(IMG_SPOTS.length).map(
		(name) =>
			`<div class="section-cards-tray-tile sc-image-tile">` +
			`<img class="sc-image-thumb" src="${name}" alt="${name}" draggable="false">` +
			`<div class="sc-image-tile-name">${name}</div></div>`,
	);
	return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid" style="--sc-zoom: 1;">
<div class="section-cards-canvas-extent" style="left: 1447px; top: 1049px;"></div>
${placed.join("\n")}
</div>
<div class="section-cards-tray">${process.env.TRAY === "hidden" ? '<button class="section-cards-tray-bar"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m15 18-6-6 6-6"/></svg></button>' : ""}
	<div class="section-cards-tray-actions"><button class="section-cards-tray-clear">Clear layout</button><button class="section-cards-tray-toggle">${TRAY_TOGGLE_ICON}</button></div>
	<div class="section-cards-tray-sorts"><button class="section-cards-tray-sort${SORT === "asc" ? " is-active" : ""}">A→Z</button><button class="section-cards-tray-sort${SORT === "desc" ? " is-active" : ""}">Z→A</button><button class="section-cards-tray-sort${SORT === "doc" ? " is-active" : ""}">Doc</button></div>
	<div class="section-cards-tray-hint">Drag an image onto the canvas</div>
${tiles.join("\n")}
</div>
<div class="section-cards-zoom"><button>−</button><button class="section-cards-zoom-label">100%</button><button>+</button><button class="section-cards-tray-fold${process.env.TRAY === "hidden" ? " is-active" : ""}"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>${process.env.TRAY === "hidden" ? '<path d="m10 15-3-3 3-3"/>' : '<path d="m8 9 3 3-3 3"/>'}</svg></button></div>`;
}

/** Links canvas: page previews staged offline via srcdoc stand-in pages. */
function linksHtml() {
	const GLOBE = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-globe"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`;
	const fakePage = (title, hue) =>
		`<html><body style="margin:0;font-family:sans-serif;background:#fff"><div style="background:hsl(${hue},60%,45%);color:#fff;padding:14px 16px;font-size:15px;font-weight:700">${title}</div><div style="padding:12px 16px"><div style="height:10px;width:80%;background:#ddd;border-radius:4px;margin:8px 0"></div><div style="height:10px;width:95%;background:#e7e7e7;border-radius:4px;margin:8px 0"></div><div style="height:10px;width:70%;background:#ddd;border-radius:4px;margin:8px 0"></div><div style="height:72px;background:hsl(${hue},45%,88%);border-radius:6px;margin:12px 0"></div><div style="height:10px;width:88%;background:#e7e7e7;border-radius:4px;margin:8px 0"></div><div style="height:10px;width:60%;background:#ddd;border-radius:4px;margin:8px 0"></div></div></body></html>`;
	// Entirely fictional pages and reserved-.example domains — nothing real to date.
	const LINKS = [
		{ label: "Quarterly planning guide", url: "https://planwise.example/guides/quarterly", hue: 210, spot: { x: 48, y: 48, w: 312, h: 336 } },
		{ label: "Espresso machine manual", url: "https://brewtech.example/manuals/lx-9", hue: 0, spot: { x: 384, y: 48, w: 312, h: 240 } },
		{ label: "Trail map — Pine Ridge loop", url: "https://trailatlas.example/pine-ridge", hue: 150, spot: { x: 384, y: 312, w: 312, h: 264 } },
		{ label: "Sourdough starter FAQ", url: "https://crumbworks.example/faq", hue: 265 },
		{ label: "Home office lighting ideas", url: "https://lumenlab.example/office", hue: 330 },
	];
	const placed = LINKS.filter((l) => l.spot).map(
		({ label, hue, spot: r }) =>
			`<div class="sc-image-card sc-link-card is-placed" style="left: ${r.x}px; top: ${r.y}px; width: ${r.w}px; height: ${r.h}px;">` +
			`<div class="sc-link-card-bar"><span class="sc-link-card-icon">${GLOBE}</span><span class="sc-link-card-title">${esc(label)}</span></div>` +
			`<iframe class="sc-link-card-frame" scrolling="no" srcdoc="${esc(fakePage(label, hue)).replace(/"/g, "&quot;")}"></iframe>` +
			`<button class="sc-image-untray">✕</button></div>`,
	);
	const tiles = LINKS.filter((l) => !l.spot).map(
		({ label, url }) =>
			`<div class="section-cards-tray-tile sc-link-tile">` +
			`<div class="sc-link-tile-row"><span class="sc-link-card-icon">${GLOBE}</span><span class="sc-link-tile-name">${esc(label)}</span></div>` +
			`<div class="sc-link-tile-url">${esc(url)}</div></div>`,
	);
	return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid" style="--sc-zoom: 1;">
<div class="section-cards-canvas-extent" style="left: 1447px; top: 1049px;"></div>
${placed.join("\n")}
</div>
<div class="section-cards-tray">${process.env.TRAY === "hidden" ? '<button class="section-cards-tray-bar"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m15 18-6-6 6-6"/></svg></button>' : ""}
	<div class="section-cards-tray-actions"><button class="section-cards-tray-clear">Clear layout</button><button class="section-cards-tray-toggle">${TRAY_TOGGLE_ICON}</button></div>
	<div class="section-cards-tray-sorts"><button class="section-cards-tray-sort${SORT === "asc" ? " is-active" : ""}">A→Z</button><button class="section-cards-tray-sort${SORT === "desc" ? " is-active" : ""}">Z→A</button><button class="section-cards-tray-sort${SORT === "doc" ? " is-active" : ""}">Doc</button></div>
	<div class="section-cards-tray-hint">Drag a link onto the canvas</div>
${tiles.join("\n")}
</div>
<div class="section-cards-zoom"><button>−</button><button class="section-cards-zoom-label">100%</button><button>+</button><button class="section-cards-tray-fold${process.env.TRAY === "hidden" ? " is-active" : ""}"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>${process.env.TRAY === "hidden" ? '<path d="m10 15-3-3 3-3"/>' : '<path d="m8 9 3 3-3 3"/>'}</svg></button></div>`;
}

/** Heatmap: a deterministic fake year of activity — most weekdays filled, weekends
 * sparse, done-counts varying — so the graph reads like a real daily-notes note. */
function heatmapHtml() {
	const today = new Date(Date.UTC(2026, 7, 6)); // the sample vault's "today"
	const start = new Date(Date.UTC(2026, 0, 1));
	let seed = 42;
	const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

	// Lead-in pads to the week start (Sunday).
	const first = new Date(start);
	while (first.getUTCDay() !== 0) first.setUTCDate(first.getUTCDate() - 1);
	let lastMonth = "";
	const weeks = [];
	let week = null;
	let days = 0, done = 0;
	for (const d = new Date(first); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
		if (d.getUTCDay() === 0) {
			week = { label: "", cells: [] };
			weeks.push(week);
			const labelDay = d < start ? start : d;
			const month = labelDay.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
			if (month !== lastMonth) week.label = month;
			lastMonth = month;
		}
		if (d < start) {
			week.cells.push('<div class="sc-heat-cell is-pad"></div>');
			continue;
		}
		const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
		const hasCard = rand() > (weekend ? 0.72 : 0.14);
		const n = hasCard ? Math.floor(rand() * 6) : 0;
		const level = !hasCard ? 0 : n === 0 ? 1 : 1 + Math.ceil((3 * n) / 5);
		if (hasCard) { days++; done += n; }
		const isToday = d.getTime() === today.getTime() ? " is-today" : "";
		week.cells.push(`<div class="sc-heat-cell lv${level}${isToday}"></div>`);
	}
	const dows = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
	const stat = (value, label) =>
		`<div class="sc-heat-stat"><div class="sc-heat-stat-value">${value}</div><div class="sc-heat-stat-label">${label}</div></div>`;
	return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid">
<div class="sc-heat-wrap">
<div class="sc-heat-stats">${stat(9, "day streak")}${stat(23, "longest streak")}${stat(days, "days with cards")}${stat(done, "tasks done")}${stat(31, "still open")}</div>
<div class="sc-heat-scroll"><div class="sc-heat-graph">
<div class="sc-heat-week sc-heat-dows"><div class="sc-heat-mlabel"></div>${dows.map((n, i) => `<div class="sc-heat-dow">${i % 2 === 1 ? n : ""}</div>`).join("")}</div>
${weeks.map((w) => `<div class="sc-heat-week"><div class="sc-heat-mlabel">${w.label}</div>${w.cells.join("")}</div>`).join("\n")}
</div></div>
<div class="sc-heat-legend"><span>Less</span><div class="sc-heat-cell lv0"></div><div class="sc-heat-cell lv1"></div><div class="sc-heat-cell lv2"></div><div class="sc-heat-cell lv3"></div><div class="sc-heat-cell lv4"></div><span>More</span></div>
</div>
</div>
<div class="section-cards-tray"></div>`;
}

/** The Deck: fictional pinned/recent notes as thumbnails, plus its own toolbar
 * (menu, note button, active deck toggle, the Deck sort, and ?). */
const DECK_NOTES = [
	{ name: "Daily Notes 2026", date: "Aug 6", meta: "Grid", bg: "bg-sunset", excerpt: "Slow start — the espresso machine on the third floor is out again.\n09:00 team stand-up\ndraft the Q3 summary\nreply to the vendor quote" },
	{ name: "Garden Planning", date: "Aug 4", meta: "Custom Grid", bg: "bg-meadow", excerpt: "Raised beds get the morning sun, so tomatoes move east this year.\norder seed potatoes\nsketch the drip lines\ncompost turn, week 2" },
	{ name: "Trip Packing Lists", date: "Jul 28", meta: "Vertical", excerpt: "One list per trip, newest on the left.\npassports + printouts\ncamera, two batteries\nthe good walking shoes" },
	{ name: "Reading Log", date: "Aug 2", meta: "Horizontal", bg: "bg-plum", excerpt: "A card per book, quotes underneath.\nfinished: The Sea of Tranquility\nnext: something short\nlibrary holds arrive Tuesday" },
	{ name: "Sourdough Experiments", date: "Aug 5", meta: "Calendar", bg: "bg-dunes", excerpt: "Hydration up to 78% this week.\nfeed at 8am and 6pm\nbatch 14: too dense, cut the rye\nbatch 15: best crumb yet" },
	{ name: "Home Projects", date: "Jul 19", meta: "Grid Aligned", bg: "bg-forest", excerpt: "The hallway paint can wait; the gutter can't.\nclear the gutters before the rain\npatch the fence board\nmeasure for the shelf brackets" },
];

function deckToolbarHtml() {
	// The full toolbar, like every other page (compact only when staging a phone).
	return `<div class="section-cards-toolbar${MOBILE ? " is-compact" : ""}">
	<div class="section-cards-cluster section-cards-cluster-left">
	<button class="section-cards-icon-btn section-cards-menu-btn">${MENU_ICON}</button>
	<button class="section-cards-icon-btn section-cards-deck-btn is-active">${DECK_ICON}</button>
	<button class="section-cards-file-btn is-empty"><span>Choose a note…</span></button>
	<div class="section-cards-control section-cards-sort-control"><button class="sfsc-picker-btn section-cards-sort-btn"><span class="sfsc-picker-btn-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg></span><span class="sfsc-picker-btn-label">Recent</span><span class="sfsc-picker-btn-chevron"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m6 9 6 6 6-6"/></svg></span></button></div>
	</div>
	<div class="section-cards-cluster section-cards-cluster-mid"></div>
	<div class="section-cards-cluster section-cards-cluster-right">
	${MOBILE ? "" : `<button class="section-cards-help-btn">?</button>`}
	</div>
</div>`;
}

function deckPageHtml() {
	const tiles = DECK_NOTES.map(
		({ name, meta, excerpt, date, bg }) =>
			`<div class="sfsc-deck-card${bg ? " has-sfsc-bg" : ""}"${bg ? ` style="--sfsc-bg-image: url('${bg}.svg')"` : ""} role="button" tabindex="0">` +
			`<div class="sfsc-deck-head"><div class="sfsc-deck-title">${esc(name)}</div><div class="sfsc-deck-date">${esc(date)}</div></div>` +
			`<div class="sfsc-deck-excerpt">${esc(excerpt)}</div>` +
			`<div class="sfsc-deck-meta">${esc(meta)}</div></div>`,
	).join("\n");
	const grid = `<div class="section-cards-pinned"></div>\n<div class="section-cards-grid">\n${tiles}\n</div>\n<div class="section-cards-tray"></div>`;
	const background = pageBackground("deck");
	return pageHtml("grid", { background }).replace(/is-layout-grid/, "is-deck").replace(toolbarHtml("grid"), deckToolbarHtml()).replace(gridHtml("grid"), grid);
}

function gridHtml(layout, mode = "default") {
	const hier = mode === "hier";
	if (layout === "calendar") return calendarHtml();
	if (layout === "images") return imagesHtml();
	if (layout === "links") return linksHtml();
	if (layout === "heatmap") return heatmapHtml();
	if (layout === "rolodex") {
		// Mirrors layoutRolodex: a grid of title cells (ROLO_ACTIVE picks the active one
		// by title substring; default the first card). Rows: as
		// few as hold every tab at 120px across a 1280px page, at most four.
		const activeAt = Math.max(0, sections.findIndex((s) => process.env.ROLO_ACTIVE && s.title.includes(process.env.ROLO_ACTIVE)));
		const perRow = Math.max(1, Math.floor((Number(process.env.PAGE_W ?? 1280) - 28 - 28 + 4) / 124)); // minus padding and the zoom column
		const rows = Math.min(4, Math.max(1, Math.ceil(sections.length / perRow)));
		const cols = Math.ceil(sections.length / rows);
		const cells = sections
			.map((s, i) => {
				const active = i === activeAt;
				const tab = `<button class="sfsc-rolo-tab${active ? " is-active" : ""}${s.title.includes(TODAY) ? " is-today" : ""}">${esc(s.title)}</button>`;
				return `<div class="sfsc-rolo-cell${active ? " is-active" : ""}${i < (rows - 1) * cols ? " is-upper" : ""}">${tab}</div>`;
			})
			.join("");
		// The edge indicators: the plugin's syncRoloMore, replayed inline.
		const more = `<button class="sfsc-rolo-more is-left">${CHEVRON_LEFT}</button><button class="sfsc-rolo-more is-right">${CHEVRON_RIGHT}</button>
<script>(function(){var w=document.querySelector(".sfsc-rolo-wrap"),s=w&&w.querySelector(".sfsc-rolo-tabs");if(!s)return;function sync(){var o=s.scrollWidth-s.clientWidth>2;w.classList.toggle("has-more-left",o&&s.scrollLeft>2);w.classList.toggle("has-more-right",o&&s.scrollLeft+s.clientWidth<s.scrollWidth-2)}s.addEventListener("scroll",sync);window.addEventListener("load",sync);sync()})()</script>`;
		return `<div class="sfsc-rolo-wrap"><div class="sfsc-rolo-zoom"><button class="sfsc-rolo-zoom-btn">${PLUS_ICON}</button><button class="sfsc-rolo-zoom-btn">${MINUS_ICON}</button></div><div class="sfsc-rolo-scroll"><div class="sfsc-rolo-tabs" style="--rolo-cols: ${cols}">${cells}</div>${more}</div></div>
<div class="section-cards-grid">
${sections.map((s, i) => cardHtml(s).replace('class="section-card', `class="section-card${i === activeAt ? " is-rolo-active" : ""}`)).join("\n")}
</div>`;
	}
	if (layout === "planner") {
		// Mirrors layoutPlanner: arrows and the title, then the showing card's movable
		// blocks as line cards — odd ones staged in the right column, the third resized.
		const activeAt = Math.max(0, sections.findIndex((s) => process.env.ROLO_ACTIVE && s.title.includes(process.env.ROLO_ACTIVE)));
		const s = sections[activeAt];
		if (!s) return `<div class="sfsc-planner"><div class="section-cards-empty">No cards to plan.</div></div>\n<div class="section-cards-grid"></div>`;
		const lines = s.body.split("\n");
		const cols = [[], []];
		const cards = plannerCards(lines);
		// PLANNER_RESIZE=1 stages the third card at a fixed height, to show the resize grip.
		const resized = (i) => (process.env.PLANNER_RESIZE && i === 2 ? 96 : undefined);
		const columns = plannerColumnSplit(cards.map((c, i) => ({ weight: plannerCardWeight(lines, c, resized(i)) })));
		cards.forEach((c, i) => {
			const style = resized(i) ? ` style="height: ${resized(i)}px"` : "";
			// Subcards are titled by their heading; the loose card by the unfiled card's name.
			const title = c.kind === "line" ? "" : `<div class="sfsc-planner-item-title">${esc(c.kind === "sub" ? c.title : "Unfiled")}</div>`;
			const text = lines.slice(c.kind === "sub" ? c.start + 1 : c.start, c.end).join("\n");
			const today = c.kind === "sub" && c.title.includes(TODAY) ? " is-today" : "";
			cols[columns[i]].push(`<div class="sfsc-planner-item markdown-rendered is-${c.kind}${today}" draggable="true"${style}>${title}<div class="sfsc-planner-item-body">${text.trim() ? renderBody(text) : ""}</div></div>`);
		});
		const col = (n) => `<div class="sfsc-planner-col">${cols[n].join("\n")}</div>`;
		return `<div class="sfsc-planner">
<div class="sfsc-planner-head"><button class="sfsc-planner-arrow is-prev"${activeAt === 0 ? " disabled" : ""}>${CHEVRON_LEFT}</button><div class="sfsc-planner-title-wrap"><div class="sfsc-planner-title${s.title.includes(TODAY) ? " is-today" : ""}">${esc(s.title)}</div><div class="sfsc-planner-actions"><button class="sfsc-planner-addsub"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-square-plus"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 12h8"/><path d="M12 8v8"/></svg></button><button class="section-card-color"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-palette"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg></button><button class="section-card-delete"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-trash-2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg></button><button class="sfsc-planner-sticky">${STICKY_BTN_ICON}</button><button class="section-card-open"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-external-link"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></button></div></div><button class="sfsc-planner-arrow is-next"${activeAt === sections.length - 1 ? " disabled" : ""}>${CHEVRON_RIGHT}</button></div>
<div class="sfsc-planner-cols">${col(0)}${col(1)}</div>
</div>
<div class="section-cards-grid"></div>`;
	}
	if (layout === "custom") {
		const placedCards = sections.slice(0, PLACEMENTS.length).map((s, i) => cardHtml(s, { placed: PLACEMENTS[i] }));
		const hidden = sections.slice(PLACEMENTS.length).map((s) => cardHtml(s));
		const tiles = sections
			.slice(PLACEMENTS.length)
			.map((s) => `<div class="section-cards-tray-tile${s.title.includes(TODAY) ? " is-today" : ""}">${esc(s.title)}</div>`)
			.join("\n");
		return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid" style="--sc-zoom: 1;">
<div class="section-cards-canvas-extent" style="left: 1447px; top: 1049px;"></div>
${placedCards.join("\n")}
${hidden.join("\n")}
</div>
<div class="section-cards-tray">${process.env.TRAY === "hidden" ? '<button class="section-cards-tray-bar"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><path d="m15 18-6-6 6-6"/></svg></button>' : ""}
	<div class="section-cards-tray-actions"><button class="section-cards-tray-clear">Clear layout</button><button class="section-cards-tray-toggle">${TRAY_TOGGLE_ICON}</button></div>
	<div class="section-cards-tray-layouts"><select class="dropdown section-cards-tray-layout-select"><option value="">No saved layouts</option></select><button class="section-cards-tray-toggle section-cards-tray-layout-btn">${SAVE_LAYOUT_ICON}</button><button class="section-cards-tray-toggle section-cards-tray-layout-btn" disabled>${DELETE_LAYOUT_ICON}</button></div>
	<div class="section-cards-tray-sorts"><button class="section-cards-tray-sort${SORT === "asc" ? " is-active" : ""}">A→Z</button><button class="section-cards-tray-sort${SORT === "desc" ? " is-active" : ""}">Z→A</button><button class="section-cards-tray-sort${SORT === "doc" ? " is-active" : ""}">Doc</button></div>
	<div class="section-cards-tray-hint">Drag a section onto the canvas</div>
${tiles}
</div>
<div class="section-cards-zoom"><button>−</button><button class="section-cards-zoom-label">100%</button><button>+</button><button class="section-cards-tray-fold${process.env.TRAY === "hidden" ? " is-active" : ""}"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>${process.env.TRAY === "hidden" ? '<path d="m10 15-3-3 3-3"/>' : '<path d="m8 9 3 3-3 3"/>'}</svg></button></div>`;
	}
	if (hier) {
		// Replays rebuildHierarchy: each column defaults to its first item, and cards
		// off the selected branch wear is-hier-hidden. The cards keep `layout`.
		const lines = note.split(/\r?\n/);
		const heads = parseAncestorHeadings(lines, LEVEL);
		const cardInfo = sections.map((s) => ({ line: s.headingLine, open: openTaskCount(s.body) }));
		const cardLines = cardInfo.map((c) => c.line);
		let start = 0;
		let end = lines.length;
		const cols = [];
		for (let level = 1; level < LEVEL; level++) {
			const items = hierarchyColumnItems(heads, level, start, end, cardLines);
			if (!items.length) break;
			// Mirrors rebuildHierarchy: a lone gap item means no headings at this level,
			// so the column is skipped and the range falls through unchanged.
			if (items.length === 1 && items[0].key === HIER_GAP_KEY) continue;
			const selected = items[0];
			cols.push({ level, items, selected });
			start = selected.start;
			end = selected.end;
		}
		const colHtml = cols
			.map(
				({ level, items, selected }) => `<div class="section-cards-hier-col">
	<div class="section-cards-hier-col-label">H${level}</div>
${items
	.map((it) => {
		const inRange = cardInfo.filter((c) => c.line >= it.start && c.line < it.end);
		const open = inRange.reduce((n, c) => n + c.open, 0);
		const cls = (it === selected ? " is-selected" : "") + (it.key === HIER_GAP_KEY ? " is-gap" : "");
		const tasks = open > 0 ? `<span class="section-cards-hier-tasks">${open}</span>` : "";
		return `	<button class="section-cards-hier-item${cls}"><span class="section-cards-hier-item-label">${esc(it.label)}</span><span class="section-cards-hier-count">${inRange.length}</span>${tasks}</button>`;
	})
	.join("\n")}
</div>`,
			)
			.join("\n");
		const constrain = LEVEL > 1;
		const hierMaxHeight = layout === "vertical" ? null : layout === "tight" ? 190 : 320;
		return `<div class="section-cards-pinned"></div>
<div class="section-cards-hier">${colHtml}</div>
<div class="section-cards-grid">
${sections
	.map((s) =>
		cardHtml(s, {
			maxHeight: hierMaxHeight,
			hierHidden: constrain && (s.headingLine < start || s.headingLine >= end),
		}),
	)
	.join("\n")}
</div>
<div class="section-cards-tray"></div>`;
	}
	const maxHeight = layout === "vertical" ? null : layout === "tight" ? 190 : 320;
	if (mode === "sections") {
		// Replays insertSectionBars: cards regroup under their nearest ancestor heading,
		// each group led by a collapsible divider bar (chevron, title, rule, count).
		const heads = parseAncestorHeadings(note.split(/\r?\n/), LEVEL);
		const grouped = groupByAncestor(sections, heads);
		const parts = grouped.map((g) => {
			const bar =
				g.key === ""
					? ""
					: `<div class="section-cards-section-bar"><span class="section-cards-section-chevron">${CHEVRON_ICON}</span><span class="section-cards-section-title">${esc(g.title)}</span><span class="section-cards-section-count">${g.sections.length}</span></div>`;
			return bar + "\n" + g.sections.map((s) => cardHtml(s, { maxHeight })).join("\n");
		});
		return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid">
${parts.join("\n")}
</div>
<div class="section-cards-tray"></div>`;
	}
	return `<div class="section-cards-pinned"></div>
<div class="section-cards-grid">
${sections.map((s) => cardHtml(s, { maxHeight })).join("\n")}
</div>
<div class="section-cards-tray"></div>`;
}

/** Lucide path data for the icons openBlockMenu uses, so the staged menu matches the app. */
const LUCIDE = {
	"arrow-up": '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
	"arrow-down": '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
	check: '<path d="M20 6 9 17l-5-5"/>',
	pencil:
		'<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
	"list-plus": '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>',
	"calendar-check":
		'<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>',
	star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
	"trash-2":
		'<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
};

const menuItem = (icon, title, selected = false) =>
	`<div class="menu-item tappable${selected ? " selected" : ""}"><div class="menu-item-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-${icon}">${LUCIDE[icon]}</svg></div><div class="menu-item-title">${esc(title)}</div></div>`;

/** The block context menu exactly as openBlockMenu builds it for an unchecked task
 * on a middle card with the Tasks plugin installed. Anchored beside that task by
 * MENU_SCRIPT once the grid has packed. */
function menuHtml() {
	const label = (target) => {
		const title = target.title || "(untitled)";
		return title.length > 28 ? `${title.slice(0, 27)}…` : title;
	};
	const today = sections.find((s) => s.title.startsWith(TODAY)) ?? sections[0];
	return `<div class="menu" style="left: 0; top: 0;"><div class="menu-scroll">
${menuItem("arrow-up", `Move line to previous card (${label(sections[0])})`)}
${menuItem("arrow-down", `Move line to next card (${label(sections[2])})`)}
${menuItem("calendar-check", `Move line to today (${label(today)})`)}
<div class="menu-separator"></div>
${menuItem("check", "Mark done")}
${menuItem("pencil", "Edit task (Tasks)…", true)}
${menuItem("list-plus", "New task below (Tasks)…")}
${menuItem("star", "Add star (⭐)")}
${menuItem("trash-2", "Delete line")}
</div></div>`;
}

/** Positions the staged menu as showAtMouseEvent would: at a right-click on the
 * second card's first unchecked task. Runs after PACK_SCRIPT has laid cards out. */
const MENU_SCRIPT = `<script>
(() => {
	const menu = document.querySelector(".menu");
	if (!menu) return;
	const cards = [...document.querySelectorAll(".section-cards-grid > .section-card")];
	const line = cards[1]?.querySelector("li.task-list-item:not(.is-checked)");
	if (!line) return;
	const r = line.getBoundingClientRect();
	menu.style.left = Math.round(r.left + r.width * 0.45) + "px";
	menu.style.top = Math.round(r.bottom + 4) + "px";
})();
</script>`;

/** Replays layoutMasonry + insertRowRules so styles.css packs cards like the app does. */
/** BENCH=1: time the DOM work a refresh does on this many cards, logged as SFSC_BENCH lines
 * (headless Chrome prints console output with --enable-logging=stderr). */
const BENCH_SCRIPT = `<script>
window.addEventListener("load", () => {
	const grid = document.querySelector(".section-cards-grid");
	const cards = [...grid.querySelectorAll(".section-card")];
	const nav = performance.getEntriesByType("navigation")[0];
	const log = (k, v) => console.log("SFSC_BENCH " + k + " = " + v.toFixed(2));
	const t = (fn) => { const a = performance.now(); fn(); return performance.now() - a; };
	log("cards", cards.length);
	log("parse+style+layout (DOMContentLoaded ms)", nav.domContentLoadedEventEnd - nav.startTime);
	// Masonry pack: read every height, then write every span (layoutMasonry).
	const pack = () => {
		const style = getComputedStyle(grid);
		const rowH = parseFloat(style.gridAutoRows) || 4, gap = parseFloat(style.rowGap) || 0;
		const shown = cards.filter((c) => !c.classList.contains("is-filtered-out"));
		const hs = shown.map((c) => c.getBoundingClientRect().height);
		shown.forEach((c, i) => { c.style.gridRowEnd = "span " + Math.max(1, Math.ceil((hs[i] + 12) / (rowH + gap))); });
		void grid.offsetHeight;
	};
	log("masonry pack #1 (ms)", t(pack));
	log("masonry pack #2 (ms)", t(pack));
	// prepareBodies-style passes: block selection and the nested-task tagging.
	log("eligibleBlockEls xN (ms)", t(() => cards.forEach((c) => c.querySelector(".section-card-body").querySelectorAll(":scope > p, :scope > ul > li, :scope > ol > li"))));
	log("sc-has-task tagging xN (ms)", t(() => cards.forEach((c) => { const b = c.querySelector(".section-card-body"); for (const task of b.querySelectorAll("li.task-list-item")) { let p = task.parentElement?.closest("li"); while (p && b.contains(p)) { p.classList.add("sc-has-task"); p = p.parentElement?.closest("li"); } } })));
	log("checkbox enable xN (ms)", t(() => cards.forEach((c) => c.querySelectorAll("input[type=checkbox]").forEach((b) => { b.removeAttribute("disabled"); b.removeAttribute("readonly"); }))));
	// Filter: hide half the cards, then repack (applyFilter → repack).
	log("filter half + pack (ms)", t(() => { cards.forEach((c, i) => c.classList.toggle("is-filtered-out", i % 2 === 1)); pack(); }));
	log("unfilter + pack (ms)", t(() => { cards.forEach((c) => c.classList.remove("is-filtered-out")); pack(); }));
	// renderCard's own DOM cost, approximated: build N card shells with the same element
	// count and listener count, detached, then attach in one go.
	log("build N card shells + attach (ms)", t(() => {
		const frag = document.createDocumentFragment();
		for (let i = 0; i < cards.length; i++) {
			const card = document.createElement("div"); card.className = "section-card";
			const header = card.appendChild(document.createElement("div")); header.className = "section-card-header";
			const title = header.appendChild(document.createElement("div")); title.className = "section-card-title"; title.textContent = "Card " + i;
			const actions = header.appendChild(document.createElement("div")); actions.className = "section-card-actions";
			for (let b = 0; b < 8; b++) { const btn = actions.appendChild(document.createElement("button")); btn.addEventListener("click", () => {}); }
			const body = card.appendChild(document.createElement("div")); body.className = "section-card-body markdown-rendered";
			for (const ev of ["click","click","dblclick","contextmenu","dragstart","dragend"]) body.addEventListener(ev, () => {});
			for (const ev of ["click","pointerdown","dragstart","dragend","dragover","drop"]) card.addEventListener(ev, () => {});
			frag.appendChild(card);
		}
		const sink = document.createElement("div"); sink.style.display = "none"; sink.appendChild(frag); document.body.appendChild(sink); sink.remove();
	}));
	// Rolodex: switching tabs — rebuilding every cell (the old way) vs toggling classes.
	const strip = document.querySelector(".sfsc-rolo-tabs");
	if (strip) {
		const html = strip.innerHTML;
		log("rolodex rebuild strip xN (ms)", t(() => { strip.innerHTML = ""; strip.innerHTML = html; void strip.offsetHeight; }));
		const cellsR = [...strip.querySelectorAll(".sfsc-rolo-cell")];
		log("rolodex toggle 2 cells (ms)", t(() => { cellsR[0].classList.toggle("is-active"); cellsR[1].classList.toggle("is-active"); void strip.offsetHeight; }));
		const tabs = [...strip.querySelectorAll(".sfsc-rolo-tab")];
		log("getComputedStyle per tab xN (ms)", t(() => tabs.forEach((tb, i) => { tb.style.setProperty("--x", String(i)); getComputedStyle(tb).getPropertyValue("--x"); })));
		log("set var per tab xN (ms)", t(() => tabs.forEach((tb) => tb.style.setProperty("--sfsc-c", "var(--sfsc-color-red)"))));
	}
	log("DONE", 1);
	// Scroll the wall for ~1.5s so a trace captures steady-state paint/composite work.
	const scroller = document.querySelector(".view-content");
	let frame = 0;
	const step = () => { scroller.scrollTop = (frame * 37) % Math.max(1, scroller.scrollHeight - scroller.clientHeight); if (++frame < 90) requestAnimationFrame(step); else console.log("SFSC_BENCH SCROLLED = 1"); };
	requestAnimationFrame(step);
});
</script>`;

const PACK_SCRIPT = `<script>
(() => {
	const layout = document.currentScript.dataset.layout;
	const grid = document.querySelector(".section-cards-grid");
	if (layout === "calendar") {
		// The weekday header pins just under the toolbar, like the app's sticky row.
		const bar = document.querySelector(".section-cards-toolbar");
		document.querySelector(".section-cards-view").style.setProperty("--sc-toolbar-h", bar.offsetHeight + "px");
		return;
	}
	if (layout === "vertical" || layout === "custom") return;
	const style = getComputedStyle(grid);
	const cards = [...grid.children].filter((c) =>
		(c.classList.contains("section-card") || c.classList.contains("section-cards-section-bar")) &&
		!c.classList.contains("is-hier-hidden") && !c.classList.contains("is-section-hidden"));
	const columns = style.gridTemplateColumns.split(" ").filter((t) => t.trim()).length;
	if (layout === "aligned") {
		for (let i = columns; i < cards.length; i += columns) {
			const rule = document.createElement("div");
			rule.className = "section-cards-row-rule";
			grid.insertBefore(rule, cards[i]);
		}
		return;
	}
	if (columns <= 1) { grid.classList.add("is-one-col"); return; }
	const rowH = parseFloat(style.gridAutoRows) || 4;
	const gap = parseFloat(style.rowGap) || 0;
	const cardGap = parseFloat(style.getPropertyValue("--sc-card-gap")) || 12;
	const heights = cards.map((c) => c.getBoundingClientRect().height);
	cards.forEach((c, i) => { c.style.gridRowEnd = "span " + Math.max(1, Math.ceil((heights[i] + cardGap) / (rowH + gap))); });
})();
</script>`;

/** Generic abstract backgrounds for the screenshots: a diagonal base gradient with
 * two soft radial glows, one SVG file per palette, written into the out dir. */
const BG_PALETTES = {
	"bg-aurora": { base: ["#0f2027", "#203a43", "#2c5364"], glowA: "#66e0c2", glowB: "#7f7fd5" },
	"bg-sunset": { base: ["#2d1b3d", "#7a2f4f", "#c96a4a"], glowA: "#ffb36b", glowB: "#e05f9a" },
	"bg-forest": { base: ["#10241b", "#1e3d2f", "#2f5d43"], glowA: "#7fd8a4", glowB: "#cfe97f" },
	"bg-ocean": { base: ["#071f33", "#0d3b5e", "#14597f"], glowA: "#47b5ff", glowB: "#8ef4e0" },
	"bg-dunes": { base: ["#2a2016", "#4d3a24", "#7a5a33"], glowA: "#e8c07d", glowB: "#ff9f68" },
	"bg-plum": { base: ["#241b2f", "#45305c", "#6d4a86"], glowA: "#c69df2", glowB: "#f29dc4" },
	"bg-meadow": { base: ["#17261a", "#35502c", "#5c7a3a"], glowA: "#b9e769", glowB: "#7dd8c0" },
	"bg-twilight": { base: ["#1b1f3a", "#3b2d5c", "#7a4a6d"], glowA: "#ffb37a", glowB: "#7fc8ff" },
};

function backgroundSvg({ base, glowA, glowB }) {
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${base[0]}"/><stop offset=".5" stop-color="${base[1]}"/><stop offset="1" stop-color="${base[2]}"/></linearGradient>
<radialGradient id="a" cx=".22" cy=".25" r=".65"><stop offset="0" stop-color="${glowA}" stop-opacity=".5"/><stop offset="1" stop-color="${glowA}" stop-opacity="0"/></radialGradient>
<radialGradient id="b" cx=".8" cy=".78" r=".7"><stop offset="0" stop-color="${glowB}" stop-opacity=".45"/><stop offset="1" stop-color="${glowB}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1920" height="1080" fill="url(#g)"/>
<rect width="1920" height="1080" fill="url(#a)"/>
<rect width="1920" height="1080" fill="url(#b)"/>
</svg>`;
}

/** Which background each page wears; BG=<name> overrides all pages for a run, BG=none clears. */
const PAGE_BACKGROUNDS = {
	grid: "bg-sunset",
	aligned: "bg-forest",
	tight: "bg-ocean",
	horizontal: "bg-dunes",
	vertical: "bg-aurora",
	rolodex: "bg-plum",
	custom: "bg-plum",
	images: null, // the previews are the pictures — a photo background would fight them
	links: null, // same story: the page frames are the content
	calendar: "bg-meadow",
	heatmap: "bg-ocean",
	tasks: "bg-forest",
	planner: "bg-twilight",
	sticky: "bg-sunset",
	hierarchy: "bg-aurora",
	dividers: "bg-dunes",
	// The Deck's own background, which the tiles' note backgrounds sit on.
	deck: "bg-ocean",
	"context-menu": null,
};

function pageBackground(page) {
	if (process.env.BG === "none") return null;
	return process.env.BG ?? PAGE_BACKGROUNDS[page] ?? null;
}

/** MOBILE=1 stages the pages as Obsidian iOS: phone body classes (styles.css and
 * app.css key off them), the compact toolbar, no desktop tab strip — and a faked
 * status bar / view header / home indicator so the shot reads as an iPhone.
 * Screenshot at phone size, e.g. --window-size=390,844 --force-device-scale-factor=3. */
const MOBILE = !!process.env.MOBILE;

const STATUS_ICONS = `<svg width="46" height="12" viewBox="0 0 46 12" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="7" width="2.5" height="5" rx="0.8"/><rect x="4.5" y="5" width="2.5" height="7" rx="0.8"/><rect x="9" y="2.5" width="2.5" height="9.5" rx="0.8"/><rect x="13.5" y="0.5" width="2.5" height="11.5" rx="0.8"/><path d="M25.5 3.5a7 7 0 0 1 5 2.1l-1.2 1.2a5.3 5.3 0 0 0-7.6 0l-1.2-1.2a7 7 0 0 1 5-2.1z"/><path d="M25.5 6.9a3.6 3.6 0 0 1 2.6 1.1l-2.6 2.6-2.6-2.6a3.6 3.6 0 0 1 2.6-1.1z"/><rect x="34" y="1.5" width="10" height="9" rx="2.4" fill="none" stroke="currentColor"/><rect x="35.4" y="2.9" width="6" height="6.2" rx="1.2"/><path d="M45 4.5v3a1.7 1.7 0 0 0 0-3z"/></svg>`;

function mobileChromeCss() {
	return `
/* Harness-only iOS dressing: status bar, view header, home indicator. */
.sfsc-harness-statusbar { flex: 0 0 auto; display: flex; justify-content: space-between; align-items: center; padding: 14px 28px 6px; font-size: 15px; font-weight: 600; color: var(--text-normal); background-color: var(--background-primary); }
.sfsc-harness-viewheader { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; position: relative; padding: 6px 44px 8px; background-color: var(--background-primary); }
.sfsc-harness-viewheader .back { position: absolute; left: 14px; display: flex; color: var(--text-muted); }
.sfsc-harness-viewheader .title { font-size: 16px; font-weight: 600; color: var(--text-normal); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sfsc-harness-viewheader .more { position: absolute; right: 14px; display: flex; color: var(--text-muted); }
.sfsc-harness-homebar { flex: 0 0 auto; display: flex; justify-content: center; padding: 8px 0 8px; background-color: var(--background-primary); }
.sfsc-harness-homebar::after { content: ""; width: 134px; height: 5px; border-radius: 3px; background-color: var(--text-normal); opacity: 0.9; }
/* A fixed iPhone-sized stage: headless Chrome clamps windows to ~500px wide, so the
   page centers a real 390x844 phone screen instead — screenshot, then crop to it. */
.sfsc-harness-phone { width: 390px; height: 844px; margin: 0 auto; overflow: hidden; display: flex; flex-direction: column; background-color: var(--background-primary); }
.sfsc-harness-phone .workspace-leaf-content { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
`;
}

const BACK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
const MORE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>`;

/** A sticky's strip (mirrors syncStickyHead): note name, the note's cards, open in note,
 * keep-on-top (shown on), close. */
const lucide = (paths) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon">${paths}</svg>`;
const STICKY_ICON = lucide('<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>');
function stickyHeadHtml() {
	const btn = (svg, cls = "") => `<button class="sfsc-sticky-btn${cls}">${svg}</button>`;
	return `<div class="sfsc-sticky-head"><span class="sfsc-sticky-icon">${STICKY_ICON}</span><span class="sfsc-sticky-note">${esc(path.basename(notePath, ".md"))}</span>${btn(DECK_ICON)}${btn(lucide('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'))}${btn(lucide('<rect x="8" y="8" width="8" height="8" rx="2"/><path d="M4 10a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2"/><path d="M14 20a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2"/>'), " sfsc-sticky-ontop is-active")}${btn(lucide('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'))}</div>`;
}

function pageHtml(layout, { withMenu = false, mode = "default", background = null } = {}) {
	// A sticky: the Rolodex's one-card shape, is-sticky hiding the toolbar and tab strip.
	const sticky = mode === "sticky";
	const activeAt = Math.max(0, sections.findIndex((s) => process.env.ROLO_ACTIVE && s.title.includes(process.env.ROLO_ACTIVE)));
	const tabTitle = sticky ? `Sticky: ${sections[activeAt]?.title ?? ""}` : `Cards: ${path.basename(notePath, ".md")}`;
	const view = `<div class="workspace-leaf-content" data-type="section-cards-view">
<div class="view-content section-cards-view is-layout-${layout}${layout === "calendar" ? ` is-cal-${CAL_RANGE}` : ""}${mode === "hier" ? " is-hier-on" : ""}${sticky ? " is-sticky" : ""}${process.env.TRAY === "hidden" && ["custom", "images", "links"].includes(layout) ? " is-tray-collapsed" : ""}${background ? " has-sfsc-bg" : ""}"${background ? ` style="--sfsc-bg-image: url('${background}.svg')"` : ""}>
${toolbarHtml(layout, mode)}
${process.env.LAYOUT_POP ? `<div class="sfsc-picker-pop" style="top: 86px; left: 130px; --sfsc-picker-cols: 4">${Object.entries(LAYOUT_LABELS).map(([v, l]) => `<button class="sfsc-picker-tile${v === layout ? " is-active" : ""}"${["calendar","heatmap"].includes(v) && process.env.LAYOUT_POP === "undated" ? " disabled" : ""}><span class="sfsc-picker-tile-icon"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg></span><span class="sfsc-picker-tile-label">${l}</span></button>`).join("")}</div>` : ""}
${sticky ? stickyHeadHtml() : ""}
${gridHtml(layout, mode)}
</div>
</div>`;
	const desktopShell = `<div class="app-container"><div class="horizontal-main-container"><div class="workspace">
<div class="workspace-split mod-root mod-vertical"><div class="workspace-tabs mod-top mod-active">
<div class="workspace-tab-header-container">
	<div class="workspace-tab-header-container-inner">
		<div class="workspace-tab-header tappable is-active mod-active">
			<div class="workspace-tab-header-inner">
				<div class="workspace-tab-header-inner-icon">${sticky ? STICKY_ICON : DECK_ICON}</div>
				<div class="workspace-tab-header-inner-title">${esc(tabTitle)}</div>
			</div>
		</div>
	</div>
	<div class="workspace-tab-header-spacer"></div>
</div>
<div class="workspace-tab-container">
<div class="workspace-leaf mod-active">${view}</div></div></div></div></div></div></div>`;
	const phoneShell = `<div class="sfsc-harness-phone">
<div class="sfsc-harness-statusbar"><span>9:41</span><span>${STATUS_ICONS}</span></div>
<div class="sfsc-harness-viewheader"><span class="back">${BACK_ICON}</span><span class="title">${esc(path.basename(notePath, ".md"))}</span><span class="more">${MORE_ICON}</span></div>
${view}
<div class="sfsc-harness-homebar"></div>
</div>`;
	return `<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="app.css">
<link rel="stylesheet" href="theme.css">
<link rel="stylesheet" href="styles.css">
<style>
/* Harness-only: the real app sizes the workspace chain via JS we don't reproduce. */
html, body { height: 100%; margin: 0; }
.app-container, .horizontal-main-container, .workspace { height: 100%; display: flex; flex-direction: column; }
.workspace-split.mod-root { flex: 1 1 auto; min-height: 0; display: flex; }
.workspace-tabs { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.workspace-tab-container { flex: 1 1 auto; min-height: 0; display: flex; }
.workspace-leaf { flex: 1 1 auto; min-width: 0; display: flex; }
.workspace-leaf-content { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
${MOBILE ? mobileChromeCss() : ""}
</style>
</head>
<body class="${MOBILE ? "theme-dark mod-ios is-mobile is-phone is-ios" : "theme-dark mod-windows"} is-focused preset-default bg-auto no-animation disable-splash-screen">
${MOBILE ? phoneShell : desktopShell}
${withMenu ? `<style>/* The menu is the subject: the app behind it goes soft. */.app-container { filter: blur(3px); }</style>${menuHtml()}` : ""}
${PACK_SCRIPT.replace("<script>", `<script data-layout="${layout}">`)}
${process.env.BENCH ? BENCH_SCRIPT : ""}
${process.env.BENCH_CSS ? `<style>${process.env.BENCH_CSS}</style>` : ""}
${withMenu ? MENU_SCRIPT : ""}
</body></html>`;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.copyFileSync(path.join(here, "..", "styles.css"), path.join(OUT_DIR, "styles.css"));
if (!fs.existsSync(path.join(OUT_DIR, "theme.css"))) fs.writeFileSync(path.join(OUT_DIR, "theme.css"), "");
for (const [name, palette] of Object.entries(BG_PALETTES)) {
	fs.writeFileSync(path.join(OUT_DIR, `${name}.svg`), backgroundSvg(palette));
}
for (const layout of Object.keys(LAYOUT_LABELS)) {
	fs.writeFileSync(path.join(OUT_DIR, `${layout}.html`), pageHtml(layout, { background: pageBackground(layout) }));
}
// The two grouping view modes, staged on the Grid layout (HIER_LAYOUT overrides).
const hierLayout = process.env.HIER_LAYOUT ?? "grid";
fs.writeFileSync(
	path.join(OUT_DIR, "hierarchy.html"),
	pageHtml(hierLayout, { mode: "hier", background: pageBackground("hierarchy") }),
);
fs.writeFileSync(
	path.join(OUT_DIR, "dividers.html"),
	pageHtml(hierLayout, { mode: "sections", background: pageBackground("dividers") }),
);
fs.writeFileSync(
	path.join(OUT_DIR, "context-menu.html"),
	pageHtml("grid", { withMenu: true, background: pageBackground("context-menu") }),
);
// A sticky: one card in its own window (shoot at the popout's 440×600).
fs.writeFileSync(path.join(OUT_DIR, "sticky.html"), pageHtml("rolodex", { mode: "sticky", background: pageBackground("sticky") }));
fs.writeFileSync(path.join(OUT_DIR, "deck.html"), deckPageHtml());
console.log("wrote", Object.keys(LAYOUT_LABELS).length + 5, "pages to", OUT_DIR, "with", sections.length, "cards");
