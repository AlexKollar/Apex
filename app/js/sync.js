"use strict";
// sync.js: Account sync through the Operator Badge, boot arm and disarm, the
// sync bar, and the boot mode.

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
  if (["dark", "light", "contrast", "nord", "terminal", "glass", "nocturne", "abyss", "casefile", "bloodmoon", "phosphor", "lcars", "pet"].indexOf(d.theme) !== -1) CONFIG.theme = d.theme;
  if (d.layout === "lcars" || d.layout === "standard" || d.layout === "pet") CONFIG.layout = d.layout;
  if (d.motion === "potato" || d.motion === "full") CONFIG.motion = d.motion;
  if ([1, 1.1, 1.25, 1.5].indexOf(Number(d.uiScale)) !== -1) CONFIG.uiScale = Number(d.uiScale);
  if (typeof d.operatorPicture === "string" && /^data:image\//.test(d.operatorPicture) && d.operatorPicture.length <= 420000) CONFIG.operatorPicture = d.operatorPicture;
  if (typeof d.operatorBadge === "string" && /^data:image\//.test(d.operatorBadge) && d.operatorBadge.length <= 420000) CONFIG.operatorBadge = d.operatorBadge;
  saveCfg(); applyTheme(); applyMotion(); applyLayout(); applyUiScale(); refreshSeedGreeting();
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

/* ------------------- Boot arm/disarm (#159) ------------------- */
// One handler, one state cache, two surfaces: the status
// column's Servers -> Boot row (the home) and Settings ->
// System's Startup card both render from bootStateCache and
// both call bootAction(). After any action the bridge's answer
// carries its fresh re-read, and render() re-fetches /api/status
// on top of that \u2014 the state shown is the system's, never the
// button's hope.
var bootBusy = false, bootMsg = "", bootLingerCmd = "", bootStateCache = null;
var bootFetching = false;
function bootUnitWord(s) { return s === "enabled" ? "enabled" : s === "disabled" ? "not enabled" : "unknown"; }
function bootButtonHtml(id) {
  var armed = !!(bootStateCache && bootStateCache.armed);
  var label = bootBusy ? "Working\u2026" : armed ? "Disarm \u2014 don't start at boot" : "Arm at boot";
  return "<button type='button' id='" + id + "' class='ghost boot-action-btn' data-action='" + (armed ? "disarm" : "arm") + "' style='min-height:44px;margin-top:8px'" + (bootBusy ? " disabled" : "") + ">" + esc(label) + "</button>";
}
function bootMsgHtml() {
  var out = "";
  if (bootMsg) out += "<div class='boot-msg'>" + esc(bootMsg) + "</div>";
  if (bootLingerCmd) out += "<div class='boot-linger-cmd'>Linger still needs one command from a terminal: <span class='mono'>" + esc(bootLingerCmd) + "</span></div>";
  return out;
}
function bootAction() {
  if (bootBusy) return;
  var armed = !!(bootStateCache && bootStateCache.armed);
  bootBusy = true;
  render();
  fetch(armed ? "/api/boot/disarm" : "/api/boot/arm", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      bootStateCache = (j && j.boot) || bootStateCache;
      bootMsg = (j && j.message) || (j && j.ok ? "Done \u2014 the state above is what the system reports now." : "The system did not take it \u2014 the state above is what it reports now.");
      bootLingerCmd = (j && j.lingerCommand) || "";
      bootBusy = false;
      render();
    })
    .catch(function () {
      bootMsg = "The bridge didn't answer \u2014 nothing was changed.";
      bootBusy = false;
      render();
    });
}

/* ------------------- The sync bar (v0.4.10e, #254) ------------------- */
// The head of the status pane, in the seat #250 vacated. Two
// faces, both read from the bridge's sync record on the status
// poll — never from window-local guesses: at rest, "System
// Synced" with the last round's receipt hanging beneath it;
// while a round runs (any trigger — button, app start, DHD
// session, Mesh contact), the phase the bridge reports, its
// segments lit in order, counts only where the bridge
// measures them. A phase that has not advanced in 25 seconds
// names its stall and the honest reason per leg; a failed
// round names its failure on the bar until the next round.
function syncReceiptText(receipt) {
  var c = (receipt && receipt.counts) || {};
  var bits = [];
  if (c.mergedMessages) bits.push(c.mergedMessages + " message" + (c.mergedMessages === 1 ? "" : "s") + " merged into the main thread");
  if (c.foldedGhosts) bits.push(c.foldedGhosts + " ghost thread" + (c.foldedGhosts === 1 ? "" : "s") + " folded in");
  if (c.pairsRepaired) bits.push(c.pairsRepaired + " case/chat pair" + (c.pairsRepaired === 1 ? "" : "s") + " made whole");
  (c.gapTitles || []).forEach(function (t) { bits.push("the chat of “" + t + "” folded away — its case didn't cross"); });
  if (c.tombstones) bits.push(c.tombstones + " deletion" + (c.tombstones === 1 ? "" : "s") + " honored");
  if (c.chatsAdded) bits.push(c.chatsAdded + " chat" + (c.chatsAdded === 1 ? "" : "s") + " arrived");
  // v0.5.13e (#262): shells are named on the bar, not buried —
  // an arrival verified short of its declared substance says
  // so until a fuller copy heals it.
  (c.incomplete || []).forEach(function (t) { bits.push(t + " arrived incomplete — a fuller copy heals it"); });
  // v0.5.1e (#257): the landing names its road and the time it
  // measured — "landed in 3s via Mesh — <peer>", or the repo
  // road in its own words. A receipt from an older build
  // carries neither field and reads exactly as it always has.
  var tail = "";
  if (receipt && (receipt.route || typeof receipt.durationMs === "number")) {
    var via = receipt.route ? (receipt.route.indexOf("Mesh") === 0 ? "via " + receipt.route : "via the backup repo") : "";
    var dur = (typeof receipt.durationMs === "number" && receipt.durationMs >= 0) ? " in " + syncDurText(receipt.durationMs) : "";
    if (via || dur) tail = "landed" + dur + (via ? " " + via : "");
  }
  if (!bits.length) return "Last sync: nothing changed." + (tail ? " " + tail.charAt(0).toUpperCase() + tail.slice(1) + "." : "");
  return "Last sync: " + bits.join(" · ") + (tail ? " · " + tail : "") + ".";
}
function syncDurText(ms) {
  if (ms < 1000) return "<1s";
  return Math.round(ms / 1000) + "s";
}
function syncStatHtml(live) {
  // v0.6.30e (#376a): the Sync segment wears the standard
  // stat shell, so its bottom break matches every other
  // segment's — before, the bar stood borderless and Sync
  // ran into FediNet with no break at all.
  var s = renderSyncBar(live);
  return s ? "<div class='stat'>" + s + "</div>" : "";
}
function renderSyncBar(live) {
  if (CONFIG.backend !== "live") return "";
  var sync = (live && live.sync) || null;
  var prog = (sync && sync.progress) || null;
  var receipt = (sync && sync.receipt) || null;
  var inner;
  if (prog && prog.active) {
    var names = { fetch: "Fetching", merge: "Merging", write: "Writing" };
    var label = names[prog.phase] || "Syncing";
    var since = (typeof prog.phaseAt === "number" && prog.phaseAt) || (typeof prog.startedAt === "number" && prog.startedAt) || 0;
    var secs = since ? Math.max(0, Math.floor(Date.now() / 1000 - since)) : 0;
    var stalled = secs >= 25;
    var order = ["fetch", "merge", "write"];
    var cur = order.indexOf(prog.phase);
    var segs = order.map(function (p, i) { return "<span class='sync-seg" + (i < cur ? " done" : i === cur ? " now" : "") + "'></span>"; }).join("");
    var sub = label;
    if (prog.phase === "write" && prog.counts && prog.counts.filesTotal) sub += " · " + (prog.counts.filesWritten || 0) + " of " + prog.counts.filesTotal + " files";
    if (stalled) {
      var why = prog.phase === "fetch" ? "no answer from the other side yet"
        : prog.phase === "write" ? "the write has not finished"
        : "the merge is taking a while on this machine";
      sub = "Still " + label.toLowerCase() + " after " + secs + "s — " + why + ". It will land or name its failure.";
    }
    inner = "<div class='sync-bar" + (stalled ? " stalled" : "") + "'><span class='dot' style='background:var(--am)'></span><span class='sync-bar-label'>Syncing — " + label + "</span></div>" +
      "<div class='sync-track'>" + segs + "</div><div class='sync-bar-sub'>" + esc(sub) + "</div>";
  } else if (receipt && receipt.ok === false) {
    inner = "<div class='sync-bar failed'><span class='dot' style='background:var(--red)'></span><span class='sync-bar-label'>Sync didn't land — " + esc(receipt.message || "the round failed") + "</span></div>";
  } else {
    var ago = sync && sync.lastSyncEpoch ? " · " + syncAgoText(sync.lastSyncEpoch) : "";
    inner = "<div class='sync-bar'><span class='dot' style='background:#34d399'></span><span class='sync-bar-label'>System Synced</span><span class='sync-bar-ago'>" + ago + "</span></div>" +
      (receipt ? "<div class='sync-bar-sub'>" + esc(syncReceiptText(receipt)) + "</div>" : "");
  }
  // v0.7.1e (#395): no .stat shell of its own here — this
  // div stands INSIDE syncStatHtml's .stat, and two nested
  // bordered shells drew TWO divider lines in the gap
  // before FediNet. The outer shell's border-bottom is
  // the one divider the rail keeps there.
  return "<div style='padding-bottom:10px'>" + inner + "</div>";
}

/* ------------------- Boot mode, read live (#142) ------------------- */
function renderBootStatus(boot) {
  if (boot) bootStateCache = boot;
  if (CONFIG.backend !== "live" || !boot) return "";
  // v0.4.10e (#250): the BOOT section follows Settings. When
  // the startup mode Settings holds is not boot mode, the pane
  // does not render the section at all; when it is, the
  // section renders exactly as it always has — its states
  // read from the system, never assumed. Enabling and arming
  // live in Settings → System, as they did.
  if (boot.settingsMode !== "on-boot") return "";
  var unit = function (s) { return s === "enabled" ? "enabled" : s === "disabled" ? "not enabled" : "unknown"; };
  var line = boot.armed ? "Armed — Apex comes up headless at boot" : "Not armed — Apex starts when you open it";
  var dot = boot.armed ? "#34d399" : "#9fb3c8";
  return "<div class='stat'><span class='dot' style='background:" + dot + "'></span><span style='color:var(--dim)'>BOOT</span><br>" +
    "<span class='v mono' style='font-weight:700'>" + esc(line) + "</span>" +
    "<div style='color:var(--dim);font-size:12px;margin-top:2px'>Bridge service " + unit(boot.bridgeUnit) + " · llamafile service " + unit(boot.llamafileUnit) + " · linger " + (boot.linger === true ? "on" : boot.linger === false ? "off" : "unknown") + " — read from this system, never assumed. <b>Server mode</b> in Docs tells the whole story.</div>" + bootButtonHtml("boot-action") + bootMsgHtml() + "</div>";
}
