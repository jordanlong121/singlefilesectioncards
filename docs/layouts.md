[← User guide](README.md)

# Layouts

Pick a layout from the toolbar's **Layout** button beside the note's name — it opens a grid
of every layout, an icon and name each — from the **Layouts** row of the toolbar's ☰ menu or
any right-click menu, or press `L` to cycle (Shift+L backwards). Ctrl/⌘+L opens the picker
from the keyboard: its tiles are numbered in their corners, and typing a number picks one. **Card level**, **View mode**, **Sort**, and
**Group** are the same kind of button: an icon, the current choice, and a grid of icon tiles to
pick from. Layouts you never use
in a note can be hidden from it: Ctrl/⌘-click one in the **Layout** picker or the **Layouts**
menu (the picker says so in its small print) and it leaves that note's picker and `L` cycle,
staying in the menu dimmed as "(hidden)" — click it there to bring it back (remembered per
note; the layout showing can't be hidden — switch away first).

### Vertical

Full-height cards side by side.

![Vertical](../screenshots/vertical.png)

### Custom Grid

A freeform canvas: drag sections on from the tray, then place, move, and resize them. The
arrangement is remembered per note in the plugin's data, never in your notes. The chevron
beside **Clear layout** folds the tray away.

**Saved layouts** name an arrangement, with its zoom and background, so a note can switch
between several. They also show as tiles in the toolbar's Layout picker.

![Custom Grid](../screenshots/custom.png)

### Images

The same canvas for the note's images and videos — a reference or idea board built
from what the note already links. Hover a preview to magnify it or open the original;
right-click to copy, cut, delete, or paste.

![Images](../screenshots/images.png)

### Grid

Masonry columns: every card takes only the height it needs.

![Grid](../screenshots/grid.png)

### Grid Aligned

A uniform grid — every row starts at the same height, with a rule between rows.

![Grid Aligned](../screenshots/aligned.png)

### Tight

The same masonry packing, denser: narrower columns, smaller gaps and type.

![Tight](../screenshots/tight.png)

### Tasks Only

Each card shows only its task lines, ordered by date, `#tag`, or task count, with an
open/done filter and a per-card count badge. Editing still opens the section's full text.

![Tasks](../screenshots/tasks.png)

### Horizontal

One card per row, full pane width.

![Horizontal](../screenshots/horizontal.png)

### Rolodex

One card at a time, filling the pane, with every card's title as a tab across the top — the
strip grows to more rows as titles pile up, and past four it scrolls sideways. Click a tab (or
press `,` / `.`) to turn to that card, drag a tab onto another to move its section there in the
note, or drag a paragraph or task from the card onto a tab to send it to that card.

![Rolodex](../screenshots/rolodex.png)

### Day Planner

One day on one page: the card's title across the top with arrows to yesterday and tomorrow,
and each sub-heading as a card of its own in two columns, tasks and deeper headings inside.
Drag cards between columns or into a new order, resize them, tick tasks, or drop a card on an
arrow to send it to the next day — the note changes underneath, and the arrangement is
remembered per note. Right-click a card for its options.

![Day Planner](../screenshots/planner.png)

#### Document setup

☰ → **Document setup…** says what each heading level of the note holds: nothing, text in
document order, text in alphanumeric order, or a **year**, **month**, **week**, or **day**.
With the toolbar's Dates checkbox on, the defaults are detected from the headings themselves
(“September 2026” at H1 is a month in the “MMMM YYYY” spelling, ISO days at H3 are days); with
it off every level is text. The Day Planner's arrows follow the setup: at a month level → is
the next month and ← the one before, a missing month can be created on the spot, and at an
alphanumeric level the arrows walk the sections A→Z (numbers by value). Saved per note; **Reset
to detected** forgets the saved rows.

### Calendar

Date cards on a calendar grid, today highlighted — the layout opens on today, with today's
cell ringed even when it has no card yet. Click an empty day to start its card, or drag a
card onto another day to move it. Needs date headings.

A **range** picker in the toolbar says how much of the calendar one screen holds: a month,
two weeks, a week, a work week, or a day — or press `M`, `2`, `W`, `5` or `D` while the Calendar is showing
(`C` switches to the Calendar from any layout), or pick one under **Layouts → Calendar** in the
☰ or any right-click menu, which switches to the Calendar in that range. The range is remembered per note. Month and
2 weeks shrink their cards to fit their narrow day cells; Week, Work week and Day read at the ordinary
card size.

**Month** — every month between the first and last dated card, scrolling, under a pinned row
of weekday names. The sort control orders the months.

![The Calendar's Month range: August 2026 as a grid of day cards](../screenshots/calendar.png)

**Week** — one week in the shape of a paper planner: the five weekdays across the top, the
weekend lying along the bottom in a band of its own, all of it filling the pane so a day's
card shows most of itself rather than a corner. Both runs keep the week's own order, so a
Sunday-first week has its weekend bracketing the weekdays rather than trailing them.

![The Calendar's Week range: Monday to Friday across the top, Saturday and Sunday along the bottom](../screenshots/calendar-week.png)

**2 weeks** — that planner twice, side by side: all ten weekdays across the top,
each week's weekend in the band beneath it, and a rule down the middle between the two weeks.
Its arrows step one week at a time, so the week you were looking at stays on screen — it
just moves to the other side.

![The Calendar's 2 weeks range: two weeks of weekdays across the top, each weekend beneath its week](../screenshots/calendar-2weeks.png)

**Work week** — the same week as a planner page, in two columns: Monday, Tuesday and Wednesday
down the left, Thursday and Friday down the right, and Saturday and Sunday sharing the last
slot, bottom right, at half the width each.

![The Calendar's Work week range: Monday to Wednesday down the left, Thursday and Friday down the right, Saturday and Sunday sharing the bottom-right slot](../screenshots/calendar-5days.png)

**Day** — one day, filling the pane.

In 2 weeks, Week, Work week and Day, a click on a day's card edits it in place, like a card in any other
layout; a Month cell is too small for that, so a click there opens the day big first.

![The Calendar's Day range: one day's card filling the pane](../screenshots/calendar-day.png)

2 weeks, Week, Work week and Day carry a row of arrows: ‹ and › walk a week (or, for Day, a day) at a
time — as do the `,` and `.` keys — and **Today** comes back once you've wandered off. They
walk past the note's dated days too: that's how a day the note has never mentioned gets its
card.

Hover a day and an ↗ appears in its top corner: it opens the note at that day's heading.
On the Week, Work week and 2 weeks ranges a magnifier sits beside it and makes the day's card big, like the
action strip's on the Grid; the **✕** in the big card's top corner (or `Esc`) brings it back.

### Dashboard

The note at a glance, in the **dashboard sidebar**: Obsidian's right sidebar, beside whatever
layout you're using. It isn't a layout. Open it with the toolbar's sidebar button or the
**Toggle the dashboard sidebar** command. (Before 2.7.3 it was a layout too; a note left on it
opens on the Grid.)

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

#### Heatmap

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

### Table

The whole note as a table, every heading level at once: a row per heading, its text in the
last column with tasks you can tick. Click a cell to edit or rename; the filter box narrows
the rows, and the wrap button shows each row's text in full.

![Table](../screenshots/table.png)

### Tree

The same outline as nodes branching to the right. Click a node to edit its text, right-click
for its color or a rename, and fold branches with the chevrons. **Full text**, in the bar above
the tree, grows the nodes to show their text, tasks and links included, as far as the window has
room: the tree fits its height with no scrolling down, and a text cut short fades out (click the
node for all of it, or fold branches to make room). A note with more headings than fit at one line
each still scrolls. Remembered per note.

![Tree](../screenshots/tree.png)

![The Tree with Full text on: every node showing its text, the whole tree fitted to the pane's height](../screenshots/tree-full.png)

### Binder

The Rolodex with its tabs down the right edge, like a binder's inserts.

![Binder](../screenshots/binder.png)

### Links

The canvas for the note's web links: placed tiles show a live page preview. A preview is the
real page, loaded from its site when the tile is on screen (see [Network use](notes.md#the-menu-and-per-note-backgrounds)).

![Links](../screenshots/links.png)

### Hierarchy & Dividers

The toolbar's **View mode** groups cards by the headings above the card level, on the wall
layouts. **Hierarchy** adds drill-down columns on the left. **Dividers** keeps one wall, split by
a bar per heading and indented like the note's outline.

On a divider bar: click to fold (remembered per note), **+** to add a card, double-click to
rename, drag it to move the heading with everything under it, or drop a card on it. The toolbar
has **Collapse all** and **Reverse the divider order**; right-click a bar for the rest. `,` and
`.` step to the previous/next heading in either mode.

![Hierarchy](../screenshots/hierarchy.png)

![Dividers](../screenshots/dividers.png)

## Group by

The toolbar's **Group** dropdown puts divider bars over buckets of cards instead of the ancestor
headings: **Tag** (a card's first `#tag`), **Date** (the heading's date, else the latest date in
the body — Upcoming, Today, Yesterday, This week, This month, Older), **Open tasks** (6+, 3–5,
1–2, none), **Stars**, or **Length** (long, medium, short). Cards keep the active sort inside a
bucket; click a bar to collapse its bucket, or use the toolbar's collapse-all and divider-order
buttons. The choice is remembered per note, like the sort.
