import { addIcon, setIcon, MarkdownView, Notice, Platform, Plugin, WorkspaceLeaf, TFile, TFolder, debounce, normalizePath, requestUrl } from "obsidian";
import {
	VIEW_TYPE_SECTION_CARDS,
	DECK_ICON,
	DECK_SVG,
	FLIP_ICON,
	FLIP_SVG,
	ROLODEX_ICON,
	ROLODEX_SVG,
	Layout,
	LAYOUT_OPTIONS,
	SectionCardsSettings,
	PerFileView,
	ViewSettings,
	type HeatRange,
	type HeatMetric,
	CARD_COLORS,
	PaletteColor,
	hexToTriplet,
	contrastForeground,
	contrastForegroundLight,
	normalizePalette,
	DEFAULT_SETTINGS,
	BackgroundStore,
	DECK_BACKGROUND_KEY,
} from "./src/settings";
import { mo, parseSections, applyTemplatePlaceholders } from "./src/sections";
import { isTodayTitle, dateHeadingCounts, bestDateLevel } from "./src/dates";
import { DailyCommandRedirect } from "./src/dailycommand";
import { TasksApiV1 } from "./src/tasks";
import { noteFolderOf, folderOfPath, insertSection } from "./src/writes";
import { parseFeed, type ParsedFeed } from "./src/icalfeed";
import { titleSortKey } from "./src/dates";
import { PlannerSlot } from "./src/planner";
import { DocumentLevels } from "./src/periods";
import { CardRect, SavedCanvasLayout, snapshotCanvasLayout, applyCanvasLayout } from "./src/canvas";
import { BACKGROUND_DIM_DEFAULT } from "./src/background";
import { TextInputModal, NoteLibraryModal, ConfirmActionModal, FileSuggestModal } from "./src/modals";
import { SectionCardsSettingTab } from "./src/settings-tab";
import { StructuredNoteModal, StructuredSpec, specFormat, structuredNoteContent, structuredPlacements, structuredNotePath } from "./src/structured";
import { SectionCardsView } from "./src/view";
import { DashSidebarView, VIEW_TYPE_DASH_SIDEBAR } from "./src/dashsidebar";
import { EMBED_LANG, hasEmbedBlock, SectionEmbed, type EmbedSpec, insertSectionEmbed, rewriteEmbeds, followFileRename, followFolderRename, followHeadingRename, resolveEmbedFile } from "./src/embed";
import { NoteHistory, setNoteRecorder, changedViewKeys, viewChangeLabel, type NoteChange } from "./src/history";

export * from "./src/settings";
export * from "./src/sections";
export * from "./src/grouping";
export * from "./src/dates";
export * from "./src/dashboard";
export * from "./src/dashrender";
export * from "./src/dashsidebar";
export * from "./src/blocks";
export * from "./src/tasks";
export * from "./src/writes";
export * from "./src/headinglinks";
export * from "./src/planner";
export * from "./src/periods";
export * from "./src/table";
export * from "./src/canvas";
export * from "./src/icalfeed";
export * from "./src/nesting";
export * from "./src/history";
export * from "./src/editing";
export * from "./src/background";
export * from "./src/modals";
export * from "./src/settings-tab";
export * from "./src/structured";
export * from "./src/view";
export * from "./src/embed";

/** The parts of Obsidian's internal EmptyView (the New tab screen) used here. */
interface EmptyViewLike {
	leaf: WorkspaceLeaf;
	actionListEl?: HTMLElement;
	updateActions: () => void;
}

export default class SectionCardsPlugin extends Plugin {
	settings: SectionCardsSettings = DEFAULT_SETTINGS;
	/** Undo and redo for the cards' writes, per note (processNote records them). */
	readonly history = new NoteHistory();
	/** The section embeds now on screen in ordinary notes (each adds and removes itself). */
	readonly embeds = new Set<SectionEmbed>();
	/** Hands the core Daily notes command to today's card, while its setting is on. */
	readonly dailyCommand = new DailyCommandRedirect(
		this.app,
		() => this.settings.dailyNotesCommand,
		() => {
			// Without a default note there is no card to open: the core command runs as usual.
			const path = normalizePath(this.settings.filePath ?? "");
			if (!path || !(this.app.vault.getAbstractFileByPath(path) instanceof TFile)) return false;
			void this.openTodaySection();
			return true;
		},
	);

	async onload(): Promise<void> {
		await this.loadSettings();
		this.trackViews(false); // the views as loaded are where undo starts from
		setNoteRecorder((file, before, after, label, key) => this.history.record(file.path, before, after, label, key));

		addIcon(DECK_ICON, DECK_SVG);
		addIcon(FLIP_ICON, FLIP_SVG);
		addIcon(ROLODEX_ICON, ROLODEX_SVG);

		this.registerView(VIEW_TYPE_SECTION_CARDS, (leaf) => new SectionCardsView(leaf, this));
		this.registerView(VIEW_TYPE_DASH_SIDEBAR, (leaf) => new DashSidebarView(leaf));

		// A ```section-card block in any note shows a section of another note.
		this.registerMarkdownCodeBlockProcessor(EMBED_LANG, (source, el, ctx) => {
			const embed = new SectionEmbed(this, el, source, ctx);
			ctx.addChild(embed);
			// The editor inside a card never starts the blocks it draws: start it here.
			window.setTimeout(() => embed.adopt(), 0);
		});
		this.addCommand({
			id: "embed-section",
			name: "Embed a section from another note",
			editorCallback: (editor) => insertSectionEmbed(this, editor),
		});
		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, editor) => {
				menu.addItem((item) =>
					item
						.setTitle("Embed a section from another note…")
						.setIcon(DECK_ICON)
						.setSection("insert")
						.onClick(() => insertSectionEmbed(this, editor)),
				);
			}),
		);

		this.addRibbonIcon(DECK_ICON, "Open section cards in a new tab", () => {
			// Every click opens its own tab, even when one already shows the note.
			void this.openCardsView(undefined, undefined, "new");
		});

		this.addRibbonIcon("calendar-check", "Open default card", () => void this.openTodaySection());

		this.addCommand({
			id: "open-section-cards",
			name: "Open section cards (default note)",
			callback: () => this.openCardsView(),
		});

		this.addCommand({
			id: "toggle-dashboard-sidebar",
			name: "Toggle the dashboard sidebar",
			callback: () => void this.toggleDashSidebar(),
		});

		this.addCommand({
			id: "open-today-section",
			name: "Open today's section",
			callback: () => this.openTodaySection(),
		});

		this.addCommand({
			id: "open-section-cards-new-tab",
			name: "Open section cards in a new tab",
			callback: () => this.openCardsView(undefined, undefined, "new"),
		});

		this.addCommand({
			id: "manage-notes",
			name: "Manage notes",
			callback: () => new NoteLibraryModal(this, (path) => void this.openCardsView(path)).open(),
		});

		this.addCommand({
			id: "new-structured-note",
			name: "New note",
			callback: () => this.promptStructuredNote(),
		});

		this.addCommand({
			id: "new-section-card",
			name: "Create new card",
			checkCallback: (checking) => {
				const view = this.app.workspace.getActiveViewOfType(SectionCardsView);
				if (!view) return false;
				if (!checking) view.promptNewCard();
				return true;
			},
		});

		for (const redo of [false, true]) {
			this.addCommand({
				id: redo ? "redo-card-change" : "undo-card-change",
				name: redo ? "Redo the last undone card or view change" : "Undo the last card or view change",
				checkCallback: (checking) => {
					const view = this.app.workspace.getActiveViewOfType(SectionCardsView);
					const file = view && !view.deckMode ? view.getFile() : null;
					if (!file) return false;
					if (!checking) void this.stepHistory(file, redo);
					return true;
				},
			});
		}

		// The active note — in a cards view or the editor — loses its remembered view.
		this.addCommand({
			id: "forget-note",
			name: "Forget this note",
			checkCallback: (checking) => {
				const view = this.app.workspace.getActiveViewOfType(SectionCardsView);
				const path = view ? (view.deckMode ? null : view.getFile()?.path) : this.app.workspace.getActiveFile()?.path;
				if (!path || !this.getStoredView(path)) return false;
				if (!checking) this.confirmForgetNote(path);
				return true;
			},
		});

		this.addCommand({
			id: "open-section-cards-current",
			name: "Open section cards for the active note",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || file.extension !== "md") return false;
				if (!checking) void this.openCardsView(file.path);
				return true;
			},
		});

		// Calendar feeds: update today's card in the cards view in front, from its note's feed.
		this.addCommand({
			id: "update-today-from-feed",
			name: "Update today's card from the calendar feed",
			checkCallback: (checking) => {
				const view = this.app.workspace.getActiveViewOfType(SectionCardsView);
				if (!view || view.deckMode || !this.getCalendarFeed(view.filePath)) return false;
				if (!checking) void view.updateTodayFromFeed();
				return true;
			},
		});
		this.addCommand({
			id: "update-all-days-from-feed",
			name: "Update every day in this note from the calendar feed",
			checkCallback: (checking) => {
				const view = this.app.workspace.getActiveViewOfType(SectionCardsView);
				if (!view || view.deckMode || !this.getCalendarFeed(view.filePath)) return false;
				if (!checking) void view.updateAllDaysFromFeed();
				return true;
			},
		});

		// Changes are gathered for 400 ms, then every changed note's views refresh —
		// a debounce keeping only the last file would leave the others stale when a
		// sync writes several notes at once.
		const changedPaths = new Set<string>();
		const flushFileChanges = debounce(
			() => {
				const paths = new Set(changedPaths);
				changedPaths.clear();
				for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
					const view = leaf.view;
					if (!(view instanceof SectionCardsView)) continue; // deferred placeholder
					if (paths.has(view.filePath)) view.noteChangedOnDisk();
				}
				for (const embed of this.embeds) {
					if ([...paths].some((path) => embed.watches(path))) void embed.refresh();
				}
			},
			400,
			true,
		);

		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (!(file instanceof TFile)) return;
				changedPaths.add(file.path);
				flushFileChanges();
			}),
		);

		// Right-clicking a note in the file explorer (or a tab header, or a link)
		// offers to open it as cards.
		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, file) => {
				if (!(file instanceof TFile) || file.extension !== "md") return;
				menu.addItem((item) =>
					item
						.setTitle("Open as cards")
						.setIcon(DECK_ICON)
						.setSection("open")
						.onClick(() => void this.openCardsView(file.path)),
				);
			}),
		);

		// Section embeds name their note by path: a renamed or moved note takes the
		// blocks that name it along. Renames are gathered first — moving a folder
		// reports every note in it — so the vault is searched once.
		const renamedNotes = new Map<string, string>();
		const flushRenamedNotes = debounce(
			() => {
				const moves = new Map(renamedNotes);
				renamedNotes.clear();
				void this.retargetEmbeds((spec) => {
					for (const [from, to] of moves) {
						const next = followFileRename(spec, from, to);
						if (next) return next;
					}
					return null;
				});
			},
			400,
			true,
		);
		const refreshEmbedsOf = (path: string): void => {
			for (const embed of this.embeds) {
				if (embed.shows(path)) void embed.refresh();
			}
		};
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				if (file instanceof TFolder) {
					// A set over a folder names it by path, so it follows the folder.
					void this.retargetEmbeds((spec) => followFolderRename(spec, oldPath, file.path));
					refreshEmbedsOf(file.path);
					return;
				}
				if (!(file instanceof TFile) || file.extension !== "md") return;
				renamedNotes.set(oldPath, file.path);
				flushRenamedNotes();
				refreshEmbedsOf(file.path);
			}),
		);
		// A deleted note's embeds say so; a note that appears may be one a block was missing.
		this.registerEvent(this.app.vault.on("delete", (file) => refreshEmbedsOf(file.path)));
		this.registerEvent(
			this.app.vault.on("create", (file) => {
				if (!this.app.workspace.layoutReady) return; // the vault's own load reports every file
				refreshEmbedsOf(file.path);
			}),
		);

		// Keep a note's remembered view attached to it when it is renamed or moved —
		// and Images-canvas placements attached to a renamed image, on every note.
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				this.history.rename(oldPath, file.path);
				let changed = false;
				// The default note, and each note's template and background image, are
				// held by path too — a renamed one would otherwise be "not found".
				if (this.settings.filePath === oldPath) {
					this.settings.filePath = file.path;
					changed = true;
				}
				if (this.settings.deckBackground?.backgroundImage === oldPath) {
					this.settings.deckBackground.backgroundImage = file.path;
					changed = true;
				}
				for (const entry of Object.values(this.settings.perFile ?? {})) {
					if (entry.templatePath === oldPath) {
						entry.templatePath = file.path;
						changed = true;
					}
					if (entry.backgroundImage === oldPath) {
						entry.backgroundImage = file.path;
						changed = true;
					}
					const rect = entry.imagesGrid?.[oldPath];
					if (rect && entry.imagesGrid) {
						entry.imagesGrid[file.path] = rect;
						delete entry.imagesGrid[oldPath];
						changed = true;
					}
				}
				for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
					if (leaf.view instanceof SectionCardsView) leaf.view.renameImageKey(oldPath, file.path);
				}
				for (const list of [this.settings.recentFiles, this.settings.pinnedRecentFiles]) {
					const at = list.indexOf(oldPath);
					if (at >= 0) {
						list[at] = file.path;
						changed = true;
					}
				}
				const saved = this.settings.perFile?.[oldPath];
				if (saved) {
					delete this.settings.perFile[oldPath];
					this.settings.perFile[file.path] = saved;
					changed = true;
					for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
						const view = leaf.view;
						if (view instanceof SectionCardsView && view.filePath === oldPath) view.filePath = file.path;
					}
				}
				if (changed) void this.saveSettings();
			}),
		);

		// With the setting on, a note that has a remembered cards view opens as cards
		// (unless it holds a section embed — see below):
		// the markdown leaf that just opened it is swapped to this plugin's view. The
		// swap is deferred a tick — replacing the view from inside file-open re-enters
		// the workspace mid-open. revealSection sets skipAutoOpen so the link button's
		// deliberate trip to the editor isn't hijacked straight back.
		this.registerEvent(
			this.app.workspace.on("file-open", (file) => {
				if (!file || file.extension !== "md" || !this.settings.autoOpenCards) return;
				const skip = this.skipAutoOpen;
				if (skip && skip.path === file.path && Date.now() < skip.until) {
					this.skipAutoOpen = null;
					return;
				}
				if (!this.getStoredView(file.path)) return;
				// The markdown leaf that just opened the file. Focus may still sit in the
				// file explorer or quick switcher, so the active view can't be relied on:
				// prefer it, else fall back to the one markdown leaf showing this file.
				// (Several showing it is ambiguous — a deliberate split stays untouched.)
				const active = this.app.workspace.getActiveViewOfType(MarkdownView);
				let leaf = active?.file?.path === file.path ? active.leaf : null;
				if (!leaf) {
					const showing = this.app.workspace
						.getLeavesOfType("markdown")
						.filter((l) => l.view instanceof MarkdownView && l.view.file?.path === file.path);
					if (showing.length === 1) leaf = showing[0];
				}
				if (!leaf) return;
				// A leaf the user deliberately made this note's editor (the card's open-in-
				// editor button, "Forget this note") stays one: file-open fires again every
				// time they switch back to its tab.
				if (this.deliberateEditor.get(leaf) === file.path) return;
				const target = leaf;
				window.setTimeout(() => {
					void (async () => {
						const stillHere = (): boolean => {
							const v = target.view;
							return v instanceof MarkdownView && v.file?.path === file.path;
						};
						if (!stillHere()) return;
						// A note that embeds a section of another note is one to read as a
						// note: as cards its embeds are squeezed into the cards' columns.
						if (hasEmbedBlock(await this.app.vault.cachedRead(file))) return;
						if (!stillHere()) return; // the tab moved on while the note was read
						if (!this.getStoredView(file.path)) return; // forgotten meanwhile
						void target.setViewState({
							type: VIEW_TYPE_SECTION_CARDS,
							active: true,
							state: { filePath: file.path },
						});
					})();
				}, 0);
			}),
		);

		// The "Open as cards" button on notes: added to every markdown view now and as
		// tabs come and go; removed again when the setting turns off.
		this.app.workspace.onLayoutReady(() => this.syncNoteActions());
		this.registerEvent(this.app.workspace.on("layout-change", () => this.syncNoteActions()));
		// The New tab screen's buttons gain the cards ones, in every empty tab.
		this.app.workspace.onLayoutReady(() => this.syncNewTabActions());
		this.app.workspace.onLayoutReady(() => this.dailyCommand.start());
		this.app.workspace.onLayoutReady(() => this.syncTabColors());
		this.registerEvent(this.app.workspace.on("layout-change", () => this.syncTabColors()));
		this.registerEvent(this.app.workspace.on("layout-change", () => this.syncNewTabActions()));
		// The toolbars' dashboard sidebar buttons follow the sidebar however it opens or closes.
		this.registerEvent(
			this.app.workspace.on("layout-change", () => {
				for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
					if (leaf.view instanceof SectionCardsView) leaf.view.syncDashSidebarButton();
				}
			}),
		);

		this.addSettingTab(new SectionCardsSettingTab(this.app, this));
		this.applyBodyClasses();
		this.applyPaletteCss();
		this.applyFontScale();
		this.armMidnightRefresh();
	}

	/** Each note's remembered view as last seen (JSON), to tell what a save changed. */
	private viewSnapshots = new Map<string, string>();

	/**
	 * Note what changed in the notes' remembered views since the last look, and — when
	 * `record` — put each change on its note's undo stack. Called before every save, so
	 * every way a view changes (layout, level, colors, pins, placements, …) is caught
	 * in one place. A view remembered for the first time, or forgotten, isn't a change
	 * to undo.
	 */
	private trackViews(record: boolean): void {
		const perFile = this.settings.perFile ?? {};
		for (const [path, value] of Object.entries(perFile)) {
			const json = JSON.stringify(value);
			const prev = this.viewSnapshots.get(path);
			if (prev === json) continue;
			this.viewSnapshots.set(path, json);
			if (!record || prev === undefined) continue;
			const keys = changedViewKeys(prev, json);
			if (keys.length) this.history.recordView(path, prev, json, viewChangeLabel(keys), `view:${keys.join(",")}`);
		}
		for (const path of [...this.viewSnapshots.keys()]) if (!(path in perFile)) this.viewSnapshots.delete(path);
	}

	/**
	 * Undo (or redo) the last change to a note made from the cards: a change to its text
	 * goes back to what it was before — only while the note still reads as that change
	 * left it — and a change to its view (layout, level, colors, pins, placements) puts
	 * the remembered view back. Changes that were one action go together. Says what it did.
	 */
	async stepHistory(file: TFile, redo: boolean): Promise<void> {
		this.trackViews(true); // a view change not saved yet is still the latest change
		const peek = () => (redo ? this.history.peekRedo(file.path) : this.history.peekUndo(file.path));
		const first = peek();
		if (!first) {
			new Notice(redo ? "Nothing to redo in this note." : "Nothing to undo in this note.");
			return;
		}
		const labels: string[] = [];
		let viewChanged = false;
		for (let pending: NoteChange | null = first; pending; ) {
			let outcome: ReturnType<NoteHistory["undo"]> = null;
			if (pending.kind === "view") {
				const current = JSON.stringify(this.settings.perFile?.[file.path] ?? null);
				outcome = redo ? this.history.redo(file.path, current) : this.history.undo(file.path, current);
				if (outcome && outcome !== "changed") {
					this.settings.perFile = this.settings.perFile ?? {};
					this.settings.perFile[file.path] = JSON.parse(outcome.text) as SectionCardsSettings["perFile"][string];
					this.viewSnapshots.set(file.path, JSON.stringify(this.settings.perFile[file.path]));
					await this.saveData(this.settings);
					viewChanged = true;
				}
			} else {
				// Straight to the vault, not processNote: stepping through the history isn't itself recorded.
				await this.app.vault.process(file, (data) => {
					outcome = redo ? this.history.redo(file.path, data) : this.history.undo(file.path, data);
					return outcome && outcome !== "changed" ? outcome.text : data;
				});
			}
			const done: ReturnType<NoteHistory["undo"]> = outcome;
			if (done === "changed") {
				new Notice(`Can't ${redo ? "redo" : "undo"} “${pending.label}”: ${file.basename} was changed outside the cards since.`);
				break;
			}
			if (!done) break;
			// A grouped action is named for what it did to the note, not the view's half.
			if (done.change.kind === "view") labels.push(done.change.label);
			else labels.unshift(done.change.label);
			const next = peek();
			pending = first.group !== undefined && next?.group === first.group ? next : null;
		}
		if (labels.length) new Notice(`${redo ? "Redid" : "Undid"}: ${labels[0]}.`);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			const view = leaf.view;
			if (!(view instanceof SectionCardsView) || view.filePath !== file.path || view.isEditing()) continue;
			if (viewChanged) await view.reloadStoredView();
			else await view.refresh();
		}
		if (viewChanged) this.syncTabColors();
	}

	/** The note-header buttons this plugin added, per markdown view, so they can be removed. */
	private noteActions = new WeakMap<MarkdownView, HTMLElement>();

	/** Add the "Open as cards" action to every open note (setting on), or take it away (off). */
	syncNoteActions(): void {
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			const view = leaf.view;
			if (!(view instanceof MarkdownView)) continue;
			const existing = this.noteActions.get(view);
			if (!this.settings.noteCardsButton) {
				existing?.remove();
				this.noteActions.delete(view);
				continue;
			}
			if (existing?.isConnected) continue;
			const el = view.addAction(DECK_ICON, "Open as cards", () => {
				const file = view.file;
				if (!file) return;
				// Same tab: the note's leaf becomes the cards view of that note.
				void view.leaf.setViewState({ type: VIEW_TYPE_SECTION_CARDS, active: true, state: { filePath: file.path } });
			});
			this.noteActions.set(view, el);
		}
	}

	/** Obsidian's EmptyView.updateActions before it was wrapped, restored on unload. */
	private emptyViewPatch: { proto: EmptyViewLike; original: (this: EmptyViewLike) => void } | null = null;

	/**
	 * Obsidian's New tab screen (the "empty" view) lists New note, Go to file, and so
	 * on. There's no API for adding to it, so its list element gets our buttons
	 * appended, and its updateActions — which empties and rebuilds the list when a core
	 * plugin is toggled — is wrapped once to append them again.
	 */
	syncNewTabActions(): void {
		for (const leaf of this.app.workspace.getLeavesOfType("empty")) {
			const view = leaf.view as unknown as EmptyViewLike;
			if (!(view.actionListEl instanceof HTMLElement)) continue;
			if (!this.emptyViewPatch && typeof view.updateActions === "function") {
				const proto = Object.getPrototypeOf(view) as EmptyViewLike;
				const original = proto.updateActions;
				const addActions = (v: EmptyViewLike) => this.addNewTabActions(v);
				proto.updateActions = function (this: EmptyViewLike) {
					original.call(this);
					addActions(this);
				};
				this.emptyViewPatch = { proto, original };
			}
			this.addNewTabActions(view);
		}
	}

	private addNewTabActions(view: EmptyViewLike): void {
		const list = view.actionListEl;
		if (!(list instanceof HTMLElement)) return;
		list.querySelectorAll(".sfsc-empty-state-action").forEach((el) => el.remove());
		if (!this.settings.newTabActions) return;
		const leaf = view.leaf;
		const add = (label: string, icon: string, run: () => void, commandId?: string) => {
			const btn = list.createDiv({
				cls: "text-icon-button tappable mod-pill empty-state-action sfsc-empty-state-action",
				attr: { tabindex: "0", role: "button", "aria-label": label },
			});
			setIcon(btn.createSpan({ cls: "text-button-icon" }), icon);
			btn.createSpan({ cls: "text-button-label", text: label });
			const hotkeys = (this.app as unknown as { hotkeyManager?: { printHotkeyForCommand?(id: string): string } }).hotkeyManager;
			const hotkey = commandId && Platform.isDesktop ? hotkeys?.printHotkeyForCommand?.(`${this.manifest.id}:${commandId}`) : "";
			if (hotkey) btn.createSpan({ cls: "empty-state-hotkey", text: " " + hotkey });
			btn.addEventListener("click", run);
			btn.addEventListener("keydown", (evt) => {
				if (evt.key !== "Enter" && evt.key !== " ") return;
				evt.preventDefault();
				run();
			});
		};
		add("Open section card file", DECK_ICON, () => {
			new FileSuggestModal(this.app, this, (path) => void this.openCardsInLeaf(leaf, path), true).open();
		});
		const defaultPath = normalizePath(this.settings.filePath ?? "");
		if (defaultPath && this.app.vault.getAbstractFileByPath(defaultPath) instanceof TFile) {
			add("Open default note as cards", "calendar-check", () => void this.openCardsInLeaf(leaf, defaultPath), "open-section-cards");
		}
	}

	/** Show `path` as cards in `leaf` — the New tab it was picked from — or a new tab if that one has closed. */
	private async openCardsInLeaf(leaf: WorkspaceLeaf, path: string): Promise<void> {
		const target = leaf.view?.getViewType() === "empty" ? leaf : this.mainWindowTab();
		await target.setViewState({
			type: VIEW_TYPE_SECTION_CARDS,
			active: true,
			state: {
				filePath: path,
				headingLevel: this.settings.headingLevel,
				sortOrder: this.settings.sortOrder,
				layout: this.settings.layout,
			},
		});
		await this.app.workspace.revealLeaf(target);
	}

	/** Pending midnight-rollover timeout, cleared on unload. */
	private midnightTimer: number | null = null;

	/**
	 * Obsidian left open overnight goes stale at midnight: the today-card highlight,
	 * the Calendar's today square, the Heatmap's streaks, and the Deck's dates all
	 * still say yesterday. Refresh every open cards view just after the day rolls
	 * over, then re-arm. The deadline is recomputed each time — a fixed 24-hour
	 * interval drifts, and a laptop asleep at midnight fires this on wake, when the
	 * recompute sets the next true midnight.
	 */
	private armMidnightRefresh(): void {
		const now = new Date();
		// Five seconds past midnight, clear of clock-edge jitter.
		const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
		this.midnightTimer = window.setTimeout(() => {
			for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
				const view = leaf.view;
				// A card mid-edit or blown up big keeps its state; it re-dates on its
				// own next refresh, same as the file-change refreshes behave.
				if (view instanceof SectionCardsView && !view.isEditing() && !view.isMaximized()) {
					void view.refresh();
				}
			}
			this.armMidnightRefresh();
		}, next.getTime() - now.getTime());
	}

	onunload(): void {
		this.dailyCommand.stop();
		for (const header of this.coloredTabs) header.removeAttribute("data-sfsc-color");
		this.coloredTabs.clear();
		setNoteRecorder(null);
		if (this.emptyViewPatch) {
			this.emptyViewPatch.proto.updateActions = this.emptyViewPatch.original;
			this.emptyViewPatch = null;
		}
		document.querySelectorAll(".sfsc-empty-state-action").forEach((el) => el.remove());
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			if (leaf.view instanceof MarkdownView) this.noteActions.get(leaf.view)?.remove();
		}
		if (this.midnightTimer !== null) {
			window.clearTimeout(this.midnightTimer);
			this.midnightTimer = null;
		}
		document.body.removeClass("sfsc-no-nested-strike");
		for (const [name] of CARD_COLORS) {
			document.body.style.removeProperty(`--sfsc-color-${name}`);
			document.body.style.removeProperty(`--sfsc-color-${name}-fg`);
			document.body.style.removeProperty(`--sfsc-color-${name}-fg-light`);
		}
		document.body.style.removeProperty("--sfsc-font-scale");
		document.body.style.removeProperty("--sfsc-divider-font-scale");
	}

	/** Global styling switches live as body classes so every cards view picks them up. */
	applyBodyClasses(): void {
		document.body.toggleClass("sfsc-no-nested-strike", !this.settings.strikeNestedUnderDone);
	}

	/** The nine palette slots as configured, saved entries over the defaults. */
	palette(): PaletteColor[] {
		return normalizePalette(this.settings.palette);
	}

	/** Jump to this plugin's settings tab (app.setting isn't in the public typings). */
	openSettingsTab(): void {
		const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
		if (!setting) return;
		setting.open();
		setting.openTabById(this.manifest.id);
	}

	/** Update one slot's label and/or color, then restyle every colored card via CSS. */
	async setPaletteColor(index: number, patch: Partial<PaletteColor>): Promise<void> {
		const palette = this.palette();
		if (!palette[index]) return;
		palette[index] = { ...palette[index], ...patch };
		this.settings.palette = palette;
		await this.saveSettings();
		this.applyPaletteCss();
	}

	async applyPalettePreset(colors: PaletteColor[]): Promise<void> {
		this.settings.palette = normalizePalette(colors);
		await this.saveSettings();
		this.applyPaletteCss();
	}

	/**
	 * Colors reach the cards as body-level CSS variables the swatch rules read, so a
	 * settings change restyles every card, tray tile, and menu swatch without a refresh.
	 */
	applyPaletteCss(): void {
		const palette = this.palette();
		CARD_COLORS.forEach(([name, , fallbackHex], i) => {
			const hex = hexToTriplet(palette[i].hex) ? palette[i].hex : fallbackHex;
			const triplet = hexToTriplet(hex);
			if (!triplet) return;
			// Solid-color title bars flip their text black or white to stay readable —
			// computed per theme (dark themes bias to white, light themes to dark); the
			// CSS picks whichever matches the active theme.
			document.body.setCssProps({
				[`--sfsc-color-${name}`]: triplet,
				[`--sfsc-color-${name}-fg`]: contrastForeground(hex),
				[`--sfsc-color-${name}-fg-light`]: contrastForegroundLight(hex),
			});
		});
	}

	/** Card and divider text sizes multiply by these body-level variables, so the
	 * sliders resize every open view — cards, editors, divider bars — without a refresh. */
	applyFontScale(): void {
		const toScale = (percent: number) => (Number.isFinite(percent) && percent > 0 ? percent / 100 : 1);
		document.body.setCssProps({
			"--sfsc-font-scale": String(toScale(this.settings.fontScale)),
			"--sfsc-divider-font-scale": String(toScale(this.settings.dividerFontScale)),
		});
	}

	/**
	 * "reuse" reveals an existing cards tab already showing the note; "new" always opens
	 * another tab, so any number of cards tabs — including several of the same note — can
	 * be open at once. (Obsidian's native "Duplicate tab" also works on cards tabs.)
	 */
	/** The New note wizard (blank, a built-in structure, a preset, or a copy); the note opens as cards. */
	promptStructuredNote(): void {
		new StructuredNoteModal(this, (name, spec) => void this.createStructuredNote(name, spec)).open();
	}

	/**
	 * Write a note from the wizard's choices and open it as cards. A built-in format: its
	 * layout and the chosen level remembered for the note, Dates off, and — for a matrix —
	 * the sections placed as quadrants on the Custom Grid. A vault note as the template:
	 * its body copied, placeholders filled, and its remembered view (layout, level,
	 * placements, colors, pins) copied along.
	 */
	async createStructuredNote(name: string, spec: StructuredSpec): Promise<void> {
		const path = structuredNotePath(this.app, this.settings.filePath, name);
		if (this.app.vault.getAbstractFileByPath(path)) {
			new Notice(`“${path}” already exists.`);
			return;
		}
		if (spec.format === "note" && !(spec.templatePath && this.app.vault.getAbstractFileByPath(spec.templatePath) instanceof TFile)) {
			new Notice("The note whose headings to use wasn't found.");
			return;
		}
		const noteName = path.split("/").pop()?.replace(/\.md$/, "") ?? name;
		// Never a new folder: a name with a folder/ must name one that exists.
		const folder = folderOfPath(path);
		if (folder && !(this.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) {
			new Notice(`There's no folder “${folder}” — create it first, or leave the folder out of the name.`);
			return;
		}
		let file: TFile;
		try {
			file = await this.app.vault.create(path, structuredNoteContent(spec, noteName, this.getNewCardFormat(path)));
		} catch (err) {
			new Notice(`Couldn't create “${path}”: ${err instanceof Error ? err.message : String(err)}`);
			return;
		}
		if (spec.format === "note" && spec.templatePath) {
			// The new note starts with the source note's remembered view (placements are keyed
			// by heading, so they fit); the level follows its headings.
			await this.copyNoteState(spec.templatePath, file.path);
			if (spec.savedLayout) await this.applySavedLayout(file.path, spec.savedLayout);
			const stored = this.getStoredView(spec.templatePath);
			await this.storeView(file.path, {
				layout: spec.layout ?? stored?.layout ?? this.settings.layout,
				headingLevel: spec.level,
				sortOrder: stored?.sortOrder ?? "doc",
				hierarchy: stored?.hierarchy ?? false,
				sections: stored?.sections ?? false,
				starredOnly: false,
				taskFilter: stored?.taskFilter ?? "all",
				groupBy: stored?.groupBy ?? "none",
				...(stored?.sectionsReversed ? { sectionsReversed: true } : {}),
			});
			await this.openCardsView(file.path, undefined, "new");
			return;
		}
		const def = specFormat(spec);
		// A preset note that was arranged itself lends the copy its remembered view first
		// (placements for headings kept as they were); the layout and level below win.
		if (def?.path) {
			await this.copyNoteState(def.path, file.path);
			if (spec.savedLayout) await this.applySavedLayout(file.path, spec.savedLayout);
		}
		const view: ViewSettings = {
			layout: spec.layout ?? def?.layout ?? this.settings.layout,
			headingLevel: spec.level,
			sortOrder: "doc",
			hierarchy: false,
			sections: false,
			starredOnly: false,
			taskFilter: "all",
			groupBy: "none",
		};
		await this.storeView(file.path, view);
		await this.setContainsDates(file.path, false, view);
		// A chosen saved layout already placed everything; the matrix layout is the default.
		const placements = spec.savedLayout ? null : structuredPlacements(spec);
		if (placements) await this.saveCustomGrid(file.path, placements, view, 1);
		await this.openCardsView(file.path, undefined, "new");
	}

	/**
	 * Stickies: one card on its own in a popout window, so it stays at hand while other
	 * notes are worked on. The view carries the card's heading in its state, so the
	 * workspace restores it. An open sticky on the same card is revealed rather than
	 * doubled. Desktop only — mobile has no windows to pop out.
	 */
	async openSticky(path: string, headingRaw: string): Promise<void> {
		const open = this.app.workspace
			.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)
			.find((leaf) => (leaf.view as SectionCardsView).filePath === path && (leaf.view as SectionCardsView).sticky === headingRaw);
		if (open) {
			await this.app.workspace.revealLeaf(open);
			return;
		}
		if (Platform.isMobile) {
			new Notice("Stickies open in their own window, which needs the desktop app.");
			return;
		}
		const leaf = this.app.workspace.openPopoutLeaf({ size: { width: 440, height: 600 } });
		await leaf.setViewState({
			type: VIEW_TYPE_SECTION_CARDS,
			active: true,
			state: {
				filePath: path,
				headingLevel: /^#+/.exec(headingRaw)?.[0].length ?? this.settings.headingLevel,
				sortOrder: "doc",
				layout: "rolodex",
				sticky: headingRaw,
			},
		});
		await this.app.workspace.revealLeaf(leaf);
	}

	async openCardsView(filePath?: string, revealHeading?: string, mode: "reuse" | "new" = "reuse"): Promise<void> {
		const path = filePath ?? this.settings.filePath;

		if (mode === "reuse") {
			// A sticky on this note isn't the note's cards view; look past it.
			const existing = this.app.workspace
				.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)
				.find((leaf) => (leaf.view as SectionCardsView).filePath === path && !(leaf.view as SectionCardsView).sticky);

			if (existing) {
				await this.app.workspace.revealLeaf(existing);
				const view = existing.view as SectionCardsView;
				await view.refresh();
				if (revealHeading) await view.revealCard(revealHeading);
				return;
			}
		}

		const leaf = this.mainWindowTab();
		await leaf.setViewState({
			type: VIEW_TYPE_SECTION_CARDS,
			active: true,
			state: {
				filePath: path,
				headingLevel: this.settings.headingLevel,
				sortOrder: this.settings.sortOrder,
				layout: this.settings.layout,
			},
		});
		await this.app.workspace.revealLeaf(leaf);

		// setViewState has already rendered via setState -> syncView.
		if (revealHeading) await (leaf.view as SectionCardsView).revealCard(revealHeading);
	}

	/**
	 * The single-file counterpart of the core Daily notes plugin's "Open today's daily
	 * note": the default note as cards, with today's card created first if the note
	 * doesn't have one — heading in the note's new-card format at the default placement,
	 * body from the template — and then brought into view.
	 */
	async openTodaySection(): Promise<void> {
		const path = normalizePath(this.settings.filePath ?? "");
		const file = path ? this.app.vault.getAbstractFileByPath(path) : null;
		if (!(file instanceof TFile)) {
			new Notice(`can't find "${path || "(no default note)"}" — set the default note in settings.`);
			return;
		}
		const content = await this.app.vault.cachedRead(file);
		const lines = content.split(/\r?\n/);
		const stored = this.getStoredView(file.path);
		let level = stored?.headingLevel ?? this.settings.headingLevel;
		// The view may be parked on a level with no date headings (H2 in a note of H1
		// months and H3 days): today's card belongs at the level that holds the dates,
		// and the view follows it there.
		const counts = dateHeadingCounts(lines, this.getNewCardFormat(file.path), this.settings.dateDetectFormat);
		const dateLevel = bestDateLevel(counts);
		if (dateLevel !== null && counts[level] === 0) {
			level = dateLevel;
			if (stored && stored.headingLevel !== level) {
				stored.headingLevel = level;
				await this.saveSettings();
			}
		}
		// Through the typed `mo` wrapper: obsidian's `moment` export types as `any`
		// wherever moment's own types aren't installed, and the linter flags every use.
		const now = mo();
		const title = now.format(this.getNewCardFormat(file.path));
		const headingRaw = `${"#".repeat(level)} ${title}`;

		// "Exists" the way the view decides which card is today's, so a heading written
		// in another spelling of today's date isn't shadowed by a second one.
		const iso = now.format("YYYY-MM-DD");
		const sections = parseSections(lines, level);
		const today = sections.find((section) => isTodayTitle(section.title, iso, title));
		if (!today) {
			// Only a note that deals in dates gets a dated card added: the toolbar's Dates
			// toggle rules when the user has set it, else the note's own headings decide.
			// A note with no cards at this level yet is a fresh daily note — create.
			const format = this.getNewCardFormat(file.path);
			const dated =
				this.getContainsDates(file.path) ??
				(sections.length === 0 || dateHeadingCounts(lines, format, this.settings.dateDetectFormat)[level] > 0);
			if (!dated) {
				// An undated note gets its named default card instead, when one is set.
				const fallback = this.settings.undatedSection.trim();
				if (!fallback) {
					new Notice(
						`${file.basename} has no dated sections — set "Default card for undated notes" in settings to open a card here, or turn on Dates in the toolbar.`,
					);
					await this.openCardsView(file.path);
					return;
				}
				const wanted = fallback.toLowerCase();
				const existing = sections.find((section) => section.title.trim().toLowerCase() === wanted);
				const fallbackHeading = `${"#".repeat(level)} ${fallback}`;
				if (!existing) {
					const body = await this.loadTemplateBody(file.path, fallback);
					await insertSection(this.app, file, fallbackHeading, this.settings.newCardPlacement, body ?? undefined, this.titleKey(file.path));
				}
				await this.openCardsView(file.path, existing?.headingRaw ?? fallbackHeading);
				return;
			}
			const body = await this.loadTemplateBody(file.path, title);
			await insertSection(this.app, file, headingRaw, this.settings.newCardPlacement, body ?? undefined, this.titleKey(file.path));
		}
		await this.openCardsView(file.path, today?.headingRaw ?? headingRaw);
	}

	/** The Tasks community plugin's public API, when that plugin is installed and enabled. */
	tasksApi(): TasksApiV1 | null {
		const withPlugins = this.app as unknown as {
			plugins?: { plugins?: Record<string, { apiV1?: TasksApiV1 }> };
		};
		return withPlugins.plugins?.plugins?.["obsidian-tasks-plugin"]?.apiV1 ?? null;
	}

	/** The unfiled card's title, or null when the feature is off. */
	unfiledTitle(): string | null {
		return this.settings.unfiledEnabled ? this.settings.unfiledTitle || DEFAULT_SETTINGS.unfiledTitle : null;
	}

	/** The properties card's title, or null when the feature is off. */
	propertiesTitle(): string | null {
		return this.settings.propertiesEnabled ? this.settings.propertiesTitle || DEFAULT_SETTINGS.propertiesTitle : null;
	}

	getStoredView(path: string): ViewSettings | undefined {
		return this.settings.perFile?.[path];
	}

	async storeView(path: string, view: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path];
		if (
			current &&
			current.layout === view.layout &&
			current.headingLevel === view.headingLevel &&
			current.sortOrder === view.sortOrder &&
			(current.hierarchy ?? false) === (view.hierarchy ?? false) &&
			(current.sections ?? false) === (view.sections ?? false) &&
			(current.starredOnly ?? false) === (view.starredOnly ?? false) &&
			(current.taskFilter ?? "all") === (view.taskFilter ?? "all") &&
			(current.groupBy ?? "none") === (view.groupBy ?? "none") &&
			(current.sectionsReversed ?? false) === (view.sectionsReversed ?? false) &&
			(current.calendarRange ?? "month") === (view.calendarRange ?? "month")
		) {
			return;
		}
		// Everything else stored per note (placements, zoom, pins) rides along; changing
		// the view must not drop it.
		this.settings.perFile[path] = { ...current, ...view };
		await this.saveSettings();
	}

	getPinned(path: string): string[] {
		return this.settings.perFile?.[path]?.pinned ?? [];
	}

	/** Pin or unpin a heading for a note; every open view re-renders with the new order. */
	async togglePin(path: string, headingRaw: string, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		const pinned = current.pinned ?? [];
		const at = pinned.indexOf(headingRaw);
		if (at >= 0) pinned.splice(at, 1);
		else pinned.push(headingRaw);
		current.pinned = pinned;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		this.refreshAllViews();
	}

	/** Pin or unpin several cards at once (one save, one refresh). */
	async setPinnedMany(path: string, keys: string[], pinned: boolean, base: ViewSettings): Promise<void> {
		if (!path || !keys.length) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		const list = current.pinned ?? [];
		const next = pinned ? [...list, ...keys.filter((k) => !list.includes(k))] : list.filter((k) => !keys.includes(k));
		current.pinned = next;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		this.refreshAllViews();
	}

	/** Color (or clear, null) several cards at once. */
	async setCardColorMany(path: string, keys: string[], color: string | null, base: ViewSettings): Promise<void> {
		if (!path || !keys.length) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		const colors = current.colors ?? {};
		for (const key of keys) {
			if (color) colors[key] = color;
			else delete colors[key];
		}
		if (Object.keys(colors).length) current.colors = colors;
		else delete current.colors;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		this.refreshAllViews();
	}

	/**
	 * A card's heading line was rewritten (Calendar day move): pins, colors, and Custom
	 * Grid placements are keyed by the heading line, so carry them to the new key.
	 */
	async renameCardKey(path: string, oldRaw: string, newRaw: string): Promise<void> {
		if (oldRaw === newRaw) return;
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			const view = leaf.view;
			if (view instanceof SectionCardsView && view.filePath === path) view.renameSticky(oldRaw, newRaw);
		}
		const entry = this.settings.perFile?.[path];
		if (!entry) return;
		let changed = false;
		const at = entry.pinned?.indexOf(oldRaw) ?? -1;
		if (entry.pinned && at >= 0) {
			entry.pinned[at] = newRaw;
			changed = true;
		}
		if (entry.colors?.[oldRaw]) {
			entry.colors[newRaw] = entry.colors[oldRaw];
			delete entry.colors[oldRaw];
			changed = true;
		}
		const flippedAt = entry.flipped?.indexOf(oldRaw) ?? -1;
		if (entry.flipped && flippedAt >= 0) {
			entry.flipped[flippedAt] = newRaw;
			changed = true;
		}
		const dividerAt = entry.collapsedDividers?.indexOf(oldRaw) ?? -1;
		if (entry.collapsedDividers && dividerAt >= 0) {
			entry.collapsedDividers[dividerAt] = newRaw;
			changed = true;
		}
		const collapsedAt = entry.collapsed?.indexOf(oldRaw) ?? -1;
		if (entry.collapsed && collapsedAt >= 0) {
			entry.collapsed[collapsedAt] = newRaw;
			changed = true;
		}
		if (entry.customGrid?.[oldRaw]) {
			entry.customGrid[newRaw] = entry.customGrid[oldRaw];
			delete entry.customGrid[oldRaw];
			changed = true;
		}
		if (entry.planner?.[oldRaw]) {
			entry.planner[newRaw] = entry.planner[oldRaw];
			delete entry.planner[oldRaw];
			changed = true;
		}
		if (changed) await this.saveSettings();
	}

	/** The per-note "headings are dates" choice; undefined = the user hasn't set it. */
	getContainsDates(path: string): boolean | undefined {
		return this.settings.perFile?.[path]?.containsDates;
	}

	// ---------- Custom Grid: saved layouts ----------

	getSavedLayouts(path: string): Record<string, SavedCanvasLayout> {
		return this.settings.perFile?.[path]?.savedLayouts ?? {};
	}

	getActiveSavedLayout(path: string): string | null {
		return this.settings.perFile?.[path]?.activeSavedLayout ?? null;
	}

	/** Save the note's current arrangement and background under a name (replacing a
	 * layout of that name), and make it the active one. */
	async saveCanvasLayout(path: string, name: string, base: ViewSettings): Promise<void> {
		if (!path || !name.trim()) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		current.savedLayouts = { ...(current.savedLayouts ?? {}), [name.trim()]: snapshotCanvasLayout(current) };
		current.activeSavedLayout = name.trim();
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** Switch the note's canvas to a saved layout: placements, zoom, and background. Open
	 * views of the note reload their placements (they're cached per note). */
	async applySavedLayout(path: string, name: string): Promise<void> {
		const current = this.settings.perFile?.[path];
		const saved = current?.savedLayouts?.[name];
		if (!current || !saved) return;
		applyCanvasLayout(current, saved);
		current.activeSavedLayout = name;
		await this.saveSettings();
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			const view = leaf.view;
			if (view instanceof SectionCardsView && view.filePath === path) view.reloadPlacements();
		}
	}

	/** Forget a saved layout; the canvas stays as it is. */
	async deleteSavedLayout(path: string, name: string): Promise<void> {
		const current = this.settings.perFile?.[path];
		if (!current?.savedLayouts?.[name]) return;
		delete current.savedLayouts[name];
		if (!Object.keys(current.savedLayouts).length) delete current.savedLayouts;
		if (current.activeSavedLayout === name) delete current.activeSavedLayout;
		await this.saveSettings();
	}

	/** Whether the canvases' tray is folded to a slim strip for this note. */
	getTrayCollapsed(path: string): boolean {
		return !!this.settings.perFile?.[path]?.trayCollapsed;
	}

	async setTrayCollapsed(path: string, collapsed: boolean, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (collapsed) current.trayCollapsed = true;
		else delete current.trayCollapsed;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The Heatmap's remembered span, metric, and tag for a note. */
	getHeatmapOptions(path: string): { range: HeatRange; metric: HeatMetric; tag: string } {
		const entry = this.settings.perFile?.[path];
		return { range: entry?.heatRange ?? "all", metric: entry?.heatMetric ?? "done", tag: entry?.heatTag ?? "" };
	}

	async setHeatmapOptions(
		path: string,
		options: { range: HeatRange; metric: HeatMetric; tag: string },
		base: ViewSettings,
	): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		current.heatRange = options.range;
		current.heatMetric = options.metric;
		if (options.tag) current.heatTag = options.tag;
		else delete current.heatTag;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The hierarchy columns pane's dragged width, or undefined for its natural width. */
	getHierWidth(path: string): number | undefined {
		return this.settings.perFile?.[path]?.hierWidth;
	}

	getTableWrap(path: string): boolean {
		return this.settings.perFile?.[path]?.tableWrap ?? false;
	}

	async setTableWrap(path: string, on: boolean, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (on) current.tableWrap = true;
		else delete current.tableWrap;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	getTreeFull(path: string): boolean {
		return this.settings.perFile?.[path]?.treeFull ?? false;
	}

	async setTreeFull(path: string, on: boolean, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (on) current.treeFull = true;
		else delete current.treeFull;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	async setHierWidth(path: string, width: number | undefined, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (width !== undefined) current.hierWidth = width;
		else delete current.hierWidth;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	async setContainsDates(path: string, value: boolean, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		current.containsDates = value;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		this.refreshAllViews();
	}

	/** Vault path of a note's background image, or null when it has none. */
	/**
	 * Where a background lives: a note's per-file entry, or — under DECK_BACKGROUND_KEY —
	 * the Deck's own store, so the Deck keeps a look of its own apart from any note. With
	 * `base` the note's entry is created if missing (a write); without, null when absent.
	 */
	private backgroundStore(path: string, base?: ViewSettings): BackgroundStore | null {
		if (path === DECK_BACKGROUND_KEY) return (this.settings.deckBackground ??= {});
		if (!path) return null;
		if (!base) return this.settings.perFile?.[path] ?? null;
		this.settings.perFile = this.settings.perFile ?? {};
		return (this.settings.perFile[path] ??= { ...base });
	}

	getBackgroundImage(path: string): string | null {
		return this.backgroundStore(path)?.backgroundImage ?? null;
	}

	async setBackgroundImage(path: string, imagePath: string | null, base: ViewSettings): Promise<void> {
		const current = this.backgroundStore(path, base);
		if (!current) return;
		if (imagePath) current.backgroundImage = imagePath;
		else delete current.backgroundImage;
		await this.saveSettings();
		this.refreshAllViews();
	}

	/** How faded a note's background image is, 0 (fully visible) to 100 (invisible). */
	getBackgroundDim(path: string): number {
		return this.getBackgroundDimOverride(path) ?? BACKGROUND_DIM_DEFAULT;
	}

	/** The note's own stored veil strength, or null when it follows the default —
	 * which styles.css owns, so a Style Settings override can supply it. */
	getBackgroundDimOverride(path: string): number | null {
		return this.backgroundStore(path)?.backgroundDim ?? null;
	}

	async setBackgroundDim(path: string, value: number, base: ViewSettings): Promise<void> {
		const current = this.backgroundStore(path, base);
		if (!current) return;
		if (value === BACKGROUND_DIM_DEFAULT) delete current.backgroundDim;
		else current.backgroundDim = value;
		await this.saveSettings();
		this.refreshAllViews();
	}

	/** Background image brightness and saturation, in percent (100 = untouched). */
	getBackgroundAdjust(path: string): { brightness: number; saturation: number } {
		const entry = this.backgroundStore(path);
		return { brightness: entry?.backgroundBrightness ?? 100, saturation: entry?.backgroundSaturation ?? 100 };
	}

	async setBackgroundAdjust(
		path: string,
		patch: { brightness?: number; saturation?: number },
		base: ViewSettings,
	): Promise<void> {
		const current = this.backgroundStore(path, base);
		if (!current) return;
		if (patch.brightness !== undefined) {
			if (patch.brightness === 100) delete current.backgroundBrightness;
			else current.backgroundBrightness = patch.brightness;
		}
		if (patch.saturation !== undefined) {
			if (patch.saturation === 100) delete current.backgroundSaturation;
			else current.backgroundSaturation = patch.saturation;
		}
		await this.saveSettings();
		this.refreshAllViews();
	}

	getCardColors(path: string): Record<string, string> {
		return this.settings.perFile?.[path]?.colors ?? {};
	}

	getTabColor(path: string): string | null {
		const color = this.settings.perFile?.[path]?.tabColor;
		return color && CARD_COLORS.some(([name]) => name === color) ? color : null;
	}

	/** Set or clear (null) the color of a note's cards tab. */
	async setTabColor(path: string, color: string | null, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (color) current.tabColor = color;
		else delete current.tabColor;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		this.syncTabColors();
	}

	/** Tab headers now wearing a color, so one whose tab moves on to other content is cleared. */
	private coloredTabs = new Set<HTMLElement>();

	/**
	 * Put each cards tab's color on its header. Done from the leaf, not the view: after a
	 * restart a background tab holds a deferred placeholder until it's first clicked, and
	 * its color should show before that. tabHeaderEl is undocumented; without it, no color.
	 */
	syncTabColors(): void {
		const stale = this.coloredTabs;
		this.coloredTabs = new Set();
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			const header = (leaf as WorkspaceLeaf & { tabHeaderEl?: HTMLElement }).tabHeaderEl;
			if (!header) continue;
			const path = leaf.view instanceof SectionCardsView ? leaf.view.filePath : leaf.getViewState().state?.filePath;
			const color = typeof path === "string" ? this.getTabColor(path) : null;
			if (!color) continue;
			header.setAttribute("data-sfsc-color", color);
			this.coloredTabs.add(header);
			stale.delete(header);
		}
		for (const header of stale) header.removeAttribute("data-sfsc-color");
	}

	/** Set or clear (null) a card's color. Like pins, colors are keyed to the heading line. */
	async setCardColor(path: string, headingRaw: string, color: string | null, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		const colors = current.colors ?? {};
		if (color) colors[headingRaw] = color;
		else delete colors[headingRaw];
		if (Object.keys(colors).length) current.colors = colors;
		else delete current.colors;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		this.refreshAllViews();
	}

	/** The cards of a note showing their back (Card Flip), by heading line. */
	getFlipped(path: string): string[] {
		return this.settings.perFile?.[path]?.flipped ?? [];
	}

	/** Remember (or forget) that a card shows its back. Keyed to the heading line like
	 * pins and colors; the view has already turned the card, so no refresh here. */
	/** Flip many cards in one write — Flip all / Flip selected, which once saved per card. */
	async setCardsFlipped(path: string, headings: string[], flipped: boolean, base: ViewSettings): Promise<void> {
		if (!path || !headings.length) return;
		const list = this.getFlipped(path);
		const next = flipped ? [...new Set([...list, ...headings])] : list.filter((h) => !headings.includes(h));
		if (next.length === list.length && next.every((h, i) => h === list[i])) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (next.length) current.flipped = next;
		else delete current.flipped;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	async setCardFlipped(path: string, headingRaw: string, flipped: boolean, base: ViewSettings): Promise<void> {
		if (!path) return;
		const list = this.getFlipped(path);
		if (flipped === list.includes(headingRaw)) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		const next = flipped ? [...list, headingRaw] : list.filter((h) => h !== headingRaw);
		if (next.length) current.flipped = next;
		else delete current.flipped;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** Which dated cards a note hides relative to today. */
	/** The layouts this note has switched off (Cards view menu → Layouts shown in this note). */
	getHiddenLayouts(path: string): Layout[] {
		return this.settings.perFile?.[path]?.hiddenLayouts ?? [];
	}

	async setLayoutEnabled(path: string, layout: Layout, enabled: boolean, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		const hidden = new Set(current.hiddenLayouts ?? []);
		if (enabled) hidden.delete(layout);
		else hidden.add(layout);
		if (hidden.size) current.hiddenLayouts = LAYOUT_OPTIONS.map(([value]) => value).filter((value) => hidden.has(value));
		else delete current.hiddenLayouts;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The note's Document setup, or null when it has never been saved (detection applies). */
	getDocumentLevels(path: string): DocumentLevels | null {
		return this.settings.perFile?.[path]?.levels ?? null;
	}

	async setDocumentLevels(path: string, levels: DocumentLevels | null, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (levels) current.levels = levels;
		else delete current.levels;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		this.refreshAllViews();
	}

	getDateHide(path: string): { future: boolean; past: boolean } {
		const entry = this.settings.perFile?.[path];
		return { future: !!entry?.hideFutureDates, past: !!entry?.hidePastDates };
	}

	async setDateHide(
		path: string,
		patch: { future?: boolean; past?: boolean },
		base: ViewSettings,
		refresh = true,
	): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (patch.future !== undefined) {
			if (patch.future) current.hideFutureDates = true;
			else delete current.hideFutureDates;
		}
		if (patch.past !== undefined) {
			if (patch.past) current.hidePastDates = true;
			else delete current.hidePastDates;
		}
		this.settings.perFile[path] = current;
		await this.saveSettings();
		if (refresh) this.refreshAllViews();
		// The toolbar's two toggle buttons show the state; refresh alone doesn't rebuild them.
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			if (leaf.view instanceof SectionCardsView) leaf.view.rebuildToolbar();
		}
	}

	/** The cards of a note collapsed to their title bars, by heading line. */
	getCollapsed(path: string): string[] {
		return this.settings.perFile?.[path]?.collapsed ?? [];
	}

	/** A note's folded divider groups, by bar key. */
	getCollapsedDividers(path: string): string[] {
		return this.settings.perFile?.[path]?.collapsedDividers ?? [];
	}

	/** Remember which divider groups are folded. The view has already folded them. */
	async setCollapsedDividers(path: string, keys: string[], base: ViewSettings): Promise<void> {
		if (!path) return;
		const list = this.getCollapsedDividers(path);
		if (list.length === keys.length && list.every((k) => keys.includes(k))) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (keys.length) current.collapsedDividers = [...keys];
		else delete current.collapsedDividers;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** Remember (or forget) that a card is collapsed. The view has already folded it. */
	async setCardCollapsed(path: string, headingRaw: string, collapsed: boolean, base: ViewSettings): Promise<void> {
		if (!path) return;
		const list = this.getCollapsed(path);
		if (collapsed === list.includes(headingRaw)) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		const next = collapsed ? [...list, headingRaw] : list.filter((h) => h !== headingRaw);
		if (next.length) current.collapsed = next;
		else delete current.collapsed;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** A note's calendar feed address (an iCal .ics URL), or null when it has none. */
	getCalendarFeed(path: string): string | null {
		return this.settings.perFile?.[path]?.calendarFeed ?? null;
	}

	/** Set or clear (null) a note's calendar feed address. */
	async setCalendarFeed(path: string, url: string | null, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (url?.trim()) current.calendarFeed = url.trim();
		else delete current.calendarFeed;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** Notes whose today card was updated from their feed on opening, this session. */
	feedAutoUpdated = new Set<string>();

	/** Recently fetched feeds, so updating several days (or the same one twice) in a
	 * few minutes asks the calendar once. In memory only: nothing about a feed is saved. */
	private feedCache = new Map<string, { at: number; text: string; parsed?: ParsedFeed }>();

	/** The feed parsed, from the same cache as its text: one parse serves every card's
	 * update and the quiet refresh, instead of one parse per card. */
	async fetchFeedParsed(url: string, fresh = false): Promise<ParsedFeed> {
		const text = await this.fetchFeed(url, fresh);
		const address = url.trim().replace(/^webcal:\/\//i, "https://");
		const cached = this.feedCache.get(address);
		if (cached?.text === text && cached.parsed) return cached.parsed;
		const parsed = parseFeed(text);
		if (cached?.text === text) cached.parsed = parsed;
		return parsed;
	}

	/** A calendar feed's text. webcal:// is fetched as https://. Throws a readable
	 * message when the address can't be reached or doesn't answer with a calendar. */
	async fetchFeed(url: string, fresh = false): Promise<string> {
		const address = url.trim().replace(/^webcal:\/\//i, "https://");
		const cached = this.feedCache.get(address);
		if (!fresh && cached && Date.now() - cached.at < 5 * 60_000) return cached.text;
		let text: string;
		try {
			const res = await requestUrl({ url: address, throw: false });
			if (res.status < 200 || res.status >= 300) throw new Error(`the calendar answered HTTP ${res.status}`);
			text = res.text;
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			throw new Error(reason.startsWith("the calendar") ? reason : `couldn't reach it (${reason})`);
		}
		if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("that address didn't return a calendar (.ics)");
		this.feedCache.set(address, { at: Date.now(), text });
		return text;
	}

	/** How a note's titles sort for logical placement: by the day they name, when they do. */
	titleKey(path: string): (title: string) => string {
		return titleSortKey(this.getNewCardFormat(path), this.settings.dateDetectFormat);
	}

	/** A note's own heading-name format, or null when it uses the global default. */
	getNewCardFormatOverride(path: string): string | null {
		return this.settings.perFile?.[path]?.newCardFormat ?? null;
	}

	/** The heading-name format for new cards in a note: its own, or the global default. */
	getNewCardFormat(path: string): string {
		return this.getNewCardFormatOverride(path) || this.settings.newCardFormat;
	}

	/** Set or clear (null) a note's own heading-name format for new cards. */
	async setNewCardFormat(path: string, format: string | null, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (format?.trim()) current.newCardFormat = format.trim();
		else delete current.newCardFormat;
		this.settings.perFile[path] = current;
		await this.saveSettings();
		// Today's highlight and date detection key off the format, so re-render.
		this.refreshAllViews();
	}

	getTemplatePath(path: string): string | null {
		return this.settings.perFile?.[path]?.templatePath ?? null;
	}

	/** Set or clear (null) the note whose contents pre-fill new cards made for this note. */
	async setTemplatePath(path: string, templatePath: string | null, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (templatePath) current.templatePath = templatePath;
		else delete current.templatePath;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The note's new-card template, read with {{placeholders}} filled in. Null = none set. */
	/** The note's template note as a file: by its path, or — the path having gone stale
	 * (the template moved) — by the link resolver. Null when the note has none, or it
	 * can't be found. */
	templateFile(notePath: string): TFile | null {
		const templatePath = this.getTemplatePath(notePath);
		if (!templatePath) return null;
		const byPath = this.app.vault.getAbstractFileByPath(templatePath);
		if (byPath instanceof TFile) return byPath;
		const byLink = this.app.metadataCache.getFirstLinkpathDest(templatePath.replace(/\.md$/, ""), "");
		return byLink instanceof TFile ? byLink : null;
	}

	async loadTemplateBody(notePath: string, title: string): Promise<string | null> {
		const templatePath = this.getTemplatePath(notePath);
		if (!templatePath) return null;
		const template = this.templateFile(notePath);
		if (!template) {
			new Notice(`Template "${templatePath}" not found — created the card empty.`);
			return null;
		}
		const raw = await this.app.vault.cachedRead(template);
		return applyTemplatePlaceholders(raw, title, this.getNewCardFormat(notePath));
	}

	/** Open the note's template note in the editor — a tab in the main window — to
	 * change what new cards start with. Says so when the template can't be found. */
	async openTemplate(notePath: string): Promise<void> {
		const template = this.templateFile(notePath);
		if (!template) {
			new Notice(`Template "${this.getTemplatePath(notePath) ?? ""}" not found.`);
			return;
		}
		this.skipAutoOpen = { path: template.path, until: Date.now() + 2000 };
		const leaf = this.mainWindowTab();
		this.deliberateEditor.set(leaf, template.path);
		await leaf.openFile(template, { active: true, state: { mode: "source" } });
	}

	getCustomGrid(path: string): Record<string, CardRect> {
		return this.settings.perFile?.[path]?.customGrid ?? {};
	}

	getCustomZoom(path: string): number {
		return this.settings.perFile?.[path]?.customZoom ?? 1;
	}

	async saveCustomGrid(
		path: string,
		placements: Record<string, CardRect>,
		base: ViewSettings,
		zoom?: number,
	): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		current.customGrid = placements;
		if (zoom !== undefined) current.customZoom = zoom;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The Day Planner's column and height per line, by card (heading line) then line key. */
	getPlanner(path: string): Record<string, Record<string, PlannerSlot>> {
		return this.settings.perFile?.[path]?.planner ?? {};
	}

	async savePlanner(path: string, planner: Record<string, Record<string, PlannerSlot>>, base: ViewSettings): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		if (Object.keys(planner).length) current.planner = planner;
		else delete current.planner;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The Images canvas's placements and zoom, stored beside the Custom Grid's. */
	getImagesGrid(path: string): Record<string, CardRect> {
		return this.settings.perFile?.[path]?.imagesGrid ?? {};
	}

	getImagesZoom(path: string): number {
		return this.settings.perFile?.[path]?.imagesZoom ?? 1;
	}

	async saveImagesGrid(
		path: string,
		placements: Record<string, CardRect>,
		base: ViewSettings,
		zoom?: number,
	): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		current.imagesGrid = placements;
		if (zoom !== undefined) current.imagesZoom = zoom;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The Links canvas's placements and zoom, stored beside the other canvases'. */
	getLinksGrid(path: string): Record<string, CardRect> {
		return this.settings.perFile?.[path]?.linksGrid ?? {};
	}

	getLinksZoom(path: string): number {
		return this.settings.perFile?.[path]?.linksZoom ?? 1;
	}

	async saveLinksGrid(
		path: string,
		placements: Record<string, CardRect>,
		base: ViewSettings,
		zoom?: number,
	): Promise<void> {
		if (!path) return;
		this.settings.perFile = this.settings.perFile ?? {};
		const current = this.settings.perFile[path] ?? { ...base };
		current.linksGrid = placements;
		if (zoom !== undefined) current.linksZoom = zoom;
		this.settings.perFile[path] = current;
		await this.saveSettings();
	}

	/** The Note Library's rows: every existing note the plugin remembers a cards view
	 * for — pinned notes first (in pin order), then by recency, then by name. */
	libraryEntries(query = ""): { path: string; name: string; layoutLabel: string; headingLevel: number; pinned: boolean }[] {
		const q = query.trim().toLowerCase();
		const labels = new Map<string, string>(LAYOUT_OPTIONS.map(([value, label]) => [value, label]));
		const pins = this.settings.pinnedRecentFiles;
		const recents = this.settings.recentFiles;
		const entries = Object.entries(this.settings.perFile ?? {})
			.filter(([path]) => this.app.vault.getFileByPath(path) !== null)
			.map(([path, view]) => ({
				path,
				name: path.replace(/\.md$/, "").split("/").pop() ?? path,
				layoutLabel: labels.get(view.layout) ?? view.layout,
				headingLevel: view.headingLevel,
				pinned: pins.includes(path),
			}))
			.filter((entry) => !q || entry.path.toLowerCase().includes(q));
		const rank = (path: string): [number, number, string] => {
			const pin = pins.indexOf(path);
			if (pin >= 0) return [0, pin, ""];
			const recent = recents.indexOf(path);
			if (recent >= 0) return [1, recent, ""];
			return [2, 0, path.toLowerCase()];
		};
		return entries.sort((a, b) => {
			const [ag, an, as] = rank(a.path);
			const [bg, bn, bs] = rank(b.path);
			return ag - bg || an - bn || as.localeCompare(bs);
		});
	}

	/** Drop everything the plugin remembers about a note — the file is untouched. */
	/** The remembered notes whose file no longer exists — deleted outside "Forget",
	 * or renamed while the plugin wasn't running. Their entries would otherwise be
	 * inherited by a new note of the same name. */
	missingNotes(): string[] {
		return Object.keys(this.settings.perFile ?? {}).filter(
			(path) => !path.startsWith("\u0000") && this.app.vault.getFileByPath(path) === null,
		);
	}

	/** Drop every missing note's entry (and quick-switch slot); returns how many. */
	async forgetMissingNotes(): Promise<number> {
		const missing = this.missingNotes();
		for (const path of missing) {
			delete this.settings.perFile?.[path];
			for (const list of [this.settings.recentFiles, this.settings.pinnedRecentFiles]) {
				const at = list.indexOf(path);
				if (at >= 0) list.splice(at, 1);
			}
		}
		if (missing.length) await this.saveSettings();
		return missing.length;
	}

	async forgetNote(path: string): Promise<void> {
		delete this.settings.perFile?.[path];
		for (const list of [this.settings.recentFiles, this.settings.pinnedRecentFiles]) {
			const at = list.indexOf(path);
			if (at >= 0) list.splice(at, 1);
		}
		await this.saveSettings();
	}

	/** "Forget this note": after a confirm, cards views of the note (stickies aside) turn
	 * into its editor, then its remembered view is dropped — so opening the note later
	 * gets Obsidian's own view, not the cards. Switching first means a closing view
	 * can't store the view again behind the forget. */
	confirmForgetNote(path: string): void {
		new ConfirmActionModal(
			this.app,
			"Forget this note?",
			`“${path}” keeps its file — only the plugin's remembered layout, placements, colors, and pins are dropped, and it opens in the editor from now on.`,
			"Forget",
			false,
			() => {
				void (async () => {
					const file = this.app.vault.getFileByPath(path);
					for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
						const view = leaf.view;
						if (!(view instanceof SectionCardsView) || view.deckMode || view.sticky) continue;
						if (view.getFile()?.path !== path) continue;
						if (file) {
							// Auto-open would swap the editor straight back to cards (the
							// note is still remembered until forgetNote below): not this trip.
							this.skipAutoOpen = { path: file.path, until: Date.now() + 2000 };
							this.deliberateEditor.set(leaf, file.path);
							await leaf.openFile(file, { active: true });
						} else leaf.detach();
					}
					await this.forgetNote(path);
					new Notice(`Forgot “${file?.basename ?? path}”.`);
				})();
			},
		).open();
	}

	/** Ask for a new name and rename the note in its folder (Manage notes, the Deck's
	 * tile menu). Through fileManager, not vault, so links to the note update; the
	 * vault's rename event then carries the remembered view and deck entry along.
	 * `done` runs after the attempt, renamed or not, to redraw the caller's list. */
	promptRenameNote(path: string, done?: () => void): void {
		const file = this.app.vault.getFileByPath(path);
		if (!file) return;
		new TextInputModal(this.app, "Rename note", file.basename, "Rename", (value) => {
			const name = value.trim();
			if (!name || name === file.basename) return;
			void (async () => {
				try {
					await this.app.fileManager.renameFile(file, normalizePath(`${noteFolderOf(file)}${name}.${file.extension}`));
				} catch {
					new Notice("Couldn't rename — is the name free?");
				}
				done?.();
			})();
		}).open();
	}

	/** A duplicated note starts with a copy of the original's remembered view —
	 * same headings, so the placements, colors, and pins all still apply. */
	async copyNoteState(from: string, to: string): Promise<void> {
		const entry = this.settings.perFile?.[from];
		if (!entry) return;
		this.settings.perFile[to] = JSON.parse(JSON.stringify(entry)) as PerFileView;
		await this.saveSettings();
	}

	/** The Deck's thumbnails. The working set is always pinned notes plus the most
	 * recently opened, capped at the setting's count; the Deck's sort then orders
	 * that set — recency (the default), file name, or the file's modified/created
	 * time, newest first. Deleted notes are skipped. */
	deckEntries(count = 5): { path: string; name: string; layoutLabel: string; mtime: number }[] {
		const labels = new Map<string, string>(LAYOUT_OPTIONS.map(([value, label]) => [value, label]));
		const exists = (path: string) => this.app.vault.getFileByPath(path) !== null;
		const pinned = this.settings.pinnedRecentFiles.filter(exists);
		const recents = this.settings.recentFiles.filter((path) => !pinned.includes(path) && exists(path));
		const entries = [...pinned, ...recents].slice(0, Math.max(1, count)).map((path) => ({
			path,
			name: path.replace(/\.md$/, "").split("/").pop() ?? path,
			layoutLabel: labels.get(this.settings.perFile?.[path]?.layout ?? "") ?? "",
			mtime: this.app.vault.getFileByPath(path)?.stat.mtime ?? 0,
		}));
		const sort = this.settings.deckSort;
		if (sort === "name-asc" || sort === "name-desc") {
			const dir = sort === "name-asc" ? 1 : -1;
			entries.sort((a, b) => dir * a.name.localeCompare(b.name, undefined, { numeric: true }));
		} else if (sort === "modified" || sort === "created") {
			const time = (path: string) => {
				const stat = this.app.vault.getFileByPath(path)?.stat;
				return (sort === "modified" ? stat?.mtime : stat?.ctime) ?? 0;
			};
			entries.sort((a, b) => time(b.path) - time(a.path));
		}
		return entries;
	}

	/** A note rendered in the cards view moves to the front of the quick-switch
	 * history. No-ops when it's already there, so refreshes don't write to disk. */
	recordRecentFile(path: string): void {
		const list = this.settings.recentFiles;
		if (!path || list[0] === path) return;
		const at = list.indexOf(path);
		if (at >= 0) list.splice(at, 1);
		list.unshift(path);
		if (list.length > 15) list.length = 15;
		void this.saveSettings();
	}

	isRecentPinned(path: string): boolean {
		return this.settings.pinnedRecentFiles.includes(path);
	}

	async toggleRecentPin(path: string): Promise<void> {
		const pins = this.settings.pinnedRecentFiles;
		const at = pins.indexOf(path);
		if (at >= 0) pins.splice(at, 1);
		else pins.push(path);
		await this.saveSettings();
	}

	/** The quick-switch section's rows: pinned notes first (in pin order), then the
	 * newest unpinned history, five rows in all. Deleted notes are skipped; the open
	 * note claims no history slot (its pinned row still shows, disabled). */
	recentFileEntries(currentPath: string): { path: string; name: string; pinned: boolean }[] {
		const exists = (path: string) => this.app.vault.getFileByPath(path) !== null;
		const pinned = this.settings.pinnedRecentFiles.filter(exists);
		const slots = Math.max(0, 5 - pinned.length);
		const recents = this.settings.recentFiles
			.filter((path) => path !== currentPath && !pinned.includes(path) && exists(path))
			.slice(0, slots);
		return [...pinned, ...recents].map((path) => ({
			path,
			name: path.replace(/\.md$/, "").split("/").pop() ?? path,
			pinned: this.settings.pinnedRecentFiles.includes(path),
		}));
	}

	/** Whether a dashboard sidebar is open (it may sit in a collapsed sidebar). */
	dashSidebarOpen(): boolean {
		return this.app.workspace.getLeavesOfType(VIEW_TYPE_DASH_SIDEBAR).length > 0;
	}

	/** Open the dashboard sidebar in the right sidebar, or close it when it's showing. */
	async toggleDashSidebar(): Promise<void> {
		const ws = this.app.workspace;
		const open = ws.getLeavesOfType(VIEW_TYPE_DASH_SIDEBAR);
		if (open.length) {
			for (const leaf of open) leaf.detach();
		} else {
			const leaf = ws.getRightLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: VIEW_TYPE_DASH_SIDEBAR, active: false });
			await ws.revealLeaf(leaf);
		}
	}

	/** Show a cards view's Heatmap in the dashboard sidebar: the open sidebar switches
	 * to it, or one opens on it. */
	async showSidebarHeatmap(view: SectionCardsView): Promise<void> {
		const ws = this.app.workspace;
		const open = ws.getLeavesOfType(VIEW_TYPE_DASH_SIDEBAR)[0];
		const leaf = open ?? ws.getRightLeaf(false);
		if (!leaf) return;
		const state = open ? { ...open.getViewState().state, mode: "heatmap" } : { mode: "heatmap" };
		await leaf.setViewState({ type: VIEW_TYPE_DASH_SIDEBAR, active: false, state });
		if (leaf.view instanceof DashSidebarView) leaf.view.follow(view);
		await ws.revealLeaf(leaf);
	}

	/** A cards view just rendered: the dashboard sidebars following it redraw. */
	dashSidebarsChanged(view: SectionCardsView): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_DASH_SIDEBAR)) {
			if (leaf.view instanceof DashSidebarView) leaf.view.viewChanged(view);
		}
	}

	/** Re-render every open cards view, e.g. after a setting changes what they draw. */
	/** Rebuild every open view's toolbar after a style change — no data refresh needed. */
	applyToolbarStyle(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			if (leaf.view instanceof SectionCardsView) leaf.view.rebuildToolbar();
		}
	}

	refreshAllViews(): void {
		// A background tab can hold a deferred placeholder, not the real view (Obsidian
		// 1.7+). Calling into it throws — which used to abort this loop before the
		// remaining views (the active one included) got their refresh, so a pin click
		// looked dead until something else rebuilt the view. A deferred tab needs no
		// refresh anyway: it renders fresh from settings when it loads.
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			if (leaf.view instanceof SectionCardsView) void leaf.view.refresh();
		}
		// Embeds show the cards' colors too (they redraw only if something they show changed).
		for (const embed of this.embeds) void embed.refresh();
	}

	/** Refresh every view with card reuse switched off, so bodies re-render from scratch. */
	rebuildAllViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SECTION_CARDS)) {
			if (leaf.view instanceof SectionCardsView) {
				leaf.view.invalidateCards();
				void leaf.view.refresh();
			}
		}
	}

	/** The one note whose next markdown open must NOT be swapped back to cards (the link
	 * button's deliberate editor trip); time-boxed so a stale flag can't linger. */
	private skipAutoOpen: { path: string; until: number } | null = null;
	/** Leaves the user deliberately made a note's editor, by note path: auto-open
	 * leaves them alone when their tab is switched back to. */
	private deliberateEditor = new WeakMap<WorkspaceLeaf, string>();

	/** Open the note in an editor with the cursor parked on the given heading line. */
	/**
	 * A new tab in the main window. getLeaf("tab") opens beside the active leaf — from a
	 * sticky that's the popout, and the note would open inside the sticky's window.
	 * Activating the main window's most recent leaf first (without focusing it) steers
	 * the new tab there; in the main window itself this changes nothing.
	 */
	private mainWindowTab(): WorkspaceLeaf {
		const ws = this.app.workspace;
		const recent = ws.getMostRecentLeaf(ws.rootSplit);
		if (recent) ws.setActiveLeaf(recent, { focus: false });
		return ws.getLeaf("tab");
	}

	async revealSection(file: TFile, line: number): Promise<void> {
		this.skipAutoOpen = { path: file.path, until: Date.now() + 2000 };
		const leaf = this.mainWindowTab();
		this.deliberateEditor.set(leaf, file.path);
		await leaf.openFile(file, { active: true, state: { mode: "source" } });
		const view = leaf.view;
		if (view instanceof MarkdownView) {
			const editor = view.editor;
			editor.setCursor({ line, ch: 0 });
			editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
			editor.focus();
		}
	}

	/**
	 * Rewrite section-embed blocks across the vault: `change` returns a block's new
	 * spec, or null to leave it. Only notes with a code block in them are read. Returns
	 * how many notes changed.
	 */
	async retargetEmbeds(change: (spec: EmbedSpec, host: TFile) => EmbedSpec | null): Promise<number> {
		let notes = 0;
		for (const host of this.app.vault.getMarkdownFiles()) {
			const cache = this.app.metadataCache.getFileCache(host);
			if (cache && !cache.sections?.some((s) => s.type === "code")) continue;
			const text = await this.app.vault.cachedRead(host);
			if (!text.includes(EMBED_LANG)) continue;
			if (rewriteEmbeds(text, (spec) => change(spec, host)) === text) continue;
			await this.app.vault.process(host, (data) => rewriteEmbeds(data, (spec) => change(spec, host)));
			notes++;
		}
		return notes;
	}

	/**
	 * A heading was renamed (it now reads `newTitle`, on `headingLine` of `file`): the
	 * embed blocks that name it follow, and those naming a namesake keep their section.
	 */
	async embedsFollowHeading(file: TFile, level: number, oldTitle: string, newTitle: string, headingLine: number): Promise<void> {
		const sections = parseSections((await this.app.vault.read(file)).split(/\r?\n/), level);
		const before = (title: string): number => sections.filter((s) => s.title === title && s.headingLine < headingLine).length + 1;
		const oldNth = before(oldTitle);
		const newNth = before(newTitle);
		await this.retargetEmbeds((spec, host) =>
			resolveEmbedFile(this.app, spec.file, host.path) === file
				? followHeadingRename(spec, level, oldTitle, newTitle, oldNth, newNth)
				: null,
		);
	}

	/** The configured star emoji, falling back to the default when the setting is blank. */
	starEmoji(): string {
		return this.settings.starEmoji?.trim() || DEFAULT_SETTINGS.starEmoji;
	}

	async loadSettings(): Promise<void> {
		const stored = (await this.loadData()) as Partial<SectionCardsSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, stored);
		// "Headings contain" used to be a global setting; it's the per-note Dates checkbox now.
		delete (this.settings as unknown as Record<string, unknown>)["headingType"];
		// Hierarchy briefly shipped as a layout; it's the toolbar columns toggle now.
		if ((this.settings.layout as string) === "hierarchy") this.settings.layout = "grid";
		// Sections did too; it's the toolbar dividers toggle now.
		if ((this.settings.layout as string) === "sections") this.settings.layout = "grid";
		// So did the Heatmap and the Dashboard; they live in the dashboard sidebar now.
		if ((this.settings.layout as string) === "heatmap" || (this.settings.layout as string) === "dashboard") this.settings.layout = "grid";
		// The week used to start on the language's default day unless told otherwise
		// ("locale", saved by every install); Monday is the default now. Choosing the
		// language default again saves it as "language", which this leaves alone.
		if ((this.settings.weekStart as string) === "locale") this.settings.weekStart = "monday";
		// Reopening remembered notes as cards shipped off, and every install saved that
		// off — so a note opened as cards came back in the editor. It's on by default
		// now: switch it on once; turning it off afterwards sticks.
		if (!this.settings.autoOpenCardsDefaulted) {
			this.settings.autoOpenCards = true;
			this.settings.autoOpenCardsDefaulted = true;
		}
		// Likewise the unfiled card: off, text above the first heading was left out of the
		// cards with nothing saying so.
		if (!this.settings.unfiledDefaulted) {
			this.settings.unfiledEnabled = true;
			this.settings.unfiledDefaulted = true;
		}
	}

	async saveSettings(): Promise<void> {
		this.trackViews(true);
		await this.saveData(this.settings);
	}
}
