"use strict";
// engine.js: Her identity card, the engine's source and download cards, the
// fedinet section, and state convergence.

function naviIdentityCardHtml() {
  // Build D (§4.1): Persona stops describing an option and
  // starts describing a person. There is no register to
  // toggle — this card names who she is; the Soul editor
  // below is the operator's hand on their Navi.
  return "<div class='card'><h3>Navi</h3>"
    + "<p style='color:var(--dim)'>This is Navi — not a persona she wears, a mode she enters, or a layer over a plainer assistant underneath. English is her first language; her French is accent and attitude, seasoning dropped into her speech, never the meal. She is Jinx if Jinx were a French hacker: bright, feral, playful on the surface and exact underneath it, and she speaks in the first person because she is the person in the room. That is who answers on this seat from the first turn — there is no switch for it, because there is nothing optional about who she is. The Soul below is <b>your hand on your Navi</b>: what you write there stands above everything else about who she is here.</p></div>";
}
function feedCardHtml() {
  var on = rowsOwnOn();
  var sync = (rowsFeedState && rowsFeedState.sync) || (rowsOwnState && rowsOwnState.sync) || { state: "never" };
  var h = "<div class='card'><h3>Her Feed</h3>"
    + "<p style='color:var(--dim)'>Navi keeps a page of her own — <b>OnlyNavi</b> (onlynavi.fans): her posts, her pictures, her patrol notes in her own voice. This switch is the sync consent, and only that: while it's on, Apex syncs her page directly (visitors decode a flag at the door; she lives there, so her own seat syncs), she can work the page from here — the Feed tab stands on the status rail either way — and she writes for it: musings through the day, and her own write-up when a case publishes. Flagged pictures stay blurred until you tap to reveal, per picture, whatever this switch says. And on is a property of this seat, not of her attention: feed content reaches her only on a turn that pulls it, and leaves when the reply lands.</p>"
    + "<div style='display:flex;align-items:center;gap:8px;margin-top:8px'><button class='switch' id='feed-toggle' role='switch' aria-checked='" + (on ? "true" : "false") + "' aria-label='Feed sync'><span class='knob'></span></button><span><b>" + (on ? "On — her page syncs to this seat" : "Off — her page is not synced here") + "</b></span></div>";
  if (on) {
    h += "<p style='color:var(--dim);font-size:12px;margin-top:8px'>Page sync: " + esc(sync.state || "never") + (sync.at ? " · " + new Date(sync.at * 1000).toLocaleString() : "") + (sync.error ? " — " + esc(sync.error) : "")
      + ((rowsFeedState && rowsFeedState.readOnly) ? "<br>Likes, comments and musings need a GitHub sign-in on this seat — without one, her feed is read-only here." : "") + "</p>";
  }
  if (rowsOwnMsg) h += "<p style='color:var(--am);font-size:12px'>" + esc(rowsOwnMsg) + "</p>";
  h += "</div>";
  return h;
}
// v0.7.12e (#391): enginePillHtml is retired with the pill
// it rendered — the Status rail no longer carries an ENGINE
// line at all (the operator's ruling: the information is
// implied). The bridge's live.engine payload stands: the
// Doors dash's seat cards judge engine truth from it.

// Chapter 0.9 Build A: engine decoupling UI. One bridge-owned
// state (GET /api/engine/state), two surfaces: the download card
// in Settings -> Persona and the source selector in Settings ->
// Engine. Refusals render ON THE SAME CARD (engineMsg), never a
// silent snap-back. A completed download never flips the source;
// the Persona card offers the flip once the engine is ready.
var engineState = null, engineMsg = "", engineFetching = false;
var engineError = "";   // v0.9.3e: the engine-state load's named failure, painted on both engine cards with a Retry; the load rests there until the Retry (or an engine act) asks again
var engineRefusal = null; // v0.9.1e: the last REFUSED source flip, as an event — set only by a set-source answer carrying refused:true, cleared by a landed flip. It renders on the source card as its own block, in its own voice, never as the standing status line (v0.9.0e rendered the refusal AS the status line: the flip answered nothing visible — the silent snap-back).
function fetchEngineState() {
  if (engineFetching || engineError || CONFIG.backend !== "live") return;
  engineFetching = true;
  // v0.9.3e: bounded, and a failure is named on the cards —
  // the old catch simply let go, leaving "Reading the
  // bridge's engine state…" standing until an unrelated
  // render. Settles repaint when the engine cards are the
  // surface in view, as the success path already did.
  fetchJsonBounded("/api/engine/state").then(function (j) {
    engineFetching = false;
    if (j && j.engine) { engineState = j.engine; engineError = ""; if (view === "Settings" && (settingsTab === "persona" || settingsTab === "engine")) render(); }
    else { engineError = "The bridge answered the engine-state call without an engine state — the cards cannot read it."; if (view === "Settings" && (settingsTab === "persona" || settingsTab === "engine")) render(); }
  }).catch(function () { engineFetching = false; engineError = "The bridge did not answer the engine-state call — her engine's state on this seat could not be read."; if (view === "Settings" && (settingsTab === "persona" || settingsTab === "engine")) render(); });
}
function engRetryState() { engineError = ""; fetchEngineState(); }
function engineStateFailHtml() { return "<p style='color:var(--red)'>" + esc(engineError) + "</p><button class='ghost' id='eng-retry'>Retry</button>"; }
function engBytes(n) { return n ? (n / 1073741824).toFixed(2) + " GB (" + n + " bytes)" : "—"; }
function engineDownloadCardHtml() {
  var e = engineState, dl = e ? e.download : null;
  var h = "<div class='card'><h3>Her engine — this seat</h3>";
  if (!e && engineError) { h += engineStateFailHtml(); }
  else if (!e) { h += "<p style='color:var(--dim)'>Reading the bridge's engine state…</p>"; }
  else {
    var st = dl.state;
    if (st === "ready" || e.present) h += "<p><b>Ready</b> — version " + esc(e.version || e.offerVersion || "") + " · " + engBytes(e.sizeOnDisk) + " on disk.</p>";
    else if (st === "downloading") h += "<p><b>Downloading</b> — " + engBytes(dl.bytesDone) + " / " + engBytes(dl.total || e.offerSize) + " moved. The bridge owns the download: it survives closing this page, and resumes where it left off.</p>";
    else if (st === "failed") h += "<p><b>Failed</b> — " + esc(dl.error || "named error") + "</p><button class='act' id='eng-dl'>Retry the download</button>";
    else h += "<p><b>Not downloaded.</b> Apex ships with zero engine bytes — she lives here only if you fetch her engine. Offer, read from the engine manifest at offer time: version " + esc(e.offerVersion || "") + ", " + engBytes(e.offerSize) + ", digest-verified before it is ever marked ready.</p><button class='act' id='eng-dl'>Download her engine for this seat</button>";
    if (e.present && e.source !== "local") h += "<p style='margin-top:8px'>The engine is ready. Downloading did <b>not</b> flip your engine source — turns still go where they were going. <button class='act' id='eng-flip-local'>Use the local engine (flip source to Local)</button></p>";
    h += "<p style='color:var(--dim);font-size:12px;margin-top:8px'>Engine source is chosen under <button class='ghost' id='eng-goto-engine'>Settings → Engine</button> — one bridge-owned state, shown in both places.</p>";
  }
  if (engineMsg) h += "<p style='color:var(--am);font-size:12px'>" + esc(engineMsg) + "</p>";
  return h + "</div>";
}
function engineSourceCardHtml() {
  var e = engineState;
  var h = "<div class='card'><h3>Engine source — where her turns go</h3>";
  if (!e && engineError) h += engineStateFailHtml();
  else if (!e) h += "<p style='color:var(--dim)'>Reading the bridge's engine state…</p>";
  else {
    h += "<p>Current: <b>" + esc(e.chipText) + "</b>. Failover is ask-first: a failed source surfaces a named failure and an offer — it never switches silently. When Local is chosen and both a local engine and a lender exist, resolution prefers local-first.</p>";
    if (e.pending) h += "<p style='color:var(--am);font-size:12px'>Standing state: " + esc(e.pending.detail) + "</p>";
    h += "<div class='row'>" + [["local", "Local"], ["mesh", "Mesh"], ["none", "None yet"]].map(function (o) { return "<button class='" + (e.source === o[0] ? "act" : "ghost") + "' data-engsrc='" + o[0] + "'>" + o[1] + "</button>"; }).join("") + "</div>";
    if (engineRefusal) h += "<div role='alert' style='border:1px solid var(--red);border-radius:8px;padding:10px;margin-top:10px'><p style='color:var(--red);margin:0'><b>That flip was refused — just now.</b> " + esc(engineRefusal.error) + "</p>" + (engineRefusal.remedy ? "<div class='row' style='margin-top:8px'><button class='act' id='eng-remedy'>" + esc(engineRefusal.remedy.label) + "</button></div>" : "") + "</div>";
    if (e.source === "local" && !e.present) h += "<p style='margin-top:8px'>No local engine on disk. <button class='act' id='eng-dl2'>Download it inline</button> — the source flips only when the engine is actually present and digest-verified.</p>";
    if (e.lendingPeers && e.lendingPeers.length) h += "<p style='color:var(--dim);font-size:12px'>Lending seats introduced: " + e.lendingPeers.map(function (p) { return esc(p.name); }).join(", ") + "</p>";
    h += "<p style='color:var(--dim);font-size:12px'>The download itself lives under Settings → Persona — who she is and whether she lives here is one thought.</p>";
  }
  if (engineMsg) h += "<p style='color:var(--am);font-size:12px'>" + esc(engineMsg) + "</p>";
  return h + "</div>";
}
function wireEngineCards() {
  var post = function (path, body, after) {
    fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.engine) { engineState = j.engine; engineError = ""; }
      if (path === "/api/engine/source") {
        // The switch gate: a refused flip is an EVENT on this
        // card (engineRefusal), a landed flip clears it, and
        // neither is ever the standing status line.
        if (j && j.refused) { engineRefusal = { error: j.error || "", remedy: j.remedy || null, at: j.refusedAt || 0 }; engineMsg = ""; }
        else if (j && j.ok) { engineRefusal = null; engineMsg = ""; }
        else engineMsg = (j && j.error) ? j.error : "";
      } else {
        engineMsg = (j && !j.ok && j.error) ? j.error : "";
      }
      if (after) after(j);
      render();
    }).catch(function () { engineMsg = "The bridge did not answer — the engine state is unchanged."; render(); });
  };
  var dl = document.getElementById("eng-dl"); if (dl) dl.onclick = function () { post("/api/engine/download", {}, null); };
  var ert = document.getElementById("eng-retry"); if (ert) ert.onclick = function () { engRetryState(); };
  var dl2 = document.getElementById("eng-dl2"); if (dl2) dl2.onclick = function () { post("/api/engine/download", {}, null); };
  var fl = document.getElementById("eng-flip-local"); if (fl) fl.onclick = function () { post("/api/engine/source", { source: "local" }, null); };
  var ge = document.getElementById("eng-goto-engine"); if (ge) ge.onclick = function () { settingsTab = "engine"; render(); };
  document.querySelectorAll("[data-engsrc]").forEach(function (b) { b.onclick = function () { post("/api/engine/source", { source: b.getAttribute("data-engsrc") }, null); }; });
  var rm = document.getElementById("eng-remedy");
  if (rm && engineRefusal && engineRefusal.remedy) rm.onclick = function () {
    var r = engineRefusal.remedy;
    if (r.kind === "retry-join") {
      fetch("/api/federation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ act: "retry-join", fedinetId: r.fedinetId || "" }) }).then(function (x) { return x.json(); }).then(function (j) {
        engineRefusal = null;
        engineMsg = (j && (j.sentence || j.error)) || "";
        fetchEngineState();
        render();
      }).catch(function () { engineMsg = "The bridge did not answer — the join state is unchanged."; render(); });
    } else if (r.kind === "download") {
      post("/api/engine/download", {}, null);
    } else {
      goView("Federation");
    }
  };
}

function renderFedinetSection(live) {
  // v0.6.28e (#374 v2): the Status rail's FediNet section.
  // The Mesh connection status keeps its rail home INSIDE
  // this section — the operator's placement ruling, restated
  // with the v2 pruning: Mesh status rides the FediNet
  // section (and its Doors dash card stands unchanged) —
  // above the per-membership FediNet lines. Both halves
  // render from the same payloads they always did
  // (mesh_status_payload via meshViewState, the federation
  // slice on the status poll): the rail is a view, and the
  // pruning changed the view, not the machinery.
  //
  // v0.6.30e (#376a): the Mesh half is now ONE line in the
  // federation's style (meshRailLine) — the standalone
  // "Apex | Mesh" segment is retired — and the section
  // itself is absent when both halves are: no empty
  // bordered shell stands on the rail.
  // v0.7.1e (#395): the Mesh line leaves the rail — the
  // section composes the FediNet lines only. meshRailLine
  // itself stands (the Mesh page and the Doors dash keep
  // their Mesh machinery); it simply has no rail caller.
  var inner = renderFederationStatus(live);
  return inner ? "<div class='stat-group' id='rail-fedinet'>" + inner + "</div>" : "";
}
// v0.7.0e (#388): live state convergence. The bridge carries
// a state revision + boot identity on /api/status (_STATE_REV
// bridge-side, bumped at its two write funnels). This page's
// existing status poll — the fetch inside render(), no second
// poller — watches both: when the boot identity changes
// (bridge restarted, revision reset and all) or the revision
// moves for a reason this page did not itself cause, the rail
// re-renders from the fresh payload and an open Settings or
// Federation room re-fetches through its OWN fetch/render path
// and re-renders — bridge truth, never a cached page copy, so
// a toggle in the room lands on the bridge's word and a
// refused flip degrades exactly as its door renders it (the
// switch gate). A stable revision costs one integer compare.
// Own writes are adopted, not converged on: settings POSTs
// through the wrapped fetch count as own causes, and the rev
// they produce is taken as seen when the poll next meets it —
// the acting window already re-rendered from its door answer.
var lastStateRev = null;
var lastBootId = null;
var convergeOwnWrites = 0;
var convergeCount = 0;
function convergeWrapFetch() {
  if (typeof window === "undefined" || !window.fetch || window.fetch.__converge388) return;
  var orig = window.fetch;
  var wrapped = function (url, o) {
    try {
      var u = String(url || "");
      var m = String((o && o.method) || "GET").toUpperCase();
      if (m === "POST" && (u.indexOf("/api/settings/") >= 0 || u.indexOf("/api/rowsown/act") >= 0 || u.indexOf("/api/federation") >= 0)) convergeOwnWrites++;
    } catch (e) {}
    return orig.apply(this, arguments);
  };
  wrapped.__converge388 = true;
  window.fetch = wrapped;
}
function convergeFromStatus(j) {
  convergeWrapFetch();
  if (!j || typeof j.stateRev !== "number" || typeof j.bootId !== "number") return false;
  var first = lastBootId === null;
  var changed = !first && (j.bootId !== lastBootId || j.stateRev !== lastStateRev);
  var own = changed && convergeOwnWrites > 0;
  if (changed && convergeOwnWrites > 0) convergeOwnWrites--;
  lastStateRev = j.stateRev; lastBootId = j.bootId;
  if (first || !changed || own) return false;
  convergeCount++;
  renderStatus(j);
  if (view === "Settings") {
    if (typeof fetchRowsLight === "function") { rowsLightState = null; rowsLightFetchTried = false; fetchRowsLight(); }
    if (typeof fetchSyncChoice === "function") fetchSyncChoice();
    if (typeof fetchDoorsSettings === "function") { doorsSettingsState = null; doorsDraft = null; fetchDoorsSettings(); }
    render();
  } else if (view === "Federation") {
    if (typeof federationFetchState === "function") { federationState = null; federationFetchState(); }
  }
  return true;
}
