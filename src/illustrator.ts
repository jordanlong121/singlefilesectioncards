// Internal builds only: Note Illustrator's "Generate image" dialog, opened on a card.
import { type App, type Editor, type Menu, Notice, type TFile } from "obsidian";
import { locateCard, type Section } from "./sections";

/** Set by the bundler (`npm run build:internal`). Anywhere else the code below is compiled
 * out, so the public main.js holds none of it. */
declare const INTERNAL_BUILD: boolean | undefined;

const PLUGIN_ID = "note-illustrator";

/** What Note Illustrator works from: the text, and the line whose section it illustrates. */
interface Target {
	file: TFile;
	card: null;
	text: string;
	cursorLine: number;
	cardSection: null;
}

/** The parts of Note Illustrator (0.4) used here. It has no API for other plugins: these
 * are its own methods, and one that's gone hides the menu item. */
interface IllustratorLike {
	openModal?: (file: TFile, editor: Editor | null) => Promise<void>;
	target?: (file: TFile, editor: Editor | null) => Promise<Target>;
}

function illustrator(app: App): IllustratorLike | null {
	const plugins = (app as unknown as { plugins?: { plugins?: Record<string, IllustratorLike | undefined> } }).plugins;
	const plugin = plugins?.plugins?.[PLUGIN_ID];
	return plugin && typeof plugin.openModal === "function" && typeof plugin.target === "function" ? plugin : null;
}

/** "Generate image…" for a card, when Note Illustrator is installed and on. */
export function addIllustrateItem(menu: Menu, app: App, file: TFile, level: number, section: Section): void {
	// Spelled out here, not kept in a constant: this is the form the bundler compiles out.
	if (typeof INTERNAL_BUILD === "undefined" || !INTERNAL_BUILD) return;
	// The unfiled, properties and whole-note cards have no heading to find their section by.
	if (section.unfiled || !illustrator(app)) return;
	menu.addItem((item) =>
		item
			.setTitle("Generate image…")
			.setIcon("image-plus")
			.onClick(() => void illustrateCard(app, file, level, section)),
	);
}

/**
 * Open Note Illustrator's dialog as if from the note's editor with the cursor on the
 * card's heading: the card's section comes picked, and the image goes into it. Left to
 * itself the dialog would start on the whole note, as no editor is open, so it's handed
 * the target — on an object standing in for this one call, its own left as it is.
 */
async function illustrateCard(app: App, file: TFile, level: number, section: Section): Promise<void> {
	const plugin = illustrator(app);
	if (!plugin?.openModal) return;
	const text = await app.vault.read(file);
	const found = locateCard(text.split(/\r?\n/), level, section);
	if (!found) {
		new Notice("Couldn't find that section — the file changed on disk.");
		return;
	}
	const target: Target = { file, card: null, text, cursorLine: found.headingLine, cardSection: null };
	const once = Object.create(plugin, { target: { value: () => Promise.resolve(target) } }) as IllustratorLike;
	await once.openModal?.(file, null);
}
