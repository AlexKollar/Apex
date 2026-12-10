"use strict";
// chats.js: Studio and workflow state, the greeting, and chats: seeding, local
// persistence and the server-side chat store.

var studioFocus = false;     // studio focus mode (Build 13, #146 — the Vault's #135 idiom; replaces the retired editor fullscreen)
var studioPane = "code";     // phone pane state (Build 13, #146): code | test — Face is the collapsible strip, not a pane
var studioFaceOpen = false;  // phone face-strip expanded state (Build 13, #146)
var studioRunOut = "";       // last phone Run result, shown in the Test pane (Build 13, #146)
var studioWrap = false;      // studio editor word wrap
var studioZoom = (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ? 16 : 12.5; // studio editor font size (px); touch starts at 16 so focusing the editor never triggers the browser's focus zoom
var studioExtras = [];       // studio editor extra caret offsets (multi-cursor)
var studioPal = false;       // studio command palette open
var studioPalQuery = "";
var studioFindAll = "";      // find-across-files query
var studioFindAllResults = null;
var chipExp = {};            // folder chip file -> export result {file, files} | {error}
var studioSaveTimer = null;  // autosave debounce
var studioRename = null;     // file path being renamed in the studio file list
var studioRenameText = "";
var STUDIO_COMMANDS = [
  ["save", "Save / forge the chip"], ["foldall", "Fold all blocks"], ["unfoldall", "Unfold all blocks"],
  ["duplicate", "Duplicate line"], ["moveup", "Move line up"], ["movedown", "Move line down"],
  ["comment", "Toggle comment"], ["goto", "Go to line…"], ["find", "Find in this file"],
  ["findall", "Find in all files"], ["wrap", "Toggle word wrap"], ["zoomin", "Zoom in"],
  ["zoomout", "Zoom out"], ["focus", "Toggle focus mode"], ["clearcursors", "Clear extra cursors"]
];
var STUDIO_SNIPPETS = {
  run: "def run(arguments=None):\n  navi_instance = navi_internal.navi_instance\n  \n",
  import: "import navi_internal\n",
  header: "command: str = \"\"\nuse: str = \"\"\n",
  print: "navi_instance.print_message(\"\")",
  llm: "navi_instance.llm_chat(\"\")",
  user: "navi_instance.get_user()"
};
var studioMsg = "";
var studioFind = "";         // find-bar query in the studio editor
var wfData = null;           // live: last /api/workflows answer {workflows, chips}
var wfRuns = {};             // live: workflow id -> last run result
var wfDraftSteps = [];       // live: builder chain (chip files)
var mockWorkflows = [];      // mock: workflows in localStorage
var mockWfRuns = {};         // mock: workflow id -> last run result
var mockWfSteps = [];        // mock: builder chain (CHIP_DEFS ids)
try { mockWorkflows = JSON.parse(localStorage.getItem("navi.workflows") || "[]"); } catch (e) {}
function persistWorkflows() { try { localStorage.setItem("navi.workflows", JSON.stringify(mockWorkflows)); } catch (e) {} }
// The seeded greeting's fixed body — everything after its
// Hello_<name>() opening. The opening carries the name the operator
// selected in Settings (opName(), defaulting to Operator): the name
// on the UI is the operator's own choice, never the retired
// Hello_Name() placeholder.
var GREETING_TAIL = "() — hey, I'm Navi. I live on this machine and I work through it for real: ask me to look at a directory and I'll run the command instead of guessing. The tabs on the left are everything I can do — chips, memory, your documents, the shell. What are we getting into?";
function seedGreetingText() { return "Hello_" + opName() + GREETING_TAIL; }
// Re-renders the main session's seeded greeting from the current
// selection. A stored opening message counts as the untouched seed
// when it is the template rendered under any name — the operator
// cannot edit messages, so that form is the seed and only the seed;
// anything else is history and stays exactly as it was.
function refreshSeedGreeting() {
  var c = chats && chats[0];
  var first = c && c.messages && c.messages[0];
  if (!first || first.who !== "NAVI" || typeof first.text !== "string") return;
  if (first.text.indexOf("Hello_") !== 0) return;
  if (first.text.slice(-GREETING_TAIL.length) !== GREETING_TAIL) return;
  var want = seedGreetingText();
  if (first.text !== want) { first.text = want; persist(); }
}
function seedChats() {
  chats = [{ id: 1, title: "Main session", messages: [{ who: "NAVI", text: seedGreetingText(), exec: null }] }];
  activeChatId = 1;
  messages = chats[0].messages;
}
try {
  var savedChats = JSON.parse(localStorage.getItem("navi.chats") || "null");
  if (savedChats && savedChats.length) { chats = savedChats; activeChatId = Number(localStorage.getItem("navi.activeChat") || savedChats[0].id); }
  memory = JSON.parse(localStorage.getItem("navi.memory") || "[]");
  docs = JSON.parse(localStorage.getItem("navi.docs") || "null") || [];
} catch (e) {}
// Memory entries (build .81, issue #72): an entry is an object
// now — {t: the fact, o: how it got there: manual / trigger /
// autonomous / correction} — so the two Settings files (Operator
// for manual / trigger, Persona for the rest) can say where each
// entry came from and a chat receipt's Undo can find its entry.
// Entries saved by earlier builds are plain strings; they
// normalize to "manual" on load, which is exactly what they were.
memory = (memory || []).map(function (m) {
  if (typeof m === "string") return { t: m, o: "manual" };
  return { t: String((m && m.t) || ""), o: (m && m.o) || "manual" };
}).filter(function (m) { return !!m.t; });
// Ask-first memory proposals wait here (and mirror onto their
// chat receipts) until the operator approves or dismisses them.
var memoryProposals = [];
try { memoryProposals = JSON.parse(localStorage.getItem("navi.memoryProposals") || "[]"); } catch (e) { memoryProposals = []; }
function persistMemoryProposals() { try { localStorage.setItem("navi.memoryProposals", JSON.stringify(memoryProposals)); } catch (e) {} }
if (!chats) seedChats();
(function () {
  var act = chats.filter(function (c) { return c.id === activeChatId; })[0] || chats[0];
  activeChatId = act.id; messages = act.messages;
})();
/* ------------- Server-chats state (declared early, #182) ------------- */
// v0.4.6e (#182): these three lived BELOW the startup block
// that follows — in the "Server-side chats" section, some 40
// lines after the refreshSeedGreeting() call below. var hoists
// the NAME, not the assignment: on any load where the stored
// greeting re-rendered (or the retired seed docs were stripped),
// refreshSeedGreeting → persist → stampChatActivity reached
// chatStampSeen while it was still undefined and the whole
// script died on the TypeError — the dashboard blank on every
// reload after the first visit, exactly as field-reported.
// The state now stands above every call that can reach it.
var chatsServerReady = false;  // the store has answered once
var chatsSyncTimer = null;
var chatStampSeen = {};        // chat id -> last seen message count

// A greeting persisted by an earlier build — under the retired
// Hello_Name() placeholder or a previously selected name — is still
// the untouched seed, so it re-renders under the current selection
// on load; the Settings save does the same the moment it lands.
refreshSeedGreeting();
// The two sample documents earlier builds seeded into the RAG
// index are retired: the operator asked for them out, and the
// index now holds only knowledge packs he installs or forges (the
// RAG tab). Strip exact copies of the old seeds — title AND body,
// so a document he added or edited himself never matches — from
// installs that already persisted them, and save the cleaned list
// so they stay gone.
(function () {
  var SEEDS = [
    { title: "incident-playbook.txt", body: "Incident playbook: isolate the host, snapshot memory, pull authentication logs for the last 24 hours, check scheduled tasks and persistence mechanisms." },
    { title: "threat-summary.txt", body: "Threat summary: phishing is the top initial-access vector. Credential reuse is second. Patch latency on edge devices is third." }
  ];
  var kept = docs.filter(function (d) { return !SEEDS.some(function (s) { return d.title === s.title && d.body === s.body; }); });
  if (kept.length !== docs.length) { docs = kept; persist(); }
})();
function activeChat() { return chats.filter(function (c) { return String(c.id) === String(activeChatId); })[0] || chats[0]; }
function persist() {
  stampChatActivity();
  try {
    localStorage.setItem("navi.memory", JSON.stringify(memory));
    localStorage.setItem("navi.docs", JSON.stringify(docs));
    localStorage.setItem("navi.chats", JSON.stringify(chats));
    localStorage.setItem("navi.activeChat", String(activeChatId));
  } catch (e) {}
  // Build 12 (#139): the localStorage copy is a cache now — the
  // store of record is the bridge's, and every persist writes
  // through to it (debounced; a no-op until the store answers).
  chatsWriteThrough();
  // v0.5.1e (#256): the seat writes through the same way — her
  // memory entries, the operator's name, picture and badge are
  // the bridge's record, and a change (or a forget) rides up on
  // the persist that made it, not on the next session's note.
  seatWriteThrough();
}

/* ---------------- Server-side chats (Build 12, #139) ---------------- */
// The store of record for chats now lives on the bridge, in plain
// files under config/chats/ — the window hydrates from it on load,
// writes through on every persist, and keeps localStorage as a
// cache and an offline fallback only. Any door into the same
// install (this window, a DHD session, another browser) therefore
// opens the same threads. Uploads follow chats: their index rides
// in the same sync payload.
function stampChatActivity() {
  // #182: belt and braces — the declarations stand above the
  // startup block now, but this function is on persist()'s
  // path and persist() is called from all over the file; an
  // uninitialized map must never be able to kill the page
  // again, whatever order future edits leave behind.
  if (typeof chatStampSeen === "undefined" || !chatStampSeen) chatStampSeen = {};
  chats.forEach(function (c) {
    var n = (c.messages || []).length;
    if (chatStampSeen[c.id] !== undefined && chatStampSeen[c.id] !== n) c.updatedAt = Date.now();
    chatStampSeen[c.id] = n;
    if (!c.createdAt) c.createdAt = c.updatedAt || Date.now();
    if (!c.updatedAt) c.updatedAt = c.createdAt;
  });
}
function chatsSyncPayload() {
  return { chats: chats, uploads: uploads };
}
function chatsWriteThroughNow() {
  if (CONFIG.backend !== "live" || !chatsServerReady) return;
  // v0.7.10e (#435): the response is read now — a convergence
  // event (a diverged copy parked, a record kept over an
  // omission) leaves its scar on the Chats pane, in the
  // affected seat, until a clean write-through clears it.
  fetch("/api/chats/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(chatsSyncPayload()) }).then(function (r) { return r.json(); }).then(function (j) {
    var scar = (j && j.scar && j.scar.length) ? j.scar.join(" ") : "";
    if (scar !== chatsScarMsg) { chatsScarMsg = scar; render(); }
  }).catch(function () {});
}
function chatsWriteThrough() {
  if (CONFIG.backend !== "live" || !chatsServerReady) return;
  if (chatsSyncTimer) clearTimeout(chatsSyncTimer);
  chatsSyncTimer = setTimeout(function () { chatsSyncTimer = null; chatsWriteThroughNow(); }, 350);
}
// v0.7.0e (#380, #381): live surface convergence. Hydration
// alone left an already-open surface (the app window, a DHD
// session — the same page at two doors) displaying whatever it
// loaded with: a /cls landed at the store and the store's door
// enforced it, yet the other surface kept showing the logs
// (#380); her reply, generated after that surface opened, never
// arrived there at all, while the operator's turn "arrived" by
// the accident of his opening the surface after asking (#381).
// The store is of record and its door enforces clear epochs
// and tombstones, so re-reading and adopting its set can never
// resurrect a cleared thread — convergence is safe by the
// door's law, and the adoption path below is shared by the
// load-time hydrate and every converge tick.
var chatsConvergeFailing = false;  // a failure streak is named once
var chatsStaleNote = "";
var CHATS_STALE_NOTE = "This surface couldn't reach the store \u2014 showing the last known copy; a clear or reply elsewhere may not show here yet.";
function chatsStaleNoteApply() { var n = document.getElementById("hist-note"); if (n) n.textContent = chatsStaleNote || ""; }
function adoptChatsPayload(j, keepActiveInFlight) {
  // Adopt the store's set wholesale; returns true when the
  // visible set changed. keepActiveInFlight defers the ACTIVE
  // chat's adoption (the local in-flight copy stands) while a
  // generation is running — the next tick settles it. A chat
  // held locally but absent from the store was cleared or
  // deleted at another door and is dropped with the set —
  // except the deferred active chat, which is carried over.
  var before = JSON.stringify(chats || []) + "|" + String(activeChatId);
  var incoming = j.chats.map(function (c) {
    var n = Number(c.id);
    if (!isNaN(n) && String(n) === String(c.id)) c.id = n;
    return c;
  });
  if (keepActiveInFlight && chats) {
    var localActive = chats.filter(function (c) { return String(c.id) === String(activeChatId); })[0];
    if (localActive) {
      var idx = -1;
      incoming.forEach(function (c, i) { if (String(c.id) === String(activeChatId)) idx = i; });
      if (idx >= 0) incoming[idx] = localActive; else incoming.push(localActive);
    }
  }
  chats = incoming;
  if (Array.isArray(j.uploads)) uploads = j.uploads;
  var act = chats.filter(function (c) { return c.id === activeChatId; })[0] || chats[0];
  if (act) { activeChatId = act.id; messages = act.messages; }
  return (JSON.stringify(chats || []) + "|" + String(activeChatId)) !== before;
}
function hydrateChatsFromServer() {
  if (CONFIG.backend !== "live") return;
  fetch("/api/chats").then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !Array.isArray(j.chats)) return;
    chatsServerReady = true;
    if (j.chats.length) {
      adoptChatsPayload(j, false);
      stampChatActivity();
      persist();
      if (view === "Chat") render();
    } else {
      // An empty store: whatever this browser already holds (the
      // one-time migration from the localStorage years) becomes
      // the store's seed — imported, never discarded.
      chatsWriteThroughNow();
    }
  }).catch(function () {});
}
function chatsLiveConverge() {
  // One re-read of the store, adopting its set (see above).
  // Live backend only, and only once the store has answered
  // (chatsServerReady). A pending write-through skips the tick
  // wholesale — adopting our own half-landed state back would
  // fight the write that is carrying it.
  if (CONFIG.backend !== "live" || !chatsServerReady) return;
  if (chatsSyncTimer) return;
  if (typeof document !== "undefined" && document.hidden) return;
  fetch("/api/chats").then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !Array.isArray(j.chats)) throw new Error("bad payload");
    chatsConvergeFailing = false;
    chatsStaleNote = "";
    if (!j.chats.length) { chatsStaleNoteApply(); return; }
    var changed = adoptChatsPayload(j, !!naviThinking);
    try { localStorage.setItem("navi.chats", JSON.stringify(chats)); localStorage.setItem("navi.activeChat", String(activeChatId)); } catch (e) {}
    if (changed && view === "Chat") render(); else chatsStaleNoteApply();
  }).catch(function () {
    // v0.7.0e (#381): a surface that cannot reach the store
    // says so — named once per failure streak in the hint
    // row's #hist-note, never a modal, never silent. The next
    // successful converge clears it.
    if (!chatsConvergeFailing) {
      chatsConvergeFailing = true;
      chatsStaleNote = CHATS_STALE_NOTE;
      if (view === "Chat") render(); else chatsStaleNoteApply();
    }
  });
}
window.addEventListener("focus", chatsLiveConverge);
document.addEventListener("visibilitychange", function () { if (!document.hidden) chatsLiveConverge(); });
setInterval(chatsLiveConverge, 20000);
