"use strict";
// mesh.js: Mesh.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

function renderMeshStatus() {
  var m = meshViewState();
  var dot = meshDotColor(m);
  var line = "Off";
  if (m.enabled) {
    // Build .87: a warning from the payload outranks every other
    // line — the row is the persistent warning surface, so a
    // dropped or unreachable peer is what the row SAYS, in the
    // payload's own short words ("<name> dropped"). Short by
    // construction, and the span wraps rather than widening the
    // column on a phone.
    if (m.state === "warning" && m.warning) line = m.warning;
    // Build 8 (#154; ruling 2026-11-13): while this node keeps a
    // fedinet, the headline is the STATE — "Mesh Online" — not a
    // census of pairs. A warning still outranks it (the row is
    // the persistent warning surface), and the activity words
    // below still speak while work is actually moving.
    else if (m.headline) line = m.headline;
    else if (m.borrowing) line = "Borrowing now";
    else if (m.lendingNow) line = "Lending now";
    else if (m.lendEnabled && m.borrowEnabled) line = "On — " + (m.lend && m.lend.idleOnly === false ? "lending even while busy" : "lending when idle") + " · borrowing automatic";
    else if (m.lendEnabled) line = "On — " + (m.lend && m.lend.idleOnly === false ? "lending even while busy" : "lending when idle");
    else if (m.borrowEnabled) line = m.peers && m.peers.length ? "On — borrowing automatic" : "On — no peers paired yet";
    else line = "On — borrowing and lending both off";
  }
  var h = "<div class='stat'><span class='dot" + (m.enabled ? " pdot" : "") + "' style='background:" + dot + "'></span><span class='t-dim'>Apex | Mesh</span><br>" +
    "<span class='v mono bold' style='overflow-wrap:anywhere'>" + esc(line) + "</span>";
  h += "<details id='mesh-details'" + (meshDetailsOpen ? " open" : "") + " class='mt-2'><summary class='note pointer'>Mesh details</summary><div class='mt-6'>";
  if (!m.enabled) {
    h += "<div class='note'>Mesh is off. Turn it on from the Mesh page to pair this machine with your others.</div>";
  } else {
    h += "<div class='label'>THIS MACHINE</div><div class='text-sm'>" + esc(m.nodeName || "Unnamed") + (m.nodeId ? " · <span class='mono'>" + esc(String(m.nodeId).slice(0, 12)) + "</span>" : "") + "</div>";
    if (m.peers && m.peers.length) {
      h += "<div class='label mt-8'>PAIRED MACHINES</div>";
      m.peers.forEach(function (p) {
        var reach = (p.status && p.status !== "unknown") ? p.status : p.reachable === true ? "reachable" : p.reachable === false ? "unreachable" : "not checked yet";
        if (p.status === "unreachable" || (p.status == null && p.reachable === false)) reach = meshUnreachableText(p);
        h += "<div class='text-sm mt-2'>" + esc(p.name) + " <span class='t-dim'>· " + reach + " · balance " + meshFmtSec(p.balanceSec) + "</span></div>";
      });
    } else {
      h += "<div class='note mt-4'>No machines paired yet — pairing is a card exchange, on the Mesh page.</div>";
    }
  }
  h += "</div></details></div>";
  return h;
}
function wireMeshStatus() {
  var det = document.getElementById("mesh-details");
  if (det) det.addEventListener("toggle", function () { meshDetailsOpen = det.open; });
}
function meshSave(patch) {
  if (patch.borrowEnabled) { meshPrivacyAcked = true; try { localStorage.setItem("navi.meshPrivacyAck", "1"); } catch (e) {} }
  if (CONFIG.backend !== "live") {
    var m = CONFIG.mesh = CONFIG.mesh || { enabled: false, role: "both", nodeName: "", publicEndpoint: "", listenPorts: [8765, 8443, 2475], borrow: { enabled: true, graceMs: 2000, peers: [] }, lend: { enabled: false, maxSharePercent: 25, maxGenerationsPerHour: 20, perPeerPerHour: 10, idleOnly: true, idleAfterSeconds: 60 }, port: 8765, nodeId: "", ledger: true, ledgerInBackup: false };
    m.borrow = m.borrow || { enabled: true, graceMs: 2000, peers: [] };
    m.lend = m.lend || { enabled: false, maxSharePercent: 25, maxGenerationsPerHour: 20, perPeerPerHour: 10, idleOnly: true, idleAfterSeconds: 60 };
    if (patch.enabled != null) m.enabled = patch.enabled;
    if (patch.nodeName != null) m.nodeName = patch.nodeName;
    if (patch.publicEndpoint != null) m.publicEndpoint = patch.publicEndpoint;
    if (patch.borrowEnabled != null) m.borrow.enabled = patch.borrowEnabled;
    if (patch.graceMs != null) m.borrow.graceMs = patch.graceMs;
    if (patch.lendEnabled != null) m.lend.enabled = patch.lendEnabled;
    if (patch.maxSharePercent != null) m.lend.maxSharePercent = patch.maxSharePercent;
    if (patch.maxGenerationsPerHour != null) m.lend.maxGenerationsPerHour = patch.maxGenerationsPerHour;
    if (patch.perPeerPerHour != null) m.lend.perPeerPerHour = patch.perPeerPerHour;
    if (patch.idleOnly != null) m.lend.idleOnly = patch.idleOnly;
    if (patch.ledgerInBackup != null) m.ledgerInBackup = patch.ledgerInBackup;
    saveCfg(); meshMsg = "Saved (mock mode — simulated)."; render(); return;
  }
  fetch("/api/mesh/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && j.ok) { meshState = j.mesh; meshMsg = "Saved."; }
      else meshMsg = (j && j.error) || "The bridge refused that change.";
      render();
    })
    .catch(function () { meshMsg = "The bridge did not answer — is it running?"; render(); });
}
function meshSwitchRow(id, on, label, ariaLabel, locked) {
  // Build 6 (#86): a locked switch is the same switch, dimmed
  // and disabled — no new visual language. It is used for the
  // Lend switch on the DHD-door view while lending is off: the
  // bridge refuses that turn-on in person only, so the control
  // says so instead of dressing as a working toggle.
  var lockAttrs = locked ? " disabled aria-disabled='true'" : "";
  var lockStyle = locked ? " style='opacity:.45;cursor:not-allowed'" : "";
  return "<div class='flex items-center gap-8 mt-8'><button class='switch' id='" + id + "' role='switch' aria-checked='" + (on ? "true" : "false") + "' aria-label='" + esc(ariaLabel) + "'" + lockAttrs + lockStyle + "><span class='knob'></span></button><span>" + esc(label) + "</span></div>";
}
function meshCapLine(caps) {
  // One node's capability line for the roster: hardware class,
  // GPU (or CPU), RAM, model, speed class, caps — the peer's own
  // self-report from its card / latest probe. Absent fields are
  // skipped, never invented. Addresses are NEVER part of this
  // line: a peer's addresses are plumbing, not display.
  if (!caps) return "";
  var bits = [];
  if (caps.hardwareClass) bits.push(caps.hardwareClass);
  if (caps.gpu) bits.push(caps.gpu);
  else if (caps.cpu) bits.push(caps.cpu);
  if (caps.ramGB) bits.push((Math.round(caps.ramGB * 10) / 10) + " GiB RAM");
  bits.push("model " + (caps.model || "navi"));
  if (caps.speedClass) bits.push(caps.speedClass);
  if (caps.caps) bits.push("lends at most " + caps.caps.maxSharePercent + "% of each hour, " + caps.caps.maxGenerationsPerHour + " generations an hour");
  // Build 7 (Fix F2): the posture closes the line, stated the
  // same way on the machine's own row and every peer row.
  bits.push(caps.idleOnly === false ? "lends even while busy" : "lends when idle");
  return bits.join(" · ");
}
function meshHealthHtml() {
  // The Mesh health check card (0.2.0e Build 1, #143): the two
  // decisive reads of the field diagnosis, run by the product
  // itself — this machine's disk certificate against the one
  // its door presents, every peer's pinned fingerprint against
  // the one it presents, the bridge census, and the door's
  // owner. Operator-triggered; results render here, the
  // fingerprints side by side, every verdict in words. The
  // check changes nothing — it only reports.
  var m = meshViewState();
  var h = "<div class='card'><h3>Mesh health check</h3>";
  if (CONFIG.backend !== "live") {
    h += "<p class='t-dim'>The health check runs through the live bridge — switch the backend to Live in Settings and it will be here.</p></div>";
    return h;
  }
  if (!m.enabled) {
    h += "<p class='t-dim'>Mesh is off — the check reads the live Mesh door, so turn Mesh on above first.</p></div>";
    return h;
  }
  h += "<p class='t-dim'>When a pair goes dark and the roster's word is not enough: this check compares the certificate on this machine's disk with the one its Mesh door actually presents, holds every paired machine's pinned fingerprint up against the certificate it presents, counts the bridges running here, and names the process that owns the Mesh door. The check itself changes nothing — and where a record can be healed in place, the heal is offered right on the card that names the problem.</p>";
  h += "<p><button type='button' class='act tap' id='mesh-health-run' aria-label='Run the Mesh health check'" + (meshHealthBusy ? " disabled" : "") + ">" + (meshHealthBusy ? "Checking…" : "Run health check") + "</button></p>";
  if (meshHealthMsg) h += "<p class='text-sm'>" + esc(meshHealthMsg) + "</p>";
  var hh = meshHealth;
  if (hh) {
    var fp = function (v) { return v ? "<span class='mono' style='overflow-wrap:anywhere'>" + esc(v) + "</span>" : "<span class='t-dim'>—</span>"; };
    var verdictWord = function (v) { return v === "match" ? "match" : v === "mismatch" ? "MISMATCH" : v === "own-door" ? "your own door" : v === "not-listening" ? "not answering" : v === "unauthorized" ? "signature refused" : v === "unreachable" ? "unreachable" : v === "off" ? "off" : v; };
    h += "<p class='text-md'><b>" + esc(hh.summary || "") + "</b></p>";
    var sf = hh.self || {};
    h += "<div class='mt-6' style='border:1px solid var(--line);border-radius:6px;padding:8px'>" +
      "<div class='note tracked'>THIS MACHINE — CERTIFICATE</div>" +
      "<div class='text-sm mt-4'>On disk: " + fp(sf.diskFingerprint) + "</div>" +
      "<div class='text-sm mt-2'>Presented: " + fp(sf.presentedFingerprint) + "</div>" +
      "<div class='text-sm mt-4'><b>" + esc(verdictWord(sf.verdict)) + "</b> — " + esc(sf.verdictText || "") + "</div></div>";
    var pr = hh.processes || {};
    h += "<div class='mt-6' style='border:1px solid var(--line);border-radius:6px;padding:8px'>" +
      "<div class='note tracked'>PROCESSES — WHO SERVES THE DOOR</div>" +
      "<div class='text-sm mt-4'>" + esc(pr.verdictText || "") + "</div></div>";
    (hh.peers || []).forEach(function (pp) {
      h += "<div class='mt-6' style='border:1px solid var(--line);border-radius:6px;padding:8px'>" +
        "<div class='flex items-center gap-8 wrap'><b>" + esc(pp.name) + "</b><span class='note'>" + esc(verdictWord(pp.verdict)) + (pp.stage && pp.verdict !== "match" && pp.verdict !== "own-door" ? " · failed at the " + esc(pp.stage) + " stage" : "") + "</span></div>" +
        "<div class='text-sm mt-4'>Pinned by its card: " + fp(pp.pinnedFingerprint) + "</div>" +
        "<div class='text-sm mt-2'>It presents: " + fp(pp.presentedFingerprint) + "</div>" +
        "<div class='text-sm mt-4'>" + esc(pp.verdictText || "") + "</div>" +
        (pp.repair ? "<div class='text-sm mt-6' style='border-top:1px dashed var(--line);padding-top:6px'>" + esc(pp.repair.sentence) + "</div><div class='flex gap-8 wrap mt-6'><button type='button' class='act tap' data-mesh-repair-import='" + esc(pp.nodeId) + "' aria-label='Import a fresh card for " + esc(pp.name) + "'>Import a fresh card</button><button type='button' class='ghost tap' data-mesh-repair-clear='" + esc(pp.nodeId) + "' aria-label='Clear the dead addresses from " + esc(pp.name) + "'s record'>Clear the dead addresses</button></div>" : "") + "</div>";
    });
    (hh.relay || []).forEach(function (rr) {
      h += "<div class='mt-6' style='border:1px solid var(--line);border-radius:6px;padding:8px'>" +
        "<div class='note tracked'>RELAY — TO " + esc(String(rr.toName || "").toUpperCase()) + " VIA " + esc(String(rr.viaName || "").toUpperCase()) + "</div>" +
        "<div class='text-sm mt-4'>" + esc(rr.verdictText || "") + "</div></div>";
    });
  }
  h += "</div>";
  return h;
}
function meshRunHealth() {
  if (meshHealthBusy) return;
  meshHealthBusy = true; meshHealthMsg = ""; render();
  fetch("/api/mesh/health", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      meshHealthBusy = false;
      if (j && j.ok && j.health) { meshHealth = j.health; meshHealthMsg = ""; }
      else meshHealthMsg = (j && j.error) || "The bridge refused the check.";
      render();
    })
    .catch(function () { meshHealthBusy = false; meshHealthMsg = "The bridge did not answer — is it running?"; render(); });
}
function meshTunnelHtml(p, m) {
  // Build 4 (#178): one paired machine's managed backup route —
  // the SSH tunnel this bridge keeps open itself — plus the
  // lender-side act for that machine's tunnel key. The route
  // fields always render (the switch says whether the road is
  // live); authorizing is offered only off the DHD view, the
  // same in-person doctrine as arming lending, and the bridge
  // refuses it there regardless.
  var t = p.tunnel || { enabled: false, sshHost: "", sshPort: 227, sshUser: "", localPort: null };
  var sug = (p.tunnelSuggestion && p.tunnelSuggestion.sshHost) || "";
  var armed = !t.enabled && !!meshTunnelArmed[p.nodeId];
  var inp = "min-height:44px;background:var(--panel2);border:1px solid var(--line);color:var(--text);border-radius:4px;padding:8px";
  var h = "<div class='mt-8 divider-top pt-8'>" +
    "<div class='flex items-center gap-8 wrap'><button class='switch' role='switch' aria-checked='" + (t.enabled || armed ? "true" : "false") + "' data-mesh-tunnel='" + esc(p.nodeId) + "' aria-label='Backup route to " + esc(p.name) + " — a managed SSH tunnel this bridge keeps open itself'><span class='knob'></span></button><span class='text-sm'>Backup route — managed SSH tunnel</span></div>" +
    "<div class='row mt-8 wrap gap-6'>" +
    "<label class='text-sm'>SSH host <input type='text' data-mesh-tun-host='" + esc(p.nodeId) + "' value='" + esc(t.sshHost || sug) + "' placeholder='e.g. ssh.example.org' aria-label='SSH host for the backup route to " + esc(p.name) + "' style='" + inp + "'></label>" +
    "<label class='text-sm'>SSH port <input type='number' data-mesh-tun-port='" + esc(p.nodeId) + "' value='" + (t.sshPort || 227) + "' min='1' max='65535' aria-label='SSH port for the backup route to " + esc(p.name) + "' style='width:84px;" + inp + "'></label>" +
    "<label class='text-sm'>SSH user <input type='text' data-mesh-tun-user='" + esc(p.nodeId) + "' value='" + esc(t.sshUser || "") + "' aria-label='SSH user for the backup route to " + esc(p.name) + "' style='" + inp + "'></label>" +
    "<button type='button' class='ghost tap' data-mesh-tunnel-save='" + esc(p.nodeId) + "' aria-label='Save the backup route to " + esc(p.name) + "'>Save route</button></div>";
  if (!t.enabled && !armed) {
    h += "<p class='note mt-6'>The walked path, three presses: flip the switch to arm the route" + (sug ? " — the SSH host is already filled in from the public endpoint " + esc(p.name) + " declared on its card" : "") + ", fill whichever field is still blank, then Save route, and the bridge keeps the tunnel open by itself. One step no button here can take: " + esc(p.name) + " must authorize this machine's tunnel key on its own dashboard — a crown act there, spoken by name (and, through its DHD door, under its Operator Badge) — before the tunnel can open. It is never the borrower's to give.</p>";
  }
  if (armed) {
    h += "<p class='text-sm mt-6 t-accent'>The route is armed, not on: it still needs that machine's SSH host and user. Fill in whichever is blank above and press Save route — the bridge keeps the tunnel from there.</p>";
  }
  if (t.enabled) {
    h += p.tunnelSentence
      ? "<p class='text-sm mt-6'>" + esc(p.tunnelSentence) + "</p>"
      : "<p class='note mt-6'>The bridge keeps this tunnel open itself — no command to run, nothing to keep alive by hand. Direct addresses are always tried first; the tunnel is the road of last resort.</p>";
  }
  if (p.hasTunnelKey) {
    // Build 8: authorizing a tunnel key is a CROWN ACT (the
    // 2026-11-13 ruling amended Build 4's in-person-only door):
    // it runs at the desk and through DHD alike, under a
    // named-action confirm — and through DHD, the Operator
    // Badge step-up rides with it. Revoking stays open through
    // every door. The confirm strip opens ON THIS CARD and a
    // refusal lands on it too — never a silent snap-back.
    h += "<div class='flex items-center gap-8 mt-8 wrap'><button type='button' class='ghost tap' data-mesh-tunnel-auth='" + esc(p.nodeId) + "' data-auth-action='" + (p.tunnelKeyAuthorized ? "revoke" : "authorize") + "' aria-label='" + (p.tunnelKeyAuthorized ? "Revoke " : "Authorize ") + esc(p.name) + "'s tunnel key on this machine'>" + (p.tunnelKeyAuthorized ? "Revoke tunnel key" : "Authorize tunnel key") + "</button><span class='note'>" + (p.tunnelKeyAuthorized ? "This machine lets " + esc(p.name) + "'s tunnel key forward to its Mesh door — nothing else. Revoking works from anywhere." : "Let " + esc(p.name) + " keep a backup tunnel to this machine's Mesh door — forwarding only, to this door only. A crown act: it asks you to speak its name" + (m.viaDhd ? ", and your Operator Badge rides as the step-up through this door" : "") + ".") + "</span></div>";
    if (meshTunnelConfirmFor === p.nodeId && !p.tunnelKeyAuthorized) {
      h += "<div class='mt-8' style='border:1px solid var(--warn);border-radius:8px;padding:10px'><b class='text-sm'>A crown act — speak its name.</b><p class='note mt-4'>Type the words <span class='mono t-text'>authorize tunnel key for " + esc(p.name) + "</span> to confirm. The act lands in the Federation audit log.</p><div class='row mt-6'><input class='grow' id='mesh-tunnel-confirm-in' type='text' placeholder='authorize tunnel key for " + esc(p.name) + "' aria-label='Type the confirm words'><button class='act tap' data-mesh-tunnel-confirm='" + esc(p.nodeId) + "'>Confirm</button><button class='ghost tap' data-mesh-tunnel-cancel='1'>Cancel</button></div></div>";
    }
    if (meshTunnelAuthMsg && meshTunnelAuthMsg.nodeId === p.nodeId) {
      h += "<p style='font-size:12px;margin-top:6px;color:" + (meshTunnelAuthMsg.ok ? "var(--accent)" : "#f58a8a") + "'>" + esc(meshTunnelAuthMsg.text) + "</p>";
    }
  } else {
    h += "<p class='note mt-8'>" + esc(p.name) + "'s card carries no tunnel key — it predates the managed backup route. Re-share its card from its Mesh page and pair it again, and the key arrives with the card.</p>";
  }
  h += "</div>";
  return h;
}
function meshRelayHtml(p, m) {
  // 0.2.0e Build 7 (#154): one paired machine's relay consent —
  // the third road. When the direct road to a lender is dark, a
  // paired third machine can carry the sealed envelope; the
  // carrier sees envelope metadata only, never the words. Three
  // consents meet for every carriage, and each lives on its own
  // machine: this machine's two ticks render here on the
  // carrier's card (may carry mine out; may carry to me), and
  // the carrier's own tick renders here too, on the ASKER's
  // card (I will carry theirs) — the section reads the stored
  // lists from the payload, so the switches, the saved config,
  // and a reload all show the same truth. Nothing renders at
  // all until a third machine is paired: a relay needs three.
  var peers = (m && m.peers) || [];
  if (peers.length < 2) return "";
  var others = peers.filter(function (q) { return q.nodeId !== p.nodeId; });
  if (!others.length) return "";
  var row = function (kind, list, q, label) {
    var on = (list || []).indexOf(q.nodeId) >= 0;
    return "<div class='flex items-center gap-8 mt-6 wrap'><button class='switch' role='switch' aria-checked='" + (on ? "true" : "false") + "' data-mesh-relay='" + kind + "' data-peer='" + esc(p.nodeId) + "' data-other='" + esc(q.nodeId) + "' aria-label='" + esc(label) + "'><span class='knob'></span></button><span class='text-sm'>" + esc(q.name) + "</span></div>";
  };
  var h = "<div class='mt-8 divider-top pt-8'>" +
    "<div class='text-sm'><b>Relay</b> — sealed carriage when a direct road is dark</div>" +
    "<p class='note mt-4'>If this machine cannot reach another paired machine directly, a third machine can carry the envelope — sealed on both hops; the carrier sees who asks, who is asked, and how many bytes, never the words. A carriage needs all three machines' consent for the pair, each ticked on its own machine; unticking any one stops the next carriage.</p>";
  h += "<div class='text-sm mt-8'>" + esc(p.name) + " may carry <b>my</b> envelopes to:</div>";
  others.forEach(function (q) { h += row("carryTo", p.relayCarryTo, q, p.name + " may carry my envelopes to " + q.name); });
  h += "<div class='text-sm mt-8'>" + esc(p.name) + " may carry envelopes <b>to me</b> from:</div>";
  others.forEach(function (q) { h += row("acceptFrom", p.relayAcceptFrom, q, p.name + " may carry envelopes to me from " + q.name); });
  h += "<div class='text-sm mt-8'><b>I</b> will carry " + esc(p.name) + "'s envelopes to:</div>";
  others.forEach(function (q) { h += row("willCarryTo", p.relayWillCarryTo, q, "I will carry " + p.name + "'s envelopes to " + q.name); });
  if (m.viaDhd) h += "<p class='note mt-6'>You are viewing through the DHD door: these ticks can be unticked from here, but consent itself is given at this machine, in person — a tick flipped on here will be refused, and the refusal will say so.</p>";
  h += "</div>";
  return h;
}
function meshPostureHtml(m) {
  // The posture sentence under the page header (0.2.0e Build
  // 10, #196): the same priority the status column's Mesh row
  // speaks — a warning first, then the federation headline
  // ("Mesh Online" — the state, not a census of pairs), then
  // activity, then the plain on/off posture.
  var line;
  if (!m.enabled) line = "The Mesh is off — this machine neither lends nor borrows. Turn it on at your door and it can pair with your other machines.";
  else if (m.state === "warning" && m.warning) line = m.warning;
  else if (m.headline) line = m.headline + " — this node keeps a federation, and the door below is its own.";
  else if (m.borrowing) line = "Borrowing now — a paired machine is answering for this one.";
  else if (m.lendingNow) line = "Lending now — this machine is answering for a paired machine.";
  else if (m.lendEnabled && m.borrowEnabled) line = "On — " + (m.lend && m.lend.idleOnly === false ? "lending even while busy" : "lending when idle") + " · borrowing automatic.";
  else if (m.lendEnabled) line = "On — " + (m.lend && m.lend.idleOnly === false ? "lending even while busy" : "lending when idle") + ".";
  else if (m.borrowEnabled) line = "On — borrowing automatic.";
  else line = "On — borrowing and lending both off.";
  return "<p class='t-dim'>" + esc(line) + "</p>";
}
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
  if (meshMsg) h += "<p class='text-sm'>" + esc(meshMsg) + "</p>";
  h += meshDoorHtml(m);
  h += meshLendBorrowHtml(m);
  h += meshPeersHtml(m);
  h += meshRoadsHtml(m);
  h += meshHealthHtml();
  return h;
}
function meshDoorHtml(m) {
  var h = "<div class='card'><h3 class='mt-0'>Your door</h3>" +
    "<p class='t-dim'>Pooled inference across your machines: a stronger machine answers whole chat requests for a weaker one, and the reply says which machine wrote it. Pairing is a card you carry by hand — a paired machine is a trusted machine.</p>";
  h += meshSwitchRow("mesh-master", m.enabled, "Apex | Mesh", "Apex | Mesh master switch");
  if (m.enabled) {

    h += "<div class='row mt-10 wrap gap-6'><label class='text-sm'>This machine's name <input id='mesh-name' type='text' value='" + esc(m.nodeName || "") + "' placeholder='e.g. Home server' aria-label='This machine’s Mesh name' class='tap'></label>" +
      (m.nodeId ? "<span class='mono note-sm'>node " + esc(String(m.nodeId).slice(0, 12)) + "</span>" : "") + "</div>";
    // 0.2.0e Build 4 (#154): the operator-declared public
    // endpoint — typed here, never harvested, carried on this
    // machine's card as a host:port entry beside the LAN
    // addresses, so a paired machine reaches this one at home
    // and away off a single record: no tunnel, no hand edits.
    // It is the one address Apex ever shows — the operator
    // typed it for publication. It rides the card's Save
    // button, like the name and the caps.
    h += "<div class='row mt-10 wrap gap-6'><label class='text-sm'>Public endpoint (optional) <input id='mesh-endpoint' type='text' value='" + esc(m.publicEndpoint || "") + "' placeholder='e.g. mesh.example.org:8443' aria-label='This machine’s public Mesh endpoint — a host and port, optional' class='tap t-text' style='background:var(--panel2);border:1px solid var(--line);border-radius:4px;padding:8px'></label></div>" +
      "<p class='note'>If this machine's Mesh door can be reached from beyond its own networks — a port you forwarded to it — declare that door here as host:port. It rides your card next to the LAN addresses, and changing it means re-sharing your card, the same as a new name. Leave it empty when this machine is only reachable on its own networks: the card then carries its LAN addresses and nothing else.</p>";
    // Build 4 (#154): the door's numbers, where the door's
    // status already lives — one door, one certificate, every
    // port; a peer record entry may name any of them.
    var doorPorts = (m.listenPorts && m.listenPorts.length) ? m.listenPorts : [8765, 8443, 2475];
    h += "<p class='note'>This machine's Mesh door listens on port" + (doorPorts.length > 1 ? "s " : " ") + doorPorts.join(" · ") + " — one door, one certificate, every number.</p>";
    // Build 4 (#178): this machine's tunnel public key — the
    // copyable line a paired machine's operator never has to
    // handle by hand, because it rides the pairing card; shown
    // here so the operator can see exactly what was shared.
    if (m.tunnelPublicKey) h += "<div class='row mt-10 wrap gap-6'><label class='text-sm'>This machine's tunnel key <input type='text' readonly value='" + esc(m.tunnelPublicKey) + "' aria-label='This machine’s Mesh tunnel public key — it rides the pairing card, and a paired machine authorizes it once, at that machine, in person' class='mono tap t-text' style='min-width:min(520px,80vw);background:var(--panel2);border:1px solid var(--line);border-radius:4px;padding:8px'></label></div>" +
      "<p class='note'>The public half of the key this machine's managed backup tunnels use. It rides your pairing card; a paired machine authorizes it once, at home, in person — then this machine keeps its backup roads open by itself. The private half never leaves this machine and never rides a backup.</p>";
    var selfStatus = m.lendingNow ? "lending now" : m.borrowing ? "borrowing now" : "idle";
    var selfDot = (m.lendingNow || m.borrowing) ? "var(--warn)" : "var(--ok)";
    h += "<div class='divider-top mt-12 pt-8'><div class='flex items-center gap-8 wrap'><span class='dot' style='background:" + selfDot + "'></span><b>" + esc(m.nodeName || "This machine") + "</b><span class='note'>this machine · " + selfStatus + "</span></div>" +
      (meshCapLine(m.capabilities) ? "<div class='note mt-4'>" + esc(meshCapLine(m.capabilities)) + "</div>" : "") + "</div>";
h += "<div class='mt-10 flex gap-8 wrap'><button type='button' class='act tap' id='mesh-card-png' aria-label='Download my Mesh card as a PNG picture'>Download PNG card</button></div>" +
      "<p class='note'>Your card is a picture: a face you can read — name, node, the offer — with the whole card riding inside the picture, the way chips travel. Pairing is the picture, only — there is no text card to copy or paste anymore. Send the file itself; for a chat app, put it inside a .zip first, because chat apps recompress pictures and strip the data out.</p>";
    // Build 7 (spec section 13): the PNG import — a visible drop
    // target plus an upload control, both feeding the one
    // importer (wireMeshCard). Drag-and-drop is the desktop
    // path; the upload button is the path that works everywhere,
    // phones included: a 44px target, and the zone wraps its
    // words instead of widening the page at 360-430px.
    if (!m.certNoticeSeen) h += "<p class='t-am text-sm mt-10'>First pairing — one thing worth knowing before any trust is pinned: a Mesh door's certificate is <b>self-signed</b>. No authority vouches for it, and none should: the card you were handed <i>is</i> the trust. Importing it pins that machine's certificate fingerprint on this machine, and from then on this machine accepts that door only when it presents exactly that certificate — a different one is named, never quietly trusted.</p>";
    h += "<div id='mesh-png-zone' style='margin-top:12px;border:1.5px dashed " + (meshPngDrag ? "var(--accent)" : "var(--line)") + ";border-radius:6px;padding:12px;text-align:center'>" +
      "<p class='text-sm m-0'>Pair by picture — drop the other machine's PNG card here</p>" +
      "<p style='margin:8px 0 0'><label for='mesh-png-file' class='act inline-flex items-center tap pointer' style='padding:0 14px'>Upload a PNG card</label>" +
      "<input type='file' id='mesh-png-file' accept='image/png,.png' aria-label='Upload a Mesh PNG card file' style='display:none'></p>" +
      "<p class='note-sm' style='margin:8px 0 0'>The picture must arrive as the original file — inside a .zip for chat apps, which recompress pictures and strip the card data out.</p>" +
      (meshPngMsg ? "<p class='text-sm' style='margin:8px 0 0'>" + esc(meshPngMsg) + "</p>" : "") +
      "</div>";
    h += "<div class='flex items-center gap-8 mt-10'><input type='checkbox' id='mesh-ledger-backup' aria-label='Include the Mesh ledger in backups'" + (m.ledgerInBackup ? " checked" : "") + " style='width:20px;height:20px'><label for='mesh-ledger-backup' class='text-sm'>Include the Mesh ledger in backups (off by default — the ledger is metadata, but whose machines talked is yours)</label></div>";
    h += "<p class='mt-10'><button type='button' class='act tap' id='mesh-save' aria-label='Save Mesh name, public endpoint, grace, lending caps, and ledger choice'>Save name, grace &amp; caps</button></p>";
  }
  h += "</div>";
  return h;
}
function meshLendBorrowHtml(m) {
  if (!m.enabled) return "";
  var lend = m.lend || {};
  var h = "<div class='card'><h3 class='mt-0'>Lending &amp; borrowing</h3>";
h += "<h4 style='margin:14px 0 0'>Borrowing</h4>";
    h += meshSwitchRow("mesh-borrow", m.borrowEnabled, "Borrow from my paired machines (automatic)", "Borrow from paired machines — automatic when a lender is reachable, with this off switch");
    if (m.borrowEnabled && !meshPrivacyAcked) {
      h += "<p class='text-sm mt-8' style='border:1px solid var(--line);border-radius:6px;padding:8px'>Borrowing sends this chat's full context — including your Soul and Memory pages and recent conversation — to the lending machine, whose model reads it to write the reply. It is encrypted on the way and the lender keeps none of it, but that machine's operator owns the machine it runs on. Only borrow from machines you trust with the conversation.</p>";
    }
    h += "<div class='row mt-8 wrap gap-6'><label class='text-sm'>Grace when a lender is busy <input id='mesh-grace' type='number' min='0' max='30000' step='100' value='" + (m.graceMs != null ? m.graceMs : 2000) + "' aria-label='Borrow grace in milliseconds' class='tap t-text' style='width:96px;background:var(--panel2);border:1px solid var(--line);border-radius:4px;padding:8px'> ms</label></div>" +
      "<p class='note'>If a lender is busy, this machine waits up to the grace for it to free up, then answers locally. A freed lender serves the next request — never a half-written reply.</p>";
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
    if (lendLocked) h += "<p class='note'>Lending can only be turned on at this machine, in person — and this view is through the DHD door, so the switch is locked here. Turning it off works from anywhere.</p>";
    else if (m.viaDhd && m.lendEnabled) h += "<p class='note'>You are viewing through the DHD door: you can turn lending off from here, but turning it back on will require being at this machine, in person.</p>";
    h += "<p class='note'>Caps: at most " + (lend.maxSharePercent != null ? lend.maxSharePercent : 25) + "% of each hour · " + (lend.maxGenerationsPerHour != null ? lend.maxGenerationsPerHour : 20) + " borrowed generations an hour · " + (lend.perPeerPerHour != null ? lend.perPeerPerHour : 10) + " per machine" + (lend.idleOnly !== false ? " · idle only (" + (lend.idleAfterSeconds != null ? lend.idleAfterSeconds : 60) + "s quiet)" : "") + ". Your own work always takes the next slot.</p>" +
      // Build 7 (Fix F): the caps are operator settings, set
      // right here in the Lending section — inline with the Lend
      // switch and the Caps line above, never behind a panel or
      // in Settings. Same input family as the grace field; the
      // row wraps on a phone and every input is a 44px target.
      // Saving rides the card's Save button (wireMeshCard), and
      // the bridge applies the new caps to the next admission
      // and the next card it shows — no restart.
      "<div class='row mt-8 wrap gap-6'>" +
      "<label class='text-sm'>Share of each hour <input id='mesh-cap-share' type='number' min='1' max='100' step='1' value='" + (lend.maxSharePercent != null ? lend.maxSharePercent : 25) + "' aria-label='Lending cap — share of each hour, percent' class='tap t-text' style='width:84px;background:var(--panel2);border:1px solid var(--line);border-radius:4px;padding:8px'> %</label>" +
      "<label class='text-sm'>Generations per hour <input id='mesh-cap-gen' type='number' min='1' max='10000' step='1' value='" + (lend.maxGenerationsPerHour != null ? lend.maxGenerationsPerHour : 20) + "' aria-label='Lending cap — borrowed generations per hour' class='tap t-text' style='width:96px;background:var(--panel2);border:1px solid var(--line);border-radius:4px;padding:8px'></label>" +
      "<label class='text-sm'>Per machine per hour <input id='mesh-cap-peer' type='number' min='1' max='10000' step='1' value='" + (lend.perPeerPerHour != null ? lend.perPeerPerHour : 10) + "' aria-label='Lending cap — borrowed generations per machine per hour' class='tap t-text' style='width:96px;background:var(--panel2);border:1px solid var(--line);border-radius:4px;padding:8px'></label></div>" +
      "<p class='note'>Set these for the machine this is — a strong server can take far more than the shipped defaults (25%, 20 an hour, 10 per machine). Your card advertises what you set here, so a paired machine sees the real offer.</p>" +
      "<p class='note'>Lending can only be turned ON here, on this machine's own dashboard — never through the DHD door. Turning it off works from anywhere you are signed in. When you lend, this machine's model reads prompts assembled on your paired machines to answer them; the bridge keeps none of their content — the ledger holds only who, which direction, and how long.</p>";
    // Build 7 (Fix F2): the idle-only override, in the same
    // always-visible Lending section as the caps — the switch
    // flips on click like the others (wireMeshCard), the bridge
    // saves it into the lend block, and admission reads it on
    // the next request. The line under it states the current
    // posture's consequence in plain words, both ways.
    h += meshSwitchRow("mesh-idle-only", lendIdleOnly, "Lend only when idle", "Lend only when idle — off means this machine lends without waiting for a quiet minute");
    h += lendIdleOnly
      ? "<p class='note'>On: this machine lends only after " + (lend.idleAfterSeconds != null ? lend.idleAfterSeconds : 60) + " seconds of quiet. Turn it off and it lends without waiting to be idle.</p>"
      : "<p class='note'>Off: this machine lends without waiting to be idle — borrowed generations run alongside your own work, and your own replies may slow down. The caps above still apply, and lending still serves one borrowed generation at a time.</p>";
    if (m.lendEnabled) h += "<p><button type='button' class='ghost danger tap' id='mesh-stop' aria-label='Stop lending now — ends lending and aborts any borrowed generation in flight'>Stop lending now</button></p>";
  h += "</div>";
  return h;
}
function meshPeerHtml(p, m) {
  var status = p.reachable === false ? meshUnreachableText(p) : p.probeBusy ? "busy" : p.probeLending ? "lending" : p.reachable === true ? (p.probeIdle ? "idle" : "reachable") : "not checked yet";
  var dot = p.reachable === false ? "var(--danger)" : p.probeBusy ? "var(--warn)" : p.reachable === true ? "var(--ok)" : "var(--dim)";
  var t = p.tunnel || { enabled: false };
  var road = p.reachable === true ? "direct road answers" : p.reachable === false ? "direct road dark" : "direct road not checked yet";
  if (t.enabled) road += " · backup route on";
  else if (meshTunnelArmed[p.nodeId]) road += " · backup route armed — fields to finish, in Roads below";
  var h = "<div class='card'><div class='flex items-center gap-8 wrap'><span class='dot' style='background:" + dot + "'></span><b>" + esc(p.name) + "</b><span class='mono note-sm'>" + esc(p.short || "") + "</span><span class='note'>" + esc(status) + " · balance " + meshFmtSec(p.balanceSec) + "</span></div>" +
    (meshCapLine(p.capabilities) ? "<div class='note mt-4'>" + esc(meshCapLine(p.capabilities)) + "</div>" : "") +
    (p.publicEndpoint ? "<div class='note mt-2'>Public endpoint <span class='mono'>" + esc(p.publicEndpoint) + "</span> — declared on its card</div>" : "") +
          (p.reachable === false && p.lastProbeReason ? "<div class='text-sm mt-4'>" + esc(p.lastProbeReason) + "</div>" : "") +
          "<div class='flex items-center gap-8 mt-6 wrap'><button class='switch' role='switch' aria-checked='" + (p.canBorrow ? "true" : "false") + "' data-mesh-borrow='" + esc(p.nodeId) + "' aria-label='Borrow from " + esc(p.name) + " — this machine borrows from it while this is on'><span class='knob'></span></button><span class='text-sm'>Can borrow from this machine</span>" +
          "<button type='button' class='ghost tap ml-auto' data-mesh-remove='" + esc(p.nodeId) + "' aria-label='Remove the paired machine " + esc(p.name) + "'>Remove</button></div>" +
    "<div class='note mt-6'>Road: " + esc(road) + "</div>" +
    meshRelayHtml(p, m) + "</div>";
  return h;
}
function meshPeersHtml(m) {
  if (!m.enabled) return "";
  if (!m.peers || !m.peers.length) return "<div class='card'><h3 class='mt-0'>Peers</h3><p class='note'>No machines paired yet. Download your PNG card at your door above, carry the file to the other machine, and bring its PNG card back to the drop zone there.</p></div>";
  var h = "";
  m.peers.forEach(function (p) { h += meshPeerHtml(p, m); });
  return h;
}
function meshRoadsHtml(m) {
  if (!m.enabled) return "";
  var h = "<div class='card'><h3 class='mt-0'>Roads</h3>";
  if (!m.peers || !m.peers.length) h += "<p class='note'>No paired machines yet — the managed backup route is set per machine, here, once it is paired.</p>";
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
