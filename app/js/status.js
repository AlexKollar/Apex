"use strict";
// status.js: The status column and the chats panel.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

// Issue #17 — the first-launch race: the Chat view reads
// llama.status as it renders (a stopped model renders the
// CLI-only state), but a status change learned by the poll
// used to repaint only the status column, so an open Chat
// stayed in whichever state it first painted with until the
// operator left the view and came back. On a transition —
// either direction — an open Chat re-renders once, so it
// heals the moment the model arrives and degrades honestly
// if the model drops. The composer's half-typed line and its
// focus are carried across by hand: render() rebuilds the
// input, and a poll must never eat what the operator is
// typing. (The placeholder follows on its own —
// chatPlaceholder() reads the same status, so the fresh
// render words it right.) Returns whether it re-rendered.
function llamaTransitionHeal(prevStatus) {
  if (prevStatus === llama.status || view !== "Chat" || naviThinking || (call && callState === "thinking")) return false;
  var before = document.getElementById("chat-in");
  var typed = before ? before.value : "";
  var focused = !!before && document.activeElement === before;
  render();
  var after = document.getElementById("chat-in");
  if (after && typed) {
    after.value = typed;
    if (focused) { after.focus(); try { after.setSelectionRange(typed.length, typed.length); } catch (e) {} }
  }
  return true;
}
function serversSummaryDots() {
  // The collapsed Servers header still reports honestly (build
  // .79): one dot per row, colored exactly as that row's own dot
  // is colored below - collapsing the group never hides a problem.
  var ps = publicState || CONFIG.publicServer || { enabled: false, activePublic: false, pending: false };
  var nodeLive = !!ps.activePublic && (CONFIG.backend !== "live" || publicReportLive);
  var nodeDot = ps.pending ? "var(--warn)" : nodeLive ? "var(--ok)" : "var(--dim)";
  var d = dhdViewState();
  var dhdDot = d.status === "healthy" ? "var(--ok)" : (d.status === "degraded" || d.status === "starting") ? "var(--warn)" : "var(--dim)";
  var llamaDot = llama.status === "running" ? "var(--ok)" : "var(--dim)";
  var meshDot = meshDotColor(meshViewState());
  function dot(c) { return "<span class='dot' style='background:" + c + ";margin-left:6px'></span>"; }
  return dot(llamaDot) + dot(nodeDot) + dot(meshDot) + dot(dhdDot);
}
function wireStatusTabs(root) {
  if (!root) return;
  root.querySelectorAll("[data-statustab]").forEach(function (t) {
    t.onclick = function () { statusPaneTab = t.getAttribute("data-statustab"); render(); };
    t.onkeydown = function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      statusPaneTab = statusPaneTab === "status" ? "chats" : "status";
      render();
      var nt = document.getElementById("status-tab-" + statusPaneTab);
      if (nt) nt.focus();
    };
  });
}
// Choosing a conversation lands the operator ON it (Build 6,
// #108): the Chat view opens on the chosen thread, and on
// mobile the dock closes so the thread is what they land on —
// whichever view they were in when they picked it.
function landOnChat() { dockOpen = false; view = "Chat"; render(); }
// Build 3 (#177): chat deletion is a confirmed act that goes
// through the server — /api/chats/delete existed since the store
// moved server-side, but no control ever called it; the pane's
// old Delete only filtered the local array and let the write-
// through figure it out, with no confirm at all. Armed state and
// the last refusal live here; ids compare as STRINGS throughout
// (server-era ids are strings — the old Number() coercion turned
// them into NaN and silently deleted nothing).
var chatDeleteArmId = null;
var chatDeleteError = "";
function wireChatsPanel(root) {
  if (!root) return;
  root.querySelectorAll("[data-switch]").forEach(function (b) { b.onclick = function () { var id = Number(b.getAttribute("data-switch")); var c = chats.filter(function (x) { return x.id === id; })[0]; if (!c) return; activeChatId = c.id; messages = c.messages; persist(); landOnChat(); }; });
  root.querySelectorAll("[data-delchat]").forEach(function (b) { b.onclick = function () { chatDeleteArmId = b.getAttribute("data-delchat"); chatDeleteError = ""; render(); }; });
  root.querySelectorAll("[data-delchat-no]").forEach(function (b) { b.onclick = function () { chatDeleteArmId = null; chatDeleteError = ""; render(); }; });
  root.querySelectorAll("[data-delchat-yes]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-delchat-yes");
    var finish = function () {
      chats = chats.filter(function (x) { return String(x.id) !== String(id); });
      if (!chats.length) seedChats();
      if (!chats.some(function (x) { return String(x.id) === String(activeChatId); })) { activeChatId = chats[0].id; messages = chats[0].messages; }
      chatDeleteArmId = null; chatDeleteError = "";
      persist(); render();
    };
    if (CONFIG.backend === "live") {
      fetch("/api/chats/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) }).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.ok === false) { chatDeleteError = j.error || "The bridge refused that delete."; render(); return; }
        finish();
      }).catch(function () { chatDeleteError = "Couldn't reach the bridge — the chat is untouched."; render(); });
    } else { finish(); }
  }; });
  var newBtn = root.querySelector("#chat-new");
  if (newBtn) newBtn.onclick = function () { var t = root.querySelector("#chat-title"); var title = t && t.value.trim() ? t.value.trim() : "Chat " + (chats.length + 1); var c = { id: Date.now(), title: title, messages: [] }; chats.push(c); activeChatId = c.id; messages = c.messages; persist(); landOnChat(); };
  root.querySelectorAll("[data-delupload]").forEach(function (b) { b.onclick = function () { uploads.splice(Number(b.getAttribute("data-delupload")), 1); persistUploads(); render(); }; });
}

function chatsPanelHtml() {
  // The Chats pane (0.1.9e Build 6, issues #107/#108): what the
  // retired Memory view held for conversations — the saved chats
  // (switch, new, delete) and the Uploaded files section — as
  // the status pane's second tab. Same data, same storage keys,
  // same handlers (wireChatsPanel binds what the Memory wiring
  // bound); only the home changed, from Build 4's disclosure —
  // whose panel opened at the column's foot — to a pane that
  // renders directly under the tab bar.
  var h = "";
  h += "<p class='note' style='margin:2px 0 8px'>Every conversation is saved locally. Switch here and the thread picks that conversation back up.</p>";
  if (chatDeleteError) h += "<p class='t-danger text-sm' style='margin:2px 0 8px'>" + esc(chatDeleteError) + "</p>";
  h += chats.map(function (c) {
    var on = c.id === activeChatId;
    var armed = chatDeleteArmId !== null && String(chatDeleteArmId) === String(c.id);
    var foot;
    if (armed) {
      foot = "<div class='mt-8 divider-top pt-8'><span class='t-warn text-sm'>Delete <b>" + esc(c.title) + "</b>? Its " + c.messages.length + " messages go with it — and the deletion travels with Quick Sync, so it won't come back from your other machine. Copies inside backups already taken stay in those backups.</span><div class='mt-6 flex gap-6'><button class='ghost danger tap' data-delchat-yes='" + esc(String(c.id)) + "'>Delete it</button><button class='ghost tap' data-delchat-no='1'>Keep it</button></div></div>";
    } else {
      foot = "<div class='mt-6 flex gap-6'>" +
        (on ? "<span class='mono t-accent text-xs self-center'>ACTIVE</span>" : "<button class='ghost' data-switch='" + c.id + "' style='min-height:40px'>Switch</button>") +
        (chats.length > 1 ? "<button class='ghost' data-delchat='" + esc(String(c.id)) + "' style='min-height:44px'>Delete</button>" : "") + "</div>";
    }
    return "<div class='card' style='margin-bottom:8px;padding:10px;" + (on ? "border-color:var(--cy)" : "") + "'><b>" + esc(c.title) + "</b>" + (c.case ? " <span class='mono text-xs t-ok'>CASE</span>" : "") + " <span class='note'>" + c.messages.length + " messages</span>" + foot + "</div>";
  }).join("");
  h += "<div class='row'><input class='grow' id='chat-title' type='text' placeholder='Chat title' aria-label='New chat title'><button class='act tap' id='chat-new'>New chat</button></div>";
  h += "<h3 class='mt-14'>Uploaded files</h3>" + (uploads.length ? uploads.map(function (u, i) { return "<div class='card' style='margin-bottom:8px;padding:10px'>" + esc(u.name) + " <span class='note'>" + esc(u.kind) + (u.chat ? " · in " + esc(u.chat) : "") + (u.at ? " · " + esc(String(u.at).slice(0, 10)) : "") + "</span> <button class='ghost tap-sm' data-delupload='" + i + "' aria-label='Delete uploaded file " + esc(u.name) + "'>Delete</button></div>"; }).join("") : "<p class='note'>Nothing uploaded yet — attach a picture or a text file from the chat composer and it is indexed here.</p>");
  return h;
}

function renderStatus(live) {
  var prevLlamaStatus = llama.status;
  if (CONFIG.backend === "live" && live) llama.status = live.llamafile_reachable ? "running" : "stopped";
  // The Updater line (owner's spec): directly under Navi's
  // status, bracketed by the column's separators, and nothing
  // else — one line that flips state. Green "Up to date" when a
  // check has run clean; yellow "Update available" when one
  // found a newer release, and the line then opens the Updater.
  // No label above it, no subtext beneath it; the honest
  // in-between states keep their own single plain words.
  var updHtml;
  if (updater.state === "available" || updater.state === "applying") {
    updHtml = "<button id='updater-warn' class='block w-full text-left t-warn pointer' style='background:none;border:0;font:inherit;font-weight:700;padding:2px 0' aria-label='Update available — open the Updater tab to apply it'>Update available</button>";
  } else if (updater.state === "applyfailed") {
    updHtml = "<button id='updater-warn' class='block w-full text-left t-warn pointer' style='background:none;border:0;font:inherit;font-weight:700;padding:2px 0' aria-label='Update didn't finish — open the Updater tab'>Update didn't finish</button>";
  } else if (updater.state === "failed") {
    updHtml = "<div class='mono bold t-dim'>Couldn't check for updates</div>";
  } else if (updater.state === "checking") {
    updHtml = "<div class='mono bold t-dim'>Checking for updates\u2026</div>";
  } else if (updater.state === "uptodate" || updater.state === "updated") {
    updHtml = "<div class='mono bold t-ok'>Up to date</div>";
  } else {
    updHtml = "<div class='mono bold t-dim'>" + (CONFIG.backend === "live" ? "Not checked yet" : "Live bridge only") + "</div>";
  }
  var statusBody =
    "<h3>Status</h3>" +
    "<div class='stat presence-stat' style='border-bottom:1px solid var(--line);padding-bottom:10px'><span class='pane-presence-id'><img class='presence-av' src='assets/navi-portrait.jpg' alt='Navi'><span class='chat-presence-name'>Navi</span></span><span class='dot pdot' style='background:var(--ok)'></span><span id='presence-line'>" + esc(presenceText) + "</span></div>" +
    (bridgeStale && CONFIG.backend === "live"
      ? "<div class='stat t-danger' style='border:1px solid var(--danger)'><b>BRIDGE OUT OF DATE</b><br>An older bridge.py is still answering on port " + BRIDGE_PORT + ". This dashboard is the new build, but the bridge process isn't — so chat returns the llamafile's 400 and sudo authentication 404s. Fully quit the app and relaunch it, or re-run the installer (it now stops the old bridge for you).</div>"
      : "") +
    (pageStale && CONFIG.backend === "live"
      ? "<div class='stat t-warn' style='border:1px solid var(--warn)'><b>THIS PAGE IS FROM THE PREVIOUS BUILD</b><br>The bridge answering on port " + BRIDGE_PORT + " is running Build " + bridgeBuildSeq + ", but this page is Build " + SHIPPED_BUILD_SEQ + " — the update landed while this dashboard was open, and the page itself is the stale half now. Reload to land on the new build.<br><button id='page-stale-reload' class='mt-8 tap t-warn pointer' style='padding:8px 16px;background:none;border:1px solid var(--warn);border-radius:8px;font:inherit;font-weight:700' aria-label='Reload the dashboard onto the new build'>Reload the dashboard</button></div>"
      : "") +
    "<div class='stat' style='border-bottom:1px solid var(--line);padding:8px 0 10px'>" + updHtml + "</div>" +
    // The Servers block carries the standard .stat boundary
    // (build .80, issue #67): the #66 parent was a bare <details>
    // with no bottom spacing, so in the expanded default state
    // Sudo rendered flush against the DHD row. Wrapped in .stat,
    // the block gets the same margin, padding, and divider as
    // every other status block — expanded and collapsed alike,
    // since the wrapper renders in both states.
    "<div class='stat'><details id='servers-details'" + (serversOpen ? " open" : "") + "><summary aria-label='Servers - Navi, Apex | Node, Apex | Mesh and Apex | DHD' class='note-sm bold pointer' style='letter-spacing:.14em;padding:2px 0'>SERVERS" + serversSummaryDots() + "</summary>" +
    renderLlama() +
    renderLocalNetwork() +
    renderMeshStatus() +
    renderDhdStatus() +
    renderBootStatus(live && live.boot) +
    "</details></div>" +
    renderSudo() +
    renderVoiceStatus() +
    stat("CASE", openCaseState ? openCaseState.name : "No case open", openCaseState ? "var(--ok)" : "var(--dim)") +
    stat("MEMORY", memory.length + " entries (local)", "var(--ok)") +
    stat("RAG", CONFIG.backend === "live" ? (ragPacksState ? ragPacksState.filter(function (p) { return p.active; }).length + " of " + ragPacksState.length + " packs active" : "…") : "simulated (mock mode)", "var(--ok)") +
    stat("BACKUP", githubState ? ghBackupSummary(githubState) : "…", githubState && githubState.lastBackupAt ? "var(--ok)" : "var(--dim)");
  // The tabbed pane composes here (Build 6, #108): the bar is
  // always the column's first element, and the selected pane —
  // Status (statusBody above) or Chats (chatsPanelHtml) — swaps
  // in directly beneath it. While Chats is selected, the Status
  // tab carries an amber dot for any standing summons, so the
  // tab never buries one.
  var statusAttn = (updater.state === "available" || updater.state === "applyfailed" || (bridgeStale && CONFIG.backend === "live") || (pageStale && CONFIG.backend === "live"));
  var statusTabsHtml = "<div class='status-tabs' role='tablist' aria-label='Status pane'>"
    + "<button type='button' role='tab' id='status-tab-status' data-statustab='status' class='status-tab" + (statusPaneTab === "status" ? " on" : "") + "' aria-selected='" + (statusPaneTab === "status" ? "true" : "false") + "' aria-controls='status-pane-status'>Status" + (statusPaneTab === "chats" && statusAttn ? "<span class='status-attn' role='img' aria-label='Status needs attention'></span>" : "") + "</button>"
    + "<button type='button' role='tab' id='status-tab-chats' data-statustab='chats' class='status-tab" + (statusPaneTab === "chats" ? " on" : "") + "' aria-selected='" + (statusPaneTab === "chats" ? "true" : "false") + "' aria-controls='status-pane-chats'>Chats<span class='chats-count mono'>" + chats.length + "</span></button></div>";
  statusEl.innerHTML = statusTabsHtml + "<div role='tabpanel' id='status-pane-" + statusPaneTab + "' class='status-pane-in' aria-labelledby='status-tab-" + statusPaneTab + "'>" + (statusPaneTab === "chats" ? chatsPanelHtml() : statusBody) + "</div>";
  // No threat-level element: the operator took it out — it was a
  // decorative selector with no mechanics behind it, and this
  // column carries only statuses that mean something.
  wireSudo();
  wireLlama();
  wireLocalNetwork();
  wireDhdStatus();
  wireMeshStatus();
  var sdet = document.getElementById("servers-details");
  if (sdet) sdet.addEventListener("toggle", function () { serversOpen = sdet.open; });
  wireStatusTabs(statusEl);
  var uw = document.getElementById("updater-warn");
  if (uw) uw.onclick = function () { view = "Settings"; settingsTab = "system"; updaterFoldOpen = true; dockOpen = false; render(); };
  wireChatsPanel(statusEl);
  var psr = document.getElementById("page-stale-reload");
  if (psr) psr.onclick = function () { location.reload(); };
  var bab = document.getElementById("boot-action");
  if (bab) bab.onclick = function () { bootAction(); };
  if (CONFIG.backend === "live" && !voiceState && !voiceFetching && !naviThinking) refreshVoice(false);
  if (CONFIG.backend === "live" && !ragPacksState && !ragPacksFetching && !naviThinking) refreshRagPacks(false);
  if (!githubState && !githubFetching) fetchGithub(false);
  // Issue #17: a model status transition heals (or honestly
  // degrades) an open Chat view — see llamaTransitionHeal.
  if (live) llamaTransitionHeal(prevLlamaStatus);
  function stat(k, v, c) { return "<div class='stat'><span class='dot' style='background:" + c + "'></span><span class='t-dim'>" + k + "</span><br><span class='v mono'>" + esc(v) + "</span></div>"; }
}
