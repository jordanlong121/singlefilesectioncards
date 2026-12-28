# Single File Section Cards

[![Your notes, your layout — sixteen ways to see your notes: fifteen layouts and embedded notes](screenshots/hero-views.webp)](#layouts)

## Why This Add-on?

[![A day planner: the week at a glance, every day an editable card](screenshots/hero-planner.png)](#calendar)

[![A project page built from other notes: meeting cards picked by tag, and today's card from the daily notes, embedded live](screenshots/hero-embeds.png)](#embeds-cards-from-other-notes-in-any-note)

[![A novel in one note: parts and chapters as dividers, scenes as cards](screenshots/hero-novel.png)](#hierarchy--dividers)

[![One note as a wall of editable cards](screenshots/hero-cards.png)](#layouts)

[![A freeform canvas for sticky notes and brainstorming](screenshots/hero-canvas.png)](#custom-grid)

[![Dated cards on a calendar — a month, two weeks, a week, or a day](screenshots/hero-calendar.png)](#calendar)

[![The note's images arranged freely on a canvas](screenshots/hero-images.png)](#images)

[![Flash cards: a question on the front, the answer on the back](screenshots/hero-flashcards.png)](#card-flip)

An [Obsidian](https://obsidian.md) plugin that shows the sections of **one** note as a wall of
cards — one card per heading — and lets you edit any section in place. With many layout and view
options, it functions as a home for ad hoc dashboards, a day planner, sticky notes, flash
cards, task management, brainstorming, and a diary or journal.

**Why one big note?** A single file has real advantages over a folder of small ones: an AI
agent can read the whole context in one go, nothing about the structure is locked into a
plugin, and any app that edits Markdown can edit it. The usual price is excessive scrolling. This plugin removes that price: the note stays one plain
Markdown file, and you work in the view that fits the job — a wall of cards, a calendar, a day
planner, a canvas — landing on the section you want without scrolling for it.

While this is a standalone plugin that works on any note, it pairs nicely with
[Single File Daily Notes](https://github.com/pranavmangal/obsidian-single-file-daily-notes) as well as
[Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks).

**[Install it from the Obsidian community plugin directory →](https://community.obsidian.md/plugins/single-file-section-cards)**
· [Release notes](https://github.com/jordanlong121/singlefilesectioncards/releases)

If this plugin is useful to you, you can support its development:

<a href="https://buymeacoffee.com/zippydo"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy me a coffee" height="42"></a>

## New in 2.7.4

**A Work week on the Calendar.** One week as a planner page: Monday to Wednesday down the left,
Thursday and Friday down the right, and the weekend sharing the last slot. Pick it from the
range picker, or press `5` while the Calendar is showing. See [Calendar](#calendar).

![The Calendar's Work week range: Monday to Wednesday down the left, Thursday and Friday down the right, Saturday and Sunday sharing the bottom-right slot](screenshots/calendar-5days.png)

Also since 2.7.3: **Full text** on the [Tree](#tree) grows its nodes to show their text; a cards
tab can have a [color](#card-colors); the unfiled card is on by default and can be dragged into
another card; and the core Daily notes command can
[open today's card](#with-the-core-daily-notes-plugin).

### New in 2.7.0

**Embedded cards.** Embed cards from one note into another. Use filters and rules to
dynamically include or exclude content: by tag, text, tasks, date, color or parent heading,
matching all of the rules or any of them — down to just the paragraphs that match. See
[Embeds](#embeds-cards-from-other-notes-in-any-note).

### New in 2.6.0

**Dividers that do things.** Every heading above the card level gets a bar: drop cards on it,
add one with **+**, rename it, fold it (remembered per note), or drag it to move the whole group.
See [Hierarchy & Dividers](#hierarchy--dividers).

Also since 2.5.2: **Add calendar events** from a note's calendar feed, by hand or automatically
on opening; undo and redo for view changes (layout, sort, filters, colors, pins); and section
cards buttons on the New tab screen.

### New in 2.5.2

**A dashboard sidebar.** The Dashboard's panels — tiles, task progress, overdue and due-soon
tasks, the busiest cards, the outline, and tags — stacked in Obsidian's right sidebar, beside
whatever layout you're working in. It follows the cards tab in front and updates as the note
changes. Tick tasks off right there, and click a task or card to jump to it in the note. Open it
with the toolbar's sidebar button or the **Toggle the dashboard sidebar** command. See
[Dashboard](#dashboard).

![The dashboard sidebar beside the Grid: tiles, task progress, and overdue, due-today, and upcoming tasks in a narrow column](screenshots/dashboard-sidebar.png)

Also in 2.5.2: the compact toolbar fits narrow panes (pickers drop their text before
anything is cut off), the View mode picker shows only on the layouts it works with, and
switching to the Calendar no longer pushes the toolbar out of the tab.

## What it does

- **One card per heading.** Pick which level becomes a card (H1–H6). Multiple layouts, sort
  orders, and per-card colors.
- **Work directly on the cards.** Click a card to edit its body (the heading stays in the title bar). Rename cards, tick task checkboxes, delete cards, pin to top.
- **Drag and drop.** Reorder cards, drag one into another to make it a section there (see
  [Nesting a card](#nesting-a-card)), or drag a task, paragraph, or image onto another card.
- **Undo.** `Ctrl/⌘+Z` takes back the last card change to the note — a move, nest, delete,
  edit, drag, or tick — and `Ctrl/⌘+Shift+Z` redoes it (also in the ☰ menu). See
  [Undo](#undo).
- **Select many.** Click a title bar to select its card, Shift-click to select multiple cards.
- **Group by.** Divider bars over buckets — first tag, date, open tasks, stars, or length —
  from the toolbar's Group picker. Collapse any card to its title bar; both are remembered.
- **Plays with the [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) plugin.**
  Ticking a checkbox uses its toggle (recurring tasks recur), and the right-click menu gains its
  create/edit dialogs.
- **Flash cards.** A marker line splits a section into a front and a back; the card's flip
  button turns it over to the answer, definition, or notes behind (see [Card Flip](#card-flip)).
- **Make it yours.** Apply custom card colors and background images.
- **Arrange freely, and keep the arrangements.** The Custom Grid canvas places sections where
  you drop them; save an arrangement under a name and switch between saved layouts at will.
- **Calendar feeds.** Give a note a calendar's iCal (.ics) address — Google, Outlook, iCloud —
  and a day's events fill that day's card under a heading of your choosing: one day from its
  card, or every day at once, making cards for the calendar's days the note doesn't have yet
  (see [Calendar feeds](#calendar-feeds)).
- **Templates.** New cards can start from a template note, and new notes from the New note
  wizard's built-in structures, your preset notes, or the headings of any note.
- **Deck.** The toolbar's deck button (or `D`) flips the view to thumbnails of your pinned
  and most recent card notes, each wearing its note's background — click one to hop over.

## Embeds: cards from other notes, in any note

A section doesn't have to stay in its own note. Embed it in another — a project page, a
dashboard, a weekly review — and it shows up there as a live card: kept current as the source
changes, edited with a click, its checkboxes ticking the task in the note it came from.

![A Project Notes note with two embeds: under Meetings, a grid of cards for every meeting tagged #atlas in Meeting Minutes; under Today, one day's card from Daily Notes](screenshots/embeds.png)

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

## Layouts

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

![Vertical](screenshots/vertical.png)

### Custom Grid

A freeform canvas: drag sections on from the tray, then place, move, and resize them.
The arrangement is remembered per note in the plugin's data — never in your notes. The
chevron beside **Clear layout** folds the tray to a slim bar so the canvas takes almost the
whole pane; a click on that bar, the panel button in the zoom controls (bottom-left), or ☰ →
**Show the list beside the canvas** brings it back. The Images and Links canvases fold the same way.
**Saved layouts** (the row beneath) name the current arrangement — placements, zoom, and the
note's background — so a note can switch between, say, a "SWOT" grid and a "Timeline" strip;
pick one from the dropdown to apply it, save again under the same name to update it. Once
the canvas drifts from the applied layout its name wears an asterisk, and clearing the
canvas, switching layouts, or leaving the Custom Grid first asks whether to save. Saved
layouts also appear as tiles in the toolbar's Layout picker, after the layouts, so one is a
click away from any layout; and the New note wizard offers a template note's saved layouts,
so a note made from a template can open on one of them.

![Custom Grid](screenshots/custom.png)

### Images

The same canvas for the note's images and videos — a reference or idea board built
from what the note already links. Hover a preview to magnify it or open the original;
right-click to copy, cut, delete, or paste.

![Images](screenshots/images.png)

### Grid

Masonry columns: every card takes only the height it needs.

![Grid](screenshots/grid.png)

### Grid Aligned

A uniform grid — every row starts at the same height, with a rule between rows.

![Grid Aligned](screenshots/aligned.png)

### Tight

The same masonry packing, denser: narrower columns, smaller gaps and type.

![Tight](screenshots/tight.png)

### Tasks Only

Each card shows only its task lines, ordered by date, `#tag`, or task count, with an
open/done filter and a per-card count badge. Editing still opens the section's full text.

![Tasks](screenshots/tasks.png)

### Horizontal

One card per row, full pane width.

![Horizontal](screenshots/horizontal.png)

### Rolodex

One card at a time, filling the pane, with every card's title as a tab across the top — the
strip grows to more rows as titles pile up, and past four it scrolls sideways. Click a tab (or
press `,` / `.`) to turn to that card, drag a tab onto another to move its section there in the
note, or drag a paragraph or task from the card onto a tab to send it to that card.

![Rolodex](screenshots/rolodex.png)

### Day Planner

One day on one page: the card's title across the top with arrows to yesterday and tomorrow,
and each sub-heading as a card of its own in two columns, tasks and deeper headings inside.
Drag cards between columns or into a new order, resize them, tick tasks, or drop a card on an
arrow to send it to the next day — the note changes underneath, and the arrangement is
remembered per note. Right-click a card for its options.

![Day Planner](screenshots/planner.png)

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

![The Calendar's Month range: August 2026 as a grid of day cards](screenshots/calendar.png)

**Week** — one week in the shape of a paper planner: the five weekdays across the top, the
weekend lying along the bottom in a band of its own, all of it filling the pane so a day's
card shows most of itself rather than a corner. Both runs keep the week's own order, so a
Sunday-first week has its weekend bracketing the weekdays rather than trailing them.

![The Calendar's Week range: Monday to Friday across the top, Saturday and Sunday along the bottom](screenshots/calendar-week.png)

**2 weeks** — that planner twice, side by side: all ten weekdays across the top,
each week's weekend in the band beneath it, and a rule down the middle between the two weeks.
Its arrows step one week at a time, so the week you were looking at stays on screen — it
just moves to the other side.

![The Calendar's 2 weeks range: two weeks of weekdays across the top, each weekend beneath its week](screenshots/calendar-2weeks.png)

**Work week** — the same week as a planner page, in two columns: Monday, Tuesday and Wednesday
down the left, Thursday and Friday down the right, and Saturday and Sunday sharing the last
slot, bottom right, at half the width each.

![The Calendar's Work week range: Monday to Wednesday down the left, Thursday and Friday down the right, Saturday and Sunday sharing the bottom-right slot](screenshots/calendar-5days.png)

**Day** — one day, filling the pane.

In 2 weeks, Week, Work week and Day, a click on a day's card edits it in place, like a card in any other
layout; a Month cell is too small for that, so a click there opens the day big first.

![The Calendar's Day range: one day's card filling the pane](screenshots/calendar-day.png)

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
Heatmap** switch at its top swaps the panels for the note's [Heatmap](#heatmap), with the same
span, shading, and stats; it steps through periods on its own, so the cards tab stays put.

### Heatmap

A graph of the dated cards, a square a day, with stats above. It isn't a layout: it lives in
the [dashboard sidebar](#dashboard), beside whichever layout you're working in. Pick
**Heatmap** at the top of the sidebar, or the **Heatmap** button in the Dashboard's Days
panel. Click a day to open (or create) its card; hover one to preview its text and tallies.
Needs date headings. (Before 2.7.3 it was a layout; a note left on it opens on the Grid.)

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

![The Heatmap over a year of daily notes, shaded by tasks done, with the span buttons, shading picker, and stats above](screenshots/heatmap.png)

### Table

The whole note as a table, every heading level at once: a row per heading, its text in the
last column with tasks you can tick. Click a cell to edit or rename; the filter box narrows
the rows, and the wrap button shows each row's text in full.

![Table](screenshots/table.png)

### Tree

The same outline as nodes branching to the right. Click a node to edit its text, right-click
for its color or a rename, and fold branches with the chevrons. **Full text**, in the bar above
the tree, grows the nodes to show their text, tasks and links included, as far as the window has
room: the tree fits its height with no scrolling down, and a text cut short fades out (click the
node for all of it, or fold branches to make room). A note with more headings than fit at one line
each still scrolls. Remembered per note.

![Tree](screenshots/tree.png)

### Binder

The Rolodex with its tabs down the right edge, like a binder's inserts.

![Binder](screenshots/binder.png)

### Links

The canvas for the note's web links: placed tiles show a live page preview. A preview is the
real page, loaded from its site when the tile is on screen (see [Network use](#the-menu-and-per-note-backgrounds)).

![Links](screenshots/links.png)

### Hierarchy & Dividers

The toolbar's **View mode** groups cards by the headings above the card level, on the wall
layouts. **Hierarchy** adds drill-down columns on the left. **Dividers** keeps one wall, split by
a bar per heading and indented like the note's outline.

On a divider bar: click to fold (remembered per note), **+** to add a card, double-click to
rename, drag it to move the heading with everything under it, or drop a card on it. The toolbar
has **Collapse all** and **Reverse the divider order**; right-click a bar for the rest. `,` and
`.` step to the previous/next heading in either mode.

![Hierarchy](screenshots/hierarchy.png)

![Dividers](screenshots/dividers.png)

## On mobile

Mobile support has been greatly improved and is now regularly tested on iOS. The
**Horizontal** layout makes an excellent way to input data on the go: one full-width card per
section, with quick add, checkboxes, and in-place editing a thumb-tap away. On a phone or tablet
the title bar keeps the full card title: tap a card's **⋯** button for its actions (quick add,
color, rename, delete, open in the note, and the rest). The toolbar is trimmed to fit, and its
calendar button opens the system date picker to jump to a day's card.

<img src="screenshots/mobile-horizontal.png" alt="The Horizontal layout on an iPhone" width="320">

### Group by

The toolbar's **Group** dropdown puts divider bars over buckets of cards instead of the ancestor
headings: **Tag** (a card's first `#tag`), **Date** (the heading's date, else the latest date in
the body — Upcoming, Today, Yesterday, This week, This month, Older), **Open tasks** (6+, 3–5,
1–2, none), **Stars**, or **Length** (long, medium, short). Cards keep the active sort inside a
bucket; click a bar to collapse its bucket, or use the toolbar's collapse-all and divider-order
buttons. The choice is remembered per note, like the sort.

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
calendar feed (on a dated card, when the note has a [feed](#calendar-feeds)), color, delete, make
big, sticky, open in the note, and flip. They sit over the body's first line, so the strip ends
with an arrow that sends it to the card's bottom edge instead (and back again), leaving the first
line free to read and click. The move lasts while the note is open.

## Collapsing cards

The chevron in a title bar's action strip (or **Collapse card** in its right-click menu) folds a
card to its title bar; click again to open it. Collapsed cards are remembered per note.

## Brainstorming with cards

A single note makes a whole brainstorm: one `###` heading per theme, and the wall becomes your
sticky notes (`sample-vault/Brainstorm.md` is this example).

![Brainstorming in Grid](screenshots/brainstorm-grid.png)

Then switch to Custom Grid and arrange: cluster related themes, size cards by importance, and
leave the "later" cards in the list on the right. Drag tasks between cards.

![Brainstorming on the Custom Grid canvas](screenshots/brainstorm-custom.png)

## The right-click menu

Right-click a task or paragraph on a card (long-press on mobile) for a menu.

![The right-click menu on a task, with the Tasks plugin installed](screenshots/context-menu.png)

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

## Working with the Tasks plugin

When [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) is installed and enabled,
the integration switches on by itself:

- **Ticking a checkbox goes through Tasks**, so recurring tasks spawn their next occurrence and
  done dates follow your Tasks settings. (The "Toggle tasks with the Tasks plugin" setting, on
  by default.)
- **Edit task (Tasks)…** — the right-click menu opens a task in Tasks' edit dialog (via a
  normal editor, since Tasks edits at a cursor).
- **New task (below) (Tasks)…** — Tasks' create dialog, inserting the finished line below the
  clicked block, or at the section's end from a card's empty space.

Without Tasks, the menu omits those entries and this plugin's own toggle applies — with the
optional `✅ YYYY-MM-DD` done date.

**Ctrl/⌘+T in a card editor** opens the Tasks plugin's dialog for the task on the cursor line, or
creates a new task there — the same as Tasks' own *Create or edit task* command. (The plain-text
editor has no cursor for Tasks to read, so it gets the create dialog and the line drops in at
the cursor.)

**Due-task marks** (settings → Tasks → *Mark cards with due tasks*, on by default): a card with an
open task due today gets an amber pill and edge; one with an overdue task, red. Both Tasks-style
`📅 2026-09-10` dates and Dataview `[due:: 2026-09-10]` fields count.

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

![A sticky: one card in its own small window](screenshots/sticky.png)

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

## The Deck

The toolbar's deck button (or `D`) flips the view to thumbnails of your card notes —
pinned ones first, then the most recently opened — each with the note's first lines,
its layout, and its own background. The Deck has a background of its own too (☰ →
Background while it shows), apart from any note's, and its note picker reads as empty. Click one to hop over; the Sort dropdown reorders them by recency,
file name, or the file's modified/created time. Right-click a tile for **Rename note…**
(links update and the remembered view follows) above Obsidian's own file menu.

![The Deck of note thumbnails](screenshots/deck.png)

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
- **A note's [calendar feed](#calendar-feeds)** — fetched from the address you gave it when you
  update a day, or when the note opens if you turn that on.
- **The [Links](#links) canvas** — each link you place on it is a live preview: the page itself,
  loaded in a sandboxed frame, scripts and all. The site sees the visit (your IP address, and
  any cookies it set in Obsidian before) every time the canvas shows that tile, just as if you
  had opened it in a browser. Links still in the tray load nothing.
- **Web images and videos in the note** — the [Images](#images) canvas shows them from where
  they live, as Obsidian's own reading view does, and copying one fetches it again.

The plugin sends nothing of its own — no telemetry, no account — and everything else works
fully offline.

## Style Settings

With the [Style Settings](https://github.com/mgmeyers/obsidian-style-settings) plugin
installed, **Settings → Style Settings → Single File Section Cards** offers visual knobs:
card gap, column width, wall padding, card surface strength per theme, a flat (shadowless)
card toggle, calendar day-cell height, and the default background-image veil. Without
Style Settings everything simply uses the defaults.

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

## Dates, per note

The toolbar's **Dates** checkbox says whether the open note's headings name dates. It governs
the today-card highlight, the jump-to-today scroll, and the calendar button — per note. Until
clicked, it decides from the note itself; click it once and your choice is remembered.

## Hide future or past dates

With **Dates** on, the two buttons beside the toolbar's calendar button (also in the ☰ menu) hide
dated cards after today, or before it; today's card and undated cards always show. A bar along the
bottom says what's hidden, with a button to show it again, and jumping to a hidden date turns the
hide off. Remembered per note. The Calendar and Day Planner ignore it.

## Text a level leaves out

Pick a card level that only some of the note uses — H4 in a note of H1 months, H2 weeks, and
H3 days — and everything written under the other headings is off the wall. A bar along the
pane's bottom then says how many lines of text sit under which levels without a card, with
**Show H2** (or whichever level would hold the most) to switch, **Hierarchy view** to at least
see those headings as columns, and a close button to dismiss it for that note and level. The
Rolodex and Day Planner show it too, since one card at a time hides the rest of the note even
more quietly.

## Jump to a date

With **Dates** on and date headings present, a calendar button appears beside the checkbox.
Pick a date — or the picker's **Today** — and the view scrolls to that card and flashes it; if no
card exists for the date, a prompt offers to create it (template applied, default placement).
On the Calendar's 2 weeks, Week and Day ranges, the calendar first turns to the range holding
that day, so the card (or its empty cell) is on screen to land on. The same goes for a link to a
dated card and for *Open today's section*.

## With the core Daily notes plugin

Turn on **Daily notes command opens today's card** in settings, and the core plugin's *Open
today's daily note* command — from the command palette or its hotkey — opens today's card in your
default note, created first if it isn't there yet, the same as *Open today's section*. With no
default note to open, the core command runs as usual.

The core plugin's ribbon icon, its mobile quick action, and `obsidian://daily` links don't go
through that command, so they still open the file the core plugin's own settings name. To point
them at your single file too, set these under Settings → Daily notes:

- **Date format** — your file's name, with the fixed words in square brackets: `[Daily Notes] YYYY`
  for `Daily Notes 2026`.
- **New file location** — the folder that file is in.

The file then opens as cards if you've viewed it as cards before (*Reopen remembered notes as
cards*), but today's card isn't created for you. With a year in the name, the core plugin starts a
new file each January: change this plugin's *Default note* to match.

## Calendar feeds

A note can follow a calendar. Give it the calendar's iCal (.ics) address and a day's events
fill that day's card, under a heading of your choosing — read-only, so nothing is ever sent to
the calendar. Any calendar that publishes an iCal address works: Google, Outlook, iCloud.

![A week on the Calendar: each day's events under a Calendar heading at the bottom of its card](screenshots/calendar-feed.png)

**Set it up.** ☰ → **Calendar feed…**, paste the address, **Test**, then **Save**. Each note has
its own feed, and the dialog offers the calendars your other notes already follow. In Google
Calendar the address is under the calendar's settings → *Secret address in iCal format*.

**Update.** A dated card's ↻ button updates that day. Right-click a card → **Add calendar
events** to add today's events, add all future events (it asks how far ahead, and makes the
missing cards), or update the cards you already have. A setting can do either each time the note
opens.

**What it writes.** A day's events go under a *Calendar* heading in that day's card, as bullets
or tasks. An update replaces the feed's lines and leaves anything you wrote there yourself.

**The address is private.** It's kept in the plugin's data, not in the note. A secret address
lets anyone who has it read the calendar, so treat it like a password. It is stored as plain
text in `.obsidian/plugins/single-file-section-cards/data.json`, so it goes wherever that file
goes: a synced vault, a git repository, a zipped copy you hand to someone. Remove the feed
(☰ → **Calendar feed…**) before sharing a vault, and if an address does get out, reset it in
the calendar's own settings.

**Event titles are treated as text.** Whoever can put an event on the calendar chooses its
title, so a title is written as one plain line: line breaks are dropped and the characters that
would start a link, an embed, an image, code or HTML are escaped.

## Usage

- Click the deck icon in a note's top-right corner: that tab becomes the note's cards view
  (settings → *Open regular note as card button* turns the icon off).
- Right-click any note in the file explorer (or its tab header) and choose **Open as cards**.
- Click the deck-of-cards icon in the ribbon, or run one of the commands:
  - `Single File Section Cards: Open today's section` — the default note as cards with today's
    card brought into view, created first if the note doesn't have one yet (also the calendar-check
    icon in the ribbon, "Open default card"). A note that doesn't use date headings (the toolbar's
    Dates toggle is off, or its cards carry no dates) opens the card named by the *Default card for
    undated notes* setting instead, creating it if needed — or, with that setting empty, just opens. The single-file stand-in for the core Daily notes plugin's "Open today's
    daily note"; give it that command's hotkey under Settings → Hotkeys.
  - `Single File Section Cards: Open section cards (default note)`
  - `Single File Section Cards: Open section cards in a new tab`
  - `Single File Section Cards: Open section cards for the active note`
  - `Single File Section Cards: Create new card`
  - `Single File Section Cards: Undo the last card or view change` / `Redo the last undone card or view change`
  - `Single File Section Cards: Update today's card from the calendar feed` and
    `Update every day in this note from the calendar feed` — when the note in front has a
    [calendar feed](#calendar-feeds)
  - `Single File Section Cards: New note` — the [New note wizard](#new-note)
  - `Single File Section Cards: Manage notes` — the [notes manager](#manage-notes)
- The toolbar button switches notes: your default note, notes you've viewed as cards, and recently
  opened notes lead the list, with the rest of the vault's notes below them — type to search
  everything by name or path.

## Settings

| Setting | What it does |
| --- | --- |
| Default note | Vault-relative path opened by the ribbon icon and command |
| Open regular note as card button | A deck icon in every note's top-right that opens the note as cards in the same tab (on by default) |
| Daily notes command opens today's card | The core Daily notes plugin's *Open today's daily note* command opens today's card in the default note (off by default) — see [With the core Daily notes plugin](#with-the-core-daily-notes-plugin) |
| Reopen remembered notes as cards | A note you've viewed as cards before opens in the cards view instead of the editor; a card's ↗ button still reaches the editor (on by default) |
| Heading level | Which heading rank becomes a card (H1–H6) |
| Only list heading levels the note contains | The toolbar's Card level picker offers just the levels the open note uses (every level when the note has no headings) |
| Show unfiled text as a card / Unfiled card title | Text above the first heading (below any properties) becomes its own card, with a display-only title (on by default) |
| Show properties as a card / Properties card title | The note's properties (frontmatter) become the first card, as a table of names and values; editing the card edits the raw properties text. Display-only title (off by default) |
| Jump to today's card | Scroll to today's card when a note opens in the view (on by default; needs the note's Dates checkbox) |
| Keep pinned cards on screen | Pinned cards stay on screen while the rest scroll — below the toolbar, or left of the row in Vertical (on by default; not in Custom Grid) |
| Mark cards with due tasks | Amber badge and edge for cards with an open task due today, red for overdue (Tasks 📅 or Dataview due fields); click the badge to jump to the first overdue task |
| Card colors | Pick one of the nine card colors, then set its RGB value and label; preset palettes replace all nine in one pick |
| Card Flip | Flip-over button on cards that hold the back-side marker line; the marker text itself (default `%% flip %%`) |
| Default sort | A→Z, Z→A, or document order |
| Default layout | Grid, Grid Aligned, Tight, Horizontal, Vertical, Custom Grid |
| Show open-task counts in Hierarchy columns | Square badge per column row counting the unfinished tasks beneath it (on by default) |
| Default heading name | Date format used to pre-fill "New card" (any note can set its own from the toolbar's new-card options menu) |
| Default placement | Where a new card is inserted |
| Default card for undated notes | Card that "Open default card" / "Open today's section" opens (creating it if needed) when the default note doesn't use date headings; empty just opens the note |
| Ask before nesting a dragged card | Confirm before a card dropped on another card's body becomes its section (on by default) |
| Autosave open card editors | Write an open editor's content to the note every few minutes, and when the view closes, so an edit left open isn't lost (on by default) |
| Autosave interval | Minutes between autosaves while a card editor is open (default 5) |
| Toggle tasks with the Tasks plugin | Route checkbox ticks through the [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) plugin when it's installed (recurrence, its done dates) |
| Completion date on tasks | Append `✅ YYYY-MM-DD` when a task is ticked |
| Cross out nested items | Whether ticking a task also strikes through the items nested beneath it |
| Star emoji | The emoji "Add star" writes at the start of a line, matched by the starred-only view (default ⭐) |
| Card height | Maximum card height before the body scrolls |
| Card text size / Divider text size | Scale the text on cards (titles, bodies, editors) and, separately, on the divider bars, relative to the theme |
| Date detection format | An extra moment pattern that marks a heading as a date, with `*` wildcards for text around it (`*MMMM D, YYYY*`) |
| Start the week on | First day of the Calendar layout's weeks: Monday (default), Sunday, or the language default. A Sunday start puts Sunday before Saturday in the Week range's weekend band, and the Calendar warns about it and offers a one-click fix |
| Heading for a day's events | The heading a [calendar feed](#calendar-feeds) writes a day's events under, one level below the card (default *Calendar*) |
| Where the heading goes | Where a day's card gets the feed heading the first time: the bottom of the card, or the top, under its title (default bottom). It then stays where it is, and you can move it by hand. At the top, the card's own text ends up under the feed heading unless it has a heading of its own |
| Write events as tasks | Feed events as open tasks instead of plain bullets; a ticked one stays ticked through updates (off by default) |
| Update today's card when the note opens | Fetch the note's feed and update today's card the first time the note opens as cards in a session (off by default) |
| Automatically add new calendar events | The first time the note opens as cards in a session, update every dated card from today on and make a card for each day with events that has none, as far ahead as the next setting says (off by default) |
| How far ahead future events go | The limit for adding future events: 365 days from today, the rest of this calendar year, or a range of dates; *Add all future events* asks each time and remembers the answer here (default 365 days) |
| Range start date, Range end date | The first and last day whose events are added when the limit is a range of dates, as YYYY-MM-DD; set from the dialog's calendars |
| Toolbar | Full, or Compact on one line with icons only (also switchable by right-clicking the toolbar) |
| Deck thumbnails | How many notes the Deck shows: pinned notes first, then the most recently opened |
| Card editor | Live preview, source mode, or a plain text box when editing a card |
| Save edits when leaving a card | An open editor commits its changes when the wall re-renders under it (switching notes or layouts, opening the Deck, an outside change) instead of discarding them |

## Install

### From the community plugin directory (recommended)

In Obsidian, open **Settings → Community plugins → Browse**, search for **Single File Section
Cards**, install, and enable. Updates arrive through the normal plugin updater.

### With BRAT (pre-release versions)

To track releases straight from this repository, add `jordanlong121/singlefilesectioncards` as
a beta plugin in [BRAT](https://github.com/TfTHacker/obsidian42-brat).

## FAQ

**Is this vibe-coded?**
Yes!

**Will you maintain this?**
Yes! I use it everyday and want to make it the best I can.

**Are there other plugins like it?**
Not that I am aware of.

**What if I prefer smaller files?**
The plugin works with any file — the feature set just benefits larger ones more.

**Do you need the [Single File Daily Notes](https://github.com/pranavmangal/obsidian-single-file-daily-notes) plugin for this to work?**
No, but you should use it because it's cool.

**Do you need the [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) plugin?**
No — checkboxes, done dates, and the right-click menu all work without it. If it's installed,
ticking goes through Tasks (so recurring tasks recur) and the menu gains its create/edit dialogs.

**Do you accept feature or bug fix requests?**
Yes, please open an issue on the [GitHub page](https://github.com/jordanlong121/singlefilesectioncards/issues).

## License

[MIT](LICENSE). Calendar feeds are read with [ical.js](https://github.com/kewisch/ical.js)
(Mozilla Public License 2.0), bundled unmodified.
