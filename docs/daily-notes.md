[← User guide](README.md)

# Daily notes and dates

## Dates, per note

The toolbar's **Dates** checkbox says whether the open note's headings name dates. It governs
the today-card highlight, the jump-to-today scroll, and the calendar button — per note. Until
clicked, it decides from the note itself; click it once and your choice is remembered.

## Hide future or past dates

With **Dates** on, the two buttons beside the toolbar's calendar button (also in the ☰ menu) hide
dated cards after today, or before it; today's card and undated cards always show. A bar along the
bottom says what's hidden, with a button to show it again, and jumping to a hidden date turns the
hide off. Remembered per note. The Calendar and Day Planner ignore it.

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

![A week on the Calendar: each day's events under a Calendar heading at the bottom of its card](../screenshots/calendar-feed.png)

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
