"use strict";
// doors.js: The Doors board and its settings, and the Row content, seat and
// feed switches.

// The Doors dash (v0.6.27e, #374): the Row Board's uptime,
// at home in the Networking section. The bridge follows the
// board's published feed (nocturnerow.com/status.json) with
// the family discipline — validated, cached, refreshed off-
// thread, the fallback named — and composes it at /api/doors
// beside this seat's own witness (its bridge, its model
// server, its Mesh connection state and peers' last-seen,
// read from the Mesh machinery itself). Two witnesses,
// labeled, never merged. Display only: no control here acts
// on a door, and there is no switch on this page.
var doorsState = null;
var doorsFetching = false;
// v0.7.7e (#392): the standing payload's fetch book-
// keeping. doorsFetchedAt is when the payload on screen
// was fetched; doorsFetchFailed marks a missed fetch
// against the standing board, so its age and its stale
// telling stay honest across the silence until a fetch
// lands again. A failed fetch never clears the board.
var doorsFetchedAt = 0;
var doorsFetchFailed = false;
// v0.9.4e: the Doors paint key — the 60s tick repaints
// only when the board's answer actually moved (the same
// paint-on-change law as the Guardian's tick).
var doorsPaintKey = null;
function refreshDoors() {
  if (doorsFetching || CONFIG.backend !== "live") return;
  doorsFetching = true;
  fetch("/api/doors").then(function (r) { return r.json(); })
    .then(function (j) { doorsFetching = false; doorsState = j; doorsFetchedAt = Date.now(); doorsFetchFailed = false; var key = "ok:" + JSON.stringify(j); var changed = key !== doorsPaintKey; doorsPaintKey = key; if (changed && view === "Doors") render(); })
    .catch(function () { doorsFetching = false; doorsFetchFailed = true; var key = "err"; var changed = key !== doorsPaintKey; doorsPaintKey = key; if (changed && view === "Doors") render(); });
}
// The auto-refresh (v0.7.7e, #392): while the Doors
// view stands open, the dash re-asks on the board's own
// rhythm — sixty seconds, the watcher's tick and the
// public status page's cadence. The timer's life is
// reconciled in render(), the one place every view
// change passes through (the Guardian poll's law, Build
// 14 #156): armed exactly while the view stands on the
// live backend, cleared on leaving, and re-entry or a
// re-render never stacks a second timer. The tick
// re-checks the view itself, so a tick that races a
// view change fetches nothing.
var DOORS_REFRESH_MS = 60000;
var doorsTimer = null;
function doorsSyncTimer() {
  if (view === "Doors" && CONFIG.backend === "live") {
    if (!doorsTimer) doorsTimer = setInterval(function () { if (view === "Doors") refreshDoors(); }, DOORS_REFRESH_MS);
  } else if (doorsTimer) {
    clearInterval(doorsTimer);
    doorsTimer = null;
  }
}
function doorsStateWord(st) { return st === "up" ? "Up" : st === "down" ? "Down" : "Unknown"; }
function doorsDot(st) { return st === "up" ? "#34d399" : st === "down" ? "var(--red)" : "#8a93a3"; }
function doorsAgeText(ageSec) {
  if (ageSec === null || ageSec === undefined) return "of unknown age";
  if (ageSec < 90) return "just now";
  if (ageSec < 3600) return Math.round(ageSec / 60) + " min old";
  var h = Math.floor(ageSec / 3600), m = Math.round((ageSec % 3600) / 60);
  return h + " h " + m + " min old";
}
function doorsStampText(iso) {
  // v0.6.28e (#374 v2): the dash's absolute times render in
  // THIS seat's local time — the same instant, the
  // operator's own clock. The filed rule: absolute times in
  // the app are the operator's local times unless a surface
  // is explicitly a log. Display-layer only: the feed, the
  // caches, the derived states and every age/staleness
  // computation keep the instants they always kept; ages
  // keep rendering as ages. An unparseable stamp renders
  // as it stands rather than inventing a conversion.
  var d = new Date(String(iso || ""));
  if (isNaN(d.getTime())) return String(iso || "");
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
function doorsServiceCard(sv) {
  var h = "<div class='card doors-card'><div class='doors-card-head'><span class='dot' style='background:" + doorsDot(sv.state) + "'></span><b>" + esc(sv.name) + "</b><span class='doors-state' style='color:" + doorsDot(sv.state) + "'>" + doorsStateWord(sv.state) + "</span></div>";
  h += "<p style='color:var(--dim);margin-top:6px'>" + esc(sv.desc) + "</p>";
  h += "<div class='doors-ticks' role='img' aria-label='Tick history for " + esc(sv.name) + ": currently " + doorsStateWord(sv.state) + "'>" + sv.ticks.map(function (t) { return "<i class='" + esc(t.s) + "' title='" + esc(doorsStampText(t.t) + " — " + t.s + (t.note ? " — " + t.note : "")) + "'></i>"; }).join("") + "</div>";
  h += "<div class='doors-meta'>" + doorsStateWord(sv.state) + (sv.since ? " since " + esc(doorsStampText(sv.since)) : " — not checked yet") + (sv.flip ? " · last flip: " + esc(sv.flip.from) + " → " + esc(sv.state) + " at " + esc(doorsStampText(sv.flip.at)) : (sv.ticks.length ? " · no flip inside the board's window" : "")) + "</div>";
  var last = sv.ticks[sv.ticks.length - 1];
  if (last && (last.note || last.ms !== null)) h += "<div class='doors-meta'>Latest check: " + esc(last.note || "") + (last.ms !== null && last.ms !== undefined ? " · " + esc(String(last.ms)) + " ms" : "") + "</div>";
  h += "</div>";
  return h;
}
function doorsPageHtml() {
  var h = "<h3>Doors</h3>";
  h += "<p style='color:var(--dim)'>Doors, watched from two places at once: the <b>board</b> — whichever tracker board is active (the Row Board's published feed, your own feed, or a board of your own services that this seat probes itself; the card below names which) — and <b>this seat</b>, saying what it knows of itself. The two are labeled and never merged; where they disagree, both stand. Which board stands here is set in Settings → System → Doors — tracker board. Times on this dash are this seat's local times. Display only — nothing here opens, closes, or restarts a door.</p>";
  h += "<div class='row' style='margin-bottom:10px'><button class='ghost doors-refresh' id='doors-refresh' aria-label='Refresh the Doors dash'>Refresh</button></div>";
  if (CONFIG.backend !== "live") {
    h += "<div class='card'>The Doors dash runs through the live bridge — switch the backend to Live in Settings and this page reads the board's feed and this seat's own state.</div>";
    return h;
  }
  if (!doorsState && !doorsFetching) refreshDoors();
  if (!doorsState) { h += "<p style='color:var(--dim)'>Reading the doors…</p>"; return h; }
  var b = doorsState.board || {};
  // v0.6.28e (#374 v2): the board card renders the payload's
  // own title and witness — the Row Board in Default mode,
  // your feed in feed mode, your own board (probed by this
  // seat) in board mode. A self-made board is never dressed
  // as ours: the label is the bridge's word.
  h += "<h3 style='margin-top:16px'>" + (b.mode === "board" ? "This seat's board" : "The outside board") + "</h3>";
  var srcLine;
  if (b.source === "board") srcLine = "This seat probes these doors itself, on the board's cadence — the ticks below are its own." + (b.reason ? " " + esc(b.reason) + "." : "");
  else if (b.source === "none") srcLine = "Your feed does not stand yet — " + esc(b.reason || "no reason recorded") + ". Named, never silent.";
  else if (b.source === "live" && b.mode === "feed") srcLine = "Your feed, as it last published itself.";
  else if (b.source === "live") srcLine = "The live feed, as the watcher last published it.";
  else srcLine = "The live feed does not stand — this build's baked snapshot stands in (" + esc(b.reason || "no reason recorded") + "). Named, never silent.";
  var ageShown = b.ageSec;
  if (ageShown !== null && ageShown !== undefined && doorsFetchedAt) ageShown = ageShown + Math.max(0, (Date.now() - doorsFetchedAt) / 1000);
  var staleShown = b.stale || doorsFetchFailed;
  h += "<div class='card'><div class='doors-card-head'><b>" + esc(b.title || "Row Board") + "</b><span style='color:var(--dim);font-size:12px'>witness: " + esc(b.witness || "outside board") + "</span></div>" +
    "<div class='doors-meta'>" + srcLine + "</div>" +
    "<div class='doors-meta'>Board as of " + esc(doorsStampText(b.generated)) + " · " + esc(doorsAgeText(ageShown)) + (staleShown ? " · <b>stale</b> — health this old is history, not news" : "") + " · window of " + esc(String(b.window || 0)) + " checks per door</div></div>";
  h += "<div class='doors-grid' style='margin-top:10px'>" + ((b.services || []).length ? (b.services || []).map(doorsServiceCard).join("") : "<div class='card'>No doors stand on this board yet.</div>") + "</div>";
  var seat = doorsState.seat || {};
  var mesh = seat.mesh || {};
  h += "<h3 style='margin-top:16px'>This seat</h3>";
  h += "<div class='doors-grid'>";
  h += "<div class='card doors-card'><div class='doors-card-head'><span class='dot' style='background:#34d399'></span><b>This bridge</b><span class='doors-state' style='color:#34d399'>Up</span></div><p style='color:var(--dim);margin-top:6px'>The bridge answering this page — witness: this seat. Build " + esc((seat.bridge || {}).build || "") + ".</p></div>";
  var lf = seat.llamafile || {};
  h += "<div class='card doors-card'><div class='doors-card-head'><span class='dot' style='background:" + doorsDot(lf.state) + "'></span><b>Navi (the engine)</b><span class='doors-state' style='color:" + doorsDot(lf.state) + "'>" + doorsStateWord(lf.state) + "</span></div><p style='color:var(--dim);margin-top:6px'>The model server, by this seat's own health check — witness: this seat.</p></div>";
  h += "<div class='card doors-card'><div class='doors-card-head'><span class='dot' style='background:" + (mesh.enabled ? "#34d399" : "#8a93a3") + "'></span><b>Apex | Mesh</b><span class='doors-state' style='color:" + (mesh.enabled ? "#34d399" : "#8a93a3") + "'>" + esc(mesh.enabled ? (mesh.state || "on") : "off") + "</span></div>" +
    "<p style='color:var(--dim);margin-top:6px'>This seat's Mesh connection — the same state the Status rail carries, standing here beside the doors it serves. Witness: this seat.</p>" +
    (mesh.warning ? "<div class='doors-meta'>" + esc(mesh.warning) + "</div>" : "") +
    ((mesh.peers || []).length ? (mesh.peers || []).map(function (pr) { return "<div class='doors-meta'>" + esc(pr.name) + " — " + esc(pr.status) + (pr.lastProbeAgeSec !== null && pr.lastProbeAgeSec !== undefined ? " · last seen " + esc(String(pr.lastProbeAgeSec)) + " s ago" : " · never probed") + "</div>"; }).join("") : "<div class='doors-meta'>No paired machines.</div>") +
    "</div>";
  h += "</div>";
  return h;
}
function wireDoors() {
  var rb = document.getElementById("doors-refresh");
  if (rb) rb.onclick = function () { doorsState = null; refreshDoors(); if (view === "Doors") render(); };
}
// --- The tracker board's settings (v0.6.28e, #374 v2) -----
// Settings → System → "Doors — tracker board": which board
// the Doors dash watches. The switch gate applies in full:
// the card renders the bridge's stored settings (fetched
// from /api/doors, the same read the dash composes from),
// a save posts the whole desired settings and the card
// re-renders from the settings the bridge answers as
// STANDING — and a refusal (a half-filled row, a feed
// address that is not an http(s) URL) lands on this card in
// red with the reason named, the standing settings unmoved
// and named beside the draft. The Default button restores
// the built-in set — the Row Board — and clears any custom
// configuration in one click.
var doorsFoldOpen = false;
var doorsSettingsState = null;
var doorsSettingsFetching = false;
var doorsSettingsMsg = "";
var doorsSettingsMsgOk = false;
var doorsSettingsError = "";   // v0.9.3e: the settings load's named failure, painted on the card with a Retry
var doorsDraft = null;
function doorsModeLabel(m) { return m === "board" ? "your own board" : m === "feed" ? "your feed" : "the Row Board (Default)"; }
function doorsDraftFrom(st) {
  st = st || {};
  return { mode: st.mode || "default", feedUrl: st.feedUrl || "", services: (st.services || []).map(function (s) { return { name: s.name || "", desc: s.desc || "", target: s.target || "" }; }) };
}
function fetchDoorsSettings() {
  if (doorsSettingsFetching || CONFIG.backend !== "live") return;
  doorsSettingsFetching = true;
  // v0.9.3e: bounded, and the failure is named on the card
  // with a Retry — the old catch simply let go, leaving
  // "Reading the bridge's tracker settings…" standing until
  // some unrelated render happened to refire the load.
  fetchJsonBounded("/api/doors")
    .then(function (j) {
      doorsSettingsFetching = false;
      if (j && j.settings) { doorsSettingsState = j.settings; doorsSettingsError = ""; if (!doorsDraft) doorsDraft = doorsDraftFrom(j.settings); }
      if (view === "Settings") render();
    })
    .catch(function () { doorsSettingsFetching = false; doorsSettingsError = "The bridge did not answer the tracker-settings call — the Doors settings could not be read."; if (view === "Settings") render(); });
}
function doorsRetrySettings() { doorsSettingsError = ""; fetchDoorsSettings(); }
function doorsCollectDraft() {
  if (!doorsDraft) doorsDraft = doorsDraftFrom(doorsSettingsState);
  var sel = document.getElementById("doors-mode-sel");
  if (sel) doorsDraft.mode = sel.value;
  var fu = document.getElementById("doors-feed-url");
  if (fu) doorsDraft.feedUrl = fu.value;
  mainEl.querySelectorAll("[data-dsvc]").forEach(function (inp) {
    var i = Number(inp.getAttribute("data-dsvc")), f = inp.getAttribute("data-dfield");
    if (doorsDraft.services[i]) doorsDraft.services[i][f] = inp.value;
  });
  return doorsDraft;
}
function doorsSaveSettings(payload, okWord) {
  if (CONFIG.backend !== "live") { doorsSettingsMsg = "Tracker settings save through the live bridge — switch the backend to Live in Settings."; doorsSettingsMsgOk = false; render(); return; }
  fetch("/api/settings/doors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && j.ok && j.doors) {
        doorsSettingsState = j.doors;
        doorsDraft = doorsDraftFrom(j.doors);
        doorsSettingsMsg = okWord || ("Saved — the Doors dash now watches " + doorsModeLabel(j.doors.mode) + ".");
        doorsSettingsMsgOk = true;
        doorsState = null;
      } else {
        doorsSettingsMsg = (j && j.error) || "The tracker settings could not be saved.";
        doorsSettingsMsgOk = false;
      }
      render();
    })
    .catch(function () { doorsSettingsMsg = "The tracker settings could not be saved — the bridge did not answer."; doorsSettingsMsgOk = false; render(); });
}
// Row's Own Light (v0.6.29e): the weight switch's page
// half. The state rides /api/status (rowsOwnLight) and the
// card's own read (/api/rowsown/light — the setting plus
// the measured counts); the flip posts to
// /api/settings/rowsown-light and the switch renders the
// bridge's answer, never a local guess — the switch gate's
// page half, the Row's Own toggle's pattern. The race
// guard is the same shape as rowsOwnRev's: while a flip is
// in flight, a status poll that set out before it does not
// land its rowsOwnLight half.
var rowsLightState = null;
var rowsLightFetching = false;
var rowsLightFetchTried = false;
var rowsLightMsg = "";
var rowsLightError = "";   // v0.9.3e: the measure load's named failure, painted on the card (the toggle's own message line is rowsLightMsg, untouched)
var rowsLightRev = 0;
var rowsLightTogglePending = false;
// Row content notifications (v0.7.8e, #419): the Settings ->
// System switch's state — the bridge's stored answer, ridden
// in on /api/status (rowContentNotify) behind the same
// pending/rev race guard as Row's Own Light, and re-rendered
// from the POST's answer on a flip, never from a local guess.
var rowContentState = null;
var rowContentMsg = "";
var rowContentRev = 0;
var rowContentTogglePending = false;
// Seat (v0.7.9e, #426): who is at the controls — the bridge's
// answer, ridden in on /api/status (seat) behind the same
// pending/rev race guard as Row content notifications. A
// switch posts the door code and reloads on the bridge's ok,
// so seatSwitchPending only guards the POST itself; the poll
// never lands a seat slice while a switch is in flight.
var seatState = null;
var seatMsg = "";
var seatRev = 0;
var seatSwitchPending = false;
var seatCodeShown = "";
var seatCodeNote = "";
var chatFeedMsg = "";
var chatsScarMsg = "";
function fetchRowsLight() {
  if (rowsLightFetching || CONFIG.backend !== "live") return;
  rowsLightFetching = true;
  // v0.9.3e: bounded, and the failure path repaints too — the
  // old catch set the tried-latch but never rendered, so the
  // card's "Reading the bridge's measure…" line could stand
  // until some unrelated render. The failure is named on the
  // card's own message line.
  fetchJsonBounded("/api/persona/context-weight")
    .then(function (j) {
      rowsLightFetching = false;
      if (j && j.ok && j.contextWeight) {
        if (!rowsLightTogglePending) rowsLightState = j.contextWeight;
        rowsLightFetchTried = false;
        rowsLightError = "";
        if (view === "Settings") render();
      } else {
        // An answer without the setting (a malformed or
        // foreign answer): do NOT render-and-refetch —
        // the card auto-fetches only until an answer has
        // been tried, so this path lands once and stands.
        // (The render->fetch->render loop this guards
        // was caught by mobilerace1 in the v0.6.30e bake:
        // on the card's new Persona home, a light answer
        // in the feed's shape spun the view at full CPU.)
        rowsLightFetchTried = true;
        if (view === "Settings") render();
      }
    })
    .catch(function () {
      rowsLightFetching = false;
      rowsLightFetchTried = true;
      rowsLightError = "The bridge did not answer for the context-weight measure — the switch's state is unconfirmed, not changed.";
      if (view === "Settings") render();
    });
}
function rowsLightCardHtml() {
  // Build D: Light re-homed as the context-weight setting —
  // how much she carries standing vs. pulls per turn (#428
  // pull breadth). Not a flavor of anything; it stands
  // beside the Feed switch under Persona on its own merits.
  var on = !!(rowsLightState && rowsLightState.light);
  var h = "<div class='card'><h3>Context weight</h3>"
    + "<p style='color:var(--dim)'>How much she carries in her arms versus on the shelf. Same personality, same wit, same knowledge — what changes is only the carrying. Carrying light, her page digest, her music, and her talks index ride as short stubs that name what they shed; the whole of each stands on its shelf — her page store, the rotation table, the talks table — hers the moment a turn reaches for it, and her knowledge packs stay on the shelf the same way, pulled down when a question asks. Her feed is untouched either way: this setting trims what a digest weighs in her prompt, never the feed in the app or on her page. The talks feed also refreshes on a slower cycle. This setting belongs to this seat only; it is never synced to another.</p>"
    + "<div style='display:flex;align-items:center;gap:8px;margin-top:8px'><button class='switch' id='contextweight-toggle' role='switch' aria-checked='" + (on ? "true" : "false") + "' aria-label='Context weight — carry light'><span class='knob'></span></button><span><b>" + (on ? "On — she carries light, and pulls the rest per turn" : "Off — she carries the whole library standing") + "</b></span></div>";
  if (CONFIG.backend === "live" && rowsLightState === null && !rowsLightFetching && !rowsLightFetchTried) fetchRowsLight();
  if (CONFIG.backend === "live" && rowsLightState === null && !rowsLightFetchTried) h += "<p style='color:var(--dim);font-size:12px'>Reading the bridge's measure…</p>";
  if (rowsLightError) h += "<p style='color:var(--red);font-size:12px'>" + esc(rowsLightError) + "</p>";
  var c = rowsLightState && rowsLightState.counts;
  if (c) h += "<p class='mono' style='font-size:12px'>Standing prompt, measured by the bridge's own estimator on this seat: ~" + c.fullTokens + " tokens — carrying light, ~" + c.lightTokens + ". She keeps the difference: " + c.savedTokens + " tokens not hauled on every turn.</p>";
  if (rowsLightMsg) h += "<p style='color:var(--am);font-size:12px'>" + esc(rowsLightMsg) + "</p>";
  if (CONFIG.backend !== "live") h += "<p style='color:var(--dim);font-size:12px'>Mock mode: the switch saves through the live bridge — switch to Live to flip it.</p>";
  return h + "</div>";
}
function settingsDoorsHtml() {
  var h = "<details class='card' id='settings-doors'" + (doorsFoldOpen ? " open" : "") + " style='margin-top:10px'><summary style='cursor:pointer'><b>Doors — tracker board</b> <span style='color:var(--dim)'>(which board the Doors dash watches — yours to author)</span></summary>";
  h += "<p style='color:var(--dim)'>The Doors dash (Networking → Doors) watches one board of door states. <b>Default</b> is the Row Board: the outside watcher's published feed and the built-in service set. <b>Your own board</b>: you name your services — a name, its role, and a check target (an http(s) address, or a host:port) — and this seat probes them itself on the board's cadence, keeping the same window of checks; anything this seat cannot check reads <b>unknown</b>, never assumed. <b>Your feed</b>: point the dash at your own status feed published in the board's shape. The dash labels its source in every mode — a board you made is never dressed as the Row's. What stands here is what the bridge holds, and the dash renders the same board after a reload; a refused save says why, on this card, and changes nothing.</p>";
  if (CONFIG.backend === "live" && doorsSettingsState === null && !doorsSettingsFetching && !doorsSettingsError) fetchDoorsSettings();
  if (CONFIG.backend === "live" && doorsSettingsState === null && doorsSettingsError) { h += "<p style='color:var(--red)'>" + esc(doorsSettingsError) + "</p><button class='ghost' id='doors-retry'>Retry</button></details>"; return h; }
  if (CONFIG.backend === "live" && doorsSettingsState === null) { h += "<p style='color:var(--dim)'>Reading the bridge's tracker settings…</p></details>"; return h; }
  var st = doorsSettingsState || { mode: "default", feedUrl: "", services: [] };
  var d = doorsDraft || doorsDraftFrom(st);
  h += "<p style='font-size:12px'>Standing now: <b>" + esc(doorsModeLabel(st.mode)) + "</b>" + (st.mode === "feed" ? " — <span class='mono'>" + esc(st.feedUrl) + "</span>" : "") + (st.mode === "board" ? " — " + st.services.length + " service" + (st.services.length === 1 ? "" : "s") : "") + "</p>";
  h += "<label style='font-size:12px'>Tracker source<br><select id='doors-mode-sel' aria-label='Tracker source' style='min-height:44px'><option value='default'" + (d.mode === "default" ? " selected" : "") + ">Default — the Row Board</option><option value='board'" + (d.mode === "board" ? " selected" : "") + ">Your own board — this seat probes your services</option><option value='feed'" + (d.mode === "feed" ? " selected" : "") + ">Your feed — a status feed in the board's shape</option></select></label>";
  if (d.mode === "feed") {
    h += "<div style='margin-top:8px'><label style='font-size:12px'>Feed address<br><input class='grow' id='doors-feed-url' style='width:100%' aria-label='Your status feed address' placeholder='https://example.org/status.json' value='" + esc(d.feedUrl) + "'></label></div>";
  }
  if (d.mode === "board") {
    h += "<div id='doors-svc-rows'>";
    d.services.forEach(function (s, i) {
      h += "<div class='row' style='margin-top:6px;gap:6px'><input class='grow' data-dsvc='" + i + "' data-dfield='name' aria-label='Service name' placeholder='Name — e.g. Wiki' value='" + esc(s.name) + "'><input class='grow' data-dsvc='" + i + "' data-dfield='desc' aria-label='Service role' placeholder='Role — what it is' value='" + esc(s.desc) + "'><input class='grow' data-dsvc='" + i + "' data-dfield='target' aria-label='Check target' placeholder='Check — https://… or host:port' value='" + esc(s.target) + "'><button class='ghost' data-dsvcdel='" + i + "' aria-label='Remove this service'>Remove</button></div>";
    });
    h += "</div><div style='margin-top:8px'><button class='ghost' id='doors-svc-add'>Add a service</button></div>";
    h += "<p style='color:var(--dim);font-size:12px'>An http(s) target is up when it answers (any status under 500); a host:port is up when the port answers a connection. Each check gets eight seconds; a check this seat cannot perform reads unknown.</p>";
  }
  h += "<div style='margin-top:10px'><button class='act' id='doors-save' style='min-height:44px'>Save tracker settings</button> <button class='ghost' id='doors-default' style='min-height:44px'>Default — the Row Board</button></div>";
  if (doorsSettingsMsg) h += "<p style='font-size:12px;margin-top:6px;color:" + (doorsSettingsMsgOk ? "var(--green)" : "var(--red)") + "'>" + esc(doorsSettingsMsg) + "</p>";
  if (CONFIG.backend !== "live") h += "<p style='color:var(--dim);font-size:12px'>Mock mode: tracker settings save through the live bridge — switch to Live to author a board.</p>";
  return h + "</details>";
}
function wireDoorsSettings() {
  var f = document.getElementById("settings-doors");
  if (f) f.addEventListener("toggle", function () { doorsFoldOpen = f.open; });
  var sel = document.getElementById("doors-mode-sel");
  if (sel) sel.onchange = function () { doorsCollectDraft(); doorsDraft.mode = sel.value; render(); };
  var fu = document.getElementById("doors-feed-url");
  if (fu) fu.oninput = function () { if (doorsDraft) doorsDraft.feedUrl = fu.value; };
  mainEl.querySelectorAll("[data-dsvc]").forEach(function (inp) {
    inp.oninput = function () {
      if (!doorsDraft) doorsDraft = doorsDraftFrom(doorsSettingsState);
      var i = Number(inp.getAttribute("data-dsvc"));
      if (doorsDraft.services[i]) doorsDraft.services[i][inp.getAttribute("data-dfield")] = inp.value;
    };
  });
  mainEl.querySelectorAll("[data-dsvcdel]").forEach(function (b) { b.onclick = function () { doorsCollectDraft(); doorsDraft.services.splice(Number(b.getAttribute("data-dsvcdel")), 1); render(); }; });
  var add = document.getElementById("doors-svc-add");
  if (add) add.onclick = function () { doorsCollectDraft(); doorsDraft.services.push({ name: "", desc: "", target: "" }); render(); };
  var save = document.getElementById("doors-save");
  if (save) save.onclick = function () { doorsSaveSettings(doorsCollectDraft()); };
  var dflt = document.getElementById("doors-default");
  if (dflt) dflt.onclick = function () { doorsSaveSettings({ mode: "default" }, "Default restored — the Doors dash watches the Row Board again, and the custom configuration is cleared."); };
  var drt = document.getElementById("doors-retry");
  if (drt) drt.onclick = function () { doorsRetrySettings(); };
}
