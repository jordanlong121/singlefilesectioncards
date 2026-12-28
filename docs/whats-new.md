[← User guide](README.md)

# What's new, by version

Highlights of each release, newest first. The full notes are on the
[releases page](https://github.com/jordanlong121/singlefilesectioncards/releases).

## New in 2.7.4

- **Work week** range on the [Calendar](layouts.md#calendar): weekdays in two columns, the weekend sharing the last slot.
- **Full text** on the [Tree](layouts.md#tree): nodes grow to show their text.
- **Tab colors**: right-click a cards tab. See [Card colors](cards.md#card-colors).
- The **unfiled card** is on by default, and can be dragged into another card.
- The core Daily notes command can [open today's card](daily-notes.md#with-the-core-daily-notes-plugin).

## New in 2.7.3

- The **Heatmap and the Dashboard** moved into the [dashboard sidebar](dashboard.md#dashboard), beside whatever layout you're working in. They're no longer layouts; a note left on either opens on the Grid.
- **Opening a card to edit no longer moves its text**: the editor matches the rendered card in every layout.
- **Faster redraws on big notes**: on a 2,000-card note, the redraw after an edit dropped from about 210 ms to about 70 ms.

## New in 2.7.2

- **Heatmap: shade by Tasks completion date**, counting each done task on the day in its `✅` date. See [Heatmap](dashboard.md#heatmap).
- **Notes opened as cards reopen as cards**: *Reopen remembered notes as cards* is on by default.
- **A note changed on disk redraws** as soon as you finish editing or close an enlarged card.

## New in 2.7.1

- **Calendar feeds: event titles are written as plain text**, so a title can't add lines or live markdown to the note. See [Calendar feeds](daily-notes.md#calendar-feeds).
- **Background from a URL: the download is checked by its content**: only `http(s)` addresses, only image files, nothing over 25 MB.

## New in 2.7.0

**Embedded cards.** Embed cards from one note into another. Use filters and rules to
dynamically include or exclude content: by tag, text, tasks, date, color or parent heading,
matching all of the rules or any of them — down to just the paragraphs that match. See
[Embeds](embeds.md#embeds-cards-from-other-notes-in-any-note).

## New in 2.6.0

**Dividers that do things.** Every heading above the card level gets a bar: drop cards on it,
add one with **+**, rename it, fold it (remembered per note), or drag it to move the whole group.
See [Hierarchy & Dividers](layouts.md#hierarchy--dividers).

Also since 2.5.2: **Add calendar events** from a note's calendar feed, by hand or automatically
on opening; undo and redo for view changes (layout, sort, filters, colors, pins); and section
cards buttons on the New tab screen.

## New in 2.5.2

**A dashboard sidebar.** The Dashboard's panels — tiles, task progress, overdue and due-soon
tasks, the busiest cards, the outline, and tags — stacked in Obsidian's right sidebar, beside
whatever layout you're working in. It follows the cards tab in front and updates as the note
changes. Tick tasks off right there, and click a task or card to jump to it in the note. Open it
with the toolbar's sidebar button or the **Toggle the dashboard sidebar** command. See
[Dashboard](dashboard.md#dashboard).

![The dashboard sidebar beside the Grid: tiles, task progress, and overdue, due-today, and upcoming tasks in a narrow column](../screenshots/dashboard-sidebar.png)

Also in 2.5.2: the compact toolbar fits narrow panes (pickers drop their text before
anything is cut off), the View mode picker shows only on the layouts it works with, and
switching to the Calendar no longer pushes the toolbar out of the tab.
