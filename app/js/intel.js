"use strict";
// intel.js: Boot arm, Case Files, the Threat Intelligence Center and the Wire.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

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
  return "<button type='button' id='" + id + "' class='ghost boot-action-btn tap mt-8' data-action='" + (armed ? "disarm" : "arm") + "'" + (bootBusy ? " disabled" : "") + ">" + esc(label) + "</button>";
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

/* ------------------- Boot mode, read live (#142) ------------------- */
function renderBootStatus(boot) {
  if (boot) bootStateCache = boot;
  if (CONFIG.backend !== "live" || !boot) return "";
  var unit = function (s) { return s === "enabled" ? "enabled" : s === "disabled" ? "not enabled" : "unknown"; };
  var line = boot.armed ? "Armed — Apex comes up headless at boot" : "Not armed — Apex starts when you open it";
  var dot = boot.armed ? "var(--ok)" : "var(--dim)";
  return "<div class='stat'><span class='dot' style='background:" + dot + "'></span><span class='t-dim'>BOOT</span><br>" +
    "<span class='v mono bold'>" + esc(line) + "</span>" +
    "<div class='note mt-2'>Bridge service " + unit(boot.bridgeUnit) + " · llamafile service " + unit(boot.llamafileUnit) + " · linger " + (boot.linger === true ? "on" : boot.linger === false ? "off" : "unknown") + " — read from this system, never assumed. <b>Server mode</b> in Docs tells the whole story.</div>" + bootButtonHtml("boot-action") + bootMsgHtml() + "</div>";
}

/* ----------------------- Case Files (#137/#138) ----------------------- */
// The first Apex | App. A case is a folder of plain markdown in
// the Vault (cases/<slug>/) — manifest in case.md's frontmatter,
// findings as notes, evidence as files, the timeline one
// newest-first file — so cases ride the Vault's backups and open
// in Obsidian as they lie. The OPEN case is the one Navi files to
// from chat, out loud; the report export (#138) composes from the
// same files and counts what it withholds.
var casesState = null, casesFetching = false;
var caseDetailState = null, caseDetailFetching = false;
var caseMsg = "", caseReportState = null, caseDragOver = false;
var caseDeleteArm = "";   // Build 15 (#163): the slug whose delete confirm is showing, if any
var caseListDeleteArm = "";   // Build 3 (#177): the same arm, on the cases LIST — the detail card's delete existed since #163, but the list (where cases are actually scanned) had none, which is how the operator came to report case deletion as missing
var caseOpenSlug = "";
try { caseOpenSlug = localStorage.getItem("navi.openCase") || ""; } catch (e) {}
var lastChatExec = null;   // newest terminal/chip output from chat, for filing
function refreshCases() {
  if (CONFIG.backend !== "live" || casesFetching) return;
  casesFetching = true;
  fetch("/api/cases").then(function (r) { return r.json(); }).then(function (j) { casesState = (j && j.cases) || []; casesFetching = false; if (view === "CaseFiles") render(); }).catch(function () { casesFetching = false; });
}
function refreshCaseDetail(slug) {
  if (CONFIG.backend !== "live" || caseDetailFetching) return;
  caseDetailFetching = true;
  fetch("/api/cases/detail?case=" + encodeURIComponent(slug)).then(function (r) { return r.json(); }).then(function (j) { caseDetailFetching = false; if (j && j.ok) { caseDetailState = j.case; if (view === "CaseFiles") render(); } }).catch(function () { caseDetailFetching = false; });
}
// ---------- Threat Intelligence Center (Build 15, #165) ----------
// The pullers, the store, the matcher and the digest live in
// the bridge (intel.py); this view is a window onto their state
// — freshness first, because a stale picture presented as fresh
// is worse than none. Navi carries the same brief in chat.
var intelState = null, intelFetching = false, intelMsg = "";
var intelSelId = "", intelItem = null, intelItemFetching = false;
function intelPost(path, body, cb) { casePost(path, body, cb); }
function refreshIntel() {
  if (intelFetching) return;
  intelFetching = true;
  fetch("/api/intel").then(function (r) { return r.json(); }).then(function (j) { intelState = j; intelFetching = false; if (view === "ThreatIntel") render(); }).catch(function () { intelFetching = false; });
}
function refreshIntelItem(cve) {
  intelItemFetching = true;
  fetch("/api/intel/item?cve=" + encodeURIComponent(cve)).then(function (r) { return r.json(); }).then(function (j) { intelItemFetching = false; if (j && j.ok) intelItem = j.item; if (view === "ThreatIntel") render(); }).catch(function () { intelItemFetching = false; });
}
function intelSev(cvss) {
  if (cvss === null || cvss === undefined) return "info";
  return cvss >= 9 ? "critical" : cvss >= 7 ? "high" : cvss >= 4 ? "medium" : "low";
}
function intelBandColor(band) { return { fresh: "var(--ok)", aging: "var(--warn)", stale: "var(--danger)", never: "var(--dim)" }[band] || "var(--dim)"; }
function intelItemHtml(it, sel) {
  var badges = "";
  if (it.kev) badges += " <span class='mono text-xs t-danger'>KEV" + (it.kevDue ? " · due " + esc(it.kevDue) : "") + "</span>";
  if (it.matched) badges += " <span class='mono text-xs t-ok'>" + (it.matched.grade === "exact" ? "MATCHES" : "mentions") + " " + esc(it.matched.via) + ": " + esc(it.matched.term) + "</span>";
  var meta = "";
  if (it.cvss !== null && it.cvss !== undefined) meta += "CVSS " + it.cvss + " ";
  if (it.epss !== null && it.epss !== undefined) meta += "· EPSS " + Math.round(it.epss * 100) + "% ";
  if (it.published) meta += "· " + esc(String(it.published).slice(0, 10));
  return "<button class='ghost tic-qitem' data-ti-sel='" + esc(it.id) + "'" + (sel ? " style='border-color:var(--cy)'" : "") + "><b style='color:" + caseSevColor(intelSev(it.cvss)) + "'>" + esc(it.id) + "</b>" + badges + "<br><span class='text-md'>" + esc(it.title || "") + "</span><br><span class='mono note-sm'>" + esc(meta) + "</span></button>";
}
// ---------- Awareness home (0.2.0e Build 7: #188 / #189 / Add. 4 / Add. 5) ----------
// The Threat Intelligence Center is the awareness home. Its
// landing is a Dashboard — one glance card per family, each
// with its freshness stamp, each opening its full view — and
// every family gets its own tab carrying as much data as the
// source gives: News (the wire), CVEs (the Center's records),
// CTFs (the board), Bounties, and the Center itself. Articles
// open in the in-app reader where extraction works; where it
// cannot, the fallback is named, never faked.
var intelTab = "dashboard";
var wireState = null, wireFetching = false, wireMsg = "";
var ctfState = null, ctfFetching = false, ctfMsg = "";
var bountyState = null, bountyFetching = false, bountyMsg = "";
var wireReader = null, wireReaderBusy = false;
function refreshWire() {
  if (wireFetching) return;
  wireFetching = true;
  fetch("/api/wire").then(function (r) { return r.json(); }).then(function (j) { wireState = j; wireFetching = false; if (view === "ThreatIntel" || view === "CTFBoard") render(); }).catch(function () { wireFetching = false; });
}
function refreshCtf() {
  if (ctfFetching) return;
  ctfFetching = true;
  fetch("/api/ctf").then(function (r) { return r.json(); }).then(function (j) { ctfState = j; ctfFetching = false; if (view === "ThreatIntel" || view === "CTFBoard") render(); }).catch(function () { ctfFetching = false; });
}
function refreshBounties() {
  if (bountyFetching) return;
  bountyFetching = true;
  fetch("/api/bounties").then(function (r) { return r.json(); }).then(function (j) { bountyState = j; bountyFetching = false; if (view === "ThreatIntel" || view === "CTFBoard") render(); }).catch(function () { bountyFetching = false; });
}
function ticFresh(ts) {
  if (!ts) return "never fetched";
  var ageMin = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  if (ageMin < 1) return "fetched under a minute ago";
  if (ageMin < 90) return "fetched " + ageMin + " min ago";
  return "fetched " + Math.round(ageMin / 6) / 10 + " h ago";
}
function ticLocal(ts) {
  if (!ts) return "";
  try { return new Date(ts * 1000).toLocaleString(); } catch (e) { return ""; }
}
var TIC_TABS = [["dashboard", "Dashboard"], ["news", "News"], ["cves", "CVEs"], ["ctfs", "CTFs"], ["bounties", "Bounties"], ["center", "Center"]];
function ticTabStrip() {
  var h = "<div class='row gap-6 wrap' style='margin:10px 0'>";
  TIC_TABS.forEach(function (pair) {
    var on = intelTab === pair[0];
    h += "<button class='tap-sm " + (on ? "act" : "ghost") + "' data-tic-tab='" + pair[0] + "'" + (on ? " aria-current='true'" : "") + ">" + pair[1] + "</button>";
  });
  return h + "</div>";
}
function threatIntelHtml() {
  var h = "<h3>The Wire</h3>";
  h += "<p class='t-dim'>The awareness home: the news wire, the Center's CVE picture, the CTF board and the bounty board — each family on its own tab, each carrying the stamp of when its source last answered. Navi carries the same picture in chat; ask her <span class='mono'>what's the sitch</span>.</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>The awareness home works through the live bridge — the stores live in this install's config. Switch the backend to Live in Settings and it will be here.</div>"; return h; }
  h += ticTabStrip();
  if (intelTab === "news") h += wireTabHtml();
  else if (intelTab === "cves") h += ticCenterHtml("cves");
  else if (intelTab === "ctfs") h += ctfTabHtml();
  else if (intelTab === "bounties") h += bountiesTabHtml();
  else if (intelTab === "center") h += ticCenterHtml("center");
  else h += ticDashboardHtml();
  if (wireReader) h += wireReaderHtml();
  return h;
}
function ticDashboardHtml() {
  var h = "<div style='display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px'>";
  // -- Top news (the wire)
  h += "<div class='card'><h3 class='mt-0'>Top news</h3>";
  if (!wireState) { if (!wireFetching) refreshWire(); h += "<p class='t-dim'>Gathering the wire…</p>"; }
  else if (wireState.ok === false) h += "<p class='t-danger'>" + esc(wireState.error || "The wire is unavailable.") + "</p>";
  else {
    h += "<p class='mono note-sm'>" + esc(wireState.staleness || "") + "</p>";
    var news = (wireState.items || []).filter(function (it) { return it.kind === "news"; }).slice(0, 4);
    if (!news.length) h += "<p class='t-dim'>No headlines yet — the first fetch brings them.</p>";
    news.forEach(function (it) { h += "<div class='mt-6'><button class='ghost text-left tap-sm' data-wire-read='" + esc(encodeURIComponent(it.link)) + "'>" + esc(it.title) + "</button><div class='mono note-sm'>" + esc(it.sourceLabel || "") + (it.published ? " · " + esc(ticLocal(it.published)) : "") + "</div></div>"; });
  }
  h += "<div class='row mt-10'><button class='act tap-sm' data-tic-go='news'>Open the wire</button></div></div>";
  // -- Newest CVEs (the Center)
  h += "<div class='card'><h3 class='mt-0'>Newest CVEs</h3>";
  if (!intelState) { if (!intelFetching) refreshIntel(); h += "<p class='t-dim'>Gathering the picture…</p>"; }
  else if (intelState.ok === false) h += "<p class='t-danger'>" + esc(intelState.error || "The Center is unavailable.") + "</p>";
  else {
    h += "<p class='mono note-sm'>" + esc(intelState.kevTotal || 0) + " known-exploited · " + esc(intelState.matchedCount || 0) + " matched to you</p>";
    var q = (intelState.queue || []).slice(0, 4);
    if (!q.length) h += "<p class='t-dim'>The queue is empty — pull from the CVEs tab, or let the cadence work.</p>";
    q.forEach(function (it) { h += "<div class='mt-6'><b style='color:" + caseSevColor(intelSev(it.cvss)) + "'>" + esc(it.id) + "</b> <span class='text-md'>" + esc(it.title || "") + "</span></div>"; });
  }
  h += "<div class='row mt-10'><button class='act tap-sm' data-tic-go='cves'>Open the CVEs</button></div></div>";
  // -- Next CTFs (the board)
  h += "<div class='card'><h3 class='mt-0'>Next CTFs</h3>";
  if (!ctfState) { if (!ctfFetching) refreshCtf(); h += "<p class='t-dim'>Gathering the board…</p>"; }
  else if (ctfState.ok === false) h += "<p class='t-danger'>" + esc(ctfState.error || "The board is unavailable.") + "</p>";
  else {
    h += "<p class='mono note-sm'>" + esc(ctfState.staleness || "") + "</p>";
    var evs = (ctfState.running || []).concat(ctfState.upcoming || []).slice(0, 3);
    if (!evs.length) h += "<p class='t-dim'>Nothing on the board in the window.</p>";
    evs.forEach(function (e) { h += "<div class='mt-6'><b>" + esc(e.title) + "</b><div class='mono note-sm'>" + (e.start * 1000 <= Date.now() ? "running now · ends " + esc(ticLocal(e.finish)) : "starts " + esc(ticLocal(e.start))) + " · " + esc(e.format || "") + "</div></div>"; });
  }
  h += "<div class='row mt-10'><button class='act tap-sm' data-tic-go='ctfs'>Open the board</button></div></div>";
  // -- Bounties
  h += "<div class='card'><h3 class='mt-0'>Bounties</h3>";
  if (!bountyState) { if (!bountyFetching) refreshBounties(); h += "<p class='t-dim'>Gathering the programs…</p>"; }
  else if (bountyState.ok === false) h += "<p class='t-danger'>" + esc(bountyState.error || "The bounty board is unavailable.") + "</p>";
  else {
    h += "<p class='mono note-sm'>" + esc(bountyState.staleness || "") + "</p>";
    h += "<p class='text-md'>" + esc((bountyState.programs || []).length) + " public programs · " + esc(bountyState.payingCount || 0) + " bounty-paying (ProjectDiscovery Chaos).</p>";
    (bountyState.programs || []).filter(function (p) { return p.isNew; }).slice(0, 3).forEach(function (p) { h += "<div class='mt-4'><span class='mono text-xs t-ok'>NEW</span> <b>" + esc(p.name) + "</b> <span class='note'>" + esc(p.platform || "") + "</span></div>"; });
  }
  h += "<div class='row mt-10'><button class='act tap-sm' data-tic-go='bounties'>Open the bounties</button></div></div>";
  return h + "</div>";
}
function wireTabHtml() {
  var h = "";
  if (wireMsg) h += "<p class='text-md'>" + esc(wireMsg) + "</p>";
  if (!wireState) { if (!wireFetching) refreshWire(); return h + "<div class='card'>Gathering the wire…</div>"; }
  var s = wireState;
  if (s.ok === false) return h + "<div class='card danger'>" + esc(s.error || "The wire is unavailable.") + "</div>";
  h += "<div class='card'><div class='flex wrap gap-8 items-center justify-between'><b>The wire</b><button class='act tap-sm' id='wire-pull'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Fetching…" : "Fetch now") + "</button></div>";
  h += "<p class='text-md mt-6'>" + esc(s.staleness || "") + "</p>";
  h += "<div class='tic-fresh'>";
  (s.sources || []).forEach(function (src) {
    h += "<span class='tic-chip'><span style='color:" + (src.error ? "var(--danger)" : "var(--ok)") + "'>●</span>&nbsp;" + esc(src.label) + " · " + (src.error ? "not answering" : ticFresh(src.lastOk)) + "</span>";
  });
  h += "</div>";
  (s.sources || []).forEach(function (src) { if (src.error) h += "<p class='t-danger text-sm mt-6'>" + esc(src.error) + "</p>"; });
  h += "<div class='row mt-8 gap-14 items-center wrap'><label class='flex gap-8 items-center tap-sm'><input type='checkbox' id='wire-enabled'" + (s.enabled ? " checked" : "") + "> Wire enabled</label>";
  h += "<label class='note'>Fetch every <select id='wire-interval' class='tap-sm'>" + [15, 30, 60, 120].map(function (n) { return "<option value='" + n + "'" + (Number(s.intervalMinutes) === n ? " selected" : "") + ">" + n + " min</option>"; }).join("") + "</select></label>";
  h += "<label class='note'>Keep <select id='wire-retention' class='tap-sm'>" + [3, 7, 14, 30].map(function (n) { return "<option value='" + n + "'" + (Number(s.retentionDays) === n ? " selected" : "") + ">" + n + " days</option>"; }).join("") + "</select></label>";
  h += "<button class='ghost tap-sm' id='wire-save'>Save wire settings</button></div></div>";
  var items = s.items || [];
  if (!items.length) h += "<div class='card mt-12'><p class='t-dim'>The wire is empty — the first fetch brings the headlines. A feed that does not answer is named above, never silently missing.</p></div>";
  items.slice(0, 60).forEach(function (it) {
    h += "<div class='card mt-10'>";
    if (it.kind === "kev") h += "<span class='mono text-xs t-danger'>KEV ADDITION</span> ";
    else if (it.kind === "cve") h += "<span class='mono text-xs t-warn'>NEW CVE</span> ";
    if (it.developing) h += "<span class='mono text-xs t-ok'>DEVELOPING</span> ";
    h += "<button class='ghost text-left tap-sm' data-wire-read='" + esc(encodeURIComponent(it.link)) + "' style='font-size:15px'><b>" + esc(it.title) + "</b></button>";
    h += "<div class='mono note-sm'>" + esc(it.sourceLabel || "") + (it.published ? " · " + esc(ticLocal(it.published)) : "") + "</div>";
    if (it.excerpt) h += "<p class='text-md mt-6'>" + esc(it.excerpt) + "</p>";
    h += "</div>";
  });
  return h;
}
function openWireReader(link) {
  if (wireReaderBusy) return;
  wireReaderBusy = true;
  fetch("/api/wire/article?url=" + encodeURIComponent(link)).then(function (r) { return r.json(); }).then(function (j) {
    wireReaderBusy = false;
    if (j && j.ok) { wireReader = j; render(); return; }
    // The named fallback (Addition 4): a failed extraction is
    // never dressed as the article — desktop opens the
    // original in a new tab; mobile opens the article proper.
    var sentence = (j && j.sentence) || "The reader could not extract that article.";
    if (window.innerWidth <= 760) { wireMsg = sentence; window.location.href = link; return; }
    wireMsg = sentence + " Opened the original in a new tab instead.";
    window.open(link, "_blank");
    render();
  }).catch(function () {
    wireReaderBusy = false;
    wireMsg = "The reader could not reach the bridge for that article.";
    render();
  });
}
function bindWireReaderClose() {
  // The reader is portaled to <body> while it is open (Build
  // 10, #196), so its close controls are bound here, by id —
  // one binder, called from the wiring pass and from the
  // portal step in render(), so the two never disagree.
  var c = document.getElementById("wire-reader-close");
  if (c) c.onclick = function () { wireReader = null; render(); };
  var t = document.getElementById("wire-reader-close-top");
  if (t) t.onclick = function () { wireReader = null; render(); };
  var s = document.getElementById("wire-reader-shade");
  if (s) s.onclick = function () { wireReader = null; render(); };
}
function wireReaderHtml() {
  var j = wireReader, it = j.item || {};
  var h = "<div id='wire-reader-shade'></div>";
  h += "<div id='wire-reader' role='dialog' aria-modal='true' aria-label='Article reader'>";
  // Build 11 (#196 rider): the bar is its own flex child of the
  // panel and the article scrolls in the .wire-reader-body box
  // below it — no sticky header inside the scroll box, so the
  // bar can never ride over or clip the headline (see the
  // #wire-reader CSS note).
  h += "<div class='wire-reader-head'><div class='flex gap-8 items-start justify-between'><span class='mono note-sm'>" + esc(it.source || "") + (it.published ? " · " + esc(ticLocal(it.published)) : "") + " · read in Apex, extracted from the original</span><button class='ghost tap-sm flex-none' id='wire-reader-close-top' aria-label='Close the article reader'>Close</button></div></div>";
  h += "<div class='wire-reader-body'>";
  h += "<h3 style='margin:8px 0'>" + esc(j.title || it.title || "Article") + "</h3>";
  (j.paragraphs || []).forEach(function (p) { h += "<p class='text-lg mt-8' style='line-height:1.55'>" + esc(p) + "</p>"; });
  h += "<div class='row mt-14 gap-8'><a class='act tap-sm inline-flex items-center' href='" + esc(it.link || "#") + "' target='_blank' rel='noopener' style='text-decoration:none;padding:0 14px'>Open original</a><button class='ghost tap-sm' id='wire-reader-close'>Close</button></div>";
  return h + "</div></div>";
}
function ctfEventHtml(e) {
  var h = "<div class='card mt-10'><div class='flex items-start' style='gap:12px'>";
  if (e.logo) h += "<img src='" + esc(e.logo) + "' alt='' style='width:44px;height:44px;object-fit:contain;border-radius:8px;background:var(--panel2)'>";
  h += "<div class='flex-1'><b style='font-size:15px'>" + esc(e.title) + "</b>";
  h += "<div class='mono note-sm'>" + esc(e.format || "format unlisted") + " · " + (e.onsite ? "on-site · " + esc(e.location || "") : "online") + (e.weight ? " · weight " + esc(e.weight) : "") + (e.restrictions ? " · " + esc(e.restrictions) : "") + "</div>";
  h += "<div class='mono text-sm mt-2'>" + esc(ticLocal(e.start)) + " → " + esc(ticLocal(e.finish)) + " <span class='t-dim'>(your timezone)</span></div>";
  if (e.organizers && e.organizers.length) h += "<div class='note mt-2'>by " + esc(e.organizers.join(", ")) + "</div>";
  if (e.description) h += "<p class='text-md mt-6'>" + esc(e.description) + "</p>";
  if (e.prizes) h += "<p class='text-md mt-6'><b>Prizes:</b> " + esc(e.prizes) + "</p>";
  h += "<div class='row mt-8 gap-8'>";
  if (e.ctftimeUrl) h += "<a class='ghost inline-flex items-center' href='" + esc(e.ctftimeUrl) + "' target='_blank' rel='noopener' style='min-height:36px;text-decoration:none;padding:0 12px'>CTFtime listing</a>";
  if (e.url) h += "<a class='ghost inline-flex items-center' href='" + esc(e.url) + "' target='_blank' rel='noopener' style='min-height:36px;text-decoration:none;padding:0 12px'>Event site</a>";
  return h + "</div></div></div></div>";
}
function ctfTabHtml() {
  var h = "";
  if (ctfMsg) h += "<p class='text-md'>" + esc(ctfMsg) + "</p>";
  if (!ctfState) { if (!ctfFetching) refreshCtf(); return h + "<div class='card'>Gathering the board…</div>"; }
  var s = ctfState;
  if (s.ok === false) return h + "<div class='card danger'>" + esc(s.error || "The board is unavailable.") + "</div>";
  h += "<div class='card'><div class='flex wrap gap-8 items-center justify-between'><b>The CTF board</b><button class='act tap-sm' id='ctf-pull'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Fetching…" : "Fetch now") + "</button></div>";
  h += "<p class='text-md mt-6'>" + esc(s.staleness || "") + "</p>";
  h += "<label class='flex gap-8 items-center tap-sm'><input type='checkbox' id='ctf-enabled'" + (s.enabled ? " checked" : "") + "> Board enabled</label></div>";
  h += "<h3>Running now</h3>";
  if (!s.running || !s.running.length) h += "<div class='card'><p class='t-dim'>Nothing is running right now.</p></div>";
  (s.running || []).forEach(function (e) { h += ctfEventHtml(e); });
  h += "<h3>Upcoming</h3>";
  if (!s.upcoming || !s.upcoming.length) h += "<div class='card'><p class='t-dim'>Nothing upcoming in the window the board carries.</p></div>";
  (s.upcoming || []).slice(0, 30).forEach(function (e) { h += ctfEventHtml(e); });
  return h;
}
function bountiesTabHtml() {
  var h = "";
  if (bountyMsg) h += "<p class='text-md'>" + esc(bountyMsg) + "</p>";
  if (!bountyState) { if (!bountyFetching) refreshBounties(); return h + "<div class='card'>Gathering the programs…</div>"; }
  var s = bountyState;
  if (s.ok === false) return h + "<div class='card danger'>" + esc(s.error || "The bounty board is unavailable.") + "</div>";
  h += "<div class='card'><div class='flex wrap gap-8 items-center justify-between'><b>Bug bounties — public programs</b><button class='act tap-sm' id='bounty-pull'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Fetching…" : "Fetch now") + "</button></div>";
  h += "<p class='text-md mt-6'>" + esc(s.staleness || "") + "</p>";
  h += "<p class='text-md'>" + esc((s.programs || []).length) + " programs in the Chaos index · " + esc(s.payingCount || 0) + " bounty-paying.</p>";
  h += "<label class='flex gap-8 items-center tap-sm'><input type='checkbox' id='bounty-enabled'" + (s.enabled ? " checked" : "") + "> Board enabled</label></div>";
  (s.programs || []).slice(0, 120).forEach(function (p) {
    h += "<div class='card mt-10'><b style='font-size:15px'>" + esc(p.name) + "</b> ";
    if (p.isNew) h += "<span class='mono text-xs t-ok'>NEW</span> ";
    h += "<span class='mono note-sm'>" + esc(p.platform || "platform unlisted") + "</span>";
    h += "<div class='text-md mt-4'>" + (p.bounty ? "<span class='t-ok'>Pays bounties</span>" : "<span class='t-dim'>No bounty listed</span>")
      + (p.scopeSize ? " · scope: " + esc(p.scopeSize) + " domains in the Chaos dataset" : "")
      + " · Safe harbor: not stated by the index</div>";
    if (p.lastUpdated) h += "<div class='mono note-sm'>index updated " + esc(String(p.lastUpdated).slice(0, 10)) + "</div>";
    h += "<div class='row mt-6'><a class='ghost inline-flex items-center' href='" + esc(p.link) + "' target='_blank' rel='noopener' style='min-height:36px;text-decoration:none;padding:0 12px'>Program page</a></div></div>";
  });
  if ((s.programs || []).length > 120) h += "<p class='note mt-8'>Showing the first 120 of " + esc(s.programs.length) + " — bounty-paying programs sort first.</p>";
  h += "<div class='card mt-12'><h3 class='mt-0'>Disclosed reports</h3>";
  if (s.reports && s.reports.length) {
    s.reports.forEach(function (r) { h += "<div class='mt-6'><a href='" + esc(r.link || "#") + "' target='_blank' rel='noopener' class='t-accent'>" + esc(r.title || "") + "</a> <span class='mono note-sm'>" + esc(r.program || "") + (r.severity ? " · " + esc(r.severity) : "") + "</span></div>"; });
  } else {
    h += "<p class='t-dim text-md'>" + esc(s.reportsSentence || "No disclosed-reports feed is wired.") + "</p>";
  }
  return h + "</div>";
}
function wireAwareness() {
  if (view === "CTFBoard" && intelTab !== "ctfs") intelTab = "ctfs";
  mainEl.querySelectorAll("[data-tic-tab]").forEach(function (b) { b.onclick = function () { intelTab = b.getAttribute("data-tic-tab"); render(); }; });
  mainEl.querySelectorAll("[data-tic-go]").forEach(function (b) { b.onclick = function () { intelTab = b.getAttribute("data-tic-go"); render(); }; });
  mainEl.querySelectorAll("[data-wire-read]").forEach(function (b) { b.onclick = function () { openWireReader(decodeURIComponent(b.getAttribute("data-wire-read"))); }; });
  var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
  bindWireReaderClose();
  bind("wire-pull", function () {
    intelPost("/api/wire/refresh", {}, function (j) {
      wireMsg = j && j.ok ? "Fetch started — the wire refreshes when the feeds answer." : ((j && j.error) || "The fetch could not start.");
      render();
      setTimeout(function () { refreshWire(); }, 2500);
    });
  });
  bind("wire-save", function () {
    var en = document.getElementById("wire-enabled");
    var iv = document.getElementById("wire-interval");
    var rt = document.getElementById("wire-retention");
    intelPost("/api/wire/settings", { enabled: en ? en.checked : true, intervalMinutes: iv ? Number(iv.value) : 30, retentionDays: rt ? Number(rt.value) : 7 }, function (j) {
      wireMsg = j && j.ok ? "Wire settings saved." : ((j && j.error) || "The settings could not be saved.");
      wireState = null; refreshWire(); render();
    });
  });
  bind("ctf-pull", function () {
    intelPost("/api/ctf/refresh", {}, function (j) {
      ctfMsg = j && j.ok ? "Fetch started — the board refreshes when CTFtime answers." : ((j && j.error) || "The fetch could not start.");
      render();
      setTimeout(function () { refreshCtf(); }, 2500);
    });
  });
  var ctfEn = document.getElementById("ctf-enabled");
  if (ctfEn) ctfEn.onchange = function () {
    intelPost("/api/ctf/settings", { enabled: ctfEn.checked }, function (j) {
      ctfMsg = j && j.ok ? "Board " + (ctfEn.checked ? "enabled." : "disabled — the board keeps its last fetch and stops polling.") : ((j && j.error) || "The setting could not be saved.");
      ctfState = null; refreshCtf(); render();
    });
  };
  bind("bounty-pull", function () {
    intelPost("/api/bounties/refresh", {}, function (j) {
      bountyMsg = j && j.ok ? "Fetch started — the board refreshes when the index answers." : ((j && j.error) || "The fetch could not start.");
      render();
      setTimeout(function () { refreshBounties(); }, 2500);
    });
  });
  var bEn = document.getElementById("bounty-enabled");
  if (bEn) bEn.onchange = function () {
    intelPost("/api/bounties/settings", { enabled: bEn.checked }, function (j) {
      bountyMsg = j && j.ok ? "Board " + (bEn.checked ? "enabled." : "disabled — the board keeps its last fetch and stops polling.") : ((j && j.error) || "The setting could not be saved.");
      bountyState = null; refreshBounties(); render();
    });
  };
}

function ticCenterHtml(scope) {
  // scope "cves" renders the CVE regions only (queue + record);
  // scope "center" renders the whole Center (rail + advisories
  // included). The awareness shell above carries the head.
  var h = "";
  if (intelMsg) h += "<p class='text-md'>" + esc(intelMsg) + "</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>The Wire works through the live bridge — the store lives in this install's config. Switch the backend to Live in Settings and it will be here.</div>"; return h; }
  if (!intelState) {
    if (!intelFetching) refreshIntel();
    return h + "<div class='card'>Gathering the picture…</div>";
  }
  var s = intelState;
  if (s.ok === false) return h + "<div class='card danger'>" + esc(s.error || "The Center is unavailable.") + "</div>";
  // Freshness strip: who collected, and how old each source is.
  var collName = (s.collector && s.collector.name) || "";
  h += "<div class='card'><div class='flex wrap gap-8 items-center justify-between'><div><b>" +
    (s.mode === "receiver" ? "Receiving the digest over the Mesh" : "Collecting on this node") + "</b>" +
    (collName ? " <span class='t-dim'>· gathered by " + esc(collName) + "</span>" : "") +
    " <span class='t-dim'>· " + s.kevTotal + " known-exploited · " + s.matchedCount + " matched to you</span></div>" +
    "<button class='act tap' id='ti-pull'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Pulling…" : "Pull now") + "</button></div>";
  h += "<div class='tic-fresh'>";
  (s.sources || []).forEach(function (src) {
    if (src.source === "mesh" && s.mode !== "receiver") return;
    var age = src.ageHours === null || src.ageHours === undefined ? "never pulled" : (src.ageHours < 1 ? "under an hour old" : Math.round(src.ageHours) + "h old");
    h += "<span class='tic-chip'><span style='color:" + intelBandColor(src.band) + "'>●</span>&nbsp;" + esc(src.label) + " · " + esc(src.band) + " · " + age + (src.count ? " · " + src.count : "") + "</span>";
  });
  h += "</div>";
  (s.sources || []).forEach(function (src) { if (src.error) h += "<p class='t-danger text-sm mt-6'>" + esc(src.label) + ": " + esc(src.error) + "</p>"; });
  h += "</div>";
  // The three regions.
  h += "<div class='tic-grid'>";
  // -- triage queue
  h += "<div class='tic-queue'><div class='card'><h3 class='mt-0'>Triage</h3><p class='note'>Your matches first, then what's newly exploited, then the loudest new disclosures. Ranked, never raw.</p>";
  if (!s.queue || !s.queue.length) h += "<p class='t-dim'>Nothing in the queue — either the world is quiet or the store is still empty. Pull now, or let the cadence work.</p>";
  (s.queue || []).forEach(function (it) { h += intelItemHtml(it, it.id === intelSelId); });
  if (s.movers && s.movers.length) {
    h += "<p class='mt-10'><b>EPSS movers</b> <span class='note'>— likelihood climbing:</span></p>";
    s.movers.slice(0, 6).forEach(function (m) { h += "<div class='mono text-sm mt-2'>" + esc(m.id) + " <span class='t-warn'>+" + Math.round(m.delta * 100) + " pts</span></div>"; });
  }
  h += "</div></div>";
  // -- the record
  h += "<div class='tic-detail'><div class='card'><h3 class='mt-0'>The record</h3>";
  if (!intelSelId) h += "<p class='t-dim'>Pick a record from the queue and it opens here — the full description, the references, and the join to your cases.</p>";
  else if (intelItemFetching && (!intelItem || intelItem.id !== intelSelId)) h += "<p class='t-dim'>Opening " + esc(intelSelId) + "…</p>";
  else if (intelItem && intelItem.id === intelSelId) {
    var it = intelItem;
    h += "<b style='color:" + caseSevColor(intelSev(it.cvss)) + ";font-size:16px'>" + esc(it.id) + "</b>";
    if (it.kev) h += " <span class='mono text-xs t-danger'>KNOWN-EXPLOITED" + (it.kevDue ? " · due " + esc(it.kevDue) : "") + (it.kevRansomware && it.kevRansomware !== "Unknown" ? " · ransomware: " + esc(it.kevRansomware) : "") + "</span>";
    if (it.matched) h += "<div class='mt-4'><span class='mono text-xs t-ok'>" + (it.matched.grade === "exact" ? "MATCHES" : "mentions") + " your " + esc(it.matched.via) + " term “" + esc(it.matched.term) + "”</span></div>";
    h += "<p class='mt-6'><b>" + esc(it.title || "") + "</b></p>";
    h += "<div class='mono note'>" +
      (it.cvss !== null && it.cvss !== undefined ? "CVSS " + it.cvss + (it.cvssSeverity ? " " + esc(it.cvssSeverity) : "") + " · " : "") +
      (it.epss !== null && it.epss !== undefined ? "EPSS " + Math.round(it.epss * 100) + "% (" + Math.round((it.epssPercentile || 0) * 100) + "th pct) · " : "") +
      (it.published ? "published " + esc(String(it.published).slice(0, 10)) : "") + "</div>";
    if (it.products && it.products.length) h += "<div class='mono text-sm mt-4'>Products: " + esc(it.products.slice(0, 8).join(", ")) + "</div>";
    if (it.description) h += "<div class='mt-8 pre-wrap'>" + esc(it.description) + "</div>";
    if (it.epssHistory && it.epssHistory.length > 1) h += "<div class='mono note-sm mt-8'>EPSS history: " + it.epssHistory.slice(0, 7).map(function (x) { return esc(x.date) + " " + Math.round(x.epss * 100) + "%"; }).join(" · ") + "</div>";
    if (it.refs && it.refs.length) h += "<div class='mt-8'>" + it.refs.slice(0, 6).map(function (r) { return "<div><a href='" + esc(r) + "' target='_blank' rel='noopener' class='t-accent text-md'>" + esc(r) + "</a></div>"; }).join("") + "</div>";
    h += "<div class='row mt-10'>";
    if (openCaseState) h += "<button class='act tap' id='ti-file'>File into the open case — " + esc(openCaseState.name) + "</button>";
    else h += "<span class='note'>Open a case in Case Files and this record can be filed straight into it, citation and all.</span>";
    h += "</div>";
  } else h += "<p class='t-dim'>That record is not in the local store.</p>";
  h += "</div></div>";
  // -- the rail: brief, watchlist, collection
  if (scope !== "cves") {
  h += "<div class='tic-rail'>";
  h += "<div class='card'><h3 class='mt-0'>Navi's brief</h3>";
  if (s.brief) h += "<div class='mono text-sm pre-wrap'>" + esc(s.brief) + "</div>";
  else h += "<p class='t-dim'>No brief yet — the store is empty. Once a pull lands, this is the standing picture she carries into chat.</p>";
  h += "</div>";
  h += "<div class='card'><h3 class='mt-0'>Watchlist</h3><p class='note'>The software you declare. Matching happens here, on this machine — the list is never sent to a feed.</p>";
  h += "<div class='flex wrap gap-6'>" + (s.watchlist || []).map(function (t) { return "<span class='tic-chip'>" + esc(t) + " <button class='ghost' data-ti-watch-del='" + esc(t).replace(/"/g, "&quot;") + "' style='min-height:32px;padding:0 8px' aria-label='Remove " + esc(t) + "'>×</button></span>"; }).join("") + "</div>";
  h += "<div class='row mt-8'><input id='ti-watch-in' placeholder='e.g. openssl, log4j' class='flex-1 tap'> <button class='ghost tap' id='ti-watch-add'>Add</button></div></div>";
  h += "<div class='card'><h3 class='mt-0'>Collection</h3>";
  h += "<label class='flex gap-8 items-center tap'><input type='checkbox' id='ti-enabled'" + (s.enabled ? " checked" : "") + "> Center enabled</label>";
  var srcs = (s.settings && s.settings.sources) || {};
  [["nvd", "NVD (CVEs, CVSS, products)"], ["kev", "CISA KEV (known-exploited)"], ["epss", "EPSS (likelihood, daily)"], ["cisa", "CISA advisories"], ["rss", "Curated RSS (Krebs, BleepingComputer)"]].forEach(function (pair) {
    h += "<label class='flex gap-8 items-center tap'><input type='checkbox' data-ti-src='" + pair[0] + "'" + (srcs[pair[0]] !== false ? " checked" : "") + "> " + pair[1] + "</label>";
  });
  h += "<div class='mt-6'><label class='note'>Collect every</label> <select id='ti-cadence' class='tap'>" + [3, 6, 12, 24].map(function (n) { return "<option value='" + n + "'" + (Number(s.cadenceHours) === n ? " selected" : "") + ">" + n + " hours</option>"; }).join("") + "</select></div>";
  h += "<div class='mt-8'><label class='note'>Mesh collector (node id — blank = this node collects)</label><input id='ti-peer' value='" + esc(s.collectorPeer || "") + "' placeholder='collector node id' class='w-full tap mt-4'></div>";
  h += "<label class='flex gap-8 items-center tap'><input type='checkbox' id='ti-fallback'" + (s.fallbackLocal ? " checked" : "") + "> If the collector is unreachable, collect locally</label>";
  h += "<p class='note'>One collector per Mesh is the design: the digest travels, every node matches locally. A receiver never polls the feeds itself unless the fallback says so.</p>";
  h += "<div class='row mt-8'><button class='act tap' id='ti-save'>Save collection settings</button></div></div>";
  h += "</div>";
  }
  h += "</div>";
  // -- advisories
  if (scope !== "cves" && s.advisories && s.advisories.length) {
    h += "<div class='card mt-12'><h3 class='mt-0'>Latest advisories &amp; reporting</h3>";
    s.advisories.slice(0, 10).forEach(function (a) {
      h += "<div class='mt-6'><a href='" + esc(a.link) + "' target='_blank' rel='noopener' class='t-accent'>" + esc(a.title) + "</a> <span class='mono note-sm'>" + esc(a.source) + (a.published ? " · " + esc(String(a.published).slice(0, 16)) : "") + "</span></div>";
    });
    h += "</div>";
  }
  return h;
}
function wireThreatIntel() {
  if (!intelState && !intelFetching) refreshIntel();
  wireAwareness();
  var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
  bind("ti-pull", function () {
    intelPost("/api/intel/refresh", {}, function (j) {
      intelMsg = j && j.ok ? "Pull started — the picture refreshes when the feeds answer." : ((j && j.error) || "The pull could not start.");
      intelState = null;
      render();
      setTimeout(function () { refreshIntel(); }, 4000);
    });
  });
  mainEl.querySelectorAll("[data-ti-sel]").forEach(function (b) { b.onclick = function () { intelSelId = b.getAttribute("data-ti-sel"); intelItem = null; refreshIntelItem(intelSelId); render(); }; });
  bind("ti-file", function () {
    if (!openCaseState || !intelSelId) return;
    intelPost("/api/intel/file", { case: openCaseState.slug, cve: intelSelId }, function (j) {
      intelMsg = j && j.ok ? "Filed — " + intelSelId + " is in the case “" + openCaseState.name + "” as a finding, citation and all." : ((j && j.error) || "The filing failed.");
      render();
    });
  });
  var saveWatch = function (terms) {
    intelPost("/api/intel/watchlist", { terms: terms }, function (j) {
      if (j && j.ok) { intelMsg = "Watchlist saved — matching recomputed against it."; intelState = null; refreshIntel(); }
      else intelMsg = (j && j.error) || "The watchlist could not be saved.";
      render();
    });
  };
  bind("ti-watch-add", function () {
    var inp = document.getElementById("ti-watch-in");
    var t = inp ? inp.value.trim().toLowerCase() : "";
    if (!t) return;
    var terms = (intelState.watchlist || []).slice();
    if (terms.indexOf(t) === -1) terms.push(t);
    saveWatch(terms);
  });
  mainEl.querySelectorAll("[data-ti-watch-del]").forEach(function (b) { b.onclick = function () { var t = b.getAttribute("data-ti-watch-del"); saveWatch((intelState.watchlist || []).filter(function (x) { return x !== t; })); }; });
  bind("ti-save", function () {
    var src = {};
    mainEl.querySelectorAll("[data-ti-src]").forEach(function (c) { src[c.getAttribute("data-ti-src")] = c.checked; });
    var peer = document.getElementById("ti-peer");
    var cad = document.getElementById("ti-cadence");
    intelPost("/api/intel/settings", {
      enabled: document.getElementById("ti-enabled").checked,
      sources: src,
      collectorPeer: peer ? peer.value.trim() : "",
      fallbackLocal: document.getElementById("ti-fallback").checked,
      cadenceHours: cad ? Number(cad.value) : 6
    }, function (j) {
      intelMsg = j && j.ok ? "Collection settings saved." : ((j && j.error) || "The settings could not be saved.");
      intelState = null;
      refreshIntel();
      render();
    });
  });
}

function caseSevColor(sev) { return { critical: "var(--danger)", high: "var(--warn)", medium: "var(--cy)", low: "var(--dim)", info: "var(--dim)" }[sev] || "var(--dim)"; }
function caseFilesHtml() {
  var h = "<h3>Case Files</h3>";
  h += "<p class='t-dim'>The engagement workspace. A case is a folder of plain markdown on the shared desk — <span class='mono'>cases/</span> in the Vault — so it rides the Vault's backups, opens in Obsidian as it lies, and outlives any one screen. One case at a time is <b>open</b>: the open case is where Navi files findings from chat, out loud, and where chip runs can be filed.</p>";
  if (caseMsg) h += "<p class='text-md'>" + esc(caseMsg) + "</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>Case Files work through the live bridge — the cases live in this install's Vault folder. Switch the backend to Live in Settings and they will be here.</div>"; return h; }
  if (caseDetailState) {
    var d = caseDetailState;
    var isOpen = caseOpenSlug === d.slug;
    h += "<div class='card'><button class='ghost tap' id='cf-back'>← All cases</button>";
    h += "<h3 style='margin:10px 0 4px'>" + esc(d.name) + "</h3>";
    h += "<p class='mono note' style='margin:2px 0'>" + esc(d.slug) + " · status " + esc(d.status) + " · opened " + esc(d.opened) + "</p>";
    if (d.client) h += "<p class='t-dim' style='margin:2px 0'><b>Client:</b> " + esc(d.client) + "</p>";
    if (d.scope) h += "<p class='t-dim' style='margin:2px 0'><b>Scope:</b> " + esc(d.scope) + "</p>";
    h += "<div class='row mt-8'><button class='ghost tap' id='cf-setopen'>" + (isOpen ? "This is the open case — close it" : "Make this the open case") + "</button> <button class='act tap' id='cf-report'>Export the report</button> <button class='ghost tap' id='cf-chat'>Open the case chat</button></div>";
    h += "<p class='note'>" + (isOpen ? "Navi files to this case from chat — say <i>“file that as a finding.”</i>" : "Only the open case receives filings from chat.") + "</p>";
    if (caseReportState && caseReportState.slug === d.slug) {
      h += "<div class='card b-accent'><b>Report exported</b> — saved as <span class='mono'>report.md</span> in the case folder" + (caseReportState.withheld ? ", with <b>" + caseReportState.withheld + " internal note" + (caseReportState.withheld === 1 ? "" : "s") + " withheld and counted</b> in the document itself" : "") + ". <button class='ghost tap' id='cf-report-dl'>Download report.md</button><details class='mt-6'><summary class='note pointer'>Read the report</summary><pre class='exec mono mt-6 text-sm pre-wrap break-word' style='padding:8px 10px'>" + esc(caseReportState.text) + "</pre></details></div>";
    }
    h += "</div>";
    // Findings
    h += "<div class='card'><h3>Findings</h3>";
    h += "<div class='row'><input class='grow' id='cf-f-title' type='text' placeholder='Finding title — e.g. Expired TLS certificate on the portal' aria-label='Finding title'></div>";
    h += "<div class='row mt-6'><select id='cf-f-sev' aria-label='Finding severity'><option value='critical'>Critical</option><option value='high'>High</option><option value='medium' selected>Medium</option><option value='low'>Low</option><option value='info'>Info</option></select><label class='t-dim text-md'><input type='checkbox' id='cf-f-internal'> Internal — withheld from report exports (and counted there)</label></div>";
    h += "<textarea id='cf-f-body' rows='4' placeholder='What you found, how you proved it, what it means.' aria-label='Finding detail' class='mt-6'></textarea>";
    h += "<div class='row mt-6'><button class='act tap' id='cf-f-add'>File the finding</button>" + (lastChatExec ? " <button class='ghost tap' id='cf-file-exec'>File the latest chat output as a finding</button>" : "") + "</div>";
    if (!d.findings.length) h += "<p class='t-dim'>No findings yet.</p>";
    d.findings.forEach(function (f) {
      h += "<div class='card mt-8'><b>" + esc(f.title) + "</b> <span class='mono' style='font-size:11px;color:" + caseSevColor(f.severity) + "'>" + esc(f.severity.toUpperCase()) + "</span>" + (f.internal ? " <span class='mono text-xs t-warn'>INTERNAL</span>" : "") + (f.author === "navi" ? " <span class='mono text-xs t-ok'>FILED BY NAVI</span>" : "") + "<br><span class='note'>" + esc(f.filed) + " · " + esc(f.file) + "</span><div class='mt-4 pre-wrap'>" + esc(f.body) + "</div></div>";
    });
    h += "</div>";
    // Evidence
    h += "<div class='card'><h3>Evidence</h3>";
    h += "<div id='cf-drop' tabindex='0' role='button' aria-label='Drop evidence files here or activate to upload' style='border:1px dashed " + (caseDragOver ? "var(--accent)" : "var(--line)") + ";border-radius:8px;padding:16px 12px;text-align:center;cursor:pointer'><b>" + (caseDragOver ? "Drop the evidence to file it" : "Drag files here") + "</b><br><span class='note'>anything the case needs to keep — or click to upload</span><input id='cf-files' type='file' multiple style='display:none' aria-label='Upload evidence files'></div>";
    if (!d.evidence.length) h += "<p class='t-dim'>No evidence files yet.</p>";
    d.evidence.forEach(function (ev) { h += "<div class='row mt-6'><span class='mono grow text-sm'>" + esc(ev.name) + "</span><span class='note'>" + ev.size + " bytes</span></div>"; });
    h += "</div>";
    // Timeline
    h += "<div class='card'><h3>Timeline</h3>";
    h += "<div class='row'><input class='grow' id='cf-t-title' type='text' placeholder='Entry title — e.g. Kickoff call with the client' aria-label='Timeline entry title'></div>";
    h += "<textarea id='cf-t-body' rows='3' placeholder='What happened.' aria-label='Timeline entry detail' class='mt-6'></textarea>";
    h += "<div class='row mt-6'><button class='act tap' id='cf-t-add'>Add the entry</button></div>";
    if (!d.timeline.length) h += "<p class='t-dim'>No entries yet.</p>";
    d.timeline.forEach(function (e) { h += "<div class='mt-10'><b>" + esc(e.title) + "</b> <span class='mono note-sm'>" + esc(e.date) + "</span><div class='t-dim pre-wrap'>" + esc(e.body) + "</div></div>"; });
    h += "</div>";
    // Delete this case (Build 15, #163): complete, and confirmed
    // in words before it happens — the confirm names the case,
    // everything of it in the Vault, and its tied chat, and
    // states the backup truth. No one-tap accidents.
    h += "<div class='card b-danger'><h3 class='t-danger'>Delete this case</h3>";
    if (caseDeleteArm === d.slug) {
      h += "<p>Deleting <b>" + esc(d.name) + "</b> removes all of it, for good:</p>";
      h += "<p class='t-dim'>· the case itself and <b>every file it owns in the Vault</b> — " + d.findings.length + " finding" + (d.findings.length === 1 ? "" : "s") + ", " + d.evidence.length + " evidence file" + (d.evidence.length === 1 ? "" : "s") + ", " + d.timeline.length + " timeline entr" + (d.timeline.length === 1 ? "y" : "ies") + ", its manifest and any exported report;<br>· <b>its tied chat</b> — the whole case conversation goes with it.</p>";
      h += "<p class='t-dim'>Backups already taken keep the copies inside them — deleting here does not reach into backup history.</p>";
      h += "<div class='row mt-8'><button class='act danger tap' id='cf-del-yes'>Delete the case, its files, and its chat</button> <button class='ghost tap' id='cf-del-no'>Keep the case</button></div>";
    } else {
      h += "<p class='t-dim'>Removing a case removes all of its files from the Vault as well — and its tied chat. There is no undo here; backups already taken keep their snapshot copies.</p>";
      h += "<div class='row mt-8'><button class='ghost tap t-danger' id='cf-del'>Delete this case…</button></div>";
    }
    h += "</div>";
    return h;
  }
  // The list (cold start lands here, always — #114's rule).
  if (!casesState && !casesFetching) refreshCases();
  h += "<div class='card'><h3>Open a case</h3><div class='row'><input class='grow' id='cf-name' type='text' placeholder='Case name — e.g. Q3 external assessment' aria-label='Case name'></div><div class='row mt-6'><input class='grow' id='cf-client' type='text' placeholder='Client' aria-label='Case client'><input class='grow' id='cf-scope' type='text' placeholder='Scope — e.g. external, one host' aria-label='Case scope'></div><div class='row mt-6'><button class='act tap' id='cf-create'>Create the case</button></div></div>";
  if (casesFetching && !casesState) h += "<p class='t-dim'>Reading the cases from the desk…</p>";
  (casesState || []).forEach(function (c) {
    var delArm = caseListDeleteArm === c.slug;
    h += "<div class='card mt-8'><b>" + esc(c.name) + "</b>" + (caseOpenSlug === c.slug ? " <span class='mono text-xs t-ok'>OPEN</span>" : "") + "<br><span class='note'>" + esc(c.client || "—") + " · " + esc(c.status) + " · opened " + esc(c.opened) + "</span><br><span class='note'>" + c.findings + " finding" + (c.findings === 1 ? "" : "s") + " · " + c.evidence + " evidence · " + c.timeline + " timeline</span><div class='row mt-6'><button class='act tap' data-case-open='" + esc(c.slug) + "'>Open the case</button>" +
      (delArm ? "" : "<button class='ghost' data-case-del='" + esc(c.slug) + "' style='min-height:44px;color:#f87171'>Delete</button>") + "</div>" +
      (delArm ? "<div class='mt-8 divider-top pt-8'><span class='t-warn text-sm'>Delete <b>" + esc(c.name) + "</b>? That removes the case and every file it owns in the Vault — " + c.findings + " finding" + (c.findings === 1 ? "" : "s") + ", " + c.evidence + " evidence file" + (c.evidence === 1 ? "" : "s") + ", " + c.timeline + " timeline entr" + (c.timeline === 1 ? "y" : "ies") + " — and its tied chat. The deletion travels with Quick Sync, so it won't come back from your other machine; copies inside backups already taken stay in those backups.</span><div class='row mt-6'><button class='act danger tap' data-case-del-yes='" + esc(c.slug) + "' data-case-name='" + esc(c.name) + "'>Delete the case</button><button class='ghost tap' data-case-del-no='1'>Keep it</button></div></div>" : "") +
      "</div>";
  });
  if (casesState && !casesState.length) h += "<p class='t-dim'>No cases yet — the desk is clear. Open the first one above.</p>";
  return h;
}
function casePost(path, body, done) {
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(function (r) { return r.json(); })
    .then(function (j) { done(j || {}); })
    .catch(function () { caseMsg = "The bridge didn't answer — nothing was filed."; render(); });
}
function afterCaseDeleted(slug, name) {
  // After a case delete lands (Build 15, #163; shared by the
  // detail card and, since Build 3's #177, the cases list): the
  // tied chat goes with the case — out of this window's store
  // too, so the write-through cannot resurrect it at the next
  // persist — the open-case pointer clears if it pointed here,
  // and the view resets to the list with the verdict stated.
  var before = chats.length;
  chats = chats.filter(function (c) { return c.case !== slug; });
  if (!chats.length) seedChats();
  if (!chats.some(function (c) { return c.id === activeChatId; })) { activeChatId = chats[0].id; messages = chats[0].messages; }
  if (caseOpenSlug === slug) { caseOpenSlug = ""; try { localStorage.setItem("navi.openCase", ""); } catch (e) {} openCaseState = null; }
  caseDetailState = null; casesState = null; caseReportState = null;
  caseMsg = "Deleted — " + name + " and all of its files are gone from the Vault" + (chats.length !== before ? ", and its chat went with it" : "") + ". The deletion travels with Quick Sync, so it won't come back from your other machine. Copies inside backups already taken are untouched.";
  persist();
}
function wireCaseFiles() {
  var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
  bind("cf-create", function () {
    var name = (document.getElementById("cf-name") || {}).value || "";
    var client = (document.getElementById("cf-client") || {}).value || "";
    var scope = (document.getElementById("cf-scope") || {}).value || "";
    casePost("/api/cases/create", { name: name, client: client, scope: scope }, function (j) {
      if (j.ok) { caseMsg = "Case opened — it lives at cases/" + j.case.slug + "/ on the desk, with its own chat on the Chats tab."; casesState = null; caseDetailState = j.case; hydrateChatsFromServer(); }
      else caseMsg = j.error || "The case could not be opened.";
      render();
    });
  });
  bind("cf-back", function () { caseDetailState = null; casesState = null; caseReportState = null; caseDeleteArm = ""; caseListDeleteArm = ""; render(); });
  mainEl.querySelectorAll("[data-case-open]").forEach(function (b) { b.onclick = function () { caseReportState = null; caseDeleteArm = ""; caseListDeleteArm = ""; refreshCaseDetail(b.getAttribute("data-case-open")); }; });
  bind("cf-setopen", function () {
    if (!caseDetailState) return;
    var slug = caseOpenSlug === caseDetailState.slug ? "" : caseDetailState.slug;
    caseOpenSlug = slug;
    try { localStorage.setItem("navi.openCase", slug); } catch (e) {}
    casePost("/api/cases/open", { case: slug }, function () { caseMsg = slug ? "The open case is now " + caseDetailState.name + " — Navi files to it from chat." : "No case is open now — chat filings will say so."; if (slug) hydrateChatsFromServer(); render(); });
  });
  bind("cf-chat", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    casePost("/api/cases/chat", { case: slug }, function (j) {
      if (j.ok && j.chat) {
        var rec = j.chat;
        if (!chats.some(function (c) { return c.id === rec.id; })) chats.push(rec);
        activeChatId = rec.id; messages = rec.messages; persist(); landOnChat();
      } else {
        caseMsg = j.error || "The case chat could not be opened.";
        render();
      }
    });
  });
  bind("cf-del", function () { if (caseDetailState) { caseDeleteArm = caseDetailState.slug; render(); } });
  bind("cf-del-no", function () { caseDeleteArm = ""; render(); });
  bind("cf-del-yes", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug, name = caseDetailState.name;
    casePost("/api/cases/delete", { case: slug }, function (j) {
      caseDeleteArm = "";
      if (j.ok) afterCaseDeleted(slug, name);
      else caseMsg = j.error || "The case could not be deleted.";
      render();
    });
  });
  // The cases LIST's delete (Build 3, #177): same endpoint, same
  // cleanup — the confirm lives in the card itself, naming the
  // case with the counts the list already carries.
  mainEl.querySelectorAll("[data-case-del]").forEach(function (b) { b.onclick = function () { caseListDeleteArm = b.getAttribute("data-case-del"); render(); }; });
  mainEl.querySelectorAll("[data-case-del-no]").forEach(function (b) { b.onclick = function () { caseListDeleteArm = ""; render(); }; });
  mainEl.querySelectorAll("[data-case-del-yes]").forEach(function (b) { b.onclick = function () {
    var slug = b.getAttribute("data-case-del-yes"), name = b.getAttribute("data-case-name") || slug;
    casePost("/api/cases/delete", { case: slug }, function (j) {
      caseListDeleteArm = "";
      if (j.ok) afterCaseDeleted(slug, name);
      else caseMsg = j.error || "The case could not be deleted.";
      render();
    });
  }; });
  bind("cf-f-add", function () {
    if (!caseDetailState) return;
    var title = (document.getElementById("cf-f-title") || {}).value || "";
    var body = (document.getElementById("cf-f-body") || {}).value || "";
    var sev = (document.getElementById("cf-f-sev") || {}).value || "info";
    var internal = !!((document.getElementById("cf-f-internal") || {}).checked);
    casePost("/api/cases/file", { case: caseDetailState.slug, kind: "finding", title: title, body: body, severity: sev, internal: internal }, function (j) {
      caseMsg = j.ok ? "Finding filed at " + j.filed.path + "." : (j.error || "The finding could not be filed.");
      refreshCaseDetail(caseDetailState.slug); render();
    });
  });
  bind("cf-file-exec", function () {
    if (!caseDetailState || !lastChatExec) return;
    var title = "Chat output — " + String(lastChatExec.command || "chip run").slice(0, 60);
    var body = "```\n$ " + (lastChatExec.command || "") + "\n" + (lastChatExec.output || "") + "\n```";
    casePost("/api/cases/file", { case: caseDetailState.slug, kind: "finding", title: title, body: body, severity: "info", internal: false }, function (j) {
      caseMsg = j.ok ? "The chat output is filed as a finding at " + j.filed.path + "." : (j.error || "It could not be filed.");
      refreshCaseDetail(caseDetailState.slug); render();
    });
  });
  bind("cf-t-add", function () {
    if (!caseDetailState) return;
    var title = (document.getElementById("cf-t-title") || {}).value || "";
    var body = (document.getElementById("cf-t-body") || {}).value || "";
    casePost("/api/cases/file", { case: caseDetailState.slug, kind: "timeline", title: title, body: body }, function (j) {
      caseMsg = j.ok ? "Timeline entry added." : (j.error || "The entry could not be added.");
      refreshCaseDetail(caseDetailState.slug); render();
    });
  });
  bind("cf-report", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    casePost("/api/cases/report", { case: slug }, function (j) {
      if (j.ok) { caseReportState = { slug: slug, text: j.report, withheld: j.withheld || 0 }; caseMsg = ""; }
      else caseMsg = j.error || "The report could not be composed.";
      render();
    });
  });
  bind("cf-report-dl", function () {
    if (!caseReportState) return;
    var blob = new Blob([caseReportState.text], { type: "text/markdown" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "report.md"; a.click();
    setTimeout(function () { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 4000);
  });
  var drop = document.getElementById("cf-drop");
  var fileInput = document.getElementById("cf-files");
  if (drop && fileInput) {
    drop.onclick = function () { fileInput.click(); };
    drop.ondragover = function (ev) { ev.preventDefault(); if (!caseDragOver) { caseDragOver = true; render(); } };
    drop.ondragleave = function () { caseDragOver = false; render(); };
    drop.ondrop = function (ev) { ev.preventDefault(); caseDragOver = false; caseEvidenceFiles(ev.dataTransfer ? ev.dataTransfer.files : null); };
    fileInput.onchange = function () { caseEvidenceFiles(fileInput.files); };
  }
}
function caseEvidenceFiles(files) {
  if (!caseDetailState || !files || !files.length) { render(); return; }
  var slug = caseDetailState.slug;
  var list = Array.prototype.slice.call(files);
  var done = 0;
  list.forEach(function (f) {
    var reader = new FileReader();
    reader.onload = function () {
      var url = String(reader.result || "");
      var b64 = url.indexOf(",") !== -1 ? url.slice(url.indexOf(",") + 1) : "";
      casePost("/api/cases/evidence", { case: slug, name: f.name, dataBase64: b64 }, function (j) {
        done++;
        if (done === list.length) { caseMsg = "Evidence filed: " + list.map(function (x) { return x.name; }).join(", ") + "."; refreshCaseDetail(slug); render(); }
      });
    };
    reader.onerror = function () { done++; if (done === list.length) render(); };
    reader.readAsDataURL(f);
  });
}
