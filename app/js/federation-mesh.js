"use strict";
// federation-mesh.js: The Federation page, and the Mesh card's rail, health, tunnel,
// relay and posture.

function federationHtml() {
  var s = federationState;
  var h = "<h3>Apex | Federation</h3>";
  var mv = meshViewState();
  if (mv.headline) h += "<p style='margin-top:2px'><span class='dot pdot' style='background:#3fb96f'></span> <b>" + esc(mv.headline) + "</b> <span style='color:var(--dim)'>— the headline is the state now, not a census of pairs.</span></p>";
  h += "<p style='color:var(--dim);max-width:680px'>A fedinet is a named set of machines whose gateway keeps a <b>signed roster</b>. A gateway card admits a node and introduces it — trust is a separate, deeper act: with trust-by-default on, the roster auto-pairs and auto-lends on this node. Every trust act, through any door, lands in the audit log at the foot of this page.</p>";
  if (CONFIG.backend === "live" && !s) {
    // 0.2.0e Build 10 (#195): render NEVER fetches. The state
    // is requested once per view entry by goView's enter hook;
    // this function only paints what it already holds — the
    // loading card while that one fetch is in flight, or,
    // when the answer did not set state, the answer's own
    // sentence, once, with a manual retry. The Build 9 shape
    // fetched from inside this render (and again from the
    // wiring pass) and re-rendered on every answer, so a
    // state-less answer — the field case: a pre-federation
    // bridge answering 404-shaped {"error": "not found"} —
    // repainted forever: the strobe.
    if (federationError) { h += federationErrorHtml(); return h; }
    h += "<div class='card'>Reading this node's fedinets…</div>"; return h;
  }
  if (!s) { h += "<div class='card'>Federation runs through the live bridge — switch the backend to Live in Settings.</div>"; return h; }
  if (fedMsg.sentence) h += "<p style='color:var(--accent);margin-top:8px'>" + esc(fedMsg.sentence) + "</p>";
  if (fedMsg.error && !fedMsg.errorFor) h += "<p style='color:#f58a8a;margin-top:8px'>" + esc(fedMsg.error) + "</p>";
  // The Mesh itself (v0.6.4e, #322): everything on this page
  // rides on the Mesh — fedinets, borrowing, FediChat, the
  // fleet — so the door's own toggle stands at the head of
  // the page, where its consequences are administered. It is
  // the SAME state the Mesh page's control flips: one stored
  // setting, one door (/api/mesh/settings), two surfaces. The
  // switch gate holds structurally, as everywhere on this
  // page: a press posts the flip and flips nothing locally;
  // the card re-renders from the bridge's state, and a
  // refusal lands on this card.
  h += "<div class='card' style='margin-top:12px'><b>The Mesh</b>" +
    "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'>" + fedSwitch(!!s.meshOn, "data-fed-mesh='1'", "The Mesh — this node's door") + "<span style='font-size:12px'><b>" + (s.meshOn ? "Mesh on" : "Mesh off") + "</b> — " + (s.meshOn ? "this node's door is open." : "this node's door is shut.") + "</span></div>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>Everything on this page rides on the Mesh: with it off, fedinets, borrowing, FediChat and Fleet Answers are dark — the roster may be signed and the ticks all set, and none of it moves. This is the same switch as the Mesh page's own control; there is one Mesh state, and both surfaces tell it.</p>" +
    (fedMsg.error && fedMsg.errorFor === "__mesh__" ? "<p style='color:#f58a8a;font-size:12px;margin-top:6px'>" + esc(fedMsg.error) + "</p>" : "") +
    "</div>";
  // The Badge card: the DHD step-up factor.
  h += "<div class='card' style='margin-top:12px'><b>The Operator Badge — the DHD step-up</b>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>" + (s.badgeEnrolled
      ? "A Badge is enrolled on this node (its fingerprint only — the picture itself never stays here). Through the DHD door, manage acts present it as the step-up and crown acts run under it with a named confirm."
      : "No Badge is enrolled on this node. Until one is, manage and crown acts cannot ride the DHD door — the ceremony cannot run, and the bridge says so by name. Enrollment happens in person, here, and stores only the Badge's fingerprint.") + "</p>" +
    "<div class='row' style='margin-top:8px'>" +
    (s.badgeEnrolled
      ? "<button class='ghost' data-fed-badge-clear='1' style='min-height:44px'>Clear the enrollment</button>"
      : "<button class='act' data-fed-badge-enroll='1' style='min-height:44px'>Enroll this dashboard's Operator Badge</button>") +
    (s.viaDhd ? "<span style='color:var(--dim);font-size:12px'>This view is through the DHD door — enrollment itself is in-person only.</span>" : "") +
    "</div></div>";
  // Fleet Answers (v0.6.1e, #293): this node's membership in
  // the fleet — a node-level posture, so it stands on its own
  // card, not on any one fedinet's. The switch gate holds, in
  // the page's own structural way: the switch never flips
  // locally — a press sends the act, the bridge answers with
  // the state it stored, and the card re-renders from that
  // answer alone; a refusal lands on THIS card as a sentence.
  var fl = s.fleet || { member: false, cap: 4, deadlineSec: 120 };
  h += "<div class='card' style='margin-top:12px'><b>Fleet Answers</b>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>A fleet ask divides one question into <b>whole sub-tasks</b> — each answered whole by the machine best placed for it, then composed into one answer with every contribution <b>signed by its machine</b>. Joining is this node's own posture: it offers this machine's answers to fleet asks from machines already paired here or on a joined fedinet's roster, under the same caps and consent as borrowing — and joining grants nobody anything by itself. <b>Off by default.</b> Join or leave at will; leaving mid-ask names the gap in that answer rather than hanging it.</p>" +
    (fedMsg.error && fedMsg.errorFor === "__fleet__" ? "<p style='color:#f58a8a;font-size:12px;margin-top:6px'>" + esc(fedMsg.error) + "</p>" : "") +
    "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'>" + fedSwitch(!!fl.member, "data-fed-fleet='1'", "Fleet Answers membership for this node") + "<span style='font-size:12px'><b>" + (fl.member ? "In the fleet" : "Not in the fleet") + "</b> \u00b7 Seat: " + esc(federationState.seatName || "Operator") + " \u2014 a fleet ask spans at most " + (fl.cap || 4) + " machines and ships by its " + (fl.deadlineSec || 120) + "s deadline, gaps badged by name.</span></div></div>";
  // Join: import a gateway card, or found a fedinet.
  h += "<div class='fed-grid'>";
  h += "<div class='card'><b>Join a fedinet</b>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>Import a gateway card — the green picture a gateway hands out. The import admits this node and introduces it to the gateway; it grants no trust by itself.</p>" +
    (s.invitationWaiting ? "<p style='margin-top:6px'>An invitation is waiting on this node (a container's preload, or a card dropped at <span class='mono'>config/federation/invitation.png</span>).</p><button class='act' data-fed-invitation='1' style='min-height:44px;margin-top:6px'>Import the waiting invitation</button>" : "") +
    "<div class='row' style='margin-top:8px'><button class='ghost' data-fed-import-btn='1' style='min-height:44px'>Import a gateway card PNG…</button><input id='fed-import-file' type='file' accept='.png,image/png' style='display:none' aria-label='Gateway card PNG file'></div>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:8px'>The known fedinet: <b>" + esc(s.knownDefault.name) + "</b>. " + esc(s.knownDefault.note) + "</p></div>";
  h += "<div class='card'><b>Found a fedinet</b>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>Mint a fedinet of your own: this node becomes its gateway, signs roster v1, and stands as its Founding Member — Node 1. Founding is a crown act: it needs its name spoken, and it audits.</p>" +
    "<div class='row' style='margin-top:8px'><input class='grow' id='fed-new-name' type='text' placeholder='Fedinet name — e.g. Rockport Mesh' aria-label='New fedinet name'><button class='act' data-fed-found='1' style='min-height:44px'>Found it</button></div>" +
    fedConfirmHtml("__found__") + "</div>";
  h += "</div>";
  if (fedMsg.error && fedMsg.errorFor === "__join__") h += "<p style='color:#f58a8a;margin-top:8px'>" + esc(fedMsg.error) + "</p>";
  // The fedinets themselves.
  (s.fedinets || []).forEach(function (f) {
    h += "<div class='card' style='margin-top:14px'><div class='row' style='flex-wrap:wrap;gap:8px'><b style='font-size:16px'>" + esc(f.name) + "</b>" +
      "<span style='color:var(--dim);font-size:12px'>" + (f.role === "gateway" ? "This node is the gateway" : "Gateway: " + esc(f.gatewayName || "") + " · <span class='mono'>" + esc(f.gatewayShort || "") + "</span>") + "</span>" +
      (f.ownNumber ? "<span style='color:var(--dim);font-size:12px'>You are Node " + f.ownNumber + "</span>" : "") +
      "<span style='color:var(--dim);font-size:12px'>Roster v" + f.rosterVersion + "</span></div>";
    if (f.staleSentence) h += "<p style='color:var(--am);font-size:12px;margin-top:6px'>" + esc(f.staleSentence) + "</p>";
    if (f.joinState && !f.joinState.joined) h += "<div style='margin-top:10px;border:1px solid var(--am);border-radius:8px;padding:10px'><p style='font-size:12px;margin:0'><b>The founding join has not landed.</b> " + esc(f.joinState.detail) + "</p><div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'><button class='act' data-fed-retryjoin='" + esc(f.id) + "' style='min-height:44px'>Retry the founding join</button><span style='color:var(--dim);font-size:12px'>Attempts so far: " + (f.joinState.attempts || 0) + " — it also retries on its own as the road changes.</span></div></div>";
    if (fedMsg.error && fedMsg.errorFor === f.id) h += "<p style='color:#f58a8a;font-size:12px;margin-top:6px'>" + esc(fedMsg.error) + "</p>";
    if (f.gatewayCardPng) {
      h += "<div style='margin-top:10px'><img src='data:image/png;base64," + f.gatewayCardPng + "' alt='The gateway card for " + esc(f.name) + "' style='width:280px;max-width:100%;border-radius:8px'><div class='row' style='margin-top:6px'><a class='ghost' style='min-height:44px;display:inline-flex;align-items:center;padding:0 14px;text-decoration:none' href='data:image/png;base64," + f.gatewayCardPng + "' download='gateway-card-" + esc(f.name.replace(/[^A-Za-z0-9]+/g, "-")) + ".png'>Download the gateway card</a><span style='color:var(--dim);font-size:12px'>Green — admission + introduction, never trust by itself. Send the file itself, inside a .zip for chat apps.</span></div></div>";
    } else if (f.gatewayCardRefusal) {
      h += "<p style='color:var(--am);font-size:12px;margin-top:10px'>" + esc(f.gatewayCardRefusal) + "</p>";
    }
    // Trust switches.
    h += "<div style='margin-top:12px;border-top:1px solid var(--line);padding-top:10px'><div style='color:var(--dim);font-size:11px;letter-spacing:.06em'>TRUST — THIS NODE'S POSTURE</div>" +
      "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'>" + fedSwitch(f.trustByDefault, "data-fed-trust='" + esc(f.id) + "'", "Trust-by-default for " + f.name) + (f.foundingGrant
        ? "<span style='font-size:12px'><b>Trust " + esc(f.name) + " by default</b> — the Founding Grant: this fedinet arrived baked into Apex and this flip stood ON at first run. The signed roster auto-pairs here, and this seat may borrow engine turns from roster members who lend. Turning it on again is a crown act; turning it OFF is never gated — it lands on the next turn, from any door.</span></div>"
        : "<span style='font-size:12px'><b>Trust-by-default (deep)</b> — the signed roster auto-pairs and auto-lends here. Turning it on is a crown act.</span></div>") +
      (f.role === "gateway" ? "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'>" + fedSwitch(f.autoAdmit, "data-fed-autoadmit='" + esc(f.id) + "'", "Auto-admit knocks to " + f.name) + "<span style='font-size:12px'><b>Auto-admit (the gateway's standing instruction)</b> — a knock that proves its key is admitted on the spot and handed the signed roster; unticked, knocks wait in the pending list for your word.</span></div>" : "") +
      "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'>" + fedSwitch(f.lendToNew, "data-fed-tick='" + esc(f.id) + "'", "Lend to new members automatically in " + f.name) + "<span style='font-size:12px'><b>Lend to new members automatically</b> — unticked, a member who joins later is pairing-only for this node until ticked.</span></div>" +
      "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'><span style='font-size:12px'>Borrow cap (generations/hour across this fedinet, 0 = none)</span><input id='fed-cap-" + esc(f.id) + "' type='number' min='0' value='" + (f.borrowCap || 0) + "' style='width:90px;min-height:44px' aria-label='Borrow cap for " + esc(f.name) + "'><button class='ghost' data-fed-cap='" + esc(f.id) + "' style='min-height:44px'>Save cap</button></div>" +
      fedConfirmHtml(f.id) + "</div>";
    // Pending joins (gateway).
    if (f.role === "gateway" && f.pendingJoins && f.pendingJoins.length) {
      h += "<div style='margin-top:12px;border-top:1px solid var(--line);padding-top:10px'><div style='color:var(--dim);font-size:11px;letter-spacing:.06em'>KNOCKING — WAITING FOR YOUR WORD</div>";
      f.pendingJoins.forEach(function (p) {
        h += "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:8px'><span class='grow' style='font-size:12px'><b>" + esc(p.name || "Unnamed node") + "</b> · <span class='mono'>" + esc(String(p.nodeId).slice(0, 12)) + "</span></span><button class='act' data-fed-admit='" + esc(f.id) + "|" + esc(p.nodeId) + "' style='min-height:44px'>Admit</button><button class='ghost' data-fed-deny='" + esc(f.id) + "|" + esc(p.nodeId) + "' style='min-height:44px'>Deny</button></div>";
      });
      h += "</div>";
    }
    // Members.
    h += "<div style='margin-top:12px;border-top:1px solid var(--line);padding-top:10px'><div style='color:var(--dim);font-size:11px;letter-spacing:.06em'>THE ROSTER</div>";
    if (!f.members || !f.members.length) h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>No roster here yet — " + (f.role === "gateway" ? "admit a knock and the roster begins." : "sync with the gateway and its signed roster lands.") + "</p>";
    (f.members || []).forEach(function (m) {
      var self = m.nodeId === s.nodeId;
      h += "<div style='margin-top:10px'><div class='row' style='flex-wrap:wrap;gap:8px'><span style='font-size:12px'><b>Node " + m.n + " — " + esc(m.name) + "</b>" + (m.gateway ? " · gateway" : "") + (m.founding ? " · Founding Member" : "") + " · <span class='mono' style='color:var(--dim)'>" + esc(m.short) + "</span></span></div>" +
        "<p style='color:var(--dim);font-size:12px;margin-top:2px'>" + esc(m.posture) + "</p>";
      if (!self) {
        h += "<div class='row' style='margin-top:4px;flex-wrap:wrap;gap:10px'><span class='row' style='gap:6px'>" + fedSwitch(m.lendOverride, "data-fed-lend='" + esc(f.id) + "|" + esc(m.nodeId) + "'", "Lend to " + m.name + " individually") + "<span style='font-size:12px'>Lend individually</span></span>" +
          "<span class='row' style='gap:6px'>" + fedSwitch(m.untrusted, "data-fed-untrust='" + esc(f.id) + "|" + esc(m.nodeId) + "'", "Untrust " + m.name) + "<span style='font-size:12px'>Untrusted — always wins</span></span>" +
          (f.role === "gateway" ? "<button class='ghost' data-fed-expel='" + esc(f.id) + "|" + esc(m.nodeId) + "' style='min-height:44px'>Expel</button>" : "") + "</div>";
      }
      h += "</div>";
    });
    h += "</div>";
    // Fedinet actions.
    h += "<div class='row' style='margin-top:12px;flex-wrap:wrap;gap:8px'>" +
      (f.role === "gateway"
        ? "<button class='ghost' data-fed-sync='" + esc(f.id) + "' style='min-height:44px'>Republish the roster</button>" +
          "<button class='ghost' data-fed-dissolve='" + esc(f.id) + "' style='min-height:44px;color:#f58a8a'>Dissolve this fedinet</button>"
        : "<button class='ghost' data-fed-sync='" + esc(f.id) + "' style='min-height:44px'>Sync the roster</button>" +
          (f.ownNumber ? "" : "<button class='ghost' data-fed-knock='" + esc(f.id) + "' style='min-height:44px'>Knock — ask to join</button>") +
          "<button class='ghost' data-fed-leave='" + esc(f.id) + "' style='min-height:44px'>Leave this fedinet</button>") +
      "</div></div>";
  });
  if (!(s.fedinets || []).length) {
    h += "<div class='card' style='margin-top:14px'><b>No fedinets yet</b><p style='color:var(--dim);font-size:12px;margin-top:4px'>This node keeps no fedinet. Import a gateway card to be admitted to one — " + esc(s.knownDefault.name) + " is the known one — or found your own above. Pairwise pairing on the Mesh page is untouched by any of this, either way.</p></div>";
  }
  // The audit log.
  h += "<div class='card' style='margin-top:14px'><b>The trust audit log</b><p style='color:var(--dim);font-size:12px;margin-top:4px'>Every trust-class act on this node, through any door, in sentences. Metadata only — never content.</p>";
  var rows = (s.audit || []).slice().reverse();
  if (!rows.length) h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>No trust acts yet.</p>";
  rows.forEach(function (r) {
    h += "<p style='font-size:12px;margin-top:6px'><span style='color:var(--dim)'>" + esc(new Date((r.ts || 0) * 1000).toLocaleString()) + " · " + esc(r.via === "dhd" ? "via DHD" : "at the desk") + "</span> — <b>" + esc(r.action) + "</b>" + (r.fedinet ? " · " + esc(r.fedinet) : "") + "<br><span style='color:var(--dim)'>" + esc(r.detail) + "</span></p>";
  });
  h += "</div>";
  return h;
}
function wireFederation() {
  // 0.2.0e Build 10 (#195): the wiring pass binds the error
  // card's Retry — it never fetches on its own (the Build 9
  // line here re-fired the state fetch on every render).
  var fedRetry = document.getElementById("fed-retry");
  if (fedRetry) fedRetry.onclick = function () { federationFetchState(); if (view === "Federation") render(); };
  var q = function (sel) { return mainEl.querySelector(sel); };
  var qa = function (sel) { return mainEl.querySelectorAll(sel); };
  var split = function (v) { var i = (v || "").indexOf("|"); return i < 0 ? [v, ""] : [v.slice(0, i), v.slice(i + 1)]; };
  qa("[data-fed-trust]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-fed-trust");
    var f = (federationState.fedinets || []).filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    if (f.trustByDefault) { fedConfirm = null; federationAct({ act: "trust", fedinetId: id, on: false }, id); }
    else { fedConfirm = { act: "trust", fedinetId: id, label: "trust " + f.name, extra: { on: true } }; fedMsg.error = ""; render(); }
  }; });
  qa("[data-fed-mesh]").forEach(function (b) { b.onclick = function () {
    // v0.6.4e (#322): the flip goes to the Mesh settings door
    // — the same door the Mesh page's control posts to — and
    // the card then re-renders from the bridge's federation
    // state, which carries the stored Mesh state back. A
    // refusal (the identity cannot be minted, the save does
    // not take) lands on this card and the switch stays where
    // the stored state puts it.
    if (CONFIG.backend !== "live") { fedMsg.error = "Federation runs through the live bridge."; fedMsg.errorFor = "__mesh__"; render(); return; }
    var want = !(federationState && federationState.meshOn);
    fetch("/api/mesh/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: want }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.ok) { fedMsg.error = ""; fedMsg.errorFor = ""; }
        else { fedMsg.error = (j && j.error) || "The bridge refused that change."; fedMsg.errorFor = "__mesh__"; }
        federationFetchState();
      })
      .catch(function () { fedMsg.error = "The bridge did not answer — is it running?"; fedMsg.errorFor = "__mesh__"; if (view === "Federation") render(); });
  }; });
  qa("[data-fed-fleet]").forEach(function (b) { b.onclick = function () {
    var flNow = (federationState && federationState.fleet) || {};
    federationAct({ act: "fleet", on: !flNow.member }, "__fleet__");
  }; });
  qa("[data-fed-tick]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-fed-tick");
    var f = (federationState.fedinets || []).filter(function (x) { return x.id === id; })[0];
    if (f) federationAct({ act: "tick", fedinetId: id, on: !f.lendToNew, badge: fedBadge() }, id);
  }; });
  qa("[data-fed-autoadmit]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-fed-autoadmit");
    var f = (federationState.fedinets || []).filter(function (x) { return x.id === id; })[0];
    if (f) federationAct({ act: "auto-admit", fedinetId: id, on: !f.autoAdmit, badge: fedBadge() }, id);
  }; });
  qa("[data-fed-lend]").forEach(function (b) { b.onclick = function () {
    var pr = split(b.getAttribute("data-fed-lend"));
    var f = (federationState.fedinets || []).filter(function (x) { return x.id === pr[0]; })[0];
    var m = f && (f.members || []).filter(function (x) { return x.nodeId === pr[1]; })[0];
    if (m) federationAct({ act: "lend", fedinetId: pr[0], nodeId: pr[1], on: !m.lendOverride, badge: fedBadge() }, pr[0]);
  }; });
  qa("[data-fed-untrust]").forEach(function (b) { b.onclick = function () {
    var pr = split(b.getAttribute("data-fed-untrust"));
    var f = (federationState.fedinets || []).filter(function (x) { return x.id === pr[0]; })[0];
    var m = f && (f.members || []).filter(function (x) { return x.nodeId === pr[1]; })[0];
    if (m) federationAct({ act: "untrust", fedinetId: pr[0], nodeId: pr[1], on: !m.untrusted, badge: fedBadge() }, pr[0]);
  }; });
  qa("[data-fed-cap]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-fed-cap");
    var inp = q("#fed-cap-" + id);
    federationAct({ act: "cap", fedinetId: id, cap: inp ? Number(inp.value || 0) : 0, badge: fedBadge() }, id);
  }; });
  qa("[data-fed-admit]").forEach(function (b) { b.onclick = function () { var pr = split(b.getAttribute("data-fed-admit")); federationAct({ act: "admit", fedinetId: pr[0], nodeId: pr[1], badge: fedBadge() }, pr[0]); }; });
  qa("[data-fed-deny]").forEach(function (b) { b.onclick = function () { var pr = split(b.getAttribute("data-fed-deny")); federationAct({ act: "deny", fedinetId: pr[0], nodeId: pr[1], badge: fedBadge() }, pr[0]); }; });
  qa("[data-fed-expel]").forEach(function (b) { b.onclick = function () { var pr = split(b.getAttribute("data-fed-expel")); federationAct({ act: "expel", fedinetId: pr[0], nodeId: pr[1], badge: fedBadge() }, pr[0]); }; });
  qa("[data-fed-knock]").forEach(function (b) { b.onclick = function () { federationAct({ act: "knock", fedinetId: b.getAttribute("data-fed-knock") }, b.getAttribute("data-fed-knock")); }; });
  qa("[data-fed-retryjoin]").forEach(function (b) { b.onclick = function () { federationAct({ act: "retry-join", fedinetId: b.getAttribute("data-fed-retryjoin") }, b.getAttribute("data-fed-retryjoin")); }; });
  qa("[data-fed-sync]").forEach(function (b) { b.onclick = function () { federationAct({ act: "sync", fedinetId: b.getAttribute("data-fed-sync") }, b.getAttribute("data-fed-sync")); }; });
  qa("[data-fed-leave]").forEach(function (b) { b.onclick = function () { federationAct({ act: "leave", fedinetId: b.getAttribute("data-fed-leave") }, b.getAttribute("data-fed-leave")); }; });
  qa("[data-fed-dissolve]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-fed-dissolve");
    var f = (federationState.fedinets || []).filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    // v0.6.4e (#321): dissolving is a crown act — the confirm
    // label is computed exactly as the bridge computes it,
    // louder when the roster holds other members.
    var others = (f.members || []).filter(function (m) { return m.nodeId !== federationState.nodeId; }).length;
    var label = "dissolve " + f.name + (others ? " and strand " + others + " member" + (others !== 1 ? "s" : "") : "");
    fedConfirm = { act: "dissolve", fedinetId: id, label: label, extra: {} }; fedMsg.error = ""; render();
  }; });
  qa("[data-fed-invitation]").forEach(function (b) { b.onclick = function () { federationAct({ act: "import-invitation", badge: fedBadge() }, "__join__"); }; });
  qa("[data-fed-badge-enroll]").forEach(function (b) { b.onclick = function () {
    if (!CONFIG.operatorBadge) { fedMsg.error = "This dashboard holds no Operator Badge yet — set it under Settings → Operator first, then enroll it here."; fedMsg.errorFor = ""; render(); return; }
    federationAct({ act: "badge-enroll", badge: CONFIG.operatorBadge }, "");
  }; });
  qa("[data-fed-badge-clear]").forEach(function (b) { b.onclick = function () { federationAct({ act: "badge-clear" }, ""); }; });
  var foundBtn = q("[data-fed-found]");
  if (foundBtn) foundBtn.onclick = function () {
    var nameEl = q("#fed-new-name");
    var name = nameEl ? String(nameEl.value || "").trim() : "";
    if (!name) { fedMsg.error = "A fedinet needs a name first."; fedMsg.errorFor = "__join__"; render(); return; }
    fedConfirm = { act: "found", fedinetId: "__found__", label: "found " + name, extra: { name: name } };
    fedMsg.error = ""; render();
  };
  var impBtn = q("[data-fed-import-btn]");
  var impFile = q("#fed-import-file");
  if (impBtn && impFile) {
    impBtn.onclick = function () { impFile.click(); };
    impFile.onchange = function () {
      var file = impFile.files && impFile.files[0];
      if (!file) return;
      var rd = new FileReader();
      rd.onload = function () {
        var buf = new Uint8Array(rd.result), bin = "";
        for (var i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
        federationAct({ act: "import", cardPngB64: btoa(bin), badge: fedBadge() }, "__join__");
      };
      rd.readAsArrayBuffer(file);
    };
  }
  qa("[data-fed-confirm-cancel]").forEach(function (b) { b.onclick = function () { fedConfirm = null; render(); }; });
  qa("[data-fed-confirm-go]").forEach(function (b) { b.onclick = function () {
    if (!fedConfirm) return;
    var inp = q("#fed-confirm-in");
    var body = { act: fedConfirm.act, confirm: inp ? inp.value : "", badge: fedBadge() };
    if (fedConfirm.fedinetId !== "__found__") body.fedinetId = fedConfirm.fedinetId;
    Object.keys(fedConfirm.extra || {}).forEach(function (k) { body[k] = fedConfirm.extra[k]; });
    var forId = fedConfirm.fedinetId === "__found__" ? "__join__" : fedConfirm.fedinetId;
    fedConfirm = null;
    federationAct(body, forId);
  }; });
}
function meshRailLine() {
  // v0.6.30e (#376a): the Mesh connection status rides the
  // FediNet section as one line in the federation's own
  // style — the standalone "Apex | Mesh" segment (its title,
  // its details fold) is retired from the rail; the full
  // Mesh surface lives on the Mesh page, as it always has.
  // The words are the retired segment's own headline logic,
  // unchanged: a warning outranks the state, the state
  // outranks the activity words. Mesh off in Settings: the
  // line is absent — off is no trace, as the status-bar law
  // has always held.
  var m = meshViewState();
  if (!m.enabled) return "";
  var line = "Off";
  if (m.state === "warning" && m.warning) line = m.warning;
  else if (m.headline) line = m.headline;
  else if (m.borrowing) line = "Borrowing now";
  else if (m.lendingNow) line = "Lending now";
  else if (m.lendEnabled && m.borrowEnabled) line = "On \u2014 " + (m.lend && m.lend.idleOnly === false ? "lending even while busy" : "lending when idle") + " \u00b7 borrowing automatic";
  else if (m.lendEnabled) line = "On \u2014 " + (m.lend && m.lend.idleOnly === false ? "lending even while busy" : "lending when idle");
  else if (m.borrowEnabled) line = m.peers && m.peers.length ? "On \u2014 borrowing automatic" : "On \u2014 no peers paired yet";
  else line = "On \u2014 borrowing and lending both off";
  return "<div class='stat'><span class='dot pdot' style='background:" + meshDotColor(m) + "'></span><span style='color:var(--dim)'>Mesh</span><br><span class='v mono' style='font-weight:700;overflow-wrap:anywhere'>" + esc(line) + "</span></div>";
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
  return "<div style='display:flex;align-items:center;gap:8px;margin-top:8px'><button class='switch' id='" + id + "' role='switch' aria-checked='" + (on ? "true" : "false") + "' aria-label='" + esc(ariaLabel) + "'" + lockAttrs + lockStyle + "><span class='knob'></span></button><span>" + esc(label) + "</span></div>";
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
    h += "<p style='color:var(--dim)'>The health check runs through the live bridge — switch the backend to Live in Settings and it will be here.</p></div>";
    return h;
  }
  if (!m.enabled) {
    h += "<p style='color:var(--dim)'>Mesh is off — the check reads the live Mesh door, so turn Mesh on above first.</p></div>";
    return h;
  }
  h += "<p style='color:var(--dim)'>When a pair goes dark and the roster's word is not enough: this check compares the certificate on this machine's disk with the one its Mesh door actually presents, holds every paired machine's pinned fingerprint up against the certificate it presents, counts the bridges running here, and names the process that owns the Mesh door. The check itself changes nothing — and where a record can be healed in place, the heal is offered right on the card that names the problem.</p>";
  h += "<p><button type='button' class='act' id='mesh-health-run' aria-label='Run the Mesh health check' style='min-height:44px'" + (meshHealthBusy ? " disabled" : "") + ">" + (meshHealthBusy ? "Checking…" : "Run health check") + "</button></p>";
  if (meshHealthMsg) h += "<p style='font-size:12px'>" + esc(meshHealthMsg) + "</p>";
  var hh = meshHealth;
  if (hh) {
    var fp = function (v) { return v ? "<span class='mono' style='overflow-wrap:anywhere'>" + esc(v) + "</span>" : "<span style='color:var(--dim)'>—</span>"; };
    var verdictWord = function (v) { return v === "match" ? "match" : v === "mismatch" ? "MISMATCH" : v === "own-door" ? "your own door" : v === "not-listening" ? "not answering" : v === "unauthorized" ? "signature refused" : v === "unreachable" ? "unreachable" : v === "off" ? "off" : v; };
    h += "<p style='font-size:13px'><b>" + esc(hh.summary || "") + "</b></p>";
    var sf = hh.self || {};
    h += "<div style='border:1px solid var(--line);border-radius:6px;padding:8px;margin-top:6px'>" +
      "<div style='font-size:12px;letter-spacing:.06em;color:var(--dim)'>THIS MACHINE — CERTIFICATE</div>" +
      "<div style='font-size:12px;margin-top:4px'>On disk: " + fp(sf.diskFingerprint) + "</div>" +
      "<div style='font-size:12px;margin-top:2px'>Presented: " + fp(sf.presentedFingerprint) + "</div>" +
      "<div style='font-size:12px;margin-top:4px'><b>" + esc(verdictWord(sf.verdict)) + "</b> — " + esc(sf.verdictText || "") + "</div></div>";
    var pr = hh.processes || {};
    h += "<div style='border:1px solid var(--line);border-radius:6px;padding:8px;margin-top:6px'>" +
      "<div style='font-size:12px;letter-spacing:.06em;color:var(--dim)'>PROCESSES — WHO SERVES THE DOOR</div>" +
      "<div style='font-size:12px;margin-top:4px'>" + esc(pr.verdictText || "") + "</div></div>";
    (hh.peers || []).forEach(function (pp) {
      h += "<div style='border:1px solid var(--line);border-radius:6px;padding:8px;margin-top:6px'>" +
        "<div style='display:flex;align-items:center;gap:8px;flex-wrap:wrap'><b>" + esc(pp.name) + "</b><span style='color:var(--dim);font-size:12px'>" + esc(verdictWord(pp.verdict)) + (pp.stage && pp.verdict !== "match" && pp.verdict !== "own-door" ? " · failed at the " + esc(pp.stage) + " stage" : "") + "</span></div>" +
        "<div style='font-size:12px;margin-top:4px'>Pinned by its card: " + fp(pp.pinnedFingerprint) + "</div>" +
        "<div style='font-size:12px;margin-top:2px'>It presents: " + fp(pp.presentedFingerprint) + "</div>" +
        "<div style='font-size:12px;margin-top:4px'>" + esc(pp.verdictText || "") + "</div>" +
        (pp.repair ? "<div style='font-size:12px;margin-top:6px;border-top:1px dashed var(--line);padding-top:6px'>" + esc(pp.repair.sentence) + "</div><div style='display:flex;gap:8px;flex-wrap:wrap;margin-top:6px'>" + (pp.repair.kind === "card-refresh" ? "<button type='button' class='act' data-mesh-repair-clear='" + esc(pp.nodeId) + "' aria-label='Refresh " + esc(pp.name) + "'s record from its gateway card' style='min-height:44px'>Refresh from the gateway card</button>" : "<button type='button' class='act' data-mesh-repair-import='" + esc(pp.nodeId) + "' aria-label='Import a fresh card for " + esc(pp.name) + "' style='min-height:44px'>Import a fresh card</button><button type='button' class='ghost' data-mesh-repair-clear='" + esc(pp.nodeId) + "' aria-label='Clear the dead addresses from " + esc(pp.name) + "'s record' style='min-height:44px'>Clear the dead addresses</button>") + "</div>" : "") + "</div>";
    });
    (hh.relay || []).forEach(function (rr) {
      h += "<div style='border:1px solid var(--line);border-radius:6px;padding:8px;margin-top:6px'>" +
        "<div style='font-size:12px;letter-spacing:.06em;color:var(--dim)'>RELAY — TO " + esc(String(rr.toName || "").toUpperCase()) + " VIA " + esc(String(rr.viaName || "").toUpperCase()) + "</div>" +
        "<div style='font-size:12px;margin-top:4px'>" + esc(rr.verdictText || "") + "</div></div>";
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
  var h = "<div style='margin-top:8px;border-top:1px solid var(--line);padding-top:8px'>" +
    "<div style='display:flex;align-items:center;gap:8px;flex-wrap:wrap'><button class='switch' role='switch' aria-checked='" + (t.enabled || armed ? "true" : "false") + "' data-mesh-tunnel='" + esc(p.nodeId) + "' aria-label='Backup route to " + esc(p.name) + " — a managed SSH tunnel this bridge keeps open itself'><span class='knob'></span></button><span style='font-size:12px'>Backup route — managed SSH tunnel</span></div>" +
    "<div class='row' style='margin-top:8px;flex-wrap:wrap;gap:6px'>" +
    "<label style='font-size:12px'>SSH host <input type='text' data-mesh-tun-host='" + esc(p.nodeId) + "' value='" + esc(t.sshHost || sug) + "' placeholder='e.g. ssh.example.org' aria-label='SSH host for the backup route to " + esc(p.name) + "' style='" + inp + "'></label>" +
    "<label style='font-size:12px'>SSH port <input type='number' data-mesh-tun-port='" + esc(p.nodeId) + "' value='" + (t.sshPort || 227) + "' min='1' max='65535' aria-label='SSH port for the backup route to " + esc(p.name) + "' style='width:84px;" + inp + "'></label>" +
    "<label style='font-size:12px'>SSH user <input type='text' data-mesh-tun-user='" + esc(p.nodeId) + "' value='" + esc(t.sshUser || "") + "' aria-label='SSH user for the backup route to " + esc(p.name) + "' style='" + inp + "'></label>" +
    "<button type='button' class='ghost' data-mesh-tunnel-save='" + esc(p.nodeId) + "' aria-label='Save the backup route to " + esc(p.name) + "' style='min-height:44px'>Save route</button></div>";
  if (!t.enabled && !armed) {
    h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>The walked path, three presses: flip the switch to arm the route" + (sug ? " — the SSH host is already filled in from the public endpoint " + esc(p.name) + " declared on its card" : "") + ", fill whichever field is still blank, then Save route, and the bridge keeps the tunnel open by itself. One step no button here can take: " + esc(p.name) + " must authorize this machine's tunnel key on its own dashboard — a crown act there, spoken by name (and, through its DHD door, under its Operator Badge) — before the tunnel can open. It is never the borrower's to give.</p>";
  }
  if (armed) {
    h += "<p style='font-size:12px;margin-top:6px;color:var(--accent)'>The route is armed, not on: it still needs that machine's SSH host and user. Fill in whichever is blank above and press Save route — the bridge keeps the tunnel from there.</p>";
  }
  if (t.enabled) {
    h += p.tunnelSentence
      ? "<p style='font-size:12px;margin-top:6px'>" + esc(p.tunnelSentence) + "</p>"
      : "<p style='color:var(--dim);font-size:12px;margin-top:6px'>The bridge keeps this tunnel open itself — no command to run, nothing to keep alive by hand. Direct addresses are always tried first; the tunnel is the road of last resort.</p>";
  }
  if (p.hasTunnelKey) {
    // Build 8: authorizing a tunnel key is a CROWN ACT (the
    // 2026-11-13 ruling amended Build 4's in-person-only door):
    // it runs at the desk and through DHD alike, under a
    // named-action confirm — and through DHD, the Operator
    // Badge step-up rides with it. Revoking stays open through
    // every door. The confirm strip opens ON THIS CARD and a
    // refusal lands on it too — never a silent snap-back.
    h += "<div style='display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap'><button type='button' class='ghost' data-mesh-tunnel-auth='" + esc(p.nodeId) + "' data-auth-action='" + (p.tunnelKeyAuthorized ? "revoke" : "authorize") + "' aria-label='" + (p.tunnelKeyAuthorized ? "Revoke " : "Authorize ") + esc(p.name) + "'s tunnel key on this machine' style='min-height:44px'>" + (p.tunnelKeyAuthorized ? "Revoke tunnel key" : "Authorize tunnel key") + "</button><span style='font-size:12px;color:var(--dim)'>" + (p.tunnelKeyAuthorized ? "This machine lets " + esc(p.name) + "'s tunnel key forward to its Mesh door — nothing else. Revoking works from anywhere." : "Let " + esc(p.name) + " keep a backup tunnel to this machine's Mesh door — forwarding only, to this door only. A crown act: it asks you to speak its name" + (m.viaDhd ? ", and your Operator Badge rides as the step-up through this door" : "") + ".") + "</span></div>";
    if (meshTunnelConfirmFor === p.nodeId && !p.tunnelKeyAuthorized) {
      h += "<div style='margin-top:8px;border:1px solid var(--am);border-radius:8px;padding:10px'><b style='font-size:12px'>A crown act — speak its name.</b><p style='color:var(--dim);font-size:12px;margin-top:4px'>Type the words <span class='mono' style='color:var(--ink)'>authorize tunnel key for " + esc(p.name) + "</span> to confirm. The act lands in the Federation audit log.</p><div class='row' style='margin-top:6px'><input class='grow' id='mesh-tunnel-confirm-in' type='text' placeholder='authorize tunnel key for " + esc(p.name) + "' aria-label='Type the confirm words'><button class='act' data-mesh-tunnel-confirm='" + esc(p.nodeId) + "' style='min-height:44px'>Confirm</button><button class='ghost' data-mesh-tunnel-cancel='1' style='min-height:44px'>Cancel</button></div></div>";
    }
    if (meshTunnelAuthMsg && meshTunnelAuthMsg.nodeId === p.nodeId) {
      h += "<p style='font-size:12px;margin-top:6px;color:" + (meshTunnelAuthMsg.ok ? "var(--accent)" : "#f58a8a") + "'>" + esc(meshTunnelAuthMsg.text) + "</p>";
    }
  } else {
    h += "<p style='color:var(--dim);font-size:12px;margin-top:8px'>" + esc(p.name) + "'s card carries no tunnel key — it predates the managed backup route. Re-share its card from its Mesh page and pair it again, and the key arrives with the card.</p>";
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
    return "<div style='display:flex;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap'><button class='switch' role='switch' aria-checked='" + (on ? "true" : "false") + "' data-mesh-relay='" + kind + "' data-peer='" + esc(p.nodeId) + "' data-other='" + esc(q.nodeId) + "' aria-label='" + esc(label) + "'><span class='knob'></span></button><span style='font-size:12px'>" + esc(q.name) + "</span></div>";
  };
  var h = "<div style='margin-top:8px;border-top:1px solid var(--line);padding-top:8px'>" +
    "<div style='font-size:12px'><b>Relay</b> — sealed carriage when a direct road is dark</div>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>If this machine cannot reach another paired machine directly, a third machine can carry the envelope — sealed on both hops; the carrier sees who asks, who is asked, and how many bytes, never the words. A carriage needs all three machines' consent for the pair, each ticked on its own machine; unticking any one stops the next carriage.</p>";
  h += "<div style='font-size:12px;margin-top:8px'>" + esc(p.name) + " may carry <b>my</b> envelopes to:</div>";
  others.forEach(function (q) { h += row("carryTo", p.relayCarryTo, q, p.name + " may carry my envelopes to " + q.name); });
  h += "<div style='font-size:12px;margin-top:8px'>" + esc(p.name) + " may carry envelopes <b>to me</b> from:</div>";
  others.forEach(function (q) { h += row("acceptFrom", p.relayAcceptFrom, q, p.name + " may carry envelopes to me from " + q.name); });
  h += "<div style='font-size:12px;margin-top:8px'><b>I</b> will carry " + esc(p.name) + "'s envelopes to:</div>";
  others.forEach(function (q) { h += row("willCarryTo", p.relayWillCarryTo, q, "I will carry " + p.name + "'s envelopes to " + q.name); });
  if (m.viaDhd) h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>You are viewing through the DHD door: these ticks can be unticked from here, but consent itself is given at this machine, in person — a tick flipped on here will be refused, and the refusal will say so.</p>";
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
  return "<p style='color:var(--dim)'>" + esc(line) + "</p>";
}
