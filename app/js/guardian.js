"use strict";
// guardian.js: Guardian's settings and state.

// Guardian (0.1.9e Build 14, issue #156): the face of the
// bridge's system monitor — the engine that protects Navi's
// headroom lives bridge-side and is always on with the bridge
// (headless included); this view is its window. State arrives
// from GET /api/guardian/state, polled every 3 seconds while
// the view is open (the app's live-refresh idiom: a timer that
// exists only while its view does, like the Updater's result
// poll), and the poll stops the moment the view changes —
// render() itself enforces that below. A refused fetch fails
// soft into the "Guardian unreachable" note over the view's
// static skeleton, never a throw: the skeleton (header, cards,
// settings form) renders from guardianState === null exactly
// as it renders from a live state.
var guardianState = null;    // live: last /api/guardian/state answer
var guardianError = false;   // the last poll was refused / unanswered
var guardianMsg = "";        // the settings save's verdict line
var guardianTimer = null;    // the 3s poll, only while the view is open
var guardianFetching = false;
function guardianStopPolling() { if (guardianTimer) { clearInterval(guardianTimer); guardianTimer = null; } }
function guardianFormFocused() { var ae = document.activeElement; return !!(ae && ae.id && String(ae.id).indexOf("guardian-") === 0); }
function guardianStartPolling() {
  if (guardianTimer) return;
  fetchGuardianState();
  guardianTimer = setInterval(function () {
    if (view !== "Guardian") { guardianStopPolling(); return; }
    fetchGuardianState();
  }, 3000);
}
// v0.9.4e: the Guardian paint key — the 3s tick repaints
// only when the answer actually moved (the shellPoll /
// War Room paint-on-change law, brought to this view: a
// tick that changes nothing renders nothing).
var guardianPaintKey = null;
function fetchGuardianState() {
  if (guardianFetching) return;
  guardianFetching = true;
  fetch("/api/guardian/state").then(function (r) { return r.json(); }).then(function (j) {
    guardianFetching = false;
    if (j && typeof j === "object") { guardianState = j; guardianError = false; }
    // A re-render mid-edit would strand the operator's typing
    // in the settings form — the fresh state waits for the
    // next natural render while any Guardian field holds focus.
    var key = "ok:" + JSON.stringify(guardianState) + ":" + guardianError;
    var changed = key !== guardianPaintKey;
    guardianPaintKey = key;
    if (changed && view === "Guardian" && !guardianFormFocused()) render();
  }).catch(function () {
    guardianFetching = false;
    guardianError = true;
    var key = "err";
    var changed = key !== guardianPaintKey;
    guardianPaintKey = key;
    if (changed && view === "Guardian" && !guardianFormFocused()) render();
  });
}
function guardianSaveSettings() {
  var cur = (guardianState && guardianState.settings) || {};
  var num = function (id, fallback) { var el = document.getElementById(id); var v = el ? parseFloat(el.value) : NaN; return isNaN(v) ? (typeof fallback === "number" ? fallback : 0) : v; };
  var chk = function (id, fallback) { var el = document.getElementById(id); return el ? !!el.checked : !!fallback; };
  var ta = document.getElementById("guardian-expendable");
  var names = ta ? ta.value.split("\n").map(function (s) { return s.trim(); }).filter(function (s) { return !!s; }) : [];
  // The full settings object: every key the bridge holds rides
  // back, with the form's edits laid over it.
  var settings = {};
  Object.keys(cur).forEach(function (k) { settings[k] = cur[k]; });
  settings.enabled = chk("guardian-enabled", cur.enabled);
  settings.reserveMb = num("guardian-reserve", cur.reserveMb);
  settings.sampleSeconds = num("guardian-sample", cur.sampleSeconds);
  settings.slowGenSeconds = num("guardian-slowgen", cur.slowGenSeconds);
  settings.cpuCapPercent = num("guardian-cpu-cap", cur.cpuCapPercent);
  settings.killEnabled = chk("guardian-kill-enabled", cur.killEnabled);
  settings.expendable = names;
  settings.warnAfterSeconds = num("guardian-warn-after", cur.warnAfterSeconds);
  settings.killGraceSeconds = num("guardian-kill-grace", cur.killGraceSeconds);
  fetch("/api/guardian/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && typeof j === "object") { guardianState = (j.state && typeof j.state === "object") ? j.state : j; guardianError = false; }
    guardianMsg = "Guardian settings saved — the Guardian is working to them now.";
    if (view === "Guardian") render();
  }).catch(function () {
    guardianMsg = "The settings could not be saved — the bridge didn't answer, so nothing was changed.";
    if (view === "Guardian") render();
  });
}
function guardianNum(v) { return v == null || v === "" || isNaN(Number(v)) ? "—" : String(Math.round(Number(v))); }
function guardianTs(ts) {
  if (ts == null || ts === "") return "";
  if (typeof ts === "number") {
    var d = new Date(ts > 1e12 ? ts : ts * 1000);
    return isNaN(d.getTime()) ? String(ts) : d.toLocaleString();
  }
  return String(ts);
}
function guardianPressureInfo(p) {
  if (p === "ok") return { cls: "guardian-chip-ok", label: "OK", words: "Comfortable — Navi has room to think." };
  if (p === "tight") return { cls: "guardian-chip-tight", label: "Tight", words: "Memory is tight — getting close to the reserve Navi needs." };
  if (p === "critical") return { cls: "guardian-chip-critical", label: "Critical", words: "Critical — the Guardian is acting to protect Navi's headroom." };
  return { cls: "", label: "Unknown", words: "No report yet — the Guardian has not answered." };
}
function guardianHtml() {
  var st = guardianState;
  var set = (st && st.settings) || {};
  var pi = guardianPressureInfo(st ? st.pressure : null);
  var reserve = st && st.reserveMb != null ? st.reserveMb : set.reserveMb;
  var expendable = Array.isArray(set.expendable) ? set.expendable : (st && Array.isArray(st.expendable) ? st.expendable : []);
  var mesh = (st && st.mesh) || {};
  var meshPeers = typeof mesh.peers === "number" ? mesh.peers : (Array.isArray(mesh.peers) ? mesh.peers.length : 0);
  var h = "<div class='guardian-view'>";
  h += "<h3>Guardian</h3>";
  h += "<p style='color:var(--dim)'>The system monitor that protects Navi's headroom: it watches this machine's memory and Navi's own footprint, and when other work crowds her out it climbs a ladder — watch, warn, throttle, and only ever as a last resort, kill — and only a process you have named expendable below. The Guardian itself runs with the bridge, even headless; this page is its face.</p>";
  if (guardianError) h += "<div class='card guardian-unreachable' style='border-color:var(--am);color:var(--am)'>Guardian unreachable — the bridge did not answer /api/guardian/state. The cards below show the Guardian's shape; its live numbers land here when the bridge answers.</div>";
  if (guardianMsg) h += "<p>" + esc(guardianMsg) + "</p>";
  // Summary
  h += "<div class='card guardian-card guardian-summary'><h3>Guardian — summary</h3>";
  h += "<div><span class='guardian-chip " + pi.cls + "'>" + esc(pi.label) + "</span> <span>" + esc(pi.words) + "</span></div>";
  h += "<div class='guardian-stats'>";
  h += "<div class='guardian-stat'><span class='guardian-k'>Free RAM</span><b>" + guardianNum(st ? st.freeMb : null) + " MB</b> <span style='color:var(--dim)'>free · reserve is " + guardianNum(reserve) + " MB</span></div>";
  h += "<div class='guardian-stat'><span class='guardian-k'>Navi's footprint</span><b>" + guardianNum(st ? st.llamafileRssMb : null) + " MB</b> <span style='color:var(--dim)'>held by navi.llamafile</span></div>";
  h += "<div class='guardian-stat'><span class='guardian-k'>Generating</span>" + (st && st.generating ? "<b style='color:var(--cy)'>Generating now</b> <span style='color:var(--dim)'>— Navi is writing a reply</span>" : "<span>Not generating right now</span>") + "</div>";
  h += "<div class='guardian-stat'><span class='guardian-k'>Guardian</span>" + (st && st.enabled === false ? "<span>The Guardian is <b>off</b> — turn it on in the settings below.</span>" : "<span>On watch over this machine.</span>") + "</div>";
  h += "</div>";
  h += mesh.enabled
    ? "<p style='margin-top:10px'><b>Apex | Mesh</b> <span style='color:var(--dim)'>is on — borrowing is available from " + meshPeers + " paired machine" + (meshPeers === 1 ? "" : "s") + " if this machine runs short; the Guardian can lean on the Mesh before it ever leans on a local process.</span></p>"
    : "<p style='margin-top:10px'><b>Apex | Mesh</b> <span style='color:var(--dim)'>is off — the Guardian is working locally only, with this machine's own memory.</span></p>";
  h += "</div>";
  // Live watch
  var top = st && Array.isArray(st.top) ? st.top : [];
  h += "<div class='card guardian-card guardian-watch'><h3>Live watch</h3>";
  h += "<p style='color:var(--dim)'>The heaviest processes on this machine right now, sampled by the Guardian. Navi's own house is marked; everything else is a guest — dimmed, watched, and never actionable from here.</p>";
  h += "<div class='guardian-table-wrap'><table class='guardian-table'><thead><tr><th>Process</th><th class='guardian-pid-col'>PID</th><th>CPU %</th><th>Memory (MB)</th><th>State</th></tr></thead><tbody>";
  if (top.length) {
    h += top.map(function (p) {
      return "<tr class='guardian-row" + (p.ours ? "" : " guardian-foreign") + "'><td><b>" + esc(p.name || "—") + "</b>" + (p.ours ? " <span class='guardian-badge guardian-badge-ours'>Navi / Apex</span>" : "") + "</td><td class='guardian-pid-col mono'>" + esc(p.pid == null ? "—" : String(p.pid)) + "</td><td class='mono'>" + guardianNum(p.cpu) + "</td><td class='mono'>" + guardianNum(p.rssMb) + "</td><td>" + (p.throttled ? "<span class='guardian-badge'>Throttled</span>" : "<span style='color:var(--dim)'>—</span>") + "</td></tr>";
    }).join("");
  } else {
    h += "<tr class='guardian-row'><td colspan='5' style='color:var(--dim)'>No processes reported yet — the Guardian's first sample lands here.</td></tr>";
  }
  h += "</tbody></table></div></div>";
  // Learned offenders
  var offenders = st && Array.isArray(st.offenders) ? st.offenders : [];
  h += "<div class='card guardian-card guardian-offenders'><h3>Learned offenders</h3>";
  if (offenders.length) {
    h += "<p style='color:var(--dim)'>Processes that have collided with Navi before — counted, not modeled. The Guardian learns this machine by keeping score.</p>";
    h += "<div class='guardian-table-wrap'><table class='guardian-table'><thead><tr><th>Process</th><th>Seen</th><th>Collisions</th><th>Warns</th><th>Throttles</th><th>Kills</th></tr></thead><tbody>";
    h += offenders.map(function (o) {
      return "<tr class='guardian-row'><td><b>" + esc(o.name || "—") + "</b>" + (o.lastSeen ? "<br><span style='color:var(--dim);font-size:11px'>last seen " + esc(guardianTs(o.lastSeen)) + "</span>" : "") + "</td><td class='mono'>" + guardianNum(o.seen) + "</td><td class='mono'>" + guardianNum(o.collisions) + "</td><td class='mono'>" + guardianNum(o.warns) + "</td><td class='mono'>" + guardianNum(o.throttles) + "</td><td class='mono'>" + guardianNum(o.kills) + "</td></tr>";
    }).join("");
    h += "</tbody></table></div>";
  } else {
    h += "<p style='color:var(--dim)'>Nothing has collided with Navi yet — the Guardian is still learning this machine.</p>";
  }
  h += "</div>";
  // Settings
  var sv = function (v) { return v == null ? "" : esc(String(v)); };
  h += "<div class='card guardian-card guardian-settings'><h3>Guardian settings</h3>";
  h += "<label class='guardian-check'><input type='checkbox' id='guardian-enabled'" + (set.enabled !== false ? " checked" : "") + "> <span><b>Guardian enabled</b> — watch this machine and protect Navi's headroom</span></label>";
  h += "<div class='guardian-fields'>";
  h += "<label for='guardian-reserve'>Reserve (MB) — free RAM kept for Navi<input class='guardian-in' id='guardian-reserve' type='number' min='0' step='1' value='" + sv(set.reserveMb) + "'></label>";
  h += "<label for='guardian-sample'>Sample every (seconds)<input class='guardian-in' id='guardian-sample' type='number' min='1' step='1' value='" + sv(set.sampleSeconds) + "'></label>";
  h += "<label for='guardian-slowgen'>Slow generation (seconds) — a reply slower than this counts against the machine<input class='guardian-in' id='guardian-slowgen' type='number' min='0' step='1' value='" + sv(set.slowGenSeconds) + "'></label>";
  h += "<label for='guardian-cpu-cap'>CPU cap (%) — the ceiling the Guardian throttles offenders to<input class='guardian-in' id='guardian-cpu-cap' type='number' min='1' max='100' step='1' value='" + sv(set.cpuCapPercent) + "'></label>";
  h += "<label for='guardian-warn-after'>Warn after (seconds) of crowding<input class='guardian-in' id='guardian-warn-after' type='number' min='0' step='1' value='" + sv(set.warnAfterSeconds) + "'></label>";
  h += "<label for='guardian-kill-grace'>Kill grace (seconds) after a final warning<input class='guardian-in' id='guardian-kill-grace' type='number' min='0' step='1' value='" + sv(set.killGraceSeconds) + "'></label>";
  h += "</div>";
  h += "<label class='guardian-check'><input type='checkbox' id='guardian-kill-enabled'" + (set.killEnabled ? " checked" : "") + "> <span><b>Killing enabled</b> — as a last resort, the Guardian may kill a process named expendable below</span></label>";
  h += "<label for='guardian-expendable' style='display:block;font-size:12px;color:var(--dim);margin-top:10px'>Expendable processes — the ONLY names the Guardian may ever kill; ships empty on purpose<textarea class='guardian-expendable' id='guardian-expendable' rows='5' placeholder='One process name per line — leave this empty and the Guardian can never kill anything'>" + esc(expendable.join("\n")) + "</textarea></label>";
  h += "<p style='color:var(--dim);font-size:12px'>Killing never happens to anything not on that list — not Navi, not Apex, not a stranger the Guardian merely dislikes. With the list empty, the Guardian can watch, warn, and throttle, but it can never kill.</p>";
  h += "<button type='button' class='act guardian-save' id='guardian-save'>Save Guardian settings</button>";
  h += "</div>";
  // Action log
  var log = st && Array.isArray(st.log) ? st.log.slice().reverse() : [];
  h += "<div class='card guardian-card guardian-log-card'><h3>Action log</h3>";
  if (log.length) {
    h += "<ul class='guardian-log'>" + log.map(function (e) {
      return "<li><span class='mono' style='color:var(--dim);font-size:11px'>" + esc(guardianTs(e.ts)) + "</span> <b>" + esc(e.kind || "") + "</b> " + esc(e.text || "") + (e.name ? " <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(e.name) + (e.pid != null ? " · pid " + esc(String(e.pid)) : "") + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
  } else {
    h += "<p style='color:var(--dim)'>No Guardian actions yet — when the Guardian warns, throttles, or kills, the receipt lands here.</p>";
  }
  h += "</div>";
  h += "</div>";
  return h;
}
