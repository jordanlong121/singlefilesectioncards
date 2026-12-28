[← User guide](README.md)

# Tasks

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
