// Undo and redo of the cards' writes (src/history.ts): what gets recorded, merged,
// refused, and kept across a rename — and the block key line drags compare with.
import { NoteHistory, changedViewKeys, viewChangeLabel, MERGE_WINDOW_MS, setNoteRecorder, processNote, insertSection, insertSectionWithBlock, deleteSection, parseCards, SectionCardsView } from "./.tmp/main.js";
import { t, ta } from "./harness.mjs";
import assert from "assert";

t("history: undo puts the text back, redo repeats it, and a new change clears redo", () => {
  const h = new NoteHistory();
  h.record("n.md", "a", "b", "Move card");
  h.record("n.md", "b", "c", "Delete card");
  assert.equal(h.peekUndo("n.md").label, "Delete card");
  const u = h.undo("n.md", "c");
  assert.equal(u.text, "b");
  assert.equal(h.peekRedo("n.md").label, "Delete card");
  assert.equal(h.undo("n.md", "b").text, "a");
  assert.equal(h.undo("n.md", "a"), null, "nothing left");
  assert.equal(h.redo("n.md", "a").text, "b");
  h.record("n.md", "b", "x", "Edit card");
  assert.equal(h.peekRedo("n.md"), null, "a fresh change drops the redo stack");
  assert.equal(h.peekUndo("other.md"), null, "stacks are per note");
});

t("history: a note changed elsewhere since refuses the undo and drops its stacks", () => {
  const h = new NoteHistory();
  h.record("n.md", "a", "b", "Move card");
  h.record("n.md", "b", "c", "Nest card");
  assert.equal(h.undo("n.md", "c typed more"), "changed");
  assert.equal(h.peekUndo("n.md"), null);
  assert.equal(h.peekRedo("n.md"), null);
});

t("history: one card edit's saves merge into a step, within the window and the same key only", () => {
  const h = new NoteHistory();
  h.record("n.md", "a", "b", "Edit card", "edit:### X", 1000);
  h.record("n.md", "b", "c", "Edit card", "edit:### X", 2000);
  assert.equal(h.undo("n.md", "c").text, "a", "two saves, one undo");
  const g = new NoteHistory();
  g.record("n.md", "a", "b", "Edit card", "edit:### X", 1000);
  g.record("n.md", "b", "c", "Edit card", "edit:### Y", 2000);
  g.record("n.md", "c", "d", "Edit card", "edit:### Y", 2000 + MERGE_WINDOW_MS + 1);
  assert.equal(g.undo("n.md", "d").text, "c", "past the window: its own step");
  assert.equal(g.undo("n.md", "c").text, "b");
  assert.equal(g.undo("n.md", "b").text, "a", "another card's edit: its own step");
  const back = new NoteHistory();
  back.record("n.md", "a", "b", "Edit card", "k", 0);
  back.record("n.md", "b", "a", "Edit card", "k", 1);
  assert.equal(back.peekUndo("n.md"), null, "an edit typed back to where it started leaves no step");
});

t("history: bounded in steps and in text, and follows a rename", () => {
  const h = new NoteHistory(3, 1000);
  for (let i = 0; i < 5; i++) h.record("n.md", `v${i}`, `v${i + 1}`, "Move card");
  assert.equal(h.undo("n.md", "v5").text, "v4");
  assert.equal(h.undo("n.md", "v4").text, "v3");
  assert.equal(h.undo("n.md", "v3").text, "v2");
  assert.equal(h.undo("n.md", "v2"), null, "only the newest 3 kept");
  const big = new NoteHistory(30, 100);
  big.record("n.md", "x".repeat(40), "y".repeat(40), "Edit card");
  big.record("n.md", "y".repeat(40), "z".repeat(40), "Edit card");
  assert.equal(big.undo("n.md", "z".repeat(40)).text, "y".repeat(40));
  assert.equal(big.undo("n.md", "y".repeat(40)), null, "the oldest dropped past the text limit");
  const r = new NoteHistory();
  r.record("old.md", "a", "b", "Move card");
  r.rename("old.md", "new.md");
  assert.equal(r.peekUndo("old.md"), null);
  assert.equal(r.undo("new.md", "b").text, "a");
});

ta("history: the card writes report to the recorder with their label; an unchanged write doesn't", async () => {
  const state = { text: "### A\none\n\n### B\ntwo\n" };
  const file = { path: "rec.md" };
  const app = { vault: { process: async (_f, fn) => { state.text = fn(state.text); return state.text; } } };
  const seen = [];
  setNoteRecorder((f, before, after, label) => { if (f === file) seen.push({ before, after, label }); });
  try {
    const b = parseCards(state.text.split("\n"), 3).find((s) => s.title === "B");
    const start = state.text;
    assert.ok(await deleteSection(app, file, 3, b));
    assert.equal(seen.length, 1);
    assert.deepEqual([seen[0].label, seen[0].before, seen[0].after], ["Delete card", start, state.text]);
    await insertSection(app, file, "### C", "bottom", "three");
    assert.equal(seen[1].label, "New card");
    await processNote(app, file, "Nothing", (d) => d);
    assert.equal(seen.length, 2, "a write that changes nothing isn't a step");
  } finally {
    setNoteRecorder(null);
  }
});

t("line drags: a hidden block id or comment doesn't count toward the text a line is matched by", () => {
  const key = (s) => SectionCardsView["blockKey"](s);
  assert.equal(key("- [ ] 08:00–08:30 Garbage ^ical-abc123"), key("- [ ] 08:00–08:30 Garbage"));
  assert.equal(key("- [ ] 08:00–08:30 Garbage ^ical-abc123"), "08:00–08:30 garbage");
  assert.equal(key("text %%hidden note%% more"), key("text  more"));
});

ta("calendar: a line dropped on an empty day starts the day's card with the line in it — one write", async () => {
  const state = { text: "### 2026-10-06, Tuesday\n- [ ] keep\n- [ ] move me\n\nafter\n\n### 2026-10-08, Thursday\nthu\n", writes: 0 };
  const file = { path: "cal.md" };
  const app = { vault: { process: async (_f, fn) => { state.writes++; state.text = fn(state.text); return state.text; } } };
  const tue = parseCards(state.text.split("\n"), 3).find((s) => s.title.startsWith("2026-10-06"));
  assert.ok(await insertSectionWithBlock(app, file, "### 2026-10-07, Wednesday", "logical", undefined, tue, 1, "- [ ] move me", ""));
  assert.equal(
    state.text,
    "### 2026-10-06, Tuesday\n- [ ] keep\n\nafter\n\n### 2026-10-07, Wednesday\n- [ ] move me\n\n### 2026-10-08, Thursday\nthu\n",
  );
  assert.equal(state.writes, 1, "the card and the move are one write, so one undo step");

  // With a two-faced template the line lands on the front, above the marker.
  const wed = parseCards(state.text.split("\n"), 3).find((s) => s.title.startsWith("2026-10-07"));
  assert.ok(await insertSectionWithBlock(app, file, "### 2026-10-09, Friday", "bottom", "front note\n\n%% flip %%\nback", wed, 0, "- [ ] move me", "%% flip %%"));
  assert.ok(state.text.includes("### 2026-10-09, Friday\nfront note\n- [ ] move me\n\n%% flip %%\nback\n"), state.text);

  // The block changed since the drag: nothing happens, not even the new card.
  const before = state.text;
  const thu = parseCards(state.text.split("\n"), 3).find((s) => s.title.startsWith("2026-10-08"));
  assert.equal(await insertSectionWithBlock(app, file, "### 2026-10-10, Saturday", "bottom", undefined, thu, 0, "stale", ""), false);
  assert.equal(state.text, before);
});

t("history: view changes stack with text changes, merge only briefly, and name what changed", () => {
  const h = new NoteHistory();
  const v = (o) => JSON.stringify(o);
  h.record("n.md", "a", "b", "Move card", undefined, 1000);
  h.recordView("n.md", v({ layout: "grid" }), v({ layout: "calendar" }), "Layout change", "view:layout", 5000);
  assert.equal(h.peekUndo("n.md").kind, "view");
  assert.equal(h.peekUndo("n.md").group, undefined, "seconds apart: two actions");
  assert.equal(h.undo("n.md", v({ layout: "calendar" })).text, v({ layout: "grid" }));
  assert.equal(h.undo("n.md", "b").text, "a");
  assert.equal(h.redo("n.md", "a").text, "b");
  assert.equal(h.redo("n.md", v({ layout: "grid" })).text, v({ layout: "calendar" }));
  // A zoom stepped twice quickly is one change; a second later, another.
  const z = new NoteHistory();
  z.recordView("n.md", v({ customZoom: 1 }), v({ customZoom: 1.1 }), "Zoom change", "view:customZoom", 1000);
  z.recordView("n.md", v({ customZoom: 1.1 }), v({ customZoom: 1.2 }), "Zoom change", "view:customZoom", 1300);
  z.recordView("n.md", v({ customZoom: 1.2 }), v({ customZoom: 1.3 }), "Zoom change", "view:customZoom", 3000);
  assert.equal(z.undo("n.md", v({ customZoom: 1.3 })).text, v({ customZoom: 1.2 }));
  assert.equal(z.undo("n.md", v({ customZoom: 1.2 })).text, v({ customZoom: 1 }));
  assert.deepEqual(changedViewKeys(v({ layout: "grid", pinned: ["a"] }), v({ pinned: ["a"], layout: "grid" })), [], "key order isn't a change");
  assert.deepEqual(changedViewKeys(v({ layout: "grid", pinned: ["a"] }), v({ layout: "grid", pinned: [], colors: { x: "red" } })), ["colors", "pinned"]);
  assert.equal(viewChangeLabel(["colors", "pinned"]), "Pin change");
  assert.equal(viewChangeLabel(["layout", "headingLevel"]), "Layout change");
  assert.equal(viewChangeLabel(["tableWrap"]), "View change");
});

t("history: a text change and a view change a moment apart share a group, either way round", () => {
  const h = new NoteHistory();
  h.record("n.md", "a", "b", "Rename card", undefined, 1000);
  h.recordView("n.md", "{\"colors\":{\"A\":\"red\"}}", "{\"colors\":{\"B\":\"red\"}}", "Color change", "view:colors", 1100);
  h.record("n.md", "b", "c", "Move card", undefined, 9000);
  const [move, color] = [h.peekUndo("n.md"), null];
  assert.equal(move.group, undefined);
  h.undo("n.md", "c");
  const view = h.peekUndo("n.md");
  assert.equal(view.kind, "view");
  assert.ok(view.group !== undefined);
  h.undo("n.md", "{\"colors\":{\"B\":\"red\"}}");
  assert.equal(h.peekUndo("n.md").group, view.group, "the rename is the same action");
  h.undo("n.md", "b");
  assert.equal(h.peekRedo("n.md").group, view.group, "and they redo together");
  void color;
});
