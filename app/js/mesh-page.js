"use strict";
// mesh-page.js: The Mesh page (lending, borrowing, peers, roads, pairing cards,
// tunnels), then sudo mode.

function meshPageHtml() {
  // 0.2.0e Build 10 (#196): the Mesh page as one calm column,
  // modeled on the Federation page — the posture sentence
  // under the header, then the sections as cards: Your door,
  // Lending & borrowing, one card per peer, Roads, and Health
  // at the foot. Every control the single Build 9 card
  // carried keeps its id, its handler (wireMeshCard is
  // unchanged) and its words; only the presentation moved,
  // and the roster's rows folded into the door and peer cards.
  var m = meshViewState();
  var h = "<h3>Apex | Mesh</h3>";
  h += meshPostureHtml(m);
  // Build 6 (#86) seat, kept: save confirmations and refusals
  // render at the head of the page, directly under the
  // posture — where a person mid-click sees them.
  if (meshMsg) h += "<p style='font-size:12px'>" + esc(meshMsg) + "</p>";
  h += meshDoorHtml(m);
  h += meshLendBorrowHtml(m);
  h += meshPeersHtml(m);
  h += meshRoadsHtml(m);
  h += meshHealthHtml();
  return h;
}
function meshDoorHtml(m) {
  var h = "<div class='card'><h3 style='margin-top:0'>Your door</h3>" +
    "<p style='color:var(--dim)'>Pooled inference across your machines: a stronger machine answers whole chat requests for a weaker one, and the reply says which machine wrote it. Pairing is a card you carry by hand — a paired machine is a trusted machine.</p>";
  h += meshSwitchRow("mesh-master", m.enabled, "Apex | Mesh", "Apex | Mesh master switch");
  if (m.enabled) {

    h += "<div class='row' style='margin-top:10px;flex-wrap:wrap;gap:6px'><label style='font-size:12px'>This machine's name <input id='mesh-name' type='text' value='" + esc(m.nodeName || "") + "' placeholder='e.g. Home server' aria-label='This machine’s Mesh name' style='min-height:44px'></label>" +
      (m.nodeId ? "<span class='mono' style='font-size:11px;color:var(--dim)'>node " + esc(String(m.nodeId).slice(0, 12)) + "</span>" : "") + "</div>";
    // 0.2.0e Build 4 (#154): the operator-declared public
    // endpoint — typed here, never harvested, carried on this
    // machine's card as a host:port entry beside the LAN
    // addresses, so a paired machine reaches this one at home
    // and away off a single record: no tunnel, no hand edits.
    // It is the one address Apex ever shows — the operator
    // typed it for publication. It rides the card's Save
    // button, like the name and the caps.
    h += "<div class='row' style='margin-top:10px;flex-wrap:wrap;gap:6px'><label style='font-size:12px'>Public endpoint (optional) <input id='mesh-endpoint' type='text' value='" + esc(m.publicEndpoint || "") + "' placeholder='e.g. mesh.example.org:8443' aria-label='This machine’s public Mesh endpoint — a host and port, optional' style='min-height:44px;background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px'></label></div>" +
      "<p style='color:var(--dim);font-size:12px'>If this machine's Mesh door can be reached from beyond its own networks — a port you forwarded to it — declare that door here as host:port. It rides your card next to the LAN addresses, and changing it means re-sharing your card, the same as a new name. Leave it empty when this machine is only reachable on its own networks: the card then carries its LAN addresses and nothing else.</p>";
    // Build 4 (#154): the door's numbers, where the door's
    // status already lives — one door, one certificate, every
    // port; a peer record entry may name any of them.
    var doorPorts = (m.listenPorts && m.listenPorts.length) ? m.listenPorts : [8765, 8443, 2475];
    h += "<p style='color:var(--dim);font-size:12px'>This machine's Mesh door listens on port" + (doorPorts.length > 1 ? "s " : " ") + doorPorts.join(" · ") + " — one door, one certificate, every number.</p>";
    // Build 4 (#178): this machine's tunnel public key — the
    // copyable line a paired machine's operator never has to
    // handle by hand, because it rides the pairing card; shown
    // here so the operator can see exactly what was shared.
    if (m.tunnelPublicKey) h += "<div class='row' style='margin-top:10px;flex-wrap:wrap;gap:6px'><label style='font-size:12px'>This machine's tunnel key <input type='text' readonly value='" + esc(m.tunnelPublicKey) + "' aria-label='This machine’s Mesh tunnel public key — it rides the pairing card, and a paired machine authorizes it once, at that machine, in person' class='mono' style='min-height:44px;min-width:min(520px,80vw);background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px'></label></div>" +
      "<p style='color:var(--dim);font-size:12px'>The public half of the key this machine's managed backup tunnels use. It rides your pairing card; a paired machine authorizes it once, at home, in person — then this machine keeps its backup roads open by itself. The private half never leaves this machine and never rides a backup.</p>";
    var selfStatus = m.lendingNow ? "lending now" : m.borrowing ? "borrowing now" : "idle";
    var selfDot = (m.lendingNow || m.borrowing) ? "var(--am)" : "#34d399";
    h += "<div style='border-top:1px solid var(--line);margin-top:12px;padding-top:8px'><div style='display:flex;align-items:center;gap:8px;flex-wrap:wrap'><span class='dot' style='background:" + selfDot + "'></span><b>" + esc(m.nodeName || "This machine") + "</b><span style='color:var(--dim);font-size:12px'>this machine · " + selfStatus + "</span></div>" +
      (meshCapLine(m.capabilities) ? "<div style='color:var(--dim);font-size:12px;margin-top:4px'>" + esc(meshCapLine(m.capabilities)) + "</div>" : "") + "</div>";
h += "<div style='margin-top:10px;display:flex;gap:8px;flex-wrap:wrap'><button type='button' class='act' id='mesh-card-png' aria-label='Download my Mesh card as a PNG picture' style='min-height:44px'>Download PNG card</button></div>" +
      "<p style='color:var(--dim);font-size:12px'>Your card is a picture: a face you can read — name, node, the offer — with the whole card riding inside the picture, the way chips travel. Pairing is the picture, only — there is no text card to copy or paste anymore. Send the file itself; for a chat app, put it inside a .zip first, because chat apps recompress pictures and strip the data out.</p>";
    // Build 7 (spec section 13): the PNG import — a visible drop
    // target plus an upload control, both feeding the one
    // importer (wireMeshCard). Drag-and-drop is the desktop
    // path; the upload button is the path that works everywhere,
    // phones included: a 44px target, and the zone wraps its
    // words instead of widening the page at 360-430px.
    if (!m.certNoticeSeen) h += "<p style='color:var(--am);font-size:12px;margin-top:10px'>First pairing — one thing worth knowing before any trust is pinned: a Mesh door's certificate is <b>self-signed</b>. No authority vouches for it, and none should: the card you were handed <i>is</i> the trust. Importing it pins that machine's certificate fingerprint on this machine, and from then on this machine accepts that door only when it presents exactly that certificate — a different one is named, never quietly trusted.</p>";
    h += "<div id='mesh-png-zone' style='margin-top:12px;border:1.5px dashed " + (meshPngDrag ? "var(--accent)" : "var(--line)") + ";border-radius:6px;padding:12px;text-align:center'>" +
      "<p style='font-size:12px;margin:0'>Pair by picture — drop the other machine's PNG card here</p>" +
      "<p style='margin:8px 0 0'><label for='mesh-png-file' class='act' style='display:inline-flex;align-items:center;min-height:44px;padding:0 14px;cursor:pointer'>Upload a PNG card</label>" +
      "<input type='file' id='mesh-png-file' accept='image/png,.png' aria-label='Upload a Mesh PNG card file' style='display:none'></p>" +
      "<p style='color:var(--dim);font-size:11px;margin:8px 0 0'>The picture must arrive as the original file — inside a .zip for chat apps, which recompress pictures and strip the card data out.</p>" +
      (meshPngMsg ? "<p style='font-size:12px;margin:8px 0 0'>" + esc(meshPngMsg) + "</p>" : "") +
      "</div>";
    h += "<div style='display:flex;align-items:center;gap:8px;margin-top:10px'><input type='checkbox' id='mesh-ledger-backup' aria-label='Include the Mesh ledger in backups'" + (m.ledgerInBackup ? " checked" : "") + " style='width:20px;height:20px'><label for='mesh-ledger-backup' style='font-size:12px'>Include the Mesh ledger in backups (off by default — the ledger is metadata, but whose machines talked is yours)</label></div>";
    h += "<p style='margin-top:10px'><button type='button' class='act' id='mesh-save' aria-label='Save Mesh name, public endpoint, grace, lending caps, and ledger choice' style='min-height:44px'>Save name, grace &amp; caps</button></p>";
  }
  h += "</div>";
  return h;
}
function meshLendBorrowHtml(m) {
  if (!m.enabled) return "";
  var lend = m.lend || {};
  var h = "<div class='card'><h3 style='margin-top:0'>Lending &amp; borrowing</h3>";
h += "<h4 style='margin:14px 0 0'>Borrowing</h4>";
    h += meshSwitchRow("mesh-borrow", m.borrowEnabled, "Borrow from my paired machines (automatic)", "Borrow from paired machines — automatic when a lender is reachable, with this off switch");
    if (m.borrowEnabled && !meshPrivacyAcked) {
      h += "<p style='font-size:12px;border:1px solid var(--line);border-radius:6px;padding:8px;margin-top:8px'>Borrowing sends this chat's full context — including your Soul and Memory pages and recent conversation — to the lending machine, whose model reads it to write the reply. It is encrypted on the way and the lender keeps none of it, but that machine's operator owns the machine it runs on. Only borrow from machines you trust with the conversation.</p>";
    }
    h += "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:6px'><label style='font-size:12px'>Grace when a lender is busy <input id='mesh-grace' type='number' min='0' max='30000' step='100' value='" + (m.graceMs != null ? m.graceMs : 2000) + "' aria-label='Borrow grace in milliseconds' style='width:96px;min-height:44px;background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px'> ms</label></div>" +
      "<p style='color:var(--dim);font-size:12px'>If a lender is busy, this machine waits up to the grace for it to free up, then answers locally. A freed lender serves the next request — never a half-written reply.</p>";
h += "<h4 style='margin:14px 0 0'>Lending</h4>";
    // Build 6 (#86): on the DHD-door view (viaDhd) with lending
    // off, the switch renders LOCKED — the bridge refuses a
    // remote turn-on, so the control shows the lock and the
    // reason sits directly under it. With lending on, the
    // switch stays live (off works from anywhere) with the
    // turn-back-on note. Locally (viaDhd false) this section
    // renders exactly as it always has.
    var lendLocked = !!m.viaDhd && !m.lendEnabled;
    // Build 7 (Fix F2): the switch's own words follow the
    // idle-only posture — with the override off, "automatic when
    // idle" would be a false label on a live control.
    var lendIdleOnly = lend.idleOnly !== false;
    h += meshSwitchRow("mesh-lend", m.lendEnabled, lendIdleOnly ? "Lend this machine (automatic when idle)" : "Lend this machine (automatic, even while busy)", lendIdleOnly ? "Lend this machine — automatic when idle, inside the caps below" : "Lend this machine — automatic, even while busy, inside the caps below", lendLocked);
    if (lendLocked) h += "<p style='color:var(--dim);font-size:12px'>Lending can only be turned on at this machine, in person — and this view is through the DHD door, so the switch is locked here. Turning it off works from anywhere.</p>";
    else if (m.viaDhd && m.lendEnabled) h += "<p style='color:var(--dim);font-size:12px'>You are viewing through the DHD door: you can turn lending off from here, but turning it back on will require being at this machine, in person.</p>";
    h += "<p style='color:var(--dim);font-size:12px'>Caps: at most " + (lend.maxSharePercent != null ? lend.maxSharePercent : 25) + "% of each hour · " + (lend.maxGenerationsPerHour != null ? lend.maxGenerationsPerHour : 20) + " borrowed generations an hour · " + (lend.perPeerPerHour != null ? lend.perPeerPerHour : 10) + " per machine" + (lend.idleOnly !== false ? " · idle only (" + (lend.idleAfterSeconds != null ? lend.idleAfterSeconds : 60) + "s quiet)" : "") + ". Your own work always takes the next slot.</p>" +
      // Build 7 (Fix F): the caps are operator settings, set
      // right here in the Lending section — inline with the Lend
      // switch and the Caps line above, never behind a panel or
      // in Settings. Same input family as the grace field; the
      // row wraps on a phone and every input is a 44px target.
      // Saving rides the card's Save button (wireMeshCard), and
      // the bridge applies the new caps to the next admission
      // and the next card it shows — no restart.
      "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:6px'>" +
      "<label style='font-size:12px'>Share of each hour <input id='mesh-cap-share' type='number' min='1' max='100' step='1' value='" + (lend.maxSharePercent != null ? lend.maxSharePercent : 25) + "' aria-label='Lending cap — share of each hour, percent' style='width:84px;min-height:44px;background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px'> %</label>" +
      "<label style='font-size:12px'>Generations per hour <input id='mesh-cap-gen' type='number' min='1' max='10000' step='1' value='" + (lend.maxGenerationsPerHour != null ? lend.maxGenerationsPerHour : 20) + "' aria-label='Lending cap — borrowed generations per hour' style='width:96px;min-height:44px;background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px'></label>" +
      "<label style='font-size:12px'>Per machine per hour <input id='mesh-cap-peer' type='number' min='1' max='10000' step='1' value='" + (lend.perPeerPerHour != null ? lend.perPeerPerHour : 10) + "' aria-label='Lending cap — borrowed generations per machine per hour' style='width:96px;min-height:44px;background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px'></label>" +
      "<label style='font-size:12px'>Borrowed sessions at once <input id='mesh-cap-conc' type='number' min='1' max='8' step='1' value='" + (lend.maxConcurrentBorrows != null ? lend.maxConcurrentBorrows : 1) + "' aria-label='Lending cap — borrowed sessions at once' style='width:84px;min-height:44px;background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px'></label></div>" +
      "<p style='color:var(--dim);font-size:12px'>Concurrency: the shipped default is <b>1</b> borrowed session at a time. Past the cap an ask is <b>refused by name</b> — never silently queued behind a stranger.</p>" +
      "<p style='color:var(--dim);font-size:12px'>Set these for the machine this is — a strong server can take far more than the shipped defaults (25%, 20 an hour, 10 per machine). Your card advertises what you set here, so a paired machine sees the real offer.</p>" +
      "<p style='color:var(--dim);font-size:12px'>Lending can only be turned ON here, on this machine's own dashboard — never through the DHD door. Turning it off works from anywhere you are signed in. When you lend, this machine's model reads prompts assembled on your paired machines to answer them; the bridge keeps none of their content — the ledger holds only who, which direction, and how long.</p>";
    // Build 7 (Fix F2): the idle-only override, in the same
    // always-visible Lending section as the caps — the switch
    // flips on click like the others (wireMeshCard), the bridge
    // saves it into the lend block, and admission reads it on
    // the next request. The line under it states the current
    // posture's consequence in plain words, both ways.
    h += meshSwitchRow("mesh-idle-only", lendIdleOnly, "Lend only when idle", "Lend only when idle — off means this machine lends without waiting for a quiet minute");
    h += lendIdleOnly
      ? "<p style='color:var(--dim);font-size:12px'>On: this machine lends only after " + (lend.idleAfterSeconds != null ? lend.idleAfterSeconds : 60) + " seconds of quiet. Turn it off and it lends without waiting to be idle.</p>"
      : "<p style='color:var(--dim);font-size:12px'>Off: this machine lends without waiting to be idle — borrowed generations run alongside your own work, and your own replies may slow down. The caps above still apply, and lending still serves one borrowed generation at a time.</p>";
    // Build B: the thermal pause — the lender's named refusal
    // when its hardware is throttled. The switch is the
    // operator's own hand on it; a thermal watchdog's signal
    // file can hold the same pause (the status row then reads
    // thermally paused even with this switch off).
    h += meshSwitchRow("mesh-thermal-pause", lend.thermalPaused === true, "Thermal pause", "Thermal pause — while on, borrowed turns are refused by name instead of degrading into silence");
    h += lend.thermalPaused === true
      ? "<p style='color:var(--am);font-size:12px'>Paused: borrowers are told, by name, that lending is thermally paused here — and the Mesh status they probe says so too.</p>"
      : "<p style='color:var(--dim);font-size:12px'>Off: no thermal pause stands. A throttled machine should pause rather than cook — and a borrower should hear the reason, not silence.</p>";
    if (m.lendEnabled) h += "<p><button type='button' class='ghost' id='mesh-stop' aria-label='Stop lending now — ends lending and aborts any borrowed generation in flight' style='min-height:44px;color:var(--red);border-color:var(--red)'>Stop lending now</button></p>";
  h += "</div>";
  return h;
}
function meshPeerHtml(p, m) {
  var status = p.reachable === false ? meshUnreachableText(p) : p.probeBusy ? "busy" : p.probeLending ? "lending" : p.reachable === true ? (p.probeIdle ? "idle" : "reachable") : "not checked yet";
  var dot = p.reachable === false ? "var(--red)" : p.probeBusy ? "var(--am)" : p.reachable === true ? "#34d399" : "#9fb3c8";
  var t = p.tunnel || { enabled: false };
  var road = p.reachable === true ? "direct road answers" : p.reachable === false ? "direct road dark" : "direct road not checked yet";
  if (t.enabled) road += " · backup route on";
  else if (meshTunnelArmed[p.nodeId]) road += " · backup route armed — fields to finish, in Roads below";
  var h = "<div class='card'><div style='display:flex;align-items:center;gap:8px;flex-wrap:wrap'><span class='dot' style='background:" + dot + "'></span><b>" + esc(p.name) + "</b><span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(p.short || "") + "</span><span style='color:var(--dim);font-size:12px'>" + esc(status) + " · balance " + meshFmtSec(p.balanceSec) + "</span></div>" +
    (meshCapLine(p.capabilities) ? "<div style='color:var(--dim);font-size:12px;margin-top:4px'>" + esc(meshCapLine(p.capabilities)) + "</div>" : "") +
    (p.publicEndpoint ? "<div style='font-size:12px;color:var(--dim);margin-top:2px'>Public endpoint <span class='mono'>" + esc(p.publicEndpoint) + "</span> — declared on its card</div>" : "") +
          (p.reachable === false && p.lastProbeReason ? "<div style='font-size:12px;margin-top:4px'>" + esc(p.lastProbeReason) + "</div>" : "") +
          "<div style='display:flex;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap'><button class='switch' role='switch' aria-checked='" + (p.canBorrow ? "true" : "false") + "' data-mesh-borrow='" + esc(p.nodeId) + "' aria-label='Borrow from " + esc(p.name) + " — this machine borrows from it while this is on'><span class='knob'></span></button><span style='font-size:12px'>Can borrow from this machine</span>" +
          "<button type='button' class='ghost' data-mesh-remove='" + esc(p.nodeId) + "' aria-label='Remove the paired machine " + esc(p.name) + "' style='min-height:44px;margin-left:auto'>Remove</button></div>" +
    "<div style='font-size:12px;color:var(--dim);margin-top:6px'>Road: " + esc(road) + "</div>" +
    meshRelayHtml(p, m) + "</div>";
  return h;
}
function meshPeersHtml(m) {
  if (!m.enabled) return "";
  if (!m.peers || !m.peers.length) return "<div class='card'><h3 style='margin-top:0'>Peers</h3><p style='color:var(--dim);font-size:12px'>No machines paired yet. Download your PNG card at your door above, carry the file to the other machine, and bring its PNG card back to the drop zone there.</p></div>";
  var h = "";
  m.peers.forEach(function (p) { h += meshPeerHtml(p, m); });
  return h;
}
function meshRoadsHtml(m) {
  if (!m.enabled) return "";
  var h = "<div class='card'><h3 style='margin-top:0'>Roads</h3>";
  if (!m.peers || !m.peers.length) h += "<p style='color:var(--dim);font-size:12px'>No paired machines yet — the managed backup route is set per machine, here, once it is paired.</p>";
  (m.peers || []).forEach(function (p) {
    h += "<h4 style='margin:14px 0 0'>" + esc(p.name) + "</h4>" + meshTunnelHtml(p, m);
  });
  return h + "</div>";
}
function meshPngFileName() {
  // The download's file name, from this machine's Mesh name —
  // cosmetic only; the bridge names nothing.
  var m = meshViewState();
  var base = String(m.nodeName || "mesh").replace(/[^A-Za-z0-9-_]+/g, "-").replace(/^-+|-+$/g, "");
  return (base || "mesh") + "-mesh-card.png";
}
function meshImportPngFile(file) {
  // THE PNG card importer (Build 7, spec section 13): the file-
  // upload control and the drag-and-drop zone both land here,
  // so both paths run the same bytes through the same bridge
  // parser — there is no second, weaker path. The verdict,
  // success or one of the bridge's specific refusals, renders
  // at the drop zone in meshPngMsg: never a silent no-op.
  if (!file) return;
  if (CONFIG.backend !== "live") { meshPngMsg = "Pairing needs the live bridge — the bench does not simulate Mesh traffic."; render(); return; }
  meshPngMsg = "Reading " + file.name + "…"; render();
  var reader = new FileReader();
  reader.onload = function () {
    var url = String(reader.result || "");
    var b64 = url.indexOf(",") !== -1 ? url.split(",")[1] : "";
    if (!b64) { meshPngMsg = "That file could not be read — try the upload again."; render(); return; }
    fetch("/api/mesh/peers/png", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ png: b64 }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.ok) { meshState = j.mesh; meshPngMsg = "Peer added from the picture. Pairing is complete when this machine's card is added on the other side too."; }
        else meshPngMsg = (j && j.error) || "That picture was refused.";
        render();
      })
      .catch(function () { meshPngMsg = "The bridge did not answer — is it running?"; render(); });
  };
  reader.onerror = function () { meshPngMsg = "That file could not be read — try the upload again."; render(); };
  reader.readAsDataURL(file);
}
function meshTunnelPost(nodeId, enabled) {
  if (CONFIG.backend !== "live") { meshMsg = "The backup route needs the live bridge."; render(); return; }
  var hostEl = mainEl.querySelector("[data-mesh-tun-host='" + nodeId + "']");
  var portEl = mainEl.querySelector("[data-mesh-tun-port='" + nodeId + "']");
  var userEl = mainEl.querySelector("[data-mesh-tun-user='" + nodeId + "']");
  var body = { nodeId: nodeId, enabled: !!enabled };
  if (hostEl) body.sshHost = hostEl.value;
  if (portEl) body.sshPort = parseInt(portEl.value, 10);
  if (userEl) body.sshUser = userEl.value;
  fetch("/api/mesh/peers/tunnel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(function (r) { return r.json(); })
    .then(function (j) { if (j && j.ok) { meshState = j.mesh; delete meshTunnelArmed[nodeId]; meshMsg = "Backup route saved."; } else meshMsg = (j && j.error) || "The bridge refused."; render(); })
    .catch(function () { meshMsg = "The bridge did not answer — is it running?"; render(); });
}
function wireMeshCard() {
  var healthRun = document.getElementById("mesh-health-run");
  if (healthRun) healthRun.onclick = function () { meshRunHealth(); };
  var master = document.getElementById("mesh-master");
  if (master) master.onclick = function () { var m = meshViewState(); meshSave({ enabled: !m.enabled }); };
  var borrow = document.getElementById("mesh-borrow");
  if (borrow) borrow.onclick = function () { var m = meshViewState(); meshSave({ borrowEnabled: !m.borrowEnabled }); };
  var lend = document.getElementById("mesh-lend");
  if (lend) lend.onclick = function () { var m = meshViewState(); meshSave({ lendEnabled: !m.lendEnabled }); };
  var idleOnly = document.getElementById("mesh-idle-only");
  if (idleOnly) idleOnly.onclick = function () { var m = meshViewState(); var l = m.lend || {}; meshSave({ idleOnly: l.idleOnly === false ? true : false }); };
  var thermalPause = document.getElementById("mesh-thermal-pause");
  if (thermalPause) thermalPause.onclick = function () { var m = meshViewState(); var l = m.lend || {}; meshSave({ thermalPaused: l.thermalPaused !== true }); };
  var save = document.getElementById("mesh-save");
  if (save) save.onclick = function () {
    var nameEl = document.getElementById("mesh-name");
    var graceEl = document.getElementById("mesh-grace");
    var ledgerEl = document.getElementById("mesh-ledger-backup");
    var patch = {};
    if (nameEl) patch.nodeName = nameEl.value;
    // Build 4 (#154): the declared public endpoint rides the
    // same save as the name — the bridge canonicalizes it and
    // refuses the save in words when it is not a host:port.
    var endpointEl = document.getElementById("mesh-endpoint");
    if (endpointEl) patch.publicEndpoint = endpointEl.value;
    if (graceEl) patch.graceMs = parseInt(graceEl.value, 10);
    if (ledgerEl) patch.ledgerInBackup = !!ledgerEl.checked;
    // Build 7 (Fix F): the lending caps ride the same save.
    var shareEl = document.getElementById("mesh-cap-share");
    var genEl = document.getElementById("mesh-cap-gen");
    var peerCapEl = document.getElementById("mesh-cap-peer");
    if (shareEl) patch.maxSharePercent = parseInt(shareEl.value, 10);
    if (genEl) patch.maxGenerationsPerHour = parseInt(genEl.value, 10);
    if (peerCapEl) patch.perPeerPerHour = parseInt(peerCapEl.value, 10);
    var concEl = document.getElementById("mesh-cap-conc");
    if (concEl) patch.maxConcurrentBorrows = parseInt(concEl.value, 10);
    meshSave(patch);
  };
  var stop = document.getElementById("mesh-stop");
  if (stop) stop.onclick = function () {
    if (CONFIG.backend !== "live") { meshSave({ lendEnabled: false }); return; }
    fetch("/mesh/lend/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok) { meshState = j.mesh; meshMsg = "Lending is off — any borrowed generation in flight was stopped."; } else meshMsg = (j && j.error) || "The bridge refused."; render(); })
      .catch(function () { meshMsg = "The bridge did not answer — is it running?"; render(); });
  };
  var pngDl = document.getElementById("mesh-card-png");
  if (pngDl) pngDl.onclick = function () {
    if (CONFIG.backend !== "live") { meshMsg = "Mock mode — the live bridge issues the real PNG card."; render(); return; }
    fetch("/api/mesh/card.png").then(function (r) {
      var ct = r.headers.get("Content-Type") || "";
      if (ct.indexOf("image/png") === -1) return r.json().then(function (j) { meshMsg = (j && j.error) || "The bridge could not produce a PNG card."; render(); });
      return r.blob().then(function (b) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = meshPngFileName();
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        meshMsg = "PNG card downloaded — send the file itself (inside a .zip for chat apps)."; render();
      });
    }).catch(function () { meshMsg = "The bridge did not answer — is it running?"; render(); });
  };
  var pngFile = document.getElementById("mesh-png-file");
  if (pngFile) pngFile.onchange = function () {
    var f = pngFile.files && pngFile.files[0];
    pngFile.value = "";
    if (f) meshImportPngFile(f);
  };
  var pngZone = document.getElementById("mesh-png-zone");
  if (pngZone) {
    pngZone.addEventListener("dragover", function (e) {
      e.preventDefault();
      if (!meshPngDrag) { meshPngDrag = true; pngZone.style.borderColor = "var(--accent)"; }
    });
    pngZone.addEventListener("dragleave", function () {
      meshPngDrag = false; pngZone.style.borderColor = "var(--line)";
    });
    pngZone.addEventListener("drop", function (e) {
      e.preventDefault();
      meshPngDrag = false;
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) meshImportPngFile(f); else render();
    });
  }
  mainEl.querySelectorAll("[data-mesh-borrow]").forEach(function (b) {
    b.onclick = function () {
      var nodeId = b.getAttribute("data-mesh-borrow");
      var now = b.getAttribute("aria-checked") === "true";
      if (CONFIG.backend !== "live") { meshMsg = "Peer consent needs the live bridge."; render(); return; }
      fetch("/api/mesh/peers/can-borrow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodeId: nodeId, canBorrow: !now }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok) meshState = j.mesh; else meshMsg = (j && j.error) || "The bridge refused."; render(); })
        .catch(function () { meshMsg = "The bridge did not answer — is it running?"; render(); });
    };
  });
  mainEl.querySelectorAll("[data-mesh-relay]").forEach(function (b) {
    b.onclick = function () {
      var peer = b.getAttribute("data-peer");
      var other = b.getAttribute("data-other");
      var kind = b.getAttribute("data-mesh-relay");
      var now = b.getAttribute("aria-checked") === "true";
      if (CONFIG.backend !== "live") { meshMsg = "Relay consent needs the live bridge."; render(); return; }
      // The switch gate: the flip posts, and the page re-renders
      // from the bridge's returned payload — stored truth, never
      // the click's hope. A refusal (consent ticked from the DHD
      // door) lands in meshMsg at the head of this same card and
      // the re-render restores the switch to the stored state:
      // no snap-back without its reason, no reason stranded.
      fetch("/api/mesh/peers/relay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodeId: peer, kind: kind, other: other, on: !now }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok) meshState = j.mesh; else meshMsg = (j && j.error) || "The bridge refused."; render(); })
        .catch(function () { meshMsg = "The bridge did not answer — is it running?"; render(); });
    };
  });
  mainEl.querySelectorAll("[data-mesh-tunnel]").forEach(function (b) {
    b.onclick = function () {
      var nodeId = b.getAttribute("data-mesh-tunnel");
      var now = b.getAttribute("aria-checked") === "true";
      if (now) {
        // Build 5 (#179): turning OFF always lands at once — a
        // saved route posts its disable; an armed-only route
        // simply disarms, with nothing to post.
        var wasArmed = !!meshTunnelArmed[nodeId];
        delete meshTunnelArmed[nodeId];
        var vsOff = meshViewState();
        var peersNow = vsOff.peers || (vsOff.borrow || {}).peers || [];
        var pv = null;
        for (var i = 0; i < peersNow.length; i++) if (peersNow[i].nodeId === nodeId) pv = peersNow[i];
        if (pv && pv.tunnel && pv.tunnel.enabled) meshTunnelPost(nodeId, false);
        else if (wasArmed) render();
        return;
      }
      // Build 5 (#179): turning ON posts only when the route
      // fields already stand filled — the bridge refuses an
      // enable with a blank SSH host or user, and that refusal
      // re-rendered the switch off under the operator's finger.
      // With a blank field the flip ARMS the route instead: the
      // switch stays on, the route block says what is missing,
      // and focus lands on the first blank field. Save route
      // commits an armed route once the fields stand filled.
      var hostEl = mainEl.querySelector("[data-mesh-tun-host='" + nodeId + "']");
      var userEl = mainEl.querySelector("[data-mesh-tun-user='" + nodeId + "']");
      var host = hostEl ? hostEl.value.trim() : "";
      var user = userEl ? userEl.value.trim() : "";
      if (host && user) { delete meshTunnelArmed[nodeId]; meshTunnelPost(nodeId, true); return; }
      meshTunnelArmed[nodeId] = true;
      render();
      var miss = mainEl.querySelector(!host ? "[data-mesh-tun-host='" + nodeId + "']" : "[data-mesh-tun-user='" + nodeId + "']");
      if (miss) { try { miss.focus(); } catch (e) {} }
    };
  });
  mainEl.querySelectorAll("[data-mesh-tunnel-save]").forEach(function (b) {
    b.onclick = function () {
      var nodeId = b.getAttribute("data-mesh-tunnel-save");
      var sw = mainEl.querySelector("[data-mesh-tunnel='" + nodeId + "']");
      meshTunnelPost(nodeId, sw ? sw.getAttribute("aria-checked") === "true" : false);
    };
  });
  mainEl.querySelectorAll("[data-mesh-tunnel-auth]").forEach(function (b) {
    b.onclick = function () {
      var nodeId = b.getAttribute("data-mesh-tunnel-auth");
      var action = b.getAttribute("data-auth-action") || "authorize";
      if (CONFIG.backend !== "live") { meshMsg = "Tunnel keys need the live bridge."; render(); return; }
      // Build 8: authorize opens the crown confirm strip on the
      // peer's own card; revoke — open through every door —
      // posts at once.
      if (action === "authorize") { meshTunnelConfirmFor = nodeId; meshTunnelAuthMsg = null; render(); return; }
      fetch("/api/mesh/peers/tunnel-authorize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodeId: nodeId, action: action }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok) { meshState = j.mesh; meshTunnelAuthMsg = { nodeId: nodeId, ok: true, text: j.message || "Saved." }; } else meshTunnelAuthMsg = { nodeId: nodeId, ok: false, text: (j && (j.error || j.message)) || "The bridge refused." }; render(); })
        .catch(function () { meshTunnelAuthMsg = { nodeId: nodeId, ok: false, text: "The bridge did not answer — is it running?" }; render(); });
    };
  });
  mainEl.querySelectorAll("[data-mesh-tunnel-confirm]").forEach(function (b) {
    b.onclick = function () {
      var nodeId = b.getAttribute("data-mesh-tunnel-confirm");
      var inp = document.getElementById("mesh-tunnel-confirm-in");
      fetch("/api/mesh/peers/tunnel-authorize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodeId: nodeId, action: "authorize", confirm: inp ? inp.value : "", badge: CONFIG.operatorBadge || "" }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok) { meshState = j.mesh; meshTunnelConfirmFor = null; meshTunnelAuthMsg = { nodeId: nodeId, ok: true, text: j.message || "Saved." }; } else meshTunnelAuthMsg = { nodeId: nodeId, ok: false, text: (j && (j.error || j.message)) || "The bridge refused." }; render(); })
        .catch(function () { meshTunnelAuthMsg = { nodeId: nodeId, ok: false, text: "The bridge did not answer — is it running?" }; render(); });
    };
  });
  mainEl.querySelectorAll("[data-mesh-tunnel-cancel]").forEach(function (b) {
    b.onclick = function () { meshTunnelConfirmFor = null; render(); };
  });
  mainEl.querySelectorAll("[data-mesh-repair-clear]").forEach(function (b) {
    b.onclick = function () {
      var nodeId = b.getAttribute("data-mesh-repair-clear");
      if (CONFIG.backend !== "live") { meshHealthMsg = "The repair needs the live bridge."; render(); return; }
      fetch("/api/mesh/peers/repair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodeId: nodeId }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok) { meshState = j.mesh; meshHealth = j.health; meshHealthMsg = j.message || "Repaired."; } else meshHealthMsg = (j && j.error) || "The bridge refused the repair."; render(); })
        .catch(function () { meshHealthMsg = "The bridge did not answer — is it running?"; render(); });
    };
  });
  mainEl.querySelectorAll("[data-mesh-repair-import]").forEach(function (b) {
    b.onclick = function () {
      meshPngMsg = "Import the fresh card here — it replaces the dead addresses on the old record; the pairing, its pin, and its history are kept.";
      var zone = document.getElementById("mesh-png-zone");
      if (zone) { try { zone.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { try { zone.scrollIntoView(); } catch (e2) {} } }
    };
  });
  mainEl.querySelectorAll("[data-mesh-remove]").forEach(function (b) {
    b.onclick = function () {
      var nodeId = b.getAttribute("data-mesh-remove");
      if (CONFIG.backend !== "live") { meshMsg = "Unpairing needs the live bridge."; render(); return; }
      fetch("/api/mesh/peers/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nodeId: nodeId }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok) { meshState = j.mesh; meshMsg = "Peer removed."; } else meshMsg = (j && j.error) || "The bridge refused."; render(); })
        .catch(function () { meshMsg = "The bridge did not answer — is it running?"; render(); });
    };
  });
}
function wireLocalNetwork() {
  var det = document.getElementById("local-net-details");
  if (det) det.addEventListener("toggle", function () { localNetOpen = det.open; });
  var copyWith = function (text, which) {
    var done = function () { localNetCopied = which; render(); setTimeout(function () { if (localNetCopied === which) { localNetCopied = ""; render(); } }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(function () {});
  };
  var lanBtn = document.getElementById("local-net-copy-lan");
  if (lanBtn) lanBtn.onclick = function () { var ps = publicState || CONFIG.publicServer || {}; if (ps.lanUrl) copyWith(ps.lanUrl, "lan"); };
  var codeBtn = document.getElementById("local-net-copy-code");
  if (codeBtn) codeBtn.onclick = function () { var ps = publicState || CONFIG.publicServer || {}; if (ps.accessCode) copyWith(ps.accessCode, "code"); };
  var setBtn = document.getElementById("local-net-settings");
  if (setBtn) setBtn.onclick = function () { view = "DHD"; dockOpen = false; render(); };
}
var sudoState = null;   // live: the bridge's sudo truth from /api/status (Build 3, #209) — {enabled, state}
var sudoArmOpen = false;    // the Settings card's masked prompt is revealed
var sudoArmBusy = false;    // an arm request is in flight — the switch will not double-flip
var sudoArmError = null;    // a refusal, shown on the same card that was flipped
var sudoAuditEntries = null; // the audit, loaded on demand (read-only)
function sudoWarnHtml() {
  return "<details id='sudo-warn'" + (sudoWarnOpen ? " open" : "") + " style='margin-top:6px'>" +
    "<summary style='color:var(--red);font-size:12px;cursor:pointer'>Sudo Mode Warning</summary>" +
    "<div style='color:var(--red);font-size:12px;margin-top:4px'>" + esc(SUDO_WARNING_LINE) + "</div></details>";
}
function renderSudo(live) {
  // Build 3 (#209): the status column READS sudo mode; it no
  // longer owns it. Arming lives in Settings \u2192 System \u2014 a
  // masked prompt feeding "sudo -v" once; no password is ever
  // held by this page. Here the column shows the bridge's own
  // state (Armed / Expired) with a Disarm button, and per the
  // #204 law the row is ABSENT when the feature is off or its
  // state is not yet known \u2014 never greyed, never guessed.
  // Mock mode reads the simulated CONFIG flag instead.
  if (CONFIG.backend !== "live") {
    if (!CONFIG.sudo) return "";
    return "<div class='stat'><span class='dot' style='background:var(--red)'></span><span style='color:var(--dim)'>SUDO MODE</span><br>" +
      "<span class='mono' style='font-weight:700;color:var(--red)'>On \u2014 root (simulated)</span> " +
      "<button class='ghost' id='sudo-disarm-status' style='min-height:44px;padding:6px 10px'>Disarm</button>" +
      sudoWarnHtml() + "</div>";
  }
  if (live && live.sudo) sudoState = live.sudo;
  if (!sudoState || !sudoState.enabled) return "";
  var armed = sudoState.state === "armed";
  return "<div class='stat'><span class='dot' style='background:" + (armed ? "var(--red)" : "var(--am)") + "'></span><span style='color:var(--dim)'>SUDO MODE</span><br>" +
    "<span class='mono' style='font-weight:700;color:" + (armed ? "var(--red)" : "var(--am)") + "'>" + (armed ? "Armed \u2014 root" : "Expired \u2014 re-warm in Settings") + "</span> " +
    "<button class='ghost' id='sudo-disarm-status' style='min-height:44px;padding:6px 10px'>Disarm</button>" +
    sudoWarnHtml() + "</div>";
}
function wireSudo() {
  var warn = document.getElementById("sudo-warn");
  if (warn) warn.addEventListener("toggle", function () { sudoWarnOpen = warn.open; });
  var dis = document.getElementById("sudo-disarm-status");
  if (dis) dis.onclick = function () {
    if (CONFIG.backend !== "live") { CONFIG.sudo = false; saveCfg(); render(); return; }
    dis.disabled = true; dis.textContent = "Disarming\u2026";
    fetch("/api/sudo/disarm", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.sudo) sudoState = j.sudo; CONFIG.sudo = false; render(); })
      .catch(function () { render(); });
  };
}
function wireSudoCard() {
  var sw = document.getElementById("set-sudo-sw");
  if (sw) sw.onclick = function () {
    if (sudoArmBusy) return;
    var on = CONFIG.backend === "live" ? !!(sudoState && sudoState.enabled) : !!CONFIG.sudo;
    if (on) { disarmSudo(); return; }
    // Flipping on reveals the prompt on this same card; the
    // switch itself turns on only when the bridge confirms.
    sudoArmOpen = true; sudoArmError = null; render();
    var f = document.getElementById("set-sudo-pw"); if (f) f.focus();
  };
  var arm = document.getElementById("set-sudo-arm");
  if (arm) arm.onclick = submitSudoArm;
  var pw = document.getElementById("set-sudo-pw");
  if (pw) pw.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); submitSudoArm(); } };
  var cancel = document.getElementById("set-sudo-cancel");
  if (cancel) cancel.onclick = function () { sudoArmOpen = false; sudoArmError = null; render(); };
  var rewarm = document.getElementById("set-sudo-rewarm");
  if (rewarm) rewarm.onclick = function () { sudoArmOpen = true; sudoArmError = null; render(); var f = document.getElementById("set-sudo-pw"); if (f) f.focus(); };
  var aud = document.getElementById("set-sudo-audit");
  if (aud) aud.onclick = function () {
    if (CONFIG.backend !== "live") { sudoAuditEntries = []; render(); return; }
    fetch("/api/sudo/audit").then(function (r) { return r.json(); }).then(function (j) { sudoAuditEntries = (j && j.entries) || []; render(); }).catch(function () { sudoAuditEntries = []; render(); });
  };
}
function submitSudoArm() {
  if (sudoArmBusy) return;
  var f = document.getElementById("set-sudo-pw");
  var pw = f ? f.value : "";
  if (!pw) { sudoArmError = "Enter the sudo password to arm sudo mode."; render(); return; }
  if (CONFIG.backend !== "live") { CONFIG.sudo = true; sudoArmOpen = false; sudoArmError = null; saveCfg(); render(); return; }
  sudoArmBusy = true; sudoArmError = null; render();
  fetch("/api/sudo/arm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      sudoArmBusy = false;
      if (j && j.sudo) sudoState = j.sudo;
      if (j && j.ok) { sudoArmOpen = false; sudoArmError = null; CONFIG.sudo = true; }
      else { sudoArmError = (j && j.error) || "sudo mode was not armed."; sudoArmOpen = true; }
      render();
    })
    .catch(function () { sudoArmBusy = false; sudoArmError = "Could not reach the bridge to arm sudo mode."; sudoArmOpen = true; render(); });
}
function disarmSudo() {
  if (CONFIG.backend !== "live") { CONFIG.sudo = false; sudoAuditEntries = null; saveCfg(); render(); return; }
  fetch("/api/sudo/disarm", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
    .then(function (r) { return r.json(); })
    .then(function (j) { if (j && j.sudo) sudoState = j.sudo; CONFIG.sudo = false; sudoAuditEntries = null; render(); })
    .catch(function () { render(); });
}
