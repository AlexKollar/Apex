"use strict";
// federation.js: Federation.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

// -- Federation (0.2.0e Build 8, #154) ------------------------------
// Its own page (Alex's ruling, 2026-11-13 — not a Mesh tab): the
// fedinets this node keeps, their signed rosters, the gateway
// cards, the trust toggles and ticks, founding, borrow caps, and
// the trust audit log. DHD serves this same page as the remote
// admin surface; the bridge tiers the acts (read + revoke open,
// manage behind the Badge step-up, crown acts under the full
// ceremony), and refusals come back as sentences the page shows
// ON THE CARD that was acted on.
//
// The switch gate, structurally: no control on this page ever
// flips locally. A press sends the act; the bridge answers with
// the state it actually stored; the page re-renders from that
// answer alone. Flip, stored state, and reload read one truth
// because there is only the one truth to read.
var federationState = null;
var fedMsg = { error: "", errorFor: "", sentence: "" };
var fedConfirm = null;
var federationError = "";
var federationFetching = false;

function federationAct(body, forId) {
  if (CONFIG.backend !== "live") { fedMsg.error = "Federation runs through the live bridge."; fedMsg.errorFor = forId || ""; render(); return; }
  fetch("/api/federation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.fedinets) federationState = j;
    fedMsg.error = j && j.ok ? "" : ((j && j.error) || "The bridge did not answer that act.");
    fedMsg.errorFor = j && j.ok ? "" : (forId || "");
    fedMsg.sentence = (j && j.sentence) || "";
    if (view === "Federation") render();
  }).catch(function () {
    fedMsg.error = "The bridge did not answer that act."; fedMsg.errorFor = forId || "";
    if (view === "Federation") render();
  });
}
function federationErrorHtml() {
  // 0.2.0e Build 10 (#195): the answer that did not set state,
  // painted ONCE — the bridge's own sentence, and a manual
  // retry. Nothing here fetches on its own; the strobe this
  // replaces repainted the page as fast as the door answered.
  return "<div class='card'><b>Federation state did not load</b>" +
    "<p class='note mt-4'>The bridge's answer did not carry this node's federation state: " + esc(federationError) + "</p>" +
    "<p class='note mt-4'>The page shows that answer once and waits — it does not retry on its own. If the bridge is an older build than this page, updating it is the cure; otherwise check that the bridge is running, then retry.</p>" +
    "<div class='row mt-8'><button class='act tap' id='fed-retry'>Retry</button></div></div>";
}
function federationFetchState() {
  // 0.2.0e Build 10 (#195): the ONE fetch of the federation
  // state — fired by the view's enter hook in goView (and by
  // the error card's manual Retry), guarded in flight, and
  // never called from render or from the wiring pass. Any
  // answer that does not set state lands in federationError
  // and is painted exactly once by federationHtml.
  if (federationFetching) return;
  if (CONFIG.backend !== "live") return;
  federationFetching = true;
  federationError = "";
  fetch("/api/federation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ act: "state" }) }).then(function (r) { return r.json(); }).then(function (j) {
    federationFetching = false;
    if (j && j.fedinets) { federationState = j; federationError = ""; }
    else federationError = (j && j.error) || "the answer carried no federation state.";
    if (view === "Federation") render();
  }).catch(function () {
    federationFetching = false;
    federationError = "the bridge did not answer — is it running?";
    if (view === "Federation") render();
  });
}
function fedBadge() { return CONFIG.operatorBadge || ""; }
function fedSwitch(on, attrs, label) {
  return "<button class='switch' role='switch' aria-checked='" + (on ? "true" : "false") + "' " + attrs + " aria-label='" + esc(label) + "'><span class='knob'></span></button>";
}
function fedConfirmHtml(fedId) {
  if (!fedConfirm || fedConfirm.fedinetId !== fedId) return "";
  return "<div class='card mt-10 b-warn'><b>A crown act — speak its name.</b>" +
    "<p class='note mt-4'>Type the words <span class='mono t-text'>" + esc(fedConfirm.label) + "</span> to confirm. " +
    (federationState && federationState.viaDhd ? "Through the DHD door your Operator Badge rides with the act as the step-up; " : "") +
    "the act lands in the audit log either way.</p>" +
    "<div class='row mt-6'><input class='grow' id='fed-confirm-in' type='text' placeholder='" + esc(fedConfirm.label) + "' aria-label='Type the confirm words'><button class='act tap' data-fed-confirm-go='1'>Confirm</button><button class='ghost tap' data-fed-confirm-cancel='1'>Cancel</button></div></div>";
}
function federationHtml() {
  var s = federationState;
  var h = "<h3>Apex | Federation</h3>";
  var mv = meshViewState();
  if (mv.headline) h += "<p class='mt-2'><span class='dot pdot' style='background:var(--ok)'></span> <b>" + esc(mv.headline) + "</b> <span class='t-dim'>— the headline is the state now, not a census of pairs.</span></p>";
  h += "<p class='t-dim' style='max-width:680px'>A fedinet is a named set of machines whose gateway keeps a <b>signed roster</b>. A gateway card admits a node and introduces it — trust is a separate, deeper act: with trust-by-default on, the roster auto-pairs and auto-lends on this node. Every trust act, through any door, lands in the audit log at the foot of this page.</p>";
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
  if (fedMsg.sentence) h += "<p class='t-accent mt-8'>" + esc(fedMsg.sentence) + "</p>";
  if (fedMsg.error && !fedMsg.errorFor) h += "<p class='t-danger mt-8'>" + esc(fedMsg.error) + "</p>";
  // The Badge card: the DHD step-up factor.
  h += "<div class='card mt-12'><b>The Operator Badge — the DHD step-up</b>" +
    "<p class='note mt-4'>" + (s.badgeEnrolled
      ? "A Badge is enrolled on this node (its fingerprint only — the picture itself never stays here). Through the DHD door, manage acts present it as the step-up and crown acts run under it with a named confirm."
      : "No Badge is enrolled on this node. Until one is, manage and crown acts cannot ride the DHD door — the ceremony cannot run, and the bridge says so by name. Enrollment happens in person, here, and stores only the Badge's fingerprint.") + "</p>" +
    "<div class='row mt-8'>" +
    (s.badgeEnrolled
      ? "<button class='ghost tap' data-fed-badge-clear='1'>Clear the enrollment</button>"
      : "<button class='act tap' data-fed-badge-enroll='1'>Enroll this dashboard's Operator Badge</button>") +
    (s.viaDhd ? "<span class='note'>This view is through the DHD door — enrollment itself is in-person only.</span>" : "") +
    "</div></div>";
  // Join: import a gateway card, or found a fedinet.
  h += "<div class='fed-grid'>";
  h += "<div class='card'><b>Join a fedinet</b>" +
    "<p class='note mt-4'>Import a gateway card — the green picture a gateway hands out. The import admits this node and introduces it to the gateway; it grants no trust by itself.</p>" +
    (s.invitationWaiting ? "<p class='mt-6'>An invitation is waiting on this node (a container's preload, or a card dropped at <span class='mono'>config/federation/invitation.png</span>).</p><button class='act tap mt-6' data-fed-invitation='1'>Import the waiting invitation</button>" : "") +
    "<div class='row mt-8'><button class='ghost tap' data-fed-import-btn='1'>Import a gateway card PNG…</button><input id='fed-import-file' type='file' accept='.png,image/png' style='display:none' aria-label='Gateway card PNG file'></div>" +
    "<p class='note mt-8'>The known fedinet: <b>" + esc(s.knownDefault.name) + "</b>. " + esc(s.knownDefault.note) + "</p></div>";
  h += "<div class='card'><b>Found a fedinet</b>" +
    "<p class='note mt-4'>Mint a fedinet of your own: this node becomes its gateway, signs roster v1, and stands as its Founding Member — Node 1. Founding is a crown act: it needs its name spoken, and it audits.</p>" +
    "<div class='row mt-8'><input class='grow' id='fed-new-name' type='text' placeholder='Fedinet name' aria-label='New fedinet name'><button class='act tap' data-fed-found='1'>Found it</button></div>" +
    fedConfirmHtml("__found__") + "</div>";
  h += "</div>";
  if (fedMsg.error && fedMsg.errorFor === "__join__") h += "<p class='t-danger mt-8'>" + esc(fedMsg.error) + "</p>";
  // The fedinets themselves.
  (s.fedinets || []).forEach(function (f) {
    h += "<div class='card mt-14'><div class='row wrap gap-8'><b style='font-size:16px'>" + esc(f.name) + "</b>" +
      "<span class='note'>" + (f.role === "gateway" ? "This node is the gateway" : "Gateway: " + esc(f.gatewayName || "") + " · <span class='mono'>" + esc(f.gatewayShort || "") + "</span>") + "</span>" +
      (f.ownNumber ? "<span class='note'>You are Node " + f.ownNumber + "</span>" : "") +
      "<span class='note'>Roster v" + f.rosterVersion + "</span></div>";
    if (f.staleSentence) h += "<p class='t-warn text-sm mt-6'>" + esc(f.staleSentence) + "</p>";
    if (fedMsg.error && fedMsg.errorFor === f.id) h += "<p class='t-danger text-sm mt-6'>" + esc(fedMsg.error) + "</p>";
    if (f.gatewayCardPng) {
      h += "<div class='mt-10'><img src='data:image/png;base64," + f.gatewayCardPng + "' alt='The gateway card for " + esc(f.name) + "' style='width:280px;max-width:100%;border-radius:8px'><div class='row mt-6'><a class='ghost tap inline-flex items-center' style='padding:0 14px;text-decoration:none' href='data:image/png;base64," + f.gatewayCardPng + "' download='gateway-card-" + esc(f.name.replace(/[^A-Za-z0-9]+/g, "-")) + ".png'>Download the gateway card</a><span class='note'>Green — admission + introduction, never trust by itself. Send the file itself, inside a .zip for chat apps.</span></div></div>";
    }
    // Trust switches.
    h += "<div class='mt-12 divider-top pt-10'><div class='label'>TRUST — THIS NODE'S POSTURE</div>" +
      "<div class='row mt-8 wrap gap-8'>" + fedSwitch(f.trustByDefault, "data-fed-trust='" + esc(f.id) + "'", "Trust-by-default for " + f.name) + "<span class='text-sm'><b>Trust-by-default (deep)</b> — the signed roster auto-pairs and auto-lends here. Turning it on is a crown act.</span></div>" +
      "<div class='row mt-8 wrap gap-8'>" + fedSwitch(f.lendToNew, "data-fed-tick='" + esc(f.id) + "'", "Lend to new members automatically in " + f.name) + "<span class='text-sm'><b>Lend to new members automatically</b> — unticked, a member who joins later is pairing-only for this node until ticked.</span></div>" +
      "<div class='row mt-8 wrap gap-8'><span class='text-sm'>Borrow cap (generations/hour across this fedinet, 0 = none)</span><input id='fed-cap-" + esc(f.id) + "' type='number' min='0' value='" + (f.borrowCap || 0) + "' class='tap' style='width:90px' aria-label='Borrow cap for " + esc(f.name) + "'><button class='ghost tap' data-fed-cap='" + esc(f.id) + "'>Save cap</button></div>" +
      fedConfirmHtml(f.id) + "</div>";
    // Pending joins (gateway).
    if (f.role === "gateway" && f.pendingJoins && f.pendingJoins.length) {
      h += "<div class='mt-12 divider-top pt-10'><div class='label'>KNOCKING — WAITING FOR YOUR WORD</div>";
      f.pendingJoins.forEach(function (p) {
        h += "<div class='row mt-8 wrap gap-8'><span class='grow text-sm'><b>" + esc(p.name || "Unnamed node") + "</b> · <span class='mono'>" + esc(String(p.nodeId).slice(0, 12)) + "</span></span><button class='act tap' data-fed-admit='" + esc(f.id) + "|" + esc(p.nodeId) + "'>Admit</button><button class='ghost tap' data-fed-deny='" + esc(f.id) + "|" + esc(p.nodeId) + "'>Deny</button></div>";
      });
      h += "</div>";
    }
    // Members.
    h += "<div class='mt-12 divider-top pt-10'><div class='label'>THE ROSTER</div>";
    if (!f.members || !f.members.length) h += "<p class='note mt-6'>No roster here yet — " + (f.role === "gateway" ? "admit a knock and the roster begins." : "sync with the gateway and its signed roster lands.") + "</p>";
    (f.members || []).forEach(function (m) {
      var self = m.nodeId === s.nodeId;
      h += "<div class='mt-10'><div class='row wrap gap-8'><span class='text-sm'><b>Node " + m.n + " — " + esc(m.name) + "</b>" + (m.gateway ? " · gateway" : "") + (m.founding ? " · Founding Member" : "") + " · <span class='mono t-dim'>" + esc(m.short) + "</span></span></div>" +
        "<p class='note mt-2'>" + esc(m.posture) + "</p>";
      if (!self) {
        h += "<div class='row mt-4 wrap' style='gap:10px'><span class='row gap-6'>" + fedSwitch(m.lendOverride, "data-fed-lend='" + esc(f.id) + "|" + esc(m.nodeId) + "'", "Lend to " + m.name + " individually") + "<span class='text-sm'>Lend individually</span></span>" +
          "<span class='row gap-6'>" + fedSwitch(m.untrusted, "data-fed-untrust='" + esc(f.id) + "|" + esc(m.nodeId) + "'", "Untrust " + m.name) + "<span class='text-sm'>Untrusted — always wins</span></span>" +
          (f.role === "gateway" ? "<button class='ghost' data-fed-expel='" + esc(f.id) + "|" + esc(m.nodeId) + "' style='min-height:44px'>Expel</button>" : "") + "</div>";
      }
      h += "</div>";
    });
    h += "</div>";
    // Fedinet actions.
    h += "<div class='row mt-12 wrap gap-8'>" +
      (f.role === "gateway"
        ? "<button class='ghost' data-fed-sync='" + esc(f.id) + "' style='min-height:44px'>Republish the roster</button>"
        : "<button class='ghost' data-fed-sync='" + esc(f.id) + "' style='min-height:44px'>Sync the roster</button>" +
          (f.ownNumber ? "" : "<button class='ghost' data-fed-knock='" + esc(f.id) + "' style='min-height:44px'>Knock — ask to join</button>") +
          "<button class='ghost tap' data-fed-leave='" + esc(f.id) + "'>Leave this fedinet</button>") +
      "</div></div>";
  });
  if (!(s.fedinets || []).length) {
    h += "<div class='card mt-14'><b>No fedinets yet</b><p class='note mt-4'>This node keeps no fedinet. Import a gateway card to be admitted to one — " + esc(s.knownDefault.name) + " is the known one — or found your own above. Pairwise pairing on the Mesh page is untouched by any of this, either way.</p></div>";
  }
  // The audit log.
  h += "<div class='card mt-14'><b>The trust audit log</b><p class='note mt-4'>Every trust-class act on this node, through any door, in sentences. Metadata only — never content.</p>";
  var rows = (s.audit || []).slice().reverse();
  if (!rows.length) h += "<p class='note mt-6'>No trust acts yet.</p>";
  rows.forEach(function (r) {
    h += "<p class='text-sm mt-6'><span class='t-dim'>" + esc(new Date((r.ts || 0) * 1000).toLocaleString()) + " · " + esc(r.via === "dhd" ? "via DHD" : "at the desk") + "</span> — <b>" + esc(r.action) + "</b>" + (r.fedinet ? " · " + esc(r.fedinet) : "") + "<br><span class='t-dim'>" + esc(r.detail) + "</span></p>";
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
  qa("[data-fed-tick]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-fed-tick");
    var f = (federationState.fedinets || []).filter(function (x) { return x.id === id; })[0];
    if (f) federationAct({ act: "tick", fedinetId: id, on: !f.lendToNew, badge: fedBadge() }, id);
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
  qa("[data-fed-sync]").forEach(function (b) { b.onclick = function () { federationAct({ act: "sync", fedinetId: b.getAttribute("data-fed-sync") }, b.getAttribute("data-fed-sync")); }; });
  qa("[data-fed-leave]").forEach(function (b) { b.onclick = function () { federationAct({ act: "leave", fedinetId: b.getAttribute("data-fed-leave") }, b.getAttribute("data-fed-leave")); }; });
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
