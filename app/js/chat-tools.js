"use strict";
// chat-tools.js: The chat tools menu: quick select, persona shards and RAG packs.

// --- Chat tools list (v0.4.7e, #246, final shape ruled
// 2026-11-16; v0.6.20e, #364: one list, both form factors, and
// the Knowledge packs section; v0.6.21e, #367: the tidy bar) --
// The composer bar ends in one burger on desktop and phone
// alike, and the list it opens is the same list. Since
// v0.6.21e (#367 — "the menu exists so we can make the chat
// bar tidy") the bar itself carries NO tool buttons on any
// surface: the input and the burger are the whole bar, on
// the desktop exactly as on the phone. The three tools —
// New case, Attach, Call — live only as rows, and choosing
// a row closes the list and performs the act by invoking
// the real handlers directly (openNewCaseForm, the file
// input the Attach row opens, the call's own start path) —
// no hidden bar buttons remain anywhere as click targets.
// Below them, the Knowledge packs section lists
// the packs installed on this machine, read fresh from the
// bridge at every open: an active pack's row wears the theme's
// green, an inactive pack's row wears nothing, and clicking a
// pack row flips it through the SAME door the RAG tab's
// toggles use (/api/rag/toggle — the install registry is the
// one store; this list is a second door to it, never a second
// store). A pack flip does not close the list. The row paints
// only what the bridge confirms: after a flip the list is
// re-read, and a refusal — an unknown pack, a save the bridge
// could not make, a bridge that does not answer — is written
// ON THE ROW, the pack's state left exactly as the bridge
// holds it. While a flip is in flight the row takes no second
// flip, so a fast double-click is one flip, never a race.
// The composer mic stands in neither the bar nor this list on
// any surface: the phone never had one, and the desktop's
// retired in v0.6.20e — the Call button is the voice door, and
// the call card's own Push to talk (data-ptt='call') belongs
// to the call surface and is never touched here.
var chatToolsOpen = false;
var chatRagPacks = null;      // the list's own read of /api/rag/packs; null until the bridge answers
var chatRagLoadError = "";    // why the pack list could not be read, when it could not
var chatRagErrors = {};       // full_name -> the refusal, written on that pack's row
var chatRagBusy = {};         // full_name -> a flip in flight; the row takes no second flip until it lands
function toolsMenuHtml() {
  // The list's shells ride the composer HTML so a re-render
  // keeps the open state chatToolsOpen carries; the rows are
  // (re)built by paintToolsMenu() from the live DOM.
  return "<div id='tools-shade' style='display:" + (chatToolsOpen ? "block" : "none") + "'></div><div id='tools-menu' role='menu' aria-label='Chat tools' style='display:" + (chatToolsOpen ? "block" : "none") + "'><div id='tools-rows'></div></div>";
}
function toolsRowsHtml() {
  // v0.6.21e (#367): the rows stand on STATE, not on bar
  // buttons in the DOM — the bar carries none anymore. New
  // case rides the live bridge (as its button did); Attach
  // rides the file input that always stands in the bar;
  // Call stands while no call is live or starting (the same
  // condition its button rendered under).
  var rows = "";
  if (CONFIG.backend === "live") rows += "<button type='button' class='tools-row' data-tools-act='newcase'><span class='tools-ic'>" + caseSvg() + "</span><span class='tools-label'>New case</span></button>";
  rows += "<button type='button' class='tools-row' data-tools-act='upload'><span class='tools-ic'>" + uploadSvg() + "</span><span class='tools-label'>Attach</span></button>";
  rows += "<button type='button' class='tools-row' data-tools-act='spellbook'><span class='tools-ic'><img src='assets/spellbook-grimoire.webp' alt='' style='width:20px;height:20px;border-radius:4px;display:block'></span><span class='tools-label'>Spellbook</span></button>";
  if (!call && !callStarting) rows += "<button type='button' class='tools-row' data-tools-act='call'><span class='tools-ic'>" + phoneSvg() + "</span><span class='tools-label'>Call</span></button>";
  rows += quickSelectHtml();
  return rows;
}
function toolsAct(act) {
  // v0.6.21e (#367): a tool row performs its act by invoking
  // the real handler directly — the #241 form's opener, the
  // file input itself (its change handler does the rest,
  // exactly as the retired bar button's forward did), and
  // the call's own start path, block-reason and all. There
  // is no button left to click; these ARE the handlers.
  closeChatTools();
  if (act === "newcase") { openNewCaseForm(); return; }
  if (act === "upload") { var fi = document.getElementById("chat-file"); if (fi) fi.click(); return; }
  if (act === "spellbook") { openSpellbook(); return; }
  if (act === "call") {
    var why = callBlockReason();
    if (why) { voiceMsg = why; render(); return; }
    warmVoice();
    startCall();
    render();
  }
}
/* Chapter 0.9 Build C (slate section 3.8): the quick selection
   menu reshaped — Personas and RAG are DROPDOWNS now, two
   compact controls however large the library grows. Before
   this build the menu listed every knowledge pack as its own
   row under a "Knowledge packs" section (ragRowsHtml, retired
   below) and carried no persona control at all. The Personas
   dropdown: *No shard* first, then the installed shards in
   Deck order, the active one marked, each entry carrying its
   color (the select itself wears the active shard's color).
   Picking a persona is the SAME switch-gated apply the Deck
   uses (/api/shards/apply) — flip, store, reload agree, and a
   refusal is written on the menu, never a lighter side path.
   The RAG dropdown lists the packs the same way; choosing one
   flips it through the same /api/rag/toggle door the RAG tab
   uses. */
var chatShards = null;         // the menu's own read of /api/shards
var chatShardError = "";       // a refusal, written on the menu
var chatShardBusy = false;     // an apply in flight; no second flip
function quickSelectHtml() {
  var h = "<div class='tools-sect'>Personas</div>";
  if (CONFIG.backend !== "live") h += "<div class='tools-rag-line'>Personas ride the live bridge.</div>";
  else if (!chatShards) h += "<div class='tools-rag-line'>Reading the shards on this machine…</div>";
  else {
    var act = chatShards.active;
    var actRow = (chatShards.shards || []).filter(function (s) { return s.slug === act; })[0];
    h += "<div class='tools-quick'><select id='tools-persona-sel' aria-label='Persona shard — quick selection' style='width:100%;" + (actRow ? "border-color:" + esc(actRow.colorHex || "#8B5CF6") + ";color:" + esc(actRow.colorHex || "#8B5CF6") : "") + "'" + (chatShardBusy ? " disabled" : "") + ">"
      + "<option value=''" + (!act ? " selected" : "") + ">No shard</option>"
      + (chatShards.shards || []).map(function (s) { return "<option value='" + esc(s.slug) + "'" + (s.slug === act ? " selected" : "") + ">" + (s.slug === act ? "● " : "") + esc(s.name) + " — " + esc(s.color || "") + "</option>"; }).join("")
      + "</select>" + (chatShardError ? "<div class='tools-rag-note' style='color:var(--red)'>" + esc(chatShardError) + "</div>" : "") + "</div>";
  }
  h += "<div class='tools-sect'>Knowledge packs</div>";
  if (CONFIG.backend !== "live") return h + "<div class='tools-rag-line'>Knowledge packs ride the live bridge.</div>";
  if (chatRagLoadError) return h + "<div class='tools-rag-line'>" + esc(chatRagLoadError) + "</div>";
  if (!chatRagPacks) return h + "<div class='tools-rag-line'>Reading the packs on this machine…</div>";
  if (!chatRagPacks.length) return h + "<div class='tools-rag-line'>No knowledge packs installed on this machine.</div>";
  h += "<div class='tools-quick'><select id='tools-rag-sel' aria-label='Knowledge packs — quick selection' style='width:100%'>"
    + "<option value=''>Packs — pick one to flip it on or off</option>"
    + chatRagPacks.map(function (p) { var full = p.fullName || ""; var err = chatRagErrors[full]; return "<option value='" + esc(full) + "'>" + (p.active ? "● " : "○ ") + esc(p.name || full) + " — " + (p.active ? "On" : "Off") + (err ? " — " + esc(err) : "") + "</option>"; }).join("")
    + "</select></div>";
  return h;
}
function refreshMenuShards() {
  if (CONFIG.backend !== "live") return;
  fetch("/api/shards").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) {
    chatShards = j; if (chatToolsOpen) paintToolsMenu();
  }).catch(function () { if (chatToolsOpen) paintToolsMenu(); });
}
function applyMenuShard(slug) {
  if (chatShardBusy) return;
  chatShardBusy = true; chatShardError = "";
  if (chatToolsOpen) paintToolsMenu();
  fetch("/api/shards/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: slug || null }) })
    .then(gateGuard).then(function (r) { return r.json(); })
    .then(function (j) {
      chatShardBusy = false;
      if (j && j.ok) { chatShards = null; refreshMenuShards(); }
      else { chatShardError = (j && j.error) || "The bridge refused that switch."; if (chatToolsOpen) paintToolsMenu(); }
    })
    .catch(function () { chatShardBusy = false; chatShardError = "The bridge did not answer — the active shard is unchanged."; if (chatToolsOpen) paintToolsMenu(); });
}
function ragRowsHtml() {
  var h = "<div class='tools-sect'>Knowledge packs</div>";
  if (CONFIG.backend !== "live") return h + "<div class='tools-rag-line'>Knowledge packs ride the live bridge.</div>";
  if (chatRagLoadError) return h + "<div class='tools-rag-line'>" + esc(chatRagLoadError) + "</div>";
  if (!chatRagPacks) return h + "<div class='tools-rag-line'>Reading the packs on this machine…</div>";
  if (!chatRagPacks.length) return h + "<div class='tools-rag-line'>No knowledge packs installed on this machine.</div>";
  chatRagPacks.forEach(function (p) {
    var full = p.fullName || "";
    var err = chatRagErrors[full];
    h += "<button type='button' class='tools-row tools-rag-row" + (p.active ? " on" : "") + (chatRagBusy[full] ? " busy" : "") + "' data-rag-full='" + esc(full) + "' aria-pressed='" + (p.active ? "true" : "false") + "' title='" + (p.active ? "Active — this pack feeds her answers. Click to deactivate." : "Inactive — click to activate.") + "'><span class='tools-rag-main'><span class='tools-rag-name'>" + esc(p.name || full) + "</span>" + (err ? "<span class='tools-rag-note'>" + esc(err) + "</span>" : "") + "</span><span class='tools-rag-state'>" + (p.active ? "On" : "Off") + "</span></button>";
  });
  return h;
}
function refreshMenuRagPacks() {
  if (CONFIG.backend !== "live") return;
  fetch("/api/rag/packs").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) {
    chatRagPacks = (j && j.packs) || [];
    chatRagLoadError = "";
    if (chatToolsOpen) paintToolsMenu();
  }).catch(function () {
    chatRagLoadError = "The pack list could not be read — the bridge did not answer.";
    if (chatToolsOpen) paintToolsMenu();
  });
}
function toggleMenuRagPack(full) {
  if (!full || chatRagBusy[full] || !chatRagPacks) return;
  var pack = null;
  chatRagPacks.forEach(function (p) { if ((p.fullName || "") === full) pack = p; });
  if (!pack) return;
  var want = !pack.active;
  chatRagBusy[full] = true;
  delete chatRagErrors[full];
  if (chatToolsOpen) paintToolsMenu();
  fetch("/api/rag/toggle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ full_name: full, active: want }) })
    .then(gateGuard).then(function (r) { return r.json(); })
    .then(function (j) {
      delete chatRagBusy[full];
      if (j && j.ok) refreshMenuRagPacks();
      else { chatRagErrors[full] = (j && j.error) || "The bridge refused that flip."; if (chatToolsOpen) paintToolsMenu(); }
    })
    .catch(function () {
      delete chatRagBusy[full];
      chatRagErrors[full] = "The bridge did not answer — the pack's state is unchanged.";
      if (chatToolsOpen) paintToolsMenu();
    });
}
function paintToolsMenu() {
  var holder = document.getElementById("tools-rows");
  if (!holder) return;
  holder.innerHTML = toolsRowsHtml();
  holder.querySelectorAll("[data-tools-act]").forEach(function (row) {
    row.onclick = function () { toolsAct(row.getAttribute("data-tools-act")); };
  });
  holder.querySelectorAll("[data-rag-full]").forEach(function (row) {
    row.onclick = function () { toggleMenuRagPack(row.getAttribute("data-rag-full")); };
  });
  var ps = holder.querySelector("#tools-persona-sel");
  if (ps) ps.onchange = function () { applyMenuShard(ps.value); };
  var rs = holder.querySelector("#tools-rag-sel");
  if (rs) rs.onchange = function () { if (rs.value) toggleMenuRagPack(rs.value); };
}
function openChatTools() {
  chatToolsOpen = true;
  refreshMenuRagPacks();
  refreshMenuShards();
  paintToolsMenu();
  var shade = document.getElementById("tools-shade");
  var menu = document.getElementById("tools-menu");
  if (shade) shade.style.display = "block";
  if (menu) menu.style.display = "block";
  var btn = document.getElementById("chat-tools");
  if (btn) btn.setAttribute("aria-expanded", "true");
}
function closeChatTools() {
  chatToolsOpen = false;
  var shade = document.getElementById("tools-shade");
  var menu = document.getElementById("tools-menu");
  if (shade) shade.style.display = "none";
  if (menu) menu.style.display = "none";
  var btn = document.getElementById("chat-tools");
  if (btn) btn.setAttribute("aria-expanded", "false");
}
function ensureToolsEsc() {
  if (document._toolsEscBound) return;
  document._toolsEscBound = true;
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && chatToolsOpen) closeChatTools(); });
}
