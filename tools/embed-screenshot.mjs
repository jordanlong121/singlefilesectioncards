// The README's section-embeds screenshot (screenshots/embeds.png), taken from the running
// Obsidian like tools/live-screenshots.mjs: start Obsidian on the sample vault with
// --remote-debugging-port=9222 (PORT overrides), then `node tools/embed-screenshot.mjs`.
// The staging notes in tools/embed-shot/ are copied into the vault as "Embed Shot/" —
// a Project Notes note holding two embeds (a set of meeting sections by tag, and one day
// of a daily note) — and removed afterwards; the window is put back as it was.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const port = process.env.PORT ?? "9222";
const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(here, "..", "screenshots", "embeds.png");
const stage = path.join(here, "embed-shot");
const dir = path.join(here, "..", "sample-vault", "Embed Shot");
const WIDTH = 1000;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find((t) => t.type === "page" && /Obsidian/.test(t.title ?? "")) ?? targets.find((t) => t.type === "page");
if (!page) throw new Error("no Obsidian page target on port " + port);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
let id = 0;
const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); const p = pending.get(d.id); if (p) { pending.delete(d.id); d.error ? p.bad(new Error(JSON.stringify(d.error))) : p.ok(d.result); } };
const send = (method, params = {}) => new Promise((ok, bad) => { const n = ++id; pending.set(n, { ok, bad }); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => {
	const r = await send("Runtime.evaluate", { expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true });
	if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails));
	return r.result.value;
};
const sleep = (ms) => new Promise((k) => setTimeout(k, ms));

const P = `app.plugins.plugins["single-file-section-cards"]`;
const MEETINGS = "Embed Shot/Meeting Minutes.md";
const COLORS = { "## 2026-12-10 Atlas weekly sync": "blue", "## 2026-12-03 Atlas vendor call": "yellow" };
const saved = JSON.parse(
	await ev(`(() => { const w = require("electron").remote.getCurrentWindow(); return JSON.stringify({ theme: app.vault.getConfig("theme"), size: w.getContentSize(), left: app.workspace.leftSplit.collapsed, right: app.workspace.rightSplit.collapsed }); })()`),
);
try {
	fs.mkdirSync(dir, { recursive: true });
	for (const name of fs.readdirSync(stage)) fs.copyFileSync(path.join(stage, name), path.join(dir, name));
	await sleep(1500);
	const height = await ev(`(async () => {
		const pause = (ms) => new Promise((r) => setTimeout(r, ms));
		app.changeTheme("obsidian");
		app.workspace.leftSplit.collapse();
		app.workspace.rightSplit.collapse();
		const style = document.createElement("style");
		style.id = "sfsc-live-shot";
		style.textContent = ".status-bar, .view-header-breadcrumb, .view-header-breadcrumb-separator { display: none; }";
		document.head.appendChild(style);
		require("electron").remote.getCurrentWindow().setContentSize(${WIDTH}, 760);
		for (const l of app.workspace.getLeavesOfType("section-cards-view")) l.detach();
		for (const l of app.workspace.getLeavesOfType("markdown")) l.detach();
		const p = ${P};
		for (const [heading, color] of Object.entries(${JSON.stringify(COLORS)})) await p.setCardColor(${JSON.stringify(MEETINGS)}, heading, color, {});
		const leaf = app.workspace.getLeaf("tab");
		await leaf.openFile(app.vault.getAbstractFileByPath("Embed Shot/Project Notes.md"), { state: { mode: "preview" } });
		await pause(2500);
		// Just tall enough for the whole note.
		const embeds = [...leaf.view.containerEl.querySelectorAll(".sfsc-embed")];
		const need = Math.ceil(embeds[embeds.length - 1].getBoundingClientRect().bottom + 40);
		require("electron").remote.getCurrentWindow().setContentSize(${WIDTH}, need);
		await pause(1200);
		return need;
	})()`);
	await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 });
	await sleep(300);
	const r = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: WIDTH, height, scale: 1 } });
	fs.writeFileSync(outFile, Buffer.from(r.data, "base64"));
	console.log("wrote screenshots/embeds.png", WIDTH + "x" + height);
} finally {
	await ev(`(async () => {
		const p = ${P};
		for (const name of ["Project Notes.md", "Meeting Minutes.md", "Daily Notes 2026.md"]) await p.forgetNote?.("Embed Shot/" + name);
		for (const l of app.workspace.getLeavesOfType("markdown")) l.detach();
		document.getElementById("sfsc-live-shot")?.remove();
		app.changeTheme(${JSON.stringify(saved.theme)});
		require("electron").remote.getCurrentWindow().setContentSize(${saved.size[0]}, ${saved.size[1]});
		if (!${saved.left}) app.workspace.leftSplit.expand();
		if (!${saved.right}) app.workspace.rightSplit.expand();
		return 1;
	})()`).catch((e) => console.error("restore failed:", e.message));
	fs.rmSync(dir, { recursive: true, force: true });
	ws.close();
}
