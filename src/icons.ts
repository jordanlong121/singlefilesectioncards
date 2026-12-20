// Icons, fast: Obsidian's setIcon parses an SVG string into a fresh element on every call,
// and a card wall creates thousands (nine per card shell). Cloning a cached element is
// two to three times cheaper — 2000 shells went from ~270 ms to ~95 ms of icon work.

import { getIcon, setIcon } from "obsidian";

const cache = new Map<string, SVGSVGElement>();

/** Put the icon into `el` (replacing its content), from a cached copy when there is one;
 * an `el` already holding just that icon is left as it is.
 * An icon Obsidian doesn't know falls through to setIcon, which leaves `el` empty. */
export function fastIcon(el: HTMLElement, name: string): void {
	let proto = cache.get(name);
	if (!proto) {
		const made = getIcon(name);
		if (!made) {
			setIcon(el, name);
			return;
		}
		cache.set(name, made);
		proto = made;
	}
	// Already showing it: leave it be. Swapping in an identical copy still makes the
	// browser restyle and lay the card out again — on a refresh that re-syncs every
	// card's buttons, that was a full layout of the wall for nothing.
	// (By tag, not instanceof: a pop-out window's elements have their own SVGSVGElement.)
	const current = el.firstChild;
	if (current && current === el.lastChild && current.nodeName === "svg" && (current as Element).getAttribute("class") === proto.getAttribute("class")) return;
	el.empty();
	el.appendChild(proto.cloneNode(true));
}
