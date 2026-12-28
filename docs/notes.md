[← User guide](README.md)

# Notes, the Deck and templates

## The Deck

The toolbar's deck button (or `D`) flips the view to thumbnails of your card notes —
pinned ones first, then the most recently opened — each with the note's first lines,
its layout, and its own background. The Deck has a background of its own too (☰ →
Background while it shows), apart from any note's, and its note picker reads as empty. Click one to hop over; the Sort dropdown reorders them by recency,
file name, or the file's modified/created time. Right-click a tile for **Rename note…**
(links update and the remembered view follows) above Obsidian's own file menu.

![The Deck of note thumbnails](../screenshots/deck.png)

## Manage notes

The ☰ menu's **Manage notes…** (also a command) lists every note the plugin remembers
a cards view for — searchable, pinned notes first, each with its heading level and
layout. Click a note to open it, or use the row's buttons: pin it into the right-click
menu's quick switch, rename it (links update), duplicate it with its view settings,
forget the remembered view, or delete the note.

## The menu, and per-note backgrounds

The ☰ button at the toolbar's left end (or `M`) collects the controls in two groups. **Card**:
New card, the note's card template, Flip all cards over and back, Highlight today's card, and
**Background**. **Note**: New note, Manage notes, Document setup, Reload from file, then the
Layouts row, the Dates group, and Settings. In the Deck the note-specific items step aside and
Background edits the Deck's own backdrop.

**Background** gives the note's card wall an image — from the vault, your computer, or a URL
(downloaded once into the attachment folder) — or a generated gradient, with live sliders for
transparency, brightness, and saturation, all remembered per note.

**Network use.** The plugin goes online only for what you point it at:

- **Background from a URL** — downloaded once, when you pick it, and kept only if it really is
  an image (PNG, JPEG, GIF, WebP, AVIF or BMP, up to 25 MB).
- **A note's [calendar feed](daily-notes.md#calendar-feeds)** — fetched from the address you gave it when you
  update a day, or when the note opens if you turn that on.
- **The [Links](layouts.md#links) canvas** — each link you place on it is a live preview: the page itself,
  loaded in a sandboxed frame, scripts and all. The site sees the visit (your IP address, and
  any cookies it set in Obsidian before) every time the canvas shows that tile, just as if you
  had opened it in a browser. Links still in the tray load nothing.
- **Web images and videos in the note** — the [Images](layouts.md#images) canvas shows them from where
  they live, as Obsidian's own reading view does, and copying one fetches it again.

The plugin sends nothing of its own — no telemetry, no account — and everything else works
fully offline.

## Style Settings

With the [Style Settings](https://github.com/mgmeyers/obsidian-style-settings) plugin
installed, **Settings → Style Settings → Single File Section Cards** offers visual knobs:
card gap, column width, wall padding, card surface strength per theme, a flat (shadowless)
card toggle, calendar day-cell height, and the default background-image veil. Without
Style Settings everything simply uses the defaults.

## Templates

Two kinds: a card template that pre-fills every new card in a note (☰ → Card → **Card template
for this note…**), and the **New note** wizard, which makes a blank note or one shaped by a
built-in structure, a preset, or a copy of one of your notes (☰ → Note → **New note…**). Both
fill the same placeholders.

### Card templates

A card template pre-fills the body of every new card, so a daily-notes file can start each day
with the same skeleton. Pick one via the new-card options button ("Choose template note…") — one
template per note, stored in the plugin's data, never in your notes; the button wears the
accent color while one is set. On **+ New card** the template is read, its placeholders filled
in, and the new card opens for editing.

**Placeholders.**

| Placeholder | Becomes |
| --- | --- |
| `{{title}}` | The new card's heading text |
| `{{date}}` / `{{date:FORMAT}}` | The date named in the new heading — today if it names none |
| `{{time}}` / `{{time:FORMAT}}` | The current time |

`FORMAT` is a [moment format string](https://momentjs.com/docs/#/displaying/format/), as in
Obsidian's core Templates. `{{date}}` follows the card, not the clock: back-filling a card for
last Tuesday writes last Tuesday's date.

**Example.** With this template note:

```markdown
- [ ] Standup notes
- [ ] Review {{date:dddd}}'s plan
- [ ] Shutdown checklist ({{title}})
```

creating the card `2026-08-20, Thursday` produces:

```markdown
### 2026-08-20, Thursday
- [ ] Standup notes
- [ ] Review Thursday's plan
- [ ] Shutdown checklist (2026-08-20, Thursday)
```

### New note

☰ → Note → **New note…** (also a command) makes a note: blank, or shaped as a **Kanban board**,
**SWOT analysis**, **Eisenhower matrix**, or **GTD** system — or on the headings of any existing
note, so any note can serve as a template. Name it, rename its sections, add an **Introduction**,
**Additional notes**, or a hint under each heading, and pick the layout it opens in (a board
opens as columns, a matrix as a 2×2 canvas). Placeholders like `{{title}}` are filled in.

**Your own presets.** Add `cards-preset: true` to a note's properties and it joins the template
list. Optional: `cards-description` (the line under the picker), `cards-layout` (the layout it
opens in), and `cards-matrix: true` (a 2×2 canvas). An italic line under a heading becomes that
section's hint.

```markdown
---
cards-preset: true
cards-layout: custom
cards-matrix: true
---
## Went well
*Wins worth repeating.*
```
