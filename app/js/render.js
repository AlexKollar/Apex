"use strict";
// render.js: The status poll, render() and sendChat().

function pollStatus() {
  // v0.9.2e (Live Test Two, Defect 2): /api/status acquisition
  // is a named function with its own driver (bootStatusKick),
  // not a side effect buried in render(). render() still calls
  // it on every pass, exactly as it drove the inline fetch —
  // but the boot driver can now acquire the bridge's answer
  // (and retry a failed first fetch with bounded backoff)
  // even when nothing else re-renders, so a delayed or failed
  // first answer can no longer latch the factory shell until
  // a manual reload. The first successful answer repaints
  // whole: the full UI arrives on its own.
  // While she is generating, the dashboard does no background
  // polling: the status fetch (and its llamafile probe on the
  // bridge) waits for the reply, so nothing competes with the
  // model for the machine's cores mid-answer.
  if (CONFIG.backend === "live" && !naviThinking && !(call && callState === "thinking")) { var rowsRevAtFetch = rowsOwnRev; var rowsLightRevAtFetch = rowsLightRev; var rowContentRevAtFetch = rowContentRev; var seatRevAtFetch = seatRev; fetch("/api/status").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) { var firstSeen = !statusSeen; statusSeen = true; statusFailStreak = 0; bridgeUnreachable = false; bridgeStale = !!j && j.bridge !== BRIDGE_BUILD; pageStale = !!j && typeof j.buildSeq === "number" && j.buildSeq > SHIPPED_BUILD_SEQ; if (j && typeof j.buildSeq === "number") bridgeBuildSeq = j.buildSeq; publicReportLive = !!(j && j.publicServer); if (j && j.publicServer) publicState = j.publicServer; if (j && j.dhd) dhdState = j.dhd; if (j && j.mesh) meshState = j.mesh; if (j && j.engine) engineLive = j.engine; if (j && j.sudo) { sudoState = j.sudo; CONFIG.sudo = !!j.sudo.enabled; } if (j && j.notifications) applyNotifications(j.notifications); if (j && Array.isArray(j.presenceExtra)) presenceExtra = j.presenceExtra; if (j && j.feed && !rowsOwnTogglePending && rowsOwnRev === rowsRevAtFetch) rowsOwnState = j.feed; if (j && j.contextWeight && !rowsLightTogglePending && rowsLightRev === rowsLightRevAtFetch) { if (rowsLightState) rowsLightState.light = !!j.contextWeight.light; else rowsLightState = { light: !!j.contextWeight.light, counts: null }; } if (j && j.rowContentNotify && !rowContentTogglePending && rowContentRev === rowContentRevAtFetch) rowContentState = { enabled: !!j.rowContentNotify.enabled }; if (j && j.seat && !seatSwitchPending && seatRev === seatRevAtFetch) { var prevSeatAccount = null; try { prevSeatAccount = localStorage.getItem("navi.seatAccount"); } catch (e) {} seatState = j.seat; if (prevSeatAccount && j.seat.account && prevSeatAccount !== j.seat.account) { try { localStorage.removeItem("navi.chats"); localStorage.removeItem("navi.activeChat"); } catch (e) {} if (typeof seedChats === "function") seedChats(); else { chats = []; activeChatId = 1; messages = []; } } try { localStorage.setItem("navi.seatAccount", String(j.seat.account || "")); } catch (e) {} } if (j && "openCase" in j) openCaseState = j.openCase; if (j && j.root) bridgeRoot = j.root; if (j && j.updaterChannel) { if (typeof j.updaterChannelExplicit === "boolean") updaterChannelExplicit = j.updaterChannelExplicit; if (j.updaterChannel !== updater.channel && updater.state !== "checking" && updater.state !== "applying") { updater.channel = j.updaterChannel; CONFIG.updaterChannel = j.updaterChannel; if (view === "Settings") render(); } } if (j && "update" in j) applyBackgroundUpdate(j.update); if (j && j.version) { CONFIG.version = j.version; if (j.versionStatus) CONFIG.versionStatus = j.versionStatus; var nv = document.getElementById("nav-version-val"); if (nv) nv.textContent = j.version + verTag(j.versionStatus); var nvv = document.getElementById("nav-version"); if (nvv) { nvv.setAttribute("aria-label", "Apex version " + j.version + (j.versionStatus && j.versionStatus !== "stable" ? " (" + j.versionStatus + ")" : "")); nvv.classList.remove("st-alpha", "st-edge", "st-beta", "st-stable"); nvv.classList.add("st-" + (j.versionStatus || "stable")); } } convergeFromStatus(j); renderStatus(j); if (firstSeen) render(); }).catch(function () { statusFailStreak++; bridgeStale = false; pageStale = false; publicReportLive = false; renderStatus(null); }); }
  else renderStatus(null);
}

function bootStatusKick() {
  // v0.9.2e: the boot driver. Knocks via pollStatus() with
  // bounded backoff (0.3s, doubling to 6s) until the bridge
  // answers; once the bounded run is spent it raises the
  // NAMED bridgeUnreachable state (presenceState and the
  // Chat boot card paint it) and keeps knocking on a slow
  // cadence, so a bridge that starts late still lands the
  // full UI with no manual reload. Stops the moment the
  // first answer lands — render()'s own poll carries
  // acquisition from there, as it always has.
  if (CONFIG.backend !== "live") return;
  var attempt = 0;
  function step() {
    if (statusSeen) return;
    pollStatus();
    var d = attempt < BOOT_STATUS_DELAYS.length ? BOOT_STATUS_DELAYS[attempt] : BOOT_STATUS_DELAYS[BOOT_STATUS_DELAYS.length - 1] * 2;
    attempt++;
    if (attempt > BOOT_STATUS_DELAYS.length + 1 && !bridgeUnreachable) {
      bridgeUnreachable = true;
      renderPresenceBar();
      render();
    }
    setTimeout(step, d);
  }
  step();
}

// v0.9.4e (the flicker fix): the paint discipline's standing
// state. lastPaintedViewKey — the view+tab the entrance
// motion last played for; a render under the same key paints
// still. paintedMsgKeys — the thread messages that have had
// their first appearance, so a rebuild never replays their
// fade. chatOwnSendPaint — the standing render follows the
// operator's own send to the foot of the thread.
var lastPaintedViewKey = null;
var paintedMsgKeys = {};
var chatOwnSendPaint = false;

function render() {
  settingsTabValid();
  // The Guardian's poll lives only while its view does (Build
  // 14, #156): leaving the view stops the timer here, in the
  // one place every view change passes through.
  if (view !== "Guardian") guardianStopPolling();
  // The Doors dash's auto-refresh (v0.7.7e, #392) lives
  // only while its view does — the same law, reconciled
  // here beside the Guardian's.
  doorsSyncTimer();
  // The War Room's twenty-second re-ask (v0.7.10e, #432)
  // lives only while its view does — the same law,
  // reconciled here beside the Doors dash's.
  warRoomSyncTimer();
  // A popped docs window is docs-only: no nav, no status column,
  // no polling behind the wiki.
  if (DOCS_POP) { renderDocsPop(); return; }
  // The Memory view retired in Build 4: any state still naming it
  // (an old deep link, a saved view) lands on Chat, where its
  // chats now live as the Chats tab.
  if (view === "Memory") view = "Chat";
  // The Voice view retired in Build 6 (#113) the same way: a
  // stale state naming it lands on Chat; her voice lives in
  // Settings → Voice now.
  if (view === "Voice") view = "Chat";
  // The Updater view folded into Settings → System in Build 10
  // (#196): a stale state naming it lands on the System tab
  // with the updater fold open.
  if (view === "Updater") { view = "Settings"; settingsTab = "system"; updaterFoldOpen = true; }
  // A portaled article reader from the previous render is
  // taken down before the new view paints — it lives at <body>
  // level, outside the view root's HTML (Build 10, #196).
  document.querySelectorAll("body > #wire-reader, body > #wire-reader-shade, body > #fc-tray, body > #fc-win, body > #fc-shade, body > #vault-shade, body > #vault-sheet").forEach(function (n) { n.remove(); });
  if (!wireReader) document.body.classList.remove("reader-open");
  // Focus return for the chat composer: render() rebuilds the whole
  // view, which would strand the operator's cursor after every send.
  // If the composer held focus — or a send just asked for it back —
  // the rebuilt composer takes focus again at the end of render.
  var keepChatFocus = view === "Chat" && (chatFocusWanted || (document.activeElement && document.activeElement.id === "chat-in"));
  // If the operator closed the popped docs window directly, take
  // back the page it was left on and dock the wiki again.
  if (docsPopWin && docsPopWin.closed) {
    docsPopWin = null;
    try { var p = localStorage.getItem("navi.docs.page"); if (p) docsPage = p; } catch (e) {}
  }
  appEl.classList.toggle("closed", navClosed);
  appEl.classList.toggle("no-status", statusHidden);
  // v0.6.14e (#349): the rail's feed width is a frame class,
  // render()'s reflection of the one fact — the Feed pane is
  // the open pane while the mode is on.
  appEl.classList.toggle("feed-open", statusPaneTab === "feed");
  appEl.classList.toggle("dock-open", dockOpen);
  // Build 10 (#131): while Chat is up, the frame carries the
  // in-chat class — at phone widths that is what height-bounds
  // the frame (see the small-screen block), so the composer's
  // foot is the frame's rendered bottom, not a page position.
  appEl.classList.toggle("in-chat", view === "Chat");
  // v0.7.14e (#451): the framed rooms (War Room, FediChat)
  // carry the in-frame class while they are up — at phone
  // widths that is what height-bounds their frames (see
  // the small-screen block), the same bound Chat's
  // in-chat has carried since Build 10.
  appEl.classList.toggle("in-frame", view === "WarRoom" || view === "FediChat");
  // Build 11 (#135): focus mode's class is render()'s
  // reflection of the one vaultFocus flag — cleared by any
  // view switch, so the frame can never stay collapsed
  // around another view.
  if (view !== "Vault") vaultFocus = false;
  appEl.classList.toggle("vault-focus", vaultFocus);
  // The Vault's mobile furniture (#279) belongs to the
  // Vault: leaving the view resets the reader to the list
  // and closes the create sheet, so neither can hang over
  // another view.
  if (view !== "Vault") { vaultReader = false; vaultSheetOpen = false; vaultElArm = ""; }
  // The room's overlays (#270) belong to the room: leaving
  // the view closes them, so a tray can never hang over
  // another destination.
  if (view !== "FediChat") { fcTrayOpen = false; fcWinOpen = false; }
  // The Spellbook popup (#430) belongs to Chat, the way
  // the room's overlays belong to the room: leaving Chat
  // closes it, so it can never hang over another view.
  if (view !== "Chat") spellbookOpen = false;
  // Build 13 (#146): Studio focus mode's class is the same
  // kind of reflection of the one studioFocus flag — cleared
  // by any move away from the Studio, so the collapsed frame
  // can never strand around another tab or view.
  if (!(view === "Chips" && chipsTab === "studio")) studioFocus = false;
  appEl.classList.toggle("studio-focus", studioFocus);
  var smallScreen = window.innerWidth <= 800;
  toggleBtn.textContent = navClosed ? (smallScreen ? "☰" : "›") : (smallScreen ? "☰" : "‹");
  toggleBtn.title = smallScreen ? (navClosed ? "Open the main menu" : "Close the main menu") : (navClosed ? "Expand the side menu" : "Collapse the side menu");
  toggleBtn.setAttribute("aria-label", smallScreen ? (navClosed ? "Open the main menu" : "Close the main menu") : "Collapse or expand the side menu");
  toggleBtn.setAttribute("aria-expanded", navClosed ? "false" : "true");
  dockBtn.setAttribute("aria-expanded", dockOpen ? "true" : "false");
  // Her presence bar repaints with every render (Build 8): the
  // persistent element keeps its identity; only its contents —
  // the live presence state and the pane button's pressed
  // state — are refreshed, on every view.
  renderPresenceBar();
  dockBtn.setAttribute("aria-label", dockOpen ? "Close the status dock" : "Open the status dock");
  ensureLiveCommands();
  pollStatus();
  var h = "";
  // v0.9.2e (Live Test Two, Defect 1's nav lock): the builder
  // chain runs under guard. One view's builder throwing used
  // to kill render() AFTER syncNav() had already moved the
  // sidebar highlight — the highlight sat on the destination,
  // the old pane stayed up, and every later navigation threw
  // at the same builder: navigation froze until a reload.
  // Now a throw is caught, a fallback pane naming the failed
  // view is painted instead, and syncNav() runs only AFTER
  // the pane commits (below), so the highlight and the pane
  // can never tell different stories.
  var viewBuildError = null;
  try {
  if (view === "Chat") {
    // Her presence lives in the persistent bar above every
    // view now (Build 8) — the Chat view carries no header of
    // its own; the thread simply starts below the bar.
    // v0.9.1e: command-line mode is a fact about the ENGINE,
    // not about the local llamafile alone — a Mesh seat and a
    // still-joining grant seat are never in it (the bridge
    // answers their turns by name; it executes nothing). Only
    // a seat with no model path and nothing arranged drops to
    // the shell, exactly as the engine-free design intends.
    // v0.10.0e (#514): command-line mode is judged by
    // engineCliTruth() — the bridge's effective verdict —
    // so the banner stands only when typing truly reaches
    // the shell, and its words are the verdict's own: the
    // actual state and the actual remedy.
    var cliMode = engineCliTruth();
    var effNow = engineLive && engineLive.effective && engineLive.effective.state;
    // v0.9.2e: until the first /api/status answer, the boot
    // card stands where the CLI banner would — the factory
    // snapshot (llama stopped, no engineLive) is not a fact
    // about the seat, and painting "command-line mode" from
    // it was the ghost shell's shape on a cold load.
    var booting = CONFIG.backend === "live" && !statusSeen;
    // No header bar over the thread (build .52, issue #15): the
    // strip that read "Chat · <session> · navi.llamafile
    // connected · CLI-first chat" is gone entirely, at the
    // operator's ruling — the connection state already lives in
    // the status column and the mode in the composer's pills and
    // hint, so the thread simply starts at the top now.
    if (booting) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + (bridgeUnreachable ? "Still waking up — the bridge on this seat has not answered yet. This page keeps knocking on its own and lands the full dashboard the moment it answers; no reload is needed. If it never answers, the bridge itself may not be running on this seat." : "Waking up — asking the bridge where Navi is. This clears on its own the moment the bridge answers.") + "</div>";
    else if (cliMode) h += "<div class='card' style='border-color:var(--red);color:var(--red)'>Command-line mode — " + (effNow && engineLive.effective.detail ? esc(engineLive.effective.detail) : "navi.llamafile is disconnected, so there's no model to answer. What you type runs as a shell command and you get the system output. Connect from the status column to bring the model back.") + (CONFIG.sudo ? " Sudo mode is on — commands run as root." : "") + "</div>";
    else if (effNow === "mesh-down") h += "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(engineLive.effective.detail) + "</div>";
    else if (effNow === "mesh-joining") h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + esc(engineLive.effective.detail) + "</div>";
    else if (engineLive && engineLive.pending) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + esc(engineLive.pending.detail) + " What you type is a question for Navi — it is never run as a command.</div>";
    // The reference shelf (v0.5.10e, #283): in a case chat the
    // shelf stands at the head of the room, labeled as
    // reference — visibly apart from the thread and from the
    // case's findings.
    h += caseShelfHtml((typeof activeChat === "function") ? activeChat() : null);
    // No Navi status line over the thread — the operator asked for
    // it gone. Her typing shows as the in-thread typing indicator,
    // and her presence line lives in the status column.
    h += "<div id='msgs'>";
    var lastYouIdx = -1;
    messages.forEach(function (mm, ii) { if (mm.who === "YOU") lastYouIdx = ii; });
    messages.forEach(function (m, idx) {
      var isCurrent = idx >= lastYouIdx;
      var foldKey = String(activeChatId) + ":" + idx;
      // v0.9.4e: the entrance fade is stamped on a message's
      // first appearance only — the key outlives rebuilds and
      // converged re-reads of the same thread, so a standing
      // message never replays its fade on a later repaint.
      var msgKey = String(activeChatId) + ":" + idx + ":" + (m.ts || 0) + ":" + (m.who || "");
      var msgFirst = !paintedMsgKeys[msgKey];
      if (msgFirst) paintedMsgKeys[msgKey] = 1;
      h += "<div class='msg" + (msgFirst ? " msg-in" : "") + "'" + (m.shell ? " data-shellrec='1'" : "") + "><div class='msg-row'>" + msgAvatarHtml(m) + "<div class='msg-body'><div class='who'>" + msgWhoHtml(m) + "</div>";
      if (m.who === "YOU" && m.text) {
        var nxt = messages[idx + 1];
        var isCliYou = routeOfLine(m.text).kind === "cli" || (nxt && nxt.exec && (nxt.exec.command === m.text || nxt.exec.command === String(m.text).replace(/^\$\s*/, "")));
        h += isCliYou ? "<div class='mono'>" + cmdTokensHtml(String(m.text).replace(/^\$\s*/, "")) + "</div>" : "<div>" + esc(m.text) + "</div>";
        // Save to memory (build .81, #72): the tap-driven door
        // beside the spoken trigger — files this exact message
        // through the same secret screen and receipt as any
        // other chat save.
        h += "<div style='margin-top:4px'><button class='ghost' data-memsg='" + idx + "' aria-label='Save this message to memory' style='padding:1px 8px;font-size:11px;border-radius:999px'>Save to memory</button></div>";
      } else if (m.who === "NAVI" && m.text) {
        var mt = stripLeadStamps(m.text);
        if (isBriefDoc(mt)) {
          h += "<div class='brief-doc'>" + briefListHtml(mt, true) + "</div>"; if (m.who === "NAVI") h += pillRow(m.mesh, m.sources, m.shard);
        } else if (!isCurrent && isLongNavi(mt)) {
          var openAttr = chatFoldState[foldKey] ? " open" : "";
          var lineCount = String(mt).split("\n").length;
          h += "<details class='foldcard' data-fold='" + esc(foldKey) + "'" + openAttr + "><summary>Navi reply · " + esc(firstHintLine(mt, true)) + " · " + lineCount + " lines · " + String(mt).length + " chars</summary><div class='md'>" + mdToHtml(stripCite(mt)) + "</div>" + pillRow(m.mesh, m.sources, m.shard) + "</details>";
        } else { h += "<div class='md'>" + mdToHtml(stripCite(mt)) + "</div>"; if (m.who === "NAVI") h += pillRow(m.mesh, m.sources, m.shard); }
      } else if (m.text) h += "<div>" + esc(m.text) + "</div>";
      if (m.exec) {
        if (!isCurrent) {
          var info = execExitInfo(m.exec);
          var openAttr2 = chatFoldState[foldKey + ":exec"] ? " open" : "";
          h += "<details class='foldcard' data-fold='" + esc(foldKey + ":exec") + "'" + openAttr2 + "><summary>" + cmdTokensHtml(m.exec.command) + " · " + esc(info.label) + " · " + esc(firstHintLine(execOutputClean(m.exec), false)) + "</summary>" + execChatHtml(m.exec) + "</details>";
        } else h += execChatHtml(m.exec);
      }
      if (m.operation) h += operationCardHtml(m.operation);
      if (m.shell) h += shellEventsHtml(m.shell.events);
      if (m.meshFirst && m.mesh) h += "<div class='card' style='margin-top:6px;font-size:12px'><b>Apex | Mesh</b> — this reply was written by <b>" + esc(m.mesh.node || "a paired machine") + "</b>, a machine you paired. Borrowing is automatic for paired machines: hold a chat home with the route pill beside the composer set to “Local”, or turn borrowing off on the Mesh page.</div>";
      if (m.who === "NAVI" && !(m.mesh && m.mesh.servedBy === "mesh")) h += meshLineHtml(m.mesh);
      if (m.who === "NAVI") h += memoryReceiptHtml(m, idx);
      if (m.who === "NAVI") h += caseFilingsHtml(m);
      if (m.who === "NAVI") h += refPullsHtml(m);
      if (m.who === "NAVI") h += caseLogHtml(m);
      if (m.who === "NAVI") h += caseIntakeHtml(m);
      if (m.who === "NAVI") h += spokenErrorHtml(m);
      if (m.who === "NAVI") h += caseFiledReplyHtml(m);
      if (m.who === "NAVI") h += caseFileReplyBtnHtml(m, idx);
      if (m.who === "NAVI") h += caseStartedHtml(m);
      if (m.who === "NAVI") h += replyActionsRowHtml(m, idx);
      if (m.who === "NAVI") h += musingPostedHtml(m);
      h += "</div></div></div>";
    });
    if (naviThinking) h += "<div class='msg' aria-live='polite'><div class='msg-row'>" + msgAvatarHtml({ who: "NAVI" }) + "<div class='msg-body'><div class='who'>Navi</div><div><span class='tdots'><i></i><i></i><i></i></span> <span style='color:var(--dim);font-size:12px'>thinking…</span></div></div></div></div>";
    if (modelStateNotice) h += modelStateNoticeHtml();
    h += "</div>";
    // No pill rows above the composer at all (0.1.9e, issue
    // #97): the quick-action suggestions went first, and now the
    // installed-chips pill shelf retires with them — chips run
    // from the keyboard instead (./<name> in chat, bare ./ for
    // the shelf), and their browsable home is ChipDeck. Clear
    // chat rides the hint row under the chat bar (build .52,
    // issue #13).
    // The composer dock (build .66): everything under the thread —
    // the bar, the toggle row — renders inside one .composer zone
    // so it reads as a single docked unit.
    h += shellPaneHtml();
    h += "<div class='composer'>";
    if (voiceMsg) h += "<div style='color:var(--am);font-size:12px;margin:4px 0'>" + esc(voiceMsg) + "</div>";
    h += shellHeadHtml();
    // The call, in the chat window: a call started here (or in
    // the Voice view) runs in place — timer, state, push-to-talk,
    // and End above the composer, with the thread itself as the
    // live transcript and the composer talking to the call.
    if (call) {
      h += "<div class='card' style='margin-top:8px'><div style='display:flex;gap:14px;align-items:center;flex-wrap:wrap'><span class='wave " + (callState === "speaking" ? "speaking" : callState === "listening" ? "" : "idle") + "' aria-hidden='true'><i></i><i></i><i></i><i></i><i></i></span><div><b class='mono' id='call-clock' style='font-size:18px'>" + fmtCallTime(callSeconds) + "</b><br><span style='color:var(--dim);font-size:12px'>" + (callState === "thinking" ? "Navi is thinking…" : callState === "speaking" ? "Navi is speaking…" : "Listening — push to talk, or type below") + "</span></div><button class='callbtn end' id='call-end' style='width:60px;height:60px;margin-left:auto' aria-label='End the call'>End</button></div>" +
        "<div style='margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center'><button class='ptt' id='call-ptt' data-ptt='call' aria-label='Push to talk: click to start talking, click again to send'>Push to talk</button><span style='color:var(--dim);font-size:12px'>You're on a call — its transcript is this thread, and the composer below speaks to the call. Ending it files the call here, the same filing a call from Settings → Voice gets.</span></div></div>";
    } else if (callStarting) {
      h += "<div class='card' style='margin-top:8px;border-color:var(--am);color:var(--am)'>Calling Navi — warming her voice…</div>";
    }
    if (pendingUpload) h += "<div style='margin-top:6px'><span class='srcpill'>Attached: " + esc(pendingUpload.name) + (pendingUpload.kind === "text" ? " — its contents ride with your next message" : " — image, stored for reference by name") + "</span> <button class='ghost' id='chat-upload-clear' aria-label='Remove the pending attachment' style='padding:1px 8px'>Remove</button></div>";
    // Clearing the chat is a command now (0.1.9e Build 11,
    // issue #133): the Clear chat button that rode this row
    // since build .52 (issue #13) is retired — /cls, typed in
    // the composer and intercepted in sendChat(), does its
    // work identically, and the row keeps the same members in
    // an empty thread as in a full one. What remains of the
    // old construction is the history note the row carries.
    var clearChatBtn = "<span id='hist-note'>" + esc(chatsStaleNote || "") + "</span>";
    // Navi Mesh (build .85's escape, v0.4.1e #228's control):
    // the route pill rides the hint row beside the mode latch —
    // one pill, three roads, its face rendered from the
    // bridge's stored route for this chat (routePillHtml).
    var meshLocalBtn = routePillHtml();
    // v0.7.15e (#430, the field's geometry): the Spellbook
    // button leaves the composer row and stands at the
    // RIGHT end of the mode-pills line below it — the
    // same line as the CLI | Navi pills, on the right
    // side only, so the bar stays neat. One instance,
    // riding whichever hint line the surface renders;
    // its wiring (wireChat) finds it by id as before.
    var spellbookBtn = "<button class='ghost' id='chat-spellbook' aria-label='Spellbook' title='Spellbook'><img src='assets/spellbook-grimoire.webp' alt='' style='width:26px;height:26px;border-radius:5px;display:block'></button>";
    h += "<div class='row'><span class='grow ac-wrap" + (chatMode === "cli" ? " cli-mode" : "") + "'><input id='chat-in' type='" + ((chatMode === "cli" && shellUi.credPending) ? "password" : "text") + "' placeholder='" + chatPlaceholder() + "' aria-label='Chat message'></span>" + "<input id='chat-file' type='file' accept='image/*,.txt,.md,.json,.csv,.log,.py,.js,.ts,.sh,text/*' style='display:none' aria-label='Choose a file to attach'>" + "<button class='ghost' id='chat-tools' aria-label='Chat tools' title='Chat tools' aria-haspopup='true' aria-expanded='" + (chatToolsOpen ? "true" : "false") + "'>☰</button></div>" + toolsMenuHtml() +
    (call ? "<div class='modehint' id='chat-hint'><span>On a call — Enter sends what you type to the call. Attachments wait until the call ends.</span>" + clearChatBtn + spellbookBtn + "</div>"
      : cliMode ? "<div class='modehint' id='chat-hint'><span class='modegroup' role='group' aria-label='Composer mode'><button type='button' data-mode='cli' aria-pressed='false' aria-label='CLI mode — press once to latch: lines type into this chat's shell session until switched'>CLI</button><button type='button' data-mode='navi' aria-pressed='true' aria-label='Navi mode — press once to latch: lines go to Navi until switched'>Navi</button></span><span class='press-hint'>|</span>" + meshLocalBtn + clearChatBtn + spellbookBtn + "</div>"
      : "<div class='modehint' id='chat-hint'><span class='modegroup' role='group' aria-label='Composer mode'><button type='button' data-mode='cli' aria-pressed='false' aria-label='CLI mode — press once to latch: lines type into this chat's shell session until switched'>CLI</button><button type='button' data-mode='navi' aria-pressed='true' aria-label='Navi mode — press once to latch: lines go to Navi until switched'>Navi</button></span><span class='press-hint'>|</span>" + meshLocalBtn + clearChatBtn + spellbookBtn + "</div>") + "</div>";
    // New case from chat (v0.4.5e, #241): the form stands over
    // the chat it swipes — a dialog, never a page.
    if (newCaseState) h += newCaseFormHtml();
    // The Spellbook popup (v0.7.10e, #430): stands over
    // the chat it was opened from, like the new-case form.
    if (spellbookOpen) h += spellbookHtml();
  } else if (view === "Chips") {
    h += "<h3>Chips</h3>";
    h += "<div class='tabbar' role='tablist' aria-label='Chips sections' style='margin-bottom:10px'><button class='" + (chipsTab === "management" ? "act" : "ghost") + "' data-ctab='management' aria-label='Navi User Repo tab'>Navi User Repo (NUR)</button><button class='" + (chipsTab === "studio" ? "act" : "ghost") + "' data-ctab='studio' aria-label='Chip studio tab'>Chip Studio</button><button class='" + (chipsTab === "workflows" ? "act" : "ghost") + "' data-ctab='workflows' aria-label='Chip workflows tab'>Workflows</button></div>";
    if (chipsTab === "studio") {
      var d = studioDraft || (studioDraft = defaultStudioDraft());
      h += "<div class='studio-root'><div class='studio-head'>";
      h += "<p style='color:var(--dim)'>Write a chip in a real code editor — Python, the way the published navi-chips are written. Saving packs the whole thing into a .png chip — code inside the image — in the chips folder, ready to run from the folder, from chat (<span class='mono'>/chip &lt;name&gt;</span>), and chained in Workflows.</p>";
      if (studioMsg) h += "<p>" + esc(studioMsg) + "</p>";
      if (chipMsg) h += "<p>" + esc(chipMsg) + "</p>";
      if (CONFIG.backend === "live") {
        h += "<div class='row'><select id='st-open' class='grow' aria-label='Open a chip from the chips folder'><option value=''>Open a chip from the folder…</option>" + (wfData ? wfData.chips.map(function (c) { return "<option value='" + esc(c.file) + "'" + (d.file === c.file ? " selected" : "") + ">" + esc(c.name) + " (" + esc(c.file) + ")" + (c.locallyEdited ? " · edited locally" : "") + "</option>"; }).join("") : "") + "</select><button class='ghost' id='st-open-btn'>Open in editor</button><button class='ghost' id='st-new'>New chip</button></div>";
        var stChip = wfData ? (wfData.chips.filter(function (c) { return c.file === d.file; })[0] || null) : null;
        if (stChip && stChip.sourceKey) h += "<p class='mono' style='color:" + (stChip.locallyEdited ? "var(--am)" : "var(--dim)") + ";font-size:11px;margin-top:6px'>INSTALLED FROM " + esc(stChip.sourceKey) + (stChip.locallyEdited ? " · EDITED LOCALLY — this copy no longer matches the published source; export it from Navi User Repo (NUR) to publish your version" : " · saving edits re-forges the chip here and marks the chip edited locally") + "</p>";
      } else {
        h += "<div class='card'>Mock mode: the editor and templates all work — forging and saving chips happens through the live bridge (switch the backend to Live in Settings).</div>";
      }
      h += "<div class='row' style='margin-top:8px'><input class='grow' id='st-name' type='text' placeholder='Chip name — e.g. Port Sweep' aria-label='Chip name' value='" + esc(d.name) + "'></div>";
      h += "<div class='row' style='margin-top:8px'><input class='grow' id='st-desc' type='text' placeholder='Description — what the chip does, in one line' aria-label='Chip description' value='" + esc(d.description) + "'></div>";
      // Build 13 (#146): the face art renders below, as the collapsible strip (.studio-face) — not as a head row.
      h += "<div class='row' style='margin-top:8px'><select id='st-template' class='grow' aria-label='Apply a chip template'><option value=''>Apply a template…</option>" + CHIP_TEMPLATES.map(function (t) { return "<option value='" + t.id + "'>" + esc(t.label) + "</option>"; }).join("") + "</select></div>";
      h += "</div>"; // .studio-head
      h += "<div class='studio-face" + (studioFaceOpen ? " open" : "") + "'><button class='studio-face-toggle' id='st-face-toggle' aria-expanded='" + (studioFaceOpen ? "true" : "false") + "'>Face art — the chip's picture, a 20×20 grid</button><div class='row studio-face-row' style='margin-top:8px'><textarea class='grow mono' id='st-icon' rows='6' placeholder='Face art (optional) — 20 rows of 20 characters: # accent, o shade, . empty. Your art outranks the built-in glyph.' aria-label='Chip face art, 20 rows of 20 characters'>" + esc(d.icon || "") + "</textarea></div></div>";
      h += "<div class='studio-switch' role='tablist' aria-label='Studio panes — one at a time on a phone'><button class='" + (studioFaceOpen ? "act" : "ghost") + "' data-stpane='face' aria-pressed='" + studioFaceOpen + "'>Face</button><button class='" + (studioPane === "code" ? "act" : "ghost") + "' data-stpane='code' aria-pressed='" + (studioPane === "code") + "'>Code</button><button class='" + (studioPane === "test" ? "act" : "ghost") + "' data-stpane='test' aria-pressed='" + (studioPane === "test") + "'>Test</button></div>";
      h += "<div class='studio-panes'><div class='studio-pane studio-pane-code" + (studioPane === "code" ? " act" : "") + "' data-spane='code'>";
      h += "<div class='studio-snips' aria-label='Snippet shelf — tap to insert at the caret'>" + [["run", "def run()"], ["import", "import navi_internal"], ["header", "command / use"], ["print", "print_message()"], ["llm", "llm_chat()"], ["user", "get_user()"]].map(function (sn) { return "<button class='ghost' data-stsnip='" + sn[0] + "'>" + sn[1] + "</button>"; }).join("") + "</div>";
      var edLines = d.code.split("\n");
      var edSymbols = [];
      edLines.forEach(function (ln, i) { var m = /^(\s*)(def|class)\s+(\w+)/.exec(ln); if (m) edSymbols.push({ line: i + 1, label: (m[1] ? "· " : "") + m[2] + " " + m[3] }); });
      var filesOf = studioFilesOf(d);
      var rootCode = studioRootCode(d);
      h += "<div style='display:flex;gap:10px;align-items:flex-start;margin-top:8px;flex-wrap:wrap'>"
        + "<div class='card' style='margin:0;flex:0 0 205px;min-width:180px'><b class='mono' style='font-size:10px;letter-spacing:.16em;color:var(--dim)'>FILES · ROOT.PY RUNS FIRST</b>"
        + filesOf.map(function (f) {
            var depth = f.path.split("/").length - 1;
            return "<div style='display:flex;align-items:center;gap:2px;margin-top:2px;padding-left:" + depth * 12 + "px'>"
              + "<button class='ghost' style='flex:1;text-align:left;" + (d.active === f.path ? "border-color:var(--cy);color:var(--cy)" : "") + "' data-stfile='" + esc(f.path) + "' aria-label='Open file " + esc(f.path) + "'>" + (studioFileDirty(d, f.path) ? "● " : "") + esc(f.path.split("/").pop()) + "</button>"
              + (f.path !== "root.py" ? "<button class='ghost' data-strename='" + esc(f.path) + "' aria-label='Rename file " + esc(f.path) + "'>✎</button><button class='ghost' data-stdelete='" + esc(f.path) + "' aria-label='Delete file " + esc(f.path) + "' style='color:var(--red)'>✕</button>" : "")
              + "</div>"
              + (studioRename === f.path ? "<div class='row' style='margin-top:2px'><input class='grow' id='st-rename-in' type='text' value='" + esc(studioRenameText) + "' aria-label='New name for " + esc(f.path) + "'><button class='ghost' id='st-rename-go'>Rename</button></div>" : "");
          }).join("")
        + "<div class='row' style='margin-top:6px'><input class='grow' id='st-newfile' type='text' placeholder='helpers.py' aria-label='New file path'><button class='ghost' id='st-addfile'>Add file</button></div>"
        + "<p style='color:var(--dim);font-size:11px;margin:6px 0 0'>Other files are modules: <span class='mono'>import helpers</span> in root.py. They travel with the chip — its picture, the GitHub export, and installs.</p></div>"
        + "<div style='flex:1;min-width:300px'>"
        + "<div style='display:flex;gap:4px;flex-wrap:wrap'>" + filesOf.map(function (f) { return "<button class='" + (d.active === f.path ? "act" : "ghost") + "' data-stfile='" + esc(f.path) + "' aria-label='Switch to file " + esc(f.path) + "'>" + (studioFileDirty(d, f.path) ? "● " : "") + esc(f.path) + "</button>"; }).join("") + "</div>"
        + "<div class='ed-wrap' style='margin-top:6px'><div class='ed-bar'>"
        + "<button class='ghost' id='ed-undo' aria-label='Undo'>↩ Undo</button><button class='ghost' id='ed-redo' aria-label='Redo'>↪ Redo</button>"
        + "<input id='ed-find' type='text' placeholder='Find in code' aria-label='Find in code' value='" + esc(studioFind) + "' style='width:130px'>"
        + "<button class='ghost' id='ed-find-next' aria-label='Find next match'>↓ Next</button>"
        + "<select id='ed-outline' aria-label='Outline — jump to a function or class' style='max-width:170px'><option value=''>Outline…</option>" + edSymbols.map(function (s) { return "<option value='" + s.line + "'>" + esc(s.label) + " · " + s.line + "</option>"; }).join("") + "</select>"
        + "<input id='ed-goto' type='text' placeholder='Line #' aria-label='Go to line number' style='width:64px'><button class='ghost' id='ed-goto-btn' aria-label='Go to the typed line'>Go</button>"
        + "<button class='ghost' id='ed-zoom-out' aria-label='Zoom the editor out'>A−</button><button class='ghost' id='ed-zoom-in' aria-label='Zoom the editor in'>A+</button>"
        + "<button class='ghost' id='ed-wrap' aria-label='Toggle word wrap'>" + (studioWrap ? "Wrap on" : "Wrap off") + "</button>"
        + "<button class='ghost' id='ed-pal' aria-label='Open the editor command palette'>⌘ Commands</button>"
        + "<button class='ghost' id='ed-fs' aria-pressed='" + studioFocus + "' aria-label='" + (studioFocus ? "Exit focus mode" : "Enter focus mode — the app's one expand idiom") + "'>" + (studioFocus ? "⤡ Exit focus" : "⤢ Focus") + "</button>"
        + "<span class='mono' id='ed-status' style='color:var(--dim);font-size:11px;margin-left:auto'></span></div>"
        + (studioPal ? "<div class='ed-pal'><input id='ed-pal-q' type='text' placeholder='Type a command…' aria-label='Command palette — type to filter commands' value='" + esc(studioPalQuery) + "' style='width:100%'>" + STUDIO_COMMANDS.filter(function (c) { return !studioPalQuery || c[1].toLowerCase().indexOf(studioPalQuery.toLowerCase()) >= 0; }).map(function (c) { return "<button class='ghost' style='display:block;width:100%;text-align:left;margin-top:4px' data-pal='" + c[0] + "'>" + esc(c[1]) + "</button>"; }).join("") + "</div>" : "")
        + "<div class='ed-scroll'><div class='ed-inner'><div class='ed-gutter' id='ed-gutter'>" + edLines.map(function (ln, i) {
            var btn = "";
            if (studioIsFoldLine(ln)) btn = "<button data-unfold='" + i + "' aria-label='Unfold the block at line " + (i + 1) + "'>▸</button>";
            else if (studioBlockStart(edLines, i) > i) btn = "<button data-fold='" + i + "' aria-label='Fold the block at line " + (i + 1) + "'>▾</button>";
            return "<div>" + btn + (i + 1) + "</div>";
          }).join("") + "</div>"
        + "<div class='ed-code'><div class='ed-guides' id='ed-guides' aria-hidden='true'></div><div class='ed-squigs' id='ed-squigs' aria-hidden='true'></div><div class='ed-extras' id='ed-extras' aria-hidden='true'></div><pre id='ed-pre' aria-hidden='true' style='font-size:" + studioZoom + "px" + (studioWrap ? ";white-space:pre-wrap" : "") + "'>" + highlightPy(d.code) + "\n</pre><textarea id='st-code' aria-label='Chip code editor — " + esc(d.active) + "' spellcheck='false' wrap='" + (studioWrap ? "soft" : "off") + "' style='font-size:" + studioZoom + "px" + (studioWrap ? ";white-space:pre-wrap" : "") + "'>" + esc(d.code) + "</textarea></div>"
        + "<div class='ed-mini' id='ed-mini' aria-hidden='true'><pre id='ed-mini-pre'>" + esc(d.code) + "</pre></div></div></div></div>"
        + "<div class='row' style='margin-top:6px'><input class='grow' id='st-findall-q' type='text' placeholder='Find in all files of this chip' aria-label='Find text in all files of this chip' value='" + esc(studioFindAll) + "'><button class='ghost' id='st-findall-btn'>Find in files</button></div>"
        + (studioFindAllResults ? (studioFindAllResults.length ? "<div style='margin-top:4px'>" + studioFindAllResults.map(function (r) { return "<button class='ghost' style='display:block;width:100%;text-align:left;margin-top:2px' data-findall-jump='" + esc(r.path) + "|" + r.line + "' aria-label='Go to " + esc(r.path) + " line " + r.line + "'><span class='mono' style='color:var(--cy)'>" + esc(r.path) + ":" + r.line + "</span> " + esc(r.text) + "</button>"; }).join("") + "</div>" : "<p style='color:var(--dim);font-size:12px'>No matches in this chip's files.</p>") : "")
        + "</div></div>";
      var chk = [["imports navi_internal", /^\s*import\s+navi_internal/m.test(rootCode)], ["declares command", /^\s*command\s*[:=]/m.test(rootCode)], ["declares use (one-line description)", /^\s*use\s*[:=]/m.test(rootCode)], ["defines run(arguments) — the entry point Navi calls", /^\s*def\s+run\s*\(/m.test(rootCode)]];
      h += "</div><div class='studio-pane studio-pane-test" + (studioPane === "test" ? " act" : "") + "' data-spane='test'>";
      h += "<div class='card' style='margin-top:8px'><b class='mono' style='font-size:11px;letter-spacing:.14em;color:var(--dim)'>STRUCTURE CHECK — THE SHAPE NAVI LOADS</b><br>" + chk.map(function (c) { return "<span class='mono' style='font-size:11px;color:" + (c[1] ? "#34d399" : "var(--red)") + "'>" + (c[1] ? "✓" : "✗") + " " + c[0] + "</span>"; }).join(" · ") + "</div>";
      h += "<textarea id='st-output' rows='3' class='mono' placeholder='Declared run output — shown when the chip runs and its code defines no run(); in Workflows this output flows into the next chip (optional)' aria-label='Declared run output' style='margin-top:8px'>" + esc(d.output) + "</textarea>";
      if (studioRunOut) h += "<pre class='out mono studio-run-out' id='st-run-out' style='font-size:11px;white-space:pre-wrap;margin-top:8px'>" + esc(studioRunOut) + "</pre>";
      h += "<button class='act' id='st-forge' style='margin-top:8px'>" + (d.file ? "Save changes · re-forge chip" : "Forge chip") + "</button>";
      if (studioMade) h += "<div class='card studio-made' style='margin-top:10px'>Forged <b>" + esc(studioMade) + "</b> — find it on the Local Chips tab of Navi User Repo (NUR), under Forged. <a class='ghost' href='/api/chips/file?name=" + encodeURIComponent(studioMade) + "' download='" + esc(studioMade) + "'>Download the chip .png</a></div>";
      h += "</div>"; // .studio-pane-test
      h += "<div class='studio-tail'><h3 style='margin-top:12px'>The chip API, in full</h3><div class='api-m'><span style='color:var(--dim);font-size:12px'>Every function a chip can call — what it takes, what it gives back, and when to reach for it — is written up on the wiki's <b>Navi Chip Functions</b> page. Open it beside the editor and read while you write:</span><br><button class='ghost' id='studio-api-docs' style='margin-top:4px' aria-label='Open the documentation at Navi Chip Functions page'>Open the chip API docs ⧉</button></div>";
      h += "<h3 style='margin-top:16px'>Publish it to GitHub</h3><ol style='color:var(--dim)'><li>Forge the chip here.</li><li>On its card under Navi User Repo (NUR) → Local Chips, press <b>Edit README</b> if you want your own words on its GitHub page — your edited README is kept inside the chip and ships in the export and the upload alike (Restore generated README undoes it).</li><li>Signed in to GitHub? Press <b>Publish to GitHub</b> on the chip's card, check the repo name (pre-filled from the chip's name, editable), and confirm: Navi creates the public repo if it is new, sets the <span class='mono'>navi-chips</span> topic on its own, and uploads root.py and every module file at the root, a navi-chip.json manifest, the chip .png, and the README. An existing repo is updated, and she says so.</li><li>Not signed in? Use <b>Export for GitHub</b> instead: it builds the same file set as a repo-ready ZIP — create a public GitHub repo and unzip the export at its root, then add the <span class='mono'>navi-chips</span> topic yourself.</li><li>With the ZIP route, the last step is yours: publish the release on GitHub — the version tag is created with that publish, so use the version in the manifest. With Publish to GitHub there is no last step: the release is published for you, picture attached. A newer release later offers every install an update, and installs download the whole file set.</li><li>Navi User Repo (NUR) finds it on the next search.</li></ol></div>";
      h += "</div>"; // .studio-panes
      h += "<div class='studio-ac' id='st-ac-row' aria-label='Autocomplete suggestions'></div>";
      h += "<div class='studio-actions'><button class='act' id='st-act-run'" + (d.file ? "" : " disabled title='Forge the chip first — Run tests the forged chip'") + ">Run</button><button class='" + (d.file ? "ghost" : "act") + "' id='st-act-forge'" + (d.file ? " disabled title='Already forged — Save re-forges your changes'" : "") + ">Forge</button><button class='" + (d.file ? "act" : "ghost") + "' id='st-act-save'" + (d.file ? "" : " disabled title='Nothing to save yet — forge the chip first'") + ">Save</button></div>";
      h += "</div>"; // .studio-root
    } else if (chipsTab === "workflows") {
      h += "<p style='color:var(--dim)'>A workflow chains chips together: the first chip runs, its output becomes the next chip's input, and so on — the last chip's output is the result.</p>";
      if (chipMsg) h += "<p>" + esc(chipMsg) + "</p>";
      var wfNameOf = function (key) {
        if (CONFIG.backend === "live") { var hit = (wfData ? wfData.chips : []).filter(function (c) { return c.file === key; })[0]; return hit ? hit.name : key; }
        var def = CHIP_DEFS.filter(function (c) { return c.id === key; })[0]; return def ? def.name : key;
      };
      var wfResult = function (result) {
        if (!result) return "";
        var r = "";
        if (result.error) r += "<p style='color:var(--red)'>" + esc(result.error) + "</p>";
        r += result.steps.map(function (s, i) {
          return (i > 0 ? "<p class='mono' style='text-align:center;color:var(--cy);margin:2px 0'>↓ output flows down ↓</p>" : "") +
            "<div class='wf-step'><b class='mono' style='font-size:11px'>STEP " + (i + 1) + " · " + esc(s.name) + "</b>" +
            (s.input ? "<div class='mono' style='color:var(--dim);font-size:10px;margin-top:4px'>IN · FROM STEP " + i + "</div><pre class='out mono' style='font-size:11px'>" + esc(s.input) + "</pre>" : "<div class='mono' style='color:var(--dim);font-size:10px;margin-top:4px'>IN · — (first step)</div>") +
            "<div class='mono' style='color:var(--dim);font-size:10px;margin-top:4px'>OUT</div><pre class='out mono' style='font-size:11px'>" + esc(s.output) + "</pre></div>";
        }).join("");
        if (result.finalOutput) r += "<div class='card' style='border-color:#34d399'><b class='mono' style='font-size:10px;letter-spacing:.16em;color:var(--dim)'>FINAL OUTPUT</b><pre class='mono' style='white-space:pre-wrap;margin:4px 0 0'>" + esc(result.finalOutput) + "</pre></div>";
        return r;
      };
      if (CONFIG.backend !== "live") {
        h += "<div class='card'><b>New workflow</b><div class='row' style='margin-top:8px'><input class='grow' id='wf-name' type='text' placeholder='Workflow name — e.g. Morning sweep' aria-label='Workflow name'></div>";
        h += "<div class='row' style='margin-top:8px'><input class='grow' id='wf-desc' type='text' placeholder='Description (optional)' aria-label='Workflow description'></div>";
        h += "<div style='margin-top:8px'>" + (mockWfSteps.length ? mockWfSteps.map(function (sid, i) { return "<div class='wf-step'><b class='mono' style='font-size:11px'>" + (i + 1) + ". " + esc(wfNameOf(sid)) + "</b> <span style='color:var(--dim);font-size:11px'>" + (i === 0 ? "runs first" : "← takes step " + i + "'s output") + "</span> <button class='ghost' data-wf-up='" + i + "'>↑</button> <button class='ghost' data-wf-down='" + i + "'>↓</button> <button class='ghost' data-wf-rm='" + i + "'>Remove</button></div>"; }).join("") : "<p style='color:var(--dim)'>No steps yet — add chips below. A workflow needs at least two.</p>") + "</div>";
        h += "<div class='row'><select id='wf-add' class='grow' aria-label='Choose a chip to add as a workflow step'><option value=''>Pick a chip…</option>" + CHIP_DEFS.map(function (c) { return "<option value='" + c.id + "'>" + esc(c.name) + "</option>"; }).join("") + "</select><button class='ghost' id='wf-add-btn'>Add step</button></div>";
        h += "<button class='act' id='wf-save' style='margin-top:8px'>Save workflow</button></div>";
        h += "<h3 style='margin-top:16px'>Saved workflows</h3>";
        h += mockWorkflows.length ? mockWorkflows.map(function (w) {
          return "<div class='card'><b>" + esc(w.name) + "</b>" + (w.description ? " <span style='color:var(--dim)'>" + esc(w.description) + "</span>" : "") + " <button class='act' data-wfrun='" + w.id + "'>Run workflow</button> <button class='ghost' data-wfdel='" + w.id + "'>Delete</button><br><span class='mono' style='font-size:11px;color:var(--dim)'>" + w.steps.map(function (sid) { return esc(wfNameOf(sid)); }).join(" → ") + "</span>" + wfResult(mockWfRuns[w.id]) + "</div>";
        }).join("") : "<p style='color:var(--dim)'>None yet — build the first chain above. (Mock mode keeps workflows in this browser; Live mode saves them on the machine, beside the chips.)</p>";
      } else {
        h += "<div class='card'><b>New workflow</b><div class='row' style='margin-top:8px'><input class='grow' id='wf-name' type='text' placeholder='Workflow name — e.g. Morning sweep' aria-label='Workflow name'></div>";
        h += "<div class='row' style='margin-top:8px'><input class='grow' id='wf-desc' type='text' placeholder='Description (optional)' aria-label='Workflow description'></div>";
        h += "<div style='margin-top:8px'>" + (wfDraftSteps.length ? wfDraftSteps.map(function (fn, i) { return "<div class='wf-step'><b class='mono' style='font-size:11px'>" + (i + 1) + ". " + esc(wfNameOf(fn)) + "</b> <span style='color:var(--dim);font-size:11px'>" + (i === 0 ? "runs first" : "← takes step " + i + "'s output") + "</span> <button class='ghost' data-wf-up='" + i + "'>↑</button> <button class='ghost' data-wf-down='" + i + "'>↓</button> <button class='ghost' data-wf-rm='" + i + "'>Remove</button></div>"; }).join("") : "<p style='color:var(--dim)'>No steps yet — add chips below. A workflow needs at least two.</p>") + "</div>";
        h += "<div class='row'><select id='wf-add' class='grow' aria-label='Choose a chip to add as a workflow step'><option value=''>Pick a chip…</option>" + (wfData ? wfData.chips.map(function (c) { return "<option value='" + esc(c.file) + "'>" + esc(c.name) + " (" + esc(c.file) + ")</option>"; }).join("") : "") + "</select><button class='ghost' id='wf-add-btn'>Add step</button></div>";
        h += "<button class='act' id='wf-save' style='margin-top:8px'>Save workflow</button></div>";
        h += "<h3 style='margin-top:16px'>Saved workflows</h3>";
        if (!wfData) h += "<p style='color:var(--dim)'>Loading workflows from the bridge…</p>";
        else h += wfData.workflows.length ? wfData.workflows.map(function (w) {
          return "<div class='card'><b>" + esc(w.name) + "</b>" + (w.description ? " <span style='color:var(--dim)'>" + esc(w.description) + "</span>" : "") + " <button class='act' data-wfrun='" + w.id + "'>Run workflow</button> <button class='ghost' data-wfdel='" + w.id + "'>Delete</button><br><span class='mono' style='font-size:11px;color:var(--dim)'>" + w.steps.map(function (fn) { return esc(wfNameOf(fn)); }).join(" → ") + "</span>" + wfResult(wfRuns[w.id]) + "</div>";
        }).join("") : "<p style='color:var(--dim)'>None yet — build the first chain above.</p>";
      }
    } else if (CONFIG.backend !== "live") {
      h += "<div class='card'>GitHub chip management runs through the live bridge — switch the backend to Live in Settings and this tab searches GitHub for the navi-chips topic, with install, delete, and update. Mock mode's shelf is empty too: Navi ships with no pre-installed chips in any mode.</div>";
    } else {
      h += "<div class='row'><b>Powered by GitHub · topic: navi-chips</b><span style='color:var(--dim)'>" + (chipCatalog && chipCatalog.fetchedAt ? "searched " + esc(String(chipCatalog.fetchedAt).slice(0, 10)) : chipCatalogBusy ? "searching…" : "not searched yet") + "</span><button class='ghost' id='cat-refresh'>Search NUR</button></div>";
      h += "<p style='color:var(--dim)'>Every public repo tagged navi-chips is a Navi chip. Install one to track it here; when the repo cuts a newer release, the chip offers an update.</p>";
      if (chipMsg) h += "<p>" + esc(chipMsg) + "</p>";
      var nurAll = (chipCatalog && chipCatalog.chips ? chipCatalog.chips : []).filter(function (c) { return c.inCatalog; });
      var nurSaintsN = nurAll.filter(nurIsSaints).length;
      h += "<div class='tabbar' role='tablist' aria-label='NUR chip sources' style='margin:10px 0 8px'><button class='" + (nurTab === "saintssec" ? "act" : "ghost") + "' data-nurtab='saintssec' aria-label='Saints Sec Chips tab'>Saints Sec Chips (" + nurSaintsN + ")</button><button class='" + (nurTab === "community" ? "act" : "ghost") + "' data-nurtab='community' aria-label='Community Chips tab'>Community Chips (" + (nurAll.length - nurSaintsN) + ")</button><button class='" + (nurTab === "local" ? "act" : "ghost") + "' data-nurtab='local' aria-label='Local Chips tab'>Local Chips (" + (wfData ? wfData.chips.length : 0) + ")</button></div>";
      if (nurTab === "community") {
        h += "<div class='row' style='margin-bottom:4px'><label for='nur-search' style='color:var(--dim);font-size:12px'>SEARCH NUR</label><input class='grow' id='nur-search' type='search' value='" + esc(nurQuery) + "' placeholder='Filter community chips by name or description…' aria-label='Search NUR community chips'><button class='ghost' id='nur-clear' style='" + (nurQuery ? "" : "display:none") + "'>Clear</button></div>";
        h += "<p class='mono' id='nur-meta' style='color:var(--dim);font-size:11px;margin:2px 0 6px'>" + esc(nurMetaText()) + "</p>";
      }
      if (nurTab === "local") h += "<div id='nur-list'>" + nurCardsHtml() + "</div>";
      else if (chipCatalogBusy) h += "<p style='color:var(--dim)'>Searching GitHub for navi-chips…</p>";
      else if (chipCatalog && chipCatalog.error) h += "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(chipCatalog.error) + "</div>";
      else if (chipCatalog) {
        if (chipCatalog.warning) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + esc(chipCatalog.warning) + "</div>";
        h += "<div id='nur-list'>" + nurCardsHtml() + "</div>";
      }
    }
  } else if (view === "Vault") {
    h += vaultHtml();
  } else if (view === "CaseFiles") {
    h += caseFilesHtml();
  } else if (view === "ThreatIntel") {
    h += threatIntelHtml();
  } else if (view === "CTFBoard") {
    h += threatIntelHtml();
  } else if (view === "DHD") {
    h += dhdHtml();
  } else if (view === "Doors") {
    h += doorsPageHtml();
  } else if (view === "Mesh") {
    // The Mesh page (0.2.0e Build 10, #196): one calm column —
    // posture sentence, Your door, Lending & borrowing, one
    // card per peer, Roads, Health at the foot (meshPageHtml).
    h += meshPageHtml();
  } else if (view === "Federation") {
    h += federationHtml();
  } else if (view === "FediChat") {
    h += fedichatHtml();
  } else if (view === "Seraph") {
    h += seraphHtml();
  } else if (view === "Dossier") {
    h += dossierHtml();
  } else if (view === "RAG") {
    h += "<h3>RAG · knowledge packs</h3>";
    h += "<div class='tabbar' role='tablist' aria-label='RAG sections' style='margin-bottom:10px'><button class='" + (ragTab === "packs" ? "act" : "ghost") + "' data-ragtab='packs' aria-label='Knowledge packs tab'>Packs</button><button class='" + (ragTab === "studio" ? "act" : "ghost") + "' data-ragtab='studio' aria-label='RAG Studio tab'>RAG Studio</button></div>";
    if (CONFIG.backend === "live" && !ragPacksState && !ragPacksFetching) refreshRagPacks(false);
    if (ragTab === "studio") {
      h += "<p style='color:var(--dim)'>Package documents into a knowledge pack: drag .md/.txt/.pdf files into the drop zone (or click it to upload) — or name a folder on this machine — name and describe the pack, and the Studio lays it down in <span class='mono'>rag-packs/</span> with its documents, its built index, and its metadata, active and ready to use immediately. A PDF contributes its extracted text — the binary itself is never stored. Her answers can draw on it the moment it lands; toggle it off here in the list or in Packs whenever you like.</p>";
      if (CONFIG.backend !== "live") h += "<div class='card'>RAG Studio packages through the live bridge — switch the backend to Live in Settings. The form below is the shape of it.</div>";
      if (ragForgeMsg) h += "<p>" + esc(ragForgeMsg) + "</p>";
      if (ragEdit) h += "<div class='card' style='border-color:var(--cy)'><b>Editing · " + esc(ragEditPrefill ? ragEditPrefill.name : ragEdit.slug) + "</b>" + (ragEdit.sourceKey ? " <span class='mono' style='color:var(--am);font-size:11px'>INSTALLED FROM " + esc(ragEdit.sourceKey) + " — SAVING MARKS IT EDITED LOCALLY</span>" : "") + "<br><span style='color:var(--dim);font-size:12px'>Remove documents, add more below, adjust the name and description — saving writes the new set into this pack's folder and rebuilds its index. Export it from the Packs list to publish your version.</span> <button class='ghost' id='rf-new' aria-label='Stop editing and start a new pack'>New pack instead</button></div>";
      h += "<div class='row'><input class='grow' id='rf-name' type='text' placeholder='Pack name — e.g. Home Notes' aria-label='Pack name'" + (ragEditPrefill ? " value='" + esc(ragEditPrefill.name) + "'" : "") + "></div>";
      h += "<div class='row' style='margin-top:8px'><input class='grow' id='rf-desc' type='text' placeholder='Description — what this pack knows, in one line' aria-label='Pack description'" + (ragEditPrefill ? " value='" + esc(ragEditPrefill.description) + "'" : "") + "></div>";
      h += "<div class='row' style='margin-top:8px'><textarea class='grow mono' id='rf-icon' rows='6' placeholder='Cartridge art (optional) — 20 rows of 20 characters: # accent, o shade, . empty. Your art outranks the book glyph.' aria-label='Pack cartridge art, 20 rows of 20 characters'>" + esc(ragEditPrefill && ragEditPrefill.icon ? ragEditPrefill.icon : "") + "</textarea></div>";
      h += "<div id='rf-drop' tabindex='0' role='button' aria-label='Drop documents here or activate to upload' style='margin-top:10px;border:1px dashed " + (ragDragOver ? "var(--accent)" : "var(--line)") + ";border-radius:8px;padding:18px 12px;text-align:center;cursor:pointer;background:" + (ragDragOver ? "rgba(88,166,255,.12)" : "transparent") + "'><b>" + (ragDragOver ? "Drop the documents to add them" : "Drag documents here") + "</b><br><span style='color:var(--dim);font-size:12px'>.md / .txt / .pdf, as many as you like — or click to upload</span><input id='rf-files' type='file' accept='.md,.txt,.pdf,text/markdown,text/plain,application/pdf' multiple style='display:none' aria-label='Upload documents'></div>";
      if (ragForgeDocs.length && ragEdit) h += ragForgeDocs.map(function (d, i) { return "<div class='card' style='margin-top:6px;padding:8px'><div class='row'><b class='mono grow' style='font-size:12px'>" + esc(d.title) + "</b><span style='color:var(--dim);font-size:11px'>" + (d.pdf_base64 ? "PDF — text extracted on save" : (d.body ? d.body.length + " chars" : "")) + "</span><button class='ghost' data-rfremove='" + i + "' aria-label='Remove document " + esc(d.title) + "'>Remove</button></div>" + (d.pdf_base64 ? "" : "<textarea class='rf-doc-body mono' data-rfdoc='" + i + "' rows='4' style='margin-top:6px;font-size:12px' aria-label='Document text for " + esc(d.title) + "'>" + esc(d.body || "") + "</textarea>") + "</div>"; }).join("");
      else if (ragForgeDocs.length) h += "<p style='color:var(--dim);font-size:12px'>" + ragForgeDocs.length + " selected: " + ragForgeDocs.map(function (d) { return esc(d.title); }).join(", ") + "</p>";
      if (!ragEdit) h += "<div class='row' style='margin-top:8px'><input class='grow' id='rf-dir' type='text' placeholder='…or a folder on this machine — e.g. /home/name/documents (its .md/.txt/.pdf files, subfolders included)' aria-label='Folder of documents on this machine'></div>";
      h += "<button class='act' id='rf-forge' style='margin-top:8px'>" + (ragEdit ? "Save changes · re-index pack" : "Package pack") + "</button>";
      h += "<div class='card' style='margin-top:14px'><b>Publishing a pack</b><ol style='color:var(--dim);margin:8px 0 8px 18px;padding:0'><li>Forge the pack here in RAG Studio.</li><li>On its card in the Packs list, press <b>Edit README</b> if you want your own words on its GitHub page — your edited README is kept with the pack and ships in the export and the upload alike (Restore generated README undoes it).</li><li>Signed in to GitHub? Press <b>Publish to GitHub</b> on the pack's card, check the repo name (pre-filled from the pack's name, editable), and confirm: Navi creates the public repo if it is new, sets the <span class='mono'>navi-rag</span> topic on its own, and uploads the files. An existing repo is updated, and she says so.</li><li>Not signed in? Press <b>Export for GitHub</b> instead and download the ZIP, then create a <b>public GitHub repo</b> yourself, unzip the export at its root, and add the <span class='mono'>navi-rag</span> topic.</li><li>With the ZIP route, the last step is yours: on GitHub, <b>publish the release</b> — the version tag is created with that publish, so use the pack version from the manifest. With Publish to GitHub the release is published for you, knowledge cartridge attached (a pack too big for a picture releases without one, and says so). The Packs catalog finds the repo by its topic, and a newer release is what offers everyone an update.</li></ol><span style='color:var(--dim)'>What's in the export and the upload — the same file set both ways: a <span class='mono'>README.md</span> (the pack's GitHub page; installing skips a root README, so it is never indexed as a document), a <span class='mono'>navi-rag.json</span> manifest (name, version, document list), the built <span class='mono'>index.json</span> as a reference copy (installing Navi rebuilds it locally from the documents), the documents under <span class='mono'>documents/</span>, and a <span class='mono'>.gitignore</span>. The ZIP lands in <span class='mono'>rag-exports/</span>.</span></div>";
    } else if (CONFIG.backend !== "live") {
      h += "<div class='card'>Knowledge packs run through the live bridge — switch the backend to Live in Settings and this tab searches GitHub for the navi-rag topic, with install, delete, update, and per-pack active toggles. The packs folder starts empty in every mode: Navi ships with no pre-installed packs.</div>";
    } else {
      if (!ragCatalog && !ragCatalogBusy) loadRagCatalog();
      h += "<div class='row'><b>On GitHub · topic: navi-rag</b><span style='color:var(--dim)'>" + (ragCatalog && ragCatalog.fetchedAt ? "searched " + esc(String(ragCatalog.fetchedAt).slice(0, 10)) : ragCatalogBusy ? "searching…" : "not searched yet") + "</span><button class='ghost' id='rag-refresh'>Search GitHub</button></div>";
      h += "<p style='color:var(--dim)'>Every public repo tagged navi-rag is a knowledge pack — its .md/.txt/.pdf documents, indexed on this machine at install time. Only <b>active</b> packs feed her answers, and when a pack informs an answer, its pack and document show as a pill under that message — never spoken, and never carried onto messages that did not draw on a pack. Ask her in chat; a bare <span class='mono'>/rag</span> lists what's installed and what's active.</p>";
      h += "<div class='row'><span style='color:var(--dim);font-size:12px'>Have a pack as a picture? A knowledge cartridge installs from the picture alone — its index is built here, on this machine.</span><button class='ghost' id='rag-cart-pick'>Install from a picture…</button><input id='rag-cart-file' type='file' accept='image/png' style='display:none' aria-label='Choose a knowledge cartridge PNG'></div>";
      if (ragMsg) h += "<p>" + esc(ragMsg) + "</p>";
      if (ragCatalogBusy) h += "<p style='color:var(--dim)'>Searching GitHub for navi-rag…</p>";
      else if (ragCatalog && ragCatalog.error) h += "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(ragCatalog.error) + "</div>";
      else if (ragCatalog) {
        if (ragCatalog.warning) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + esc(ragCatalog.warning) + "</div>";
        // Issue #18: the upper list is the GitHub catalog and
        // nothing else. The payload also carries one summary
        // entry per installed pack the search did not return
        // (inCatalog false — e.g. a forged pack's local/…
        // record), and those rendered the same pack a second
        // time up here, with its own Active toggle and Delete,
        // on top of its full card under "On this machine".
        // They no longer render here — the local card below is
        // the one management surface, and it carries the
        // provenance the summary card used to state.
        // Issue #23: the catalog packs wear the chips' flip
        // cards now (ragCardHtml) — same grid, same frame.
        var catPacks = ragCatalog.packs.filter(function (c) { return c.inCatalog; });
        h += catPacks.length ? "<div class='nur-grid'>" + catPacks.map(ragCardHtml).join("") + "</div>" : "<p style='color:var(--dim)'>No repos carry the navi-rag topic right now.</p>";
      }
      if (ragPacksState && ragPacksState.length) {
        // Issue #23: the local cards sit in the same grid and
        // frame as the catalog flip cards — full-width rows of
        // it, since their editors and publish panels need the
        // room. Presentation only: every control below is the
        // same one, bound the same way, as before the makeover.
        h += "<h3 style='margin-top:16px'>On this machine · rag-packs/</h3><div class='nur-grid'>" + ragPacksState.map(function (p) {
          var exp = ragExp[p.slug];
          var pub = ragPub[p.slug];
          var red = ragReadmeEd[p.slug];
          var expHtml = exp ? (exp.error ? "<br><span style='color:var(--am);font-size:12px'>" + esc(exp.error) + "</span>" : "<br><span style='font-size:12px'>Repo ZIP ready: <a class='ghost' href='/api/rag/export-file?name=" + encodeURIComponent(exp.file) + "' download='" + esc(exp.file) + "'>" + esc(exp.file) + "</a></span><br><span class='mono' style='color:var(--dim);font-size:11px'>" + exp.files.map(function (f) { return esc(f); }).join(" · ") + "</span>") : "";
          var cart = ragCart[p.slug];
          var cartHtml = cart ? (cart.error ? "<br><span style='color:var(--am);font-size:12px'>" + esc(cart.error) + "</span>" : "<br><span style='font-size:12px'>Knowledge cartridge ready: <a class='ghost' href='/api/rag/export-file?name=" + encodeURIComponent(cart.file) + "' download='" + esc(cart.file) + "'>" + esc(cart.file) + "</a></span> <span class='mono' style='color:var(--dim);font-size:11px'>" + cart.size + " bytes — one picture; send it inside a .zip so nothing recompresses it</span>") : "";
          return "<div class='card' style='grid-column:1/-1;border-radius:8px;margin-bottom:0'><b>" + esc(p.name) + "</b> <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(p.slug) + "/ · " + (p.source === "github" ? esc(p.fullName) : "local pack" + (p.installedRef && p.installedRef !== "local pack" ? " · " + esc(p.installedRef) : "")) + "</span>" + (p.locallyEdited ? " <span class='mono' style='color:var(--am);font-size:11px'>EDITED LOCALLY" + (p.source === "github" ? " · DIVERGES FROM " + esc(p.fullName) : "") + "</span>" : "") + (p.description ? "<br><span style='color:var(--dim)'>" + esc(p.description) + "</span>" : "") + "<br><span style='color:var(--dim);font-size:12px'>" + p.docCount + " documents · " + p.chunkCount + " indexed chunks · " + (p.active ? "active" : "off") + "</span><br><span class='mono' style='color:var(--dim);font-size:11px'>" + p.documents.map(function (d) { return esc(d); }).join(" · ") + "</span><br><label style='font-size:12px'><input type='checkbox' data-ragtoggle='" + esc(p.fullName) + "'" + (p.active ? " checked" : "") + "> Active — feeds her answers</label> <button class='ghost' data-ragedit='" + esc(p.slug) + "' aria-label='Edit pack " + esc(p.name) + " in RAG Studio'>Edit in RAG Studio</button> <button class='ghost' data-ragdelete='" + esc(p.fullName) + "'>Delete</button><br><label style='font-size:12px'>Version <input id='ragver-" + esc(p.slug) + "' class='mono' value='0.1.0' style='width:70px' aria-label='Export version for " + esc(p.name) + "'></label> <button class='ghost' data-ragexport='" + esc(p.slug) + "'>Export for GitHub</button> <button class='ghost' data-ragcartridge='" + esc(p.slug) + "' aria-label='Export pack " + esc(p.name) + " as a PNG knowledge cartridge'>Export as PNG</button> <button class='ghost' data-ragpub='" + esc(p.slug) + "' aria-label='Publish pack " + esc(p.name) + " to GitHub'>Publish to GitHub</button> <button class='ghost' data-ragreadme='" + esc(p.slug) + "' aria-label='Edit README for pack " + esc(p.name) + "'>Edit README</button>" + expHtml + cartHtml + pubPanelHtml(pub, "rag", p.slug) + readmeEdHtml(red, "rag", p.slug) + "</div>";
        }).join("") + "</div>";
      } else {
        h += "<h3 style='margin-top:16px'>On this machine · rag-packs/</h3><p style='color:var(--dim)'>No packs yet — the folder starts empty. Install one from the catalog above or forge your own in RAG Studio.</p>";
      }
    }
  } else if (view === "ChipDeck") {
    h += deckHtml();
  } else if (view === "PersonaStudio") {
    h += personaStudioHtml();
  } else if (view === "NocturneRow") {
    h += rowViewHtml();
  } else if (view === "WarRoom") {
    h += renderWarRoom();
  } else if (view === "Guardian") {
    h += guardianHtml();
  } else if (view === "GitHub") {
    h += githubViewHtml();
  } else if (view === "Docs") {
    h += "<h3>Documentation</h3>";
    h += docsHomeHtml();
  } else if (view === "Settings") {
    h += "<h3>Settings</h3>";
    // Topic tabs: every setting lives under exactly one.
    h += "<div role='tablist' aria-label='Settings topics' class='tabbar' style='margin-bottom:10px'>" +
      [["operator", "Operator"], ["persona", "Persona"], ["engine", "Engine"], ["appearance", "Appearance"], ["voice", "Voice"], ["github", "GitHub & Backup"], ["system", "System"]].map(function (t) {
        return "<button type='button' role='tab' aria-selected='" + (settingsTab === t[0]) + "' class='" + (settingsTab === t[0] ? "act" : "ghost") + "' data-settab='" + t[0] + "'>" + t[1] + "</button>";
      }).join("") + "</div>";
    if (settingsTab === "appearance") h += "<div class='card'><label>Layout<br><select id='lay' aria-label='Interface layout'><option value='standard'" + (CONFIG.layout !== "lcars" && CONFIG.layout !== "pet" ? " selected" : "") + ">Standard — the shipped console geometry</option><option value='lcars'" + (CONFIG.layout === "lcars" ? " selected" : "") + ">LCARS Mode — the starship layout: elbow cards, pill-stack rail, sweep headers</option><option value='pet'" + (CONFIG.layout === "pet" ? " selected" : "") + ">PET — the handheld layout: Apex as a personal terminal, Navi on the screen, the menu as her chip folder</option></select></label><p style='color:var(--dim)'>Three layouts, independent of the theme below: every palette works in all three. Flipping is a re-render, never a reset — the surface you are on, your place in it, an open case, a half-typed line and every switch all survive the flip, in any direction. The picker lives here in Appearance under all layouts, so the way back is always in its accustomed place. The choice persists in your config like the theme, and rides the settings backup beside it. The PET layout is the flagship pairing with the PET theme below — pick both and the console becomes the device: jack in, and she is on the screen.</p></div>";
    if (settingsTab === "appearance") h += "<div class='card'><label>Theme<br><select id='th' aria-label='Interface theme'><option value='nord'" + (CONFIG.theme === "nord" ? " selected" : "") + ">Nordic dark — Polar Night surfaces, Snow Storm text, Aurora accents, color-coded icons</option><option value='glass'" + (CONFIG.theme === "glass" ? " selected" : "") + ">Dark Liquid Glass — frosted dark glass, cheap blur on the big surfaces</option><option value='terminal'" + (CONFIG.theme === "terminal" ? " selected" : "") + ">Terminal — green on black, the classic console</option><option value='dark'" + (CONFIG.theme === "dark" ? " selected" : "") + ">Signature dark — her console, cyan on near-black</option><option value='light'" + (CONFIG.theme === "light" ? " selected" : "") + ">Light — the same console on pale slate</option><option value='contrast'" + (CONFIG.theme === "contrast" ? " selected" : "") + ">High contrast — pure black, white text, bright signals</option><option value='nocturne'" + (CONFIG.theme === "nocturne" ? " selected" : "") + ">Nocturne Row — rain-slick Rockport night, neon cyan and magenta</option><option value='abyss'" + (CONFIG.theme === "abyss" ? " selected" : "") + ">Abyss — deep-sea black, one bioluminescent lure cyan</option><option value='casefile'" + (CONFIG.theme === "casefile" ? " selected" : "") + ">Case File — warm paper, ink text, evidence-red accents</option><option value='bloodmoon'" + (CONFIG.theme === "bloodmoon" ? " selected" : "") + ">Blood Moon — Sanguinari crimson over black, gold thread</option><option value='phosphor'" + (CONFIG.theme === "phosphor" ? " selected" : "") + ">Phosphor Amber — amber on black, Terminal's warmer sibling</option><option value='lcars'" + (CONFIG.theme === "lcars" ? " selected" : "") + ">LCARS — the starship console: black field, pill bars and elbow cards, the classic accent family with the 2.0 cooler blues</option><option value='pet'" + (CONFIG.theme === "pet" ? " selected" : "") + ">PET — Battle Network: cyber-navy field, Navi cyan, chip yellow, jack-in red, a blueprint grid under it all</option></select></label><p style='color:var(--dim)'>Thirteen palettes over the same style variables — every view, select, and input follows the choice, and it persists in your config like the other settings. Nocturne Row is the default. Nordic dark is the dark Nord family: Polar Night backgrounds, Snow Storm text, Frost and Aurora accents — and every menu icon carries its own color from the palette, in the full menu and the collapsed rail alike. Terminal is green on black. Her markdown answers follow the same palette in Nordic and Terminal too.</p></div>";
    if (settingsTab === "appearance") h += "<div class='card'><h3>Interface motion</h3><div style='display:flex;align-items:center;gap:8px'><button class='switch' id='motion-potato' role='switch' aria-checked='" + (CONFIG.motion === "potato" ? "true" : "false") + "' aria-label='Potato mode'><span class='knob'></span></button><span><b>Potato mode</b></span></div><p style='color:var(--dim)'>For low-power machines — turns off decorative animation across Apex. Menus, panes and views change instantly instead of traveling, and the Dark Liquid Glass theme's backdrop blur is suspended too (its colors stay). Off by default: the full motion language. The choice persists in your config like the theme, and rides the settings backup beside it." + ((window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) ? " Your system asks for reduced motion — Apex honors that over this switch, either way." : "") + "</p></div>";
    if (settingsTab === "appearance") h += "<div class='card'><h3>Interface size</h3><p style='color:var(--dim)'>One scale for the whole interface — words and layout together, the way an operating system's display scale works, so nothing outgrows its row or its rail. (A separate text-size knob would multiply against this one and squeeze fixed rows at the big end; there is deliberately just the one.) Applies the moment you pick it, persists in your config beside the theme, and rides the settings backup with it.</p><div class='row' role='group' aria-label='UI scale'>" + [[1, "100%"], [1.1, "110%"], [1.25, "125%"], [1.5, "150%"]].map(function (o) { return "<button class='" + (Number(CONFIG.uiScale) === o[0] ? "act" : "ghost") + "' data-uiscale='" + o[0] + "' aria-pressed='" + (Number(CONFIG.uiScale) === o[0] ? "true" : "false") + "'>" + o[1] + "</button>"; }).join("") + "</div></div>";
    // Updater (v0.6.30e, #376c): the updater box stands at
    // the TOP of Settings -> System — the first card on the
    // page, before Startup. Its fold, its doors and its
    // apply poll are unchanged; only its seat moved.
    if (settingsTab === "system") h += settingsUpdaterHtml();
    // Phone notifications (v0.7.7e, #415): the card moved
    // here from Settings -> Operator, under the Update
    // section — the operator's placement ruling. The card
    // is the same card, rendering the same door
    // (pushDoorHtml) from the same bridge state
    // (/api/push/state, read by pushRefresh): a device
    // already ringing keeps ringing, and the switch gate
    // holds in the new room — what this page shows, what
    // the bridge holds, and what a reload shows are one
    // truth, refusals named on the door itself.
    if (settingsTab === "system") h += "<div class='card'><h3>Phone notifications \u2014 this device</h3>" + pushDoorHtml() + "<p style='color:var(--dim);font-size:12px;margin:2px 0 0'>The same door stands at the head of the bell panel. A subscription belongs to the node you are connected to: each of your machines keeps its own list, and its own key.</p></div>";
    // Row content notifications (v0.7.8e, #419): the
    // switch for the Row-content bell, seated beside the
    // Phone notifications card — the bell's producer on
    // one side, its phone door on the other. The card
    // renders the bridge's stored setting (rowContentState,
    // off /api/status) and its refusal line stands on the
    // card itself (rowContentMsg) — the switch gate.
    if (settingsTab === "system") h += "<div class='card'><h3>Row content notifications</h3>" + rowContentNotifyHtml() + "</div>";
    if (settingsTab === "system") (function () {
      var b = bootStateCache;
      h += "<div class='card'><h3>Startup \u2014 at boot</h3>";
      if (!b) {
        h += "<p style='color:var(--dim)'>Reading the boot state from the system\u2026</p>";
      } else {
        var line = b.armed ? "Armed \u2014 Apex comes up headless at boot" : "Not armed \u2014 Apex starts when you open it";
        h += "<p style='color:var(--dim)'><b style='color:var(--text)'>" + esc(line) + "</b><br>Bridge service " + bootUnitWord(b.bridgeUnit) + " \u00b7 llamafile service " + bootUnitWord(b.llamafileUnit) + " \u00b7 linger " + (b.linger === true ? "on" : b.linger === false ? "off" : "unknown") + " \u2014 read from this system, never assumed.</p>";
        h += bootButtonHtml("boot-action-settings");
        h += bootMsgHtml();
      }
      h += "</div>";
    })();
    // The Door (Build 2, #173): the trusted-device list lives
    // here in Settings → System AND on the DHD page — one shared
    // renderer (doorDevicesCardHtml), one registry behind it.
    // Sudo Mode (Build 3, #209): the arm switch lives here, and
    // it is a switch-gate surface \u2014 the flip, the bridge's
    // stored state and what a reload shows must agree. Flipping
    // on does not pretend: it reveals the masked prompt ON THIS
    // CARD, and the switch turns on only when the bridge
    // confirms the arm. A refusal (wrong password, cold sudo)
    // degrades honestly right here \u2014 the switch stays off and
    // the reason sits on the same card, never stranded elsewhere.
    if (settingsTab === "system") (function () {
      var st = CONFIG.backend === "live" ? sudoState : (CONFIG.sudo ? { enabled: true, state: "armed" } : { enabled: false, state: "off" });
      var on = !!(st && st.enabled);
      var word = !on ? "Off" : st.state === "armed" ? "Armed \u2014 root" : "On \u2014 timestamp expired";
      h += "<div class='card'><h3>Sudo Mode \u2014 Navi, elevated</h3>";
      h += "<p style='color:var(--dim)'>When armed, the commands Navi runs in chat may run as root. Arming feeds your password <b>once</b> to <span class='mono'>sudo -v</span> \u2014 it is never stored, logged or synced, by the page or the bridge; what persists is sudo's own credential timestamp and one on/off flag. When the timestamp lapses the mode reads <b>Expired</b> and elevated commands refuse honestly until you re-warm. Disarming is instant and total: the flag flips and the timestamp is killed. Every elevated command Navi runs is written to an append-only audit (<span class='mono'>config/sudo-audit.jsonl</span> in the install home), shown read-only below; the audit never rides Sync.</p>";
      h += "<div style='display:flex;align-items:center;gap:8px'><button class='switch' id='set-sudo-sw' role='switch' aria-checked='" + (on ? "true" : "false") + "' aria-label='Sudo mode' " + (sudoArmBusy ? "disabled" : "") + "><span class='knob'></span></button><span><b>" + esc(word) + "</b></span></div>";
      if (on && st.state === "expired") h += "<p style='font-size:12px;color:var(--am)'>sudo's timestamp has lapsed. Elevated commands refuse until you re-warm. <button class='ghost' id='set-sudo-rewarm' style='min-height:44px;padding:6px 10px'>Re-warm</button></p>";
      if (sudoArmOpen && !sudoArmBusy) {
        h += "<div style='margin-top:8px'><label style='color:var(--dim);font-size:12px' for='set-sudo-pw'>Sudo password \u2014 asked once per arm, never kept:</label>" +
          "<div class='row'><input class='grow' id='set-sudo-pw' type='password' autocomplete='off' aria-label='Sudo password for arming sudo mode' placeholder='sudo password'><button class='act' id='set-sudo-arm' style='min-height:44px'>Arm sudo mode</button><button class='ghost' id='set-sudo-cancel' style='min-height:44px'>Cancel</button></div></div>";
      }
      if (sudoArmBusy) h += "<p style='font-size:12px;color:var(--dim)'>Arming\u2026 (a fingerprint reader, if this machine has one, gets its say first.)</p>";
      if (sudoArmError) h += "<p style='font-size:12px;color:var(--red)'>" + esc(sudoArmError) + "</p>";
      if (on) {
        h += "<div style='margin-top:10px'><button class='ghost' id='set-sudo-audit' style='min-height:44px;padding:6px 10px'>" + (sudoAuditEntries ? "Refresh the audit" : "Show the audit") + "</button></div>";
        if (sudoAuditEntries) {
          h += sudoAuditEntries.length ? "<div class='mono' style='font-size:12px;margin-top:8px;max-height:220px;overflow:auto'>" + sudoAuditEntries.slice().reverse().map(function (e) { return "<div>" + esc(new Date((e.ts || 0) * 1000).toLocaleString()) + " \u00b7 " + esc(e.command || "") + " \u00b7 chat " + esc(String(e.chat == null ? "\u2014" : e.chat)) + " \u00b7 exit " + esc(String(e.exit)) + "</div>"; }).join("") + "</div>" : "<p style='color:var(--dim);font-size:12px'>No elevated commands on the record yet.</p>";
        }
      }
      h += "</div>";
    })();
    if (settingsTab === "system") h += doorDevicesCardHtml();
    // Seat (v0.7.9e, #426): the seat card stands after the
    // Door devices card on Settings -> System — who is at
    // the controls, the switch door, and Shotgun's door-code
    // management, all on the one card (seatCardHtml).
    if (settingsTab === "system") h += seatCardHtml();
    // The tracker board's own dropdown (v0.6.28e, #374 v2):
    // its own section in System, beside the door devices —
    // the Doors dash's source is authored here, nowhere else.
    if (settingsTab === "system") h += settingsDoorsHtml();
    // Hardware profile (build .34): what the installer detected on
    // this machine and the runtime settings it chose from it.
    if (settingsTab === "system") (function () {
      var hp = hardwareState && hardwareState.profile ? hardwareState.profile : null;
      h += "<div class='card'><h3>Hardware profile — her runtime settings</h3>";
      if (!hardwareState && CONFIG.backend === "live") {
        h += "<p style='color:var(--dim)'>Loading the profile the installer wrote…</p>";
      } else if (!hp || !hp.detected) {
        h += "<p style='color:var(--dim)'>" + esc((hardwareState && hardwareState.error) || (hp && hp.note) || "No hardware profile is stored yet. Re-detect to profile this machine.") + "</p>";
      } else {
        var d = hp.detected, st = hp.settings || {};
        h += "<p style='color:var(--dim)'>Profiled at install from this machine — not copied from the developer's. Every launch path (this app, the bridge's Connect, the boot service) reads these flags from <span class='mono'>config/navi.config.json</span>; the full detection log is <span class='mono'>hardware-profile.log</span> beside the app. Changes apply the next time the model server starts.</p>";
        h += "<p class='mono' style='font-size:12px'>DETECTED<br>CPU: " + esc(d.cpuModel) + " — " + d.cpuCores + " logical cores" + (d.performanceCores ? ", " + d.performanceCores + " performance" : "") + "<br>RAM: " + Number(d.totalRamGB).toFixed(1) + " GiB<br>GPU: " + (d.gpuPresent ? esc(d.gpuName) + " (" + esc(d.gpuKind) + (d.gpuVramGB != null ? ", " + d.gpuVramGB + " GiB VRAM" : "") + ")" : "none detected") + "<br>OS: " + esc(d.osLabel) + "</p>";
        h += "<p class='mono' style='font-size:12px'>CHOSEN (" + esc(hp.source === "manual" ? "manual override" : "auto — derived at install") + (hp.tierLabel ? " · " + esc(hp.tierLabel) : "") + ")<br>--ctx-size " + st.ctxSize + " · --threads " + st.threads + " · --batch-size " + st.batchSize + (st.gpuLayers > 0 ? " · --n-gpu-layers " + st.gpuLayers : " · GPU layers 0 (CPU only)") + "</p>";
        if (hp.reasoning && hp.reasoning.length) h += "<ul style='color:var(--dim);font-size:12px;margin:6px 0 0 16px'>" + hp.reasoning.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul>";
        if (hp.autoSettings && hp.source === "manual") h += "<p style='color:var(--dim);font-size:12px'>Auto-derived for this hardware was: ctx " + hp.autoSettings.ctxSize + " · threads " + hp.autoSettings.threads + " · batch " + hp.autoSettings.batchSize + " · GPU layers " + hp.autoSettings.gpuLayers + ". Re-detect returns to auto.</p>";
      }
      h += "<div class='row' style='flex-wrap:wrap;gap:6px;margin-top:8px'><label style='font-size:12px'>Threads <input id='hw-thr' type='number' min='1' max='32' style='width:64px' aria-label='Threads override'></label><label style='font-size:12px'>Context <input id='hw-ctx' type='number' min='512' max='65536' step='512' style='width:84px' aria-label='Context size override'></label><label style='font-size:12px'>Batch <input id='hw-bat' type='number' min='32' max='4096' step='32' style='width:72px' aria-label='Batch size override'></label><label style='font-size:12px'>GPU layers <input id='hw-gpu' type='number' min='0' max='99' style='width:64px' aria-label='GPU layers override'></label></div>";
      h += "<div style='margin-top:8px'><button class='act' id='hw-save'>Save override</button> <button class='ghost' id='hw-redetect'>Re-detect hardware</button></div>";
      if (CONFIG.backend !== "live") h += "<p style='color:var(--dim);font-size:12px'>Mock mode: the override and re-detect buttons need the live bridge — in the bench in the Apex space they work against simulated machines. Here, switch to Live to manage the real profile.</p>";
      if (hardwareMsg) h += "<p style='font-size:12px'>" + esc(hardwareMsg) + "</p>";
      h += "</div>";
    })();
    // Row's Own Light moved to Settings -> Persona in
    // v0.6.30e (#376b) — the mode and its weight stand
    // together now. The card, the switch id, the save door
    // and the per-seat key are unchanged; only the room
    // changed.
    // Phone notifications moved to Settings -> System in
    // v0.7.7e (#415) — under the Update section. The card,
    // its door (pushDoorHtml), the subscription machinery
    // and the bell panel's head door are unchanged; only
    // the room changed.
    if (settingsTab === "operator") {
      var opBadgePayload = CONFIG.operatorBadge ? badgeParse(CONFIG.operatorBadge) : null;
      h += "<div class='card'><h3>Your picture &amp; badge</h3>"
        + "<div style='display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap'>"
        + "<img class='m-av' style='width:64px;height:64px' src='" + esc(operatorPictureSrc()) + "' alt='Your chat picture'>"
        + "<div style='flex:1;min-width:220px'><p style='color:var(--dim);margin-top:0'>Your picture rides beside your messages in chat, the way hers rides beside hers. Upload one and it is kept with your profile on this machine and carried in the settings backup. Until you do, a picture generated from your name stands in.</p>"
        + "<div class='row'><button class='ghost' id='op-pic-pick'>Upload a picture…</button><input id='op-pic-file' type='file' accept='image/*' style='display:none' aria-label='Choose your profile picture'>" + (CONFIG.operatorPicture ? " <button class='ghost' id='op-pic-clear'>Use the generated picture</button>" : "") + "</div>"
        + "<p style='color:var(--dim);font-size:12px'>Uploads are trimmed to a 256&times;256 square on this machine before they are kept — the full original never lands in the profile.</p></div></div>"
        + "<h4 style='margin:14px 0 6px'>Operator Badge</h4>"
        + "<p style='color:var(--dim)'>A badge is your self-portrait in the cartridge format — your face in a card-grade frame, with your name (and this node's name) carried inside the picture itself. It is <b>not</b> a credential: nothing anywhere reads a badge to prove who you are, and a damaged payload simply reads as no badge at all. Pick the face — your uploaded picture, or art generated from your name — and mint it. With a badge minted and no picture uploaded, chat wears the badge's face for you.</p>"
        + (CONFIG.operatorBadge ? "<div style='display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap'><img src='" + esc(CONFIG.operatorBadge) + "' alt='Your Operator Badge' style='width:132px;border-radius:8px'><div style='flex:1;min-width:200px'><p style='color:var(--dim);margin-top:0'>" + (opBadgePayload ? "This badge says: <b>" + esc(opBadgePayload.name || "") + "</b>" + (opBadgePayload.node ? " · node <b>" + esc(opBadgePayload.node) + "</b>" : "") + " — self-asserted, as every badge is." : "This badge's payload doesn't parse — it reads as no badge at all, and it harms nothing.") + "</p><div class='row'><button class='ghost' id='op-badge-export'>Export the badge picture</button> <button class='ghost' id='op-badge-clear'>Remove the badge</button></div></div></div>" : "<p style='color:var(--dim)'>No badge yet — mint one below, or slot a badge picture from a file.</p>")
        + "<div class='row' style='margin-top:8px'><button class='ghost' id='op-badge-slot'>Slot a badge from a file…</button><input id='op-badge-file' type='file' accept='image/png' style='display:none' aria-label='Choose an operator badge picture'><span style='font-size:12px;color:var(--dim)'>Minted on another machine? Its badge picture alone slots it here — the same single badge the account sync uses. This node: <b>" + esc(badgeNodeName || "…") + "</b></span></div>"
        + "<div class='row' style='margin-top:8px'><span style='font-size:12px;color:var(--dim)'>Face:</span> <button class='ghost' id='op-badge-face-photo' aria-pressed='" + (badgeFaceChoice === "photo") + "'>My picture</button> <button class='ghost' id='op-badge-face-art' aria-pressed='" + (badgeFaceChoice === "art") + "'>Generated art</button> <button class='act' id='op-badge-mint'>Mint my badge</button></div>"
        + (badgeMsg ? "<p style='font-size:12px'>" + esc(badgeMsg) + "</p>" : "")
        + "</div>";
    }
    if (settingsTab === "operator") h += "<div class='card'><h3>What Navi calls you</h3><p style='color:var(--dim)'>The name or form of address Navi uses whenever she talks to you — stored in the app config, used by her persona and her greetings every time she addresses you. Blank = Operator, the default on a fresh install.</p><div class='row'><input class='grow' id='op-name' type='text' value='" + esc(CONFIG.operatorName || "") + "' placeholder='e.g. Alex — blank means Operator' aria-label='Name Navi uses for the operator'><button class='act' id='op-save'>Save</button></div></div>";
    // About you — memories for Navi (Build 6, #110): the
    // operator's own file — the entries that exist because the
    // operator put them there (added by hand, or saved from
    // chat at the operator's ask). A view over the one memory
    // list, partitioned by the origin every entry already
    // carries; her side of the partition lives under Persona
    // as "Her file — what she keeps".
    if (settingsTab === "operator") {
      var opMem = memory.map(function (m, i) { return { m: m, i: i }; }).filter(function (x) { return x.m.o === "manual" || x.m.o === "trigger"; });
      h += "<div class='card'><h3>About you — memories for Navi</h3><p style='color:var(--dim)'>Facts you handed Navi about you — added by hand here, or saved from chat because you asked. Yours, in your words: true by your say-so, and forgetting one takes it out. What Navi keeps on her own judgment lives in her file, under Persona — together the two files are everything she remembers from chat.</p><div id='memlist'>"
        + (opMem.length ? opMem.map(function (x) { return "<div class='card'>" + esc(x.m.t) + " <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(MEMORY_ORIGIN_LABELS[x.m.o] || "Added by hand") + "</span> <button class='ghost' data-del='" + x.i + "'>Forget</button></div>"; }).join("") : "<p style='color:var(--dim);font-size:12px'>Nothing here yet — add the first fact below.</p>")
        + "</div><div class='row'><input class='grow' id='mem-in' type='text' placeholder='Something Navi should remember…' aria-label='New memory'><button class='act' id='mem-add'>Remember</button></div></div>";
    }
    // Soul and Memory live on the Persona tab, and on
    // no other Settings tab — the editors have exactly one home.
    // (The operator's name moved to the Operator tab in Build 6,
    // #110, with the operator's own memory file.)
    if (settingsTab === "persona") {
      h += engineDownloadCardHtml();
      h += naviIdentityCardHtml();
      h += feedCardHtml();
      // Row's Own Light (v0.6.30e, #376b): the weight
      // switch stands beside Row's Own Mode — same card,
      // same switch, same door (POST
      // /api/settings/rowsown-light), same per-seat key
      // (rowsOwnLight, never synced). The wiring binds by
      // id wherever the card renders, and the flip's
      // confirmation re-renders the whole view, so the
      // switch gate's three-way agreement — the flip, the
      // bridge's stored state, the post-reload view — is
      // judged here exactly as it was judged in System.
      h += rowsLightCardHtml();
      h += "<div class='card'><h3>Persona — Soul</h3><p style='color:var(--dim)'>Your hand on your Navi — who she is, in your words, standing above everything else persona-side. Lives in config/soul.md; the bridge feeds it to the model as her system prompt.</p><textarea id='soul-doc' rows='12' class='mono' style='font-size:12px' aria-label='Soul document — who Navi is'>" + esc(CONFIG.soul || "") + "</textarea><button class='act' id='soul-save' style='margin-top:8px'>Save Soul</button></div>";
      h += "<div class='card'><h3>Persona — Memory</h3><p style='color:var(--dim)'>What Navi carries between sessions. Lives in config/memory.md, beside the Soul.</p><textarea id='mem-doc' rows='9' class='mono' style='font-size:12px' aria-label='Memory document — what Navi carries'>" + esc(CONFIG.memory || "") + "</textarea><button class='act' id='memdoc-save' style='margin-top:8px'>Save Memory</button></div>";
    }
    if (settingsTab === "engine") {
      h += engineSourceCardHtml();
    }
    if (settingsTab === "voice") {
      h += voiceHomeHtml();
    }
    if (settingsTab === "persona") {
    // What she remembers from chat (Build 6, #110): the leash and
    // the proposal queue moved here from Build 4's short-lived
    // Memories tab, beside the Soul and Memory document editors
    // they govern. The Build 4 pointer card is retired — the
    // document editor is on this very tab now, so there is
    // nothing left to point at.
    // How she remembers from chat (build .81, #72): the mode
    // selector, the receipt promise, and anything waiting on
    // the operator's word in Ask first mode.
    h += "<div class='card'><b>How she remembers from chat</b><br><span style='color:var(--dim)'>Tell her to remember something — or tap <b>Save to memory</b> under any message in Chat — and she writes it down and shows you the receipt, word for word. In the default mode she also saves durable facts on her own judgment, in the same reply, with the same receipt and a one-tap Undo. A save that corrects an existing entry replaces it. Secrets are never saved, on any path.</span><div style='margin-top:8px;display:flex;gap:6px;flex-wrap:wrap'>" + [["autonomous", "She saves on her own"], ["ask", "Ask first"], ["trigger", "Only when I say"]].map(function (o) { var on = (CONFIG.memoryMode || "autonomous") === o[0]; return "<button class='" + (on ? "act" : "ghost") + "' data-memmode='" + o[0] + "' aria-pressed='" + on + "' style='min-height:44px'>" + o[1] + "</button>"; }).join("") + "</div>";
    if (memoryProposals.length) {
      h += "<div style='margin-top:10px'><b>Waiting for your word</b>" + memoryProposals.map(function (p) { return "<div class='card' style='margin-top:6px'>“" + esc(p.text) + "”<div style='margin-top:6px'><button class='act' data-memprop='" + p.id + "' aria-label='Save this proposed memory' style='padding:2px 10px'>Save it</button> <button class='ghost' data-mempropno='" + p.id + "' aria-label='Dismiss this proposed memory' style='padding:2px 10px'>Dismiss</button></div></div>"; }).join("") + "</div>";
    }
    h += "</div>";
    // Her file — what she keeps: the entries that exist by her
    // judgment (saved on her own call, and her corrections) —
    // the other half of the origin partition. No add row: she
    // authors these, in chat, under the leash above.
    var herMem = memory.map(function (m, i) { return { m: m, i: i }; }).filter(function (x) { return x.m.o === "autonomous" || x.m.o === "correction"; });
    h += "<h3 style='margin-top:16px'>Her file — what she keeps</h3><p style='color:var(--dim)'>Entries that exist because Navi judged them worth keeping — saved on her own call in chat, or corrections she made to an earlier line. Facts you handed her live in your file, under Operator.</p>";
    h += "<div id='memlist'>" + (herMem.length ? herMem.map(function (x) { return "<div class='card'>" + esc(x.m.t) + " <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(MEMORY_ORIGIN_LABELS[x.m.o] || "From chat — her call") + "</span> <button class='ghost' data-del='" + x.i + "'>Forget</button></div>"; }).join("") : "<p style='color:var(--dim);font-size:12px'>Nothing here yet — what she saves on her own call in chat will land here.</p>") + "</div>";
    }
    if (settingsTab === "github") {
      // The latched terminal failure is not refired by a
      // render (2026-12-11): a shapeless answer — the
      // door's named refusal — leaves the state null
      // forever, so an unguarded refire spun the tab on
      // "Loading…" and kept clearing the very error the
      // card exists to paint. The card's Retry is the
      // explicit act that asks again.
      if (!githubState && !githubFetching && !githubLoadError) fetchGithub(true);
      // v0.11.6e: the GitLab road's state rides the same
      // latch discipline — behind the door it is the state
      // that stands, and the tab lights up from it.
      if (!gitlabState && !gitlabFetching && !gitlabLoadError) fetchGitlab(true);
      h += githubSettingsHtml();
    }
    if (settingsTab === "system") h += "<div class='card'><h3>Installed commands · autocomplete</h3>";
    if (CONFIG.backend === "live") {
      h += "<p style='color:var(--dim)'>Live mode: autocomplete comes from bridge.py's scan of this machine's real PATH — " + (liveCommands ? liveCommands.length + " commands found." : "scanning…") + " The built-in default set is always offered too.</p>";
    } else {
      h += "<p style='color:var(--dim)'>Mock mode: autocomplete = the built-in default set plus these installed commands. Install one and it starts completing in the chat composer.</p>";
      h += "<div>" + (CONFIG.installed || []).map(function (n) { return "<span class='chipbtn' style='cursor:default'>" + esc(n) + " <button class='ghost' style='padding:0 4px' data-uninst='" + esc(n) + "' aria-label='Uninstall " + esc(n) + "'>×</button></span>"; }).join("") + "</div>";
      var avail = CATALOG.filter(function (c) { return (CONFIG.installed || []).indexOf(c.name) < 0; });
      if (avail.length) h += "<div style='margin-top:8px'>" + avail.map(function (c) { return "<button class='ghost' data-inst='" + c.name + "' style='margin:0 4px 4px 0'>Install " + c.name + "</button>"; }).join("") + "</div>";
      h += "<div class='row' style='margin-top:8px'><input class='grow' id='cmd-custom' type='text' placeholder='Register your own — e.g. theharvester' aria-label='Custom command name'><button class='act' id='cmd-add'>Install custom</button></div>";
    }
    h += "</div>";
    // 0.2.0e Build 10 (#196): the Updater folds into System as
    // its own dropdown, and the Current Version Notes are the
    // final block at the bottom of the System menu. The fold
    // itself moved to the TOP of the page in v0.6.30e
    // (#376c); the Notes still close it, here.
    if (settingsTab === "system" && CONFIG.backend === "live") h += updaterCurrentHtml();
  }
  if (view === "Docs") docsCaptureNav();
  } catch (e) { viewBuildError = e; }
  if (viewBuildError) {
    h = "<div class='card' style='border-color:var(--red);color:var(--red)'><b>" + esc(view) + " could not be built.</b> " + esc(String((viewBuildError && viewBuildError.message) || viewBuildError)) + "<br>The rest of Apex is unaffected — choose any other destination. If this view keeps failing, the fault is in this view alone." + (lastGoodView && lastGoodView !== view ? " <button type='button' class='ghost' id='view-fallback-back'>Back to " + esc(lastGoodView) + "</button>" : "") + "</div>";
  }
  // v0.9.4e scroll discipline: the standing thread's position
  // is read BEFORE the rebuild takes its element away — the
  // at-foot fact and the offset are the paint's orders below.
  var chatScroll = null;
  if (view === "Chat" && !viewBuildError) {
    var oldMsgs = document.getElementById("msgs");
    if (oldMsgs) chatScroll = { top: oldMsgs.scrollTop, atFoot: (oldMsgs.scrollHeight - oldMsgs.scrollTop - (oldMsgs.clientHeight || oldMsgs.offsetHeight || 0)) < 40 };
  }
  mainEl.innerHTML = h;
  if (!viewBuildError) lastGoodView = view;
  syncNav();
  // Portal the article reader to <body> while it is open
  // (Build 10, #196): outside the view root's scroll and
  // animation ancestry, its fixed sheet anchors to the
  // viewport on every door. The Build 9 shape rendered it
  // inside the page-flow column — on a phone the shade
  // painted the screen while the panel sat mid-document,
  // off-screen: gray, and no article.
  var _wrp = document.getElementById("wire-reader");
  if (_wrp && _wrp.parentNode !== document.body) {
    var _wrs = document.getElementById("wire-reader-shade");
    if (_wrs) document.body.appendChild(_wrs);
    document.body.appendChild(_wrp);
    bindWireReaderClose();
  }
  document.body.classList.toggle("reader-open", !!_wrp);
  // The FediChat overlays (#270) ride the same road: the tray
  // and the About & settings window are generated inside the
  // view's markup and anchor fixed to <body>, like the reader.
  ["fc-shade", "fc-tray", "fc-win"].forEach(function (id) {
    var n = document.getElementById(id);
    if (n && n.parentNode !== document.body) document.body.appendChild(n);
  });
  if (document.getElementById("fc-tray") || document.getElementById("fc-win")) bindFedichatOverlays();
  // The Vault's create sheet (#279) rides the same road.
  ["vault-shade", "vault-sheet"].forEach(function (id) {
    var n = document.getElementById(id);
    if (n && n.parentNode !== document.body) document.body.appendChild(n);
  });
  if (document.getElementById("vault-sheet")) bindVaultSheet();
  if (document.getElementById("seraph-root")) bindSeraph();
  // v0.9.4e: the view-entrance motion plays ONLY on a
  // genuine view/tab change, so switching still glides.
  // Through v0.9.3e it replayed on EVERY render — every
  // send, every reply landing, every background converge
  // faded and rose the whole window (Alex's field report,
  // Live Test Three: "the flickering... its the whole
  // window"). A same-view repaint now paints still.
  var paintKey = view + "|" + (view === "Settings" ? settingsTab : "");
  if (paintKey !== lastPaintedViewKey) {
    lastPaintedViewKey = paintKey;
    mainEl.classList.remove("view-in");
    void mainEl.offsetWidth;
    mainEl.classList.add("view-in");
  }
  // Chat view: the sidebars stay fixed and only the thread scrolls —
  // main becomes a flex frame and #msgs is its scrolling region.
  mainEl.classList.toggle("chat-view", view === "Chat");
  mainEl.classList.toggle("docs-view", view === "Docs");
  mainEl.classList.toggle("vault-view", view === "Vault");
  mainEl.classList.toggle("vault-reading", view === "Vault" && vaultReader && !!vaultSel);
  mainEl.classList.toggle("fedichat-view", view === "FediChat");
  mainEl.classList.toggle("warroom-view", view === "WarRoom");
  wire();
  if (view === "Docs") docsRestoreNav();
  if (view === "Chat" && !viewBuildError) {
    watchShellSession();
    wireShellUi();
    wireOperationCards(mainEl);
    messages.forEach(function (m) { if (m.operation && (m.operation.state === "running" || m.operation.state === "waiting")) watchOperation(m.operation.id); });
    var msgsEl = document.getElementById("msgs");
    if (msgsEl) {
      // v0.9.4e: the War Room transcript's at-foot law,
      // brought to Chat — follow the foot only when the
      // operator was already there or this paint follows
      // their own send; a background render preserves the
      // offset they were reading at.
      if (!chatScroll || chatScroll.atFoot || chatOwnSendPaint) msgsEl.scrollTop = msgsEl.scrollHeight;
      else msgsEl.scrollTop = chatScroll.top;
    }
    chatOwnSendPaint = false;
    if (keepChatFocus) {
      var chatIn = document.getElementById("chat-in");
      if (chatIn) {
        chatIn.focus();
        try { chatIn.setSelectionRange(chatIn.value.length, chatIn.value.length); } catch (e) {}
      }
      chatFocusWanted = false;
    }
  }
}
function sendChat(text) {
  if (!text && !pendingUpload) return;
  // v0.9.4e: this paint follows the operator's own send —
  // the thread follows it to the foot (render()'s scroll
  // discipline reads and consumes the flag).
  chatOwnSendPaint = true;
  if (pendingUpload) {
    var up = pendingUpload;
    pendingUpload = null;
    uploads.push({ name: up.name, kind: up.kind, size: up.size, at: new Date().toISOString(), chat: activeChat().title });
    persistUploads();
    if (up.kind === "text") {
      var body = up.text.length > 20000 ? up.text.slice(0, 20000) + "\n… (truncated at 20,000 characters)" : up.text;
      text = (text ? text + "\n\n" : "") + "[Attached file: " + up.name + "]\n" + body;
    } else {
      text = (text ? text + " " : "") + "[Attached image: " + up.name + " — stored with this chat for reference. The local model is text-only, so it is referenced by name, not seen.]";
    }
  }
  if (!text) return;
  // Firing a line hands the composer its focus back (see render()):
  // the operator keeps typing without clicking into the bar again.
  chatFocusWanted = true;
  // /cls (0.1.9e Build 11, issue #133): clearing the chat is a
  // composer command now — the retired Clear chat button's work,
  // done identically: the thread empties, this chat's fold state
  // goes with it, the store persists, the view re-renders. It is
  // intercepted here, before the latch flips and before the line
  // is pushed, so a /cls never lands in the thread it clears,
  // never reaches the model or the shell, and never enters the
  // command history — and it works in either latch, model
  // running or not. The whole line must be the command: a longer
  // line that merely starts with it routes as it always has.
  if (/^\s*\/(cls|clear)\s*$/i.test(text)) {
    messages.length = 0;
    // v0.6.3e (#318): a clear of the MAIN thread is a synced
    // act, not a local shrug — stamp the clear epoch on the
    // record before the persist carries it, so convergence on
    // every seat honors the emptied state over any copy of the
    // pre-clear thread, however new it claims to be.
    // v0.6.19e (#365): EVERY thread's clear is a synced act
    // now — the bridge records the stamp as an account-stamped
    // clear tombstone at the store door, and the tombstone —
    // not the emptied record alone — is what convergence on
    // every seat honors.
    var _ac = activeChat();
    if (_ac) { _ac.clearedAt = Date.now(); _ac.clearedBy = ""; }
    Object.keys(chatFoldState).forEach(function (k) { if (k.indexOf(String(activeChatId) + ":") === 0) delete chatFoldState[k]; });
    persist(); render();
    return;
  }
  // A $ / > prefix flips the latch to match, so the quick way to
  // switch and the toggles never disagree afterwards.
  if (text.charAt(0) === "$") chatMode = "cli";
  else if (text === ">" || text.indexOf("> ") === 0) chatMode = "navi";
  persistChatMode();
  if (CONFIG.backend === "live" && chatMode === "cli" && !/^\s*\/(chip|rag)\b/i.test(text) && !isDhdChatIntent(text)) {
    // Build 4 (#214): CLI Mode \u2014 a CLI-latched line types
    // into this chat's standing shell session instead of
    // running as a one-shot command. Chip invocations and DHD
    // intents keep their own roads, exactly as they did under
    // the old latch; a > prefix already flipped the latch back
    // to Navi above, so it never reaches here.
    sendLineToShellSession(text);
    return;
  }
  messages.push({ who: "YOU", text: text, exec: null, ts: Date.now() });
  persist(); render();
  try {
    var _isChipLine = /^\s*\/(chip|rag)\b/i.test(text);
    if (!_isChipLine) {
      var _rr = routeOfLine(text, chatMode);
      // v0.9.2e: a line enters the command history when it
      // ROUTES to the CLI — the bridge executes it on the
      // model road, or the shell branch below runs it. The
      // old condition also filed every Navi line whenever the
      // local server was stopped, because those lines were
      // (wrongly) executed as commands; under the engine
      // gate below they never are.
      if (_rr.kind === "cli") cliHistoryAppend(_rr.command || String(text).replace(/^\$\s*/, ""));
    }
  } catch (e) {}
  if (CONFIG.backend === "live" && isDhdChatIntent(text)) {
    // DHD chat operations are bridge work, not model work: they
    // route to /api/chat even while the model is disconnected, so
    // command-line mode cannot swallow the request as a shell line.
    naviThinking = true; render();
    liveChat(text).then(function (r) { naviThinking = false; if (r && r.modelState) { modelStateNotice = { state: r.modelState, note: r.modelStateNote || null }; render(); return; } messages.push({ who: "NAVI", text: r.text, exec: r.exec, sources: r.sources || null, shard: r.shard || null, operation: r.operation || null, ts: Date.now() }); persist(); render(); })
      .catch(function () { naviThinking = false; messages.push({ who: "NAVI", text: "The bridge could not be reached to run that DHD operation.", exec: null, ts: Date.now() }); persist(); render(); });
    return;
  }
  // v0.9.2e (Live Test Two, Defect 1): the shell branch below
  // is entered ONLY by a line on a seat whose engine cannot
  // answer it. The old gate read nothing but llama.status —
  // a LOCAL-llamafile-only fact — so on a Mesh seat (local
  // server stopped BY DESIGN) every Navi-mode question was
  // silently diverted into /bin/sh ("Are you there?" →
  // "Are: not found"), and on the field seat the diverted
  // line's failure never even painted. The gate now reads
  // the same engine truth as the presence bar and the chat
  // banner: Mesh arranged or a founding join pending → the
  // bridge answers the turn (a borrow, or a named state); a
  // line the operator routed to Navi ALWAYS rides the model
  // path, where a stopped local engine is the bridge's named
  // model state — never a silent shell divert. What remains
  // for the shell branch is what it was always for: a
  // CLI-routed line on a seat with no model path answering.
  var _toShell = llama.status !== "running";
  if (_toShell && CONFIG.backend === "live") {
    if (!engineCliTruth()) _toShell = false;
    else {
      var _sroute = null;
      try { _sroute = routeOfLine(text, chatMode); } catch (e) {}
      if (_sroute && _sroute.kind === "navi") _toShell = false;
    }
  }
  if (_toShell) {
    // Command-line mode: no model path can answer — the text IS the command.
    // Chips are local code, though: an invocation still runs its chip,
    // with or without the model.
    if (CONFIG.backend === "live" && (/^\s*\/chip\b/i.test(text) || /^\s*run\b/i.test(text))) {
      naviThinking = true; render();
      liveChat(text).then(function (r) { naviThinking = false; messages.push({ who: "NAVI", text: r.text, exec: r.exec, ts: Date.now() }); persist(); render(); })
        .catch(function () { naviThinking = false; messages.push({ who: "NAVI", text: "The bridge could not be reached to run that chip.", exec: null, ts: Date.now() }); persist(); render(); });
      return;
    }
    var mockChip = CONFIG.backend === "mock" ? matchChipText(text, CHIP_DEFS) : null;
    if (mockChip) {
      naviThinking = true; render();
      setTimeout(function () { naviThinking = false; messages.push({ who: "NAVI", text: "Slotted in " + mockChip.name + " and ran it — here's what it gave me:", exec: { command: "chip " + mockChip.id, output: mockChip.output, exit_code: 0 }, ts: Date.now() }); persist(); render(); }, 350);
      return;
    }
    var cmd = text.replace(/^\$\s*/, "");
    var eff = CONFIG.sudo && cmd.indexOf("sudo") !== 0 ? "sudo " + cmd : cmd;
    if (CONFIG.backend === "live") liveShell(cmd).then(function (r) { messages.push({ who: "SHELL", text: "", exec: { command: r.command, output: r.output, exit_code: r.exit_code }, ts: Date.now() }); persist(); render(); })
      // v0.9.2e: the catch this call never had. A rejected
      // fetch or a non-JSON answer used to fail SILENTLY —
      // no block, no error, no terminal state, the line
      // simply vanished (Live Test Two). The failure now
      // paints as itself: a block that names the command as
      // never run, so the thread always reaches a visible
      // end and the composer stays usable.
      .catch(function (e) { messages.push({ who: "SHELL", text: "", exec: { command: cmd, output: "The command never ran — the bridge did not answer the shell door (" + ((e && e.message) || "no response") + "). Nothing was executed; the line is yours to send again.", exit_code: 1 }, ts: Date.now() }); persist(); render(); });
    else setTimeout(function () { messages.push({ who: "SHELL", text: "", exec: { command: eff, output: mockShell(cmd), exit_code: 0 }, ts: Date.now() }); persist(); render(); }, 100);
    return;
  }
  naviThinking = true; render();
  var done = function (r) {
    naviThinking = false;
    modelStateNotice = null; // a real answer landed — readiness is proven, the notice's work is done
    // A CLI-routed line files as a bare terminal block — the raw
    // output, no model framing around it.
    if (r.mode === "cli" || r.mode === "command-line") messages.push({ who: "SHELL", text: "", exec: r.exec, ts: Date.now() });
    else {
      // v0.7.0e (#381): her reply carries a stamp like every
      // other line in the thread — an unstamped line is
      // unorderable against clear epochs and merge sorts,
      // and the reply-leg cannot travel on equal standing
      // with the operator's (stamped) turns without one.
      var nm = { who: "NAVI", text: r.text, exec: r.exec, sources: r.sources || null, shard: r.shard || null, operation: r.operation || null, mesh: r.mesh || null, ts: Date.now() };
      // Navi Mesh (build .85): the first mesh-served reply of a
      // session raises the notice card under the message — the
      // operator should never learn borrowing happened only from
      // a footnote.
      if (r.mesh && r.mesh.servedBy === "mesh" && !meshBorrowNoticed) { nm.meshFirst = true; meshBorrowNoticed = true; }
      // Memory from chat (build .81, #72): a reply can carry
      // memory work as payload data — file it against the store
      // and hang the receipts on this message.
      if (r.memorySaves || r.memoryRefused) { var rcs = applyMemorySaves(r.memorySaves, r.memoryRefused); if (rcs.length) nm.memoryReceipts = rcs; }
      // Her own case filings (Build 15, #161): the bridge filed
      // them before answering; the receipt hangs on this message,
      // in the thread where the filing happened.
      if (r.caseFilings && r.caseFilings.length) nm.caseFilings = r.caseFilings;
      // Her case logging (Build 2, #199): the receipt for what
      // she logged into the bound case's registers hangs on
      // this message the same way.
      if (r.caseLog) nm.caseLog = r.caseLog;
      // v0.10.6e (#553): a spoken reply that was asked for
      // and refused is NAMED under the reply — until this
      // build the bridge's spoken verdict rode the payload
      // into a field no surface read, so a seat could go
      // text-only with nothing anywhere saying why.
      if (r.spoken && r.spoken.ok === false && r.spoken.error) nm.spokenError = r.spoken.error;
      // Starting a case from chat (v0.4.5e, #241): the
      // intake receipt — the case she opened, what the bridge
      // filed, and the door into the case's own chat — hangs
      // on this message the same way.
      if (r.caseIntake) nm.caseIntake = r.caseIntake;
      messages.push(nm);
    }
    persist(); render(); if (CONFIG.backend !== "live" && CONFIG.speakReplies && r.text) mockSpeak(r.text);
  };
  if (CONFIG.backend === "live") liveChat(text, CONFIG.speakReplies).then(function (r) {
    // v0.6.10e (#278): a named model state renders as itself —
    // a system notice in the thread, not a Navi message, and
    // never the red error form. It is not pushed into messages:
    // it is not part of the conversation, and it must never be
    // saved or synced as if she had spoken.
    if (r && r.modelState) { naviThinking = false; modelStateNotice = { state: r.modelState, note: r.modelStateNote || null }; render(); return; }
    done(r);
  }).catch(function (e) { done({ text: "Live backend error: " + e.message + (bridgeStale ? " — the bridge answering on port " + BRIDGE_PORT + " is an older build than this dashboard (see BRIDGE OUT OF DATE in the status column): fully quit the app and relaunch it so the current bridge takes over." : " — is bridge.py and the llamafile server running?"), exec: null }); });
  else setTimeout(function () { var mr = mockChat(text); if (!mr.exec && !mr.memorySaves && !mr.memoryRefused) { var cap = jsMemoryCapture(text); if (cap) { mr.memorySaves = cap.saves; mr.memoryRefused = cap.refused; } } done(mr); }, 450);
}
