// The dashboard sidebar: the Dashboard's panels in a right-side pane, stacked for a
// narrow column, beside whatever layout a cards tab shows — or, switched at its top,
// the note's Heatmap. It follows the cards tab last in front and redraws whenever
// that view renders or its note changes on disk.

import { ItemView, debounce, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { renderDashboard } from "./dashrender";
import { SectionCardsView } from "./view";
import { VIEW_TYPE_SECTION_CARDS } from "./settings";

export const VIEW_TYPE_DASH_SIDEBAR = "section-cards-dashboard-sidebar";

/** What the sidebar shows: the Dashboard's panels, or the note's Heatmap. */
type SidebarMode = "dashboard" | "heatmap";

const SIDEBAR_MODES: [SidebarMode, string][] = [
	["dashboard", "Dashboard"],
	["heatmap", "Heatmap"],
];

export class DashSidebarView extends ItemView {
	/** The cards view this pane summarises. */
	private target: SectionCardsView | null = null;
	/** Bumped per draw: a slow read finishing after a newer one started is dropped. */
	private generation = 0;
	/** The Tags panel's "Incomplete" checkbox, kept with the pane's saved state. */
	private tagsIncomplete = false;
	/** Dashboard or Heatmap, kept with the pane's saved state. */
	private mode: SidebarMode = "dashboard";
	/** Heatmap: a day inside the period on show (null = today's). This pane's own, so
	 * stepping through months here leaves the cards tab's Heatmap where it was. */
	private heatAnchor: string | null = null;
	/** Heatmap: takes down the open hover preview. */
	private readonly heatPreview: { close: (() => void) | null } = { close: null };
	/** Many triggers arrive together (a save is a modify plus the view's refresh). */
	private readonly scheduleRender = debounce(() => void this.render(), 150, true);

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
		this.navigation = false;
	}

	getViewType(): string {
		return VIEW_TYPE_DASH_SIDEBAR;
	}

	getDisplayText(): string {
		return "Card dashboard";
	}

	getIcon(): string {
		return "gauge";
	}

	getState(): Record<string, unknown> {
		return { ...super.getState(), tagsIncomplete: this.tagsIncomplete, mode: this.mode };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const saved = state as { tagsIncomplete?: unknown; mode?: unknown } | null;
		const on = saved?.tagsIncomplete;
		if (typeof on === "boolean" && on !== this.tagsIncomplete) {
			this.tagsIncomplete = on;
			this.scheduleRender();
		}
		const mode = saved?.mode;
		if ((mode === "dashboard" || mode === "heatmap") && mode !== this.mode) {
			this.mode = mode;
			this.scheduleRender();
		}
		await super.setState(state, result);
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("sc-dash-sidebar");
		const ws = this.app.workspace;
		this.registerEvent(
			ws.on("active-leaf-change", (leaf) => {
				if (leaf?.view instanceof SectionCardsView) this.follow(leaf.view);
			}),
		);
		// A closed target hands over to another open cards tab.
		this.registerEvent(ws.on("layout-change", () => {
			if (!this.targetAlive()) this.scheduleRender();
		}));
		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file.path === this.target?.dashboardFile()?.path) this.scheduleRender();
			}),
		);
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				const path = this.target?.dashboardFile()?.path;
				if (path === file.path || path === oldPath) this.scheduleRender();
			}),
		);
		const active = ws.getActiveViewOfType(SectionCardsView);
		this.target = active ?? this.anyCardsView();
		await this.render();
	}

	async onClose(): Promise<void> {
		this.scheduleRender.cancel();
		this.heatPreview.close?.();
		this.target = null;
	}

	/** Summarise this cards view from now on. */
	follow(view: SectionCardsView): void {
		if (view !== this.target) {
			this.target = view;
			this.heatAnchor = null;
			this.contentEl.scrollTop = 0;
		}
		this.scheduleRender();
	}

	/** A cards view rendered: redraw when it's the one followed, or adopt it when
	 * nothing is followed yet. */
	viewChanged(view: SectionCardsView): void {
		if (view === this.target || !this.targetAlive()) this.follow(view);
	}

	private targetAlive(): boolean {
		const target = this.target;
		return !!target && this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS).some((l) => l.view === target);
	}

	private anyCardsView(): SectionCardsView | null {
		const ws = this.app.workspace;
		const recent = ws.getMostRecentLeaf(ws.rootSplit);
		if (recent?.view instanceof SectionCardsView) return recent.view;
		for (const leaf of ws.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			if (leaf.view instanceof SectionCardsView) return leaf.view;
		}
		return null;
	}

	/** Switch between the Dashboard and the Heatmap. */
	private setMode(mode: SidebarMode): void {
		if (mode === this.mode) return;
		this.mode = mode;
		this.contentEl.scrollTop = 0;
		this.app.workspace.requestSaveLayout();
		void this.render();
	}

	/** The Dashboard / Heatmap switch at the top of the pane. */
	private buildModeSwitch(el: HTMLElement): void {
		const modes = el.createDiv({ cls: "sc-heat-ranges sc-dash-sidebar-modes", attr: { role: "group", "aria-label": "Sidebar shows" } });
		for (const [mode, label] of SIDEBAR_MODES) {
			const btn = modes.createEl("button", { cls: "sc-heat-range", text: label });
			btn.toggleClass("is-active", mode === this.mode);
			btn.setAttr("aria-pressed", String(mode === this.mode));
			btn.addEventListener("click", () => this.setMode(mode));
		}
	}

	private async render(): Promise<void> {
		if (this.mode === "heatmap") return this.renderHeatmap();
		const gen = ++this.generation;
		if (!this.targetAlive()) this.target = this.anyCardsView();
		const ctx = this.target ? await this.target.sidebarDashContext() : null;
		if (gen !== this.generation) return;
		const el = this.contentEl;
		const scroll = el.scrollTop;
		this.heatPreview.close?.();
		el.empty();
		this.buildModeSwitch(el);
		if (!ctx) {
			const empty = el.createDiv({ cls: "sc-dash-sidebar-empty" });
			empty.createEl("p", { text: this.target ? "Pick a note to see its dashboard." : "Open a note as cards to see its dashboard here." });
			return;
		}
		ctx.tagsIncomplete = {
			on: this.tagsIncomplete,
			set: (on) => {
				this.tagsIncomplete = on;
				this.app.workspace.requestSaveLayout();
			},
		};
		renderDashboard(el, ctx);
		el.scrollTop = scroll;
	}

	/** The Heatmap of the followed cards tab's note. */
	private async renderHeatmap(): Promise<void> {
		const gen = ++this.generation;
		if (!this.targetAlive()) this.target = this.anyCardsView();
		const draw = this.target
			? await this.target.sidebarHeatmap({
					owner: this,
					anchor: this.heatAnchor,
					setAnchor: (anchor, redraw = true) => {
						this.heatAnchor = anchor;
						if (redraw) void this.render();
					},
					redraw: () => void this.render(),
					preview: this.heatPreview,
				})
			: "none";
		if (gen !== this.generation) return;
		const el = this.contentEl;
		const scroll = el.scrollTop;
		this.heatPreview.close?.();
		el.empty();
		this.buildModeSwitch(el);
		if (typeof draw === "string") {
			const empty = el.createDiv({ cls: "sc-dash-sidebar-empty" });
			empty.createEl("p", {
				text:
					draw === "undated"
						? "The Heatmap needs date headings: this note has none, or its Dates checkbox is off."
						: this.target
							? "Pick a note to see its Heatmap."
							: "Open a note as cards to see its Heatmap here.",
			});
			return;
		}
		draw(el.createDiv({ cls: "sc-dash-sidebar-heat" }));
		el.scrollTop = scroll;
	}
}
