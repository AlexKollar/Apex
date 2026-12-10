"use strict";
// threat-intel.js: CTF events, bounties, intel search and the threat-intel center.

function ctfEventByIdx(i) {
  // The board's combined order (running, then upcoming) —
  // the same order ctfTabHtml and Home's "Next CTFs" card
  // render in, so an index names one event everywhere.
  if (!ctfState) return null;
  return (ctfState.running || []).concat(ctfState.upcoming || [])[i] || null;
}
function openCtfReader(e) {
  // CTF information opens in the same reader as every other
  // family (v0.4.1e, #230 — one reading surface, uniform):
  // the event's listing as the board carries it, composed
  // from the fields the board already holds. The reader's
  // Open-original fallback reaches the event's own page,
  // exactly as it does for the wire's items.
  if (!e) return;
  var paras = [];
  paras.push((e.format || "Format unlisted") + " · " + (e.onsite ? "On-site — " + (e.location || "place unlisted") : "Online") + (e.weight ? " · weight " + e.weight : "") + (e.restrictions ? " · " + e.restrictions : ""));
  paras.push(ticLocal(e.start) + " → " + ticLocal(e.finish) + " (your timezone)");
  if (e.organizers && e.organizers.length) paras.push("Run by " + e.organizers.join(", ") + ".");
  if (e.description) paras.push(e.description);
  if (e.prizes) paras.push("Prizes: " + e.prizes);
  wireReader = { kind: "record", item: { source: "CTFtime — the board's listing", link: e.ctftimeUrl || e.url || "", published: e.start }, title: e.title, paragraphs: paras };
  render();
}
function ctfEventHtml(e, idx, hit) {
  var h = "<div class='card' style='margin-top:10px'><div style='display:flex;gap:12px;align-items:flex-start'>";
  if (e.logo) h += "<img src='" + esc(e.logo) + "' alt='' style='width:44px;height:44px;object-fit:contain;border-radius:8px;background:var(--panel2)'>";
  h += "<div style='flex:1'><button type='button' class='ghost tic-ev-read' data-ctf-read='" + idx + "' aria-label='Read this event in the reader' style='text-align:left;font-size:15px;min-height:40px'><b>" + (hit ? wireMarkTitle(e.title, hit) : esc(e.title)) + "</b></button>";
  if (hit) h += "<div class='mono' style='font-size:11px;color:var(--am)'>Matched: " + hit.map(function (t) { return t[0] === t[1] ? esc(t[0]) : esc(t[0]) + " \u2192 " + esc(t[1]); }).join(" \u00b7 ") + "</div>";
  h += "<div class='mono' style='font-size:11px;color:var(--dim)'>" + esc(e.format || "format unlisted") + " · " + (e.onsite ? "on-site · " + esc(e.location || "") : "online") + (e.weight ? " · weight " + esc(e.weight) : "") + (e.restrictions ? " · " + esc(e.restrictions) : "") + "</div>";
  h += "<div class='mono' style='font-size:12px;margin-top:2px'>" + esc(ticLocal(e.start)) + " → " + esc(ticLocal(e.finish)) + " <span style='color:var(--dim)'>(your timezone)</span></div>";
  if (e.organizers && e.organizers.length) h += "<div style='font-size:12px;color:var(--dim);margin-top:2px'>by " + esc(e.organizers.join(", ")) + "</div>";
  if (e.description) h += "<p style='font-size:13px;margin-top:6px'>" + esc(e.description) + "</p>";
  if (e.prizes) h += "<p style='font-size:13px;margin-top:6px'><b>Prizes:</b> " + esc(e.prizes) + "</p>";
  h += "<div class='row' style='margin-top:8px;gap:8px'>";
  if (e.ctftimeUrl) h += "<a class='ghost' href='" + esc(e.ctftimeUrl) + "' target='_blank' rel='noopener' style='min-height:36px;text-decoration:none;display:inline-flex;align-items:center;padding:0 12px'>CTFtime listing</a>";
  if (e.url) h += "<a class='ghost' href='" + esc(e.url) + "' target='_blank' rel='noopener' style='min-height:36px;text-decoration:none;display:inline-flex;align-items:center;padding:0 12px'>Event site</a>";
  h += "<button type='button' class='ghost' data-wire-pull='ctfs:" + idx + "' aria-label='Pull this event into a case as reference' style='min-height:36px;padding:4px 12px;font-size:12px'>Pull into a case</button>";
  return h + "</div></div></div></div>";
}
function ctfTabHtml() {
  var h = "";
  if (ctfMsg) h += "<p style='font-size:13px'>" + esc(ctfMsg) + "</p>";
  if (!ctfState) { if (!ctfFetching) refreshCtf(); return h + "<div class='card'>Gathering the board…</div>"; }
  var s = ctfState;
  if (s.ok === false) return h + "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(s.error || "The board is unavailable.") + "</div>";
  h += "<div class='card'><div style='display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between'><b>The CTF board</b><button class='act' id='ctf-pull' style='min-height:40px'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Fetching…" : "Fetch now") + "</button></div>";
  h += "<p style='font-size:13px;margin-top:6px'>" + esc(s.staleness || "") + "</p>";
  h += "<label style='display:flex;gap:8px;align-items:center;min-height:40px'><input type='checkbox' id='ctf-enabled'" + (s.enabled ? " checked" : "") + "> Board enabled</label></div>";
  // v0.5.10e (#283): the board's own search bar + results.
  h += wireSearchBarHtml("ctfs");
  h += "<div id='wire-results-ctfs'>" + wireCtfCardsHtml() + "</div>";
  return h;
}
function bountiesTabHtml() {
  var h = "";
  if (bountyMsg) h += "<p style='font-size:13px'>" + esc(bountyMsg) + "</p>";
  if (!bountyState) { if (!bountyFetching) refreshBounties(); return h + "<div class='card'>Gathering the programs…</div>"; }
  var s = bountyState;
  if (s.ok === false) return h + "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(s.error || "The bounty board is unavailable.") + "</div>";
  h += "<div class='card'><div style='display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between'><b>Bug bounties — public programs</b><button class='act' id='bounty-pull' style='min-height:40px'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Fetching…" : "Fetch now") + "</button></div>";
  h += "<p style='font-size:13px;margin-top:6px'>" + esc(s.staleness || "") + "</p>";
  h += "<p style='font-size:13px'>" + esc((s.programs || []).length) + " programs in the Chaos index · " + esc(s.payingCount || 0) + " bounty-paying.</p>";
  h += "<label style='display:flex;gap:8px;align-items:center;min-height:40px'><input type='checkbox' id='bounty-enabled'" + (s.enabled ? " checked" : "") + "> Board enabled</label></div>";
  (s.programs || []).slice(0, 120).forEach(function (p) {
    h += "<div class='card' style='margin-top:10px'><b style='font-size:15px'>" + esc(p.name) + "</b> ";
    if (p.isNew) h += "<span class='mono' style='font-size:11px;color:#34d399'>NEW</span> ";
    h += "<span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(p.platform || "platform unlisted") + "</span>";
    h += "<div style='font-size:13px;margin-top:4px'>" + (p.bounty ? "<span style='color:#34d399'>Pays bounties</span>" : "<span style='color:var(--dim)'>No bounty listed</span>")
      + (p.scopeSize ? " · scope: " + esc(p.scopeSize) + " domains in the Chaos dataset" : "")
      + " · Safe harbor: not stated by the index</div>";
    if (p.lastUpdated) h += "<div class='mono' style='font-size:11px;color:var(--dim)'>index updated " + esc(String(p.lastUpdated).slice(0, 10)) + "</div>";
    h += "<div class='row' style='margin-top:6px'><a class='ghost' href='" + esc(p.link) + "' target='_blank' rel='noopener' style='min-height:36px;text-decoration:none;display:inline-flex;align-items:center;padding:0 12px'>Program page</a></div></div>";
  });
  if ((s.programs || []).length > 120) h += "<p style='color:var(--dim);font-size:12px;margin-top:8px'>Showing the first 120 of " + esc(s.programs.length) + " — bounty-paying programs sort first.</p>";
  h += "<div class='card' style='margin-top:12px'><h3 style='margin-top:0'>Disclosed reports</h3>";
  if (s.reports && s.reports.length) {
    s.reports.forEach(function (r) { h += "<div style='margin-top:6px'><a href='" + esc(r.link || "#") + "' target='_blank' rel='noopener' style='color:var(--cy)'>" + esc(r.title || "") + "</a> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(r.program || "") + (r.severity ? " · " + esc(r.severity) : "") + "</span></div>"; });
  } else {
    h += "<p style='color:var(--dim);font-size:13px'>" + esc(s.reportsSentence || "No disclosed-reports feed is wired.") + "</p>";
  }
  return h + "</div>";
}
function wireAwareness() {
  if (view === "CTFBoard" && intelTab !== "ctfs") setIntelTab("ctfs");
  mainEl.querySelectorAll("[data-tic-go]").forEach(function (b) { b.onclick = function () { setIntelTab(b.getAttribute("data-tic-go")); render(); }; });
  mainEl.querySelectorAll("[data-ctf-read]").forEach(function (b) { b.onclick = function () { openCtfReader(ctfEventByIdx(Number(b.getAttribute("data-ctf-read")))); }; });
  mainEl.querySelectorAll("[data-wire-read]").forEach(function (b) { b.onclick = function () { openWireReader(decodeURIComponent(b.getAttribute("data-wire-read"))); }; });
  // Tab search (v0.5.10e, #283): typing updates only the
  // tab's results container — the input itself is never
  // re-rendered, so focus and the caret never move.
  mainEl.querySelectorAll("[data-wire-search]").forEach(function (inp) { inp.oninput = function () {
    var tab = inp.getAttribute("data-wire-search");
    wireTabSearch[tab] = inp.value;
    var box = document.getElementById("wire-results-" + tab);
    if (box) { box.innerHTML = wireResultsHtml(tab); wireAwareness(); }
    var clr = document.getElementById("wire-search-clear-" + tab);
    if (clr) clr.style.display = inp.value ? "" : "none";
  }; });
  mainEl.querySelectorAll("[data-wire-search-clear]").forEach(function (b) { b.onclick = function () {
    var tab = b.getAttribute("data-wire-search-clear");
    wireTabSearch[tab] = "";
    var inp = document.getElementById("wire-search-" + tab);
    if (inp) inp.value = "";
    b.style.display = "none";
    var box = document.getElementById("wire-results-" + tab);
    if (box) { box.innerHTML = wireResultsHtml(tab); wireAwareness(); }
    if (inp) inp.focus();
  }; });
  // Pull into a case (v0.5.10e, #283): the pick opens the
  // case picker; the choice posts to the shelf's door.
  mainEl.querySelectorAll("[data-wire-pull]").forEach(function (b) { b.onclick = function () {
    var parts = (b.getAttribute("data-wire-pull") || "").split(":");
    var card = (wireTabLists[parts[0]] || [])[Number(parts[1])];
    if (!card) return;
    wirePullPick = card; wirePullMsg = "";
    if (!casesState) {
      fetch("/api/cases").then(function (r) { return r.json(); }).then(function (j) { casesState = (j && j.cases) || []; if (wirePullPick) render(); }).catch(function () { casesState = []; if (wirePullPick) render(); });
    }
    render();
  }; });
  mainEl.querySelectorAll("[data-wire-pull-case]").forEach(function (b) { b.onclick = function () { wireDoPull(b.getAttribute("data-wire-pull-case")); }; });
  mainEl.querySelectorAll("[data-wire-start-case]").forEach(function (b) { b.onclick = function () { try { wireStartCase(decodeURIComponent(b.getAttribute("data-wire-start-case") || "")); } catch (e) { wireStartCase(b.getAttribute("data-wire-start-case") || ""); } }; });
  var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
  bind("wire-pull-cancel", function () { wirePullPick = null; render(); });
  var pullShade = document.getElementById("wire-pull-shade");
  if (pullShade) pullShade.onclick = function () { wirePullPick = null; render(); };
  bindWireReaderClose();
  bind("wire-pills-toggle", function () {
    wirePillsOpen = !wirePillsOpen;
    try { localStorage.setItem("navi.wirePills", wirePillsOpen ? "open" : "closed"); } catch (e) {}
    render();
  });
  bind("wire-feed-add", function () {
    var nm = document.getElementById("wire-feed-name");
    var ur = document.getElementById("wire-feed-url");
    var name = nm ? nm.value.trim() : "";
    var url = ur ? ur.value.trim() : "";
    if (!name) { wireFeedMsg = "Give the feed a name first."; render(); return; }
    if (!url) { wireFeedMsg = "Give the feed a URL first."; render(); return; }
    wireFeedMsg = "Checking the feed\u2026";
    render();
    intelPost("/api/wire/feeds", { name: name, url: url }, function (j) {
      wireFeedMsg = j && j.ok ? (j.sentence || "Feed added.") : ((j && j.error) || "The feed was refused.");
      wireState = null; refreshWire(); render();
    });
  });
  mainEl.querySelectorAll("[data-wire-feed-remove]").forEach(function (b) { b.onclick = function () {
    intelPost("/api/wire/feeds/remove", { id: b.getAttribute("data-wire-feed-remove") }, function (j) {
      wireFeedMsg = j && j.ok ? "Feed removed." : ((j && j.error) || "The feed could not be removed.");
      wireState = null; refreshWire(); render();
    });
  }; });
  // Pulse (v0.5.13e, #287): the tab's acts — the same doors
  // the bridge receipts from chat.
  function pulseAct(path, body, okMsg) {
    intelPost(path, body, function (j) {
      if (j && j.pulse) pulseState = j.pulse;
      pulseMsg = j && j.ok ? okMsg : ((j && j.error) || "That pulse act did not land.");
      if (!pulseState) refreshPulse();
      render();
    });
  }
  bind("pulse-add", function () {
    var inp = document.getElementById("pulse-topic");
    var topic = inp ? inp.value.trim() : "";
    if (!topic) { pulseMsg = "Name the topic first — a watch needs something to keep a pulse on."; render(); return; }
    pulseAct("/api/pulse/create", { topic: topic }, "Watching \u201c" + topic + "\u201d — it joins the next check.");
  });
  bind("pulse-run", function () {
    intelPost("/api/pulse/run", {}, function (j) {
      if (j && j.pulse) pulseState = j.pulse;
      var n = j && j.summary ? j.summary.newTotal : 0;
      pulseMsg = j && j.ok ? ("Checked — " + (n ? n + " new item" + (n === 1 ? "" : "s") + " across the watches." : "nothing new on any watch.")) : ((j && j.error) || "The check did not run.");
      render();
    });
  });
  mainEl.querySelectorAll("[data-pulse-pause]").forEach(function (b) { b.onclick = function () { pulseAct("/api/pulse/state", { id: b.getAttribute("data-pulse-pause"), state: "paused" }, "Watch paused."); }; });
  mainEl.querySelectorAll("[data-pulse-resume]").forEach(function (b) { b.onclick = function () { pulseAct("/api/pulse/state", { id: b.getAttribute("data-pulse-resume"), state: "active" }, "Watch resumed."); }; });
  mainEl.querySelectorAll("[data-pulse-remove]").forEach(function (b) { b.onclick = function () { pulseAct("/api/pulse/remove", { id: b.getAttribute("data-pulse-remove") }, "Watch removed."); }; });
  mainEl.querySelectorAll("[data-pulse-attach]").forEach(function (b) { b.onclick = function () {
    var sel = mainEl.querySelector("[data-pulse-case='" + b.getAttribute("data-pulse-attach") + "']");
    pulseAct("/api/pulse/attach", { id: b.getAttribute("data-pulse-attach"), case: sel ? sel.value : "" }, "Case feeding set — new hits land on that case's reference shelf.");
  }; });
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

function intelSearchHtml() {
  // v0.5.2e (#259): one search over the whole local catalog —
  // a CVE id (exact or prefix), free text, a vendor or product
  // name. The catalog's last-fetched stamp rides the results:
  // a search over a stale catalog says so on its face. Results
  // are the queue's own rows and open in the record region
  // through the same door.
  var h = "<div class='card' style='margin-top:12px'><h3 style='margin-top:0'>Search the catalog</h3>";
  h += "<div class='row' style='gap:8px'><input id='ti-search-q' placeholder='CVE id, product, vendor, or words — e.g. openssh' style='flex:1;min-height:44px' value='" + esc(intelSearch && intelSearch.q || "").replace(/"/g, "&quot;") + "'> <button class='act' id='ti-search-go' style='min-height:44px'" + (intelSearchBusy ? " disabled" : "") + ">" + (intelSearchBusy ? "Searching…" : "Search") + "</button></div>";
  h += "<div style='display:flex;flex-wrap:wrap;gap:14px;margin-top:4px;align-items:center'>";
  h += "<label style='display:flex;gap:6px;align-items:center;min-height:44px'><input type='checkbox' id='ti-search-kev'" + (intelSearch && intelSearch.kevOnly ? " checked" : "") + "> Known-exploited only</label>";
  h += "<label style='display:flex;gap:6px;align-items:center;min-height:44px'><input type='checkbox' id='ti-search-matched'" + (intelSearch && intelSearch.matchedOnly ? " checked" : "") + "> Matched to you</label>";
  h += "<label style='font-size:12px;color:var(--dim)'>Published <select id='ti-search-days' style='min-height:44px'>" + [[0, "any time"], [7, "last 7 days"], [30, "last 30 days"], [90, "last 90 days"]].map(function (p) { return "<option value='" + p[0] + "'" + (intelSearch && Number(intelSearch.days) === p[0] ? " selected" : "") + ">" + p[1] + "</option>"; }).join("") + "</select></label>";
  h += "</div>";
  if (intelSearch && intelSearch.error) h += "<p style='color:var(--red);font-size:13px;margin-top:6px'>" + esc(intelSearch.error) + "</p>";
  if (intelSearch && !intelSearch.error) {
    var st = intelSearch.stamp || {};
    var age = (st.ageHours === null || st.ageHours === undefined) ? "never fetched" : (st.ageHours < 1 ? "under an hour old" : Math.round(st.ageHours) + "h old");
    h += "<p class='mono' style='font-size:11px;color:var(--dim);margin-top:6px'>Catalog: " + (st.total || 0) + " records · last fetched " + age + " · " + esc(st.band || "never") + ((st.band === "stale" || st.band === "aging") ? " — searching a " + esc(st.band) + " catalog; Pull now narrows the gap" : "") + "</p>";
    if (!intelSearch.results.length) {
      h += "<p style='color:var(--dim);font-size:13px'>Nothing in the catalog matches — absence from the store, not proof of safety.</p>";
    } else {
      h += "<p style='font-size:12px;color:var(--dim)'>" + intelSearch.count + " match" + (intelSearch.count === 1 ? "" : "es") + (intelSearch.count > intelSearch.results.length ? " · showing " + intelSearch.results.length : "") + " — pick one and it opens in the record, like the queue.</p>";
      intelSearch.results.forEach(function (it) { h += intelItemHtml(it, it.id === intelSelId); });
    }
  }
  h += "</div>";
  return h;
}
function ticCenterHtml(scope) {
  // scope "cves" renders the CVE regions only (queue + record);
  // scope "center" renders the whole Center (rail + advisories
  // included). The awareness shell above carries the head.
  var h = "";
  if (intelMsg) h += "<p style='font-size:13px'>" + esc(intelMsg) + "</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>The Wire works through the live bridge — the store lives in this install's config. Switch the backend to Live in Settings and it will be here.</div>"; return h; }
  if (!intelState) {
    if (!intelFetching) refreshIntel();
    return h + "<div class='card'>Gathering the picture…</div>";
  }
  var s = intelState;
  if (s.ok === false) return h + "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(s.error || "The Center is unavailable.") + "</div>";
  // Freshness strip: who collected, and how old each source is.
  var collName = (s.collector && s.collector.name) || "";
  h += "<div class='card'><div style='display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between'><div><b>" +
    (s.mode === "receiver" ? "Receiving the digest over the Mesh" : "Collecting on this node") + "</b>" +
    (collName ? " <span style='color:var(--dim)'>· gathered by " + esc(collName) + "</span>" : "") +
    " <span style='color:var(--dim)'>· " + s.kevTotal + " known-exploited · " + s.matchedCount + " matched to you</span></div>" +
    "<button class='act' id='ti-pull' style='min-height:44px'" + (s.pulling ? " disabled" : "") + ">" + (s.pulling ? "Pulling…" : "Pull now") + "</button></div>";
  h += "<div class='tic-fresh'>";
  (s.sources || []).forEach(function (src) {
    if (src.source === "mesh" && s.mode !== "receiver") return;
    var age = src.ageHours === null || src.ageHours === undefined ? "never pulled" : (src.ageHours < 1 ? "under an hour old" : Math.round(src.ageHours) + "h old");
    h += "<span class='tic-chip'><span style='color:" + intelBandColor(src.band) + "'>●</span>&nbsp;" + esc(src.label) + " · " + esc(src.band) + " · " + age + (src.count ? " · " + src.count : "") + "</span>";
  });
  h += "</div>";
  (s.sources || []).forEach(function (src) { if (src.error) h += "<p style='color:var(--red);font-size:12px;margin-top:6px'>" + esc(src.label) + ": " + esc(src.error) + "</p>"; });
  h += "</div>";
  h += intelSearchHtml();
  // The three regions.
  h += "<div class='tic-grid'>";
  // -- triage queue
  h += "<div class='tic-queue'><div class='card'><h3 style='margin-top:0'>Triage</h3><p style='color:var(--dim);font-size:12px'>Your matches first, then what's newly exploited, then the loudest new disclosures. Ranked, never raw.</p>";
  if (!s.queue || !s.queue.length) h += "<p style='color:var(--dim)'>Nothing in the queue — either the world is quiet or the store is still empty. Pull now, or let the cadence work.</p>";
  (s.queue || []).forEach(function (it) { h += intelItemHtml(it, it.id === intelSelId); });
  if (s.movers && s.movers.length) {
    h += "<p style='margin-top:10px'><b>EPSS movers</b> <span style='color:var(--dim);font-size:12px'>— likelihood climbing:</span></p>";
    s.movers.slice(0, 6).forEach(function (m) { h += "<div class='mono' style='font-size:12px;margin-top:2px'>" + esc(m.id) + " <span style='color:var(--am)'>+" + Math.round(m.delta * 100) + " pts</span></div>"; });
  }
  h += "</div></div>";
  // -- the record
  h += "<div class='tic-detail'><div class='card'><h3 style='margin-top:0'>The record</h3>";
  if (!intelSelId) h += "<p style='color:var(--dim)'>Pick a record from the queue and it opens here — the full description, the references, and the join to your cases.</p>";
  else if (intelItemFetching && (!intelItem || intelItem.id !== intelSelId)) h += "<p style='color:var(--dim)'>Opening " + esc(intelSelId) + "…</p>";
  else if (intelItem && intelItem.id === intelSelId) {
    var it = intelItem;
    h += "<b style='color:" + caseSevColor(intelSev(it.cvss)) + ";font-size:16px'>" + esc(it.id) + "</b>";
    if (it.kev) h += " <span class='mono' style='font-size:11px;color:var(--red)'>KNOWN-EXPLOITED" + (it.kevDue ? " · due " + esc(it.kevDue) : "") + (it.kevRansomware && it.kevRansomware !== "Unknown" ? " · ransomware: " + esc(it.kevRansomware) : "") + "</span>";
    if (it.matched) h += "<div style='margin-top:4px'><span class='mono' style='font-size:11px;color:#34d399'>" + (it.matched.grade === "exact" ? "MATCHES" : "mentions") + " your " + esc(it.matched.via) + " term “" + esc(it.matched.term) + "”</span></div>";
    h += "<p style='margin-top:6px'><b>" + esc(it.title || "") + "</b></p>";
    h += "<div class='mono' style='font-size:12px;color:var(--dim)'>" +
      (it.cvss !== null && it.cvss !== undefined ? "CVSS " + it.cvss + (it.cvssSeverity ? " " + esc(it.cvssSeverity) : "") + " · " : "") +
      (it.epss !== null && it.epss !== undefined ? "EPSS " + Math.round(it.epss * 100) + "% (" + Math.round((it.epssPercentile || 0) * 100) + "th pct) · " : "") +
      (it.published ? "published " + esc(String(it.published).slice(0, 10)) : "") + "</div>";
    if (it.products && it.products.length) h += "<div class='mono' style='font-size:12px;margin-top:4px'>Products: " + esc(it.products.slice(0, 8).join(", ")) + "</div>";
    if (it.description) h += "<div style='margin-top:8px;white-space:pre-wrap'>" + esc(it.description) + "</div>";
    if (it.epssHistory && it.epssHistory.length > 1) h += "<div class='mono' style='font-size:11px;color:var(--dim);margin-top:8px'>EPSS history: " + it.epssHistory.slice(0, 7).map(function (x) { return esc(x.date) + " " + Math.round(x.epss * 100) + "%"; }).join(" · ") + "</div>";
    if (it.refs && it.refs.length) h += "<div style='margin-top:8px'>" + it.refs.slice(0, 6).map(function (r) { return "<div><a href='" + esc(r) + "' target='_blank' rel='noopener' style='color:var(--cy);font-size:13px'>" + esc(r) + "</a></div>"; }).join("") + "</div>";
    if (it.exploits && it.exploits.length) h += "<div class='mono' style='font-size:12px;margin-top:8px;color:var(--am)'>Public exploit code: " + it.exploits.map(function (e) { return "EDB-" + esc(e.edb) + " (" + esc(e.type || "exploit") + " · " + esc(e.platform || "?") + ")"; }).join(" · ") + " <span style='color:var(--dim)'>— Exploit-DB, mirrored locally, joined by CVE id</span></div>";
    h += "<div class='row' style='margin-top:10px'>";
    if (openCaseState) h += "<button class='act' id='ti-file' style='min-height:44px'>File into the open case — " + esc(openCaseState.name) + "</button>";
    else h += "<span style='color:var(--dim);font-size:12px'>Open a case in Case Files and this record can be filed straight into it, citation and all.</span>";
    h += "</div>";
  } else h += "<p style='color:var(--dim)'>That record is not in the local store.</p>";
  h += "</div></div>";
  // -- the rail: brief, watchlist, collection
  if (scope !== "cves") {
  h += "<div class='tic-rail'>";
  h += "<div class='card'><h3 style='margin-top:0'>Navi's brief</h3>";
  if (s.brief) h += "<div class='mono' style='font-size:12px;white-space:pre-wrap'>" + esc(s.brief) + "</div>";
  else h += "<p style='color:var(--dim)'>No brief yet — the store is empty. Once a pull lands, this is the standing picture she carries into chat.</p>";
  h += "</div>";
  h += "<div class='card'><h3 style='margin-top:0'>Watchlist</h3><p style='color:var(--dim);font-size:12px'>The software you declare. Matching happens here, on this machine — the list is never sent to a feed.</p>";
  h += "<div style='display:flex;flex-wrap:wrap;gap:6px'>" + (s.watchlist || []).map(function (t) { return "<span class='tic-chip'>" + esc(t) + " <button class='ghost' data-ti-watch-del='" + esc(t).replace(/"/g, "&quot;") + "' style='min-height:32px;padding:0 8px' aria-label='Remove " + esc(t) + "'>×</button></span>"; }).join("") + "</div>";
  h += "<div class='row' style='margin-top:8px'><input id='ti-watch-in' placeholder='e.g. openssl, log4j, wordpress' style='flex:1;min-height:44px'> <button class='ghost' id='ti-watch-add' style='min-height:44px'>Add</button></div></div>";
  h += "<div class='card'><h3 style='margin-top:0'>Collection</h3>";
  h += "<label style='display:flex;gap:8px;align-items:center;min-height:44px'><input type='checkbox' id='ti-enabled'" + (s.enabled ? " checked" : "") + "> Center enabled</label>";
  var srcs = (s.settings && s.settings.sources) || {};
  [["nvd", "NVD (CVEs, CVSS, products)"], ["kev", "CISA KEV (known-exploited)"], ["epss", "EPSS (likelihood, daily)"], ["cisa", "CISA advisories"], ["rss", "Curated RSS (Krebs, BleepingComputer)"], ["edb", "Exploit-DB (public exploit index, daily)"]].forEach(function (pair) {
    h += "<label style='display:flex;gap:8px;align-items:center;min-height:44px'><input type='checkbox' data-ti-src='" + pair[0] + "'" + (srcs[pair[0]] !== false ? " checked" : "") + "> " + pair[1] + "</label>";
  });
  h += "<div style='margin-top:6px'><label style='font-size:12px;color:var(--dim)'>Collect every</label> <select id='ti-cadence' style='min-height:44px'>" + [3, 6, 12, 24].map(function (n) { return "<option value='" + n + "'" + (Number(s.cadenceHours) === n ? " selected" : "") + ">" + n + " hours</option>"; }).join("") + "</select></div>";
  h += "<div style='margin-top:8px'><label style='font-size:12px;color:var(--dim)'>Mesh collector (node id — blank = this node collects)</label><input id='ti-peer' value='" + esc(s.collectorPeer || "") + "' placeholder='collector node id' style='width:100%;min-height:44px;margin-top:4px'></div>";
  h += "<label style='display:flex;gap:8px;align-items:center;min-height:44px'><input type='checkbox' id='ti-fallback'" + (s.fallbackLocal ? " checked" : "") + "> If the collector is unreachable, collect locally</label>";
  h += "<p style='color:var(--dim);font-size:12px'>One collector per Mesh is the design: the digest travels, every node matches locally. A receiver never polls the feeds itself unless the fallback says so.</p>";
  h += "<div class='row' style='margin-top:8px'><button class='act' id='ti-save' style='min-height:44px'>Save collection settings</button></div></div>";
  h += "</div>";
  }
  h += "</div>";
  // -- advisories
  if (scope !== "cves" && s.advisories && s.advisories.length) {
    h += "<div class='card' style='margin-top:12px'><h3 style='margin-top:0'>Latest advisories &amp; reporting</h3>";
    s.advisories.slice(0, 10).forEach(function (a) {
      h += "<div style='margin-top:6px'><a href='" + esc(a.link) + "' target='_blank' rel='noopener' style='color:var(--cy)'>" + esc(a.title) + "</a> <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(a.source) + (a.published ? " · " + esc(String(a.published).slice(0, 16)) : "") + "</span></div>";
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
  // v0.5.2e (#259): the catalog search — one box for the whole
  // catalog, filters riding beside it; results land in
  // intelSearch and render as the queue's own rows.
  var runSearch = function () {
    var qEl = document.getElementById("ti-search-q");
    var kevEl = document.getElementById("ti-search-kev");
    var matEl = document.getElementById("ti-search-matched");
    var dayEl = document.getElementById("ti-search-days");
    var q = qEl ? qEl.value : "";
    var kev = !!(kevEl && kevEl.checked);
    var mat = !!(matEl && matEl.checked);
    var days = dayEl ? Number(dayEl.value || 0) : 0;
    intelSearchBusy = true;
    render();
    intelPost("/api/intel/search", { q: q, kevOnly: kev, matchedOnly: mat, days: days }, function (j) {
      intelSearchBusy = false;
      if (j && j.ok) intelSearch = { q: q, kevOnly: kev, matchedOnly: mat, days: days, count: j.count || 0, results: j.results || [], stamp: j.stamp || null, error: "" };
      else intelSearch = { q: q, kevOnly: kev, matchedOnly: mat, days: days, count: 0, results: [], stamp: null, error: (j && j.error) || "The search could not run." };
      render();
    });
  };
  bind("ti-search-go", runSearch);
  var sqEl = document.getElementById("ti-search-q");
  if (sqEl) sqEl.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); runSearch(); } };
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
