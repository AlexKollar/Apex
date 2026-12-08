"use strict";
// library.js: The GitHub view, chip and RAG cards, the voice pages.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

function ghWhen(iso) {
  if (!iso) return "";
  var d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
// The status column's backup readout, kept simple on purpose:
// "# files | # days ago" — read from the same backup record
// Settings → GitHub & Backup manages (the manifest's file count
// and the last backup's time), so the two can never disagree.
// The full detail stays on the Settings page.
function ghBackupSummary(gh) {
  if (!gh || !gh.lastBackupAt) return "No backup yet";
  var then = new Date(gh.lastBackupAt).getTime();
  if (isNaN(then)) return "No backup yet";
  // Binary by the operator's rule: only a complete record (a time
  // AND a file count) earns the "# files | # days ago" readout —
  // a partial record reads "No backup yet", never a mixed
  // placeholder like "— files | 0 days ago".
  if (typeof gh.lastBackupFileCount !== "number" || !(gh.lastBackupFileCount > 0)) return "No backup yet";
  var days = Math.floor((Date.now() - then) / 86400000);
  if (days < 0) days = 0;
  return gh.lastBackupFileCount + " file" + (gh.lastBackupFileCount === 1 ? "" : "s") + " | " + days + " day" + (days === 1 ? "" : "s") + " ago";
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
    var labels = (i.labels || []).map(function (l) { return "<span class='mono text-2xs t-dim' style='border:1px solid var(--line);border-radius:999px;padding:1px 7px'>" + esc(l) + "</span>"; }).join(" ");
    return "<button type='button' data-gh-issue='" + esc(i.url) + "' class='block w-full text-left mt-8 pointer t-text' style='background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:inherit' aria-label='Open issue #" + i.number + " on GitHub'>" +
      "<span class='mono t-accent text-sm'>#" + i.number + "</span> <b>" + esc(i.title) + "</b><br>" +
      "<span class='note'>" + esc(i.state) + (i.author ? " · @" + esc(i.author) : "") + (i.updatedAt ? " · updated " + esc(ghWhen(i.updatedAt)) : "") + (i.comments ? " · " + i.comments + " comment" + (i.comments === 1 ? "" : "s") : "") + "</span>" +
      (labels ? "<br><span class='inline-flex gap-4 wrap mt-4'>" + labels + "</span>" : "") +
      "</button>";
  }).join("");
}
// The quiet footer each GitHub tab (Overview excepted — it stays
// exactly as it is) carries at its bottom: one small link, blended
// into the UI, that leads to the matching place in the repository
// on GitHub — file an issue from Issues, the board from Roadmap,
// a new discussion from Discussions.
function ghFooterHtml(label, url) {
  return "<p class='mono note-sm divider-top mt-14' style='padding-top:9px'>ON GITHUB · <button type='button' data-gh-open='" + url + "' class='t-accent pointer' style='background:none;border:none;padding:0;font:inherit;text-decoration:underline dotted' aria-label='" + label + " — opens on GitHub'>" + label + " ↗</button></p>";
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
  var h = "<div class='card'><h3>" + title + "</h3><p class='t-dim'>" + what + "</p>";
  if (docsInShell()) {
    h += "<p class='t-dim'>It lives in its own Apex window — a real webview, opened natively by the shell, because GitHub will not be framed inside another page. The window opens when you pick this tab; if it has been closed or buried, bring it up again:</p>";
    h += "<button class='act' id='gh-webview-open'>Open the " + title + " window</button> <button class='ghost' data-gh-open='" + url + "'>Open on GitHub instead ↗</button>";
    h += "<p class='note mt-8'>GitHub may ask you to sign in inside that window for anything beyond reading. That is GitHub's door — it just happens to be in her window instead of your browser.</p>";
  } else {
    h += "<p class='t-dim'>In her desktop window this tab opens as a webview of its own. Out here in a plain browser there is no window to give it — and GitHub refuses to be framed inside another page — so this tab cannot embed it. It lives on GitHub:</p>";
    h += "<button class='act' data-gh-open='" + url + "'>Open the " + (isRoadmap ? "Roadmap board" : "Discussions") + " on GitHub ↗</button>";
  }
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
  var badge = c.installed ? (c.updateAvailable ? "<span class='mono t-warn text-xs'>UPDATE AVAILABLE</span>" : "<span class='mono t-ok text-xs'>INSTALLED" + (c.installedRef ? " · " + esc(c.installedRef) : "") + "</span>") : (c.inCatalog ? "<span class='mono note-sm'>NOT INSTALLED</span>" : "<span class='mono note-sm'>LOCAL CHIP</span>");
  if (c.locallyEdited) badge += " <span class='mono t-warn text-xs'>EDITED LOCALLY</span>";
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
  if (c.installed) links += " <span class='note-sm'>Manage it under Local Chips.</span>";
  var main = "";
  if (!c.installed && c.inCatalog) main += "<button class='act' data-cinstall='" + esc(c.fullName) + "'>Install</button>";
  // Issue #22: an installed chip — this repo's own install, or a
  // slug match (the bridge reconciles by slug, forged chips
  // included) — shows its Install grayed out and dead, never a
  // second live install over the copy already on this machine.
  else if (c.installed) main += "<button class='act' disabled aria-label='" + esc(c.name) + " is already installed' style='opacity:.45;cursor:default'>Install</button>";
  if (c.installed && c.inCatalog) main += "<button class='ghost mt-6' data-cuninstall='" + esc(c.fullName) + "' aria-label='Uninstall chip " + esc(c.name) + "'>Uninstall</button>";
  var head = "<div class='flex gap-8 items-start flex-none'><div class='flex-1 min-w-0'><b class='truncate block lh-135'>" + esc(c.name) + "</b><span class='mono note-sm truncate block lh-14'>" + esc(c.fullName) + "</span></div><span class='flex-none'>" + badge + "</span></div>";
  var front = "<div class='flip-face'>" + head
    + (c.description ? "<p class='note flex-none' style='line-height:1.45;margin:4px 0 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden'>" + esc(c.description) + "</p>" : "")
    + "<p class='mono note-sm lh-14 flex-none' style='margin:2px 0 0'>★ " + c.stars + " · forks " + c.forks + " · " + esc(c.language) + " · " + c.openIssues + " open issues</p>"
    + "<p class='mono note-sm truncate lh-14 flex-none' style='margin:2px 0 0'>" + rel + "</p>"
    + "<div class='flip-actions'><div class='flip-side'>" + links + "</div>"
    + "<div class='flip-main'>" + main + "<button class='ghost t-accent' data-flipbtn aria-label='Read the README for " + esc(c.name) + "'>README →</button></div></div></div>";
  var backHead = "<div class='flex gap-8 items-start flex-none'><div class='flex-1 min-w-0'><b class='truncate block lh-135'>" + esc(c.name) + "</b><span class='mono note-sm truncate block lh-14'>" + esc(c.fullName) + " · ★ " + c.stars + " · " + esc(c.language) + " · " + c.openIssues + " open issues</span></div><span class='flex-none'>" + badge + "</span></div>";
  var back = "<div class='flip-face flip-back'>" + backHead
    + "<div class='flip-scroll md-root' data-readme='" + esc(c.fullName) + "'><p class='t-dim'>Loading the README from GitHub…</p></div>"
    + "<div class='flip-foot'><a class='ghost' href='" + esc(c.htmlUrl) + "/issues' target='_blank' rel='noreferrer'>Issues ↗</a>"
    + (c.hasWiki ? " <a class='ghost' href='" + esc(c.htmlUrl) + "/wiki' target='_blank' rel='noreferrer'>Documentation ↗</a>" : "")
    + " <button class='ghost ml-auto t-accent' data-flipbtn aria-label='Flip " + esc(c.name) + " back to the front'>← Front</button></div></div>";
  return "<div class='flip-card' data-flipcard='" + esc(c.fullName) + "'><div class='flip-inner'>" + front + back + "</div></div>";
}
function paintNurReadme(full) {
  var rec = nurReadmes[full];
  document.querySelectorAll("[data-readme]").forEach(function (el) {
    if (el.getAttribute("data-readme") !== full) return;
    if (!rec || rec.state === "loading") el.innerHTML = "<p class='t-dim'>Loading the README from GitHub…</p>";
    else if (rec.state === "ok") el.innerHTML = mdToHtml(rec.markdown || "");
    else el.innerHTML = "<p class='t-dim'>" + esc(rec.error || "The README could not be loaded.") + "</p>";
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
  var badge = c.installed ? (c.updateAvailable ? "<span class='mono t-warn text-xs'>UPDATE AVAILABLE</span>" : "<span class='mono t-ok text-xs'>INSTALLED" + (c.installedRef ? " · " + esc(c.installedRef) : "") + "</span>") : "<span class='mono note-sm'>NOT INSTALLED</span>";
  if (c.locallyEdited) badge += " <span class='mono t-warn text-xs'>EDITED LOCALLY</span>";
  var rel = c.latestRelease ? "latest release " + esc(c.latestRelease.tag) + " · " + esc(String(c.latestRelease.publishedAt || "").slice(0, 10)) : "no releases yet — installs track the default branch";
  var exact = c.installed && !c.slugMatched;
  var links = "";
  if (c.htmlUrl) links += "<a class='ghost' href='" + esc(c.htmlUrl) + "' target='_blank' rel='noreferrer'>View on GitHub</a>";
  if (c.latestRelease && c.latestRelease.url) links += " <a class='ghost' href='" + esc(c.latestRelease.url) + "' target='_blank' rel='noreferrer' aria-label='Open release " + esc(c.latestRelease.tag) + " of " + esc(c.name) + " on GitHub'>Release " + esc(c.latestRelease.tag) + "</a>";
  if (exact && !c.updateAvailable) links += " <button class='ghost' data-ragupdate='" + esc(c.fullName) + "'>Check for updates</button>";
  if (exact) links += " <button class='ghost' data-ragdelete='" + esc(c.fullName) + "'>Delete</button>";
  if (exact) links += " <label class='text-sm self-center'><input type='checkbox' data-ragtoggle='" + esc(c.fullName) + "'" + (c.active ? " checked" : "") + "> Active — feeds her answers</label>";
  if (c.slugMatched) links += " <span class='note-sm'>Manage it under On this machine.</span>";
  var main = "";
  if (!c.installed) main += "<button class='act' data-raginstall='" + esc(c.fullName) + "'>Install</button>";
  else if (c.updateAvailable) main += "<button class='act' data-ragupdate='" + esc(c.fullName) + "'>Update" + (c.latestRelease ? " to " + esc(c.latestRelease.tag) : "") + "</button>";
  else main += "<button class='act' disabled aria-label='" + esc(c.name) + " is already installed' style='opacity:.45;cursor:default'>Install</button>";
  var head = "<div class='flex gap-8 items-start flex-none'><div class='flex-1 min-w-0'><b class='truncate block lh-135'>" + esc(c.name) + "</b><span class='mono note-sm truncate block lh-14'>" + esc(c.fullName) + "</span></div><span class='flex-none'>" + badge + "</span></div>";
  var front = "<div class='flip-face'>" + head
    + (c.description ? "<p class='note flex-none' style='line-height:1.45;margin:4px 0 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden'>" + esc(c.description) + "</p>" : "")
    + "<p class='mono note-sm lh-14 flex-none' style='margin:2px 0 0'>★ " + c.stars + " · forks " + c.forks + " · " + esc(c.language) + " · " + c.openIssues + " open issues</p>"
    + "<p class='mono note-sm truncate lh-14 flex-none' style='margin:2px 0 0'>" + rel + (c.installed && c.docCount != null ? " · " + c.docCount + " documents on this machine" : "") + "</p>"
    + "<div class='flip-actions'><div class='flip-side'>" + links + "</div>"
    + "<div class='flip-main'>" + main + "<button class='ghost t-accent' data-flipbtn aria-label='Read the README for " + esc(c.name) + "'>README →</button></div></div></div>";
  var backHead = "<div class='flex gap-8 items-start flex-none'><div class='flex-1 min-w-0'><b class='truncate block lh-135'>" + esc(c.name) + "</b><span class='mono note-sm truncate block lh-14'>" + esc(c.fullName) + " · ★ " + c.stars + " · " + esc(c.language) + " · " + c.openIssues + " open issues</span></div><span class='flex-none'>" + badge + "</span></div>";
  var back = "<div class='flip-face flip-back'>" + backHead
    + "<div class='flip-scroll md-root' data-packreadme='" + esc(c.fullName) + "'><p class='t-dim'>Loading the README from GitHub…</p></div>"
    + "<div class='flip-foot'><a class='ghost' href='" + esc(c.htmlUrl) + "/issues' target='_blank' rel='noreferrer'>Issues ↗</a>"
    + (c.hasWiki ? " <a class='ghost' href='" + esc(c.htmlUrl) + "/wiki' target='_blank' rel='noreferrer'>Documentation ↗</a>" : "")
    + " <button class='ghost ml-auto t-accent' data-flipbtn aria-label='Flip " + esc(c.name) + " back to the front'>← Front</button></div></div>";
  return "<div class='flip-card' data-ragflipcard='" + esc(c.fullName) + "'><div class='flip-inner'>" + front + back + "</div></div>";
}
function paintRagReadme(full) {
  var rec = ragReadmes[full];
  document.querySelectorAll("[data-packreadme]").forEach(function (el) {
    if (el.getAttribute("data-packreadme") !== full) return;
    if (!rec || rec.state === "loading") el.innerHTML = "<p class='t-dim'>Loading the README from GitHub…</p>";
    else if (rec.state === "ok") el.innerHTML = mdToHtml(rec.markdown || "");
    else el.innerHTML = "<p class='t-dim'>" + esc(rec.error || "The README could not be loaded.") + "</p>";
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
    ? "<div class='note mt-4'>Declares dependencies: " + esc(c.requirements.join(", ")) + " — not installed automatically</div>"
    : "";
  if (c.unreadable) {
    // Issue #79 (build .86): a cartridge that does not parse is
    // shown honestly — it can't run or be edited, it is skipped
    // by the pill row and the runners, but it is still here, and
    // still deletable, instead of silently absent.
    return "<div class='card flex-none'><b>" + esc(c.name) + "</b> <span class='mono note-sm'>" + esc(c.file) + "</span>" +
      "<p class='t-warn text-sm'>This chip's cartridge couldn't be read — the .png is in the chips folder, but the code inside it doesn't parse, so it can't run. It still shows here so it can be deleted.</p>" +
      reqLine +
      "<div class='mt-6'><button class='ghost' data-cdelete='" + esc(delName) + "' aria-label='Delete chip " + esc(c.name) + "'>Delete</button></div></div>";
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
  return "<div class='card'><b>" + esc(c.name) + "</b> <span class='mono note-sm'>" + esc(c.file) + "</span>" + (c.locallyEdited ? " <span class='mono t-warn text-xs'>EDITED LOCALLY" + (c.sourceKey ? " · DIVERGES FROM " + esc(c.sourceKey) : "") + "</span>" : (c.sourceKey ? " <span class='mono note-sm'>INSTALLED FROM " + esc(c.sourceKey) + "</span>" : ""))
  + "<div class='lchip-actions'><div class='lchip-side'><label class='note'>Version <input id='chipver-" + esc(stem) + "' type='text' value='0.1.0' style='width:80px' aria-label='Export version for chip " + esc(c.name) + "'></label><button class='ghost' data-chipexport='" + esc(c.file) + "' aria-label='Export chip " + esc(c.name) + " for GitHub'>Export for GitHub</button><button class='ghost' data-chippub='" + esc(c.file) + "' aria-label='Publish chip " + esc(c.name) + " to GitHub'>Publish to GitHub</button><button class='ghost' data-chipreadme='" + esc(c.file) + "' aria-label='Edit README for chip " + esc(c.name) + "'>Edit README</button><button class='ghost' data-chipedit='" + esc(c.file) + "' aria-label='Edit chip " + esc(c.name) + " in Chip Studio'>Edit in Studio</button>"
  + upd + "<button class='ghost' data-cdelete='" + esc(delName) + "' aria-label='Delete chip " + esc(c.name) + "'>Delete</button>"
  + reqLine
  + (exp ? (exp.error ? "<span class='t-warn text-sm'>" + esc(exp.error) + "</span>" : "<span class='text-sm'>Repo ZIP ready: <a class='ghost' href='/api/chips/export-file?name=" + encodeURIComponent(exp.file) + "' download='" + esc(exp.file) + "'>" + esc(exp.file) + "</a></span><span class='mono note-sm'>" + exp.files.map(function (f) { return esc(f); }).join(" · ") + "</span>") : "")
  + "</div><div class='lchip-main'><button class='act' data-lchip='" + esc(stem) + "'>Run</button><a class='ghost' href='/api/chips/file?name=" + encodeURIComponent(c.file) + "' download='" + esc(c.file) + "'>Download .png</a></div></div>"
  + pubPanelHtml(pub, "chip", c.file) + readmeEdHtml(red, "chip", c.file)
  + "<pre class='out mono' id='lchip-" + esc(stem) + "' style='display:none'></pre></div>";
}
// The Local Chips tab: what's on this machine, in two groups —
// Installed (pulled from the catalogs) and Forged (made here).
function nurLocalHtml() {
  if (!wfData) return "<p class='t-dim'>Loading the chips on this machine…</p>";
  var chips = wfData.chips || [];
  var installed = chips.filter(function (c) { return c.source === "github"; });
  var forged = chips.filter(function (c) { return c.source !== "github"; });
  var h = "<p class='t-dim'>Every chip on this machine is a single .png with its whole codebase embedded inside the image. Download a chip, share the image, load it back: the code travels with the picture. This tab is the one place to manage the chips you have — each card carries every management action — while the Saints Sec and Community tabs are for finding and installing new ones.</p>";
  h += "<h3 class='mt-14'>Installed · " + installed.length + "</h3>";
  h += installed.length ? installed.map(localChipCardHtml).join("") : "<p class='t-dim'>Nothing installed yet — install a chip from the Saints Sec or Community tabs and it lands here.</p>";
  h += "<h3 class='mt-16'>Forged · " + forged.length + "</h3>";
  h += forged.length ? forged.map(localChipCardHtml).join("") : "<p class='t-dim'>Nothing forged yet — forge a chip in Chip Studio, or drop a chip .png into the chips folder, and it lands here.</p>";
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
    if (!chipCatalog.chips.some(function (c) { return c.inCatalog; })) return "<p class='t-dim'>No repos carry the navi-chips topic right now.</p>";
    if (nurTab === "community" && nurQuery.trim()) return "<p class='t-dim'>No community chips match “" + esc(nurQuery.trim()) + "” — clear the search to see the whole list.</p>";
    return nurTab === "saintssec"
      ? "<p class='t-dim'>No SaintsSec chips in the catalog yet — Saints Sec publishes under the SaintsSec name on GitHub.</p>"
      : "<p class='t-dim'>No community chips in the catalog yet — every navi-chips repo outside SaintsSec lands here.</p>";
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
  h += "<div role='tablist' aria-label='GitHub section tabs' class='tabbar mb-10'>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "overview") + "' class='" + (githubTab === "overview" ? "act" : "ghost") + "' id='gh-tab-overview'>Overview</button>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "issues") + "' class='" + (githubTab === "issues" ? "act" : "ghost") + "' id='gh-tab-issues'>Issues</button>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "roadmap") + "' class='" + (githubTab === "roadmap" ? "act" : "ghost") + "' id='gh-tab-roadmap'>Roadmap</button>" +
    "<button type='button' role='tab' aria-selected='" + (githubTab === "discussions") + "' class='" + (githubTab === "discussions" ? "act" : "ghost") + "' id='gh-tab-discussions'>Discussions</button></div>";
  if (githubTab === "roadmap" || githubTab === "discussions") {
    h += githubWebviewTabHtml(githubTab);
    return h;
  }
  if (githubTab === "issues") {
    h += "<div class='card'><h3>Issues — AlexKollar/Apex</h3><p class='t-dim'>The repo's current open issues, live from GitHub. Looking needs <b>no account at all</b> — and neither does this list. Clicking an issue opens it on GitHub, outside her window; filing happens there, with your own account.</p>";
    h += "<button class='ghost' id='gh-issues-refresh'>Refresh</button> <button class='ghost' id='gh-issues-page'>Open the GitHub Issues page ↗</button>";
    if (githubIssuesFetching && !githubIssues) h += "<p class='t-dim mt-8'>Loading issues…</p>";
    else if (githubIssuesError && !githubIssues) h += "<div class='card b-danger mt-8'><b class='t-danger'>Couldn't load the issues list.</b><br><span class='t-dim'>" + esc(githubIssuesError) + "</span></div>";
    else if (githubIssues) {
      if (githubIssuesError) h += "<p class='t-warn text-sm mt-6'>Refresh failed — showing the last list she loaded. " + esc(githubIssuesError) + "</p>";
      h += githubIssues.length ? githubIssueRowsHtml(githubIssues) : "<p class='t-dim mt-8'>No open issues right now — the queue is clear.</p>";
      h += "<p class='mono note-sm mt-8'>" + githubIssues.length + " open · fetched " + esc(ghWhen(githubIssuesFetchedAt) || "just now") + "</p>";
    }
    h += ghFooterHtml("File an issue", NAVI_REPO_URL + "/issues/new");
    h += "</div>";
    return h;
  }
  var pu = githubPulse;
  h += "<div class='card'><div class='flex items-center gap-8 wrap'><h3 class='m-0'>Project pulse</h3><button class='ghost ml-auto' id='gh-pulse-refresh'>Refresh</button></div>";
  if (githubPulseFetching && !pu) h += "<p class='t-dim'>Reading the repo…</p>";
  else if (githubPulseError && !pu) h += "<div class='card b-danger mt-8'><b class='t-danger'>Couldn't read the repo.</b><br><span class='t-dim'>" + esc(githubPulseError) + " Public GitHub allows a modest number of unauthenticated reads per hour — if this is a rate limit, it clears on its own.</span></div>";
  else if (pu) {
    if (githubPulseError) h += "<p class='t-warn text-sm'>Refresh failed — showing the last pulse she read. " + esc(githubPulseError) + "</p>";
    if (pu.description) h += "<p class='t-text mt-6'>" + esc(pu.description) + "</p>";
    h += "<div class='flex gap-14 wrap mt-8'>" +
      "<span><b>" + pu.stars + "</b> <span class='t-dim'>stars</span></span>" +
      "<span><b>" + pu.forks + "</b> <span class='t-dim'>forks</span></span>" +
      "<span><b>" + pu.watchers + "</b> <span class='t-dim'>watchers</span></span>" +
      "<span><b>" + pu.openIssuesCount + "</b> <span class='t-dim'>open issues</span></span>" +
      (pu.commitCount !== null && pu.commitCount !== undefined ? "<span><b>" + pu.commitCount + "</b> <span class='t-dim'>commits</span></span>" : "") +
      "<span><b>" + esc(pu.language) + "</b> <span class='t-dim'>language</span></span>" +
      "<span><b>" + esc(pu.defaultBranch) + "</b> <span class='t-dim'>default branch</span></span></div>";
    h += "<p class='mono note-sm mt-8'>LAST PUSH · " + esc(ghWhen(pu.pushedAt) || "—") + "</p>";
    // Issue #25: the pulse's own entries are cards too, in the
    // issue cards' frame. They are not issues, so their clicks
    // keep the guarded openExternal route (their URLs never
    // match the #24 issue shape) — only the shape changes.
    if (pu.latestRelease) h += "<button type='button' data-gh-issue='" + esc(pu.latestRelease.url) + "' class='block w-full text-left mt-8 pointer t-text' style='background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:inherit' aria-label='Open release " + esc(pu.latestRelease.tag) + " on GitHub'><span class='mono note-sm'>LATEST RELEASE</span><br><b>" + esc(pu.latestRelease.tag) + (pu.latestRelease.name ? " — " + esc(pu.latestRelease.name) : "") + "</b> <span class='note'>" + esc(ghWhen(pu.latestRelease.publishedAt)) + "</span></button>";
    else h += "<p class='t-dim mt-6'>No releases yet.</p>";
    if (pu.commits && pu.commits.length) {
      h += "<p class='mono note-sm mt-10'>RECENT COMMITS</p>" + pu.commits.map(function (c) {
        return "<button type='button' data-gh-issue='" + esc(c.url) + "' class='block w-full text-left mt-8 pointer t-text' style='background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:inherit' aria-label='Open commit " + esc(c.sha) + " on GitHub'><span class='mono t-accent text-sm'>" + esc(c.sha) + "</span> <span>" + esc(c.message) + "</span><br><span class='note'>" + esc(c.author) + (c.date ? " · " + esc(ghWhen(c.date)) : "") + "</span></button>";
      }).join("");
    }
    if (pu.issues && pu.issues.length) {
      h += "<p class='mono note-sm mt-10'>OPEN ISSUES</p>" + githubIssueRowsHtml(pu.issues);
    }
    h += "<p class='mono note-sm mt-8'>Fetched " + esc(ghWhen(githubPulseFetchedAt) || "just now") + " · live from the GitHub API</p>";
  }
  h += "</div>";
  h += "<div class='card'><h3>The repo</h3><p class='t-dim'>Apex lives at <span class='mono'>AlexKollar/Apex</span> — her fresh home, started for this rebuild. The original Navi she grew from stays at SaintsSec/Navi as the legacy archive. Account things — sign-in, backup, import — live in <b>Settings → GitHub &amp; Backup</b>; this section is for looking at the project.</p><button class='act' id='gh-repo'>The repo itself ↗</button> <button class='ghost' id='gh-issues-page'>GitHub Issues page ↗</button> <button class='ghost' id='gh-legacy'>Original Navi (legacy) ↗</button></div>";
  return h;
}

function githubSettingsHtml() {
  // Settings -> GitHub & Backup: sign-in and the whole backup/import
  // block live here now (moved from the GitHub view, which is the
  // project pulse). Same ids, same wiring - one home.
  var gh = githubState;
  var h = "";
  if (!gh) { return "<div class='card'>Loading GitHub state…</div>"; }
  if (gh.liveError) h += "<div class='card warn'>" + esc(gh.liveError) + "</div>";
  // Sign-in card.
  h += "<div class='card'><h3>Sign-in — optional, always</h3><p class='t-dim'>Navi <b>never</b> requires a GitHub sign-in: she runs, chats, works offline, and uses her chips and packs with no account at all. Sign-in exists only for the GitHub-backed actions — publishing, backup, and import. It uses GitHub's <b>Device Flow</b>: GitHub gives you a short code, you enter it in your own browser, and GitHub tells the app you're in. No password ever passes through the app, and no client secret is embedded in it." + (CONFIG.backend === "live" ? " The token is kept only on this machine (config/github-auth.json, readable only by you) — never in the backup, never logged." : " In mock mode the flow is simulated; the live bridge runs it against GitHub for real.") + "</p><p class='t-dim'><b>What signing in turns on:</b></p><ul class='t-dim' style='margin:4px 0 4px 18px'><li><b>Publish to GitHub</b> for your RAG packs and chips — Navi does the whole chain for you — repo, navi-rag / navi-chips topic, files, tag, and the published release with the picture attached.</li><li><b>Automatic backups</b> to a repo under your own account, on the schedule you pick below.</li><li><b>Taking part</b> in the GitHub section's live issues, roadmap, and discussions — looking never needed an account; joining in does.</li></ul><p class='t-dim'>And the standing truth: none of it is required. <b>Export for GitHub</b> — packaging your packs and chips as a repo-ready ZIP — is always available, signed in or not. Sign-in only adds the upload route; it never gates exporting or publishing by hand.</p>";
  if (gh.signedIn) {
    h += "<p class='mono text-md t-ok'>Signed in as @" + esc(gh.login) + (CONFIG.backend !== "live" ? " <span class='note-sm'>(simulated account — mock mode has no real GitHub behind it)</span>" : "") + "</p><button class='ghost' id='gh-signout'>Sign out</button>";
  } else if (githubDevice) {
    h += "<p class='t-dim'>Enter this code at <a href='https://github.com/login/device' target='_blank' rel='noreferrer'>github.com/login/device</a>, then " + (CONFIG.backend === "live" ? "wait here — this page checks with GitHub on its own and signs you in when GitHub confirms." : "finish here:") + "</p>";
    h += "<p class='mono t-accent' style='font-size:22px;font-weight:700;letter-spacing:.3em;border:1px solid var(--cy);display:inline-block;padding:6px 14px;border-radius:6px'>" + esc(githubDevice.userCode) + "</p><br>";
    if (CONFIG.backend !== "live") h += "<button class='act' id='gh-complete'>I've entered the code — finish sign-in</button> ";
    h += "<button class='ghost' id='gh-cancel'>Cancel</button>";
    if (CONFIG.backend !== "live") h += "<p class='note'>Simulated: the button stands in for GitHub's answer. The live bridge polls GitHub itself until it confirms, the code expires, or you cancel.</p>";
  } else if (!gh.clientIdConfigured) {
    h += "<div class='card b-am t-am'>No GitHub OAuth client id is configured, so sign-in can't start. Apex ships with the project's client id in <span class='mono'>config/github-signin.json</span> — if that file is missing or its client_id is blank, set one there (an OAuth App with Device Flow enabled; the client id is a public identifier, not a secret). The GitHub section's pulse and Issues tabs work regardless.</div>";
  } else {
    h += "<button class='act' id='gh-signin'>Sign in with GitHub</button> <span class='mono note-sm'>one sign-in for the whole product — no tokens to create or paste · client id: " + esc(gh.clientId) + "</span>";
  }
  h += "</div>";
  // Identities card (Build 2, #173; Build 6, #173 phase 3):
  // ONE credential now — the operator's own GitHub sign-in.
  // Build 2 split the app's reads onto a separate Runtime PAT
  // the operator had to create and paste; Build 6 retired it:
  // sign in once, with your account, and the reads ride the same
  // token as backup and import. Release Automation still holds
  // no credential in Apex, by design. Failures anywhere GitHub
  // is read keep their names: auth, rate (with its reset), or
  // abuse (with its wait) — never a bare HTTP 403.
  var ids = gh.identities || null;
  var idOp = ids ? ids.operator : { signedIn: gh.signedIn, login: gh.login, scopesNote: "Acts as you — the only GitHub credential Apex holds. Used by backup and import, and by the app's own reads (Updater, NUR, the GitHub section).", buckets: { core: null, search: null } };
  var idAu = ids ? ids.automation : { note: "Releases are published from the operator's signed-in browser session and the local git remote. Apex holds no release credential — by design." };
  h += "<div class='card'><h3>Identities — who Apex speaks to GitHub as</h3><p class='t-dim'>One credential, honestly labelled. Earlier builds split Apex's speech three ways — and asked you to create and paste a separate token for the app's own reads. That token is retired: <b>your sign-in above is the only GitHub credential Apex holds</b>, and everything rides it. Signed out, the app's reads go unauthenticated and share the small public allowance (60 requests an hour per network address, 10 a minute for search) — and their failures say so, in words.</p>";
  h += "<p class='mt-10'><b>1 · Operator</b> — your sign-in. <span class='t-dim'>" + esc(idOp.scopesNote || "") + "</span></p><p class='mono' style='font-size:12px;color:" + (idOp.signedIn ? "var(--green)" : "var(--dim)") + "'>" + (idOp.signedIn ? "Signed in as @" + esc(idOp.login) : "Not signed in — GitHub-backed actions will ask you to sign in; everything local works regardless") + "</p>";
  if (idOp.signedIn) {
    var bk = idOp.buckets || { core: null, search: null };
    h += ghBucketLine("CORE", bk.core);
    h += ghBucketLine("SEARCH", bk.search);
  }
  h += "<p class='mt-10'><b>2 · Release Automation</b> — <span class='t-dim'>" + esc(idAu.note || "") + "</span></p>";
  h += "<p class='note'>And failures have names: <b>auth</b> (the credential itself is refused), <b>rate</b> (a bucket is spent — the message carries its reset time), <b>abuse</b> (GitHub's secondary safeguard — the message carries the wait it asked for, and Apex stops rather than retrying). Wherever GitHub results are shown — the Updater, the NUR, this section — the name is what you will read.</p></div>";
  // Backup card.
  var unticked = GH_ITEMS.filter(function (it) { return gh.backupItems.indexOf(it.id) === -1; });
  h += "<div class='card'><h3>Backup — the ready-to-fly essentials</h3><p class='t-dim'>A backup carries <b>only what a fresh Navi needs to be fully herself</b>: fresh install + import = ready to fly. Chats ride on their own tick now — they live on the server (Build 12), and a restore <i>converges</i> them instead of overwriting: newest wins per thread, and a thread both machines moved on is kept whole as a dated sibling. Deliberately never backed up: call logs, caches and logs, the hardware profile (a new machine gets profiled fresh at its own install), and her voice model files (they reinstall — her voice <i>settings</i> are in the backup). Backups run while Navi is running: the bridge checks on launch and while she's up whether one is due, on your interval, and runs it when she's signed in. Nothing backs up while the machine is off.</p>";
  h += "<label>Backup repository (under your account)<br><input class='mono' id='gh-repo' type='text' value='" + esc(gh.backupRepo) + "' aria-label='Backup repository name'></label>";
  h += "<label>Visibility<br><select id='gh-vis' aria-label='Backup repository visibility'><option value='private'" + (gh.backupPrivate ? " selected" : "") + ">Private — only you can see it (recommended)</option><option value='public'" + (!gh.backupPrivate ? " selected" : "") + ">Public — anyone can read it</option></select></label>";
  h += "<div id='gh-pubwarn'></div>";
  h += "<p class='mono note-sm mt-10'>THE ESSENTIALS CHECKLIST</p>";
  h += "<p class='note'>Soul, Memory, and Settings &amp; config are ticked automatically — every backup carries them. The rest are your choice.</p>";
  GH_ITEMS.forEach(function (it) {
    if (it.core) {
      h += "<label class='block' style='margin:4px 0'><input type='checkbox' id='gh-item-" + it.id + "' checked disabled> <b>" + esc(it.label) + "</b> <span class='t-dim'>— " + esc(it.blurb) + "</span> <span class='mono note-sm'>ALWAYS BACKED UP</span></label>";
    } else {
      h += "<label class='block' style='margin:4px 0'><input type='checkbox' id='gh-item-" + it.id + "'" + (gh.backupItems.indexOf(it.id) !== -1 ? " checked" : "") + "> <b>" + esc(it.label) + "</b> <span class='t-dim'>— " + esc(it.blurb) + "</span></label>";
    }
  });
  if (unticked.length) h += "<div class='card b-am t-am'>Unticked: " + unticked.map(function (u) { return esc(u.label); }).join(", ") + ". You can back up without them — but an import from that backup will <b>not</b> be fully ready-to-fly: the unticked essentials stay behind.</div>";
  h += "<label>Back up automatically<br><select id='gh-interval' aria-label='Automatic backup interval'><option value='1'" + (gh.intervalDays === 1 ? " selected" : "") + ">Every day</option><option value='3'" + (gh.intervalDays === 3 ? " selected" : "") + ">Every 3 days</option><option value='5'" + (gh.intervalDays === 5 ? " selected" : "") + ">Every 5 days</option><option value='7'" + (gh.intervalDays === 7 ? " selected" : "") + ">Every 7 days</option></select></label>";
  h += "<div class='mt-8'><button class='ghost' id='gh-settings-save'>Save backup settings</button> <button class='act' id='gh-backup'" + (gh.signedIn ? "" : " disabled title='Sign in above first'") + ">Back up now</button></div>";
  if (!gh.signedIn) h += "<p class='note'>Back up now needs a sign-in — writing to GitHub is one of the actions that does.</p>";
  h += "<p class='mono note-sm mt-8'>LAST BACKUP · " + (gh.lastBackupAt ? ghWhen(gh.lastBackupAt) + " — " + esc(gh.lastBackupResult || "") : "never yet") + "</p></div>";
  // Import card.
  h += "<div class='card'><h3>Import — bring a Navi back</h3><p class='t-dim'>Import pulls the backup down and shows you, essential by essential, what would change — <b>nothing is overwritten until you confirm</b>. Restored packs come back with their indexes and active states; restored chips come back whole and runnable. What's not in the backup (call logs, the old machine's hardware profile, voice models) simply starts fresh, the way a new install should.</p>";
  h += "<button class='ghost' id='gh-preview'" + (gh.signedIn ? "" : " disabled title='Sign in above first'") + ">Preview what would change</button>";
  if (githubPreview && githubPreview.ok && !githubApplied) h += " <button class='act' id='gh-apply'>Confirm import — overwrite as shown</button>";
  if (githubPreview && !githubPreview.ok && githubPreview.error) h += "<p class='t-danger'>" + esc(githubPreview.error) + "</p>";
  var changes = githubApplied && githubApplied.ok ? null : (githubPreview && githubPreview.ok ? githubPreview.changes : null);
  if (changes) {
    h += "<div class='mt-8'>" + changes.map(function (c) {
      return "<div class='card'><b>" + esc(c.label) + "</b> <span class='mono' style='font-size:11px;color:" + (c.willChange ? "var(--am)" : "var(--dim)") + "'>" + (c.willChange ? "WOULD CHANGE" : "NO CHANGE") + "</span><br><span class='t-dim'>" + esc(c.detail) + "</span></div>";
    }).join("") + "</div>";
  }
  if (githubApplied && githubApplied.ok) h += "<p class='t-ok'>" + esc(githubApplied.result || "Import complete.") + "</p>";
  h += "<p class='mono note-sm mt-8'>LAST IMPORT · " + (gh.lastImportAt ? ghWhen(gh.lastImportAt) + " — " + esc(gh.lastImportResult || "") : "never yet") + "</p></div>";
  // Account sync card (Build 12, #136; Build 13, #136/#150):
  // truthful per-state labels, the bootstrap path in writing,
  // the same real file slot the Operator room has (one shared
  // intake, one badge state), and a sync that goes to Chat at
  // press time under a timeout instead of spinning here. The
  // Operator Badge's
  // functional home is here, with the account machinery — slotting
  // it pulls the latest backup into a preview on a live operation
  // card in Chat, and nothing lands until the operator confirms
  // there. The badge authenticates nothing; the sign-in is the key.
  h += "<div class='card'><h3>Account sync — slot your Operator Badge</h3><p class='t-dim'>Your <b>Operator Badge</b> is a pointer, never a key: slotting it tells Navi <i>whose</i> backup to pull, and the GitHub sign-in above remains the only thing that can unlock it. Slotting the badge pulls the latest backup and lays its per-item preview on a <b>live operation card in Chat</b> — pressing the button takes you to Chat at once, where the card runs: Navi speaks before it and after it, nothing is generated while it runs, and <b>nothing lands until you confirm on the card</b>. A pull that does not answer within 45 seconds says so in plain words — this card never spins forever. Chats converge rather than overwrite, and her node keypair and Mesh certificate never ride a backup, so they can never ride a sync.</p>";
  var syncBtnDis = (!gh.signedIn || badgeSyncBusy) ? " disabled" + (!gh.signedIn ? " title='Sign in above first'" : "") : "";
  var syncBtnLabel = badgeSyncBusy ? "Pulling the latest backup…" : (CONFIG.operatorBadge ? "Slot the badge — pull the latest backup" : "Pull the latest backup — no badge slotted");
  if (CONFIG.operatorBadge) {
    h += "<div class='flex gap-14 items-center wrap'><img src='" + esc(CONFIG.operatorBadge) + "' alt='Your Operator Badge' style='width:88px;border-radius:8px'><div><button class='act tap' id='gh-badge-sync'" + syncBtnDis + ">" + syncBtnLabel + "</button>" + (gh.signedIn ? "" : "<p class='note'>Signed out, slotting the badge stops at the sign-in step and fetches nothing — sign in above first.</p>") + "</div></div>";
  } else {
    h += "<p class='t-dim'>No badge slotted on this machine yet. Two ways in: <b>mint one here</b> — in Settings → Operator — then <b>Back up now</b> above, and the badge rides that backup to your other machines; or <b>slot a badge picture</b> minted on another machine — right here, or in Settings → Operator; the badge file alone is enough, and you can also pull a backup that already carries one. The sync itself needs only the sign-in; the badge is how you point it.</p><button class='act tap' id='gh-badge-sync'" + syncBtnDis + ">" + syncBtnLabel + "</button>";
  }
  h += "<div class='row mt-8'><button class='ghost' id='gh-badge-slot'>Slot a badge from a file…</button><input id='gh-badge-file' type='file' accept='image/png' style='display:none' aria-label='Choose an operator badge picture'></div>";
  h += "</div>";
  if (githubMsg) h += "<p style='font-size:13px;color:" + (githubError ? "var(--danger)" : "var(--green)") + "'>" + esc(githubMsg) + "</p>";
  return h;
}

// The Voice home (Build 6, #113): the Voice VIEW is retired
// and everything it held lives on this one Settings tab, in
// this order — the call panel, the pipeline strip, her voice
// settings card, the engines-not-installed guidance, the
// desktop-app microphone known-issue card (moved VERBATIM,
// per-session mic line and all), the mock-mode notice, and
// the past-calls list. The sections below are the view's own
// markup, moved whole; the call object is global, so a call
// started here (or from Chat) survives tab switches and shows
// live whenever this tab renders.
function voiceHomeHtml() {
  var h = "";
    if (CONFIG.backend === "live" && !voiceState && !voiceFetching) refreshVoice(true);
    if (CONFIG.backend === "live" && voiceCalls === null) refreshVoiceCalls();
    // Warm her engines as the Voice view opens, so pressing Call
    // doesn't pay the model load inside the pickup.
    warmVoice();
    var vc = voiceState ? voiceState.config : { stt_model: "small.en", tts_engine: "kokoro", tts_voice: "bf_isabella", rate: 1, pitch: 1 };
    var vEnabled = voiceState ? voiceState.enabled : true;
    var sttOk = CONFIG.backend !== "live" || (voiceState && voiceState.stt.available);
    var ttsOk = CONFIG.backend !== "live" || (voiceState && voiceState.tts.available);
    h += "<p class='t-dim'>She hears you and answers out loud — the whole loop on this machine, on CPU, nothing sent anywhere. You speak; <b>faster-whisper</b> turns it into text; her model answers with her persona, CLI access, and chips intact; <b>" + (vc.tts_engine === "piper" ? "Piper" : "Kokoro") + "</b> speaks it back, sentence by sentence as it arrives.</p>";
    if (voiceMsg) h += "<div class='card warn'>" + esc(voiceMsg) + "</div>";
    // The call panel.
    h += "<div class='card'>";
    if (!call) {
      var callBlocked = CONFIG.backend === "live" && voiceState && (!vEnabled || !sttOk || !ttsOk);
      h += "<div class='flex items-center wrap' style='gap:16px'><button class='callbtn' id='call-start' " + (callBlocked ? "disabled" : "") + " aria-label='Call Navi'><span class='flex col items-center' style='justify-content:center;gap:3px;height:100%'>" + phoneSvg(26) + "<span class='text-sm'>Call</span></span></button><div class='flex-1' style='min-width:220px'><b>Call Navi</b><br><span class='t-dim'>She picks up and greets you; then it's a real conversation — talk, she answers out loud, and she can run commands and chips while you talk. Ended calls are recorded in <span class='mono'>voice/calls.json</span> and filed into the active chat. In chat you can also hold Space, or the mic beside the composer, to send one spoken message — and the Call button beside it starts this same call right in the chat window.</span>" +
        (callBlocked ? "<br><span class='t-warn'>" + (!vEnabled ? "Voice is turned off - switch it on in Settings → Voice." : "Her speech engines aren't installed yet — see the note above.") + "</span>" : "") +
        (llama.status !== "running" ? "<br><span class='t-dim'>Note: navi.llamafile is disconnected, so on the call she'll answer like command-line mode — running what you say as commands and reading the output back.</span>" : "") + "</div></div>";
      h += "<div class='mt-10'><button class='ghost' id='voice-test' " + (CONFIG.backend === "live" && voiceState && !ttsOk ? "disabled" : "") + ">Hear her voice</button> <span class='note'>One line, synthesized locally, so you can check the voice before calling.</span></div>";
    } else {
      h += callPanelHtml(CONFIG.backend === "live" ? "Just talk — she answers when you pause, and you can hold Space to cut in. Or type what you'd say below." : "Mock mode — type what you'd say below; the live bridge does the real listening.");
      h += "<div class='mt-10' style='max-height:300px;overflow-y:auto' aria-label='Call transcript'>" + call.turns.map(function (t) {
        return callTurnHtml(t);
      }).join("") + "</div>";
      h += "<div class='row mt-8'><input class='grow' id='call-type' type='text' placeholder='Show me the contents of /home/name/' aria-label='Type what you would say on the call'><button class='act' id='call-say'>Speak</button></div>";
    }
    h += "</div>";
    // The pipeline, with each stage's real state.
    var pipe = [["Microphone", "your voice, in the room", true], ["faster-whisper · " + vc.stt_model, "speech → text, CPU int8", !!sttOk], ["Navi · llamafile", "her model answers", llama.status === "running"], [vc.tts_engine === "piper" ? "Piper" : "Kokoro-82M", "text → her voice", !!ttsOk], ["Speaker", "her voice, in the room", true]];
    h += "<div class='flex wrap gap-6' style='align-items:stretch;margin-bottom:12px'>" + pipe.map(function (n, i) {
      return (i ? "<span class='self-center t-dim'>→</span>" : "") + "<div class='card' style='margin:0;padding:8px 10px;border-color:" + (n[2] ? "var(--ok)" : "var(--danger)") + "'><span class='dot' style='background:" + (n[2] ? "var(--ok)" : "var(--danger)") + "'></span><b class='text-sm'>" + esc(n[0]) + "</b><br><span class='note-sm'>" + esc(n[1]) + "</span></div>";
    }).join("") + "</div>";
  h += voiceSettingsHtml();
    if (CONFIG.backend === "live" && voiceState && (!sttOk || !ttsOk)) {
      h += "<div class='card b-warn'><b>Her voice isn't installed yet.</b><br><span class='t-dim'>" + esc((!sttOk && voiceState.stt.detail) || "") + ((!sttOk && !ttsOk) ? "<br>" : "") + esc((!ttsOk && voiceState.tts.detail) || "") + "</span><br><span class='t-dim'>The speech engines are optional on purpose — the bridge stays dependency-free until you want her voice. The installer offers them at the voice step (an isolated venv), or: <span class='mono'>python3 -m pip install -r requirements-voice.txt</span>. Models download once, on first use, into voice/models/ — and that folder survives updates and reinstalls like her chips and her Soul/Memory.</span></div>";
      if (voiceState.python) h += "<p class='note'>Diagnostics — bridge Python: <span class='mono'>" + esc(voiceState.python) + "</span> · installer's voice venv: " + (voiceState.venv ? "<span class='mono'>" + esc(voiceState.venv) + "</span> (adopted — its engines are on this bridge's module path)" : "not found beside the app") + " · if you picked voice at install, its log is <span class='mono'>voice/voice-install.log</span> and names any step that failed.</p>";
    }
    // Known issue (field report, 2026-11-07): the microphone in the
    // desktop window. Noted here at the operator's request — the
    // note stays until the fix lands, and it never claims it has.
    // The fault is in the Linux webview (WebKitGTK), so the note
    // shows only where this page is rendered on Linux.
    if (/Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent)) h += "<div class='card b-warn'><b>Known issue — microphone access in the desktop app.</b><br><span class='t-dim'>Field report from the operator's Framework 13 (Pop!_OS), 2026-11-07: in the standalone window, Navi cannot hear him — push-to-talk and calls get no working microphone — even though her shell is built to grant the dashboard's mic requests and the OS prompt is allowed. <b>Typing works regardless:</b> the call panel takes typed lines ('type what you'd say'), Chat takes typed messages, and she still answers out loud — a whole call can be had by keyboard. The underlying fix is still being worked on; it is <b>not</b> fixed yet, and this note stays on the Voice page until it is. The same entry lives in the wiki's Troubleshooting page.</span><br><span class='note'>This window's own mic, this session: " + (micState === "ok" ? "a mic request was granted — if she still can't hear you in the desktop app, that is the known issue above." : micState === "refused" ? "the last mic request was refused or failed — the known issue, live in this window." : micState === "unavailable" ? "this window exposes no recording API at all — typing is the way in here." : "not tested yet — press Push to talk on a call and this line reports what happened.") + "</span></div>";
    if (CONFIG.backend !== "live") {
      h += "<div class='card warn'>Mock mode: this call is simulated — her lines are spoken by your browser's built-in voice and answered by the mock brain. Switch the backend to Live in Settings for the real local engines (faster-whisper + Kokoro).</div>";
    }
    // Past calls.
    if (CONFIG.backend === "live") {
      h += "<h3 class='mt-16'>Past calls</h3>";
      if (voiceCalls === null) h += "<p class='t-dim'>Loading the call log…</p>";
      else if (!voiceCalls.length) h += "<p class='t-dim'>No calls yet — the log (voice/calls.json) starts with your first one.</p>";
      else h += voiceCalls.slice().reverse().map(function (c) {
        var n = (c.turns || []).length;
        return "<div class='card'><b>" + esc(String(c.started_at || "").slice(0, 16).replace("T", " ")) + "</b> <span class='t-dim'>" + n + " turns" + (c.ended_at ? "" : " · (in progress)") + "</span></div>";
      }).join("");
    }
  return h;
}
function voiceSettingsHtml() {
  // Settings -> Voice: the voice settings card — since Build 6
  // (#113) it shares its tab with the call panel itself, which
  // moved in from the retired Voice view. Same v-* ids, same
  // wiring — one home for everything voice.
  var vc = voiceState ? voiceState.config : { stt_model: "small.en", tts_engine: "kokoro", tts_voice: "bf_isabella", rate: 1, pitch: 1 };
  var vEnabled = voiceState ? voiceState.enabled : true;
  var h = "";
  h += "<div class='card'><h3>Voice settings</h3>";
  if (CONFIG.backend !== "live") {
    h += "<p class='t-dim'>Settings save through the live bridge — in mock mode they're shown as the bench holds them. Switch to Live in Settings to change them for real.</p>";
  }
  h += "<div class='flex items-center gap-8'><button class='switch' id='v-enabled' role='switch' aria-checked='" + (vEnabled ? "true" : "false") + "' aria-label='Voice enabled'><span class='knob'></span></button><span>Voice enabled — she can hear and be called</span></div>";
  h += "<div class='row mt-10'><label class='grow'>She hears with · faster-whisper model<br><select id='v-stt' aria-label='Speech to text model'><option value='tiny.en'" + (vc.stt_model === "tiny.en" ? " selected" : "") + ">tiny.en — fastest, rough edges (~75 MB)</option><option value='base.en'" + (vc.stt_model === "base.en" ? " selected" : "") + ">base.en — quick and decent (~150 MB)</option><option value='small.en'" + (vc.stt_model === "small.en" ? " selected" : "") + ">small.en — the sweet spot on CPU (~500 MB)</option></select></label>";
  h += "<label class='grow'>She speaks with · engine<br><select id='v-engine' aria-label='Text to speech engine'><option value='kokoro'" + (vc.tts_engine === "kokoro" ? " selected" : "") + ">Kokoro-82M — natural, CPU-friendly</option><option value='piper'" + (vc.tts_engine === "piper" ? " selected" : "") + ">Piper — lighter fallback</option></select></label></div>";
  // The voice list is auto-generated: in live mode the bridge
  // enumerates the voices this machine's TTS installation
  // actually has (Kokoro's installed .pt voices, or the catalog
  // the installed package pulls from) and the picker is built
  // from that — never a hardcoded list. The built-in lists below
  // are only the mock backend's simulated installation.
  var vlist;
  if (CONFIG.backend === "live" && voiceState && voiceState.voices && voiceState.voices.length) {
    vlist = voiceState.voices.map(function (v) { return [v.id, v.label]; });
    if (!vlist.some(function (o) { return o[0] === vc.tts_voice; })) vlist.unshift([vc.tts_voice, vc.tts_voice + " (saved)"]);
  } else {
    vlist = vc.tts_engine === "piper" ? PIPER_VOICES : KOKORO_VOICES;
  }
  h += "<div class='row mt-8'><label class='grow'>Her voice<br><select id='v-voice' aria-label='Her voice'>" + vlist.map(function (o) { return "<option value='" + o[0] + "'" + (vc.tts_voice === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label></div>";
  if (CONFIG.backend === "live" && voiceState && voiceState.voices_source) {
    h += "<p class='note mt-4'>" + (voiceState.voices_source === "installed" ? "This list is enumerated from the voices installed on this machine — it shows exactly what her " + (vc.tts_engine === "piper" ? "Piper" : "Kokoro") + " has." : voiceState.voices_source === "catalog" ? "This list is enumerated from the voice catalog the installed " + (vc.tts_engine === "piper" ? "Piper" : "Kokoro") + " pulls from — a voice downloads the first time she speaks with it." : "The full voice list appears once the speech engine is installed — for now only her saved voice is known.") + " Default: Isabella (British female).</p>";
  }
  h += "<div class='row mt-8'><label class='grow'>Speed · <span id='v-rate-v'>" + Number(vc.rate).toFixed(2) + "×</span><br><input id='v-rate' type='range' min='0.5' max='2' step='0.05' value='" + vc.rate + "' aria-label='Speaking speed' class='w-full'></label>";
  h += "<label class='grow'>Pitch · <span id='v-pitch-v'>" + Number(vc.pitch).toFixed(2) + "×</span><br><input id='v-pitch' type='range' min='0.5' max='2' step='0.05' value='" + vc.pitch + "' aria-label='Voice pitch' class='w-full'></label></div>";
  h += "<label class='flex gap-8 items-center mt-10'><input type='checkbox' id='v-speakreplies' " + (CONFIG.speakReplies ? "checked" : "") + " style='width:auto'> Speak typed-chat replies aloud on this machine too (the bridge plays them; on a call she speaks in this panel instead)</label>";
  h += "<p class='note'>Settings live in config/navi.config.json's voice section. Speech models download once into voice/models/ and are never removed by updates or reinstalls.</p></div>";
  return h;
}
