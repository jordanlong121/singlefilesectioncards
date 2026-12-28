[← User guide](README.md)

# Working with cards

## Nesting a card

Drag a card onto another card's **body** and it becomes a section of that card: its heading
moves one level down (H3 → H4), with any headings inside it. It lands at the first sub-heading,
or the card's end, after where you drop it — never between two lines of text, which would pull
them under its heading. Nesting works in any sort order and with a selection of cards; a card
with a back side (Card Flip), or one already holding an H6 heading, can't be nested.

The **\_Unfiled\_** card — the text above the note's first heading — can be dragged into a card's
body too. It has no heading, so it goes in as plain text, between the paragraphs where you drop it
(after a list, never through one), and the \_Unfiled\_ card goes away.

## Undo

`Ctrl/⌘+Z` takes back the last thing you did in the cards view, and `Ctrl/⌘+Shift+Z` redoes it:
changes to the note's text and to how it shows, about 30 steps per note for the session.

## Selecting many cards

Selection works like a file manager: click a card's title bar to select it, Shift-click another
card to select the run between them, `Ctrl/⌘+A` for every visible card, and click empty space (or
press Esc) to clear. Ctrl/⌘-click makes a card big instead.
Changing the sort or grouping keeps the selected card in view. A bar along the bottom then offers **Pin**, **Unpin**,
**Color…**, **Flip** / **Unflip** (two-faced cards), **Rename card…** (rewrites the heading text; pins, colors, placements, and `[[Note#Heading]]` links to it anywhere in the vault follow), and **Delete…**; a title bar's right-click menu
has the same, plus **Move selected before / after this card**. Dragging one selected card drags
them all (document order). Esc clears the selection.

**Keyboard.** The arrow keys move a dashed focus ring to the nearest card in that direction;
Enter opens that card's editor, Space selects or deselects it, and Shift+arrow extends the
selection as it moves. In the Rolodex and the Day Planner, left and right step to the
neighbouring card; on the Calendar's 2 weeks, Week and Day ranges, `,` and `.` walk the calendar.

## The action strip

Hovering a card's title bar reveals its buttons just beneath it — quick add, update from the
calendar feed (on a dated card, when the note has a [feed](daily-notes.md#calendar-feeds)), color, delete, make
big, sticky, open in the note, and flip. They sit over the body's first line, so the strip ends
with an arrow that sends it to the card's bottom edge instead (and back again), leaving the first
line free to read and click. The move lasts while the note is open.

## Collapsing cards

The chevron in a title bar's action strip (or **Collapse card** in its right-click menu) folds a
card to its title bar; click again to open it. Collapsed cards are remembered per note.

## Brainstorming with cards

A single note makes a whole brainstorm: one `###` heading per theme, and the wall becomes your
sticky notes (`sample-vault/Brainstorm.md` is this example).

![Brainstorming in Grid](../screenshots/brainstorm-grid.png)

Then switch to Custom Grid and arrange: cluster related themes, size cards by importance, and
leave the "later" cards in the list on the right. Drag tasks between cards.

![Brainstorming on the Custom Grid canvas](../screenshots/brainstorm-custom.png)

## The right-click menu

Right-click a task or paragraph on a card (long-press on mobile) for a menu.

![The right-click menu on a task, with the Tasks plugin installed](../screenshots/context-menu.png)

- **Move line to previous / next card** — sends the block to the neighbouring card in the
  current sort order
- **Move line to today** — on a dated note, sends the block to today's card, creating it first
  if the note doesn't have one yet
- **Edit line…** — opens the block in a small edit window, in the same live-preview (or
  source/plain) editor mode cards use; double-clicking the line opens it too
- **Mark done / Mark undone** — ticks or unticks the task where it sits
- **Copy / Cut line** — puts the block on the clipboard; Cut also removes it from the section
- **Paste below** — inserts the clipboard contents after the block (from a card's empty space,
  **Paste at end** appends to the card instead)
- **Add star / Remove star** — marks the line with the star emoji, for the toolbar's
  starred-only view (see [Filter and starred lines](#filter-and-starred-lines))
- **Delete line** — removes the block (and sub-items) from the section

## Pinned cards

Every card's title bar has a pin button (click again to unpin). Pinning pulls the card into a
pinned section at the top of the wall regardless of sort order, remembered per note across
layouts, views, and restarts.

## Filter and starred lines

The toolbar's filter box (`Ctrl/⌘+F`) narrows the wall to cards containing the typed text;
`Esc` clears it. For longer-lived highlighting, right-click a line and pick **Add star** —
the star emoji is written into the note as plain text, and the toolbar's star toggle (key
`S`) then shows only the starred lines.

## Stickies

Any card can float in a window of its own: click the sticky-note button in its action strip,
or **Open in a sticky window** on its title bar menu. The window shows just that card — tasks,
editing, and all — stays in sync with the note, and can be kept on top of every other window
with the button in its strip. Desktop only.

![A sticky: one card in its own small window](../screenshots/sticky.png)

## Card colors

Every card's title bar has a palette button offering nine colors, which tint the card's border and
title bar in every layout. Colors are remembered per note in the plugin's data.

The tab can have a color too: right-click a cards tab and pick one from **Tab color**. It uses the
same nine colors, belongs to the note — so it's there whenever that note is open as cards — and
**No color** clears it. The tab in front shows the full color, the others a tint of it. After a
restart, a background tab shows its color at once, but offers the menu item only once you've
clicked into it.

## Card Flip

A card can have two faces. Put the **back-side marker** on its own line and everything above it is
the card's front, everything below its back — a study question with the answer behind it, a term
and its definition, or notes and metadata kept out of the way.

```markdown
### Capital of France?

%% flip %%
Paris — since 508, with a gap for Vichy.
```

Cards with a back get a flip button (a horizontal loop arrow) at the end of the title bar's action
strip, and a **Flip the card over** item in its right-click menu. The faces slide past each other,
the flipped card shows in inverted colors so it stands out, and the card keeps its size — a longer
back scrolls. `F` flips the card under the pointer, `Shift+F` turns every card face up, and the
toolbar menu has **Flip all cards over / back**. Flipped cards stay flipped through edits,
layout switches, and closing and reopening the note (remembered per note in the plugin's data). Making a card big shows both faces stacked, the back under a labelled rule. The back is
display-only; click the card to edit the whole section.

The default marker `%% flip %%` is an Obsidian comment, invisible in reading view. Any text works
(settings → Card Flip → **Back-side marker**), such as `---` or `<!-- back -->`. Leave a blank line
above it. The **Flip-over button** setting (on by default) turns the whole feature off.

## New-card options, per note

The toolbar button beside **+ New card** holds the open note's new-card options: a template
note, and the note's own heading-name format.

## Text a level leaves out

Pick a card level that only some of the note uses — H4 in a note of H1 months, H2 weeks, and
H3 days — and everything written under the other headings is off the wall. A bar along the
pane's bottom then says how many lines of text sit under which levels without a card, with
**Show H2** (or whichever level would hold the most) to switch, **Hierarchy view** to at least
see those headings as columns, and a close button to dismiss it for that note and level. The
Rolodex and Day Planner show it too, since one card at a time hides the rest of the note even
more quietly.
