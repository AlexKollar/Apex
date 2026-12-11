"use strict";
// updater-settings.js: The Updater's settings: channel, notices and release notes.

function updaterStatusHtml() {
  if (CONFIG.backend !== "live") {
    return "<span style='color:var(--dim)'>Update checks run over the live bridge — this window is in Mock backend mode (Settings → System), so nothing is checked from here. Switch to Live and the check below asks GitHub for the project's latest release.</span>";
  }
  if (updater.state === "checking") return "<span style='color:var(--dim)'>Checking GitHub for the latest release…</span>";
  if (updater.state === "applying") return "<span style='color:var(--dim)'>Updating now — the step it is on is below. Apex will restart itself when the install finishes.</span>";
  if (updater.state === "failed") return "<span style='color:var(--am)'>The last check didn't complete: " + esc(updater.error) + "</span><br><span style='color:var(--dim)'>That is all the check can honestly say — it never guesses that you are up to date.</span>";
  if (updater.state === "applyfailed") return "<span style='color:var(--am)'>The update didn't finish: " + esc(updater.applyError) + "</span>" + (updater.stagedDir ? "<br><span style='color:var(--dim)'>The staged package is still in place — the manual fallback is below.</span>" : "");
  if (updater.state === "updated") return "<span style='color:#34d399'>Updated <b class='mono'>" + esc(updater.fromLabel) + "</b> → <b class='mono'>" + esc(updater.toLabel) + "</b></span><br><span style='color:var(--dim)'>Confirmed from the VERSION file after the restart — the version above is the one now running.</span>";
  if (updater.state === "uptodate") {
    // Build 2: an Edge build checked on the Stable channel must
    // not be told Stable's newest is "the same as yours" — the
    // running preview is not on that channel at all. The line
    // names the channel the check followed instead.
    if (CONFIG.versionStatus === "edge" && updater.channel === "stable" && updater.latest) return "<span style='color:var(--dim)'>That check followed the <b>Stable</b> channel — its newest is <b class='mono'>v" + esc(updater.latest.replace(/^v/i, "")) + "</b>. You're running an Edge build (v" + esc(CONFIG.version) + esc(verTag(CONFIG.versionStatus)) + "), which the Stable channel doesn't carry — there is nothing on this channel to offer you.</span>";
    return "<span style='color:var(--dim)'>You're on the latest release" + (updater.latest ? " — GitHub's newest is <b class='mono'>v" + esc(updater.latest.replace(/^v/i, "")) + "</b>, the same as yours" : "") + ".</span>";
  }
  if (updater.state === "available") {
    var buildTxt = (updater.buildSeq && updaterSameNumbers()) ? " · Build " + updater.buildSeq + " — a refresh of the preview you are running" : "";
    var when = updater.publishedAt ? new Date(updater.publishedAt) : null;
    var whenTxt = when && !isNaN(when.getTime()) ? " · published " + when.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
    var sizeTxt = updater.assetSize ? " · " + (updater.assetSize / 1048576).toFixed(1) + " MB package" : "";
    return "<span style='color:var(--text)'>Available: <b class='mono'>v" + esc(updater.latest.replace(/^v/i, "")) + "</b>" + esc(buildTxt) + "</span><span style='color:var(--dim)'>" + esc(whenTxt + sizeTxt) + "</span>" +
      (updater.releaseUrl ? "<br><a class='ghost' href='" + esc(updater.releaseUrl) + "' target='_blank' rel='noreferrer' style='margin-top:6px'>Release notes on GitHub</a>" : "") +
      (updater.stageError ? "<br><span style='color:var(--am)'>" + esc(updater.stageError) + "</span>" : "");
  }
  return "<span style='color:var(--dim)'>Not checked yet this session. A check asks GitHub for the project's latest release and compares its tag with the version above.</span>";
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
    return "<div class='card' style='margin-top:10px;border-color:#34d399'><b style='color:#34d399'>The full release is out.</b><br><span style='color:var(--dim)'>Updating leaves the preview line: v" + esc(String(updater.latest || "").replace(/^v/i, "")) + " is the finished release of the version you have been previewing. " + carry + "</span></div>";
  }
  if (!candEdge) return "";
  if (curEdge && updaterSameNumbers() && updater.buildSeq) {
    return "<div class='card' style='margin-top:10px;border-color:var(--am)'><b style='color:var(--am)'>A refreshed build of v" + esc(String(updater.latest || "").replace(/^v/i, "")) + ".</b><br><span style='color:var(--dim)'>Build " + updater.buildSeq + " replaces Build " + updater.currentBuildSeq + " — the same preview version, rebuilt; not a new version. Preview contents can change between builds. " + carry + " And the next full release supersedes the preview automatically.</span></div>";
  }
  return "<div class='card' style='margin-top:10px;border-color:var(--am)'><b style='color:var(--am)'>A newer preview from the Edge line.</b><br><span style='color:var(--dim)'>This machine is on the preview line: Edge builds arrive before they are finished, and preview contents can change between builds. " + carry + " And the next full release supersedes the preview automatically.</span></div>";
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
  return "<div class='card' style='margin-top:10px;border-color:var(--am)'><b style='color:var(--am)'>An Edge preview on the Stable channel.</b><br><span style='color:var(--dim)'>You're running an Edge build (v" + esc(CONFIG.version) + esc(verTag(CONFIG.versionStatus)) + "), and the Release channel below is set to Stable by your choice. Edge builds and refreshes of this preview are published only on the Edge channel, so none will be offered here. Switch the channel to Edge (pre-release) to keep following the preview line — the next full release supersedes the preview on either channel.</span></div>";
}
function updaterChannelHtml() {
  if (CONFIG.backend !== "live") return "";
  var btn = function (chan, label) {
    var on = updater.channel === chan;
    return "<button type='button' class='" + (on ? "act" : "ghost") + "' data-upchannel='" + chan + "' aria-pressed='" + on + "' style='min-height:44px'>" + label + "</button>";
  };
  return "<div class='card' style='margin-top:10px'><b>Release channel</b><div class='tabbar' style='margin-top:8px'>" +
    btn("stable", "Stable") + btn("edge", "Edge (pre-release)") + "</div>" +
    "<p style='color:var(--dim);margin:8px 0 0'>" + (updater.channel === "edge"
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
  var h = "<details class='card' id='settings-updater'" + (updaterFoldOpen ? " open" : "") + " style='margin-top:10px'><summary style='cursor:pointer'><b>Updater</b> <span style='color:var(--dim)'>(check, download, install — and the record of the last apply)</span></summary>";
  h += "<div class='card' style='margin-top:10px'>Current: <b class='mono'>v" + esc(CONFIG.version) + esc(verTag(CONFIG.versionStatus)) + "</b> <span style='color:var(--dim)'>(" + esc(CONFIG.versionStatus) + ")" + (CONFIG.versionStatus === "edge" ? " · Build " + updater.currentBuildSeq : "") + "</span><br>" + updaterStatusHtml() + "</div>";
  // v0.6.15e (#353): the updater's sudo warning is retired.
  // Updates install at user level; nothing in the apply path
  // gates on sudo mode — the installer's one system-package
  // step skips itself, named, when a detached apply cannot
  // answer a prompt, and the core install continues. Sudo
  // mode itself is untouched: Settings → System still arms
  // it, and elevated commands still ride it.
  h += updaterChannelNoticeHtml();
  h += updaterEdgeNoticeHtml();
  h += updaterChannelHtml();
  h += updaterNotesHtml();
  h += "<div style='margin-top:10px'><button class='act' id='up-check'" + (CONFIG.backend !== "live" || updater.state === "checking" || updater.state === "applying" ? " disabled" : "") + " style='min-height:44px'>" + (updater.state === "checking" ? "Checking…" : "Check for updates") + "</button> ";
  if (updater.state === "available" && updater.managedBy !== "deb") h += "<button class='ghost' id='up-apply' style='min-height:44px'>Download &amp; install v" + esc(updater.latest.replace(/^v/i, "")) + "</button>";
  h += "</div>";
  if ((updater.managedBy === "deb" && updater.state === "available") || updater.state === "handoff") h += updaterHandoffHtml();
  if (updater.state === "applying") h += updaterProgressHtml();
  if (updater.state === "updated") h += updaterUpdatedHtml();
  if (updater.state === "updated") h += updaterRollbackHtml(false);
  if (updater.state === "applyfailed") h += updaterRollbackHtml(true);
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
  var upRollback = document.getElementById("up-rollback");
  if (upRollback) upRollback.onclick = function () { updaterFoldOpen = true; doRollback(false); };
  var upRollbackCfg = document.getElementById("up-rollback-config");
  if (upRollbackCfg) upRollbackCfg.onclick = function () { updaterFoldOpen = true; doRollback(true); };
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
    return "<details class='card' style='margin-top:10px'><summary style='cursor:pointer'><b>" + head + "</b> <span style='color:var(--dim)'>(patch notes for the version you are running)</span></summary>" +
      "<p style='color:var(--dim)'>Not fetched yet — run Check for updates and this fills in from the release page on GitHub. If GitHub carries no release for this version, it says so rather than guessing.</p></details>";
  }
  var when = cur.publishedAt ? new Date(cur.publishedAt) : null;
  var whenTxt = when && !isNaN(when.getTime()) ? " · published " + when.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
  var assetTxt = cur.asset ? " · package " + esc(cur.asset.name) + (cur.asset.size ? " (" + (cur.asset.size / 1048576).toFixed(1) + " MB)" : "") : "";
  var src = cur.notesSource === "changelog" ? "<br><span style='color:var(--dim);font-size:12px'>The release page itself carried no notes, so these are the changelog's section for this version.</span>" : "";
  return "<details class='card' style='margin-top:10px'><summary style='cursor:pointer'><b>" + head + "</b> <span style='color:var(--dim)'>(patch notes for the version you are running)</span></summary>" +
    "<p style='margin:8px 0 0'><a href='" + esc(cur.url) + "' target='_blank' rel='noreferrer'><b>" + esc(cur.name || cur.tag) + "</b></a> <span class='mono' style='color:var(--dim);font-size:12px'>(" + esc(cur.tag) + ")</span></p>" +
    "<p style='color:var(--dim);margin:4px 0 0'>" + (cur.prerelease ? "Edge pre-release — cut from the dev branch." : "Full release — cut from main.") + esc(whenTxt + assetTxt) + "</p>" + src +
    (cur.notes ? "<div class='md' style='margin-top:6px'>" + mdToHtml(stripLeadH1(cur.notes, { latest: cur.tag })) + "</div>" : "<p style='color:var(--dim)'>The release page carries no notes of its own.</p>") +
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
    ? "<br><span style='color:var(--dim);font-size:12px'>The release page itself carried no notes, so these are the changelog's section for this version — the same words, from CHANGELOG.md.</span>" : "";
  return "<div class='card' style='margin-top:10px'><b>What's in v" + esc(updater.latest.replace(/^v/i, "")) + "</b>" + src +
    "<div class='md' style='margin-top:6px'>" + mdToHtml(stripLeadH1(updater.notes, updater)) + "</div></div>";
}
function updaterUpdatedHtml() {
  var log = "### Update log\n\n" +
    "- **Downloaded** the package and verified it against the release.\n" +
    "- **Staged and installed** it — everything that's yours (chips, knowledge packs and their indexes, the Vault, the model file, Soul and Memory, her voice, your GitHub settings) rode the keep-list across.\n" +
    "- **DHD prerequisites** — " + (updater.dhdPrereqs || "installed by the update's installer run as their own named step") + ".\n" +
    "- **Restarted and confirmed** from the VERSION file: " + updater.fromLabel + " → " + updater.toLabel + ".\n";
  var tailNote = updater.tailFailure ? "<br><span style='color:var(--am)'><b>Installed, with a tail failure in the " + esc(updater.tailFailure) + " step.</b> The installer exited nonzero after the new build was already in place — the version confirmed below is the target build, so this is not the manual-fallback failure. The installer's own output for that step is in its log (apply-install.log, beside the staged package).</span>" : "";
  return "<div class='card' style='margin-top:10px'><b>Updated " + esc(updater.fromLabel) + " → " + esc(updater.toLabel) + "</b><br>" +
    "<span style='color:var(--dim)'>The update downloaded, installed, and restarted itself — and the version now running is the one the update promised, read from the VERSION file after the restart.</span>" + tailNote +
    "<div class='md' style='margin-top:6px'>" + mdToHtml(log) + "</div></div>";
}
