// View vs edit typography check, run against a live Obsidian (DevTools port, see
// drive-obsidian.mjs). Opening a card to edit should not move or resize its text: for
// every card layout this opens tools/format-test-note.md as cards, picks the card with
// the most probe lines, measures them as rendered, opens its editor with a real click,
// measures the same lines in the editor, and reports what moved — text position, font
// size, line height, family, weight, color, strike-through, checkbox size and place,
// bullet place, the first line's distance from the card top, and the spacing between
// list rows. Differences that are by design are listed apart and don't fail the run.
//
//   node tools/format-check.mjs                    → Live Preview, every card layout
//   MODE=source node tools/format-check.mjs        → Source mode (raw markers: fonts only)
//   MODE=plain node tools/format-check.mjs         → plain textarea (font size only)
//   SCALE=130 node tools/format-check.mjs          → with the plugin's font scale at 130%
//   ONLY=grid,tight SHOTS=/tmp/shots node tools/format-check.mjs   → some layouts, with
//                                                     view/edit crops written to SHOTS
//   DUMP=1 …                                        → print every measurement
// PORT overrides 9222. The note is written to the vault as "Format Test.md" for the run
// and removed afterwards (an existing note of that name is used as is and kept); the
// editor mode, font scale, and the note's remembered view are put back. Exits 1 on any
// unexpected difference.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT ?? "9222";
const NOTE = "Format Test.md";
const MODE = process.env.MODE ?? "live";
const SCALE = process.env.SCALE ? Number(process.env.SCALE) : null;
const SHOTS = process.env.SHOTS ?? "";
const LAYOUTS = (process.env.ONLY ?? "grid,aligned,tight,tasks,horizontal,vertical,custom,rolodex,planner,binder,calendar").split(",").map((s) => s.trim());
const FIXTURE = fs.readFileSync(path.join(here, "format-test-note.md"), "utf8");

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
// Not a Settings or other secondary window: the main workspace.
const page = targets.find((t) => t.type === "page" && /Obsidian/.test(t.title ?? "") && !/^Settings/.test(t.title));
if (!page) throw new Error("no Obsidian page target on port " + port);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
let id = 0;
const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); const p = pending.get(d.id); if (p) { pending.delete(d.id); d.error ? p.bad(new Error(JSON.stringify(d.error))) : p.ok(d.result); } };
const send = (method, params = {}) => new Promise((ok, bad) => { const n = ++id; pending.set(n, { ok, bad }); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expr) => {
	const r = await send("Runtime.evaluate", { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true });
	if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails));
	return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...extra });
const clickAt = async (pt, count = 1) => {
	for (let c = 1; c <= count; c++) {
		await mouse("mousePressed", pt.x, pt.y, { button: "left", clickCount: c });
		await mouse("mouseReleased", pt.x, pt.y, { button: "left", clickCount: c });
	}
};
const escape = async () => {
	await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
	await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
};
const P = `app.plugins.plugins["single-file-section-cards"]`;
const V = `app.workspace.getLeavesOfType("section-cards-view").find((l) => l.view.filePath === ${JSON.stringify(NOTE)})?.view`;
const crop = async (sel, name) => {
	if (!SHOTS) return;
	const clip = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: Math.min(r.height, 600), scale: 1 }; })()`);
	const shot = await send("Page.captureScreenshot", { format: "png", clip });
	fs.mkdirSync(SHOTS, { recursive: true });
	fs.writeFileSync(path.join(SHOTS, `${MODE}-${name}.png`), Buffer.from(shot.data, "base64"));
};

const PROBES = ["Plain paragraph probe", "bold probe", "code probe", "Bullet probe one", "Nested bullet probe", "Open task probe", "Done task probe", "Numbered probe one", "Saturday task probe", "Nested task probe", "Saturday bullet probe", "Sunday task probe", "Sunday bullet probe", "Quote probe", "After quote paragraph"];
// Consecutive rows whose spacing is compared (each pair where both are measured).
const LIST_ORDER = ["Bullet probe one", "Nested bullet probe", "Open task probe", "Done task probe", "Numbered probe one"];

// In the page: measure every probe inside `root`. For each: the text's own box (x from
// the body's left edge, y), its font, whether it's struck through (the editor strikes the
// line, the card the item: any ancestor counts), and the marker on its line — the
// checkbox or Obsidian's bullet whose vertical middle falls within the text's line.
const MEASURE = `(root, probes) => {
	const body = root.querySelector(".section-card-body") ?? root;
	const bx = body.getBoundingClientRect().left;
	const rootTop = root.getBoundingClientRect().top;
	const out = {};
	const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
	const nodes = [];
	for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
	for (const probe of probes) {
		const node = nodes.find((n) => n.textContent.includes(probe) && n.parentElement.offsetParent !== null);
		if (!node) continue;
		const i = node.textContent.indexOf(probe);
		const range = document.createRange();
		range.setStart(node, i);
		range.setEnd(node, i + probe.length);
		const r = range.getClientRects()[0];
		if (!r) continue;
		const el = node.parentElement;
		const cs = getComputedStyle(el);
		const line = el.closest("li, p, .cm-line, blockquote, td") ?? el;
		const lh = getComputedStyle(line).lineHeight;
		let struck = false;
		for (let a = el; a && a !== body.parentElement; a = a.parentElement) if (getComputedStyle(a).textDecorationLine.includes("line-through")) struck = true;
		const rec = {
			x: Math.round(r.left - bx), y: Math.round(r.top), fromTop: Math.round(r.top - rootTop),
			font: cs.fontSize, lh: lh === "normal" ? "normal" : Math.round(parseFloat(lh)) + "px",
			fam: cs.fontFamily.split(",")[0].replace(/"/g, ""), weight: cs.fontWeight, color: cs.color, struck,
		};
		const onLine = (b) => { const mid = (b.top + b.bottom) / 2; return b.width > 0 && mid > r.top - 2 && mid < r.bottom + 2 && b.right <= r.left + 1; };
		const box = [...body.querySelectorAll('input[type="checkbox"]')].map((c) => c.getBoundingClientRect()).filter(onLine).sort((a, b) => b.right - a.right)[0];
		if (box) rec.box = { x: Math.round(box.left - bx), size: Math.round(box.width) + "x" + Math.round(box.height), gap: Math.round(r.left - box.right) };
		const bullet = [...body.querySelectorAll(".list-bullet")].map((b) => b.getBoundingClientRect()).filter(onLine).sort((a, b) => b.right - a.right)[0];
		if (bullet && !box) rec.bullet = { x: Math.round(bullet.left - bx) };
		out[probe] = rec;
	}
	return out;
}`;

const results = [];
const found = []; // [layout, text]
const compare = (layout, a, b) => {
	const report = (text) => found.push([layout, text]);
	const raw = MODE === "source"; // the editor shows the markdown markers: positions differ by design
	if (!raw) {
		for (let i = 1; i < LIST_ORDER.length; i++) {
			const p = LIST_ORDER[i - 1], q = LIST_ORDER[i];
			if (!a[p] || !a[q] || !b[p] || !b[q]) continue;
			const dv = a[q].y - a[p].y, de = b[q].y - b[p].y;
			if (Math.abs(dv - de) > 2) report(`spacing "${p}" → "${q}": ${dv}px in view, ${de}px editing`);
		}
	}
	const first = Object.keys(a).find((k) => b[k]);
	if (first && Math.abs(a[first].fromTop - b[first].fromTop) > 2) report(`first line "${first}" is ${a[first].fromTop}px below the card top in view, ${b[first].fromTop}px editing`);
	for (const probe of Object.keys(a)) {
		const v = a[probe], e = b[probe];
		if (!e) { report(`"${probe}" shows in view but not in the editor`); continue; }
		const d = [];
		if (v.font !== e.font) d.push(`font ${v.font}→${e.font}`);
		if (v.lh !== e.lh) d.push(`line-height ${v.lh}→${e.lh}`);
		if (v.fam !== e.fam) d.push(`family ${v.fam}→${e.fam}`);
		if (v.weight !== e.weight) d.push(`weight ${v.weight}→${e.weight}`);
		if (!raw) {
			if (Math.abs(v.x - e.x) > 2) d.push(`text x ${v.x}→${e.x}`);
			if (v.color !== e.color) d.push(`color ${v.color}→${e.color}`);
			if (v.struck !== e.struck) d.push(`strike-through ${v.struck}→${e.struck}`);
			if (!!v.box !== !!e.box) d.push(`checkbox ${v.box ? "shown" : "none"}→${e.box ? "shown" : "none"}`);
			else if (v.box) {
				if (v.box.size !== e.box.size) d.push(`checkbox size ${v.box.size}→${e.box.size}`);
				if (Math.abs(v.box.x - e.box.x) > 2) d.push(`checkbox x ${v.box.x}→${e.box.x}`);
				if (Math.abs(v.box.gap - e.box.gap) > 2) d.push(`checkbox gap ${v.box.gap}→${e.box.gap}`);
			}
			if (v.bullet && e.bullet && Math.abs(v.bullet.x - e.bullet.x) > 2) d.push(`bullet x ${v.bullet.x}→${e.bullet.x}`);
		}
		if (d.length) report(`"${probe}": ${d.join(", ")}`);
	}
};

// By design, not regressions: [layout pattern, text pattern, why].
const EXPECTED = [
	["tasks", /first line/, "Tasks Only shows just the task lines; the editor holds the whole card"],
	["planner", /./, "a Day Planner item edits in a window, not in place"],
	[".", /"code probe": text x/, "inline code at a line's end can break in the card; the editor moves it whole"],
];
const why = (layout, text) => EXPECTED.find(([l, t]) => new RegExp(l).test(layout) && t.test(text))?.[2];

// ---- set up: the note, the editor mode, the font scale
const created = await ev(`(async () => { if (app.vault.getFileByPath(${JSON.stringify(NOTE)})) return false; await app.vault.create(${JSON.stringify(NOTE)}, ${JSON.stringify(FIXTURE)}); return true; })()`);
const saved = await ev(`JSON.stringify({ mode: ${P}.settings.editorMode, scale: ${P}.settings.fontScale, perFile: ${P}.settings.perFile?.[${JSON.stringify(NOTE)}] ?? null })`).then(JSON.parse);
await ev(`(async () => { ${P}.settings.editorMode = ${JSON.stringify(MODE)}; ${SCALE ? `${P}.settings.fontScale = ${SCALE}; ${P}.applyFontScale();` : ""} await ${P}.saveSettings(); return 1; })()`);
await ev(`${P}.openCardsView(${JSON.stringify(NOTE)})`);
await sleep(1200);

try {
	for (const layout of LAYOUTS) {
		try {
			await ev(`(() => { ${V}.setLayout(${JSON.stringify(layout)}); return 1; })()`);
			await sleep(1300);
			// The Custom Grid starts empty: place the probe-richest card on the canvas.
			if (layout === "custom") {
				await ev(`(async () => { const v = ${V}; const e = v.cardEntries.find((x) => x.holder.section.body.includes("Bullet probe one")); await ${P}.saveCustomGrid(${JSON.stringify(NOTE)}, { [e.holder.section.headingRaw]: { x: 24, y: 24, w: 420, h: 420 } }, v.viewSettings(), 1); v.reloadPlacements(); return 1; })()`);
				await sleep(1200);
			}
			const planner = layout === "planner";
			const itemSel = planner ? ".sfsc-planner-item" : ".section-card";
			const marked = await ev(`(() => { document.querySelectorAll("[data-fmt-probe]").forEach((c) => delete c.dataset.fmtProbe); const cards = [...${V}.contentEl.querySelectorAll(${JSON.stringify(itemSel)})].filter((c) => c.offsetParent && c.textContent.includes("probe")); if (!cards.length) return false; const count = (c) => (c.textContent.match(/probe/g) || []).length; const best = cards.reduce((a, c) => (count(c) > count(a) ? c : a)); best.dataset.fmtProbe = "1"; best.scrollIntoView({ block: "center" }); return true; })()`);
			if (!marked) { results.push(`${layout}: no visible card with probe lines`); continue; }
			await sleep(500);
			// A click on a body's blank right edge, clear of the scrollbar: where a reader
			// clicks to edit. (Clicking a line works too, after a short wait.)
			const editPoint = (sel) => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); const r = b.getBoundingClientRect(); return { x: r.right - 24, y: r.top + Math.min(30, r.height / 2) }; })()`);
			// The Calendar zooms a day on the first click, and that zoomed card is what the
			// editor replaces: measure it there.
			if (layout === "calendar") {
				await clickAt(await editPoint('[data-fmt-probe="1"] .section-card-body'));
				await sleep(1200);
				await ev(`(() => { const m = document.querySelector(".section-card.is-maximized"); if (m) { document.querySelectorAll("[data-fmt-probe]").forEach((c) => delete c.dataset.fmtProbe); m.dataset.fmtProbe = "1"; } return 1; })()`);
			}
			const title = await ev(`(document.querySelector('[data-fmt-probe="1"] .section-card-title, [data-fmt-probe="1"] .sfsc-planner-item-title')?.textContent ?? "").trim()`);
			let view;
			let edit;
			let where;
			if (MODE === "plain") {
				// A textarea has no text nodes to measure: compare its font with the card's.
				view = await ev(`(() => { const p = document.querySelector('[data-fmt-probe="1"] .section-card-body p, [data-fmt-probe="1"] .section-card-body li'); return getComputedStyle(p).fontSize; })()`);
			} else {
				view = await ev(`(${MEASURE})(document.querySelector('[data-fmt-probe="1"]'), ${JSON.stringify(PROBES)})`);
			}
			await crop('[data-fmt-probe="1"]', `${layout}-view`);
			// Open the editor the way a reader does (a planner item: double-click, a window).
			await clickAt(await editPoint('[data-fmt-probe="1"] :is(.section-card-body, .sfsc-planner-item-body)'), planner ? 2 : 1);
			await sleep(1300);
			const root = await ev(`document.querySelector(".section-card.is-editing") ? ".section-card.is-editing" : document.querySelector(".modal-container .cm-editor, .modal-container textarea") ? ".modal-container .modal" : null`);
			if (!root) { results.push(`${layout}: clicking the card did not open an editor`); continue; }
			where = root.includes("modal") ? "a window" : "the card";
			if (MODE === "plain") {
				edit = await ev(`(() => { const t = document.querySelector(${JSON.stringify(root)}).querySelector("textarea"); return t ? getComputedStyle(t).fontSize : null; })()`);
				if (edit !== view) found.push([layout, `text ${view} in view, ${edit} in the plain editor`]);
			} else {
				edit = await ev(`(${MEASURE})(document.querySelector(${JSON.stringify(root)}), ${JSON.stringify(PROBES)})`);
				compare(layout, view, edit);
			}
			await crop(root, `${layout}-edit`);
			await escape();
			await sleep(1000);
			for (let k = 0; k < 2 && (await ev(`!!document.querySelector(".modal-container")`)); k++) { await escape(); await sleep(600); }
			if (await ev(`!!document.querySelector(".section-card.is-editing")`)) results.push(`${layout}: Escape left the editor open`);
			await ev(`(() => { const v = ${V}; if (v.isMaximized()) v.closeMaximized(); return 1; })()`);
			const n = MODE === "plain" ? "" : ` — ${Object.keys(view).length} lines measured`;
			results.push(`${layout}: "${title}" edits in ${where}${n}`);
			if (process.env.DUMP) console.log(layout, JSON.stringify({ view, edit }, null, 1));
		} catch (e) {
			results.push(`${layout}: ERROR ${String(e.message).slice(0, 200)}`);
		}
	}
} finally {
	// Put everything back: the tab and the note first (closing the tab saves its view),
	// then the settings and the note's remembered view.
	await ev(`(() => { app.workspace.getLeavesOfType("section-cards-view").filter((l) => l.view.filePath === ${JSON.stringify(NOTE)}).forEach((l) => l.detach()); return 1; })()`);
	if (created) await ev(`(async () => { const f = app.vault.getFileByPath(${JSON.stringify(NOTE)}); if (f) await app.vault.delete(f); return 1; })()`);
	await sleep(500);
	await ev(`(async () => {
		${P}.settings.editorMode = ${JSON.stringify(saved.mode)};
		${P}.settings.fontScale = ${JSON.stringify(saved.scale)};
		${P}.applyFontScale();
		const perFile = ${JSON.stringify(saved.perFile)};
		if (perFile) ${P}.settings.perFile[${JSON.stringify(NOTE)}] = perFile;
		else delete ${P}.settings.perFile?.[${JSON.stringify(NOTE)}];
		await ${P}.saveSettings();
		return 1;
	})()`);
	ws.close();
}

const unexpected = found.filter(([layout, text]) => !why(layout, text));
const expected = found.filter(([layout, text]) => why(layout, text));
console.log(`editor mode: ${MODE}${SCALE ? `, font scale ${SCALE}%` : ""}`);
for (const r of results) console.log("  " + r);
if (expected.length) {
	console.log(`\n${expected.length} by design:`);
	for (const [layout, text] of expected) console.log(`  · ${layout}: ${text} (${why(layout, text)})`);
}
console.log(unexpected.length ? `\n${unexpected.length} differences:` : "\nno unexpected differences");
for (const [layout, text] of unexpected) console.log(`  - ${layout}: ${text}`);
const broken = results.some((r) => /ERROR|did not open|left the editor open|no visible card/.test(r));
process.exit(unexpected.length || broken ? 1 : 0);
