"use strict";
// chats.js: Studio and workflow state, chats, server-side chats, account sync.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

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
function activeChat() { return chats.filter(function (c) { return c.id === activeChatId; })[0] || chats[0]; }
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
}

/* ---------------- Server-side chats (Build 12, #139) ---------------- */
// The store of record for chats now lives on the bridge, in plain
// files under config/chats/ — the window hydrates from it on load,
// writes through on every persist, and keeps localStorage as a
// cache and an offline fallback only. Any door into the same
// install (this window, a DHD session, another browser) therefore
// opens the same threads. Uploads follow chats: their index rides
// in the same sync payload.
var chatsServerReady = false;  // the store has answered once
var chatsSyncTimer = null;
var chatStampSeen = {};        // chat id -> last seen message count
function stampChatActivity() {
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
  fetch("/api/chats/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(chatsSyncPayload()) }).catch(function () {});
}
function chatsWriteThrough() {
  if (CONFIG.backend !== "live" || !chatsServerReady) return;
  if (chatsSyncTimer) clearTimeout(chatsSyncTimer);
  chatsSyncTimer = setTimeout(function () { chatsSyncTimer = null; chatsWriteThroughNow(); }, 350);
}
function hydrateChatsFromServer() {
  if (CONFIG.backend !== "live") return;
  fetch("/api/chats").then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !Array.isArray(j.chats)) return;
    chatsServerReady = true;
    if (j.chats.length) {
      chats = j.chats.map(function (c) {
        var n = Number(c.id);
        if (!isNaN(n) && String(n) === String(c.id)) c.id = n;
        return c;
      });
      if (Array.isArray(j.uploads)) uploads = j.uploads;
      var act = chats.filter(function (c) { return c.id === activeChatId; })[0] || chats[0];
      activeChatId = act.id; messages = act.messages;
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

/* ------------- Account sync via the Operator Badge (#136) ------------- */
// The Badge is a pointer and a trigger, never an authenticator:
// slotting it asks the bridge to pull the latest GitHub backup and
// lay the per-item preview on a live operation card in Chat. The
// GitHub sign-in is the only key; signed out, the flow stops at
// its first step and fetches nothing. Nothing is applied until
// the operator confirms on the card.
function adoptDashboardSlice(d) {
  if (!d) return;
  if (typeof d.operatorName === "string") CONFIG.operatorName = d.operatorName;
  if (["dark", "light", "contrast", "nord", "terminal", "glass", "nocturne", "abyss", "casefile", "bloodmoon", "phosphor"].indexOf(d.theme) !== -1) CONFIG.theme = d.theme;
  if (d.motion === "potato" || d.motion === "full") CONFIG.motion = d.motion;
  if ([1, 1.1, 1.25, 1.5].indexOf(Number(d.uiScale)) !== -1) CONFIG.uiScale = Number(d.uiScale);
  if (typeof d.operatorPicture === "string" && /^data:image\//.test(d.operatorPicture) && d.operatorPicture.length <= 420000) CONFIG.operatorPicture = d.operatorPicture;
  if (typeof d.operatorBadge === "string" && /^data:image\//.test(d.operatorBadge) && d.operatorBadge.length <= 420000) CONFIG.operatorBadge = d.operatorBadge;
  saveCfg(); applyTheme(); applyMotion(); applyUiScale(); refreshSeedGreeting();
}
// The badge slot intake (Build 13, issues #150 + #136): ONE
// implementation shared by both Settings rooms — the Operator
// card's slot and the GitHub Account sync card's slot read a
// badge picture file, parse its navi-badge payload, and set
// the SAME single badge state (CONFIG.operatorBadge) the
// account sync consumes. Anything that is not an operator
// badge is refused in plain words, and the badge held on this
// machine — if any — is left exactly as it was.
function badgeSlotFile(file, done) {
  if (!file) { done(false, ""); return; }
  var rd = new FileReader();
  rd.onload = function () {
    var url = String(rd.result || "");
    var payload = badgeParse(url);
    if (!payload) { done(false, "That file is not an Operator Badge — no navi-badge payload with kind \"operator-badge\" inside it. The badge held on this machine is untouched."); return; }
    if (url.length > 420000) { done(false, "That badge picture is too large to keep — the badge state caps at the size a settings backup carries. The badge held on this machine is untouched."); return; }
    CONFIG.operatorBadge = url;
    saveCfg();
    done(true, "Badge slotted — it says " + (payload.name || "(no name)") + (payload.node ? ", minted on node " + payload.node : "") + ". This machine holds one badge state, and the account sync uses this same badge.");
  };
  rd.onerror = function () { done(false, "That file could not be read — the badge held on this machine is untouched."); };
  rd.readAsDataURL(file);
}
function ghBadgeSync() {
  if (CONFIG.backend !== "live") { ghSetMsg("Account sync runs against the live bridge — mock mode simulates backups themselves, not the pull.", false); render(); return; }
  if (!githubState || !githubState.signedIn) { ghSetMsg("Sign in first — the badge points, but the GitHub sign-in is the only key. Nothing was fetched.", true); render(); return; }
  if (badgeSyncBusy) return;
  badgeSyncBusy = true;
  // Build 13 (#136, the field round): the pull's progress and
  // verdict live on the operation card in Chat, so pressing
  // the button goes there AT PRESS TIME — Settings never sits
  // spinning on a fetch whose answer lands in another room.
  // The start carries a 45-second timeout: a bridge that does
  // not answer in time fails in plain words in both rooms and
  // frees the button (the bridge may still finish its pull;
  // if its card lands, it is live in Chat, and nothing ever
  // applies without a confirm on the card).
  ghSetMsg("Pulling the latest backup — its preview and its confirm live on the sync card in Chat.", false);
  goView("Chat");
  var ctl = (typeof AbortController !== "undefined") ? new AbortController() : null;
  var timer = ctl ? setTimeout(function () { ctl.abort(); }, 45000) : null;
  fetch("/api/github/badge-sync/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dashboard: ghDashboardSlice() }), signal: ctl ? ctl.signal : undefined })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (timer) clearTimeout(timer);
      badgeSyncBusy = false;
      var intro = j && j.ok
        ? "Your badge pointed the way and the sign-in did the unlocking — the latest backup's preview is on the card below. Nothing lands until you confirm it there; a thread both machines moved on will arrive whole, as a dated sibling, never merged away."
        : "The badge sync stopped at its first step — the card below has the reason, in plain words.";
      ghSetMsg(j && j.ok ? "The latest backup's preview is on the sync card in Chat — nothing lands until you confirm there." : "The badge sync stopped at its first step — the card in Chat has the reason, in plain words.", !(j && j.ok));
      messages.push({ who: "NAVI", text: intro, exec: null, operation: (j && j.operation) || null });
      persist();
      if (view === "Chat") render();
      if (j && j.operationId) watchOperation(j.operationId);
    })
    .catch(function (err) {
      if (timer) clearTimeout(timer);
      badgeSyncBusy = false;
      var why = (err && err.name === "AbortError")
        ? "The badge sync didn't answer within 45 seconds — the bridge may still be pulling the backup, and if its card lands in Chat it is live there; nothing applies without your confirm. The same note is in Settings, and the button is free to try again."
        : "The bridge didn't answer — the sync never started.";
      ghSetMsg(why, true);
      messages.push({ who: "NAVI", text: why, exec: null, operation: null });
      persist();
      if (view === "Chat") render();
    });
}
