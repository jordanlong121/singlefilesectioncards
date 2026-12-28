[← User guide](README.md)

# Embeds

## Embeds: cards from other notes, in any note

A section doesn't have to stay in its own note. Embed it in another — a project page, a
dashboard, a weekly review — and it shows up there as a live card: kept current as the source
changes, edited with a click, its checkboxes ticking the task in the note it came from.

![A Project Notes note with two embeds: under Meetings, a grid of cards for every meeting tagged #atlas in Meeting Minutes; under Today, one day's card from Daily Notes](../screenshots/embeds.png)

For example, in the above note, the Project Notes holds no meeting notes or tasks of its own —
only two small blocks:

- **Meetings** gathers every section of *Meeting Minutes* tagged `#atlas`, newest first, as a
  grid of cards. A meeting tagged tomorrow joins on its own.
- **Today** is one section of *Daily Notes*: that day's card.

What an embed can show:

- **One section**, as a card or as plain text, with its sub-sections as running text or as
  small cards in a Grid, Tight, Horizontal or Vertical layout.
- **A set of sections** from a note — or from every note in a folder — chosen by tag, text,
  open or due tasks, the date in the heading, card color or parent heading. Rules combine as
  all of them (AND) or any of them (OR), with exclusions, an order and a limit.
- **Only the matching paragraphs** of each card: just the lines tagged `#waiting`, say, or
  just the open tasks.

Each card in an embed has the cards view's own hover strip (quick add, color, delete, open in
the cards view, sticky window, open in the note), and a **Filter…** box narrows the cards as
you type. To add one, run **Embed a section from another note** in the editor and follow the
picker. The details are under [Section embeds](#section-embeds).

## Section embeds

One section of a note can be shown inside any other note. In the editor, run **Embed a
section from another note** (command palette, or the editor's right-click menu) and pick the
note, then a heading level, then the section — each step has a **Back** button (or
Backspace in an empty search box) to return to the one before. That writes a small block:

````
```section-card
file: Projects/Roadmap.md
heading: ## Q3 goals
style: card
```
````

The section appears as a card (`style: card`) or as ordinary text (`style: text`), in both
Reading view and Live Preview, and stays current as the other note changes. Checkboxes tick
the task in the other note.

- **Click** the embed to edit its text in place; it is saved to the note it lives in
  (Ctrl/⌘+Enter saves, Esc cancels).
- **Hover** for the toolbar, the embed's version of a card's action strip: edit, quick add,
  color (the card's own color, shared with the cards view), sub-section view, smaller and
  bigger text (kept in the block as `zoom: 120`), open in the
  note, open as cards, and **More**.
- **Right-click** (or More) for the menu: rename the heading, copy the text, show as text or
  as a card, hide or show the heading, embed a different section, remove the embed (the
  section itself is never deleted).

**Sub-section layouts.** A section that has headings under it can show them as small cards
instead of running text. The toolbar's layout button drops the same picture menu as the
cards view's layout picker, with the same names and icons: **As written**, **Grid**, **Grid
Aligned**, **Tight**, **Horizontal** (one card per row) and **Vertical** (side by side,
scrolling sideways). The choice is saved in the block as `view: grid` and so on. Embed an H1
and its H2 sections become the cards; the text above the first of them stays on top. Each
small card is edited with a click and has its own short toolbar and color.

### A set of sections

After the note and heading level, the picker asks what to embed. Besides **One section**:

| Choice | What it embeds | Block line |
| --- | --- | --- |
| Several sections, picked by hand | The ones you tick, in the order you tick them | `pick: Title` (one line each) |
| Sections with a tag | Type the tag; the note's tags are suggested | `tag: #risk` |
| Sections containing text | Matches are listed as you type | `filter: probe` |
| Sections by their tasks | With open tasks, tasks due, overdue tasks, every task done, or none | `tasks: open` / `due` / `overdue` / `done` / `none` |
| Sections by the date in their heading | For headings like `2026-12-09` | `date: today`, `yesterday`, `tomorrow`, `this-week`, `this-month`, `last-7`, `next-7`, `past`, `future`, `dated` |
| Sections by card color | Cards colored in the cards view | `color: red` (or `any`) |
| Sections under a heading | Only those beneath one parent heading | `under: # Parent` |
| The first or last few | By position | `limit: 5` / `limit: last 5` |
| All sections | Everything at that level | *(no rule)* |
| Combine rules… | A form with all of the above — matching all of them (AND) or any of them (OR) — plus exclusions and order, and a live count | any of these, plus `match: any`, `not_tag:`, `not_filter:`, `sort: reverse` / `title` / `tasks` / `newest` / `oldest` |

A set is a block with a `level:` and no `heading:`:

````
```section-card
file: Projects.md
level: 2
tag: #risk
tasks: open
sort: newest
limit: 5
```
````

Rules narrow each other: a section must pass all of them (open tasks AND tagged `#waiting`).
Add `match: any` — **Match → Any of the rules (OR)** on the form — and passing any one is
enough (open tasks OR tagged `#waiting`). Several tags on one line (`tag: #waiting #blocked`)
are a rule each. Exclusions (`not_tag:`, `not_filter:`) always apply, either way.

**Only the matching paragraphs.** Normally a card shows its whole section. Turn on **Only the
matching paragraphs** on the form (`show: matching` in the block) and each card shows just the
paragraphs and list items that meet the tag, text and task rules themselves — with `tag:
#waiting`, only the lines tagged `#waiting`; with `tasks: open` as well, only the open tasks
tagged `#waiting`. A list item brings what is nested under it, and a tag or text in the heading
counts for the whole section. A section where no single paragraph meets the rules is left out
of the set. A small note under the card says how many paragraphs are left
out; click the card to see and edit all of it. Checkboxes still tick the right task.

A nested tag (`#risk/low`) counts for its parent; text matches ignore
case and accents; weeks run Monday to Sunday. The set is worked out each time a source note
changes, so sections join and leave on their own. Each one is a card you click to edit, with
the cards view's own hover strip along its bottom edge (quick add, color, delete, open in the
cards view, sticky window, open in the note, move the strip, more); the layout button arranges
them. The eye button on the set's toolbar — or
right-click a set → **Change what this set shows…** — reopens its rules.

**Filter box.** Whenever an embed shows cards (a set, or a section whose sub-sections are laid
out as cards) it has a **Filter…** box, in the title bar or just above the cards. Typing shows
only the cards containing the text, exactly as the cards view's filter does; the X or Escape
clears it. It is a way of looking, not a rule: nothing is written to the block.

**A whole folder.** On the picker's first step, **A whole folder…** gathers sections from every
note in a folder and its sub-folders (`folder: Projects/Open` in place of `file:`; `/` is the
whole vault). Each card names its note. The note holding the block is left out, at most 300
notes are read, and at most 100 sections are drawn. Hand-picking and "under a heading" are for
single notes only.

A note that holds an embed is never reopened as cards automatically (the **Reopen
remembered notes as cards** setting skips it): embeds have more room in the note itself.
**Open as cards** still works on request, and the embeds are drawn inside the cards — click to
edit, tick tasks, filter, change the layout or zoom — with the toolbar hanging under the
embed's title bar where a card is too narrow to hold it.

Renaming or moving the note, or renaming the heading from this plugin, updates the blocks
that point at it. A heading renamed by typing in the note isn't followed — the embed then
offers **Choose a section…**. When several headings share a title, `nth: 2` picks the second.
