"use strict";
// library.js: GitHub readouts, and the chip and RAG libraries.

function ghWhen(iso) {
  if (!iso) return "";
  var d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
// The status column's backup readout (v0.5.1e, #258, the
// operator's words from the field): line one says whether a
// backup has ever landed and how long ago, in the pane's
// green when one has — "Backed up today", "Backed up 1 day
// ago", "Backed up N days ago" — and reads "Never backed up"
// in the muted color when none has; it must not glow like a
// healthy state. Line two, smaller, is the schedule: "Next in
// N days" from the same record and the same arithmetic the
// bridge uses to decide a backup is due (lastBackupAt +
// intervalDays), "Next today" when it is due — and when no
// backup has ever landed there is no anchor for a countdown,
// so it names the cadence instead: "Runs every N days". The
// file count leaves the pane; it stays on Settings → GitHub &
// Backup, whose LAST BACKUP readout reads the same record.
function ghBackupReadout(gh) {
  if (!gh) return { line: "…", color: "#9fb3c8", sub: "" };
  var iv = (typeof gh.intervalDays === "number" && gh.intervalDays > 0) ? gh.intervalDays : 1;
  var then = gh.lastBackupAt ? new Date(gh.lastBackupAt).getTime() : NaN;
  if (!gh.lastBackupAt || isNaN(then)) return { line: "Never backed up", color: "#9fb3c8", sub: "Runs every " + iv + " day" + (iv === 1 ? "" : "s") };
  var days = Math.floor((Date.now() - then) / 86400000);
  if (days < 0) days = 0;
  var line = days === 0 ? "Backed up today" : "Backed up " + days + " day" + (days === 1 ? "" : "s") + " ago";
  var left = iv - days;
  if (left < 0) left = 0;
  var sub = left === 0 ? "Next today" : "Next in " + left + " day" + (left === 1 ? "" : "s");
  return { line: line, color: "#34d399", sub: sub };
}
function backupStatHtml(gh) {
  var b = ghBackupReadout(gh);
  return "<div class='stat'><span class='dot' style='background:" + b.color + "'></span><span style='color:var(--dim)'>BACKUP</span><br><span class='v mono'>" + esc(b.line) + "</span>" +
    (b.sub ? "<div style='color:var(--dim);font-size:12px;margin-top:2px'>" + esc(b.sub) + "</div>" : "") + "</div>";
}
// The GitHub view: Issues (outside her window, no account to look),
// optional Device-Flow sign-in (never a gate on Navi herself), and
// backup/import of the ready-to-fly essentials.
// Issue #25: the GitHub section's entries are cards, in the
// same frame family as the rest of the app — the flip-face
// frame (panel background, one line border, 8px radius) the
// chips and pack cards wear. The whole card is the button, and
// the click is issue #24's: the shell opens the issue's own
// window, a browser opens a tab.
function githubIssueRowsHtml(list) {
  if (!list.length) return "";
  return list.map(function (i) {
    var labels = (i.labels || []).map(function (l) { return "<span class='mono' style='font-size:10px;border:1px solid var(--line);border-radius:999px;padding:1px 7px;color:var(--dim)'>" + esc(l) + "</span>"; }).join(" ");
    return "<button type='button' data-gh-issue='" + esc(i.url) + "' style='display:block;width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-top:8px;cursor:pointer;color:var(--text);font:inherit' aria-label='Open issue #" + i.number + " on GitHub'>" +
      "<span class='mono' style='color:var(--cy);font-size:12px'>#" + i.number + "</span> <b>" + esc(i.title) + "</b><br>" +
      "<span style='color:var(--dim);font-size:12px'>" + esc(i.state) + (i.author ? " · @" + esc(i.author) : "") + (i.updatedAt ? " · updated " + esc(ghWhen(i.updatedAt)) : "") + (i.comments ? " · " + i.comments + " comment" + (i.comments === 1 ? "" : "s") : "") + "</span>" +
      (labels ? "<br><span style='display:inline-flex;gap:4px;flex-wrap:wrap;margin-top:4px'>" + labels + "</span>" : "") +
      "</button>";
  }).join("");
}
// The quiet footer each GitHub tab (Overview excepted — it stays
// exactly as it is) carries at its bottom: one small link, blended
// into the UI, that leads to the matching place in the repository
// on GitHub — file an issue from Issues, the board from Roadmap,
// a new discussion from Discussions.
function ghFooterHtml(label, url) {
  return "<p class='mono' style='border-top:1px solid var(--line);margin-top:14px;padding-top:9px;font-size:11px;color:var(--dim)'>ON GITHUB · <button type='button' data-gh-open='" + url + "' style='background:none;border:none;padding:0;color:var(--cy);cursor:pointer;font:inherit;text-decoration:underline dotted' aria-label='" + label + " — opens on GitHub'>" + label + " ↗</button></p>";
}
// The Roadmap and Discussions tabs. Inside the standalone shell
// the page itself lives in its own native webview window (opened
// by the tab's wiring through openGithubPageWindow); this body is
// the tab's home base — what the page is, a way to raise the
// window again, and the honest fallback: outside the shell there
// is no webview to give it and GitHub refuses to be framed inside
// another page, so the tab says so and links out rather than
// showing a dead blank frame.
function githubWebviewTabHtml(page) {
  var isRoadmap = page === "roadmap";
  var title = isRoadmap ? "Roadmap" : "Discussions";
  var url = isRoadmap ? NAVI_ROADMAP_URL : NAVI_REPO_URL + "/discussions";
  var what = isRoadmap
    ? "The Roadmap is Alex's project board for Apex — where the work is laid out and tracked."
    : "Discussions are the project's open forum on GitHub — questions, ideas, and conversation about Apex.";
  var h = "<div class='card'><h3>" + title + "</h3><p style='color:var(--dim)'>" + what + "</p>";
  // v0.9.3e: one story in every seat — the page lives on
  // GitHub, GitHub will not be framed inside another page,
  // and a breakout opens in the browser through the bridge.
  // (The shell-webview copy this replaces described a window
  // the app shell was supposed to open and, in the field,
  // did not.)
  h += "<p style='color:var(--dim)'>It opens in your browser — picking this tab asks the bridge to open it there, because GitHub will not be framed inside another page. If it has been closed or buried, open it again:</p>";
  h += "<button class='act' id='gh-webview-open'>Open the " + title + " on GitHub ↗</button>";
  h += "<p style='color:var(--dim);font-size:12px;margin-top:8px'>GitHub may ask you to sign in there for anything beyond reading. That is GitHub's door, in your browser.</p>";
  h += ghFooterHtml(isRoadmap ? "Open the Roadmap board on GitHub" : "Start a new discussion", isRoadmap ? NAVI_ROADMAP_URL : NAVI_REPO_URL + "/discussions/new");
  h += "</div>";
  return h;
}
// One catalog chip's flip card on the NUR tab — shared by the
// full render and the Community search's live re-render of just
// the list, so the two can never drift apart. Fixed size: the
// front carries the install state and actions; the back repeats
// the basics and scrolls the repo's README inside the card,
// with links to the repo's Issues and, when it has a wiki, its
// Documentation. README bodies load lazily on first flip
// (loadNurReadme) and are cached in nurReadmes.
var nurReadmes = {};
function nurCardHtml(c) {
  var badge = c.installed ? (c.updateAvailable ? "<span class='mono' style='color:var(--am);font-size:11px'>UPDATE AVAILABLE</span>" : "<span class='mono' style='color:#34d399;font-size:11px'>INSTALLED" + (c.installedRef ? " · " + esc(c.installedRef) : "") + "</span>") : (c.inCatalog ? "<span class='mono' style='color:var(--dim);font-size:11px'>NOT INSTALLED</span>" : "<span class='mono' style='color:var(--dim);font-size:11px'>LOCAL CHIP</span>");
  if (c.locallyEdited) badge += " <span class='mono' style='color:var(--am);font-size:11px'>EDITED LOCALLY</span>";
  var rel = c.latestRelease ? "latest release " + esc(c.latestRelease.tag) + " · " + esc(String(c.latestRelease.publishedAt || "").slice(0, 10)) : "no releases yet — installs track the default branch";
  // The catalog card is a discovery surface only (issue #21):
  // the state badge, Install, and the repo destinations — every
  // management action for a chip you already have lives on its
  // Local Chips card, and an installed chip's card says so in
  // plain text. Two columns, as ever: the destinations in the
  // flexible left column, and the right column — anchored to the
  // card's right side — carries Install on top with the README
  // button directly beneath it.
  var links = "";
  if (c.htmlUrl) links += "<a class='ghost' href='" + esc(c.htmlUrl) + "' target='_blank' rel='noreferrer'>View on GitHub</a>";
  if (c.latestRelease && c.latestRelease.url) links += " <a class='ghost' href='" + esc(c.latestRelease.url) + "' target='_blank' rel='noreferrer' aria-label='Open release " + esc(c.latestRelease.tag) + " of " + esc(c.name) + " on GitHub'>Release " + esc(c.latestRelease.tag) + "</a>";
  if (c.installed) links += " <span style='color:var(--dim);font-size:11px'>Manage it under Local Chips.</span>";
  var main = "";
  if (!c.installed && c.inCatalog) main += "<button class='act' data-cinstall='" + esc(c.fullName) + "'>Install</button>";
  // Issue #22: an installed chip — this repo's own install, or a
  // slug match (the bridge reconciles by slug, forged chips
  // included) — shows its Install grayed out and dead, never a
  // second live install over the copy already on this machine.
  else if (c.installed) main += "<button class='act' disabled aria-label='" + esc(c.name) + " is already installed' style='opacity:.45;cursor:default'>Install</button>";
  if (c.installed && c.inCatalog) main += "<button class='ghost' data-cuninstall='" + esc(c.fullName) + "' aria-label='Uninstall chip " + esc(c.name) + "' style='margin-top:6px'>Uninstall</button>";
  var head = "<div style='display:flex;gap:8px;align-items:flex-start;flex:none'><div style='flex:1;min-width:0'><b style='display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.35'>" + esc(c.name) + "</b><span class='mono' style='color:var(--dim);font-size:11px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.4'>" + esc(c.fullName) + "</span></div><span style='flex:0 0 auto'>" + badge + "</span></div>";
  var front = "<div class='flip-face'>" + head
    + (c.description ? "<p style='color:var(--dim);font-size:12px;line-height:1.45;margin:4px 0 0;flex:none;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden'>" + esc(c.description) + "</p>" : "")
    + "<p class='mono' style='color:var(--dim);font-size:11px;line-height:1.4;margin:2px 0 0;flex:none'>★ " + c.stars + " · forks " + c.forks + " · " + esc(c.language) + " · " + c.openIssues + " open issues</p>"
    + "<p class='mono' style='color:var(--dim);font-size:11px;line-height:1.4;margin:2px 0 0;flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>" + rel + "</p>"
    + "<div class='flip-actions'><div class='flip-side'>" + links + "</div>"
    + "<div class='flip-main'>" + main + "<button class='ghost' data-flipbtn aria-label='Read the README for " + esc(c.name) + "' style='color:var(--cy)'>README →</button></div></div></div>";
  var backHead = "<div style='display:flex;gap:8px;align-items:flex-start;flex:none'><div style='flex:1;min-width:0'><b style='display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.35'>" + esc(c.name) + "</b><span class='mono' style='color:var(--dim);font-size:11px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.4'>" + esc(c.fullName) + " · ★ " + c.stars + " · " + esc(c.language) + " · " + c.openIssues + " open issues</span></div><span style='flex:0 0 auto'>" + badge + "</span></div>";
  var back = "<div class='flip-face flip-back'>" + backHead
    + "<div class='flip-scroll md-root' data-readme='" + esc(c.fullName) + "'><p style='color:var(--dim)'>Loading the README from GitHub…</p></div>"
    + "<div class='flip-foot'><a class='ghost' href='" + esc(c.htmlUrl) + "/issues' target='_blank' rel='noreferrer'>Issues ↗</a>"
    + (c.hasWiki ? " <a class='ghost' href='" + esc(c.htmlUrl) + "/wiki' target='_blank' rel='noreferrer'>Documentation ↗</a>" : "")
    + " <button class='ghost' data-flipbtn aria-label='Flip " + esc(c.name) + " back to the front' style='margin-left:auto;color:var(--cy)'>← Front</button></div></div>";
  return "<div class='flip-card' data-flipcard='" + esc(c.fullName) + "'><div class='flip-inner'>" + front + back + "</div></div>";
}
function paintNurReadme(full) {
  var rec = nurReadmes[full];
  document.querySelectorAll("[data-readme]").forEach(function (el) {
    if (el.getAttribute("data-readme") !== full) return;
    if (!rec || rec.state === "loading") el.innerHTML = "<p style='color:var(--dim)'>Loading the README from GitHub…</p>";
    else if (rec.state === "ok") el.innerHTML = mdToHtml(rec.markdown || "");
    else el.innerHTML = "<p style='color:var(--dim)'>" + esc(rec.error || "The README could not be loaded.") + "</p>";
  });
}
function loadNurReadme(full) {
  if (!full) return;
  if (nurReadmes[full]) { paintNurReadme(full); return; }
  nurReadmes[full] = { state: "loading" };
  paintNurReadme(full);
  fetch("/api/chips/readme?repo=" + encodeURIComponent(full)).then(function (r) { return r.json(); }).then(function (j) {
    nurReadmes[full] = j && j.ok ? { state: "ok", markdown: j.markdown || "" } : { state: "error", error: (j && j.error) || "The README could not be loaded." };
    paintNurReadme(full);
  }).catch(function () {
    nurReadmes[full] = { state: "error", error: "GitHub could not be reached — the README could not be loaded." };
    paintNurReadme(full);
  });
}
// One catalog pack's flip card (issue #23): the RAG catalog
// wears the same card as the NUR chips — fixed size, the front
// carries the pack basics and its actions in the same two
// columns (destinations and pack controls left, the primary
// action right with the README button beneath it), and the back
// repeats the basics and scrolls the repo's README inside the
// card, loaded lazily on first flip from /api/rag/readme and
// cached in ragReadmes. Issue #22 lands here too: the bridge
// reconciles installs by slug (forged packs included), so an
// installed pack's card reads INSTALLED and its Install renders
// grayed and dead; an available Update stays live. The pack
// controls that address the install record itself (Check for
// updates, Delete, the Active toggle) ride along only for a
// pack installed from this repo — a slug-matched copy is
// managed on its card under On this machine, and its catalog
// card says so.
var ragReadmes = {};
function ragCardHtml(c) {
  var badge = c.installed ? (c.updateAvailable ? "<span class='mono' style='color:var(--am);font-size:11px'>UPDATE AVAILABLE</span>" : "<span class='mono' style='color:#34d399;font-size:11px'>INSTALLED" + (c.installedRef ? " · " + esc(c.installedRef) : "") + "</span>") : "<span class='mono' style='color:var(--dim);font-size:11px'>NOT INSTALLED</span>";
  if (c.locallyEdited) badge += " <span class='mono' style='color:var(--am);font-size:11px'>EDITED LOCALLY</span>";
  var rel = c.latestRelease ? "latest release " + esc(c.latestRelease.tag) + " · " + esc(String(c.latestRelease.publishedAt || "").slice(0, 10)) : "no releases yet — installs track the default branch";
  var exact = c.installed && !c.slugMatched;
  var links = "";
  if (c.htmlUrl) links += "<a class='ghost' href='" + esc(c.htmlUrl) + "' target='_blank' rel='noreferrer'>View on GitHub</a>";
  if (c.latestRelease && c.latestRelease.url) links += " <a class='ghost' href='" + esc(c.latestRelease.url) + "' target='_blank' rel='noreferrer' aria-label='Open release " + esc(c.latestRelease.tag) + " of " + esc(c.name) + " on GitHub'>Release " + esc(c.latestRelease.tag) + "</a>";
  if (exact && !c.updateAvailable) links += " <button class='ghost' data-ragupdate='" + esc(c.fullName) + "'>Check for updates</button>";
  if (exact) links += " <button class='ghost' data-ragdelete='" + esc(c.fullName) + "'>Delete</button>";
  if (exact) links += " <label style='font-size:12px;align-self:center'><input type='checkbox' data-ragtoggle='" + esc(c.fullName) + "'" + (c.active ? " checked" : "") + "> Active — feeds her answers</label>";
  if (c.slugMatched) links += " <span style='color:var(--dim);font-size:11px'>Manage it under On this machine.</span>";
  var main = "";
  if (!c.installed) main += "<button class='act' data-raginstall='" + esc(c.fullName) + "'>Install</button>";
  else if (c.updateAvailable) main += "<button class='act' data-ragupdate='" + esc(c.fullName) + "'>Update" + (c.latestRelease ? " to " + esc(c.latestRelease.tag) : "") + "</button>";
  else main += "<button class='act' disabled aria-label='" + esc(c.name) + " is already installed' style='opacity:.45;cursor:default'>Install</button>";
  var head = "<div style='display:flex;gap:8px;align-items:flex-start;flex:none'><div style='flex:1;min-width:0'><b style='display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.35'>" + esc(c.name) + "</b><span class='mono' style='color:var(--dim);font-size:11px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.4'>" + esc(c.fullName) + "</span></div><span style='flex:0 0 auto'>" + badge + "</span></div>";
  var front = "<div class='flip-face'>" + head
    + (c.description ? "<p style='color:var(--dim);font-size:12px;line-height:1.45;margin:4px 0 0;flex:none;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden'>" + esc(c.description) + "</p>" : "")
    + "<p class='mono' style='color:var(--dim);font-size:11px;line-height:1.4;margin:2px 0 0;flex:none'>★ " + c.stars + " · forks " + c.forks + " · " + esc(c.language) + " · " + c.openIssues + " open issues</p>"
    + "<p class='mono' style='color:var(--dim);font-size:11px;line-height:1.4;margin:2px 0 0;flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'>" + rel + (c.installed && c.docCount != null ? " · " + c.docCount + " documents on this machine" : "") + "</p>"
    + "<div class='flip-actions'><div class='flip-side'>" + links + "</div>"
    + "<div class='flip-main'>" + main + "<button class='ghost' data-flipbtn aria-label='Read the README for " + esc(c.name) + "' style='color:var(--cy)'>README →</button></div></div></div>";
  var backHead = "<div style='display:flex;gap:8px;align-items:flex-start;flex:none'><div style='flex:1;min-width:0'><b style='display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.35'>" + esc(c.name) + "</b><span class='mono' style='color:var(--dim);font-size:11px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.4'>" + esc(c.fullName) + " · ★ " + c.stars + " · " + esc(c.language) + " · " + c.openIssues + " open issues</span></div><span style='flex:0 0 auto'>" + badge + "</span></div>";
  var back = "<div class='flip-face flip-back'>" + backHead
    + "<div class='flip-scroll md-root' data-packreadme='" + esc(c.fullName) + "'><p style='color:var(--dim)'>Loading the README from GitHub…</p></div>"
    + "<div class='flip-foot'><a class='ghost' href='" + esc(c.htmlUrl) + "/issues' target='_blank' rel='noreferrer'>Issues ↗</a>"
    + (c.hasWiki ? " <a class='ghost' href='" + esc(c.htmlUrl) + "/wiki' target='_blank' rel='noreferrer'>Documentation ↗</a>" : "")
    + " <button class='ghost' data-flipbtn aria-label='Flip " + esc(c.name) + " back to the front' style='margin-left:auto;color:var(--cy)'>← Front</button></div></div>";
  return "<div class='flip-card' data-ragflipcard='" + esc(c.fullName) + "'><div class='flip-inner'>" + front + back + "</div></div>";
}
function paintRagReadme(full) {
  var rec = ragReadmes[full];
  document.querySelectorAll("[data-packreadme]").forEach(function (el) {
    if (el.getAttribute("data-packreadme") !== full) return;
    if (!rec || rec.state === "loading") el.innerHTML = "<p style='color:var(--dim)'>Loading the README from GitHub…</p>";
    else if (rec.state === "ok") el.innerHTML = mdToHtml(rec.markdown || "");
    else el.innerHTML = "<p style='color:var(--dim)'>" + esc(rec.error || "The README could not be loaded.") + "</p>";
  });
}
function loadRagReadme(full) {
  if (!full) return;
  if (ragReadmes[full]) { paintRagReadme(full); return; }
  ragReadmes[full] = { state: "loading" };
  paintRagReadme(full);
  fetch("/api/rag/readme?repo=" + encodeURIComponent(full)).then(function (r) { return r.json(); }).then(function (j) {
    ragReadmes[full] = j && j.ok ? { state: "ok", markdown: j.markdown || "" } : { state: "error", error: (j && j.error) || "The README could not be loaded." };
    paintRagReadme(full);
  }).catch(function () {
    ragReadmes[full] = { state: "error", error: "GitHub could not be reached — the README could not be loaded." };
    paintRagReadme(full);
  });
}
function nurIsSaints(c) { return String(c.fullName || "").split("/")[0].toLowerCase() === "saintssec"; }
function nurMatches(c, q) { return (String(c.name || "") + " " + String(c.fullName || "") + " " + String(c.description || "")).toLowerCase().indexOf(q) !== -1; }
// The NUR list for the active topic tab: Saints Sec Chips is
// SaintsSec's own shelf; Community Chips is everyone else's —
// filtered by the search text while a search is entered, the
// whole general list otherwise.
// Load one chip from the folder into Chip Studio — the single
// path behind the Studio's own "Open a chip…" picker and the
// Edit in Studio buttons on chip cards, so the draft is built
// exactly the same way from either door: the source read, the
// files list (root.py synthesized when the chip carries a
// single file), and the snapshot that marks the draft clean.
// onOk runs once the draft is in (the cards use it to land on
// the Studio tab); onErr receives the failure in words — where
// it is shown is the caller's choice, and it is never swallowed.
function loadChipIntoStudio(file, onOk, onErr) {
  fetch("/api/chips/source?file=" + encodeURIComponent(file)).then(function (r) { return r.json(); }).then(function (j) {
    if (j.ok) {
      var fs = (j.files && j.files.length) ? j.files : [{ path: "root.py", content: j.code }];
      studioDraft = { file: j.file, name: j.name, description: j.description, code: j.code, output: j.output, files: fs, active: "root.py", folds: [], snapshot: "", icon: (j.icon && j.icon.length) ? j.icon.join("\n") : "" };
      studioDraft.snapshot = studioSnapshot(studioDraft);
      studioMsg = "Editing " + j.name + " — saving re-forges its chip with the new code inside."; studioMade = null; studioExtras = [];
      if (onOk) onOk(j);
    }
    else if (onErr) onErr(j.error || "That chip could not be read.");
    render();
  }).catch(function () { if (onErr) onErr("The bridge could not be reached."); render(); });
}
// One chip from the local folder (chips/ on this machine) as a
// card — shared by the Local Chips tab's two groups. This card is
// the chip's single management home (issue #21): every action on
// it is a button; the .png download is a button-styled link.
// Same two-column split as the catalog cards: the management
// controls sit in the left column, and the right column —
// anchored to the card's right side — carries the primary action
// (Run) on top with Download .png directly beneath it.
function localChipCardHtml(c) {
  var stem = String(c.file || "").replace(/.png$/i, "");
  var exp = chipExp[c.file];
  var pub = chipPub[c.file];
  var red = chipReadmeEd[c.file];
  // The chip's catalog record, when the catalog has been searched:
  // the installed entry whose local file is this chip's file. It
  // carries the update state for GitHub installs, and its full
  // name is a forged chip's delete address (the bridge keeps a
  // local/… record for forged chips); without one, a forged chip
  // deletes by "local/" + its file stem, which the bridge
  // resolves the same way.
  var cat = null;
  if (chipCatalog && chipCatalog.chips) {
    for (var ci = 0; ci < chipCatalog.chips.length; ci++) {
      if (chipCatalog.chips[ci].localFile && chipCatalog.chips[ci].localFile === c.file) { cat = chipCatalog.chips[ci]; break; }
    }
  }
  var delName = c.sourceKey ? c.sourceKey : (cat ? cat.fullName : "local/" + stem);
  var reqLine = (c.requirements && c.requirements.length)
    ? "<div style='color:var(--dim);font-size:12px;margin-top:4px'>Declares dependencies: " + esc(c.requirements.join(", ")) + " — not installed automatically</div>"
    : "";
  if (c.unreadable) {
    // Issue #79 (build .86): a cartridge that does not parse is
    // shown honestly — it can't run or be edited, it is skipped
    // by the pill row and the runners, but it is still here, and
    // still deletable, instead of silently absent.
    return "<div class='card' style='flex:0 0 auto'><b>" + esc(c.name) + "</b> <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(c.file) + "</span>" +
      "<p style='color:var(--am);font-size:12px'>This chip's cartridge couldn't be read — the .png is in the chips folder, but the code inside it doesn't parse, so it can't run. It still shows here so it can be deleted.</p>" +
      reqLine +
      "<div style='margin-top:6px'><button class='ghost' data-cdelete='" + esc(delName) + "' aria-label='Delete chip " + esc(c.name) + "'>Delete</button></div></div>";
  }
  // Update actions belong to GitHub-installed chips only — a
  // forged chip has no repo to check against. The button rides
  // the same data-cupdate path the catalog card used: the update
  // endpoint checks live, so "Check for updates" is right even
  // when the catalog has not returned this chip's repo.
  var upd = "";
  if (c.sourceKey) {
    upd = (cat && cat.updateAvailable)
      ? "<button class='ghost' data-cupdate='" + esc(c.sourceKey) + "' aria-label='Update chip " + esc(c.name) + "'>Update" + (cat.latestRelease ? " to " + esc(cat.latestRelease.tag) : "") + "</button>"
      : "<button class='ghost' data-cupdate='" + esc(c.sourceKey) + "' aria-label='Check chip " + esc(c.name) + " for updates'>Check for updates</button>";
  }
  return "<div class='card'><b>" + esc(c.name) + "</b> <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(c.file) + "</span>" + (c.locallyEdited ? " <span class='mono' style='color:var(--am);font-size:11px'>EDITED LOCALLY" + (c.sourceKey ? " · DIVERGES FROM " + esc(c.sourceKey) : "") + "</span>" : (c.sourceKey ? " <span class='mono' style='color:var(--dim);font-size:11px'>INSTALLED FROM " + esc(c.sourceKey) + "</span>" : ""))
  + "<div class='lchip-actions'><div class='lchip-side'><label style='color:var(--dim);font-size:12px'>Version <input id='chipver-" + esc(stem) + "' type='text' value='0.1.0' style='width:80px' aria-label='Export version for chip " + esc(c.name) + "'></label><button class='ghost' data-chipexport='" + esc(c.file) + "' aria-label='Export chip " + esc(c.name) + " for GitHub'>Export for GitHub</button><button class='ghost' data-chippub='" + esc(c.file) + "' aria-label='Publish chip " + esc(c.name) + " to GitHub'>Publish to GitHub</button><button class='ghost' data-chipreadme='" + esc(c.file) + "' aria-label='Edit README for chip " + esc(c.name) + "'>Edit README</button><button class='ghost' data-chipedit='" + esc(c.file) + "' aria-label='Edit chip " + esc(c.name) + " in Chip Studio'>Edit in Studio</button>"
  + upd + "<button class='ghost' data-cdelete='" + esc(delName) + "' aria-label='Delete chip " + esc(c.name) + "'>Delete</button>"
  + reqLine
  + (exp ? (exp.error ? "<span style='color:var(--am);font-size:12px'>" + esc(exp.error) + "</span>" : "<span style='font-size:12px'>Repo ZIP ready: <a class='ghost' href='/api/chips/export-file?name=" + encodeURIComponent(exp.file) + "' download='" + esc(exp.file) + "'>" + esc(exp.file) + "</a></span><span class='mono' style='color:var(--dim);font-size:11px'>" + exp.files.map(function (f) { return esc(f); }).join(" · ") + "</span>") : "")
  + "</div><div class='lchip-main'><button class='act' data-lchip='" + esc(stem) + "'>Run</button><a class='ghost' href='/api/chips/file?name=" + encodeURIComponent(c.file) + "' download='" + esc(c.file) + "'>Download .png</a></div></div>"
  + pubPanelHtml(pub, "chip", c.file) + readmeEdHtml(red, "chip", c.file)
  + "<pre class='out mono' id='lchip-" + esc(stem) + "' style='display:none'></pre></div>";
}
// The Local Chips tab: what's on this machine, in two groups —
// Installed (pulled from the catalogs) and Forged (made here).
function nurLocalHtml() {
  if (!wfData) return "<p style='color:var(--dim)'>Loading the chips on this machine…</p>";
  var chips = wfData.chips || [];
  var installed = chips.filter(function (c) { return c.source === "github"; });
  var forged = chips.filter(function (c) { return c.source !== "github"; });
  var h = "<p style='color:var(--dim)'>Every chip on this machine is a single .png with its whole codebase embedded inside the image. Download a chip, share the image, load it back: the code travels with the picture. This tab is the one place to manage the chips you have — each card carries every management action — while the Saints Sec and Community tabs are for finding and installing new ones.</p>";
  h += "<h3 style='margin-top:14px'>Installed · " + installed.length + "</h3>";
  h += installed.length ? installed.map(localChipCardHtml).join("") : "<p style='color:var(--dim)'>Nothing installed yet — install a chip from the Saints Sec or Community tabs and it lands here.</p>";
  h += "<h3 style='margin-top:16px'>Forged · " + forged.length + "</h3>";
  h += forged.length ? forged.map(localChipCardHtml).join("") : "<p style='color:var(--dim)'>Nothing forged yet — forge a chip in Chip Studio, or drop a chip .png into the chips folder, and it lands here.</p>";
  return h;
}
function nurCardsHtml() {
  if (nurTab === "local") return nurLocalHtml();
  if (!chipCatalog || !chipCatalog.chips) return "";
  // Only true catalog entries render in the grid (issue #21):
  // the payload's appended install-summary entries (inCatalog
  // false) are the Local Chips tab's business now, never a
  // second card here — an installed chip shows once, as its
  // repo entry in its installed state.
  var list = chipCatalog.chips.filter(function (c) { return c.inCatalog && (nurTab === "saintssec" ? nurIsSaints(c) : !nurIsSaints(c)); });
  if (nurTab === "community") {
    var q = nurQuery.trim().toLowerCase();
    if (q) list = list.filter(function (c) { return nurMatches(c, q); });
  }
  if (!list.length) {
    if (!chipCatalog.chips.some(function (c) { return c.inCatalog; })) return "<p style='color:var(--dim)'>No repos carry the navi-chips topic right now.</p>";
    if (nurTab === "community" && nurQuery.trim()) return "<p style='color:var(--dim)'>No community chips match “" + esc(nurQuery.trim()) + "” — clear the search to see the whole list.</p>";
    return nurTab === "saintssec"
      ? "<p style='color:var(--dim)'>No SaintsSec chips in the catalog yet — Saints Sec publishes under the SaintsSec name on GitHub.</p>"
      : "<p style='color:var(--dim)'>No community chips in the catalog yet — every navi-chips repo outside SaintsSec lands here.</p>";
  }
  return "<div class='nur-grid'>" + list.map(nurCardHtml).join("") + "</div>";
}
// The "N of M community chips match …" line under the Community
// search — empty unless a search is actually entered.
function nurMetaText() {
  if (nurTab !== "community" || !nurQuery.trim() || !chipCatalog || !chipCatalog.chips) return "";
  var q = nurQuery.trim().toLowerCase();
  var comm = chipCatalog.chips.filter(function (c) { return c.inCatalog && !nurIsSaints(c); });
  var n = comm.filter(function (c) { return nurMatches(c, q); }).length;
  return n + " of " + comm.length + " community chips match “" + nurQuery.trim() + "”.";
}

function githubViewHtml() {
  // The GitHub section is her pulse window: a peek into the project
  // itself - AlexKollar/Apex, live from the GitHub API through
  // the bridge. Four tabs: Overview (the pulse), Issues (the live
  // open-issues list), Roadmap (Alex's project board, a webview
  // window in the shell) and Discussions (the project's forum,
  // likewise). Account and backup live in Settings -> GitHub &
  // Backup; this section is for looking at the project.
  var h = "<h3>GitHub</h3>";
  h += "<div role='tablist' aria-label='GitHub section tabs' class='tabbar' style='margin-bottom:10px'>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "overview") + "' class='" + (githubTab === "overview" ? "act" : "ghost") + "' id='gh-tab-overview'>Overview</button>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "issues") + "' class='" + (githubTab === "issues" ? "act" : "ghost") + "' id='gh-tab-issues'>Issues</button>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "roadmap") + "' class='" + (githubTab === "roadmap" ? "act" : "ghost") + "' id='gh-tab-roadmap'>Roadmap</button>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "discussions") + "' class='" + (githubTab === "discussions" ? "act" : "ghost") + "' id='gh-tab-discussions'>Discussions</button></div>";
  if (githubTab === "roadmap" || githubTab === "discussions") {
    h += githubWebviewTabHtml(githubTab);
    return h;
  }
  if (githubTab === "issues") {
    h += "<div class='card'><h3>Issues — AlexKollar/Apex</h3><p style='color:var(--dim)'>The repo's current open issues, live from GitHub. Looking needs <b>no account at all</b> — and neither does this list. Clicking an issue opens it on GitHub, outside her window; filing happens there, with your own account.</p>";
    h += "<button class='ghost' id='gh-issues-refresh'>Refresh</button> <button class='ghost' id='gh-issues-page'>Open the GitHub Issues page ↗</button>";
    if (githubIssuesFetching && !githubIssues) h += "<p style='color:var(--dim);margin-top:8px'>Loading issues…</p>";
    else if (githubIssuesError && !githubIssues) h += "<div class='card' style='border-color:var(--red);margin-top:8px'><b style='color:var(--red)'>Couldn't load the issues list.</b><br><span style='color:var(--dim)'>" + esc(githubIssuesError) + "</span></div>";
    else if (githubIssues) {
      if (githubIssuesError) h += "<p style='color:var(--am);font-size:12px;margin-top:6px'>Refresh failed — showing the last list she loaded. " + esc(githubIssuesError) + "</p>";
      h += githubIssues.length ? githubIssueRowsHtml(githubIssues) : "<p style='color:var(--dim);margin-top:8px'>No open issues right now — the queue is clear.</p>";
      h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:8px'>" + githubIssues.length + " open · fetched " + esc(ghWhen(githubIssuesFetchedAt) || "just now") + "</p>";
    }
    h += ghFooterHtml("File an issue", NAVI_REPO_URL + "/issues/new");
    h += "</div>";
    return h;
  }
  var pu = githubPulse;
  h += "<div class='card'><div style='display:flex;align-items:center;gap:8px;flex-wrap:wrap'><h3 style='margin:0'>Project pulse</h3><button class='ghost' id='gh-pulse-refresh' style='margin-left:auto'>Refresh</button></div>";
  if (githubPulseFetching && !pu) h += "<p style='color:var(--dim)'>Reading the repo…</p>";
  else if (githubPulseError && !pu) h += "<div class='card' style='border-color:var(--red);margin-top:8px'><b style='color:var(--red)'>Couldn't read the repo.</b><br><span style='color:var(--dim)'>" + esc(githubPulseError) + " Public GitHub allows a modest number of unauthenticated reads per hour — if this is a rate limit, it clears on its own.</span></div>";
  else if (pu) {
    if (githubPulseError) h += "<p style='color:var(--am);font-size:12px'>Refresh failed — showing the last pulse she read. " + esc(githubPulseError) + "</p>";
    if (pu.description) h += "<p style='color:var(--text);margin-top:6px'>" + esc(pu.description) + "</p>";
    h += "<div style='display:flex;gap:14px;flex-wrap:wrap;margin-top:8px'>" +
      "<span><b>" + pu.stars + "</b> <span style='color:var(--dim)'>stars</span></span>" +
      "<span><b>" + pu.forks + "</b> <span style='color:var(--dim)'>forks</span></span>" +
      "<span><b>" + pu.watchers + "</b> <span style='color:var(--dim)'>watchers</span></span>" +
      "<span><b>" + pu.openIssuesCount + "</b> <span style='color:var(--dim)'>open issues</span></span>" +
      (pu.commitCount !== null && pu.commitCount !== undefined ? "<span><b>" + pu.commitCount + "</b> <span style='color:var(--dim)'>commits</span></span>" : "") +
      "<span><b>" + esc(pu.language) + "</b> <span style='color:var(--dim)'>language</span></span>" +
      "<span><b>" + esc(pu.defaultBranch) + "</b> <span style='color:var(--dim)'>default branch</span></span></div>";
    h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:8px'>LAST PUSH · " + esc(ghWhen(pu.pushedAt) || "—") + "</p>";
    // Issue #25: the pulse's own entries are cards too, in the
    // issue cards' frame. They are not issues, so their clicks
    // keep the guarded openExternal route (their URLs never
    // match the #24 issue shape) — only the shape changes.
    if (pu.latestRelease) h += "<button type='button' data-gh-issue='" + esc(pu.latestRelease.url) + "' style='display:block;width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-top:8px;cursor:pointer;color:var(--text);font:inherit' aria-label='Open release " + esc(pu.latestRelease.tag) + " on GitHub'><span class='mono' style='color:var(--dim);font-size:11px'>LATEST RELEASE</span><br><b>" + esc(pu.latestRelease.tag) + (pu.latestRelease.name ? " — " + esc(pu.latestRelease.name) : "") + "</b> <span style='color:var(--dim);font-size:12px'>" + esc(ghWhen(pu.latestRelease.publishedAt)) + "</span></button>";
    else h += "<p style='color:var(--dim);margin-top:6px'>No releases yet.</p>";
    if (pu.commits && pu.commits.length) {
      h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:10px'>RECENT COMMITS</p>" + pu.commits.map(function (c) {
        return "<button type='button' data-gh-issue='" + esc(c.url) + "' style='display:block;width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-top:8px;cursor:pointer;color:var(--text);font:inherit' aria-label='Open commit " + esc(c.sha) + " on GitHub'><span class='mono' style='color:var(--cy);font-size:12px'>" + esc(c.sha) + "</span> <span>" + esc(c.message) + "</span><br><span style='color:var(--dim);font-size:12px'>" + esc(c.author) + (c.date ? " · " + esc(ghWhen(c.date)) : "") + "</span></button>";
      }).join("");
    }
    if (pu.issues && pu.issues.length) {
      h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:10px'>OPEN ISSUES</p>" + githubIssueRowsHtml(pu.issues);
    }
    h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:8px'>Fetched " + esc(ghWhen(githubPulseFetchedAt) || "just now") + " · live from the GitHub API</p>";
  }
  h += "</div>";
  h += "<div class='card'><h3>The repo</h3><p style='color:var(--dim)'>Apex lives at <span class='mono'>AlexKollar/Apex</span> — her fresh home, started for this rebuild. The original Navi she grew from stays at SaintsSec/Navi as the legacy archive. Account things — sign-in, backup, import — live in <b>Settings → GitHub &amp; Backup</b>; this section is for looking at the project.</p><button class='act' id='gh-repo'>The repo itself ↗</button> <button class='ghost' id='gh-issues-page'>GitHub Issues page ↗</button> <button class='ghost' id='gh-legacy'>Original Navi (legacy) ↗</button></div>";
  return h;
}
