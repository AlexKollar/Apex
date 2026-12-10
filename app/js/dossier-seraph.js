"use strict";
// dossier-seraph.js: The dossier's state, Seraph (the passive sensor), and the
// dossier view.

// -- The Dossier (v0.5.6e, #260): one dossier, many doors --
// Casework -> The Dossier, the people-finding app. Tabs
// across the top — Person / Username / Email / Phone /
// Photo — are keys into the SAME dossier object; the bridge
// runs the lookups (public, passive, keyless; every result
// cited; absence named), the page is the view, and Navi
// runs the same machinery from chat (her runs land in the
// history below like the operator's). Markdown is RENDERED
// here (mdToHtml, the #265 escape-first road), never raw.
var dzState = null, dzFetching = false, dzTab = "person";
var dzMsg = "", dzMsgOk = false;
// v0.5.9e (#280): the delete arm — the element id whose
// confirm strip stands open, and the optional reason typed
// into it. The confirm names the blast radius before it
// fires; the reason, if given, rides the custody lines.
var dzDelArm = "", dzDelReason = "";
var DZ_KIND_ORDER = ["person", "username", "email", "phone", "photo", "courts", "business", "license", "archive", "address", "record"];
function dzElementLabel(e) { return e.kind === "record" ? "the record" : e.kind + ": " + e.key; }
var DZ_TABS = [["person", "Person"], ["username", "Username"], ["email", "Email"], ["phone", "Phone"], ["photo", "Photo"], ["courts", "Courts"], ["business", "Business"], ["license", "License"], ["archive", "Archive"], ["address", "Address"]];
// v0.5.15e (#290): the query builder's composed plan —
// shown in the open, fired only on the confirm press.
var dzPlan = null;

// SIEM -> Seraph, the SIEM suite (#335; the floor, #153).
// Round one is standard Apex, manageable whole from DHD: the
// seat's role, the registry, per-sensor dashboards and the SSH
// tab all live on this one view. State rides GET
// /api/seraph/state; every act rides POST /api/seraph/act.
var srState = null, srFetching = false, srSensor = "", srTab = "dash";
var srMuteMsg = "", srMutePending = false;
var srMsg = "", srMsgOk = true, srSshTimer = null, srSshSince = 0, srSshChat = "";
function srGlyph(size) {
  return "<svg aria-hidden='true' width='" + size + "' height='" + size + "' viewBox='0 0 48 48'><path fill='#e9a13b' d='M11 35.5C6.2 30.6 4.4 23.8 6.1 16.4c1.3 2.8 3 4.7 5.3 5.9-1-3.1-1.1-6.4-.4-9.8 2.5 4.2 4.2 10.4 4.6 17z'/><path fill='#e9a13b' transform='translate(48 0) scale(-1 1)' d='M11 35.5C6.2 30.6 4.4 23.8 6.1 16.4c1.3 2.8 3 4.7 5.3 5.9-1-3.1-1.1-6.4-.4-9.8 2.5 4.2 4.2 10.4 4.6 17z'/><circle cx='24' cy='24' r='14.5' fill='none' stroke='#14b8a6' stroke-width='4'/><circle cx='24' cy='24' r='8.6' fill='none' stroke='#14b8a6' stroke-width='3.6'/><path fill='#e9a13b' d='M24 17.2c2.3 3.4 4.4 5.5 4.4 8.4a4.4 4.4 0 1 1-8.8 0c0-2.9 2.1-5 4.4-8.4z'/></svg>";
}
function srCeremonial(size) {
  // The winged eye — Seraph's ceremonial mark, for full-size
  // surfaces only (sensor page heroes, the sensor edition's
  // splash when it comes). Six wings, one eye, gold on teal.
  var w = "";
  [-1, 1].forEach(function (s) {
    [0, 1, 2].forEach(function (i) {
      var a = -38 + i * 30;
      w += "<path fill='#14b8a6' opacity='" + (0.95 - i * 0.22) + "' transform='translate(60 40) scale(" + s + " 1) rotate(" + a + ")' d='M6 -4C20 -14 34 -16 44 -12C36 -4 22 0 8 2Z'/>";
    });
  });
  return "<svg aria-hidden='true' width='" + size + "' height='" + Math.round(size * 0.66) + "' viewBox='0 0 120 80'>" + w +
    "<path fill='none' stroke='#e9a13b' stroke-width='3.4' d='M22 40C34 20 46 12 60 12s26 8 38 28c-12 20-24 28-38 28S34 60 22 40Z'/>" +
    "<circle cx='60' cy='40' r='12.5' fill='#e9a13b'/><circle cx='60' cy='40' r='5.6' fill='#0b0f14'/></svg>";
}
function srWhen(ts) { return ts ? new Date(ts * 1000).toLocaleString() : "never"; }
function refreshSeraph(rerender) {
  if (CONFIG.backend !== "live" || srFetching) return;
  srFetching = true;
  fetch("/api/seraph/state")
    .then(function (r) { return r.json(); })
    .then(function (j) { srFetching = false; if (j && j.ok) srState = j; if (rerender !== false && view === "Seraph") render(); })
    .catch(function () { srFetching = false; });
}
function seraphAct(action, body, done) {
  if (CONFIG.backend !== "live") { srMsg = "Seraph runs through the live bridge."; srMsgOk = false; render(); return; }
  var payload = { action: action };
  Object.keys(body || {}).forEach(function (k) { payload[k] = body[k]; });
  fetch("/api/seraph/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && j.ok === false) { srMsg = j.error || "The bridge did not answer that act."; srMsgOk = false; }
      else { srMsg = ""; if (done) done(j); }
      refreshSeraph(true);
    })
    .catch(function () { srMsg = "The bridge did not answer that act."; srMsgOk = false; if (view === "Seraph") render(); });
}
function seraphHtml() {
  var h = "<div id='seraph-root'>";
  h += "<div class='row' style='align-items:center;gap:10px'>" + srGlyph(34) + "<h3 style='margin:0'>Seraph · the watch floor</h3></div>";
  h += "<p style='color:var(--dim)'>The SIEM suite: sensors watching their segments, detections in Navi's voice, evidence that files itself into cases. A sensor sees the network it is plugged into — no more, and it says so.</p>";
  if (srMsg) h += "<p style='color:" + (srMsgOk ? "var(--cy)" : "#f57c7c") + "'>" + esc(srMsg) + "</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>Seraph runs through the live bridge — switch the backend to Live in Settings. The shape below is the suite's.</div></div>"; return h; }
  if (!srState) { if (!srFetching) refreshSeraph(true); h += "<div class='card'>Calling the watch floor…</div></div>"; return h; }
  if (srSensor) { h += srSensorHtml(); h += "</div>"; return h; }
  var st = srState.settings || {};
  // This seat.
  h += "<div class='card'><b>This seat</b>" + (st.muted ? " <b style='color:var(--am)'>· SERAPH MUTED</b>" : "") + " <span style='color:var(--dim);font-size:12px'>— Seraph is a configuration of Apex: this seat's role is yours to set.</span>";
  h += "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'><label>Role <select id='sr-role' aria-label='This seat's Seraph role'><option value='console'" + (st.role === "console" ? " selected" : "") + ">Console — watch other sensors</option><option value='sensor'" + (st.role === "sensor" ? " selected" : "") + ">Sensor — watch this segment</option><option value='both'" + (st.role === "both" ? " selected" : "") + ">Both</option></select></label>";
  h += "<label>Retention (days) <input id='sr-ret' type='number' min='1' max='365' value='" + esc(String(st.retentionDays || 30)) + "' style='width:70px' aria-label='Retention in days'></label>";
  h += "<label>Sleep window <input id='sr-sleep1' type='text' value='" + esc(st.sleepStart || "01:00") + "' style='width:58px' aria-label='Sleep window start'> – <input id='sr-sleep2' type='text' value='" + esc(st.sleepEnd || "05:00") + "' style='width:58px' aria-label='Sleep window end'></label>";
  h += "<label>Console node id <input id='sr-console' type='text' value='" + esc(st.consoleNode || "") + "' placeholder='(reports stay home)' style='width:170px' aria-label='Console node id for reports'></label></div>";
  h += "<div class='row' style='margin-top:8px;gap:8px'><button class='act' id='sr-role-save'>Save seat</button>" + (st.role !== "console" ? "<button class='ghost' id='sr-collect'>Collect now</button>" : "") + "<button class='ghost' id='sr-refresh'>Refresh</button></div>";
  h += "<div class='row' style='margin-top:8px;gap:8px;align-items:center'><span class='grow'><b>Mute Seraph</b> <span style='color:var(--dim);font-size:12px'>" + (st.muted ? "— muted: she watches on, silent; no chat word, no bell record, until you unmute — and the backlog never bursts." : "— she speaks as findings earn it: the first word, then the hourly aggregate.") + "</span></span><button id='sr-mute-toggle' class='switch" + (st.muted ? " on" : "") + "' role='switch' aria-checked='" + (st.muted ? "true" : "false") + "' aria-label='Mute Seraph' type='button'><span class='knob'></span></button></div>" + (srMuteMsg ? "<p style='color:#f57c7c'>" + esc(srMuteMsg) + "</p>" : "") + "</div>";
  // Sensors.
  h += "<div class='card'><b>Sensors</b> <span style='color:var(--dim);font-size:12px'>— registered here, each watching its own segment. PIA registers as the first remote sensor when she ships.</span>";
  var sensors = srState.sensors || [];
  if (!sensors.length) h += "<p style='color:var(--dim)'>No sensors yet. Give this seat the sensor role above, or register a remote sensor below.</p>";
  sensors.forEach(function (s) {
    var snap = s.lastSnapshot;
    h += "<div class='card' style='margin-top:8px'><div class='row' style='gap:8px;align-items:center'><b class='grow'>" + esc(s.name) + "</b><span style='color:var(--dim);font-size:12px'>" + esc(s.kind) + (s.state === "revoked" ? " · REVOKED" : "") + (s.state === "removed" ? " · REMOVED" : "") + "</span></div>";
    h += "<div style='color:var(--dim);font-size:12px'>Last seen " + srWhen(s.lastSeen) + (snap ? " · " + snap.assets + " hosts · " + snap.listeners + " listeners" : " · no picture yet") + (s.openDetections ? " · <b style='color:var(--am)'>" + s.openDetections + " open detection(s)</b>" : "") + (s.vantage ? "<br>Vantage: " + esc(s.vantage) : "") + (s.kind === "self" && s.lastReportOutcome ? "<br>Last report home: " + esc(s.lastReportOutcome) + " · " + srWhen(s.lastReportAt) + (s.lastReportConsole ? " · to " + esc(String(s.lastReportConsole).slice(0, 12)) + "…" : "") : "") + "</div>";
    h += "<div class='row' style='margin-top:6px;gap:8px'><button class='act' data-sropen='" + esc(s.id) + "'>Open</button>" + (s.state !== "revoked" && s.kind !== "self" ? "<button class='ghost' data-srrevoke='" + esc(s.id) + "'>Revoke</button>" : "") + (s.state !== "removed" && s.kind !== "self" ? "<button class='ghost' data-srremove='" + esc(s.id) + "'>Remove</button>" : "") + "</div></div>";
  });
  h += "<div class='row' style='margin-top:10px;flex-wrap:wrap;gap:8px'><input id='sr-reg-name' type='text' placeholder='Sensor name — e.g. PIA · Branch office' aria-label='Sensor name'><input id='sr-reg-addr' type='text' placeholder='Address (for SSH)' aria-label='Sensor address'><input id='sr-reg-user' type='text' placeholder='SSH user' aria-label='SSH user'><input id='sr-reg-port' type='number' min='1' max='65535' placeholder='SSH port (22)' aria-label='SSH port'><input id='sr-reg-node' type='text' placeholder='Mesh node id' aria-label='Mesh node id'><input id='sr-reg-vantage' type='text' placeholder='Vantage — the segment it watches' aria-label='Sensor vantage'></div><button class='ghost' id='sr-register' style='margin-top:8px'>Register sensor</button></div>";
  // Watchlist.
  var wl = srState.watchlist || [];
  h += "<div class='card'><b>Watchlist</b> <span style='color:var(--dim);font-size:12px'>— matched on the sensor itself; the list never leaves this machine (the Wire's declared list matches too). Only matches travel.</span><div style='margin-top:6px'>" +
    (wl.length ? wl.map(function (t) { return "<span class='mono' style='margin-right:10px'>" + esc(t) + " <button class='ghost' data-srwlremove='" + esc(t) + "' aria-label='Remove " + esc(t) + "'>×</button></span>"; }).join("") : "<span style='color:var(--dim)'>Nothing watched yet.</span>") +
    "</div><div class='row' style='margin-top:8px;gap:8px'><input id='sr-wl-add' type='text' placeholder='IP or name to watch' aria-label='Watchlist term'><button class='ghost' id='sr-wl-addbtn'>Watch it</button></div></div>";
  // Detections.
  h += srDetectionsHtml((srState.detections || []), "");
  h += "</div>";
  return h;
}
function srDetectionsHtml(dets, sensorId) {
  var names = {};
  (srState.sensors || []).forEach(function (s) { names[s.id] = s.name; });
  var list = dets.filter(function (d) { return !sensorId || d.sensorId === sensorId; });
  var h = "<div class='card'><b>Detections</b>";
  if (!list.length) { h += "<p style='color:var(--dim)'>Nothing yet — the floor is quiet.</p></div>"; return h; }
  list.slice(0, 50).forEach(function (d) {
    h += "<div class='card' style='margin-top:8px'><div class='row' style='gap:8px'><b class='grow'>" + esc(d.title) + "</b><span style='color:var(--dim);font-size:12px'>" + esc(d.state) + "</span></div>";
    h += "<div style='color:var(--dim);font-size:12px'>" + esc(names[d.sensorId] || d.sensorId) + " · " + srWhen(d.ts) + " · " + esc(d.kind) + "</div>";
    h += "<p style='margin:6px 0'>" + esc(d.detail) + "</p>";
    if (d.state === "open") h += "<div class='row' style='gap:8px'><button class='act' data-srfile='" + esc(d.id) + "'>File as case</button><button class='ghost' data-srdismiss='" + esc(d.id) + "'>Dismiss</button></div>";
    if (d.state === "filed" && d.caseSlug) h += "<div style='color:var(--dim);font-size:12px'>Filed as case <span class='mono'>" + esc(d.caseSlug) + "</span></div>";
    h += "</div>";
  });
  h += "</div>";
  return h;
}
function srSensorHtml() {
  var s = null;
  (srState.sensors || []).forEach(function (x) { if (x.id === srSensor) s = x; });
  if (!s) { srSensor = ""; return "<div class='card'>That sensor is gone. <button class='ghost' id='sr-back'>Back</button></div>"; }
  var h = "<div class='row' style='gap:10px;align-items:center'><button class='ghost' id='sr-back'>← Sensors</button>" + srCeremonial(64) + "<div><b>" + esc(s.name) + "</b><div style='color:var(--dim);font-size:12px'>" + esc(s.kind) + " · last seen " + srWhen(s.lastSeen) + (s.state === "revoked" ? " · REVOKED (tombstone)" : "") + "</div></div></div>";
  h += "<div class='tabbar' role='tablist' aria-label='Sensor sections' style='margin:10px 0'><button class='" + (srTab === "dash" ? "act" : "ghost") + "' data-srtab='dash'>Dashboard</button><button class='" + (srTab === "ssh" ? "act" : "ghost") + "' data-srtab='ssh'>SSH</button></div>";
  if (srTab === "ssh") { h += srSshHtml(s); return h; }
  var snap = s.lastSnapshot;
  if (!snap) { h += "<div class='card'>No picture yet — this sensor has not reported. When it collects, its segment appears here.</div>"; return h; }
  h += "<div class='card'><b>The picture</b> <span style='color:var(--dim);font-size:12px'>as of " + srWhen(snap.ts) + "</span><div class='row' style='gap:16px;margin-top:6px;flex-wrap:wrap'><span><b>" + snap.assets + "</b> hosts</span><span><b>" + snap.conns + "</b> connections</span><span><b>" + snap.listeners + "</b> listeners</span></div>";
  if (snap.gaps && snap.gaps.length) h += "<p style='color:var(--am);font-size:12px'>Vantage gaps: " + snap.gaps.map(esc).join("; ") + "</p>";
  if (snap.remotes && snap.remotes.length) { h += "<p style='color:var(--dim);font-size:12px'>Top talkers: " + snap.remotes.slice(0, 8).map(function (r) { return esc(r.ip) + ":" + r.port + " (" + r.count + ")"; }).join(" · ") + "</p>"; }
  h += "</div>";
  var inv = snap.assetList || [];
  h += "<div class='card'><b>Inventory</b>" + (inv.length ? inv.map(function (a) { return "<div class='row' style='gap:8px;font-size:13px'><span class='grow'>" + esc(a.name || a.ip) + "</span><span class='mono' style='color:var(--dim)'>" + esc(a.ip) + "</span><span class='mono' style='color:var(--dim)'>" + esc(a.mac) + "</span></div>"; }).join("") : "<p style='color:var(--dim)'>No hosts in the last picture.</p>") + "</div>";
  var lis = snap.listenerList || [];
  h += "<div class='card'><b>Listening services</b>" + (lis.length ? lis.map(function (l) { return "<div class='mono' style='font-size:13px'>" + esc(l.ip) + ":" + l.port + "/" + esc(l.proto) + "</div>"; }).join("") : "<p style='color:var(--dim)'>None seen.</p>") + "</div>";
  h += srDetectionsHtml((srState.detections || []), s.id);
  return h;
}
function srSshHtml(s) {
  var h = "<div class='card'><b>SSH — " + esc(s.name) + "</b><p style='color:var(--dim);font-size:13px'>Your own key, your own session, opened by hand. Seraph keeps no standing session and stores no credential; the session runs in this seat's shell machinery, and closing the tab ends it.</p>";
  if (s.kind === "self") { h += "<p>This sensor is this seat itself — its shell is the one in Chat's CLI mode.</p></div>"; return h; }
  if (!s.address) { h += "<p>No address on this sensor's record — register one to open a session.</p></div>"; return h; }
  h += "<div class='row' style='gap:8px;align-items:center'><button class='act' id='sr-ssh-open'>Open SSH session</button><button class='ghost' id='sr-ssh-close'>Close</button><label style='color:var(--dim);font-size:12px'>Port <input id='sr-ssh-port' type='number' min='1' max='65535' value='" + (s.sshPort || 22) + "' style='width:84px' aria-label='SSH port for this sensor'></label></div>";
  h += "<pre id='sr-term' class='mono' style='margin-top:10px;background:#0b0f14;color:#c9e8e2;border-radius:8px;padding:10px;min-height:220px;max-height:420px;overflow:auto;font-size:12px;white-space:pre-wrap'></pre>";
  h += "<div class='row' style='gap:8px;margin-top:8px'><input class='grow mono' id='sr-ssh-line' type='text' placeholder='Type a line, Enter sends it' aria-label='SSH input line'><button class='ghost' id='sr-ssh-send'>Send</button></div></div>";
  return h;
}
function srPollSsh() {
  if (view !== "Seraph" || srTab !== "ssh" || !srSshChat) return;
  fetch("/api/shell/session/state?chatId=" + encodeURIComponent(srSshChat) + "&since=" + srSshSince)
    .then(function (r) { return r.json(); })
    .then(function (j) {
      var term = document.getElementById("sr-term");
      if (term && j) {
        if (typeof j.seq === "number") srSshSince = j.seq;
        (j.events || []).forEach(function (e) {
          var t = (e && (e.data || e.text)) || "";
          if (t) term.textContent += t;
        });
        term.scrollTop = term.scrollHeight;
        if (j.ended) term.textContent += "\n[session ended" + (j.closeReason ? ": " + j.closeReason : "") + "]\n";
      }
      // v0.6.10e (#220): the SSH line masks while a password
      // prompt stands in the session — the bridge record holds
      // only the mask; the field's echo agrees.
      var sshLine = document.getElementById("sr-ssh-line");
      if (sshLine && j) sshLine.type = j.credPending ? "password" : "text";
      if (view === "Seraph" && srTab === "ssh" && srSshChat && !(j && j.ended)) srSshTimer = setTimeout(srPollSsh, 1200);
    })
    .catch(function () { if (view === "Seraph" && srTab === "ssh") srSshTimer = setTimeout(srPollSsh, 2500); });
}
function bindSeraph() {
  function on(id, ev, fn) { var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); }
  on("sr-refresh", "click", function () { refreshSeraph(true); });
  // v0.8.4e (#465): the mute switch — the full switch gate.
  // The flip posts the want; the card re-renders from the
  // bridge's own answer (the settings that now stand, or a
  // fresh state read); a refusal names itself here, on this
  // same card, and the switch does not move. A second flip
  // while one is in flight is a no-op: the bridge is asked
  // once, and its answer decides.
  on("sr-mute-toggle", "click", function () {
    if (srMutePending) return;
    var want = !(srState && srState.settings && srState.settings.muted);
    srMutePending = true;
    fetch("/api/seraph/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "mute", muted: want }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        srMutePending = false;
        if (j && j.ok && j.settings) { srState.settings = j.settings; srMuteMsg = ""; }
        else { srMuteMsg = (j && j.error) ? j.error : "The bridge refused the flip — Seraph's voice is unchanged."; }
        if (view === "Seraph") render();
      })
      .catch(function () { srMutePending = false; srMuteMsg = "Seraph's bridge could not be reached — the mute did not land."; if (view === "Seraph") render(); });
  });
  on("sr-role-save", "click", function () {
    seraphAct("role", { role: document.getElementById("sr-role").value, retentionDays: document.getElementById("sr-ret").value, sleepStart: document.getElementById("sr-sleep1").value, sleepEnd: document.getElementById("sr-sleep2").value, consoleNode: document.getElementById("sr-console").value });
  });
  on("sr-collect", "click", function () { seraphAct("collect", {}); });
  on("sr-register", "click", function () {
    seraphAct("register", { name: document.getElementById("sr-reg-name").value, address: document.getElementById("sr-reg-addr").value, sshUser: document.getElementById("sr-reg-user").value, sshPort: document.getElementById("sr-reg-port").value || 22, nodeId: document.getElementById("sr-reg-node").value, vantage: document.getElementById("sr-reg-vantage").value });
  });
  on("sr-wl-addbtn", "click", function () { seraphAct("watchlist", { term: document.getElementById("sr-wl-add").value }); });
  on("sr-back", "click", function () { srSensor = ""; srTab = "dash"; render(); });
  document.querySelectorAll("[data-sropen]").forEach(function (b) { b.addEventListener("click", function () { srSensor = b.getAttribute("data-sropen"); srTab = "dash"; render(); }); });
  document.querySelectorAll("[data-srrevoke]").forEach(function (b) { b.addEventListener("click", function () { seraphAct("revoke", { id: b.getAttribute("data-srrevoke") }); }); });
  document.querySelectorAll("[data-srremove]").forEach(function (b) { b.addEventListener("click", function () { seraphAct("remove", { id: b.getAttribute("data-srremove") }); }); });
  document.querySelectorAll("[data-srfile]").forEach(function (b) { b.addEventListener("click", function () { seraphAct("detection", { id: b.getAttribute("data-srfile"), act: "file" }); }); });
  document.querySelectorAll("[data-srdismiss]").forEach(function (b) { b.addEventListener("click", function () { seraphAct("detection", { id: b.getAttribute("data-srdismiss"), act: "dismiss" }); }); });
  document.querySelectorAll("[data-srwlremove]").forEach(function (b) { b.addEventListener("click", function () { seraphAct("watchlist", { term: b.getAttribute("data-srwlremove"), remove: true }); }); });
  document.querySelectorAll("[data-srtab]").forEach(function (b) { b.addEventListener("click", function () { srTab = b.getAttribute("data-srtab"); if (srTab !== "ssh" && srSshTimer) { clearTimeout(srSshTimer); srSshTimer = null; } render(); }); });
  on("sr-ssh-open", "click", function () {
    var s = null; (srState.sensors || []).forEach(function (x) { if (x.id === srSensor) s = x; });
    if (!s) return;
    srSshChat = "seraph-ssh-" + s.id; srSshSince = 0;
    fetch("/api/shell/session/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: srSshChat, cols: 100, rows: 30 }) })
      .then(function (r) { return r.json(); })
      .then(function () {
        // v0.6.11e (#340): the port is the sensor's own —
        // the field's value wins at click time, a change is
        // persisted to the record, and the composed command
        // carries -p whenever the port is not the default.
        var portEl = document.getElementById("sr-ssh-port");
        var port = portEl ? parseInt(portEl.value, 10) : NaN;
        if (!(port >= 1 && port <= 65535)) port = s.sshPort || 22;
        if (port !== (s.sshPort || 22)) seraphAct("sshport", { id: s.id, sshPort: port });
        var cmd = "ssh -o StrictHostKeyChecking=accept-new " + (port !== 22 ? "-p " + port + " " : "") + (s.sshUser ? s.sshUser + "@" : "") + s.address + "\n";
        return fetch("/api/shell/session/input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: srSshChat, text: cmd }) });
      })
      .then(function () { var term = document.getElementById("sr-term"); if (term) term.textContent = ""; srPollSsh(); })
      .catch(function () { srMsg = "The SSH session would not open."; srMsgOk = false; render(); });
  });
  on("sr-ssh-close", "click", function () {
    if (srSshTimer) { clearTimeout(srSshTimer); srSshTimer = null; }
    if (srSshChat) fetch("/api/shell/session/close", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: srSshChat }) }).catch(function () {});
    srSshChat = "";
  });
  function srSendLine() {
    var inp = document.getElementById("sr-ssh-line");
    if (!inp || !srSshChat) return;
    var text = inp.value + "\n"; inp.value = "";
    fetch("/api/shell/session/input", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: srSshChat, text: text }) }).catch(function () {});
  }
  on("sr-ssh-send", "click", srSendLine);
  var line = document.getElementById("sr-ssh-line");
  if (line) line.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); srSendLine(); } });
}
function refreshDossier(rerender) {
  if (CONFIG.backend !== "live" || dzFetching) return;
  dzFetching = true;
  fetch("/api/dossier", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "state" }) })
    .then(function (r) { return r.json(); })
    .then(function (j) { dzFetching = false; if (j && j.dossiers) dzState = j; if (rerender !== false && view === "Dossier") render(); })
    .catch(function () { dzFetching = false; });
}
function dossierAct(action, body) {
  if (CONFIG.backend !== "live") { dzMsg = "The Dossier runs through the live bridge."; dzMsgOk = false; render(); return; }
  var payload = { action: action };
  Object.keys(body || {}).forEach(function (k) { payload[k] = body[k]; });
  fetch("/api/dossier", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && j.dossiers) dzState = j;
      if (j && j.ok === false) { dzMsg = j.error || "The bridge did not answer that act."; dzMsgOk = false; }
      else if (action === "open-case" && j.caseSlug) { dzMsg = "OSINT case opened: " + j.caseSlug + " — the dossier stands as its subject."; dzMsgOk = true; }
      else if (action === "file" && j.filed) { dzMsg = "Filed into the case at " + j.filed.path + "."; dzMsgOk = true; }
      else if (action === "delete-element" && j.deleted) { dzMsg = "Deleted " + j.deleted.label + " — from this dossier" + (j.deleted.casesCleaned && j.deleted.casesCleaned.length ? ", from " + j.deleted.casesCleaned.length + " case(s), and from the Vault formations" : "") + ". The cases' custody records carry the line."; dzMsgOk = true; dzDelArm = ""; dzDelReason = ""; }
      else if (action === "merge") { dzMsg = "Merged — one dossier, every key."; dzMsgOk = true; }
      else if (action === "plan" && j.plan) { dzPlan = j.plan; dzMsg = "The plan is composed — nothing has run. The confirm below is the fire."; dzMsgOk = true; }
      else if (action === "run-plan" && j.planRan) { dzMsg = "The plan ran: " + j.planRan.join(" · "); dzMsgOk = true; dzPlan = null; }
      else if (action === "pivot" && j.pivoted) { dzMsg = "The proposed door ran — its section stands on the dossier."; dzMsgOk = true; }
      else { dzMsg = ""; }
      if (view === "Dossier") render();
    })
    .catch(function () { dzMsg = "The bridge did not answer that act."; dzMsgOk = false; if (view === "Dossier") render(); });
}
function dossierHtml() {
  var h = "<h3>The Dossier</h3>";
  h += "<p style='color:var(--dim)'>Apex's people-finding app — the full kit (v0.5.15e). Every tab is a key into the <b>same dossier</b> — runs attach to the open dossier, merges are yours to make, and every result is cited to its source. Public sources, passive and keyless; absence is named — <i>no public record found</i> — never dressed up; a hit is a lead, never a conclusion; credential material is never sought (breach <i>presence</i> only); no face recognition, ever. The shelves: the original five keys, Courts (federal dockets + opinions read keyless; PACER and the state portals stand as named pointers), Business (EDGAR, OpenCorporates, 990s, federal awards), License (callsigns and N-numbers read directly; name-keyed boards stand as pointers), Archive (the Wayback index; scholarship), and Address — the civil spine. Navi runs the same machinery from chat — say <span class='mono'>dossier: courts …</span>, <span class='mono'>court records for …</span>, or <span class='mono'>dossier plan for …</span> — and her runs land in the history like yours.</p>";
  if (CONFIG.backend !== "live") return h + "<div class='card'>The Dossier runs through the live bridge — switch the backend to Live in Settings.</div>";
  if (!dzState && !dzFetching) refreshDossier(false);
  if (!casesState && !casesFetching) refreshCases();
  if (!dzState) return h + "<div class='card'>Opening the dossier…</div>";
  if (dzMsg) h += "<div class='card' style='border-color:" + (dzMsgOk ? "var(--green)" : "var(--red)") + "'>" + esc(dzMsg) + "</div>";
  // Tabs across the top — the strip scrolls on a phone.
  h += "<div class='dz-tabs' role='tablist' aria-label='Dossier keys'>"
    + DZ_TABS.map(function (t) { return "<button role='tab' class='" + (dzTab === t[0] ? "act" : "ghost") + "' data-dztab='" + t[0] + "' aria-label='" + t[1] + " tab'>" + t[1] + "</button>"; }).join("")
    + "</div>";
  var open = dzState.open;
  // The run form for the active tab.
  h += "<div class='card dz-run'>";
  if (dzTab === "person") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Full name — e.g. Jane Q Public' aria-label='Person name'><input id='dz-location' type='text' placeholder='Location (optional) — City, ST' aria-label='Location (optional)'></div>"
      + "<div class='row' style='margin-top:8px'><input class='grow' id='dz-aliases' type='text' placeholder='Registry anchors (optional) — aliases, comma-separated' aria-label='Aliases (optional)'><input id='dz-domain' type='text' placeholder='Held domain (optional)' aria-label='Held domain (optional)'></div>"
      + "<p style='color:var(--dim);font-size:12px'>The registry check is the anchor: it stands at the registries' own doors (NSOPW + the state registry), cited — and beside it, the sanctions check: the OFAC lists (SDN + consolidated) are read from the Treasury's own publication, a match named as a lead, a miss stated as a miss. Anchors you bring back from a record — its listed aliases, a held domain — are what enrichment fans out from; a same-name guess never inherits a stranger's record.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the person lookup'>Look up the person</button>";
  } else if (dzTab === "username") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Handle — e.g. shadowfox' aria-label='Username handle'></div>"
      + "<p style='color:var(--dim);font-size:12px'>The handle is swept across the platform corpus (44 platforms) by polite profile checks: hits cited per platform, misses listed as checked-clean, doors that do not answer named as such.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the username sweep'>Sweep the handle</button>";
  } else if (dzTab === "email") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Email address — e.g. jane@example.com' aria-label='Email address'></div>"
      + "<p style='color:var(--dim);font-size:12px'>The address's public posture — MX, SPF, DMARC read from DNS — plus breach <i>presence</i> at the source. Credential content never enters the kit.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the email lookup'>Look up the address</button>";
  } else if (dzTab === "phone") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Phone number — e.g. +1 215 555 0134' aria-label='Phone number'></div>"
      + "<p style='color:var(--dim);font-size:12px'>Facts from the number's own structure and public sources, plus cited search pointers in its common formats. The kit cites sources; it does not launder aggregator claims.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the phone lookup'>Look up the number</button>";
  } else if (dzTab === "photo") {
    h += "<p style='color:var(--dim);font-size:12px'>Hand the bridge an image and it reads the embedded metadata (EXIF) — <b>fully local</b>: nothing is uploaded anywhere, and no face recognition is performed, ever.</p>"
      + "<input id='dz-photo-file' type='file' accept='image/jpeg,image/png' aria-label='Choose an image to read'>"
      + "<div id='dz-photo-name' style='color:var(--dim);font-size:12px;margin-top:6px'>No file chosen.</div>"
      + "<button class='act' id='dz-run' style='margin-top:8px' aria-label='Read the photo metadata'>Read the metadata</button>";
  } else if (dzTab === "courts") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Party name — e.g. Jane Q Public' aria-label='Court party name'><input id='dz-location' type='text' placeholder='State (optional) — e.g. PA' aria-label='State (optional)'></div>"
      + "<p style='color:var(--dim);font-size:12px'>Federal dockets and opinions are read keyless through CourtListener (the RECAP archive). PACER is credentialed and per-page — it stands as a named pointer, as do the state portals (session-driven forms). A docket names a party; it does not characterize them.</p>"
      + "<button class='act' id='dz-run' aria-label='Search the court records'>Search the dockets</button>";
  } else if (dzTab === "business") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Entity name — e.g. Acme Corp' aria-label='Business name'></div>"
      + "<p style='color:var(--dim);font-size:12px'>SEC EDGAR (filer match, company facts, recent filings, full-text), OpenCorporates registrations and their officers of record, ProPublica's nonprofit (990) filings, and USAspending federal awards. The FEC and USPTO's TESS stand as named pointers; Pennsylvania's entity search is form-driven and stands at the Commonwealth's door.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the business lookup'>Look up the business</button>";
  } else if (dzTab === "license") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Callsign, N-number, or a name — e.g. W1AW, N12345, Jane Public' aria-label='License key'></div>"
      + "<p style='color:var(--dim);font-size:12px'>What has a keyless machine shape, this kit reads: amateur callsigns (the FCC ULS mirror) and aircraft N-numbers (the FAA registry). Professional licenses are kept by name behind the boards' own session forms — PA PALS, ULS name search and the FAA airmen inquiry stand as named pointers, and the run says so.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the license check'>Check the license</button>";
  } else if (dzTab === "archive") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='A URL or domain — or a name, for scholarship' aria-label='Archive key'></div>"
      + "<p style='color:var(--dim);font-size:12px'>A URL reads the Wayback Machine's snapshot index (count, first, latest — each cited). A name reads the scholarship record: OpenAlex author records and Crossref works. A snapshot is the page as the archive saw it — a record of the page, not of the truth of its claims.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the archive lookup'>Check the archive</button>";
  } else if (dzTab === "address") {
    h += "<div class='row'><input class='grow' id='dz-value' type='text' placeholder='Street address — e.g. 123 Main St, Pennsburg, PA' aria-label='Address'></div>"
      + "<p style='color:var(--dim);font-size:12px'>The civil spine: the address as the gazetteer states it (county, state), the county's own property door named, and the voter note for the state — a pointer where the state publishes a status check, an honest absence where the file is restricted by law. An address anchors records; it never convicts a place of its occupants.</p>"
      + "<button class='act' id='dz-run' aria-label='Run the address lookup'>Look up the address</button>";
  }
  h += "</div>";
  // The query builder (v0.5.15e, #290): compose first.
  h += "<div class='card'><b>Compose a run</b><p style='color:var(--dim);font-size:12px'>The shelves a starting key fans out to — composed in the open, with each shelf's doors and cost, BEFORE anything fires. The confirm is the fire.</p>"
    + "<div class='row'><select id='dz-plan-key' aria-label='Starting key type'><option value='person'>Person</option><option value='business'>Business</option><option value='address'>Address</option><option value='username'>Username</option></select><input class='grow' id='dz-plan-value' type='text' placeholder='The starting key — a name, an entity, an address, a handle' aria-label='Starting key value'><button class='ghost' id='dz-plan-go' aria-label='Compose the run'>Compose the run</button></div>";
  if (dzPlan) {
    h += "<div style='margin-top:8px'><b>" + esc(dzPlan.keyType) + ": " + esc(dzPlan.value) + "</b> <span style='color:var(--dim);font-size:12px'>— " + dzPlan.totalRequests + " request(s) across " + dzPlan.steps.length + " step(s)</span>"
      + dzPlan.steps.map(function (st, i) { return "<div style='font-size:13px;margin-top:4px'>" + (i + 1) + ". <b>" + esc(st.shelf) + "</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(st.run) + " · ~" + st.requests + " req</span> — " + esc(st.note) + "</div>"; }).join("")
      + "<p style='color:var(--dim);font-size:12px;margin-top:4px'>After: " + esc(dzPlan.after) + ".</p>"
      + "<button class='act' id='dz-plan-run' aria-label='Run the composed plan'>Run the plan</button></div>";
  }
  h += "</div>";
  // The open dossier.
  if (open) {
    h += "<div class='card'><div class='row'><b class='grow' style='font-size:15px'>" + esc(open.title) + "</b><span style='color:var(--dim);font-size:12px'>opened " + esc(open.created) + " · updated " + esc(open.updated) + "</span></div>";
    if (open.keys && open.keys.length) h += "<p style='margin-top:6px'>" + open.keys.map(function (k) { return "<span class='ic mono' style='margin-right:6px'>" + esc(k.type) + ": " + esc(k.value) + "</span>"; }).join("") + "</p>";
    // The built dossier (v0.5.9e, #280): ONE rendered
    // document made of its elements — grouped by kind, each
    // element carrying its provenance (key, door, sources,
    // when) and its typed case links by name, each rendered
    // through the same escape-first renderer as Case Files
    // and the Vault: the document reads rendered, and HTML
    // a source filed stays inert text. A dossier whose store
    // predates elements reads as the blob it always was.
    if (open.elements && open.elements.length) {
      h += "<div class='dz-elements' style='margin-top:8px'>";
      DZ_KIND_ORDER.forEach(function (kind) {
        var group = open.elements.filter(function (e) { return e.kind === kind; });
        if (!group.length) return;
        h += "<h4 style='margin:12px 0 4px'>" + esc(kind === "record" ? "Record" : kind.charAt(0).toUpperCase() + kind.slice(1)) + "</h4>";
        group.forEach(function (e) {
          h += "<div class='dz-element' style='border-top:1px solid var(--line);padding:8px 0'>";
          h += "<div class='row'><b class='grow' style='font-size:13px'>" + esc(dzElementLabel(e)) + "</b><span style='color:var(--dim);font-size:12px'>" + esc(e.at || "") + (e.door ? " · " + esc(e.door) + " door" : "") + "</span>"
            + (dzDelArm === e.id ? "" : "<button class='ghost' data-dzdel='" + esc(e.id) + "' aria-label='Delete element " + esc(dzElementLabel(e)) + " everywhere'>Delete</button>")
            + "</div>";
          if (e.sources && e.sources.length) h += "<div style='color:var(--dim);font-size:12px'>" + e.sources.map(function (s) { return esc(s.name) + " (" + esc(s.verdict) + ")"; }).join(" · ") + "</div>";
          if (e.cases && e.cases.length) h += "<div style='font-size:12px'>Filed into: " + e.cases.map(function (c) { return "<b>" + esc(c.name) + "</b>"; }).join(", ") + "</div>";
          h += "<div class='md'>" + mdToHtml(e.markdown || "") + "</div>";
          if (dzDelArm === e.id) {
            h += "<div class='card' style='margin-top:6px;border-color:var(--red)'><p style='font-size:13px'>Delete <b>" + esc(dzElementLabel(e)) + "</b> everywhere? It leaves this dossier"
              + (e.cases && e.cases.length ? ", the case(s) it stands in — " + e.cases.map(function (c) { return esc(c.name); }).join(", ") + " —" : "")
              + " and the Vault formations. The cases keep a custody line naming where it was deleted from; nothing else remains.</p>"
              + "<div class='row' style='margin-top:6px'><input class='grow' id='dz-del-reason' type='text' placeholder='Reason (optional) — irrelevant / repeat / incorrect…' aria-label='Reason for deleting (optional)' value='" + esc(dzDelReason) + "'><button class='ghost' data-dzdelok='" + esc(e.id) + "' style='color:var(--red)'>Delete everywhere</button><button class='ghost' data-dzdelno='1'>Keep it</button></div></div>";
          }
          h += "</div>";
        });
      });
      h += "</div>";
    } else if (open.markdown) h += "<div class='md' style='margin-top:8px'>" + mdToHtml(open.markdown) + "</div>";
    else h += "<p style='color:var(--dim)'>No runs yet — every key above opens this same dossier.</p>";
    if (open.mergedFrom && open.mergedFrom.length) h += "<p style='color:var(--dim);font-size:12px'>Merged in: " + open.mergedFrom.map(function (m) { return esc(m.title); }).join(", ") + ".</p>";
    h += "<p style='color:var(--dim);font-size:12px'>" + (open.links ? open.links.length : 0) + " typed link(s) on this dossier — keys, sources, merges, case inclusions, stored as data.</p>";
    // Proposed next doors (v0.5.15e, #290): one hop,
    // proposed — the press is the go; nothing auto-runs.
    if (dzState.pivots && dzState.pivots.length) {
      h += "<div style='margin-top:6px'><span style='color:var(--dim);font-size:12px'>Proposed next doors — one hop, your call:</span><div class='row' style='margin-top:4px'>"
        + dzState.pivots.map(function (pv) { return "<button class='ghost' data-dzpivot='" + esc(pv.keyType) + "|" + esc(pv.value) + "' aria-label='Run the proposed " + esc(pv.keyType) + " door for " + esc(pv.value) + "'>" + esc(pv.keyType) + ": " + esc(pv.value) + "</button>"; }).join("")
        + "</div><p style='color:var(--dim);font-size:12px'>" + dzState.pivots.map(function (pv) { return esc(pv.keyType) + " " + esc(pv.value) + " — " + esc(pv.via); }).join(" · ") + "</p></div>";
    }
    // Case citizenship, both ways.
    h += "<div class='row' style='margin-top:8px'>";
    if (open.caseSlug) h += "<span style='color:var(--dim)'>Stands as the OSINT case <b>" + esc(open.caseSlug) + "</b>.</span>";
    else h += "<button class='ghost' id='dz-open-case' aria-label='Open an OSINT case from this dossier'>Open OSINT case</button>";
    h += "<select id='dz-case-sel' aria-label='Case to file into' style='margin-left:8px'>" + (casesState || []).map(function (c) { return "<option value='" + esc(c.slug) + "'>" + esc(c.name || c.slug) + "</option>"; }).join("") + "</select>"
      + "<button class='ghost' id='dz-file-dossier' aria-label='File this dossier into the chosen case'>File dossier into case</button></div>";
    h += "</div>";
  } else {
    h += "<div class='card'>No dossier open — run any key and one opens, or start one below.</div>";
  }
  // Dossiers + merge.
  h += "<div class='card'><div class='row'><b class='grow'>Dossiers</b><input id='dz-new-title' type='text' placeholder='New dossier title' aria-label='New dossier title'><button class='ghost' id='dz-new' aria-label='Start a new dossier'>New dossier</button></div>";
  (dzState.dossiers || []).forEach(function (d) {
    h += "<div class='row' style='margin-top:6px'><span class='grow'>" + esc(d.title) + " <span style='color:var(--dim);font-size:12px'>· " + d.runs + " run(s)" + (d.caseSlug ? " · case " + esc(d.caseSlug) : "") + "</span></span>"
      + (open && d.id === open.id ? "<span style='color:var(--dim)'>open</span>" : "<button class='ghost' data-dzopen='" + esc(d.id) + "' aria-label='Open dossier " + esc(d.title) + "'>Open</button>")
      + (open && d.id !== open.id ? "<button class='ghost' data-dzmerge='" + esc(d.id) + "' aria-label='Merge " + esc(d.title) + " into the open dossier'>Merge into open</button>" : "")
      + "</div>";
  });
  h += "</div>";
  // Run history — both doors, the audit trail.
  h += "<div class='card'><b>Run history</b><p style='color:var(--dim);font-size:12px'>Every run, either door — its key, its sources, its verdicts. The audit trail a practitioner would sign.</p>";
  (dzState.runs || []).forEach(function (r) {
    h += "<div style='border-top:1px solid var(--line);padding:6px 0'><div class='row'><span class='grow' style='font-size:13px'><b>" + esc(r.keyType) + "</b> · " + esc(r.key) + " <span style='color:var(--dim)'>— " + esc(r.summary) + "</span></span><span style='color:var(--dim);font-size:12px'>" + esc(r.at) + " · " + esc(r.door) + " door</span></div>"
      + "<div style='color:var(--dim);font-size:12px'>" + (r.sources || []).map(function (s) { return esc(s.name) + " (" + esc(s.verdict) + ")"; }).join(" · ") + "</div>"
      + (open && r.dossierId === open.id ? "<button class='ghost' data-dzfile-run='" + esc(r.id) + "' aria-label='File this run into the chosen case'>File element into case</button>" : "")
      + "</div>";
  });
  if (!(dzState.runs || []).length) h += "<p style='color:var(--dim)'>No runs yet.</p>";
  h += "</div>";
  return h;
}
function wireDossier() {
  document.querySelectorAll("[data-dztab]").forEach(function (b) { b.onclick = function () { dzTab = b.getAttribute("data-dztab"); render(); }; });
  document.querySelectorAll("[data-dzopen]").forEach(function (b) { b.onclick = function () { dossierAct("open", { dossierId: b.getAttribute("data-dzopen") }); }; });
  document.querySelectorAll("[data-dzmerge]").forEach(function (b) { b.onclick = function () { if (dzState && dzState.open) dossierAct("merge", { keepId: dzState.open.id, dropId: b.getAttribute("data-dzmerge") }); }; });
  document.querySelectorAll("[data-dzfile-run]").forEach(function (b) { b.onclick = function () { var sel = document.getElementById("dz-case-sel"); if (sel && sel.value && dzState && dzState.open) dossierAct("file", { dossierId: dzState.open.id, runId: b.getAttribute("data-dzfile-run"), "case": sel.value }); }; });
  // The element delete (#280): arm, keep, fire. The reason
  // is read at fire time; it is optional and never required.
  document.querySelectorAll("[data-dzdel]").forEach(function (b) { b.onclick = function () { dzDelArm = b.getAttribute("data-dzdel"); dzDelReason = ""; render(); }; });
  document.querySelectorAll("[data-dzdelno]").forEach(function (b) { b.onclick = function () { dzDelArm = ""; dzDelReason = ""; render(); }; });
  document.querySelectorAll("[data-dzdelok]").forEach(function (b) { b.onclick = function () { var r = document.getElementById("dz-del-reason"); dossierAct("delete-element", { elementId: b.getAttribute("data-dzdelok"), from: "dossier", reason: r ? r.value.trim() : "" }); }; });
  document.querySelectorAll("[data-dzpivot]").forEach(function (b) { b.onclick = function () { var parts = (b.getAttribute("data-dzpivot") || "").split("|"); if (parts.length === 2) dossierAct("pivot", { keyType: parts[0], value: parts[1] }); }; });
  var pg = document.getElementById("dz-plan-go");
  if (pg) pg.onclick = function () { var k = document.getElementById("dz-plan-key"); var v = document.getElementById("dz-plan-value"); dossierAct("plan", { keyType: k ? k.value : "person", value: v ? v.value : "" }); };
  var pr = document.getElementById("dz-plan-run");
  if (pr) pr.onclick = function () { if (dzPlan) dossierAct("run-plan", { keyType: dzPlan.keyType, value: dzPlan.value, confirm: true }); };
  var runBtn = document.getElementById("dz-run");
  if (runBtn) runBtn.onclick = function () {
    if (dzTab === "photo") {
      var f = document.getElementById("dz-photo-file");
      var file = f && f.files && f.files[0];
      if (!file) { dzMsg = "Choose an image first — the bridge reads the file you hand it, locally."; dzMsgOk = false; render(); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var b64 = String(reader.result || "").split(",")[1] || "";
        dossierAct("photo", { value: file.name, dataBase64: b64 });
      };
      reader.readAsDataURL(file);
      return;
    }
    var v = document.getElementById("dz-value");
    var body = { keyType: dzTab, value: v ? v.value : "" };
    if (dzTab === "courts") {
      var cloc = document.getElementById("dz-location");
      body.location = cloc ? cloc.value : "";
    }
    if (dzTab === "person") {
      var loc = document.getElementById("dz-location");
      var al = document.getElementById("dz-aliases");
      var dm = document.getElementById("dz-domain");
      body.location = loc ? loc.value : "";
      body.anchors = { aliases: (al && al.value ? al.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean) : []), domain: dm ? dm.value.trim() : "", locality: body.location };
    }
    dossierAct("run", body);
  };
  var pf = document.getElementById("dz-photo-file");
  if (pf) pf.onchange = function () { var n = document.getElementById("dz-photo-name"); if (n) n.textContent = pf.files && pf.files[0] ? pf.files[0].name + " — read locally when you run it; nothing is uploaded." : "No file chosen."; };
  var oc = document.getElementById("dz-open-case");
  if (oc) oc.onclick = function () { if (dzState && dzState.open) dossierAct("open-case", { dossierId: dzState.open.id }); };
  var fd = document.getElementById("dz-file-dossier");
  if (fd) fd.onclick = function () { var sel = document.getElementById("dz-case-sel"); if (sel && sel.value && dzState && dzState.open) dossierAct("file", { dossierId: dzState.open.id, "case": sel.value }); };
  var nw = document.getElementById("dz-new");
  if (nw) nw.onclick = function () { var t = document.getElementById("dz-new-title"); dossierAct("new", { title: t ? t.value : "" }); };
}
