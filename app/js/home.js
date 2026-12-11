"use strict";
// home.js: Case, intel, pulse and wire state, and the Home view: the brief,
// the day and the board.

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
// v0.5.9e (#280): the finding whose delete confirm stands
// open in the case view — the finding's file name.
var cfDelArm = "";
var caseMsg = "", caseReportState = null, caseDragOver = false;
var caseEditOpen = false, caseEditMsg = "";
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
// v0.5.2e (#259): the catalog search's standing state — one
// search across the Center's CVE and KEV pages alike (the
// catalog holds both; KEV is a flag on the same records).
// Results render as the queue's own rows and open in the
// record region through the same data-ti-sel door.
var intelSearch = null, intelSearchBusy = false;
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
function intelBandColor(band) { return { fresh: "#34d399", aging: "var(--am)", stale: "var(--red)", never: "var(--dim)" }[band] || "var(--dim)"; }
function intelItemHtml(it, sel) {
  var badges = "";
  if (it.kev) badges += " <span class='mono' style='font-size:11px;color:var(--red)'>KEV" + (it.kevDue ? " · due " + esc(it.kevDue) : "") + "</span>";
  if (it.exploits && it.exploits.length) badges += " <span class='mono' style='font-size:11px;color:var(--am)'>EXPLOIT · EDB-" + esc(it.exploits[0].edb) + ((it.exploitCount || it.exploits.length) > 1 ? " +" + ((it.exploitCount || it.exploits.length) - 1) : "") + "</span>";
  if (it.matched) badges += " <span class='mono' style='font-size:11px;color:#34d399'>" + (it.matched.grade === "exact" ? "MATCHES" : "mentions") + " " + esc(it.matched.via) + ": " + esc(it.matched.term) + "</span>";
  var meta = "";
  if (it.cvss !== null && it.cvss !== undefined) meta += "CVSS " + it.cvss + " ";
  if (it.epss !== null && it.epss !== undefined) meta += "· EPSS " + Math.round(it.epss * 100) + "% ";
  if (it.published) meta += "· " + esc(String(it.published).slice(0, 10));
  return "<button class='ghost tic-qitem' data-ti-sel='" + esc(it.id) + "'" + (sel ? " style='border-color:var(--cy)'" : "") + "><b style='color:" + caseSevColor(intelSev(it.cvss)) + "'>" + esc(it.id) + "</b>" + badges + "<br><span style='font-size:13px'>" + esc(it.title || "") + "</span><br><span class='mono' style='color:var(--dim);font-size:11px'>" + esc(meta) + "</span></button>";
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
var intelTab = "home";
// The selected Wire tab survives reload (v0.4.1e, #230):
// every operator-driven tab change routes through
// setIntelTab, which persists it; boot restores it here.
// Retired keys (dashboard, cves) still normalize inside
// threatIntelHtml, as before.
try { intelTab = localStorage.getItem("navi.intelTab") || "home"; } catch (e) {}
function setIntelTab(t) {
  intelTab = t;
  try { localStorage.setItem("navi.intelTab", t); } catch (e) {}
}
var wireState = null, wireFetching = false, wireMsg = "";
// The living greeting (v0.5.13e, #288): the bridge composes
// it from her actual statuses; Home's Brief asks once per
// visit and speaks its answer — headline, quip, then the
// brief, with the Pulse digest folded in. Until it answers,
// the Brief composes as it always has.
var greetingState = null, greetingFetching = false;
function loadGreeting() {
  if (greetingFetching) return;
  greetingFetching = true;
  fetch("/api/greeting").then(function (r) { return r.json(); }).then(function (j) { greetingState = j; greetingFetching = false; if (view === "Home") render(); }).catch(function () { greetingFetching = false; });
}
var ctfState = null, ctfFetching = false, ctfMsg = "";
var bountyState = null, bountyFetching = false, bountyMsg = "";
var wireReader = null, wireReaderBusy = false;
// Pulse (v0.5.13e, #287): the tab's store mirror — the bridge
// owns the watches; this page holds the last answer and asks
// again after every act, the house pattern.
var pulseState = null, pulseFetching = false, pulseMsg = "";
function refreshPulse() {
  if (pulseFetching) return;
  pulseFetching = true;
  fetch("/api/pulse").then(function (r) { return r.json(); }).then(function (j) { pulseState = j; pulseFetching = false; if (view === "ThreatIntel") render(); }).catch(function () { pulseFetching = false; });
}
function wirePulsesHtml() {
  var h = "";
  if (pulseMsg) h += "<p style='font-size:13px'>" + esc(pulseMsg) + "</p>";
  if (!pulseState) { if (!pulseFetching) refreshPulse(); return h + "<div class='card'>Gathering the pulses\u2026</div>"; }
  var s = pulseState;
  h += "<div class='card'><b>Pulses — the topics Navi keeps watch on</b>" +
    "<p style='font-size:13px;margin-top:6px'>Navi can only keep a pulse where she can read. These topics are watched across the news networks enabled in the News tab — enable more there, or add your own, and her reach grows.</p>" +
    "<p style='font-size:12px;color:var(--dim)'>Reading now: " + ((s.networks || []).length ? (s.networks || []).map(function (n) { return esc(n); }).join(" · ") : "no networks enabled — the wire is off, or every source is disabled in the News tab") + ". She checks every few hours, and again as she composes her greeting; something new lands as one batched notice per watch, never one per article. Or say it in chat: <span class='mono'>keep a pulse on Epic MyChart</span>.</p>" +
    "<div class='row' style='margin-top:10px;gap:8px;flex-wrap:wrap'><input id='pulse-topic' type='text' placeholder='A topic to watch — a system, a vendor, a threat' style='flex:1;min-width:200px;min-height:40px' aria-label='Topic to watch'><button class='act' id='pulse-add' style='min-height:40px'>Keep a pulse on it</button><button class='ghost' id='pulse-run' style='min-height:40px'>Check now</button></div></div>";
  var watches = s.watches || [];
  if (!watches.length) {
    h += "<div class='card' style='margin-top:12px'><p style='font-size:13px;color:var(--dim)'>No watches yet. Flag a topic above, or tell Navi in chat — the list, the notices and the greeting all draw from the same store.</p></div>";
    return h;
  }
  watches.forEach(function (w) {
    h += "<div class='card' style='margin-top:12px'><div style='display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between'><b>" + esc(w.topic) + "</b><span class='mono' style='font-size:11px;color:var(--dim)'>" + (w.state === "paused" ? "PAUSED" : "WATCHING") + "</span></div>";
    h += "<p style='font-size:12px;color:var(--dim);margin-top:4px'>Last checked " + (w.lastCheckIso ? esc(w.lastCheckIso.replace("T", " ").replace("Z", " UTC")) : "not yet") + (w.newCount ? " · <b style='color:var(--tx)'>" + w.newCount + " new</b>" : "") + (w.case ? " · feeding the case <b>" + esc(w.case) + "</b> as reference" : "") + "</p>";
    if (w.coverage === "none") h += "<p style='font-size:12px;color:#f5c542'>No enabled network coverage — enable the wire or add a network in the News tab and this watch starts reading.</p>";
    (w.hits || []).forEach(function (hit) {
      h += "<div style='margin-top:6px'><a href='" + esc(hit.link || "#") + "' target='_blank' rel='noopener' style='color:var(--cy)'>" + esc(hit.title || "") + "</a> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(hit.sourceLabel || hit.source || "") + "</span></div>";
    });
    h += "<div class='row' style='margin-top:8px;gap:8px;flex-wrap:wrap'>";
    if (w.state === "paused") h += "<button class='ghost' data-pulse-resume='" + esc(w.id) + "' style='min-height:40px'>Resume</button>";
    else h += "<button class='ghost' data-pulse-pause='" + esc(w.id) + "' style='min-height:40px'>Pause</button>";
    h += "<button class='ghost' data-pulse-remove='" + esc(w.id) + "' style='min-height:40px'>Remove</button>";
    if ((s.cases || []).length) {
      h += "<select data-pulse-case='" + esc(w.id) + "' style='min-height:40px' aria-label='Feed a case'>" + "<option value=''>Feed a case\u2026</option>" + (s.cases || []).map(function (c) { return "<option value='" + esc(c.slug) + "'" + (w.case === c.slug ? " selected" : "") + ">" + esc(c.name) + "</option>"; }).join("") + "</select>";
      h += "<button class='ghost' data-pulse-attach='" + esc(w.id) + "' style='min-height:40px'>Attach</button>";
    }
    h += "</div></div>";
  });
  return h;
}
var newCaseState = null; // v0.4.5e (#241): the New-case-from-chat form's state, while it stands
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
// Build 3 (#210) fused the Dashboard and the Center into this
// surface and re-laned the wire's families: News carries news
// only, the wire's CVE items get their own family, its KEV
// items likewise; the Center's graded queue is its own family.
//
// Build 4 (#213): Home is the BOARD only — the Situation
// strip and the four glance cards, nothing else. The feed-
// health pill field moved to the top of the News family; the
// tab strip is gone — each family is its own view, reached
// through the cards' Open buttons and the nav. Home itself is
// built as a HOST surface: the board is its first resident,
// not its permanent definition (Alex's addendum on #213 —
// the homepage "will be a lot of things"), so residents are
// composed in homeSurfaceHtml and later ones append there
// without another surgery. Board-only is today's content
// ruling, never an architectural cap.
var TIC_FAMILIES = ["news", "cve", "kev", "ctfs", "pulses", "bounties", "center"];
function threatIntelHtml() {
  // Retired keys land somewhere honest: the old Dashboard key
  // is the board itself now; the old CVEs scope folded into
  // the Center family.
  if (intelTab === "dashboard") setIntelTab("home");
  if (intelTab === "cves") setIntelTab("center");
  if (CONFIG.backend !== "live") {
    return "<h3>Home — The Wire</h3><div class='card'>The awareness home works through the live bridge — the stores live in this install's config. Switch the backend to Live in Settings and it will be here.</div>";
  }
  if (TIC_FAMILIES.indexOf(intelTab) !== -1) {
    // A family view: the family's own content, with one way
    // back to the board. In the CTFBoard view the family IS
    // the view (the nav is the way out), so no back row there.
    var fh = "";
    if (view === "ThreatIntel") fh += "<div class='row' style='margin-bottom:10px'><button class='ghost' data-tic-go='home' style='min-height:40px'>\u2190 Home — the board</button></div>";
    // The family pages carry the Wire's tab bar (#230): the
    // four families switch in place, inside The Wire — no
    // bounce to Home or the Center to read a family's list.
    // In the CTFBoard view the bar rides without the back row.
    if (["news", "cve", "kev", "ctfs", "pulses"].indexOf(intelTab) !== -1) fh += wireTabsHtml();
    if (wirePullMsg) fh += "<p style='font-size:13px'>" + esc(wirePullMsg) + "</p>";
    if (intelTab === "cve") fh += wireKindHtml("cve");
    else if (intelTab === "kev") fh += wireKindHtml("kev");
    else if (intelTab === "ctfs") fh += ctfTabHtml();
    else if (intelTab === "pulses") fh += wirePulsesHtml();
    else if (intelTab === "bounties") fh += bountiesTabHtml();
    else if (intelTab === "center") fh += ticCenterHtml("center");
    else fh += wireTabHtml();
    if (wireReader) fh += wireReaderHtml();
    if (wirePullPick) fh += wirePullPickerHtml();
    return fh;
  }
  setIntelTab("home");
  var h = "<h3>Home — The Wire</h3>";
  // v0.4.7e (#243): the self-explaining intro paragraph is retired — Home leads with Navi's Brief now, not with a description of itself.
  h += homeSurfaceHtml();
  if (wireReader) h += wireReaderHtml();
  return h;
}
function homeBriefHtml() {
  // Navi's Brief (v0.4.1e, #230): Home's second resident —
  // her summary of the picture, composed ONLY from data
  // this page already holds: the wire's store, the Center's
  // counts, the CTF board's lists, the Mesh state the frame
  // polls, her model's state, and whether a call is live.
  // No new pipelines, no assistant machinery: when a store
  // has not answered yet, its line is simply absent rather
  // than invented — and if nothing has answered, the brief
  // says she is still gathering.
  var hour = new Date().getHours();
  var greet = hour < 5 ? "Still up" : hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
  var lines = [];
  if (wireState && wireState.items) {
    var n = 0, c = 0, k = 0;
    wireState.items.forEach(function (it) { if (it.kind === "news") n++; else if (it.kind === "cve") c++; else if (it.kind === "kev") k++; });
    var dead = (wireState.sources || []).filter(function (x) { return !!x.error; }).length;
    lines.push("The wire holds " + n + (n === 1 ? " headline" : " headlines") + ", " + c + " new CVEs and " + k + " KEV additions" + (dead ? " — and " + dead + (dead === 1 ? " feed is" : " feeds are") + " not answering; the News page names " + (dead === 1 ? "it" : "them") : " — every feed answering") + ".");
  }
  if (intelState && intelState.kevTotal !== undefined) {
    lines.push("The Center's catalog holds " + (intelState.kevTotal || 0) + " known-exploited vulnerabilities; " + (intelState.matchedCount || 0) + " matched to you, with " + ((intelState.queue || []).length) + " in the queue.");
  }
  if (ctfState && ctfState.ok !== false) {
    var run = ctfState.running || [], up = ctfState.upcoming || [];
    if (run.length) lines.push(run.length + (run.length === 1 ? " CTF is" : " CTFs are") + " running now — " + run[0].title + (run.length > 1 ? " and " + (run.length - 1) + " more" : "") + ".");
    else if (up.length) lines.push("Next on the CTF board: " + up[0].title + ", starting " + ticLocal(up[0].start) + ".");
  }
  if (meshState) {
    if (meshState.enabled) {
      var pn = (meshState.peers || []).length;
      lines.push("The Mesh is on — " + pn + (pn === 1 ? " machine" : " machines") + " paired with this one.");
    } else {
      lines.push("The Mesh is off — she is answering from this machine alone.");
    }
  }
  if (callState && callState !== "idle") lines.push("You are on a call with her right now — she is " + callState + ".");
  // v0.10.0e (#514): the brief's model line judges by the
  // bridge's effective verdict too — a Mesh-serving seat is
  // here, over the Mesh, not "in command-line mode".
  var _effBrief = engineLive && engineLive.effective && engineLive.effective.state;
  lines.push(llama && llama.status === "running" ? "Her model is up — she is here."
    : _effBrief === "mesh-serving" ? "Her model is up — " + (engineLive.effective.name || "the Mesh") + " is answering for her over the Mesh."
    : _effBrief === "mesh-joining" ? "She is joining the Mesh — her engine is on its way."
    : _effBrief === "mesh-down" ? "Her Mesh lender isn't answering — she can't answer until the road is back."
    : "Her model is not running — she answers in command-line mode until it is back.");
  // v0.4.7e (#243): the Brief as a designed element — her
  // portrait, a caps label, the greeting set as a headline,
  // her first line as the lead and the rest quiet beneath it.
  if (!greetingState && !greetingFetching) loadGreeting();
  var briefHead = greet + ".";
  var briefLines = lines;
  if (greetingState && greetingState.line) {
    briefHead = greetingState.line + ".";
    briefLines = [greetingState.quip].concat(greetingState.brief || [], lines.filter(function (l) { return l.indexOf("The wire holds ") !== 0 && l.indexOf("The Mesh is ") !== 0; }));
  }
  var h = "<div class='card brief-card' id='tic-brief'><div class='brief-head'><img class='presence-av brief-av' src='assets/navi-portrait.jpg' alt='Navi'><div><div class='brief-label'>NAVI'S BRIEF</div><div class='brief-greet'>" + esc(briefHead) + "</div></div></div>";
  if (!briefLines.length) h += "<div class='brief-line brief-lead'>Still gathering \u2014 the wire has not answered yet. The board below fills in as it does.</div>";
  else h += briefLines.map(function (l, li) { return "<div class='brief-line" + (li === 0 ? " brief-lead" : "") + "'>" + esc(l) + "</div>"; }).join("");
  return h + "</div>";
}
function homeSurfaceHtml() {
  // The residents of Home, in order. The board was the first
  // (#213); Navi's Brief is the second (v0.4.1e, #230) and
  // rides ahead of it — her read of the picture first, the
  // rows below. Later residents append here — the surface is
  // a host, so nothing below this line needs to change when
  // Home grows.
  var h = "";
  // v0.4.7e (#242): Needs your eyes rides FIRST — ahead of
  // the Brief — whenever anything is unread; it returns ""
  // when nothing is, so a quiet Home is unchanged.
  h += homeEyesHtml();
  h += homeBriefHtml();
  h += homeDayHtml();
  h += homeBoardHtml();
  return h;
}

// --- Brief v2 (v0.6.2e, #304) -----------------------------------
// The brief is a markdown document; no surface presents the
// markdown. This parser is the page's half of the one grammar
// the bridge composes in: sections, item bullets with their
// leading time and trailing [state · pushed ×N] marks, GAP
// bullets, and "Navi: " bullets folding into the row above.
function briefParseMd(md) {
  var doc = { day: "", sections: [] };
  var cur = null;
  String(md || "").split("\n").forEach(function (raw) {
    var line = raw.replace(/\s+$/, "");
    if (line.indexOf("# ") === 0) { doc.day = line.slice(2).replace("Day brief — ", "").trim(); return; }
    if (line.indexOf("## ") === 0) { cur = { title: line.slice(3).trim(), rows: [] }; doc.sections.push(cur); return; }
    if (line.indexOf("- ") !== 0 || !cur) return;
    var body = line.slice(2).trim();
    if (body.indexOf("Navi: ") === 0) {
      if (cur.rows.length) cur.rows[cur.rows.length - 1].quip = body.slice(6).trim();
      return;
    }
    var row = { text: body, time: "", state: "", count: 0, quip: "", gap: false };
    if (body.indexOf("GAP — ") === 0) { row.gap = true; row.text = body.slice(6).trim(); cur.rows.push(row); return; }
    var tm = /^(\d{1,2}:\d{2})\s—\s/.exec(body);
    if (tm) { row.time = tm[1]; body = body.slice(tm[0].length); row.text = body; }
    var mk = /\s\[([^\]]+)\]\s*$/.exec(body);
    if (mk) {
      row.text = body.slice(0, mk.index).replace(/\s+$/, "");
      mk[1].split(" · ").forEach(function (part) {
        part = part.trim();
        if (part.indexOf("pushed ×") === 0) { var n = parseInt(part.slice(8), 10); if (!isNaN(n)) row.count = n; }
        else if (part) row.state = part;
      });
    }
    cur.rows.push(row);
  });
  return doc;
}
function briefListHtml(md, inChat) {
  var doc = briefParseMd(md);
  if (!doc.sections.length) return "";
  var h = "<div class='brief-list'>";
  doc.sections.forEach(function (sec) {
    h += "<div class='brief-sec'>" + esc(sec.title.toUpperCase()) + "</div>";
    sec.rows.forEach(function (r) {
      h += "<div class='brief-row" + (r.gap ? " gap" : "") + "'>" +
        (r.time ? "<span class='b-time'>" + esc(r.time) + "</span>" : "") +
        "<span>" + esc(r.text) + "</span>" +
        (r.state ? "<span class='b-state'>" + esc(r.state.toUpperCase()) + "</span>" : "") +
        (r.count > 1 && r.state.indexOf("pushed") < 0 ? "<span class='b-count'>PUSHED ×" + r.count + "</span>" : "") + "</div>";
      if (r.quip) h += "<div class='brief-quip'><span class='b-who'>NAVI</span><span>" + esc(r.quip) + "</span></div>";
    });
  });
  return h + "</div>";
}
function isBriefDoc(text) {
  return typeof text === "string" && text.indexOf("# Day brief — ") === 0;
}

// --- Her working day (v0.6.0e, #294/#295/#296) -------------------
// Home's third resident: the day book the bridge holds — the
// brief as a stored record, the standing reminders (fired
// ones first, each with its Acknowledge), the standing
// orders with their last run, and a plain capture line. The
// page is a view; every act goes through the bridge's
// deterministic door and the answer it returns IS the state.
var dayState = null, dayFetching = false, dayMsg = "";
function loadDay() {
  if (dayFetching) return;
  dayFetching = true;
  fetch("/api/day").then(function (r) { return r.json(); }).then(function (j) { dayState = (j && j.day) || j; dayFetching = false; if (view === "Home") render(); }).catch(function () { dayFetching = false; });
}
function dayWhen(ts) { if (!ts) return ""; try { return new Date(ts * 1000).toLocaleString(); } catch (e) { return ""; } }
function dayAct(body) {
  fetch("/api/day", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.day) dayState = j.day;
    dayMsg = (j && (j.reply || j.error)) || "";
    render();
  }).catch(function () { dayMsg = "The bridge did not answer — nothing was recorded."; render(); });
}
function homeDayHtml() {
  if (!dayState && !dayFetching) loadDay();
  var h = "<div class='card' id='tic-day'><div class='brief-label'>HER WORKING DAY</div>";
  if (dayMsg) h += "<div class='brief-line' style='margin-top:6px'>" + esc(dayMsg) + "</div>";
  if (!dayState) return h + "<div class='brief-line brief-lead' style='margin-top:6px'>Gathering her day\u2026</div></div>";
  var d = dayState;
  var brief = d.brief;
  if (brief && (brief.md || brief.text)) {
    // v0.6.2e (#304): the card draws the list from the stored
    // document — never the markdown itself as the face.
    h += "<div style='margin-top:8px'><b>Today's brief</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(brief.day || "") + "</span></div>";
    h += briefListHtml(brief.md || brief.text, false);
  } else if (brief && brief.lines && brief.lines.length) {
    h += "<div style='margin-top:8px'><b>Today's brief</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(brief.day || "") + "</span></div>";
    brief.lines.forEach(function (line) { h += "<div class='brief-line'>" + esc(line) + "</div>"; });
  } else {
    h += "<div class='brief-line' style='margin-top:6px'>No brief composed yet today.</div>";
  }
  h += "<div class='row' style='margin-top:8px'><button type='button' class='ghost' data-day-brief='1' style='min-height:44px'>Compose the brief</button></div>";
  var fired = (d.reminders || []).filter(function (r) { return r.state === "fired"; });
  var standing = (d.reminders || []).filter(function (r) { return r.state === "standing"; });
  if (fired.length || standing.length) {
    h += "<div style='margin-top:10px'><b>Reminders</b></div>";
    fired.forEach(function (r) {
      h += "<div class='eyes-row'><div class='eyes-main'><b>" + esc(r.text || "") + "</b><div class='eyes-body'>Due " + esc(dayWhen(r.dueAt)) + " \u2014 it fired and waits for your word." + ((r.deferrals || 0) > 1 ? " Pushed \u00d7" + r.deferrals + "." : "") + "</div></div><button type='button' class='ghost' data-day-postpone='" + esc(r.id) + "' style='min-height:44px'>Push to tomorrow</button><button type='button' class='ghost' data-day-ack='" + esc(r.id) + "' style='min-height:44px'>Acknowledge</button></div>";
    });
    standing.forEach(function (r) {
      h += "<div class='brief-line'>" + esc(r.text || "") + " <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(dayWhen(r.dueAt)) + "</span></div>";
    });
  }
  if ((d.orders || []).length) {
    h += "<div style='margin-top:10px'><b>Standing orders</b></div>";
    d.orders.forEach(function (o) {
      var last = (o.executions && o.executions.length) ? o.executions[o.executions.length - 1] : null;
      h += "<div class='eyes-row'><div class='eyes-main'><b>" + esc(o.text || "") + "</b><div class='eyes-body'>" + esc(o.verb || "") + " \u00b7 " + esc(o.trigger ? (o.trigger.kind === "daily" ? "daily " + dayWhen(o.trigger.at) : o.trigger.kind) : "") + (last ? " \u00b7 last: " + esc(last.outcome || "") : "") + "</div></div><button type='button' class='ghost' data-day-revoke='" + esc(o.id) + "' style='min-height:44px'>Revoke</button></div>";
    });
  }
  h += "<div class='row' style='margin-top:10px'><input id='day-cap-text' type='text' placeholder='Note something for her day\u2026' style='flex:1;min-height:44px'><button type='button' class='act' data-day-capture='1' style='min-height:44px'>Keep it</button></div>";
  h += "<div class='eyes-body' style='margin-top:6px'>Kept in her day book \u2014 the same book every seat reads. Ask her in chat to recall it, or to remind you.</div>";
  return h + "</div>";
}
function wireDay() {
  document.querySelectorAll("[data-day-ack]").forEach(function (b) { b.onclick = function () { dayAct({ action: "ack", id: b.getAttribute("data-day-ack") }); }; });
  document.querySelectorAll("[data-day-postpone]").forEach(function (b) { b.onclick = function () { dayAct({ action: "postpone", id: b.getAttribute("data-day-postpone"), when: "tomorrow" }); }; });
  document.querySelectorAll("[data-day-revoke]").forEach(function (b) { b.onclick = function () { dayAct({ action: "revoke", id: b.getAttribute("data-day-revoke") }); }; });
  document.querySelectorAll("[data-day-brief]").forEach(function (b) { b.onclick = function () { dayAct({ action: "brief" }); }; });
  document.querySelectorAll("[data-day-capture]").forEach(function (b) { b.onclick = function () { var inp = document.getElementById("day-cap-text"); var t = inp ? inp.value : ""; if (t && t.trim()) dayAct({ action: "capture", text: t }); }; });
}


function homeBoardHtml() {
  // The board (#213): the Situation strip and the four glance
  // cards — the fusion of Build 3, kept whole. The glance
  // cards' Open buttons are the doors to the family views.
  if (!wireState && !wireFetching) refreshWire();
  if (!intelState && !intelFetching) refreshIntel();
  // v0.4.7e (#243): the Situation strip becomes glanceable
  // tiles — a figure over a caps micro-label — built ONLY
  // from data this page already holds (the Center's counts,
  // the wire's counts and feed health, the Mesh state the
  // frame polls). The two prose paragraphs go; the wire's
  // staleness sentence stays as one quiet stamp line.
  var tiles = [];
  function sitTile(fig, label, figStyle) { tiles.push("<div class='sit-tile'><div class='sit-fig'" + (figStyle ? " style='" + figStyle + "'" : "") + ">" + fig + "</div><div class='sit-label'>" + label + "</div></div>"); }
  if (intelState) {
    sitTile(esc(intelState.kevTotal || 0), "KEV catalog");
    sitTile(esc(intelState.matchedCount || 0), "Matched to you", (intelState.matchedCount || 0) > 0 ? "color:var(--cy)" : "");
    sitTile(esc((intelState.queue || []).length), "In the queue");
  }
  if (wireState && wireState.items) {
    var wn = 0, wc = 0, wk = 0;
    wireState.items.forEach(function (it) { if (it.kind === "news") wn++; else if (it.kind === "cve") wc++; else if (it.kind === "kev") wk++; });
    sitTile(wn, "Headlines");
    sitTile(wc, "New CVEs");
    sitTile(wk, "KEV additions");
    var srcs = wireState.sources || [];
    var down = srcs.filter(function (x) { return !!x.error; }).length;
    sitTile((srcs.length - down) + "/" + srcs.length, "Feeds answering", down > 0 ? "color:var(--red)" : "");
  }
  if (meshState) {
    var pn2 = (meshState.peers || []).length;
    sitTile(meshState.enabled ? "On" : "Off", "Mesh \u00b7 " + pn2 + (pn2 === 1 ? " peer" : " peers"));
  }
  var h = "<div class='card' id='tic-home'><div class='sit-label sit-head'>SITUATION</div>";
  if (tiles.length) h += "<div class='sit-grid'>" + tiles.join("") + "</div>";
  else h += "<div class='sit-stamp'>Gathering the picture\u2026</div>";
  if (wireState && wireState.staleness) h += "<div class='sit-stamp mono'>" + esc(wireState.staleness) + "</div>";
  h += "</div>";
  h += ticDashboardHtml();
  return h;
}
