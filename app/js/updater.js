"use strict";
// updater.js: Updates: checking, applying, progress and rollback.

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
      // v0.10.6e (#543): the package-managed verdict rides
      // the check — a .deb seat's card names the apt road
      // instead of offering a swap the updater won't do.
      updater.managedBy = j.managedBy || "";
      updater.handoffNote = j.handoffNote || "";
      updater.handoffCommand = j.handoffCommand || "";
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
  // v0.7.8e (#43): the preserved stage's recheck verdict —
  // set unconditionally, so a record that no longer carries
  // it clears a stale flag an older record raised.
  updater.stagedStale = !!j.stagedStale;
  updater.stagedStaleNote = j.stagedStaleNote || "";
  if (j.diagnoseCommand) updater.diagnoseCommand = j.diagnoseCommand;
  if (j.dhdPrereqs) updater.dhdPrereqs = j.dhdPrereqs;
  if (j.tailFailure) updater.tailFailure = j.tailFailure;
  // #307: the rollback point rides the record — the panel's
  // rollback act, and the failure card's first remedy, render
  // only from what the record (and the disk behind it) prove.
  updater.rollbackPoint = j.rollbackPoint || null;
  updater.rollbackOffer = j.rollbackOffer || "";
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
  } else if (j.state === "handoff") {
    // v0.10.6e (#543): the apply staged and verified the
    // package, then handed the seat to its package manager —
    // a terminal, honest state: not a failure, not a fake
    // success. The card renders the apt act as the action.
    updater.state = "handoff";
    updater.step = "";
    if (j.handoffNote) updater.handoffNote = j.handoffNote;
    if (j.handoffCommand) updater.handoffCommand = j.handoffCommand;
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
  if (updater.step === "rollback") {
    return "<div class='card' style='margin-top:10px'><b>Rolling back…</b><br>" +
      "<span style='color:var(--dim)'>Apex will restart itself into the previous build — this page will go quiet while it does, then come back with the confirmation.</span></div>";
  }
  var cur = 0;
  UPDATE_STEPS.forEach(function (s, i) { if (s[0] === updater.step) cur = i; });
  var parts = UPDATE_STEPS.map(function (s, i) {
    if (i < cur) return "<span style='color:#34d399'>✓ " + s[1] + "</span>";
    if (i === cur) return "<b style='color:var(--text)'>" + s[1] + "…</b>";
    return "<span style='color:var(--dim)'>" + s[1] + "</span>";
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
    slowNote = "<br><span style='color:var(--dim)'><b>Taking a while?</b> This step is likely rebuilding the UI — that can take a few minutes on modest hardware. It's working, not stuck. We're working on making it faster.</span>";
  }
  return "<div class='card' style='margin-top:10px'>" +
    "<div role='progressbar' aria-label='Update progress' aria-valuemin='0' aria-valuemax='100' aria-valuenow='" + pct + "' style='height:6px;border-radius:999px;background:var(--panel2);overflow:hidden;margin-bottom:8px'><div style='height:100%;width:" + pct + "%;background:var(--cy);transition:width var(--motion-med) ease'></div></div>" +
    "<b>Updating Apex…</b><br>" +
    "<span style='font-size:13px'>" + parts.join(" <span style='color:var(--dim)'>→</span> ") + "</span><br>" +
    "<span style='color:var(--dim)'>Apex will restart itself when the install finishes — this page will go quiet while it does, then come back on the new version with the confirmation.</span>" + slowNote + "</div>";
}
function updaterHandoffHtml() {
  // v0.10.6e (#543): the package-managed seat's update act.
  // The tree belongs to dpkg, so the card says so plainly
  // and offers the apt command as the action — never a
  // Download & install button whose apply would die on a
  // root-owned path or, worse, swap a tree the package
  // manager owns.
  return "<div class='card' style='margin-top:10px'><b>This seat updates through apt.</b><br>" +
    "<span style='color:var(--dim)'>" + esc(updater.handoffNote || "This seat is installed from the house .deb, so the package manager is its updater — the in-app updater does not swap a tree dpkg owns.") + "</span>" +
    commandBlockHtml([updater.handoffCommand || "sudo apt update && sudo apt install navi-apex"], "The update act for this seat — paste into a terminal") + "</div>";
}
function updaterRollbackHtml(failed) {
  // #307: the rollback act. On a failure card it is the FIRST
  // remedy (the helper's own offer text rides the record);
  // after a successful apply it stands as the quiet way back.
  // No point in the record, no card — the offer is only ever
  // as real as the point on disk.
  var p = updater.rollbackPoint;
  if (!p) return "";
  var h = "<div class='card' style='margin-top:10px'><b>Roll back.</b><br>" +
    "<span style='color:var(--dim)'>" + (failed && updater.rollbackOffer ? esc(updater.rollbackOffer) + "<br>" : "") +
    "The previous install — <b>" + esc(p.label || "the previous build") + "</b> — is kept beside this one. Rolling back returns to it whole; this build is kept in its place, so the same act rolls forward again.</span><br>" +
    "<button class='ghost' id='up-rollback' style='min-height:44px;margin-top:8px'>Roll back to " + esc(p.label || "the previous build") + "</button>";
  if (p.withConfigAvailable) h += " <button class='ghost' id='up-rollback-config' style='min-height:44px;margin-top:8px'>Roll back, and restore the pre-update config</button>" +
    "<br><span style='color:var(--dim);font-size:12px'>The config restore brings back the settings as they were before the update — custody material (her Mesh key, the door registry, the badge, account tokens) is held out from your current state and carried over, never rolled back.</span>";
  return h + "</div>";
}
function doRollback(withConfig) {
  fetch("/api/update/rollback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ withConfig: !!withConfig }) }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) { updater.state = "applying"; updater.step = "rollback"; updater.stepSince = Date.now(); pollUpdateResult(); }
    else { updater.applyError = (j && j.error) || "The rollback could not be started."; updater.state = "applyfailed"; }
    refreshUpdaterUi();
  }).catch(function () { refreshUpdaterUi(); });
}
function updaterFallbackHtml() {
  return "<div class='card' style='margin-top:10px'><b>Manual fallback.</b><br>" +
    "<span style='color:var(--dim)'>The update package is staged and unpacked at</span><br><span class='mono' style='font-size:12px'>" + esc(updater.stagedDir) + "</span><br>" +
    (updater.stagedStale
      ? "<span style='color:var(--dim)'>This staged package is <b>stale</b> — " + esc(updater.stagedStaleNote || "the release it came from has changed") + ". Its command is withheld: running it would install bytes the release no longer carries. Check for updates and run the update again — the current release is downloaded fresh and its sha256 verified against the digest GitHub publishes, and the new stage replaces this one.</span><br>"
      : "<span style='color:var(--dim)'>One command finishes the job by hand — run this in a terminal:</span>" +
        "<pre class='exec mono' style='margin:8px 0;padding:8px 10px;font-size:12px;white-space:pre-wrap;word-break:break-all'>" + esc(updater.command) + "</pre>") +
    (updater.diagnoseCommand ? "<span style='color:var(--dim)'>See what happened:</span>" +
    "<pre class='exec mono' style='margin:8px 0;padding:8px 10px;font-size:12px;white-space:pre-wrap;word-break:break-all'>" + esc(updater.diagnoseCommand) + "</pre>" : "") +
    "<span style='color:var(--dim)'>The installer keeps everything that's yours — your chips, knowledge packs and their indexes, the model file, Soul and Memory, her voice, and your GitHub settings — and Apex restarts into the new version when it finishes.</span></div>";
}
