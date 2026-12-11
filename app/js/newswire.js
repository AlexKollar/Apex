"use strict";
// newswire.js: The Wire page: pills, the threat-intel dashboard, feeds, tabs,
// search, the case shelf and the reader.

var wirePillsOpen = true;
try { wirePillsOpen = localStorage.getItem("navi.wirePills") !== "closed"; } catch (e) {}
function wirePillsHtml() {
  // Feed health (Build 3, #210): the source pills live in a
  // collapsible field. Collapsed, they cost one slim row that
  // still NAMES the count of feeds not answering; expanded,
  // the full pill set with each failure's own sentence. The
  // state persists per operator (this browser's storage, the
  // same place the chat latch persists).
  var s = wireState;
  if (!s) return "";
  var srcs = s.sources || [];
  var dead = srcs.filter(function (x) { return !!x.error; }).length;
  var h = "<div class='card' style='margin-top:12px'><button class='ghost' id='wire-pills-toggle' aria-expanded='" + (wirePillsOpen ? "true" : "false") + "' aria-label='Toggle the feed health pills' style='min-height:44px;width:100%;text-align:left'><b>Feed health</b> \u00b7 " + srcs.length + " sources" + (dead ? " \u00b7 <span style='color:var(--red)'>" + dead + " not answering</span>" : " \u00b7 all answering") + "<span style='float:right'>" + (wirePillsOpen ? "\u25be" : "\u25b8") + "</span></button>";
  h += "<div class='wire-pills-body'" + (wirePillsOpen ? "" : " style='display:none'") + ">";
  h += "<div class='tic-fresh' style='margin-top:8px'>";
  srcs.forEach(function (src) {
    h += "<span class='tic-chip'><span style='color:" + (src.error ? "var(--red)" : "#34d399") + "'>\u25cf</span>&nbsp;" + esc(src.label) + (src.custom ? " (yours)" : "") + " \u00b7 " + (src.error ? "not answering" : ticFresh(src.lastOk)) + "</span>";
  });
  h += "</div>";
  srcs.forEach(function (src) { if (src.error) h += "<p style='color:var(--red);font-size:12px;margin-top:6px'>" + esc(src.error) + "</p>"; });
  h += "</div></div>";
  return h;
}
function ticDashboardHtml() {
  var h = "<div style='display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px'>";
  // -- Top news (the wire)
  h += "<div class='card'><h3 style='margin-top:0'>Top news</h3>";
  if (!wireState) { if (!wireFetching) refreshWire(); h += "<p style='color:var(--dim)'>Gathering the wire…</p>"; }
  else if (wireState.ok === false) h += "<p style='color:var(--red)'>" + esc(wireState.error || "The wire is unavailable.") + "</p>";
  else {
    h += "<p class='mono' style='font-size:11px;color:var(--dim)'>" + esc(wireState.staleness || "") + "</p>";
    var news = (wireState.items || []).filter(function (it) { return it.kind === "news"; }).slice(0, 4);
    if (!news.length) h += "<p style='color:var(--dim)'>No headlines yet — the first fetch brings them.</p>";
    news.forEach(function (it) { h += "<div style='margin-top:6px'><button class='ghost' data-wire-read='" + esc(encodeURIComponent(it.link)) + "' style='text-align:left;min-height:40px'>" + esc(it.title) + "</button><div class='mono' style='font-size:11px;color:var(--dim)'>" + esc(it.sourceLabel || "") + (it.published ? " · " + esc(ticLocal(it.published)) : "") + "</div></div>"; });
  }
  h += "<div class='row' style='margin-top:10px'><button class='act' data-tic-go='news' style='min-height:40px'>Open the wire</button></div></div>";
  // -- Newest CVEs (the Center)
  h += "<div class='card'><h3 style='margin-top:0'>Newest CVEs</h3>";
  if (!intelState) { if (!intelFetching) refreshIntel(); h += "<p style='color:var(--dim)'>Gathering the picture…</p>"; }
  else if (intelState.ok === false) h += "<p style='color:var(--red)'>" + esc(intelState.error || "The Center is unavailable.") + "</p>";
  else {
    h += "<p class='mono' style='font-size:11px;color:var(--dim)'>" + esc(intelState.kevTotal || 0) + " known-exploited · " + esc(intelState.matchedCount || 0) + " matched to you</p>";
    var q = (intelState.queue || []).slice(0, 4);
    if (!q.length) h += "<p style='color:var(--dim)'>The queue is empty — pull from the CVEs tab, or let the cadence work.</p>";
    q.forEach(function (it) { h += "<div style='margin-top:6px'><b style='color:" + caseSevColor(intelSev(it.cvss)) + "'>" + esc(it.id) + "</b> <span style='font-size:13px'>" + esc(it.title || "") + "</span></div>"; });
  }
  h += "<div class='row' style='margin-top:10px'><button class='act' data-tic-go='center' style='min-height:40px'>Open the Center</button></div></div>";
  // -- Next CTFs (the board)
  h += "<div class='card'><h3 style='margin-top:0'>Next CTFs</h3>";
  if (!ctfState) { if (!ctfFetching) refreshCtf(); h += "<p style='color:var(--dim)'>Gathering the board…</p>"; }
  else if (ctfState.ok === false) h += "<p style='color:var(--red)'>" + esc(ctfState.error || "The board is unavailable.") + "</p>";
  else {
    h += "<p class='mono' style='font-size:11px;color:var(--dim)'>" + esc(ctfState.staleness || "") + "</p>";
    var evs = (ctfState.running || []).concat(ctfState.upcoming || []).slice(0, 3);
    if (!evs.length) h += "<p style='color:var(--dim)'>Nothing on the board in the window.</p>";
    evs.forEach(function (e, i) { h += "<div style='margin-top:6px'><button type='button' class='ghost tic-ev-read' data-ctf-read='" + i + "' aria-label='Read this event in the reader' style='text-align:left;min-height:40px'><b>" + esc(e.title) + "</b></button><div class='mono' style='font-size:11px;color:var(--dim)'>" + (e.start * 1000 <= Date.now() ? "running now · ends " + esc(ticLocal(e.finish)) : "starts " + esc(ticLocal(e.start))) + " · " + esc(e.format || "") + "</div></div>"; });
  }
  h += "<div class='row' style='margin-top:10px'><button class='act' data-tic-go='ctfs' style='min-height:40px'>Open the board</button></div></div>";
  // -- Bounties
  h += "<div class='card'><h3 style='margin-top:0'>Bounties</h3>";
  if (!bountyState) { if (!bountyFetching) refreshBounties(); h += "<p style='color:var(--dim)'>Gathering the programs…</p>"; }
  else if (bountyState.ok === false) h += "<p style='color:var(--red)'>" + esc(bountyState.error || "The bounty board is unavailable.") + "</p>";
  else {
    h += "<p class='mono' style='font-size:11px;color:var(--dim)'>" + esc(bountyState.staleness || "") + "</p>";
    h += "<p style='font-size:13px'>" + esc((bountyState.programs || []).length) + " public programs · " + esc(bountyState.payingCount || 0) + " bounty-paying (ProjectDiscovery Chaos).</p>";
    (bountyState.programs || []).filter(function (p) { return p.isNew; }).slice(0, 3).forEach(function (p) { h += "<div style='margin-top:4px'><span class='mono' style='font-size:11px;color:#34d399'>NEW</span> <b>" + esc(p.name) + "</b> <span style='color:var(--dim);font-size:12px'>" + esc(p.platform || "") + "</span></div>"; });
  }
  h += "<div class='row' style='margin-top:10px'><button class='act' data-tic-go='bounties' style='min-height:40px'>Open the bounties</button></div></div>";
  return h + "</div>";
}
function wireItemCardHtml(it, tab, idx, hit) {
  var h = "<div class='card' style='margin-top:10px'>";
  if (it.kind === "kev") h += "<span class='mono' style='font-size:11px;color:var(--red)'>KEV ADDITION</span> ";
  else if (it.kind === "cve") h += "<span class='mono' style='font-size:11px;color:var(--am)'>NEW CVE</span> ";
  if (it.developing) h += "<span class='mono' style='font-size:11px;color:#34d399'>DEVELOPING</span> ";
  h += "<button class='ghost' data-wire-read='" + esc(encodeURIComponent(it.link)) + "' style='text-align:left;font-size:15px;min-height:40px'><b>" + (hit ? wireMarkTitle(it.title, hit) : esc(it.title)) + "</b></button>";
  h += "<div class='mono' style='font-size:11px;color:var(--dim)'>" + esc(it.sourceLabel || "") + (it.published ? " \u00b7 " + esc(ticLocal(it.published)) : "") + "</div>";
  if (hit) h += "<div class='mono' style='font-size:11px;color:var(--am)'>Matched: " + hit.map(function (t) { return t[0] === t[1] ? esc(t[0]) : esc(t[0]) + " \u2192 " + esc(t[1]); }).join(" \u00b7 ") + "</div>";
  if (it.excerpt) h += "<p style='font-size:13px;margin-top:6px'>" + esc(it.excerpt) + "</p>";
  if (tab) h += "<div class='row' style='margin-top:8px'><button class='ghost' data-wire-pull='" + tab + ":" + idx + "' aria-label='Pull this card into a case as reference' style='min-height:36px;padding:4px 12px;font-size:12px'>Pull into a case</button>"
    + "<button class='ghost' data-wire-start-case='" + esc(encodeURIComponent(it.link || "")) + "' aria-label='Start a case from this story' style='min-height:36px;padding:4px 12px;font-size:12px'>Start a case</button></div>";
  return h + "</div>";
}
function wireStartCase(link) {
  // v0.6.6e (#330): one act — the case is born from this
  // story: article shelved whole, a cited lead per CVE it
  // names, related coverage shelved, her briefing opening
  // the case chat with her recommended tasks staged as
  // proposals. The message names the bridge's accounting.
  if (!link) return;
  wirePullMsg = "Starting the case\u2026";
  render();
  fetch("/api/wire/start-case", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link: link }) }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok && j.birth) {
      var b = j.birth;
      wirePullMsg = "Case started \u2014 \u201c" + (b.name || b.slug) + "\u201d: " + (b.leads || []).length + " cited lead" + ((b.leads || []).length === 1 ? "" : "s") + " filed, " + (b.related || []).length + " related stor" + ((b.related || []).length === 1 ? "y" : "ies") + " shelved, " + (b.staged || []).length + " task" + ((b.staged || []).length === 1 ? "" : "s") + " staged as proposals. Her briefing opens its case chat." + ((b.gaps && b.gaps.length) ? " Gaps: " + b.gaps.join(" ") : "");
      hydrateChatsFromServer();
    } else {
      wirePullMsg = "The case was not started \u2014 " + ((j && j.error) || "the bridge could not birth it.");
    }
    render();
  }).catch(function () { wirePullMsg = "The case was not started \u2014 the bridge did not answer."; render(); });
}
var wireFeedMsg = "";
function wireFeedsCardHtml(s) {
  // Your feeds (Build 3, #210): the operator's own RSS/Atom
  // sources. Validated by the bridge at add time — a bad feed
  // is refused BY NAME and never saved; a saved feed that
  // later fails names its failure on its pill in Feed health.
  // Feeds live in this install's config and do NOT ride Sync.
  var feeds = s.feeds || [];
  var h = "<div class='card' style='margin-top:12px'><b>Your feeds</b>";
  h += "<p style='font-size:13px;color:var(--dim);margin-top:4px'>Add any RSS or Atom feed and its stories flow into the News tab, badged with the name you give it, on the wire's normal cadence. A feed is checked before it is saved: unreachable, unparseable, or not-a-feed are refused by name. Feeds are per-install — they do not ride Sync.</p>";
  if (wireFeedMsg) h += "<p style='font-size:13px'>" + esc(wireFeedMsg) + "</p>";
  if (feeds.length) {
    feeds.forEach(function (f) {
      h += "<div style='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px'><span><b>" + esc(f.name) + "</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(f.url) + "</span></span><button class='ghost' data-wire-feed-remove='" + esc(f.id) + "' style='min-height:40px;padding:4px 10px'>Remove</button></div>";
    });
  } else {
    h += "<p style='color:var(--dim);font-size:13px'>None yet — the curated sources above are the wire's own.</p>";
  }
  h += "<div class='row' style='margin-top:8px;gap:8px;flex-wrap:wrap'><input id='wire-feed-name' type='text' placeholder='Feed name — e.g. My Lab Blog' aria-label='Name for the new feed' style='min-height:44px;flex:1 1 160px'><input id='wire-feed-url' type='url' placeholder='https://example.org/feed.xml' aria-label='URL of the new feed' style='min-height:44px;flex:2 1 240px'><button class='act' id='wire-feed-add' style='min-height:44px'>Add feed</button></div>";
  return h + "</div>";
}
function wireTabsHtml() {
  // The Wire's tab bar (v0.4.1e, #230): the four families as
  // PAGES inside The Wire — News, CVEs, KEVs, CTFs — one tap
  // apart at the top of every family page, each tab carrying
  // its family's count from the stores the page already
  // holds. The selected tab is intelTab, persisted across
  // reloads by setIntelTab, so the tab you left is the tab
  // you return to. The Center and Bounties are not wire
  // families — they keep their own doors (Home's cards, the
  // nav) and no tab here pretends otherwise.
  var counts = { news: 0, cve: 0, kev: 0, ctfs: 0, pulses: 0 };
  if (pulseState && pulseState.watches) counts.pulses = pulseState.watches.length;
  if (wireState && wireState.items) wireState.items.forEach(function (it) { if (counts[it.kind] !== undefined) counts[it.kind]++; });
  if (ctfState) counts.ctfs = (ctfState.running || []).length + (ctfState.upcoming || []).length;
  var tabs = [["news", "News"], ["cve", "CVEs"], ["kev", "KEVs"], ["ctfs", "CTFs"], ["pulses", "Pulses"]];
  var h = "<div class='wiretabs' role='tablist' aria-label='The Wire — families'>";
  tabs.forEach(function (t) {
    var cur = intelTab === t[0];
    h += "<button type='button' role='tab' aria-selected='" + (cur ? "true" : "false") + "' class='" + (cur ? "act" : "ghost") + "' data-tic-go='" + t[0] + "' aria-label='The Wire — " + t[1] + "'>" + t[1] + " <span class='wt-count'>" + counts[t[0]] + "</span></button>";
  });
  return h + "</div>";
}
// ---------- Wire tab search + pull into a case (v0.5.10e, #283) ----------
// Every Wire tab carries its own search bar, searching its
// own corpus: fuzzy — token-based, typo-tolerant, relevance-
// ranked — with the match visible on the card (the matched
// words lit in the title, the matched terms named under it).
// Clearing the search restores the tab's standing order.
// Every card also carries Pull into a case: the card lands on
// a case chat's REFERENCE SHELF (bridge-side, /api/cases/
// shelf) — reference, not a finding; the case file is never
// touched by a pull.
var wireTabSearch = { news: "", cve: "", kev: "", ctfs: "" };
var wireTabLists = { news: [], cve: [], kev: [], ctfs: [] };
var wirePullPick = null, wirePullMsg = "";
var WIRE_TAB_LABELS = { news: "News", cve: "CVEs", kev: "KEVs", ctfs: "CTFs" };
function wireLev(a, b) {
  var m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  var prev = [], cur = [], i, j;
  for (j = 0; j <= n; j++) prev[j] = j;
  for (i = 1; i <= m; i++) {
    cur[0] = i;
    for (j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    var t = prev; prev = cur; cur = t;
  }
  return prev[n];
}
function wireFuzzyRank(query, rows) {
  // rows: [{title, body}] in standing order. Returns null when
  // no search is active; else the matching rows ranked —
  // [{i, score, terms:[[queryToken, matchedWord], …]}] — a row
  // matches only when EVERY query token finds a home in it.
  var qtoks = String(query || "").toLowerCase().split(/[^a-z0-9._-]+/).filter(Boolean);
  if (!qtoks.length) return null;
  var out = [];
  rows.forEach(function (row, idx) {
    var titleWords = String(row.title || "").toLowerCase().split(/[^a-z0-9._-]+/).filter(Boolean);
    var bodyWords = String(row.body || "").toLowerCase().split(/[^a-z0-9._-]+/).filter(Boolean);
    var score = 0, terms = [], all = true;
    qtoks.forEach(function (qt) {
      var best = 0, bw = "";
      function consider(w, base) {
        var s = 0;
        if (w === qt) s = base + 3;
        else if (qt.length >= 3 && w.indexOf(qt) === 0) s = base + 2;
        else if (w.indexOf(qt) !== -1) s = base + 1;
        else if (qt.length >= 4 && wireLev(qt, w) <= (qt.length >= 8 ? 2 : 1)) s = base + 2;
        if (s > best) { best = s; bw = w; }
      }
      titleWords.forEach(function (w) { consider(w, 3); });
      if (!best) bodyWords.forEach(function (w) { consider(w, 0); });
      if (!best) all = false; else { score += best; terms.push([qt, bw]); }
    });
    if (all) out.push({ i: idx, score: score, terms: terms });
  });
  out.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
  return out;
}
function wireMarkTitle(title, terms) {
  if (!terms || !terms.length) return esc(title);
  var hitWords = {};
  terms.forEach(function (t) { hitWords[t[1]] = 1; });
  return String(title).split(/(\s+)/).map(function (piece) {
    var w = piece.toLowerCase().replace(/[^a-z0-9._-]/g, "");
    if (w && hitWords[w]) return "<mark class='wire-hit'>" + esc(piece) + "</mark>";
    return esc(piece);
  }).join("");
}
function wireSearchBarHtml(tab) {
  var q = wireTabSearch[tab] || "";
  var h = "<div class='card wiresearch' style='margin-top:12px'><div class='row' style='gap:8px;flex-wrap:wrap;align-items:center'>"
    + "<input id='wire-search-" + tab + "' data-wire-search='" + tab + "' type='search' value='" + esc(q) + "' placeholder='Search " + WIRE_TAB_LABELS[tab] + " \u2014 fuzzy; typos forgiven' aria-label='Search the " + WIRE_TAB_LABELS[tab] + " tab' style='flex:1 1 220px'>"
    + "<button class='ghost' id='wire-search-clear-" + tab + "' data-wire-search-clear='" + tab + "' aria-label='Clear the " + WIRE_TAB_LABELS[tab] + " search' style='min-height:44px" + (q ? "" : ";display:none") + "'>Clear</button></div>"
    + "<p style='font-size:12px;color:var(--dim);margin-top:6px'>Searches this tab only. Clearing brings the standing order back.</p></div>";
  return h;
}
function wireResultsHtml(tab) {
  return tab === "ctfs" ? wireCtfCardsHtml() : wireWireCardsHtml(tab);
}
function wireWireCardsHtml(tab) {
  var items = (wireState.items || []).filter(function (it) { return it.kind === tab; }).slice(0, 60);
  wireTabLists[tab] = items.map(function (it) {
    return { tab: tab, title: it.title || "", link: it.link || "", source: it.sourceLabel || "",
             text: (it.title || "") + "\n" + (it.sourceLabel || "") + (it.published ? " \u00b7 " + ticLocal(it.published) : "") + "\n\n" + (it.excerpt || "") };
  });
  var ranked = wireFuzzyRank(wireTabSearch[tab], wireTabLists[tab].map(function (c) { return { title: c.title, body: c.text }; }));
  var h = "";
  if (ranked) {
    h += "<p class='mono' style='font-size:12px;color:var(--dim);margin-top:10px'>" + ranked.length + " of " + items.length + " cards match \u201c" + esc(wireTabSearch[tab]) + "\u201d \u2014 closest first.</p>";
    if (!ranked.length) h += "<div class='card' style='margin-top:10px'><p style='color:var(--dim)'>No card on this tab answers to that \u2014 the absence is this tab's own: nothing here matches, however loosely. Try fewer or different words.</p></div>";
    ranked.forEach(function (r) { h += wireItemCardHtml(items[r.i], tab, r.i, r.terms); });
    return h;
  }
  if (!items.length) {
    return h + "<div class='card' style='margin-top:12px'><p style='color:var(--dim)'>" + (tab === "news"
      ? "No news on the wire yet \u2014 the first fetch brings the headlines. A feed that does not answer is named in Feed health above, never silently missing."
      : "Nothing in this family on the wire right now.") + "</p></div>";
  }
  items.forEach(function (it, i) { h += wireItemCardHtml(it, tab, i, null); });
  return h;
}
function ctfCardText(e) {
  var paras = [(e.format || "Format unlisted") + " \u00b7 " + (e.onsite ? "On-site \u2014 " + (e.location || "place unlisted") : "Online") + (e.weight ? " \u00b7 weight " + e.weight : "") + (e.restrictions ? " \u00b7 " + e.restrictions : ""),
               ticLocal(e.start) + " \u2192 " + ticLocal(e.finish) + " (your timezone)"];
  if (e.organizers && e.organizers.length) paras.push("Run by " + e.organizers.join(", ") + ".");
  if (e.description) paras.push(e.description);
  if (e.prizes) paras.push("Prizes: " + e.prizes);
  return (e.title || "") + "\n" + paras.join("\n");
}
function wireCtfCardsHtml() {
  var s = ctfState;
  var running = s.running || [], upcoming = (s.upcoming || []).slice(0, 30);
  var all = running.concat(upcoming);
  wireTabLists.ctfs = all.map(function (e) {
    return { tab: "ctfs", title: e.title || "", link: e.ctftimeUrl || e.url || "", source: "CTFtime", text: ctfCardText(e) };
  });
  var ranked = wireFuzzyRank(wireTabSearch.ctfs, wireTabLists.ctfs.map(function (c) { return { title: c.title, body: c.text }; }));
  var h = "";
  if (ranked) {
    h += "<p class='mono' style='font-size:12px;color:var(--dim);margin-top:10px'>" + ranked.length + " of " + all.length + " events match \u201c" + esc(wireTabSearch.ctfs) + "\u201d \u2014 closest first.</p>";
    if (!ranked.length) h += "<div class='card' style='margin-top:10px'><p style='color:var(--dim)'>No event on the board answers to that. Try fewer or different words.</p></div>";
    ranked.forEach(function (r) { h += ctfEventHtml(all[r.i], r.i, r.terms); });
    return h;
  }
  h += "<h3>Running now</h3>";
  if (!running.length) h += "<div class='card'><p style='color:var(--dim)'>Nothing is running right now.</p></div>";
  running.forEach(function (e, i) { h += ctfEventHtml(e, i, null); });
  h += "<h3>Upcoming</h3>";
  if (!upcoming.length) h += "<div class='card'><p style='color:var(--dim)'>Nothing upcoming in the window the board carries.</p></div>";
  upcoming.forEach(function (e, i) { h += ctfEventHtml(e, running.length + i, null); });
  return h;
}
function wirePullPickerHtml() {
  var c = wirePullPick;
  var h = "<div id='wire-pull-shade'></div>";
  h += "<div id='wire-pull-picker' role='dialog' aria-modal='true' aria-label='Pull this card into a case'>";
  h += "<div class='mono' style='font-size:11px;color:var(--dim)'>PULL INTO A CASE \u2014 AS REFERENCE</div>";
  h += "<h3 style='margin:6px 0'>" + esc(c.title) + "</h3>";
  h += "<div class='mono' style='font-size:11px;color:var(--dim)'>" + esc(WIRE_TAB_LABELS[c.tab] || c.tab) + " \u00b7 " + esc(c.source || "") + "</div>";
  h += "<p style='font-size:13px;margin-top:8px'>The card lands on the case chat's <b>reference shelf</b> \u2014 its full text, link and provenance \u2014 for Navi to pull from as she works the case. It is <b>not a finding</b>: the case file is untouched, and filing stays a separate act.</p>";
  if (!casesState) h += "<p style='color:var(--dim);font-size:13px'>Gathering your cases\u2026</p>";
  else if (!casesState.length) h += "<p style='color:var(--dim);font-size:13px'>No cases yet \u2014 a card needs a case to land in. Start one in Case Files first.</p>";
  else {
    h += "<div style='display:flex;flex-direction:column;gap:6px;margin-top:10px'>";
    casesState.forEach(function (cs) {
      h += "<button class='ghost' data-wire-pull-case='" + esc(cs.slug) + "' style='min-height:44px;text-align:left'><b>" + esc(cs.name || cs.slug) + "</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(cs.slug) + "</span></button>";
    });
    h += "</div>";
  }
  h += "<div class='row' style='margin-top:12px'><button class='ghost' id='wire-pull-cancel' style='min-height:40px'>Cancel</button></div>";
  return h + "</div>";
}
function wireDoPull(slug) {
  var card = wirePullPick;
  if (!card || !slug) return;
  var name = slug;
  (casesState || []).forEach(function (c) { if (c.slug === slug) name = c.name || slug; });
  casePost("/api/cases/shelf", { case: slug, act: "add", card: { tab: card.tab, title: card.title, link: card.link, source: card.source, text: card.text } }, function (j) {
    wirePullPick = null;
    if (j && j.ok) {
      wirePullMsg = j.note === "duplicate"
        ? "\u201c" + card.title + "\u201d is already on \u201c" + name + "\u201d's reference shelf \u2014 as " + ((j.ref && j.ref.id) || "") + ". No second copy was made."
        : "Pulled onto \u201c" + name + "\u201d's reference shelf as " + ((j.ref && j.ref.id) || "") + " \u2014 reference, not a finding. It stands in the case's chat, and Navi can read it there.";
      hydrateChatsFromServer();
    } else {
      wirePullMsg = "The pull did not land \u2014 " + ((j && j.error) || "the bridge could not shelf it.");
    }
    render();
  });
}
var shelfClosed = {};
try { shelfClosed = JSON.parse(localStorage.getItem("navi.shelfClosed") || "{}") || {}; } catch (e) { shelfClosed = {}; }
function shelfIsClosed(slug) { return !!(slug && shelfClosed[slug]); }
function shelfToggle(slug) {
  if (!slug) return;
  if (shelfClosed[slug]) delete shelfClosed[slug]; else shelfClosed[slug] = true;
  try { localStorage.setItem("navi.shelfClosed", JSON.stringify(shelfClosed)); } catch (e) {}
  render();
}
function caseShelfHtml(ac) {
  // The reference shelf, standing at the head of the case's
  // room — labeled as what it is, distinct from messages and
  // from findings: reference, not findings. Removal is
  // shelf-local and says so.
  // v0.6.7e (#333): the shelf COLLAPSES. Its header row is a
  // real button — tap it and the shelf folds to the header
  // alone; tap again and it stands back up. The state is
  // remembered PER CASE in this seat's view state
  // (localStorage navi.shelfClosed — view state only, never
  // written into the case file), so it survives reload and
  // one case's fold never folds another's. Collapsing is a
  // view act only: the items, their Remove buttons and
  // Navi's reading of the shelf are exactly as they were,
  // and nothing is removed or filed by folding.
  if (!ac || !ac.case || !ac.shelf || !ac.shelf.length) return "";
  var closed = shelfIsClosed(ac.case);
  var h = "<div class='card shelf-card' style='margin-top:10px'>"
    + "<button type='button' class='ghost shelf-toggle' data-shelf-toggle='" + esc(ac.case) + "' aria-expanded='" + (closed ? "false" : "true") + "' aria-label='Toggle this case's reference shelf' style='min-height:44px;width:100%;text-align:left'>"
    + "<span class='mono' style='font-size:12px'><b>REFERENCE SHELF</b> <span style='color:var(--dim)'>pulled from the Wire \u00b7 reference, not case findings \u00b7 " + ac.shelf.length + (ac.shelf.length === 1 ? " item" : " items") + "</span></span>"
    + "<span style='float:right' aria-hidden='true'>" + (closed ? "\u25b8" : "\u25be") + "</span></button>";
  if (closed) return h + "</div>";
  ac.shelf.forEach(function (r) {
    h += "<div style='display:flex;gap:8px;align-items:flex-start;margin-top:8px'><div style='flex:1;min-width:0'><span class='mono' style='font-size:11px;color:var(--am)'>" + esc(r.id) + "</span> "
      + (r.link ? "<a href='" + esc(r.link) + "' target='_blank' rel='noopener' style='color:var(--cy)'>" + esc(r.title) + "</a>" : "<b>" + esc(r.title) + "</b>")
      + "<div class='mono' style='font-size:11px;color:var(--dim)'>" + esc(WIRE_TAB_LABELS[r.tab] || r.tab || "") + (r.source ? " \u00b7 " + esc(r.source) : "") + " \u00b7 pulled by " + (r.pulledBy === "navi" ? "Navi" : "you") + (r.pulledAt ? " \u00b7 " + esc(new Date(r.pulledAt * 1000).toLocaleString()) : "") + "</div></div>"
      + "<button class='ghost' data-shelf-remove='" + esc(r.id) + "' data-shelf-case='" + esc(ac.case) + "' aria-label='Remove reference " + esc(r.id) + " from this case's shelf' style='min-height:36px;padding:4px 10px;font-size:12px'>Remove</button></div>";
  });
  h += "<div style='font-size:12px;color:var(--dim);margin-top:8px'>Navi reads these in this room \u2014 name one (\u201cuse reference R1\u201d) or ask her to pull it into a reply. Removing one touches only this shelf.</div>";
  return h + "</div>";
}
function refPullsHtml(m) {
  // The receipt for her shelf pulls — built from the bridge's
  // record of what was actually placed before her.
  if (!m.refPulls || !m.refPulls.length) return "";
  return m.refPulls.map(function (p) {
    return "<div class='card' style='margin-top:8px;padding:8px 10px'><div class='mono' style='font-size:12px'><b>Read from the shelf</b> <span style='color:var(--dim)'>her pull, receipted by the bridge</span></div>"
      + "<div style='font-size:13px;margin-top:2px'><span class='mono' style='font-size:11px;color:var(--am)'>" + esc(p.id) + "</span> \u201c" + esc(p.title) + "\u201d \u2014 cited as reference above</div></div>";
  }).join("");
}
function wireTabHtml() {
  var h = "";
  if (wireMsg) h += "<p style='font-size:13px'>" + esc(wireMsg) + "</p>";
  if (!wireState) { if (!wireFetching) refreshWire(); return h + "<div class='card'>Gathering the wire\u2026</div>"; }
  var s = wireState;
  if (s.ok === false) return h + "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(s.error || "The wire is unavailable.") + "</div>";
  // Feed health lives here now (Build 4, #213): the pill field
  // came off Home and sits at the top of the News view \u2014 its
  // collapsed slim-row form, per-operator persisted state, and
  // house motion carried over unchanged.
  h += wirePillsHtml();
  h += "<div class='card' style='margin-top:12px'><div style='display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between'><b>News — the wire</b><button class='act' id='wire-pull' style='min-height:40px'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Fetching\u2026" : "Fetch now") + "</button></div>";
  h += "<p style='font-size:13px;margin-top:6px'>" + esc(s.staleness || "") + "</p>";
  h += "<p style='font-size:12px;color:var(--dim)'>News only on this lane — the wire's CVE items live on the CVE tab, its KEV additions on the KEV tab, and feed health lives in the field at the top of this page.</p>";
  h += "<div class='row' style='margin-top:8px;gap:14px;align-items:center;flex-wrap:wrap'><label style='display:flex;gap:8px;align-items:center;min-height:40px'><input type='checkbox' id='wire-enabled'" + (s.enabled ? " checked" : "") + "> Wire enabled</label>";
  h += "<label style='font-size:12px;color:var(--dim)'>Fetch every <select id='wire-interval' style='min-height:40px'>" + [15, 30, 60, 120].map(function (n) { return "<option value='" + n + "'" + (Number(s.intervalMinutes) === n ? " selected" : "") + ">" + n + " min</option>"; }).join("") + "</select></label>";
  h += "<label style='font-size:12px;color:var(--dim)'>Keep <select id='wire-retention' style='min-height:40px'>" + [3, 7, 14, 30].map(function (n) { return "<option value='" + n + "'" + (Number(s.retentionDays) === n ? " selected" : "") + ">" + n + " days</option>"; }).join("") + "</select></label>";
  h += "<button class='ghost' id='wire-save' style='min-height:40px'>Save wire settings</button></div></div>";
  h += wireFeedsCardHtml(s);
  // News is news only (Build 3, #210): the lane filter is the
  // item's own kind — CVE and KEV items are re-laned to their
  // tabs, never dropped. v0.5.10e (#283): the tab's search bar
  // stands over the feed, and the results container carries
  // the cards so typing re-renders only the list.
  h += wireSearchBarHtml("news");
  h += "<div id='wire-results-news'>" + wireWireCardsHtml("news") + "</div>";
  // The wire's other families are one tap away on the tab
  // bar at the top of this view (v0.4.1e, #230) — the Build 4
  // door row that stood here is retired; the bar supersedes it.
  return h;
}
function wireKindHtml(kind) {
  // The CVE and KEV tabs (Build 3, #210): the wire's own items
  // of one family, with the same cards and the same reader the
  // News lane always had. The Center's graded queue is a
  // different store — it lives on the Center tab, and the KEV
  // header carries its count so the two never blur.
  var h = "";
  if (!wireState) { if (!wireFetching) refreshWire(); return h + "<div class='card'>Gathering the wire\u2026</div>"; }
  var s = wireState;
  if (s.ok === false) return h + "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(s.error || "The wire is unavailable.") + "</div>";
  var items = (s.items || []).filter(function (it) { return it.kind === kind; });
  if (kind === "cve") {
    h += "<div class='card'><b>New CVEs — from the wire (NVD)</b><p style='font-size:13px;color:var(--dim);margin-top:4px'>" + items.length + " on the wire right now. These are the NVD's newest, as headlines, and each opens in the reader. This page stands on its own inside The Wire — the Center's graded queue (CVSS, EPSS, matched records) is its own surface, reached from Home.</p></div>";
  } else {
    h += "<div class='card'><b>KEV additions — known-exploited, from the wire</b><p style='font-size:13px;color:var(--dim);margin-top:4px'>" + items.length + " additions on the wire right now" + (intelState ? " \u00b7 the Center's catalog holds " + esc(intelState.kevTotal || 0) + " known-exploited in all" : "") + ". Each card opens the CISA catalog entry through the reader; where extraction cannot work, the fallback is named, never faked.</p></div>";
  }
  // v0.5.10e (#283): the tab's own search bar + results.
  h += wireSearchBarHtml(kind);
  h += "<div id='wire-results-" + kind + "'>" + wireWireCardsHtml(kind) + "</div>";
  return h;
}
function openWireReader(link) {
  if (wireReaderBusy) return;
  wireReaderBusy = true;
  fetch("/api/wire/article?url=" + encodeURIComponent(link)).then(function (r) { return r.json(); }).then(function (j) {
    wireReaderBusy = false;
    if (j && j.ok) { wireReader = j; render(); return; }
    // The named fallback (Addition 4): a failed extraction is
    // never dressed as the article — the original opens in
    // the browser instead (v0.9.3e: through the bridge's
    // breakout act, on every screen size — the app itself
    // never navigates away, and never window.open's).
    var sentence = (j && j.sentence) || "The reader could not extract that article.";
    if (window.innerWidth <= 760) { wireMsg = sentence; openExternal(link); return; }
    wireMsg = sentence + " Opened the original in your browser instead.";
    openExternal(link);
    render();
  }).catch(function () {
    wireReaderBusy = false;
    wireMsg = "The reader could not reach the bridge for that article.";
    render();
  });
}
function openRowReader(it) {
  // v0.7.1e (#394): a Dispatch opens through the Row's own
  // door (/api/row/article), which vouches only for URLs the
  // Dispatches payload carries — the Wire door refuses them
  // by design (not-a-wire-item), and that refusal used to
  // surface only in the Wire view beside a window.open flash.
  // Success sets the ONE reader state (wireReader), so the
  // shared reader surface paints and closes exactly as it
  // does for a wire story. Any failure is named HERE, on the
  // Row view (rowMsg) — never window.open, never wireMsg.
  if (!it || !it.url) return;
  if (wireReaderBusy) return;
  wireReaderBusy = true;
  fetch("/api/row/article?url=" + encodeURIComponent(it.url)).then(function (r) { return r.json(); }).then(function (j) {
    wireReaderBusy = false;
    if (j && j.ok) { rowMsg = ""; wireReader = j; render(); return; }
    rowMsg = (j && (j.sentence || j.error)) || "The reader could not extract that Dispatch.";
    render();
  }).catch(function () {
    wireReaderBusy = false;
    rowMsg = "The reader could not reach the bridge for that Dispatch.";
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
  h += "<div class='wire-reader-head'><div style='display:flex;gap:8px;align-items:flex-start;justify-content:space-between'><span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(it.source || "") + (it.published ? " · " + esc(ticLocal(it.published)) : "") + (it.date ? " · " + esc(rowStamp(it.date)) : "") + (j.kind === "record" ? " · read in Apex — the listing as the board carries it" : " · read in Apex, extracted from the original") + "</span><button class='ghost' id='wire-reader-close-top' aria-label='Close the article reader' style='min-height:40px;flex:0 0 auto'>Close</button></div></div>";
  h += "<div class='wire-reader-body'>";
  h += "<h3 style='margin:8px 0'>" + esc(j.title || it.title || "Article") + "</h3>";
  (j.paragraphs || []).forEach(function (p) { h += "<p style='font-size:14px;line-height:1.55;margin-top:8px'>" + esc(p) + "</p>"; });
  h += "<div class='row' style='margin-top:14px;gap:8px'><a class='act' href='" + esc(it.link || "#") + "' target='_blank' rel='noopener' style='min-height:40px;text-decoration:none;display:inline-flex;align-items:center;padding:0 14px'>Open original</a><button class='ghost' id='wire-reader-close' style='min-height:40px'>Close</button></div>";
  return h + "</div></div>";
}
