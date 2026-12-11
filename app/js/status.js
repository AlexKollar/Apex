"use strict";
// status.js: The status column's renderer.

// v0.9.4e: the status column's last painted composition
// and the pane tab it was painted under (see renderStatus's
// paint-on-change).
var lastStatusHtml = null;
var lastStatusPaneTab = null;
function renderStatus(live) {
  // v0.6.14e (#346): the pane and the presence bar repaint on
  // the same tick — the poll that lands fresh rowsOwn state
  // (her listening line, her page avatar) re-renders the pane
  // here, so the bar repaints here too, from the same state,
  // instead of waiting for the next full render.
  renderPresenceBar();
  var prevLlamaStatus = llama.status;
  if (CONFIG.backend === "live" && live) llama.status = live.llamafile_reachable ? "running" : "stopped";
  // v0.6.10e (#278): the readiness state's own name, from the
  // bridge's health machinery — the page's last-known state for
  // naming an unparseable chat answer, and the notice's clear
  // signal: when the poll says ready, the notice's work is done.
  if (CONFIG.backend === "live" && live && live.modelState) {
    llama.modelState = live.modelState;
    if (live.modelState === "ready") modelStateNotice = null;
  }
  // v0.4.10e (#250 + #254, as ruled): the pane opens on the
  // sync bar. The STATUS header and its lone green dot are
  // retired — the dot was the presence row's, left orphaned
  // when #248 took the presence line out of the pane; her
  // portrait, name, and dot live at the top of the chat,
  // untouched — and the bar takes their seat: "System Synced"
  // at rest, the progress bar while a round runs, the receipt
  // hanging off it on landing.
  //
  // v0.6.28e (#374 v2, the operator's pruning ruling): the
  // rail keeps ONLY four sections — Sync, FediNet, Cases,
  // Backup. The Servers section is removed entire (Navi's
  // engine row, the local node, DHD, boot mode), and with it
  // everything else the rail carried beyond the four: the
  // Updater line, Sudo Mode, the voice line, the Memory and
  // RAG stats. Engine and local-node truth stands on the
  // Doors dash's seat cards now. The Mesh connection status
  // keeps its rail home inside the FediNet section
  // (renderFedinetSection). The bridge/page stale notices
  // stay — they are safety alerts about the page itself,
  // not sections. Nothing here is machinery: every pruned
  // row's render function, payload and consumer stands
  // untouched (the presence bar, the Settings cards, the
  // Doors dash all read the same payloads); only this view
  // changed. The Status tab's attention dot still watches
  // the updater and the stale flags below, so a standing
  // update is still signaled on the tab.
  var statusBody =
    syncStatHtml(live) +
    (bridgeStale && CONFIG.backend === "live"
      ? "<div class='stat' style='border:1px solid var(--red);color:var(--red)'><b>BRIDGE OUT OF DATE</b><br>An older bridge.py is still answering on port " + BRIDGE_PORT + ". This dashboard is the new build, but the bridge process isn't — so chat returns the llamafile's 400 and sudo authentication 404s. Fully quit the app and relaunch it, or re-run the installer (it now stops the old bridge for you).</div>"
      : "") +
    (pageStale && CONFIG.backend === "live"
      ? "<div class='stat' style='border:1px solid var(--am);color:var(--am)'><b>THIS PAGE IS FROM THE PREVIOUS BUILD</b><br>The bridge answering on port " + BRIDGE_PORT + " is running Build " + bridgeBuildSeq + ", but this page is Build " + SHIPPED_BUILD_SEQ + " — the update landed while this dashboard was open, and the page itself is the stale half now. Reload to land on the new build.<br><button id='page-stale-reload' style='margin-top:8px;min-height:44px;padding:8px 16px;background:none;border:1px solid var(--am);border-radius:8px;color:var(--am);cursor:pointer;font:inherit;font-weight:700' aria-label='Reload the dashboard onto the new build'>Reload the dashboard</button></div>"
      : "") +
    (live && live.engineSource ? stat("ENGINE", live.engineSource.chipText, live.engineSource.source === "none" ? "var(--am)" : "#34d399") : "") +
    renderFedinetSection(live) +
    stat("CASE", openCaseState ? openCaseState.name : "No case open", openCaseState ? "#34d399" : "#9fb3c8") +
    backupStatHtml(githubState);
  // The tabbed pane composes here (Build 6, #108): the bar is
  // always the column's first element, and the selected pane —
  // Status (statusBody above) or Chats (chatsPanelHtml) — swaps
  // in directly beneath it. While Chats is selected, the Status
  // tab carries an amber dot for any standing summons, so the
  // tab never buries one.
  var statusAttn = (updater.state === "available" || updater.state === "applyfailed" || (bridgeStale && CONFIG.backend === "live") || (pageStale && CONFIG.backend === "live"));
  var statusTabsHtml = "<div class='status-tabs' role='tablist' aria-label='Status pane'>"
    + "<button type='button' role='tab' id='status-tab-status' data-statustab='status' class='status-tab" + (statusPaneTab === "status" ? " on" : "") + "' aria-selected='" + (statusPaneTab === "status" ? "true" : "false") + "' aria-controls='status-pane-status'>Status" + (statusPaneTab === "chats" && statusAttn ? "<span class='status-attn' role='img' aria-label='Status needs attention'></span>" : "") + "</button>"
    + "<button type='button' role='tab' id='status-tab-chats' data-statustab='chats' class='status-tab" + (statusPaneTab === "chats" ? " on" : "") + "' aria-selected='" + (statusPaneTab === "chats" ? "true" : "false") + "' aria-controls='status-pane-chats'>Chats<span class='chats-count mono'>" + chats.length + "</span></button>"
    + ("<button type='button' role='tab' id='status-tab-feed' data-statustab='feed' class='status-tab" + (statusPaneTab === "feed" ? " on" : "") + "' aria-selected='" + (statusPaneTab === "feed" ? "true" : "false") + "' aria-controls='status-pane-feed'>" + ROWS_MARK_SVG + "Feed</button>") + "</div>";
  // v0.9.4e paint-on-change: the column's composition is
  // compared against its last paint, and an identical answer
  // writes nothing — through v0.9.3e every poll answer
  // rebuilt the column whole, restarting the pane's
  // entrance animation and rebinding every handler on every
  // tick (the column's half of the flicker). The entrance
  // class rides only a genuine tab switch; a same-tab
  // content change paints under the still class. The state
  // side-effects below the paint (voice/RAG/GitHub
  // acquisition, the transition heal) run on every answer
  // exactly as before — only the DOM write is disciplined.
  var paneAnim = statusPaneTab !== lastStatusPaneTab ? "status-pane-in" : "status-pane-still";
  var statusHtml = statusTabsHtml + "<div role='tabpanel' id='status-pane-" + statusPaneTab + "' class='" + paneAnim + "' aria-labelledby='status-tab-" + statusPaneTab + "'>" + (statusPaneTab === "chats" ? chatsPanelHtml() : statusPaneTab === "feed" ? rowsFeedPanelHtml() : statusBody) + "</div>"
    // v0.7.1e (#395): the pinned foot zone — a sibling AFTER
    // the tabpanel, inside the aside, outside the scroll
    // flow. It always renders (its border-top is the
    // divider under Backup); the podcast player stands in
    // it when an episode stands, and rowPlayerPaint finds
    // #row-player by id there, in place, as it always did.
    // v0.7.3e (#399): the foot is the STATUS TAB's seat —
    // Alex's ruling, final form: the player should not be
    // in the Chats or Feed panes, but the shared aside
    // leaked it into both. It renders only while the
    // Status tab is active; under Chats and Feed it is
    // absent entirely, no reserved space, those panes
    // keep their full height. The divider under Backup
    // stands on the Status tab in both episode states,
    // as #395 ruled. Playback is state, not seat: the
    // one shared state lives outside the foot, so a tab
    // switch never stops the show, and coming back to
    // Status repaints the foot from that state.
    + (statusPaneTab === "status" ? "<div id='status-foot'>" + rowPlayerHtml() + "</div>" : "");
  // No threat-level element: the operator took it out — it was a
  // decorative selector with no mechanics behind it, and this
  // column carries only statuses that mean something.
  // v0.6.28e (#374 v2): the pruned rows' wiring leaves with
  // their rows (wireSudo / wireLlama / wireLocalNetwork /
  // wireDhdStatus, the servers-details toggle, the Updater
  // line's opener, the rail's boot-action button — the
  // Settings cards keep their own wiring for each of those
  // surfaces). The Mesh row's details toggle, inside the
  // FediNet section now, keeps its wiring — and since
  // v0.9.4e it binds when the paint lands, and stands
  // untouched while the composition stands unchanged.
  if (statusHtml !== lastStatusHtml) {
    lastStatusHtml = statusHtml;
    lastStatusPaneTab = statusPaneTab;
    statusEl.innerHTML = statusHtml;
    wireRowPlayer();
    wireMeshStatus();
    wireStatusTabs(statusEl);
    wireChatsPanel(statusEl);
    wireRowsFeed(statusEl);
    var psr = document.getElementById("page-stale-reload");
    if (psr) psr.onclick = function () { location.reload(); };
  }
  if (CONFIG.backend === "live" && !voiceState && !voiceFetching && !naviThinking) refreshVoice(false);
  if (CONFIG.backend === "live" && !ragPacksState && !ragPacksFetching && !naviThinking) refreshRagPacks(false);
  if (!githubState && !githubFetching) fetchGithub(false);
  // Issue #17: a model status transition heals (or honestly
  // degrades) an open Chat view — see llamaTransitionHeal.
  if (live) llamaTransitionHeal(prevLlamaStatus);
  function stat(k, v, c) { return "<div class='stat'><span class='dot' style='background:" + c + "'></span><span style='color:var(--dim)'>" + k + "</span><br><span class='v mono'>" + esc(v) + "</span></div>"; }
}
function memoryStatText(live) {
  // v0.5.1e (#256): the pane reports the operator class's true
  // state — the entry count and the sync clock the bar reads,
  // in the bar's own terms. "(local)" is retired: since this
  // build the list the pane counts is the bridge's converged
  // record, not a browser's private copy. Mock mode has no
  // bridge and says so plainly, as it always has.
  var n = memory.length;
  var noun = n === 1 ? " entry" : " entries";
  if (CONFIG.backend !== "live") return n + noun + " (local)";
  var sync = (live && live.sync) || null;
  if (sync && sync.lastSyncEpoch) return n + noun + " · synced " + syncAgoText(sync.lastSyncEpoch);
  return n + noun + " · not synced yet";
}
