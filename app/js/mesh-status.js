"use strict";
// mesh-status.js: The Mesh as the page shows it (pills, dots, lines), and the
// federation's state and actions.

function meshViewState() {
  // One shape for both sources: the bridge's /api/status mesh
  // report (live) and the baked CONFIG.mesh block (mock mode and
  // the first paint before the first poll lands).
  if (meshState) return meshState;
  var m = CONFIG.mesh || {};
  var b = m.borrow || {}, l = m.lend || {};
  return {
    enabled: !!m.enabled, role: m.role || "both", nodeName: m.nodeName || "", nodeId: m.nodeId || "",
    publicEndpoint: m.publicEndpoint || "",
    listenPorts: (m.listenPorts && m.listenPorts.length) ? m.listenPorts : [8765, 8443, 2475],
    tunnelPublicKey: m.tunnelPublicKey || "",
    borrowEnabled: b.enabled !== false, graceMs: b.graceMs != null ? b.graceMs : 2000,
    lendEnabled: !!l.enabled,
    lend: { maxSharePercent: l.maxSharePercent != null ? l.maxSharePercent : 25, maxGenerationsPerHour: l.maxGenerationsPerHour != null ? l.maxGenerationsPerHour : 20, perPeerPerHour: l.perPeerPerHour != null ? l.perPeerPerHour : 10, idleOnly: l.idleOnly !== false, idleAfterSeconds: l.idleAfterSeconds != null ? l.idleAfterSeconds : 60, maxConcurrentBorrows: l.maxConcurrentBorrows != null ? l.maxConcurrentBorrows : 1, thermalPaused: l.thermalPaused === true },
    ledgerInBackup: !!m.ledgerInBackup, certNoticeSeen: !!m.certNoticeSeen, borrowing: false, lendingNow: false,
    headline: "",
    viaDhd: false,
    state: m.enabled ? ((b.peers || []).length ? "on" : "no-peers") : "off", warning: "",
    peers: (b.peers || []).map(function (p) { var t = p.tunnel || {}; return { name: p.name || "Unnamed peer", nodeId: p.nodeId || "", short: String(p.nodeId || "").slice(0, 12), canBorrow: p.canBorrow !== false, reachable: null, status: "unknown", lastProbeError: "", lastProbeReason: "", lastProbeAgeSec: null, balanceSec: 0, lastTs: 0, publicEndpoint: p.publicEndpoint || "", tunnel: { enabled: !!t.enabled, sshHost: t.sshHost || "", sshPort: t.sshPort || 227, sshUser: t.sshUser || "", localPort: t.localPort || null }, hasTunnelKey: !!p.tunnelPublicKey, tunnelKeyAuthorized: false, tunnelState: "off", tunnelSentence: "", tunnelSuggestion: p.tunnelSuggestion || { sshHost: "" }, relayCarryTo: p.relayCarryTo || [], relayAcceptFrom: p.relayAcceptFrom || [], relayWillCarryTo: p.relayWillCarryTo || [] }; })
  };
}
function meshDotColor(m) {
  // Build .87: the payload's summary state drives the dot, in
  // the status column's established dot language only — grey
  // off / no peers, green reachable, amber borrowing/lending or
  // any warning (an unreachable OR a dropped peer; the row's
  // line carries which, in words). No new dot color is invented
  // for Mesh: the warning surfaces through the same language
  // every other Servers row speaks. Payloads from before .87
  // (no state field) fall through to the older derivation.
  if (!m.enabled) return "#9fb3c8";
  if (m.state === "warning") return "var(--am)";
  if (m.state === "no-peers") return "#9fb3c8";
  if (m.borrowing || m.lendingNow) return "var(--am)";
  if (m.peers && m.peers.length && m.peers.every(function (p) { return p.reachable === false; })) return "var(--am)";
  return "#34d399";
}
function meshFmtSec(sec) {
  var s = Math.round(sec || 0);
  return (s > 0 ? "+" : s < 0 ? "−" : "") + Math.abs(s) + "s";
}
function meshAgeText(sec) {
  // Build 7 (#87): the age of a peer's last probe, the way the
  // roster speaks it — "42s", "3m", "2h" — inside "(last checked
  // … ago)". Null (never probed) renders nothing.
  if (sec == null) return "";
  var s = Math.max(0, Math.round(sec));
  if (s < 60) return s + "s";
  if (s < 3600) return Math.round(s / 60) + "m";
  return Math.round(s / 3600) + "h";
}
function meshUnreachableText(p) {
  // Build 7 (#87): a failed check keeps its reason and its age —
  // "unreachable — unauthorized (last checked 42s ago)" — and
  // never decays back to "not checked yet"; that phrase is
  // reserved for a peer no probe has ever completed for.
  var t = "unreachable";
  if (p.lastProbeError) t += " — " + p.lastProbeError;
  var age = meshAgeText(p.lastProbeAgeSec);
  if (age) t += " (last checked " + age + " ago)";
  return t;
}
function meshPillHtml(mesh) {
  // The Mesh attribution pill itself (Build 3), BARE since
  // Build 8 (#88): pillRow() owns the one row under a reply and
  // puts this pill first in it, ahead of any source pills.
  //
  // Build 2 (#203): when the answer travelled inside a
  // federation — the bridge records the fedinet the borrow was
  // authorized under on the payload — the pill turns the
  // federation green and reads the whole recorded route:
  // "Fedinet > Answered by Name", with the carrier as the
  // middle segment when a relay carried it ("Fedinet >
  // Carrier > Answered by Name"). It renders the recorded
  // route only: no federation stamp, no green, and the
  // pairwise pill below keeps its exact old shape.
  if (mesh.fedinet) {
    var mid = mesh.viaRelay
      ? "<span class='fedseg fedseg-mid'> &gt; " + esc(mesh.viaRelay) + "</span><span class='fedseg fedseg-elide' aria-hidden='true'> &gt; \u2026</span>"
      : "";
    var label = "Answered by " + (mesh.node || "a paired machine") + " via the " + mesh.fedinet + " fedinet" + (mesh.viaRelay ? ", carried by " + mesh.viaRelay : "");
    return "<span class='meshpill fedpill' aria-label='" + esc(label) + "'><svg aria-hidden='true' focusable='false' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>" + meshGlyphSvg() + "</svg>" + esc(mesh.fedinet) + mid + " &gt; Answered by " + esc(mesh.node || "a paired machine") + "</span>";
  }
  return "<span class='meshpill' aria-label='Answered by " + esc(mesh.node || "a paired machine") + " via Apex | Mesh'><svg aria-hidden='true' focusable='false' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>" + meshGlyphSvg() + "</svg>via " + esc(mesh.node || "a paired machine") + "</span>";
}
function shardPillHtml(shard) {
  // Chapter 0.9 Build C (slate section 3.8): the shard pill —
  // under Navi's post, in the shard's color, naming the shard
  // that shaped the reply. Fixed on the message when the reply
  // landed; a later switch never repaints it. No shard shaped
  // the turn, no pill — base Navi carries no label.
  if (!shard || !shard.name) return "";
  var hex = shard.colorHex || "#8B5CF6";
  return "<span class='srcpill shardpill' style='border-color:" + hex + ";color:" + hex + "' title='Persona shard applied for this reply'>◆ " + esc(shard.name) + "</span>";
}
function pillRow(mesh, sources, shard) {
  // Build 8 (#88): ONE row under a reply carries every pill —
  // the Mesh attribution FIRST, then the source pills. Before,
  // each kind rendered its own wrapping .srcs row, so a reply
  // that was both borrowed and pack-informed stacked two rows
  // with the Mesh pill on the bottom — the field report that
  // filed #88. The row never wraps (flex-nowrap): on a phone the
  // pills shrink and ellipsize inside it instead of pushing the
  // page sideways or stacking.
  var pills = "";
  if (mesh && mesh.servedBy === "mesh") pills += meshPillHtml(mesh);
  pills += shardPillHtml(shard);
  pills += srcPills(sources);
  if (!pills) return "";
  var hasMesh = !!(mesh && mesh.servedBy === "mesh");
  var hasSrc = !!(sources && sources.length);
  var label = hasMesh && hasSrc ? "Answered by a paired machine — sources" : hasMesh ? "Answered by a paired machine" : "Sources";
  return "<div class='srcs pillrow' aria-label='" + label + "'>" + pills + "</div>";
}
function meshLineHtml(mesh) {
  // The quiet line under a reply Mesh touched (build .85): who
  // answered, or why this machine answered instead. Same register
  // as the source pills — metadata, never part of the reply.
  // Build 3: a mesh-served reply carries its attribution as a
  // PILL — Hexlink glyph + "via <name>" in Mesh Cyan, one glance,
  // no prose line — rendered by pillRow() since Build 8, never
  // from here. The fallback lines below stay plain text: a
  // dropped or busy lender is a notice, not an attribution, and
  // local replies carry nothing at all — absence means local.
  if (!mesh) return "";
  if (mesh.servedBy === "mesh") {
    // v0.4.2e (#231): the automatic precedence preferred the
    // federation and a Mesh machine answered instead — the
    // fallback names itself under the reply, beside the pill.
    if (mesh.autoFellFrom === "federation") return "<div style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc((mesh.autoFedinet || "The federation") + " had no member answering — this reply came over the Mesh instead") + "</div>";
    // 0.2.0e Build 7 (#154): the pill names the machine that
    // ANSWERED; the road it took gets its own quiet line.
    // Build 2 (#203): a federation answer's pill carries the
    // carrier itself, so the separate line would say the same
    // thing twice — it stands down for fedinet routes only.
    if (mesh.viaRelay && !mesh.fedinet) return "<div style='color:var(--dim);font-size:11px;margin-top:2px'>via relay " + esc(mesh.viaRelay) + "</div>";
    return "";
  }
  if (mesh.notice) return "<div style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc(mesh.notice) + "</div>";
  if (mesh.fellBack && mesh.path === "relay") {
    // 0.2.0e Build 7 (#154): the relay road was tried and the
    // failure keeps its stage's name — never a bare code.
    var bn = mesh.node || "The paired machine";
    var rn = mesh.viaRelay || "the relay";
    var line = mesh.reason === "no-consent"
      ? (mesh.missing === "asker" ? "This machine's own relay consent for the road to " + bn + " is not ticked"
        : mesh.missing === "lender" ? bn + " has not ticked that it accepts relayed envelopes from " + rn
        : rn + " has not ticked that it will carry between this machine and " + bn)
      : mesh.reason === "relay-dark" ? rn + " could not be reached to carry the envelope"
      : mesh.reason === "dest-dark" ? bn + " could not be reached through " + rn
      : mesh.reason === "dest-refused" ? bn + " refused the relayed envelope — " + rn + "'s road to it did not check out"
      : mesh.reason === "dest-unknown" ? rn + " is not paired with " + bn + ", so it cannot carry there"
      : mesh.reason === "hop-limit" ? "The envelope could not be carried — a relayed envelope is never re-relayed"
      : "";
    if (line) return "<div style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc(line + " — answered locally") + "</div>";
  }
  if (mesh.fellBack) {
    // v0.4.2e (#231): every road the automatic precedence
    // tried came up empty — the line names the road that was
    // preferred, so the local answer never poses as the
    // precedence's first choice. (The relay branch above
    // keeps its own stage line: it is the more actionable
    // fact when a carrier was involved.)
    if (mesh.autoFellFrom === "federation" && mesh.reason !== "lender-error") {
      return "<div style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc("The automatic route tried " + (mesh.autoFedinet || "the federation") + " first and fell back — answered locally") + "</div>";
    }
    // v0.4.1e (#228): the chat's ROUTE found no lender in its
    // field — the line blames the route, not a machine that
    // was never asked.
    if (mesh.reason === "route-unavailable") {
      var rl = mesh.routeMode === "federation"
        ? "No member of " + (mesh.routeName || "that federation") + " is in this chat's route right now"
        : "No paired machine is in this chat's Mesh route right now";
      return "<div style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc(rl + " — answered locally") + "</div>";
    }
    var why = mesh.reason === "busy" ? " was busy"
      : mesh.reason === "cap" ? " is at its lending cap for the hour"
      : mesh.reason === "idle" ? " is not idle yet"
      : mesh.reason === "lending-off" ? " is not lending right now"
      : mesh.reason === "fingerprint" ? " presented a certificate that does not match its card"
      : mesh.reason === "unauthorized" ? " did not accept this machine's signature"
      : mesh.reason === "tls" ? " answered, but the secure handshake failed"
      : mesh.reason === "timeout" ? " did not answer in time"
      : mesh.reason === "too-large" ? " could not fit this chat in its context"
      : mesh.reason === "unreachable" ? " could not be reached"
      : "";
    return "<div style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc((mesh.node || "The paired machine") + why + " — answered locally") + "</div>";
  }
  return "";
}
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
    if (view === "FediChat") renderFedichat();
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
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>The bridge's answer did not carry this node's federation state: " + esc(federationError) + "</p>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>The page shows that answer once and waits — it does not retry on its own. If the bridge is an older build than this page, updating it is the cure; otherwise check that the bridge is running, then retry.</p>" +
    "<div class='row' style='margin-top:8px'><button class='act' id='fed-retry' style='min-height:44px'>Retry</button></div></div>";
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
  return "<div class='card' style='margin-top:10px;border-color:var(--am)'><b>A crown act — speak its name.</b>" +
    "<p style='color:var(--dim);font-size:12px;margin-top:4px'>Type the words <span class='mono' style='color:var(--ink)'>" + esc(fedConfirm.label) + "</span> to confirm. " +
    (federationState && federationState.viaDhd ? "Through the DHD door your Operator Badge rides with the act as the step-up; " : "") +
    "the act lands in the audit log either way.</p>" +
    "<div class='row' style='margin-top:6px'><input class='grow' id='fed-confirm-in' type='text' placeholder='" + esc(fedConfirm.label) + "' aria-label='Type the confirm words'><button class='act' data-fed-confirm-go='1' style='min-height:44px'>Confirm</button><button class='ghost' data-fed-confirm-cancel='1' style='min-height:44px'>Cancel</button></div></div>";
}
