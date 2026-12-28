[← User guide](README.md)

# Dashboard and Heatmap

## Dashboard

The note at a glance, in the **dashboard sidebar**: Obsidian's right sidebar, beside whatever
layout you're using. It isn't a layout. Open it with the toolbar's sidebar button or the
**Toggle the dashboard sidebar** command. (Before 2.7.3 it was a layout too; a note left on it
opens on the Grid.)

![The dashboard sidebar beside the Grid: tiles, task progress, and overdue, due-today, and upcoming tasks in a narrow column](../screenshots/dashboard-sidebar.png)

Tiles for its cards, open and done tasks, overdue and due-today tasks,
starred cards, tags, links, and images, with a progress bar for tasks done. Below them:

- **Needs attention** — overdue tasks, tasks due today, and tasks due in the next seven
  days (Tasks' `📅` dates or a `[due:: …]` field). Tick one off right there; click its text
  to open the note at that line.
- **Most open tasks** and **Longest cards** — the busiest cards, ranked.
- **Outline** — how many headings each level has; click a level to see it as cards.
- **Tags** — every `#tag` with its count; click one to see the Grid filtered to it.
- **Days** (dated notes) — the first and last day, days with cards, the current and longest
  streak, a button to open or create today's card, and buttons to the Calendar and to the
  [Heatmap](#heatmap) in the sidebar.

The panels stack in one column. The sidebar follows the cards tab in front and redraws whenever
the note changes — an edit in a card, a ticked task, a sync. A task or ranked card opens the
note at that line, and a level or tag applies to the layout showing (filtering its cards in
place where it has cards to filter, else switching to the Grid). The **Dashboard /
Heatmap** switch at its top swaps the panels for the note's Heatmap.

## Heatmap

The dashboard sidebar's other face: a graph of the dated cards, a square a day, with stats
above. Pick **Heatmap** at the top of the sidebar, or the **Heatmap** button in the
Dashboard's Days panel. Click a day to open (or create) its card; hover one to preview its
text and tallies. It steps through periods on its own, so the cards tab stays put. Needs date
headings. (Before 2.7.3 it was a layout; a note left on it opens on the Grid.)

- **Span** — **All** (every dated day), or one **Year**, **Quarter**, or **Month**, with
  arrows to step through them and **Today** to come back. A quarter gets bigger squares; a
  month is laid out as a calendar with numbered days.
- **Shade by** — **Tasks done**, **Tasks completion date**, **All tasks**, **Words
  written**, or **A tag** (pick which `#tag`: a habit or a mood, say). **Tasks completion
  date** counts each done task on the day in its Tasks-style done date (`✅ 2026-08-06`)
  rather than its card's day, whichever card it sits under; done tasks without one aren't
  counted.
- **Stats** follow the span and the shading: the current streak, the longest streak in the
  span, days with cards, the total, the average per day, and the best day.

The span, shading, and tag are remembered per note.

![The Heatmap in the dashboard sidebar, beside a journal on the Grid: the span buttons, the shading picker, stats, and a square a day shaded by tasks done](../screenshots/heatmap.png)
