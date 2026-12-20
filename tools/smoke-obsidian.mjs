// Live smoke suite: exercise every plugin feature in a running Obsidian (DevTools port
// 9222, see drive-obsidian.mjs) and report pass/fail per feature. The sample vault's
// "Daily Notes 2026.md" is the fixture; its text is restored and any note the suite
// creates is deleted at the end. Run: node tools/smoke-obsidian.mjs
const port = process.env.PORT ?? "9222";
const NOTE = process.env.NOTE ?? "Daily Notes 2026.md";
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find((t) => t.type === "page" && /Obsidian/.test(t.title ?? ""));
if (!page) throw new Error("no Obsidian page target");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); const p = pending.get(d.id); if (p) { pending.delete(d.id); d.error ? p.bad(new Error(JSON.stringify(d.error))) : p.ok(d.result); } };
const send = (method, params = {}) => new Promise((ok, bad) => { const n = ++id; pending.set(n, { ok, bad }); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails)); return r.result.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rect = (sel) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...extra });
const click = async (sel, mods = 0) => { const r = await rect(sel); if (!r) throw new Error("no element " + sel); await mouse("mouseMoved", r.x, r.y); await mouse("mousePressed", r.x, r.y, { button: "left", clickCount: 1, modifiers: mods }); await mouse("mouseReleased", r.x, r.y, { button: "left", clickCount: 1, modifiers: mods }); await sleep(250); };
const dblclick = async (sel) => { const r = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.scrollIntoView({ block: "nearest" }); const b = el.getBoundingClientRect(); return { x: b.right - 6, y: b.top + 18 }; })()`); await mouse("mouseMoved", r.x, r.y); for (const c of [1, 2]) { await mouse("mousePressed", r.x, r.y, { button: "left", clickCount: c }); await mouse("mouseReleased", r.x, r.y, { button: "left", clickCount: c }); } await sleep(400); };
const hover = async (sel) => { const r = await rect(sel); await mouse("mouseMoved", r.x, r.y); await sleep(200); };
const key = async (k, mods = 0) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, modifiers: mods, text: k.length === 1 ? k : undefined }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, modifiers: mods }); await sleep(250); };
const type = async (text) => { for (const ch of text) await send("Input.dispatchKeyEvent", { type: "char", text: ch }); await sleep(100); };
// The fixture's cards leaf — the checks query the document, so other cards tabs are closed first.
const V = `app.workspace.getLeavesOfType("section-cards-view").find((l) => l.view.filePath === ${JSON.stringify(NOTE)}).view`;
const P = `app.plugins.plugins["single-file-section-cards"]`;
const noteText = () => ev(`app.vault.read(app.vault.getFileByPath(${JSON.stringify(NOTE)}))`);
const pickLayout = async (label) => { await click(".section-cards-layout-btn"); await ev(`(() => { [...document.querySelectorAll(".sfsc-picker-tile")].find(x => (x.querySelector(".sfsc-picker-tile-label") ?? x).textContent.trim() === ${JSON.stringify(label)}).click(); return 1; })()`); await sleep(900); };
const pick = async (btnSel, label) => { await click(btnSel); await ev(`(() => { const t = [...document.querySelectorAll(".sfsc-picker-tile")].find(x => (x.querySelector(".sfsc-picker-tile-label") ?? x).textContent.trim() === ${JSON.stringify(label)}); if (!t) throw new Error("no tile " + ${JSON.stringify(label)}); t.click(); return 1; })()`); await sleep(700); };
const modalOpen = () => ev(`!!document.querySelector(".modal-container .modal")`);
const modalTitle = async () => { await sleep(600); return ev(`(() => { const hs = [...document.querySelectorAll(".modal-container h3, .modal-container .modal-title")].map(h => h.textContent.trim()).filter(Boolean); return hs[hs.length - 1] ?? ""; })()`); };
const modalDebug = () => ev(`JSON.stringify([...document.querySelectorAll(".modal-container")].map(c => ({ cls: c.className, h3s: [...c.querySelectorAll("h3")].map(h => h.textContent) })))`);
const closeModals = async () => { for (let i = 0; i < 3; i++) { if (!(await modalOpen())) break; await key("Escape"); } };

const results = [];
const settle = async () => { await closeModals(); if (await ev(`!!document.querySelector(".menu, .sfsc-picker-pop")`)) await key("Escape"); await mouse("mouseMoved", 5, 400); await sleep(150); };
const check = async (name, fn) => { try { await settle(); const detail = await fn(); results.push({ name, ok: true, detail }); } catch (e) { results.push({ name, ok: false, detail: String(e.message ?? e).slice(0, 200) }); } };

const original = await noteText();
await ev(`(() => { window.__sfscErrors = []; window.addEventListener("error", e => window.__sfscErrors.push(String(e.message))); window.addEventListener("unhandledrejection", e => window.__sfscErrors.push("rejection: " + String(e.reason))); return 1; })()`);
await ev(`${P}.openCardsView(${JSON.stringify(NOTE)})`); await sleep(1200);
await closeModals();
// The checks address cards by position and expect them all open: the fixture's pins,
// folds, flips and colors are set aside for the run and put back at the end.
const savedPerFile = await ev(`JSON.stringify(${P}.settings.perFile?.[${JSON.stringify(NOTE)}] ?? null)`);
await ev(`(async () => { const pf = ${P}.settings.perFile?.[${JSON.stringify(NOTE)}]; if (pf) { delete pf.pinned; delete pf.collapsed; delete pf.flipped; delete pf.colors; } await ${P}.saveSettings(); await ${V}.refresh(); return 1; })()`);
await sleep(600);

try {
	// ---- layouts
	for (const label of ["Grid Aligned", "Tight", "Horizontal", "Tasks Only", "Vertical", "Rolodex", "Day Planner", "Custom Grid", "Images", "Links", "Calendar", "Table", "Tree", "Binder", "Grid"]) {
		await check(`layout: ${label}`, async () => {
			await pickLayout(label);
			return ev(`(() => { const v = ${V}; const c = v.contentEl; const shown = { grid: c.querySelectorAll(".section-card").length, planner: c.querySelectorAll(".sfsc-planner-item").length, rolo: c.querySelectorAll(".sfsc-rolo-tab").length, cal: c.querySelectorAll(".sc-cal-month").length, heat: c.querySelectorAll(".sc-heat-wrap, .sc-heat-cell, .sc-heat-day").length, table: c.querySelectorAll(".sc-table tr").length, tree: c.querySelectorAll(".sc-tree-node").length, tray: c.querySelectorAll(".section-cards-tray-tile").length }; return v.layout + " · " + JSON.stringify(shown); })()`);
		});
	}
	// ---- view modes
	await check("view mode: Hierarchy", async () => { await pick(".section-cards-mode-btn", "Hierarchy view"); return ev(`${V}.contentEl.querySelectorAll(".section-cards-hier-col").length + " columns"`); });
	await check("view mode: Divider", async () => { await pick(".section-cards-mode-btn", "Divider view"); return ev(`${V}.contentEl.querySelectorAll(".section-cards-section-bar").length + " bars"`); });
	await check("view mode: Default", async () => { await pick(".section-cards-mode-btn", "Default view"); return ev(`(${V}.hierarchyOn || ${V}.sectionsOn) ? Promise.reject(new Error("a mode still on")) : "flat"`); });
	// ---- sort / group
	await check("sort: Z → A then A → Z", async () => {
		await pick(".section-cards-sort-btn", "Z → A");
		const desc = await ev(`[...${V}.contentEl.querySelectorAll(".section-card-title")].map(t => t.textContent)`);
		await pick(".section-cards-sort-btn", "A → Z");
		const asc = await ev(`[...${V}.contentEl.querySelectorAll(".section-card-title")].map(t => t.textContent)`);
		if (desc[0] !== asc[asc.length - 1]) throw new Error("orders don't mirror: " + desc[0] + " vs " + asc[asc.length - 1]);
		return `${desc[0]} … ${desc[desc.length - 1]}`;
	});
	await check("group: Tag then None", async () => { await pick(".section-cards-group-btn", "Tag"); const bars = await ev(`${V}.contentEl.querySelectorAll(".section-cards-section-bar").length`); await pick(".section-cards-group-btn", "None"); if (!bars) throw new Error("no divider bars"); return bars + " tag bars"; });
	// ---- filter, stars, level
	await check("filter box narrows the wall, Esc clears", async () => {
		const total = await ev(`${V}.contentEl.querySelectorAll(".section-card").length`);
		await click(".section-cards-filter-input"); await type("backup"); await sleep(400);
		const shown = await ev(`[...${V}.contentEl.querySelectorAll(".section-card")].filter(c => !c.classList.contains("is-filtered-out")).length`);
		await key("Escape"); await sleep(300);
		const after = await ev(`[...${V}.contentEl.querySelectorAll(".section-card")].filter(c => !c.classList.contains("is-filtered-out")).length`);
		if (!(shown < total && after === total)) throw new Error(`total ${total}, filtered ${shown}, after ${after}`);
		return `${total} → ${shown} → ${after}`;
	});
	await check("S toggles starred-only", async () => { const t = await noteText(); if (!t.includes("⭐")) { await ev(`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(NOTE)}), ${JSON.stringify(t.replace(/(### 2026-08-06, Thursday\n)/, "$1- ⭐ a starred line\n"))})`); await sleep(1500); } await click(".section-cards-grid"); await key("s"); const on = await ev(`${V}.contentEl.hasClass("is-starred-only")`); await key("s"); const off = await ev(`${V}.contentEl.hasClass("is-starred-only")`); if (!on || off) throw new Error(`on ${on} off ${off}`); return "on then off"; });
	await check("card level: H2 then H3", async () => { await pick(".section-cards-level-btn", "H2"); const l2 = await ev(`${V}.headingLevel + ":" + ${V}.contentEl.querySelectorAll(".section-card").length`); await pick(".section-cards-level-btn", "H3"); const l3 = await ev(`${V}.headingLevel + ":" + ${V}.contentEl.querySelectorAll(".section-card").length`); if (!l2.startsWith("2:") || !l3.startsWith("3:")) throw new Error(l2 + " / " + l3); return `H2 ${l2.split(":")[1]} cards, H3 ${l3.split(":")[1]} cards`; });
	// ---- card actions (strip builds on hover)
	await check("hover builds the action strip", async () => { await hover(".section-card:nth-of-type(2) .section-card-header"); const n = await ev(`document.querySelector(".section-card:nth-of-type(2) .section-card-actions button") ? document.querySelectorAll(".section-card:nth-of-type(2) .section-card-actions button").length : 0`); if (n < 5) throw new Error("buttons: " + n); return n + " buttons"; });
	await check("task checkbox toggles the file line and back", async () => {
		const before = await noteText();
		await mouse("mouseMoved", 5, 400); await sleep(300);
		await click(".section-card:nth-of-type(2) .task-list-item:nth-of-type(2) .task-list-item-checkbox"); await sleep(1200);
		const mid = await noteText();
		await click(".section-card:nth-of-type(2) .task-list-item:nth-of-type(2) .task-list-item-checkbox"); await sleep(1200);
		const after = await noteText();
		if (mid === before) throw new Error("file unchanged after tick");
		if (after !== before) throw new Error("file differs after untick");
		return "ticked and unticked";
	});
	await check("pin and unpin", async () => { await hover(".section-card:nth-of-type(2) .section-card-header"); await click(".section-card:nth-of-type(2) .section-card-pin"); await sleep(600); const pinned = await ev(`${P}.getPinned(${JSON.stringify(NOTE)}).length`); await click(".section-card:nth-of-type(1) .section-card-pin"); await sleep(600); const after = await ev(`${P}.getPinned(${JSON.stringify(NOTE)}).length`); if (pinned !== 1 || after !== 0) throw new Error(`pinned ${pinned} after ${after}`); return "pinned to the top, then unpinned"; });
	await check("collapse and expand", async () => { await hover(".section-card:nth-of-type(2) .section-card-header"); await click(".section-card:nth-of-type(2) .section-card-collapse"); await sleep(500); const on = await ev(`document.querySelector(".section-card:nth-of-type(2)").classList.contains("is-collapsed")`); await click(".section-card:nth-of-type(2) .section-card-collapse"); await sleep(500); const off = await ev(`document.querySelector(".section-card:nth-of-type(2)").classList.contains("is-collapsed")`); if (!on || off) throw new Error(`on ${on} off ${off}`); return "collapsed then expanded"; });
	await check("color a card and clear it", async () => { const h = await ev(`${V}.cardEntries[1].holder.section.headingRaw`); await ev(`${P}.setCardColor(${JSON.stringify(NOTE)}, ${JSON.stringify(h)}, "red", ${V}.viewSettings())`); await sleep(800); const c = await ev(`document.querySelector(".section-card:nth-of-type(2)")?.getAttribute("data-sfsc-color")`); await ev(`${P}.setCardColor(${JSON.stringify(NOTE)}, ${JSON.stringify(h)}, null, ${V}.viewSettings())`); await sleep(600); if (c !== "red") throw new Error("color attr: " + c); return "red then cleared"; });
	await check("edit a card (double-click) and cancel", async () => { await dblclick(".section-card:nth-of-type(2) .section-card-body"); const editing = await ev(`!!document.querySelector(".section-card.is-editing .section-card-editor-embed, .section-card.is-editing .section-card-editor")`); await key("Escape"); await sleep(500); await closeModals(); const still = await ev(`!!document.querySelector(".section-card.is-editing")`); if (!editing || still) throw new Error(`editing ${editing} still ${still}`); return "editor opened, Esc closed"; });
	await check("quick add writes to the file", async () => { const before = await noteText(); await hover(".section-card:nth-of-type(2) .section-card-header"); await click(".section-card:nth-of-type(2) .section-card-quickadd"); await sleep(400); if (!(await modalOpen())) throw new Error("no quick-add dialog"); await click(".modal-container .cm-content"); await type("- [ ] smoke-suite task"); await sleep(200); await ev(`document.querySelector(".modal-container button.mod-cta").click()`); await sleep(1200); const after = await noteText(); if (!after.includes("smoke-suite task")) throw new Error("text not in file"); if (after.length <= before.length) throw new Error("file not longer"); return "task appended"; });
	await check("rename a card and back", async () => { const h = await ev(`${V}.cardEntries[1].holder.section`); await ev(`${V}.promptRenameCard(${V}.cardEntries[1].holder.section)`); await sleep(300); await ev(`(() => { const i = document.querySelector(".modal-container input"); i.value = "Smoke renamed"; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`); await ev(`document.querySelector(".modal-container button.mod-cta").click()`); await sleep(900); const t = await noteText(); if (!t.includes("### Smoke renamed")) throw new Error("heading not renamed"); const e = await ev(`${V}.cardEntries.find(e => e.holder.section.title === "Smoke renamed")?.holder.section`); await ev(`${V}.promptRenameCard(${V}.cardEntries.find(e => e.holder.section.title === "Smoke renamed").holder.section)`); await sleep(300); await ev(`(() => { const i = document.querySelector(".modal-container input"); i.value = ${JSON.stringify(h.title)}; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`); await ev(`document.querySelector(".modal-container button.mod-cta").click()`); await sleep(900); if (!(await noteText()).includes("### " + h.title)) throw new Error("not renamed back"); return `${h.title} → Smoke renamed → back`; });
	await check("selection: click, Ctrl+A, Esc", async () => { await click(".section-card:nth-of-type(3) .section-card-header"); const one = await ev(`document.querySelectorAll(".section-card.is-selected").length`); await key("a", 2); const all = await ev(`document.querySelectorAll(".section-card.is-selected").length`); const bar = await ev(`!document.querySelector(".sfsc-selection-bar").classList.contains("is-hidden")`); await key("Escape"); const none = await ev(`document.querySelectorAll(".section-card.is-selected").length`); if (one !== 1 || all < 10 || !bar || none !== 0) throw new Error(`one ${one} all ${all} bar ${bar} none ${none}`); return `1 → ${all} → 0, bar shown`; });
	await check("maximize (Ctrl-click) and Esc", async () => { await click(".section-card:nth-of-type(4) .section-card-header", 2); await sleep(400); const on = await ev(`!!document.querySelector(".section-card.is-maximized .section-card-big")`); await key("Escape"); await sleep(400); const off = await ev(`!!document.querySelector(".section-card.is-maximized")`); if (!on || off) throw new Error(`on ${on} off ${off}`); return "big then back"; });
	await check("flip: a card with a back turns over", async () => { const t = await noteText(); const withBack = t.replace(/(### 2026-08-04, Tuesday\n)/, "$1Front line.\n\n%% flip %%\nThe back.\n"); await ev(`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(NOTE)}), ${JSON.stringify(withBack)})`); await sleep(1500); const idx = await ev(`${V}.cardEntries.findIndex(e => e.backEl)`); if (idx < 0) throw new Error("no card with a back"); await hover(`.section-card:nth-of-type(${idx + 1}) .section-card-header`); await click(`.section-card:nth-of-type(${idx + 1}) .section-card-flip`); await sleep(700); const flipped = await ev(`document.querySelector(".section-card:nth-of-type(${idx + 1})").classList.contains("is-flipped")`); await click(`.section-card:nth-of-type(${idx + 1}) .section-card-flip`); await sleep(700); if (!flipped) throw new Error("did not flip"); return "flipped over and back"; });
	await check("delete a card (confirm dialog)", async () => { const before = await ev(`${V}.cardEntries.length`); await ev(`${V}.cardEntries.find(e => e.el === document.querySelector(".section-card:nth-of-type(2)"))?.ensureActions()`); await hover(".section-card:nth-of-type(2) .section-card-header"); await click(".section-card:nth-of-type(2) .section-card-delete"); await sleep(400); if (!(await modalOpen())) throw new Error("no confirm dialog"); await ev(`document.querySelector(".modal-container button.mod-warning, .modal-container button.mod-cta").click()`); await sleep(1200); const after = await ev(`${V}.cardEntries.length`); if (after !== before - 1) throw new Error(`${before} → ${after}`); return `${before} → ${after} cards`; });
	// The deleted card comes back before the later checks, which count on the whole note
	// (the planner's next-day arrow offers to create 07-14 when the delete took it).
	await ev(`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(NOTE)}), ${JSON.stringify(original)})`); await sleep(900);
	await check("new card (N)", async () => { await click(".section-cards-grid"); await key("n"); await sleep(400); if (!(await modalOpen())) throw new Error("no New card dialog"); await ev(`(() => { const i = document.querySelector(".modal-container input[type=text]"); i.value = "Smoke new card"; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`); await ev(`document.querySelector(".modal-container button.mod-cta").click()`); await sleep(1200); await closeModals(); await key("Escape"); await sleep(300); if (!(await noteText()).includes("Smoke new card")) throw new Error("heading not written"); return "written to the note"; });
	// ---- dialogs and menus
	await check("☰ menu (M) lists Card and Note groups", async () => { await click(".section-cards-grid"); await key("m"); const items = await ev(`[...document.querySelectorAll(".menu .menu-item-title")].map(t => t.textContent.trim())`); await key("Escape"); if (!items.includes("Card") || !items.includes("Note") || !items.includes("Reload from file")) throw new Error(items.join("|")); return items.length + " items"; });
	await check("? shortcuts dialog has groups", async () => { await ev(`document.querySelector(".section-cards-help-btn, button[aria-label^='Keyboard shortcuts']")?.click()`); await sleep(400); const groups = await ev(`[...document.querySelectorAll(".sfsc-shortcuts-group")].map(g => g.textContent)`); await closeModals(); if (groups.length !== 5 || !groups.includes("On the Calendar")) throw new Error("groups: " + groups.join("|")); return groups.join(", "); });
	await check("note picker (O) opens", async () => { await click(".section-cards-grid"); await key("o"); await sleep(400); const open = await ev(`!!document.querySelector(".prompt")`); await key("Escape"); if (!open) throw new Error("no picker"); return "opened"; });
	await check("Document setup dialog opens", async () => { await ev(`(() => { ${V}.openMainMenu(document.querySelector(".section-cards-menu-btn")); return 1; })()`); await sleep(300); await ev(`[...document.querySelectorAll(".menu .menu-item")].find(i => i.textContent.includes("Document setup")).click()`); await sleep(400); const title = await modalTitle(); await closeModals(); if (!/Document setup/i.test(title)) throw new Error("title: " + title + " modals: " + (await modalDebug())); return title; });
	await check("card template menu opens", async () => { await ev(`(() => { ${V}.openMainMenu(document.querySelector(".section-cards-menu-btn")); return 1; })()`); await sleep(300); await ev(`[...document.querySelectorAll(".menu .menu-item")].find(i => i.textContent.includes("Card template")).click()`); await sleep(300); const items = await ev(`[...document.querySelectorAll(".menu .menu-item-title")].map(t => t.textContent.trim())`); await key("Escape"); await sleep(200); if (!items.some(t => /template/i.test(t))) throw new Error(items.join("|")); return items.filter(Boolean).slice(0, 3).join(" · "); });
	await check("hide future dates hides cards, then off", async () => { const t = await noteText(); const future = t.replace(/(## August 2026\n)/, "$1\n### 2030-01-01, Tuesday\n- [ ] far future\n\n"); await ev(`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(NOTE)}), ${JSON.stringify(future)})`); await sleep(1500); await ev(`${P}.setDateHide(${JSON.stringify(NOTE)}, { future: true }, ${V}.viewSettings())`); await sleep(900); const hidden = await ev(`[...document.querySelectorAll(".section-card")].filter(c => c.classList.contains("is-filtered-out")).length`); const bar = await ev(`!document.querySelector(".sfsc-datebar").classList.contains("is-hidden")`); await ev(`${P}.setDateHide(${JSON.stringify(NOTE)}, { future: false }, ${V}.viewSettings())`); await sleep(900); const after = await ev(`[...document.querySelectorAll(".section-card")].filter(c => c.classList.contains("is-filtered-out")).length`); if (hidden < 1 || !bar || after !== 0) throw new Error(`hidden ${hidden} bar ${bar} after ${after}`); return `${hidden} hidden with status bar, then shown`; });
	await check("jump to a date's card", async () => { await ev(`${V}.jumpToDate("2026-08-05")`); await sleep(700); const linked = await ev(`!!document.querySelector(".section-card.is-linked")`); if (!linked) throw new Error("card not flashed"); return "landed and flashed"; });
	await check("hide a layout from the note, then restore", async () => { await ev(`${P}.setLayoutEnabled(${JSON.stringify(NOTE)}, "tree", false, ${V}.viewSettings())`); await sleep(500); await ev(`${V}.buildToolbar()`); await click(".section-cards-layout-btn"); const tiles = await ev(`[...document.querySelectorAll(".sfsc-picker-tile-label")].map(t => t.textContent)`); await key("Escape"); await ev(`${P}.setLayoutEnabled(${JSON.stringify(NOTE)}, "tree", true, ${V}.viewSettings())`); await ev(`${V}.buildToolbar()`); if (tiles.includes("Tree")) throw new Error("Tree still offered"); return "Tree left the picker, restored"; });
	await check("layout picker: Heatmap and Dashboard are no longer layouts", async () => { await click(".section-cards-layout-btn"); const tiles = await ev(`[...document.querySelectorAll(".sfsc-picker-tile-label")].map(t => t.textContent)`); await key("Escape"); if (tiles.includes("Heatmap") || tiles.includes("Dashboard")) throw new Error("offered: " + tiles.join(", ")); if (tiles.length < 10) throw new Error("picker short: " + tiles.join(", ")); return tiles.length + " layouts, no Heatmap or Dashboard"; });
	for (const old of ["heatmap", "dashboard"]) {
		await check(`a note remembered on the old ${old} layout opens on the Grid`, async () => { await ev(`(async () => { ${P}.settings.perFile[${JSON.stringify(NOTE)}].layout = ${JSON.stringify(old)}; await ${P}.saveSettings(); ${V}.applyStoredView(); await ${V}.refresh(); return 1; })()`); await sleep(800); const r = await ev(`[${V}.layout, ${V}.contentEl.querySelectorAll(".section-card").length, ${V}.contentEl.querySelectorAll(".sc-dash").length]`); if (r[0] !== "grid" || !r[1] || r[2]) throw new Error(JSON.stringify(r)); return `${old} → grid, ${r[1]} cards`; });
	}
	await pickLayout("Grid"); // settles the toolbar the stored-view reloads rebuilt
	// ---- canvas + saved layouts
	await check("Custom Grid: place, save a layout, apply, delete", async () => { await pickLayout("Custom Grid"); const h = await ev(`${V}.cardEntries[0].holder.section.headingRaw`); await ev(`${P}.saveCustomGrid(${JSON.stringify(NOTE)}, { [${JSON.stringify(h)}]: { x: 24, y: 24, w: 288, h: 192 } }, ${V}.viewSettings(), 1)`); await ev(`${V}.reloadPlacements()`); await sleep(900); const placed = await ev(`document.querySelectorAll(".section-card.is-placed").length`); await ev(`${P}.saveCanvasLayout(${JSON.stringify(NOTE)}, "Smoke layout", ${V}.viewSettings())`); await ev(`${V}.reloadPlacements()`); await sleep(700); const opts = await ev(`[...(document.querySelector(".section-cards-tray-layout-select")?.options ?? [])].map(o => o.text)`); await ev(`${P}.applySavedLayout(${JSON.stringify(NOTE)}, "Smoke layout")`); await sleep(700); await ev(`${P}.deleteSavedLayout(${JSON.stringify(NOTE)}, "Smoke layout")`); await ev(`${P}.saveCustomGrid(${JSON.stringify(NOTE)}, {}, ${V}.viewSettings(), 1)`); await ev(`${V}.reloadPlacements()`); await sleep(500); if (placed !== 1 || !opts.includes("Smoke layout")) throw new Error(`placed ${placed} opts ${opts.join("|")}`); return "1 card placed; layout saved, listed, applied, deleted"; });
	await check("Custom Grid: fold the tray to the bar and back", async () => { await click(".section-cards-tray-actions .section-cards-tray-toggle"); await sleep(700); const w1 = await ev(`Math.round(${V}.contentEl.querySelector(".section-cards-tray").getBoundingClientRect().width)`); await click(".section-cards-tray-bar"); await sleep(700); const w2 = await ev(`Math.round(${V}.contentEl.querySelector(".section-cards-tray").getBoundingClientRect().width)`); if (w1 > 40 || w2 < 100) throw new Error(`${w1} → ${w2}`); return `${w1}px bar → ${w2}px tray`; });
	// ---- calendar, planner
	await check("Calendar: click an empty day offers to create it", async () => { await pickLayout("Calendar"); await ev(`document.querySelector(".sc-cal-blank[data-sc-iso]:not(.sc-cal-pad)").click()`); await sleep(400); const title = await modalTitle(); const dbg = await modalDebug(); await closeModals(); if (!title) throw new Error("no dialog; modals: " + dbg); return title; });
	// Parked on the newest day, → offers to create tomorrow: step back one first.
	await check("Day Planner: next-day arrow and add box", async () => { await pickLayout("Day Planner"); if (await ev(`!!document.querySelector(".sfsc-planner-arrow.is-next.is-create")`)) { await click(".sfsc-planner-arrow.is-prev"); await sleep(700); } const t0 = await ev(`document.querySelector(".sfsc-planner-title")?.textContent`); await click(".sfsc-planner-arrow.is-next"); await sleep(700); const t1 = await ev(`document.querySelector(".sfsc-planner-title")?.textContent`); await closeModals(); await click(".sfsc-planner-addsub"); await sleep(300); const dlg = await modalTitle(); const prefilled = await ev(`document.querySelector(".modal-container input")?.value`); await closeModals(); if (!t0 || !t1 || t0 === t1) throw new Error(`${t0} → ${t1}`); if (!/New text or subsection/.test(dlg) || !/^#+ $/.test(prefilled ?? "")) throw new Error(`dialog ${dlg} value "${prefilled}" modals: ${await modalDebug()}`); return `${t0} → ${t1}; add box prefilled "${prefilled}"`; });
	// ---- notes: wizard, deck, sticky
	await check("New note wizard creates a Kanban note", async () => { await ev(`app.commands.executeCommandById("single-file-section-cards:new-structured-note")`); await sleep(400); await ev(`(() => { const s = document.querySelector(".sfsc-structured-modal select"); s.value = "kanban"; s.dispatchEvent(new Event("change", { bubbles: true })); return 1; })()`); await sleep(200); await ev(`(() => { const i = [...document.querySelectorAll(".sfsc-structured-modal input[type=text]")][0]; i.value = "Smoke Kanban"; i.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`); await ev(`document.querySelector(".sfsc-structured-modal button.mod-cta").click()`); await sleep(1500); const text = await ev(`app.vault.getFileByPath("Smoke Kanban.md") ? app.vault.read(app.vault.getFileByPath("Smoke Kanban.md")) : null`); const view = await ev(`(() => { const l = app.workspace.getLeavesOfType("section-cards-view").find(l => l.view.filePath === "Smoke Kanban.md"); return l ? l.view.layout : null; })()`); await ev(`(async () => { const l = app.workspace.getLeavesOfType("section-cards-view").find(l => l.view.filePath === "Smoke Kanban.md"); l?.detach(); const f = app.vault.getFileByPath("Smoke Kanban.md"); if (f) await app.vault.delete(f); return 1; })()`); if (!text || !text.includes("## To do") || !text.includes("## Done") || !text.includes("*Work that")) throw new Error("content: " + (text ?? "none").slice(0, 80)); if (view !== "vertical") throw new Error("layout " + view); return "To do / In progress / Done with hints, opened in Vertical"; });
	await check("Deck (D) shows tiles, D returns", async () => { await ev(`${P}.openCardsView(${JSON.stringify(NOTE)})`); await sleep(600); await click(".section-cards-grid, .sfsc-planner"); await key("d"); await sleep(700); const tiles = await ev(`document.querySelectorAll(".sfsc-deck-card").length`); const label = await ev(`document.querySelector(".section-cards-file-btn span")?.textContent`); await key("d"); await sleep(600); if (tiles < 1 || label !== "Choose a note…") throw new Error(`tiles ${tiles} label ${label}`); return `${tiles} tiles, picker reads "Choose a note…"`; });
	await check("sticky window opens and closes", async () => { const h = await ev(`${V}.cardEntries[0].holder.section.headingRaw`); await ev(`${P}.openSticky(${JSON.stringify(NOTE)}, ${JSON.stringify(h)})`); await sleep(1500); const s = await ev(`app.workspace.getLeavesOfType("section-cards-view").filter(l => l.view.sticky).map(l => l.view.getDisplayText())`); await ev(`app.workspace.getLeavesOfType("section-cards-view").filter(l => l.view.sticky).forEach(l => l.detach())`); if (s.length !== 1) throw new Error("stickies: " + s.length); return s[0]; });
	// ---- view mode picker: only on the layouts it acts on
	await check("view mode picker leaves the toolbar where it can't apply", async () => {
		const seen = {};
		for (const label of ["Rolodex", "Calendar", "Custom Grid", "Table", "Tight", "Grid"]) {
			await pickLayout(label);
			seen[label] = await ev(`!!${V}.contentEl.querySelector(".section-cards-mode-control")`);
		}
		const wrong = Object.entries(seen).filter(([l, on]) => on !== (l === "Tight" || l === "Grid"));
		if (wrong.length) throw new Error(JSON.stringify(seen));
		return "on Tight and Grid only";
	});
	// The Calendar's jump to today once scrolled the tab's own box (scrollIntoView goes
	// past the pane), sliding the toolbar out of the tab. Needs a note with today in it.
	await check("Images → Calendar keeps the toolbar in the tab (today's card present)", async () => {
		const path = "Smoke Calendar.md";
		await ev(`(async () => { const m = window.moment; const lines = []; for (let i = -40; i <= 40; i++) { const d = m().add(i, "days"); lines.push("### " + d.format("YYYY-MM-DD, dddd"), "- [ ] task " + i, ""); } const f = app.vault.getFileByPath(${JSON.stringify(path)}); if (f) await app.vault.modify(f, lines.join("\\n")); else await app.vault.create(${JSON.stringify(path)}, lines.join("\\n")); return 1; })()`);
		// Held by reference: the view's filePath changes once it shows the temporary note.
		await ev(`(() => { window.__smokeCalView = ${V}; return 1; })()`);
		const VC = `window.__smokeCalView`;
		const seen = {};
		const range0 = await ev(`${VC}.calendarRange`);
		try {
			await ev(`${VC}.navigateTo(${JSON.stringify(path)})`);
			await sleep(1000);
			for (const range of ["week", "2weeks", "month"]) {
				await ev(`(() => { ${VC}.calendarRange = ${JSON.stringify(range)}; ${VC}.setLayout("images"); return 1; })()`);
				await sleep(1300);
				await ev(`(() => { ${VC}.setLayout("calendar"); return 1; })()`);
				await sleep(1800);
				seen[range] = await ev(`(() => { const v = ${VC}; const bar = v.contentEl.querySelector(".section-cards-toolbar").getBoundingClientRect().top; return { shift: Math.round(bar - v.containerEl.getBoundingClientRect().top), leafScroll: v.containerEl.scrollTop + v.containerEl.scrollLeft }; })()`);
			}
		} finally {
			await ev(`(async () => { const v = ${VC}; v.calendarRange = ${JSON.stringify(range0)}; v.setLayout("grid"); await v.navigateTo(${JSON.stringify(NOTE)}); const f = app.vault.getFileByPath(${JSON.stringify(path)}); if (f) await app.vault.delete(f); return 1; })()`);
			await sleep(900);
		}
		const bad = Object.entries(seen).filter(([, r]) => r.leafScroll !== 0 || r.shift < 0);
		if (bad.length) throw new Error(JSON.stringify(seen));
		return "week, two weeks, month: toolbar in place";
	});
	// ---- dashboard sidebar: opens beside any layout, follows edits, ticks, reveals, closes
	await check("dashboard sidebar: opens from the toolbar beside the Grid", async () => {
		await pickLayout("Grid");
		await click(".section-cards-dashside-btn");
		await sleep(1000);
		const r = await ev(`(() => { const s = document.querySelector(".sc-dash-sidebar"); return { title: s?.querySelector(".sc-dash-title")?.textContent, panels: s?.querySelectorAll(".sc-dash-panel").length ?? 0, active: document.querySelector(".section-cards-dashside-btn").classList.contains("is-active") }; })()`);
		if (r.title !== NOTE.replace(/\.md$/, "") || r.panels < 4 || !r.active) throw new Error(JSON.stringify(r));
		return `${r.panels} panels, button on`;
	});
	await check("dashboard sidebar: an edit on disk shows up, ticking writes the note", async () => {
		await ev(`(async () => { const today = window.moment().format("YYYY-MM-DD"); await app.vault.process(app.vault.getFileByPath(${JSON.stringify(NOTE)}), (c) => c + "\\n- [ ] sidebar smoke 📅 " + today + "\\n"); return 1; })()`);
		await sleep(1500);
		const shown = await ev(`[...document.querySelectorAll(".sc-dash-sidebar .sc-dash-task-title")].some((t) => t.textContent === "sidebar smoke")`);
		if (!shown) throw new Error("new task not in the sidebar");
		await ev(`(() => { const row = [...document.querySelectorAll(".sc-dash-sidebar .sc-dash-task")].find((r) => r.textContent.includes("sidebar smoke")); row.querySelector("input").click(); return 1; })()`);
		await sleep(1500);
		const ticked = /- \[x\] sidebar smoke/.test(await noteText());
		const gone = await ev(`![...document.querySelectorAll(".sc-dash-sidebar .sc-dash-task-title")].some((t) => t.textContent === "sidebar smoke")`);
		await ev(`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(NOTE)}), ${JSON.stringify(original)})`);
		await sleep(800);
		if (!ticked || !gone) throw new Error(`ticked ${ticked}, left the list ${gone}`);
		return "appeared, ticked in the note, left Needs attention";
	});
	await check("dashboard sidebar: follows a layout switch and a level click", async () => {
		await pickLayout("Tasks Only");
		const title = await ev(`document.querySelector(".sc-dash-sidebar .sc-dash-title")?.textContent`);
		const before = await ev(`${V}.headingLevel`);
		await ev(`(() => { [...document.querySelectorAll(".sc-dash-sidebar .sc-dash-level")].find((r) => !r.classList.contains("is-current")).click(); return 1; })()`);
		await sleep(1200);
		const after = await ev(`[${V}.layout, ${V}.headingLevel, document.querySelector(".sc-dash-sidebar .sc-dash-level.is-current .sc-dash-level-name")?.textContent]`);
		await ev(`${V}.changeHeadingLevel(${before})`);
		await sleep(800);
		if (!title || after[0] !== "tasks" || after[1] === before || after[2] !== "H" + after[1]) throw new Error(JSON.stringify({ title, before, after }));
		return `kept Tasks Only, H${before} → H${after[1]}, sidebar marks it`;
	});
	await check("dashboard sidebar: a ranked card opens the note at its heading", async () => {
		const want = await ev(`document.querySelector(".sc-dash-sidebar .sc-dash-rank-title")?.textContent`);
		await ev(`(() => { document.querySelector(".sc-dash-sidebar .sc-dash-rank").click(); return 1; })()`);
		await sleep(1200);
		const got = await ev(`(() => { const v = app.workspace.activeLeaf.view; if (v.getViewType() !== "markdown") return null; const line = v.editor.getLine(v.editor.getCursor().line); v.leaf.detach(); return line; })()`);
		await sleep(500);
		if (!want || !got || !got.includes(want)) throw new Error(`${want} → ${got}`);
		return got;
	});
	// ---- the Heatmap, in the dashboard sidebar
	const SB = `document.querySelector(".sc-dash-sidebar")`;
	await check("sidebar heatmap: the switch shows it, with cells and stats", async () => {
		await ev(`${P}.openCardsView(${JSON.stringify(NOTE)})`); await sleep(600);
		await ev(`(() => { [...${SB}.querySelectorAll(".sc-dash-sidebar-modes button")].find((b) => b.textContent === "Heatmap").click(); return 1; })()`);
		await sleep(900);
		const r = await ev(`(() => { const s = ${SB}; return { cells: s.querySelectorAll(".sc-heat-graph .sc-heat-cell:not(.is-pad)").length, filled: s.querySelectorAll(".sc-heat-graph .sc-heat-cell.lv1, .sc-heat-graph .sc-heat-cell.lv2, .sc-heat-graph .sc-heat-cell.lv3, .sc-heat-graph .sc-heat-cell.lv4").length, stats: s.querySelectorAll(".sc-heat-stat").length, active: s.querySelector(".sc-dash-sidebar-modes .is-active")?.textContent, overflowX: s.scrollWidth > s.clientWidth + 2 }; })()`);
		if (!r.cells || !r.filled || r.stats < 3 || r.active !== "Heatmap" || r.overflowX) throw new Error(JSON.stringify(r));
		return `${r.cells} days, ${r.filled} with cards, ${r.stats} stats`;
	});
	await check("sidebar heatmap: shading by completion date is remembered for the note", async () => {
		await ev(`(() => { const sel = ${SB}.querySelector(".sc-heat-metric select"); sel.value = "completed"; sel.dispatchEvent(new Event("change")); return 1; })()`);
		await sleep(900);
		const r = await ev(`[${P}.getHeatmapOptions(${JSON.stringify(NOTE)}).metric, ${SB}.querySelector(".sc-heat-metric select")?.value, [...${SB}.querySelectorAll(".sc-heat-stat-label")].map((l) => l.textContent).join("|")]`);
		await ev(`(() => { const sel = ${SB}.querySelector(".sc-heat-metric select"); sel.value = "done"; sel.dispatchEvent(new Event("change")); return 1; })()`);
		await sleep(700);
		if (r[0] !== "completed" || r[1] !== "completed" || !/completed/.test(r[2])) throw new Error(JSON.stringify(r));
		return r[2];
	});
	await check("sidebar heatmap: Month span steps back and Today returns", async () => {
		await ev(`(() => { [...${SB}.querySelectorAll(".sc-heat-range")].find((b) => b.textContent === "Month").click(); return 1; })()`);
		await sleep(800);
		const now = await ev(`${SB}.querySelector(".sc-heat-period")?.textContent`);
		await ev(`(() => { ${SB}.querySelector(".sc-heat-step").click(); return 1; })()`); await sleep(600);
		const back = await ev(`${SB}.querySelector(".sc-heat-period")?.textContent`);
		const todayBtn = await ev(`!!${SB}.querySelector(".sc-heat-today")`);
		await ev(`(() => { ${SB}.querySelector(".sc-heat-today")?.click(); return 1; })()`); await sleep(600);
		const again = await ev(`${SB}.querySelector(".sc-heat-period")?.textContent`);
		await ev(`(() => { [...${SB}.querySelectorAll(".sc-heat-range")].find((b) => b.textContent === "All").click(); return 1; })()`); await sleep(600);
		if (!now || back === now || !todayBtn || again !== now) throw new Error(JSON.stringify({ now, back, todayBtn, again }));
		return `${now} → ${back} → ${again}`;
	});
	await check("sidebar heatmap: hovering a day previews it; clicking opens its card", async () => {
		const sel = ".sc-dash-sidebar .sc-heat-graph .sc-heat-cell.lv2, .sc-dash-sidebar .sc-heat-graph .sc-heat-cell.lv3, .sc-dash-sidebar .sc-heat-graph .sc-heat-cell.lv4, .sc-dash-sidebar .sc-heat-graph .sc-heat-cell.lv1";
		await hover(sel); await sleep(600);
		const preview = await ev(`(() => { const p = document.querySelector(".sc-heat-preview"); if (!p) return null; const r = p.getBoundingClientRect(); return { title: p.querySelector(".sc-heat-preview-title")?.textContent, onScreen: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 }; })()`);
		await click(sel); await sleep(1200);
		const got = await ev(`(() => { const v = app.workspace.activeLeaf.view; if (v.getViewType() !== "markdown") return v.getViewType(); const line = v.editor.getLine(v.editor.getCursor().line); v.leaf.detach(); return line; })()`);
		const left = await ev(`!!document.querySelector(".sc-heat-preview")`);
		await sleep(400);
		if (!preview?.title || !preview.onScreen || !got || !got.includes(preview.title) || left) throw new Error(JSON.stringify({ preview, got, left }));
		return `${preview.title} → ${got}`;
	});
	await check("sidebar heatmap: the Days panel's Heatmap button switches the sidebar to it", async () => {
		await ev(`(() => { [...${SB}.querySelectorAll(".sc-dash-sidebar-modes button")].find((b) => b.textContent === "Dashboard").click(); return 1; })()`);
		await sleep(900);
		const before = await ev(`${V}.layout`);
		await ev(`(() => { [...${SB}.querySelectorAll(".sc-dash-actions button")].find((b) => b.textContent === "Heatmap").click(); return 1; })()`);
		await sleep(1200);
		const r = await ev(`[app.workspace.getLeavesOfType("section-cards-dashboard-sidebar").length, ${SB}.querySelector(".sc-dash-sidebar-modes .is-active")?.textContent, ${SB}.querySelectorAll(".sc-heat-cell").length, ${V}.layout]`);
		if (r[0] !== 1 || r[1] !== "Heatmap" || !r[2] || r[3] !== before) throw new Error(JSON.stringify([...r, before]));
		return `one sidebar, now on the Heatmap; the layout stays on ${before}`;
	});
	await check("sidebar heatmap: switching back shows the dashboard panels", async () => {
		await ev(`(() => { [...${SB}.querySelectorAll(".sc-dash-sidebar-modes button")].find((b) => b.textContent === "Dashboard").click(); return 1; })()`);
		await sleep(900);
		const r = await ev(`[${SB}.querySelectorAll(".sc-dash-panel").length, ${SB}.querySelectorAll(".sc-heat-cell").length]`);
		if (r[0] < 4 || r[1]) throw new Error(JSON.stringify(r));
		return r[0] + " panels";
	});
	await check("dashboard sidebar: the toolbar button closes it", async () => {
		await ev(`${P}.openCardsView(${JSON.stringify(NOTE)})`);
		await sleep(600);
		await click(".section-cards-dashside-btn");
		await sleep(600);
		const r = await ev(`[app.workspace.getLeavesOfType("section-cards-dashboard-sidebar").length, document.querySelector(".section-cards-dashside-btn").classList.contains("is-active")]`);
		if (r[0] || r[1]) throw new Error(JSON.stringify(r));
		return "closed, button off";
	});
	await check("no uncaught errors during the run", async () => { const errs = await ev(`window.__sfscErrors`); if (errs.length) throw new Error(errs.join(" | ")); return "clean"; });
} finally {
	// Put the fixture back: original text, Grid at H3, no leftovers.
	await ev(`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(NOTE)}), ${JSON.stringify(original)})`);
	await ev(`(async () => { const f = app.vault.getFileByPath("Smoke Kanban.md"); if (f) await app.vault.delete(f); return 1; })()`);
	await ev(`(async () => { const f = app.vault.getFileByPath("Smoke Calendar.md"); if (f) await app.vault.delete(f); return 1; })()`);
	await ev(`${P}.deleteSavedLayout(${JSON.stringify(NOTE)}, "Smoke layout")`);
	if (savedPerFile && savedPerFile !== "null") await ev(`(async () => { ${P}.settings.perFile[${JSON.stringify(NOTE)}] = ${savedPerFile}; await ${P}.saveSettings(); return 1; })()`);
	await closeModals();
	await ev(`(() => { app.workspace.getLeavesOfType("section-cards-dashboard-sidebar").forEach((l) => l.detach()); return 1; })()`);
	await ev(`${P}.openCardsView(${JSON.stringify(NOTE)})`); await sleep(500);
	await pickLayout("Grid").catch(() => {});
	ws.close();
}
const pass = results.filter((r) => r.ok).length;
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? "  — " + r.detail : ""}`);
console.log(`\n${pass}/${results.length} passed`);
if (pass !== results.length) process.exitCode = 1;
