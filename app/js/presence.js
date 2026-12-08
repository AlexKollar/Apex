"use strict";
// presence.js: Her living details, the presence bar, status-column helpers.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

/* ------------------------- Her living details ------------------------- */
// The tagline under the wordmark is one static line — "Powered by
// Navi" — baked into the dashboard HTML; it never cycles. Her
// presence line at the top of the status column is the living one:
// its timer re-randomizes after every change and keeps the current
// text in module state, repainting whatever element is on the page
// — the frame re-renders constantly, so the cycler never rides a
// render.
var PRESENCE_LINES = ["Navi is here.", "Navi is listening to the network breathe.", "Navi is reading Sigma rules like bedtime stories.", "Navi is in a staring contest with a firewall.", "Navi is poking a honeypot to see if it pokes back.", "Navi is counting packets until she falls asleep.", "Navi is reorganizing the chip shelf. Again.", "Navi is haunting Rockport's west end.", "Navi is arguing with a CAPTCHA. And winning.", "Navi is pretending port 22 doesn't exist.", "Navi is sharpening her scans.", "Navi is running on caffeine and spite.", "Navi is watching a log file grow. Riveting.", "Navi is somewhere between the packets.", "Navi is defragmenting her opinions.", "Navi is here. Allegedly."];
// The rare one: on any given cycle it has roughly a 1-in-50 chance
// of being picked instead of the next regular line — an Easter egg
// that almost never shows. It stands as-is, not in the "Navi is…"
// shape, and it replaces that cycle's regular advance.
var PRESENCE_RARE = "Saving Ciel's ass... Again.";
var presenceIdx = 0;
var presenceText = PRESENCE_LINES[0];
function cyclePresence() {
  if (Math.random() < 1 / 50) {
    presenceText = PRESENCE_RARE;
  } else {
    presenceIdx = (presenceIdx + 1) % PRESENCE_LINES.length;
    presenceText = PRESENCE_LINES[presenceIdx];
  }
  var el = document.getElementById("presence-line");
  if (el) el.textContent = presenceText;
  var cel = document.getElementById("chat-presence-line");
  if (cel && !call && !naviThinking && CONFIG.backend === "live" && llama.status === "running") cel.textContent = presenceText;
  setTimeout(cyclePresence, 120000 + Math.random() * 120000);


}
setTimeout(cyclePresence, 120000 + Math.random() * 120000);
// Her presence, computed once (Build 6, #115): her presence
// bar (Build 8 — frame chrome over every view) reads from
// this, and only this —
// and in the state where she is simply here, its text IS the
// status pane's living line (presenceText above), so the two
// surfaces can never tell different stories. The pane keeps
// its own line and dot exactly as they were; this adds the
// state variants the pane never rendered: typing, in a call,
// away, simulated.
function presenceState() {
  if (call) return { text: "In a call with you", dot: "var(--ok)", pulse: true, typing: false };
  if (naviThinking) return { text: "", dot: "var(--ok)", pulse: false, typing: true };
  if (CONFIG.backend !== "live") return { text: "Simulated (mock mode)", dot: "var(--warn)", pulse: false, typing: false };
  if (llama.status === "running") return { text: presenceText, dot: "var(--ok)", pulse: true, typing: false };
  return { text: "Navi is not here — her model is disconnected.", dot: "var(--dim)", pulse: false, typing: false };
}
// Her presence bar (Build 8): Navi's status leaves the Chat
// view and becomes frame chrome — one persistent element above
// every view, mounted once here and only ever REPAINTED, never
// re-created, so the node (and anything riding it) survives
// every view switch. Its right edge carries the pane button
// restored to its pre-#123 form (#115's button, Build 6): the
// panel glyph with aria-pressed, in the persistent top right on
// every page. presenceState() stays the single source for the
// dot, the line and the typing dots; the status column's own
// presence line inside the pane is untouched.
var presenceBarEl = document.getElementById("presence-bar");
var chatStatusToggleBtn = null;
function renderPresenceBar() {
  if (!presenceBarEl) return;
  var pres = presenceState();
  // The button's pressed state is READ OFF THE FRAME (Build 9,
  // #130): render() has just set #app's classes from the state
  // flags, and those classes are what actually show or hide the
  // column (desktop) and the dock (phone) — so the button
  // transcribes the rendered fact instead of re-deriving it
  // from a parallel flag expression, and its accent in CSS is
  // keyed to the same classes. One fact, one place: the button
  // cannot tell a different story from the screen.
  var framePressed = window.innerWidth <= 800 ? appEl.classList.contains("dock-open") : !appEl.classList.contains("no-status");
  // Build 15 (#161): in a case's own chat, the header says which
  // case this room belongs to — the running case, visible where
  // the work happens; the chip is the door back to the case.
  var caseChip = "";
  if (view === "Chat") {
    var ac = (typeof activeChat === "function") ? activeChat() : null;
    if (ac && ac.case) {
      var cname = String(ac.title || ac.case).replace(/^Case — /, "");
      caseChip = "<button class='ghost tap text-sm nowrap' id='presence-case-chip' aria-label='Open the case this chat belongs to' style='padding:4px 10px'>⚖ Case: " + esc(cname) + "</button>";
    }
  }
  presenceBarEl.innerHTML = "<div class='chat-presence'><img class='presence-av' src='assets/navi-portrait.jpg' alt='Navi'><span class='dot" + (pres.pulse ? " pdot" : "") + "' style='background:" + pres.dot + "'></span><div class='min-w-0'><div class='chat-presence-name'>Navi</div><div class='chat-presence-line' id='chat-presence-line'>" + (pres.typing ? "typing<span class='tdots' aria-hidden='true'><i></i><i></i><i></i></span>" : esc(pres.text)) + "</div></div></div>"
    + caseChip
    + "<button class='ghost' id='chat-status-toggle' aria-pressed='" + (framePressed ? "true" : "false") + "' aria-label='Show or hide the status column' title='Status column'>" + statusPanelSvg() + "</button>";
  chatStatusToggleBtn = document.getElementById("chat-status-toggle");
  if (chatStatusToggleBtn) chatStatusToggleBtn.onclick = function () { toggleStatusColumn(); };
  var pcc = document.getElementById("presence-case-chip");
  if (pcc) pcc.onclick = function () { var a2 = activeChat(); if (a2 && a2.case) { caseDetailState = null; view = "CaseFiles"; refreshCaseDetail(a2.case); render(); } };
}
// One door logic for the status column (Build 6, #114/#115):
// on desktop it shows/hides the column; on a phone it drives
// the dock — the same state the top bar's dock button reads,
// so the two doors can never disagree.
function toggleStatusColumn() {
  if (window.innerWidth <= 800) { dockOpen = !dockOpen; if (dockOpen) statusPaneTab = "status"; }
  else statusHidden = !statusHidden;
  render();
}
function renderLlama() {
  var h = "<div class='stat'><span class='dot" + (llama.status === "running" ? " pdot" : "") + "' style='background:" + (llama.status === "running" ? "var(--ok)" : "var(--dim)") + "'></span><span class='t-dim'>NAVI</span> <span class='mono note-sm'>llamafile · port 8080</span><br>";
  if (llama.status === "running") {
    h += "<span class='mono t-ok bold'>Running</span><details class='mt-2'><summary class='note pointer'>Server details</summary><div class='mt-2'><div class='t-text text-sm bold'>Local Llamafile Server</div><div class='mono note'>http://localhost:8080</div><div class='t-text text-sm bold mt-4'>Apex Web UI</div><div class='mono note'>http://localhost:" + BRIDGE_PORT + "</div><div class='t-text text-sm bold mt-4'>Bridge</div><div class='mono note'>build " + BRIDGE_BUILD + (bridgeRoot ? " · " + esc(bridgeRoot) : "") + "</div></div></details><button class='ghost mt-6' id='llama-disc'>Disconnect</button>";
  } else {
    h += "<button class='ghost danger bold mt-4' id='llama-conn'>Disconnected. Click to Connect.</button>";
    if (llama.error) h += "<div class='t-danger text-sm mt-4'>" + esc(llama.error) + "</div>";
    h += "<div class='note mt-4'>No model connected — chat is a plain command line until it connects.</div>";
  }
  return h + "</div>";
}
function wireLlama() {
  var conn = document.getElementById("llama-conn");
  if (conn) conn.onclick = function () {
    conn.textContent = "Starting navi.llamafile — first load can take a minute…"; conn.disabled = true;
    if (CONFIG.backend === "mock") {
      setTimeout(function () { llama.status = "running"; llama.error = null; render(); }, 250);
    } else {
      fetch("/api/llamafile/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
        .then(function (r) { return r.json(); })
        .then(function (j) { llama.status = j.ok ? "running" : "stopped"; llama.error = j.ok ? null : (j.error || "No answer from navi.llamafile."); render(); })
        .catch(function () { llama.status = "stopped"; llama.error = "No answer from navi.llamafile — is bridge.py running?"; render(); });
    }
  };
  var disc = document.getElementById("llama-disc");
  if (disc) disc.onclick = function () { llama.status = "stopped"; llama.error = null; render(); };
}
