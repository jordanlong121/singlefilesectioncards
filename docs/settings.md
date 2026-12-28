[← User guide](README.md)

# Settings

| Setting | What it does |
| --- | --- |
| Default note | Vault-relative path opened by the ribbon icon and command |
| Open regular note as card button | A deck icon in every note's top-right that opens the note as cards in the same tab (on by default) |
| Daily notes command opens today's card | The core Daily notes plugin's *Open today's daily note* command opens today's card in the default note (off by default) — see [With the core Daily notes plugin](daily-notes.md#with-the-core-daily-notes-plugin) |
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
| Heading for a day's events | The heading a [calendar feed](daily-notes.md#calendar-feeds) writes a day's events under, one level below the card (default *Calendar*) |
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
