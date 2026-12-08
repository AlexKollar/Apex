"use strict";
// updater.js: The updater and Quick Sync.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

function applyBackgroundUpdate(u) {
  // Background re-check (build .86): the bridge re-checks on its
  // own while it runs and /api/status carries the verdict. It
  // folds into the Updater's PASSIVE states only — a check in
  // flight, an apply, or a finished/failed state on screen is
  // never overridden by the background word.
  if (!u || CONFIG.backend !== "live") return;
  if (updater.state === "checking" || updater.state === "applying" || updater.state === "updated" || updater.state === "failed" || updater.state === "applyfailed") return;
  if (u.updateAvailable && u.latest) {
    if (updater.state !== "available" || updater.latest !== u.latest) {
      updater.state = "available";
      updater.latest = u.latest;
      updater.bgTag = u.latest;
      if (view === "Settings" && settingsTab === "system") render();
    }
  } else if (updater.state === "available" && updater.bgTag && updater.bgTag === updater.latest) {
    // The background word now reports no update: a stale
    // "available" for that same tag clears.
    updater.state = "uptodate";
    updater.bgTag = "";
    if (view === "Settings" && settingsTab === "system") render();
  }
}
function refreshUpdaterUi() {
  if (view === "Settings" && settingsTab === "system") render();
  else renderStatus(null);
}
function checkForUpdates() {
  if (CONFIG.backend !== "live") return;
  if (updater.state === "checking" || updater.state === "applying") return;
  updater.state = "checking";
  updater.error = "";
  refreshUpdaterUi();
  fetch("/api/update/check?channel=" + encodeURIComponent(updater.channel)).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || j.ok !== true) {
      updater.state = "failed";
      updater.error = (j && j.error) || "The bridge answered the update check with an unreadable response.";
    } else {
      updater.latest = j.latest || "";
      updater.releaseName = j.releaseName || "";
      updater.releaseUrl = j.releaseUrl || "";
      updater.publishedAt = j.publishedAt || "";
      updater.assetName = (j.asset && j.asset.name) || "";
      updater.assetSize = (j.asset && j.asset.size) || 0;
      // The release notes ride the check result (issue #47):
      // the panel below the version line renders them before
      // the operator ever presses Download & install, and no
      // second fetch happens at Apply time.
      updater.notes = j.notes || "";
      updater.notesSource = j.notesSource || "";
      if (j.channel) updater.channel = j.channel;
      if (typeof j.channelExplicit === "boolean") updaterChannelExplicit = j.channelExplicit;
      updater.prerelease = !!j.prerelease;
      // Edge build sequence (build .86): the candidate's Build
      // number and this build's own, from the check payload.
      updater.buildSeq = (typeof j.buildSeq === "number") ? j.buildSeq : null;
      if (typeof j.currentBuildSeq === "number") updater.currentBuildSeq = j.currentBuildSeq;
      // The running version's own release page (build .83):
      // the "About this release" dropdown renders it — name,
      // tag, date, link, and the full patch notes.
      updater.currentRelease = j.currentRelease || null;
      // A just-confirmed update keeps its confirmation when the
      // check agrees we're current — the "Updated" line is the
      // news; "up to date" would only bury it.
      updater.state = j.updateAvailable ? "available" : (updater.state === "updated" ? "updated" : "uptodate");
    }
    refreshUpdaterUi();
  }).catch(function () {
    updater.state = "failed";
    updater.error = "The bridge didn't answer — the update check runs through it.";
    refreshUpdaterUi();
  });
}
function applyUpdate() {
  if (CONFIG.backend !== "live" || updater.state !== "available") return;
  updater.state = "applying";
  updater.step = "downloading";
  updater.stageError = "";
  updater.applyError = "";
  render();
  fetch("/api/update/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || j.ok !== true) {
      updater.state = "available";
      updater.stageError = (j && j.error) || "The update could not be started — the bridge answered with an unreadable response.";
      render();
    } else {
      pollUpdateResult();
    }
  }).catch(function () {
    // The bridge may already be going down for the restart — the
    // record poll is the source of truth either way.
    pollUpdateResult();
  });
}
function pollUpdateResult() {
  if (updater.pollTimer) return;
  var tick = function () {
    updater.pollTimer = null;
    fetchUpdateResult(true);
  };
  updater.pollTimer = setTimeout(tick, 1500);
}
function fetchUpdateResult(keepPolling) {
  fetch("/api/update/result").then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.state && j.state !== "none") applyUpdateRecord(j);
    if (updater.state === "applying" && keepPolling) pollUpdateResult();
    refreshUpdaterUi();
  }).catch(function () {
    // While the app restarts, the bridge does not answer — that
    // silence is the restart happening, not a failure. Keep
    // polling; the relaunched bridge serves the same record.
    if (updater.state === "applying" && keepPolling) pollUpdateResult();
  });
}
function applyUpdateRecord(j) {
  if (j.beforeLabel) updater.fromLabel = j.beforeLabel;
  if (j.stagedDir) updater.stagedDir = j.stagedDir;
  if (j.command) updater.command = j.command;
  if (j.diagnoseCommand) updater.diagnoseCommand = j.diagnoseCommand;
  if (j.dhdPrereqs) updater.dhdPrereqs = j.dhdPrereqs;
  if (j.tailFailure) updater.tailFailure = j.tailFailure;
  if (j.state === "working") {
    updater.state = "applying";
    // When the current step started (build .81, #70): the
    // progress card's "Taking a while?" note keys on how long
    // the Installing step has been running.
    if ((j.step || "downloading") !== updater.step) updater.stepSince = Date.now();
    updater.step = j.step || "downloading";
  } else if (j.state === "done") {
    updater.state = "updated";
    updater.step = "";
    if (j.afterLabel) updater.toLabel = j.afterLabel;
    if (updater.pollTimer) { clearTimeout(updater.pollTimer); updater.pollTimer = null; }
  } else if (j.state === "failed") {
    // A failure from an apply this page started — or, on the
    // relaunched app's first paint, the failure that the restart
    // interrupted: it surfaces while the startup check is still
    // running, or whenever the release on offer is the very one
    // that failed. A stale failure for a different release never
    // buries a fresh check's offer.
    if (updater.state === "applying" || updater.state === "applyfailed" || updater.state === "idle" || updater.state === "updated" || updater.state === "checking" || (j.tag && updater.latest && j.tag === updater.latest)) {
      updater.state = "applyfailed";
      updater.step = j.step || "";
      updater.applyError = j.error || "The update failed at a step it did not name.";
    }
    if (updater.pollTimer) { clearTimeout(updater.pollTimer); updater.pollTimer = null; }
  }
}
var UPDATE_STEPS = [["downloading", "Downloading"], ["verifying", "Verifying"], ["staging", "Staging"], ["installing", "Installing"], ["dhd-prereqs", "DHD prerequisites"], ["restarting", "Restarting"]];
function updaterProgressHtml() {
  var cur = 0;
  UPDATE_STEPS.forEach(function (s, i) { if (s[0] === updater.step) cur = i; });
  var parts = UPDATE_STEPS.map(function (s, i) {
    if (i < cur) return "<span class='t-ok'>✓ " + s[1] + "</span>";
    if (i === cur) return "<b class='t-text'>" + s[1] + "…</b>";
    return "<span class='t-dim'>" + s[1] + "</span>";
  });
  // Slim progress bar across the top of the chain card (build
  // .81, #70): the bar is for the glance, the chain below it is
  // for the truth — step receipts, not a bare spinner.
  var pct = Math.round(((cur + 0.5) / UPDATE_STEPS.length) * 100);
  // The rebuild note (build .81, #70): once Installing has been
  // underway a while, say plainly what the time is going on —
  // the UI rebuild — and that it is working, not stuck. No ETA:
  // on modest hardware an honest note beats a lying estimate.
  var slowNote = "";
  if (updater.step === "installing" && updater.stepSince && (Date.now() - updater.stepSince) > 20000) {
    slowNote = "<br><span class='t-dim'><b>Taking a while?</b> This step is likely rebuilding the UI — that can take a few minutes on modest hardware. It's working, not stuck. We're working on making it faster.</span>";
  }
  return "<div class='card mt-10'>" +
    "<div role='progressbar' aria-label='Update progress' aria-valuemin='0' aria-valuemax='100' aria-valuenow='" + pct + "' style='height:6px;border-radius:999px;background:var(--panel2);overflow:hidden;margin-bottom:8px'><div style='height:100%;width:" + pct + "%;background:var(--cy);transition:width var(--motion-med) ease'></div></div>" +
    "<b>Updating Apex…</b><br>" +
    "<span class='text-md'>" + parts.join(" <span class='t-dim'>→</span> ") + "</span><br>" +
    "<span class='t-dim'>Apex will restart itself when the install finishes — this page will go quiet while it does, then come back on the new version with the confirmation.</span>" + slowNote + "</div>";
}
function updaterFallbackHtml() {
  return "<div class='card mt-10'><b>Manual fallback.</b><br>" +
    "<span class='t-dim'>The update package is staged and unpacked at</span><br><span class='mono text-sm'>" + esc(updater.stagedDir) + "</span><br>" +
    "<span class='t-dim'>One command finishes the job by hand — run this in a terminal:</span>" +
    "<pre class='exec mono text-sm pre-wrap break-all' style='margin:8px 0;padding:8px 10px'>" + esc(updater.command) + "</pre>" +
    (updater.diagnoseCommand ? "<span class='t-dim'>See what happened:</span>" +
    "<pre class='exec mono text-sm pre-wrap break-all' style='margin:8px 0;padding:8px 10px'>" + esc(updater.diagnoseCommand) + "</pre>" : "") +
    "<span class='t-dim'>The installer keeps everything that's yours — your chips, knowledge packs and their indexes, the model file, Soul and Memory, her voice, and your GitHub settings — and Apex restarts into the new version when it finishes.</span></div>";
}
// --- Quick Sync card (0.2.0e Build 3, #176) -------------------------
// The Sync control in Apex | Utilities opens nothing: it pops this
// card and runs the round (pull + converge + push over the backup
// repo, on the Operator identity). Essentials only — the state,
// what moved, the route actually used, at most one action. A
// success dismisses itself after five seconds (tap-away sooner);
// a held, failed, or Needs-your-eyes card NEVER auto-dismisses.
var syncCardState = { last: null, resting: null, timer: null };
function ensureSyncCard() {
  if (document.getElementById("syncCard")) return;
  var shade = document.createElement("div");
  shade.id = "syncShade";
  shade.style.display = "none";
  shade.addEventListener("click", closeSyncCard);
  var card = document.createElement("div");
  card.id = "syncCard";
  card.style.display = "none";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Quick Sync");
  card.innerHTML = "<div class='sc-head'><div class='sc-title'>Quick Sync</div><button type='button' class='sc-x' id='scClose' aria-label='Close the sync card'>×</button></div><div id='scBody'></div>";
  document.body.appendChild(shade);
  document.body.appendChild(card);
  document.getElementById("scClose").addEventListener("click", closeSyncCard);
}
function syncAgoText(epoch) {
  if (!epoch) return "";
  var s = Math.max(0, Math.floor(Date.now() / 1000 - epoch));
  if (s < 45) return "just now";
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return Math.round(s / 86400) + " d ago";
}
function openSyncCard() {
  ensureSyncCard();
  document.getElementById("syncShade").style.display = "block";
  document.getElementById("syncCard").style.display = "block";
  if (CONFIG.backend === "live") {
    fetch("/api/sync").then(function (r) { return r.json(); }).then(function (j) { syncCardState.resting = j; }).catch(function () {});
  }
  runSyncRound();
}
function closeSyncCard() {
  if (syncCardState.timer) { clearTimeout(syncCardState.timer); syncCardState.timer = null; }
  var shade = document.getElementById("syncShade");
  var card = document.getElementById("syncCard");
  if (shade) shade.style.display = "none";
  if (card) card.style.display = "none";
}
function runSyncRound() {
  if (syncCardState.timer) { clearTimeout(syncCardState.timer); syncCardState.timer = null; }
  if (CONFIG.backend !== "live") {
    renderSyncCard({ state: "mock" });
    return;
  }
  renderSyncCard({ state: "working" });
  fetch("/api/sync/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ openChatId: (typeof activeChatId !== "undefined" ? activeChatId : "") }) }).then(function (r) { return r.json(); }).then(function (j) {
    syncCardState.last = j;
    renderSyncCard(j || { state: "held", error: "The bridge answered without a verdict — the round is held." });
    if (j && j.ok && ((j.pulledChats || 0) > 0 || (j.caseFilesPulled || 0) > 0 || (j.needsEyes || []).length)) {
      hydrateChatsFromServer();
      if (typeof view !== "undefined" && view === "CaseFiles") { casesState = null; caseDetailState = null; render(); }
    }
  }).catch(function () {
    renderSyncCard({ state: "held", error: "Can't reach the bridge — the round is held; the next trigger retries it." });
  });
}
function syncMovedHtml(j) {
  function n(count, one, many) { return count + " " + (count === 1 ? one : many); }
  var bits = [];
  if (j.pulledChats) bits.push(n(j.pulledChats, "chat", "chats") + " pulled");
  if (j.pushedChats) bits.push(n(j.pushedChats, "chat", "chats") + " pushed");
  if (j.caseFilesPulled) bits.push(n(j.caseFilesPulled, "case file", "case files") + " pulled");
  if (j.removed) bits.push(n(j.removed, "deletion", "deletions") + " carried");
  var s = bits.length ? bits.join(" · ") : "Nothing moved — already in step.";
  if (j.openIncluded) s += "<br>The thread on screen is in this round.";
  return s;
}
function renderSyncCard(j) {
  ensureSyncCard();
  var body = document.getElementById("scBody");
  if (!body) return;
  if (syncCardState.timer) { clearTimeout(syncCardState.timer); syncCardState.timer = null; }
  var h = "";
  if (j.state === "working") {
    h = "<div class='sc-state'>Syncing…</div><div class='sc-moved'>Pulling, converging, pushing — one round, both ways.</div>";
  } else if (j.state === "mock") {
    h = "<div class='sc-state'>Sync runs over the live bridge</div><div class='sc-moved'>This window is in Mock backend mode (Settings → System), so no round runs from here. Switch to Live and one tap moves your chats and Case Files between your machines.</div>";
  } else if (j.state === "synced") {
    h = "<div class='sc-state'>Synced · just now</div><div class='sc-moved'>" + syncMovedHtml(j) + "</div>";
  } else if (j.state === "eyes") {
    h = "<div class='sc-state t-warn'>Needs your eyes</div><div class='sc-moved'>" + esc(j.message || "A pair parked both copies.") + "</div><div class='sc-moved'>Both copies are kept — nothing was overwritten. Open the thread or case to settle it.</div>";
  } else if (j.state === "auth") {
    h = "<div class='sc-state t-warn'>Held — sign-in needed</div><div class='sc-moved'>" + esc(j.error || "Not signed in to GitHub.") + "</div>" +
      "<button type='button' class='sc-act' id='scSignIn'>Sign in to GitHub</button>";
  } else {
    h = "<div class='sc-state t-warn'>Held</div><div class='sc-moved'>" + esc(j.error || "The round could not finish.") + "</div>" +
      "<button type='button' class='sc-act' id='scRetry'>Retry</button>";
  }
  h += "<div class='sc-route'>Route: Backup repo</div>";
  if (syncCardState.resting && syncCardState.resting.lastSyncEpoch && j.state !== "synced") {
    h += "<div class='sc-route'>Last round: " + esc(syncAgoText(syncCardState.resting.lastSyncEpoch)) + (syncCardState.resting.lastResult ? " — " + esc(syncCardState.resting.lastResult) : "") + "</div>";
  }
  body.innerHTML = h;
  var retry = document.getElementById("scRetry");
  if (retry) retry.addEventListener("click", runSyncRound);
  var signin = document.getElementById("scSignIn");
  if (signin) signin.addEventListener("click", function () { closeSyncCard(); goView("Settings"); });
  if (j.state === "synced") {
    // Alex's ruling: a success lingers five seconds, then
    // dismisses itself. Held and Needs-your-eyes cards stay
    // until they are dealt with — this timer is armed ONLY here.
    syncCardState.timer = setTimeout(closeSyncCard, 5000);
  }
}
function updaterStatusHtml() {
  if (CONFIG.backend !== "live") {
    return "<span class='t-dim'>Update checks run over the live bridge — this window is in Mock backend mode (Settings → System), so nothing is checked from here. Switch to Live and the check below asks GitHub for the project's latest release.</span>";
  }
  if (updater.state === "checking") return "<span class='t-dim'>Checking GitHub for the latest release…</span>";
  if (updater.state === "applying") return "<span class='t-dim'>Updating now — the step it is on is below. Apex will restart itself when the install finishes.</span>";
  if (updater.state === "failed") return "<span class='t-warn'>The last check didn't complete: " + esc(updater.error) + "</span><br><span class='t-dim'>That is all the check can honestly say — it never guesses that you are up to date.</span>";
  if (updater.state === "applyfailed") return "<span class='t-warn'>The update didn't finish: " + esc(updater.applyError) + "</span>" + (updater.stagedDir ? "<br><span class='t-dim'>The staged package is still in place — the manual fallback is below.</span>" : "");
  if (updater.state === "updated") return "<span class='t-ok'>Updated <b class='mono'>" + esc(updater.fromLabel) + "</b> → <b class='mono'>" + esc(updater.toLabel) + "</b></span><br><span class='t-dim'>Confirmed from the VERSION file after the restart — the version above is the one now running.</span>";
  if (updater.state === "uptodate") {
    // Build 2: an Edge build checked on the Stable channel must
    // not be told Stable's newest is "the same as yours" — the
    // running preview is not on that channel at all. The line
    // names the channel the check followed instead.
    if (CONFIG.versionStatus === "edge" && updater.channel === "stable" && updater.latest) return "<span class='t-dim'>That check followed the <b>Stable</b> channel — its newest is <b class='mono'>v" + esc(updater.latest.replace(/^v/i, "")) + "</b>. You're running an Edge build (v" + esc(CONFIG.version) + esc(verTag(CONFIG.versionStatus)) + "), which the Stable channel doesn't carry — there is nothing on this channel to offer you.</span>";
    return "<span class='t-dim'>You're on the latest release" + (updater.latest ? " — GitHub's newest is <b class='mono'>v" + esc(updater.latest.replace(/^v/i, "")) + "</b>, the same as yours" : "") + ".</span>";
  }
  if (updater.state === "available") {
    var buildTxt = (updater.buildSeq && updaterSameNumbers()) ? " · Build " + updater.buildSeq + " — a refresh of the preview you are running" : "";
    var when = updater.publishedAt ? new Date(updater.publishedAt) : null;
    var whenTxt = when && !isNaN(when.getTime()) ? " · published " + when.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
    var sizeTxt = updater.assetSize ? " · " + (updater.assetSize / 1048576).toFixed(1) + " MB package" : "";
    return "<span class='t-text'>Available: <b class='mono'>v" + esc(updater.latest.replace(/^v/i, "")) + "</b>" + esc(buildTxt) + "</span><span class='t-dim'>" + esc(whenTxt + sizeTxt) + "</span>" +
      (updater.releaseUrl ? "<br><a class='ghost' href='" + esc(updater.releaseUrl) + "' target='_blank' rel='noreferrer' style='margin-top:6px'>Release notes on GitHub</a>" : "") +
      (updater.stageError ? "<br><span class='t-warn'>" + esc(updater.stageError) + "</span>" : "");
  }
  return "<span class='t-dim'>Not checked yet this session. A check asks GitHub for the project's latest release and compares its tag with the version above.</span>";
}
function setUpdaterChannel(chan) {
  // Release channels (build .83): the switch persists through
  // the bridge (config updater block), so checks and applies
  // after a restart follow the same channel — and a fresh check
  // runs on the new channel at once, since the last verdict
  // belonged to the old one.
  if (chan !== "stable" && chan !== "edge") return;
  if (updater.channel === chan && updater.state !== "idle") return;
  updater.channel = chan;
  CONFIG.updaterChannel = chan;
  updaterChannelExplicit = true;
  updater.state = "idle";
  updater.latest = "";
  updater.notes = "";
  render();
  if (CONFIG.backend === "live") {
    // The fresh check runs once the choice is persisted (Build
    // 2): the bridge treats a stamped choice as authoritative
    // when it resolves the check's channel, so the save landing
    // first is what makes the verdict belong to the new channel.
    fetch("/api/settings/updater-channel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel: chan }) })
      .then(function () { checkForUpdates(); })
      .catch(function () { checkForUpdates(); });
  }
}
function updaterSameNumbers() {
  var t = String(updater.latest || "").replace(/^v/i, "").replace(/[eb]$/i, "");
  return !!t && t === String(CONFIG.version || "");
}
function updaterEdgeNoticeHtml() {
  // The Edge notices (build .86): shown while an update is on
  // offer and the offer (or the running build) is on the preview
  // line. The AMBER preview notice is calmer than the red Sudo
  // warning; both can show, stacked in the warnings seat above
  // the notes. Graduation gets a positive GREEN notice instead
  // of a warning. Ordinary full releases on the Stable channel
  // get no notice at all.
  if (updater.state !== "available") return "";
  var curEdge = CONFIG.versionStatus === "edge";
  var candEdge = !!updater.prerelease || /e$/i.test(String(updater.latest || "").replace(/^v/i, ""));
  var carry = "Your Soul, Memory, chips and packs carry over, as always.";
  if (curEdge && !candEdge) {
    return "<div class='card mt-10 b-ok'><b class='t-ok'>The full release is out.</b><br><span class='t-dim'>Updating leaves the preview line: v" + esc(String(updater.latest || "").replace(/^v/i, "")) + " is the finished release of the version you have been previewing. " + carry + "</span></div>";
  }
  if (!candEdge) return "";
  if (curEdge && updaterSameNumbers() && updater.buildSeq) {
    return "<div class='card mt-10 b-warn'><b class='t-warn'>A refreshed build of v" + esc(String(updater.latest || "").replace(/^v/i, "")) + ".</b><br><span class='t-dim'>Build " + updater.buildSeq + " replaces Build " + updater.currentBuildSeq + " — the same preview version, rebuilt; not a new version. Preview contents can change between builds. " + carry + " And the next full release supersedes the preview automatically.</span></div>";
  }
  return "<div class='card mt-10 b-warn'><b class='t-warn'>A newer preview from the Edge line.</b><br><span class='t-dim'>This machine is on the preview line: Edge builds arrive before they are finished, and preview contents can change between builds. " + carry + " And the next full release supersedes the preview automatically.</span></div>";
}
function updaterChannelNoticeHtml() {
  // The channel-mismatch notice (Build 2): this build is an Edge
  // preview and the operator has EXPLICITLY set the Updater to
  // the Stable channel — a real choice with a real cost, stated
  // plainly in the warnings seat: Edge builds are never published
  // to Stable, so no Edge update or refresh of this preview will
  // ever be offered while the channel stands. Calm amber, the
  // Edge preview notice's family — a heads-up, not an alarm. An
  // Edge build with no explicit choice never lands here (its
  // effective channel IS Edge), and neither does a Stable build.
  // The status column's single "Up to date" / "Update available"
  // voice is not touched.
  if (CONFIG.backend !== "live") return "";
  if (CONFIG.versionStatus !== "edge" || updater.channel !== "stable" || !updaterChannelExplicit) return "";
  return "<div class='card mt-10 b-warn'><b class='t-warn'>An Edge preview on the Stable channel.</b><br><span class='t-dim'>You're running an Edge build (v" + esc(CONFIG.version) + esc(verTag(CONFIG.versionStatus)) + "), and the Release channel below is set to Stable by your choice. Edge builds and refreshes of this preview are published only on the Edge channel, so none will be offered here. Switch the channel to Edge (pre-release) to keep following the preview line — the next full release supersedes the preview on either channel.</span></div>";
}
function updaterChannelHtml() {
  if (CONFIG.backend !== "live") return "";
  var btn = function (chan, label) {
    var on = updater.channel === chan;
    return "<button type='button' class='tap " + (on ? "act" : "ghost") + "' data-upchannel='" + chan + "' aria-pressed='" + on + "'>" + label + "</button>";
  };
  return "<div class='card mt-10'><b>Release channel</b><div class='tabbar mt-8'>" +
    btn("stable", "Stable") + btn("edge", "Edge (pre-release)") + "</div>" +
    "<p class='t-dim' style='margin:8px 0 0'>" + (updater.channel === "edge"
      ? "Edge: the newest build as soon as it is cut — pre-releases from the dev branch, tagged like v0.1.8e. Newer and less settled. Switching back to Stable never downgrades you; it waits for the next full release to pass what you run."
      : "Stable: full releases only, cut from main and tagged with the bare number, like v0.1.7. Edge pre-releases never appear on this channel.") + "</p></div>";
}
var updaterFoldOpen = false;
function settingsUpdaterHtml() {
  // 0.2.0e Build 10 (#196): the whole Updater, folded into
  // Settings → System as its own collapsible dropdown — check,
  // download, apply, status and the apply trace all travel; no
  // updater UI is left anywhere else. The panel order inside
  // the fold is the Updater view's own definitive order (Alex,
  // 2026-11-09): status card, the warnings seat, the channel
  // notices, the channel card, the notes surface, the actions,
  // then the progress chain and the outcome cards. The Current
  // Version Notes are NOT in the fold: they close the System
  // menu, below it. The fold's open state is tracked
  // (updaterFoldOpen) so the apply poll's re-renders never
  // slam it shut mid-apply.
  var h = "<details class='card mt-10' id='settings-updater'" + (updaterFoldOpen ? " open" : "") + "><summary class='pointer'><b>Updater</b> <span class='t-dim'>(check, download, install — and the record of the last apply)</span></summary>";
  h += "<div class='card mt-10'>Current: <b class='mono'>v" + esc(CONFIG.version) + esc(verTag(CONFIG.versionStatus)) + "</b> <span class='t-dim'>(" + esc(CONFIG.versionStatus) + ")" + (CONFIG.versionStatus === "edge" ? " · Build " + updater.currentBuildSeq : "") + "</span><br>" + updaterStatusHtml() + "</div>";
  if (updater.state === "available") {
    h += CONFIG.sudo
      ? "<p class='t-ok text-md' style='margin:8px 0 0'>Sudo Mode is on — ready to update.</p>"
      : "<p class='t-danger text-md' style='margin:8px 0 0'>⚠ <b>Enable Sudo Mode before updating.</b> The installer's system step needs root. Without it, an update can stall or finish without its system packages.</p>";
  }
  h += updaterChannelNoticeHtml();
  h += updaterEdgeNoticeHtml();
  h += updaterChannelHtml();
  h += updaterNotesHtml();
  h += "<div class='mt-10'><button class='act tap' id='up-check'" + (CONFIG.backend !== "live" || updater.state === "checking" || updater.state === "applying" ? " disabled" : "") + ">" + (updater.state === "checking" ? "Checking…" : "Check for updates") + "</button> ";
  if (updater.state === "available") h += "<button class='ghost tap' id='up-apply'>Download &amp; install v" + esc(updater.latest.replace(/^v/i, "")) + "</button>";
  h += "</div>";
  if (updater.state === "applying") h += updaterProgressHtml();
  if (updater.state === "updated") h += updaterUpdatedHtml();
  if (updater.state === "applyfailed" && updater.stagedDir) h += updaterFallbackHtml();
  return h + "</details>";
}
function wireUpdaterFold() {
  var f = document.getElementById("settings-updater");
  if (f) f.addEventListener("toggle", function () { updaterFoldOpen = f.open; });
  var upCheck = document.getElementById("up-check");
  if (upCheck) upCheck.onclick = function () { checkForUpdates(); };
  var upApply = document.getElementById("up-apply");
  if (upApply) upApply.onclick = function () { updaterFoldOpen = true; applyUpdate(); };
  mainEl.querySelectorAll("[data-upchannel]").forEach(function (b) { b.onclick = function () { setUpdaterChannel(b.getAttribute("data-upchannel")); }; });
}
function updaterCurrentHtml() {
  // "About this release" (build .83): the current version's own
  // release page as a dropdown — everything the page offers:
  // name, tag, full/Edge badge, published date, the link, the
  // package asset, and the full patch notes rendered in place.
  var cur = updater.currentRelease;
  var head = "About this release — v" + esc(CONFIG.version) + esc(verTag(CONFIG.versionStatus));
  if (!cur) {
    return "<details class='card mt-10'><summary class='pointer'><b>" + head + "</b> <span class='t-dim'>(patch notes for the version you are running)</span></summary>" +
      "<p class='t-dim'>Not fetched yet — run Check for updates and this fills in from the release page on GitHub. If GitHub carries no release for this version, it says so rather than guessing.</p></details>";
  }
  var when = cur.publishedAt ? new Date(cur.publishedAt) : null;
  var whenTxt = when && !isNaN(when.getTime()) ? " · published " + when.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
  var assetTxt = cur.asset ? " · package " + esc(cur.asset.name) + (cur.asset.size ? " (" + (cur.asset.size / 1048576).toFixed(1) + " MB)" : "") : "";
  var src = cur.notesSource === "changelog" ? "<br><span class='note'>The release page itself carried no notes, so these are the changelog's section for this version.</span>" : "";
  return "<details class='card mt-10'><summary class='pointer'><b>" + head + "</b> <span class='t-dim'>(patch notes for the version you are running)</span></summary>" +
    "<p style='margin:8px 0 0'><a href='" + esc(cur.url) + "' target='_blank' rel='noreferrer'><b>" + esc(cur.name || cur.tag) + "</b></a> <span class='mono note'>(" + esc(cur.tag) + ")</span></p>" +
    "<p class='t-dim' style='margin:4px 0 0'>" + (cur.prerelease ? "Edge pre-release — cut from the dev branch." : "Full release — cut from main.") + esc(whenTxt + assetTxt) + "</p>" + src +
    (cur.notes ? "<div class='md mt-6'>" + mdToHtml(stripLeadH1(cur.notes, { latest: cur.tag })) + "</div>" : "<p class='t-dim'>The release page carries no notes of its own.</p>") +
    "</details>";
}
function updaterNotesHtml() {
  // The release-notes panel (issue #47): shown only while an
  // update is on offer (or being applied) and only when the
  // check actually carried notes — a failed check never reaches
  // this state, and an up-to-date check shows no panel at all.
  // Rendered with the app's own markdown, in the theme's colors.
  if (!updater.notes || (updater.state !== "available" && updater.state !== "applying")) return "";
  var src = updater.notesSource === "changelog"
    ? "<br><span class='note'>The release page itself carried no notes, so these are the changelog's section for this version — the same words, from CHANGELOG.md.</span>" : "";
  return "<div class='card mt-10'><b>What's in v" + esc(updater.latest.replace(/^v/i, "")) + "</b>" + src +
    "<div class='md mt-6'>" + mdToHtml(stripLeadH1(updater.notes, updater)) + "</div></div>";
}
function updaterUpdatedHtml() {
  var log = "### Update log\n\n" +
    "- **Downloaded** the package and verified it against the release.\n" +
    "- **Staged and installed** it — everything that's yours (chips, knowledge packs and their indexes, the Vault, the model file, Soul and Memory, her voice, your GitHub settings) rode the keep-list across.\n" +
    "- **DHD prerequisites** — " + (updater.dhdPrereqs || "installed by the update's installer run as their own named step") + ".\n" +
    "- **Restarted and confirmed** from the VERSION file: " + updater.fromLabel + " → " + updater.toLabel + ".\n";
  var tailNote = updater.tailFailure ? "<br><span class='t-warn'><b>Installed, with a tail failure in the " + esc(updater.tailFailure) + " step.</b> The installer exited nonzero after the new build was already in place — the version confirmed below is the target build, so this is not the manual-fallback failure. The installer's own output for that step is in its log (apply-install.log, beside the staged package).</span>" : "";
  return "<div class='card mt-10'><b>Updated " + esc(updater.fromLabel) + " → " + esc(updater.toLabel) + "</b><br>" +
    "<span class='t-dim'>The update downloaded, installed, and restarted itself — and the version now running is the one the update promised, read from the VERSION file after the restart.</span>" + tailNote +
    "<div class='md mt-6'>" + mdToHtml(log) + "</div></div>";
}
