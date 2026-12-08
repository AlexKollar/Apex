"use strict";
// state.js: The navigation map, menu icons, and the app's shared state.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

var NAV = ["Chat", "Chips", "ChipDeck", "RAG", "Vault", "DHD", "Mesh", "Federation", "GitHub", "Docs", "Settings", "Guardian"];
// The grouped menu (0.1.9e Build 4): Chat pinned at the top; the
// Apex | Network group (Federation / Mesh / DHD — Node and DHD both open
// the DHD view, whose page holds the Node controls); the flat work
// surfaces; and the Apex | Utilities drop-up at the foot. NAV keeps
// every REACHABLE view key for the active-state sweep; NAV_GROUPS
// drives what the menu renders, and the Memory view is retired —
// its chats live on in the status pane's Chats tab (Build 6,
// #108), its memory entries under Settings -> Operator (the
// operator's file) and Settings -> Persona (hers).
// Build 6 (#106): the Updater leaves the flat block for
// Utilities. The drop-up's children paint above its header in
// DOM order (the container is a plain column), so the child
// list IS the on-screen reading order, top to bottom:
// Settings, Updater, GitHub, Docs — verified in pixels by the
// real-browser geometry gate, not just in the markup.
// Apex | Navi (Build 6, #112, as amended by #113): her mind
// and tools — Chips, ChipDeck, RAG. (Voice was drafted into
// this group for one amendment and retired as a view by the
// next; it lives in Settings → Voice now, and appears nowhere
// in the menu.) Build 12 (#137): the Vault leaves the flat row
// for the new Apex | Apps group, seated directly under Case
// Files — the first app — because the desk and the casework
// are one work surface now. Nav placement only: the Vault's
// view, route and behavior are exactly as #134/#135 left them.
var NAV_GROUPS = {
  network: { label: "Apex | Network", children: [["Federation", "Federation"], ["Mesh", "Mesh"], ["DHD", "DHD"]] },
  navi: { label: "Apex | Navi", children: [["Chips", "Chips"], ["ChipDeck", "ChipDeck"], ["RAG", "RAG"]] },
  // Build 9: the Threat Intelligence section wears a new display
  // name — The Wire — and the CTF Board's separate menu entry is
  // retired into the CTFs tab inside it (the board's home now).
  // Display only: the view keys (ThreatIntel, CTFBoard) and every
  // internal name stay exactly as they were; only the labels moved.
  apps: { label: "Apex | Apps", children: [["Case Files", "CaseFiles"], ["The Wire", "ThreatIntel"], ["Vault", "Vault"]] },
  utilities: { label: "Apex | Utilities", children: [["Settings", "Settings"], ["GitHub", "GitHub"], ["Docs", "Docs"], ["Guardian", "Guardian"], ["Sync", "Sync"]] }
};
var NAV_FLAT = ["Chat"];
// Display names (0.1.9e, issue #92; the pipe separator is Build 4):
// the view keys stay what they have always been; the labels wear
// the product line — Apex | DHD, Apex | Mesh.
var NAV_LABELS = { DHD: "Apex | DHD", Mesh: "Apex | Mesh", Federation: "Apex | Federation" };
function navLabel(name) { return NAV_LABELS[name] || name; }
// Every menu option carries its own icon beside the label (the same
// Lucide-style stroke set the Apex test bench uses). Collapsed
// to its rail, the icon alone identifies the view.
var NAV_ICON_PATHS = {
  Chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  Voice: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
  Chips: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  Memory: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  RAG: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  Vault: '<path d="M4 4a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2z"/><path d="M8 2v20"/><path d="M12 7h5"/><path d="M12 11h5"/>',
  CaseFiles: '<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7h16"/><circle cx="16.6" cy="15.6" r="3.1"/><path d="M19 18l2.4 2.4"/>',
  Updater: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  GitHub: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
  Settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  Docs: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  Guardian: '<path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/><path d="M5.5 12h3.7l1.6-3.2 2.9 6.4 1.6-3.2h3.2"/>',
  Sync: '<path d="M21 12a9 9 0 1 1-2.6-6.3"/><path d="M21 3v6h-6"/>',
  // Threat Intelligence wears the radar — the standing watch, sweeping for
  // what is coming (0.1.9 full release; the Center shipped in Build 15 with
  // no entry here and its nav child rendered an empty frame — issue #168).
  ThreatIntel: '<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/>'
};
// The DHD glyph (build .74): the same dial the bench draws - an
// outer ring, twelve plain wedge buttons, one large center circle.
// Ring and wedges take currentColor, which the themes resolve like
// the other nav icons (per-theme .nav-ico-dhd rules ride the theme
// blocks); the center keeps its warm red-orange in every theme.
function dhdGlyphSvg() {
  var inner = "<circle cx='12' cy='12' r='11.2' fill='none' stroke='currentColor' stroke-width='1.6'/>";
  for (var i = 0; i < 12; i++) {
    var a0 = (i * 30 - 90 - 11) * Math.PI / 180, a1 = (i * 30 - 90 + 11) * Math.PI / 180;
    var rO = 10.1, rI = 6.6;
    var p = function (r, a) { return (12 + r * Math.cos(a)).toFixed(2) + " " + (12 + r * Math.sin(a)).toFixed(2); };
    inner += "<path d='M " + p(rO, a0) + " A " + rO + " " + rO + " 0 0 1 " + p(rO, a1) + " L " + p(rI, a1) + " A " + rI + " " + rI + " 0 0 0 " + p(rI, a0) + " Z' fill='currentColor' stroke='none' opacity='0.9'/>";
  }
  inner += "<circle cx='12' cy='12' r='4.9' fill='#f4502a' stroke='none'/>";
  return inner;
}
// The Mesh glyph (build .86's two-hexagon Hexlink, redrawn in
// Build 6, #111): the HEX TRIO — three hexagon outlines in a
// triangular cluster, one above and two below, edges just
// touching, a node dot at each center. The operator's verdict
// on the pair was that it read as a horizontal Venn diagram;
// three is the mark. Same stroke family, same nav-ico-mesh
// class, so the themes tune it the way they tune .nav-ico-dhd.
function meshGlyphSvg() {
  return "<path d='M12 3l3.72 2.15v4.3L12 11.6l-3.72-2.15V5.15z'/><path d='M7.6 10.1l3.72 2.15v4.3L7.6 18.7l-3.72-2.15v-4.3z'/><path d='M16.4 10.1l3.72 2.15v4.3l-3.72 2.15-3.72-2.15v-4.3z'/><circle cx='12' cy='7.3' r='1.15' fill='currentColor' stroke='none'/><circle cx='7.6' cy='14.4' r='1.15' fill='currentColor' stroke='none'/><circle cx='16.4' cy='14.4' r='1.15' fill='currentColor' stroke='none'/>";
}
// (Build 7, #126: the Node child's own glyph — Build 6's #111
// server tower — retired with the rail child it was drawn for.
// Apex Node keeps its DHD page and its Servers row; it simply
// has no rail slot and therefore no rail glyph.)

function chipdeckGlyphSvg() {
  return "<circle cx='6.2' cy='5.4' r='1.9'/><circle cx='6.2' cy='12' r='1.9'/><circle cx='6.2' cy='18.6' r='1.9'/><path d='M9.4 3.6h9.1a1.9 1.9 0 0 1 1.9 1.9v13a1.9 1.9 0 0 1-1.9 1.9H9.4'/><path d='M15.9 8.2l3.1 4.6h-6.2z'/>";
}
function navIcon(name) {
  if (name === "Apex | Network") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='2.5' y='3.5' width='19' height='7' rx='1.8'/><rect x='2.5' y='13.5' width='19' height='7' rx='1.8'/><circle cx='6.5' cy='7' r='1' fill='currentColor' stroke='none'/><circle cx='6.5' cy='17' r='1' fill='currentColor' stroke='none'/></svg>";
  if (name === "Apex | Utilities") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7z'/></svg>";
  if (name === "ChipDeck") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-deck'>" + chipdeckGlyphSvg() + "</svg>";
  if (name === "Mesh") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-mesh'>" + meshGlyphSvg() + "</svg>";
  if (name === "Federation") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-fed'><circle cx='12' cy='5' r='2.6'/><circle cx='5' cy='18' r='2.6'/><circle cx='19' cy='18' r='2.6'/><path d='M10.2 7.2L6.6 15.6M13.8 7.2l3.6 8.4M7.6 18h8.8'/></svg>";
  if (name === "Apex | Navi") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 2.5l2.3 7.2 7.2 2.3-7.2 2.3L12 21.5l-2.3-7.2-7.2-2.3 7.2-2.3z'/></svg>";
  if (name === "Apex | Apps") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='3' width='8' height='8' rx='1.5'/><rect x='13' y='3' width='8' height='8' rx='1.5'/><rect x='3' y='13' width='8' height='8' rx='1.5'/><rect x='13' y='13' width='8' height='8' rx='1.5'/></svg>";
  if (name === "DHD") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-dhd'>" + dhdGlyphSvg() + "</svg>";
  return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>" + (NAV_ICON_PATHS[name] || "") + "</svg>";
}
var view = "Chat";
var navClosed = false;
// Menu group state (Build 6, #114 — supersedes Build 4's
// expanded-by-default + persistence): every group starts
// COLLAPSED at every launch, on every screen size, no
// exceptions; toggling within a session works as it always
// has, and the group state is neither read from nor written
// to storage — a stale navi.navGroups save from an older
// build is cleaned on sight and never honored. (The rail's
// own open/collapsed state is NOT part of this ruling: it
// keeps its remembered behavior — see the navClosed read
// below. The correction is recorded in the build report.)
var navGroupsOpen = { systems: false, navi: false, apps: false, utilities: false };
try { localStorage.removeItem("navi.navGroups"); } catch (e) {}
// The tabbed status pane (0.1.9e Build 6, issues #107/#108):
// Status is the default pane — the first render and every
// opening of the mobile dock land on it — and Chats is the
// second tab. Exactly one pane shows at a time.
var statusPaneTab = "status";
try {
  var savedNavClosed = localStorage.getItem("navi.navClosed");
  if (savedNavClosed !== null) navClosed = savedNavClosed === "1";
  // Small screens (build .61): with no saved preference, the menu
  // starts closed — the compact top bar (logo, tagline, one Menu
  // button) — instead of opening as the full destination stack.
  // A saved preference wins on every screen size, and desktops are
  // unaffected (the rail default there is open, as always).
  else if (window.matchMedia && window.matchMedia("(max-width: 800px)").matches) navClosed = true;
} catch (e) {}
// The status dock (build .64): on small screens the status column
// lives behind the dock toggle in the top bar, as a full-width
// overlay. Closed is the resting state on every screen size; it is
// never persisted — a page always comes up content-only.
var dockOpen = false;
// Status column visibility on desktop (Build 6, #114, as
// corrected): hidden at every launch, behind the pane button
// in her presence bar (Build 8; the menu chrome's text toggle
// was retired by the operator's ruling) — and deliberately
// NOT persisted: "closed by default" means every launch, so
// no storage key exists for it. On phones the dock (dockOpen
// above) is the column's other door, as always.
var statusHidden = true;
// navi.llamafile connection state, driven by the status element: it
// starts stopped ("Disconnected. Click to Connect."); only a successful
// connect probe flips it to running. While stopped, chat is a plain
// command line.
var llama = { status: "stopped", endpoint: "http://localhost:8080", error: null };
// Sudo session authentication: the sudo password lives ONLY in these
// page variables — never in localStorage, never in the saved config.
// Turning sudo off, or closing the page, forgets it. In live mode
// sudo mode does not engage until the bridge has validated the
// password once (/api/sudo/auth); mock mode is simulated and needs
// no password.
var sudoPassword = "";
var sudoAuthed = false;
var sudoAuthError = null;
// Whether the Sudo Mode Warning dropdown is open — render() rebuilds
// the status column, so the open state lives here, not on the element.
var sudoWarnOpen = false;
// Local network access (build .62): whether its Access details
// dropdown is open, and which copy button last succeeded — both
// page-level for the same reason as sudoWarnOpen above.
var localNetOpen = false;
var dhdDetailsOpen = false;
// Servers group (build .79): the status column's Servers
// section is a collapsible parent over the three server rows.
// Expanded by default; the operator's choice is remembered
// across re-renders exactly like localNetOpen / dhdDetailsOpen.
var serversOpen = true;
var dhdUrlCopied = false;
var localNetCopied = "";
// The whole sudo warning, one line (operator's words).
var SUDO_WARNING_LINE = "Sudo Mode Gives Navi Admin Privs... Be mindful so you dont learn the find out part of the fuck around equation. <3";
// The chat composer's latched mode (its CLI / Navi press-once
// toggles): unmarked lines route this way until the other toggle
// is pressed or a line's $ / > prefix flips it. Page-level because
// render() rebuilds the composer on every state change. Persisted
// (build .67) in localStorage navi.chatMode: the latch is restored
// on load — toggle state, the bar's mode tint, and the placeholder
// all read chatMode at render — and every change (a toggle press
// or a line's $ / > prefix) writes it back, so the mode survives
// sends, view switches, and reopening the app. Navi is the
// default when nothing is saved.
var chatMode = "navi";
try { var savedChatMode = localStorage.getItem("navi.chatMode"); if (savedChatMode === "cli" || savedChatMode === "navi") chatMode = savedChatMode; } catch (e) {}
function persistChatMode() { try { localStorage.setItem("navi.chatMode", chatMode); } catch (e) {} }
// Navi Mesh (Ring 1, build .85): the per-chat local-only escape —
// when latched, this chat session never borrows a paired machine.
// Persisted per chat session exactly like the chat-mode latch.
var meshLocal = false;
try { meshLocal = localStorage.getItem("navi.meshLocal") === "1"; } catch (e) {}
function persistMeshLocal() { try { localStorage.setItem("navi.meshLocal", meshLocal ? "1" : "0"); } catch (e) {} }
var meshBorrowNoticed = false;  // the first-borrow notice fires once per page session
var meshPrivacyAcked = false;   // the first-enable borrowing privacy copy, seen and saved past
try { meshPrivacyAcked = localStorage.getItem("navi.meshPrivacyAck") === "1"; } catch (e) {}
// Her voice: the last /api/voice answer (settings + engine
// availability), the live call as this page drives it (turns mirror
// the bridge's record), and the open mic. In mock mode
// the call is simulated with the browser's own speech synthesis and
// the mock chat brain — labeled as such, never passed off as the
// real engines.
var voiceState = null;       // live: last GET /api/voice answer
var micState = "unknown";    // unknown | ok | refused | unavailable — this window's own mic experience, shown on the Voice page
var hardwareState = null;    // live: last GET /api/hardware answer ({profile}); mock: baked seed profile
var hardwareMsg = "";
var publicState = null;      // live: last /api/status publicServer report; mock: the baked CONFIG shape
var dhdState = null;         // live: last /api/status dhd report; mock: the baked CONFIG shape (build .74)
var meshState = null;        // live: last /api/status mesh report (build .85); mock: derived from the baked CONFIG shape
var openCaseState = null;    // live: last /api/status openCase report (Build 15, #161) — the running case, read true
var meshMsg = "";
var meshTunnelArmed = {};    // Build 5 (#179): peers whose Backup route switch stands flipped on locally, awaiting the SSH host/user the bridge requires — UI state only, never posted until the fields stand filled
var meshPngMsg = "";         // the PNG card import's own verdict, shown at the drop zone (Build 7)
var meshTunnelConfirmFor = null; // Build 8: the peer whose tunnel-key crown confirm strip stands open on its card
var meshTunnelAuthMsg = null;    // Build 8: the tunnel-key act's verdict, shown on the peer's own card
var meshHealth = null;       // the last /api/mesh/health report (0.2.0e Build 1, #143); null until the operator runs the check
var meshHealthBusy = false;  // a health check is in flight
var meshHealthMsg = "";      // the health check's own fetch failure, when the bridge did not answer
var meshPngDrag = false;     // the drop zone is lit while a file drags over it (Build 7)
var meshDetailsOpen = false;
var dhdMsg = "";
var doorMsg = "";            // the Door (trusted devices) card's own message (Build 2, #173)
var dhdCodeShown = false;
var dhdOperation = null;     // the page's current DHD operation card state
var opPollTimers = {};       // operation id -> poll timer (chat + DHD page cards)
// Build .65: whether the freshest bridge answer actually carried a
// publicServer report. The Local network access section's ON face
// is a claim about the bridge answering RIGHT NOW, so it stands
// only while this is true — a last-known report from a bridge that
// has since stopped answering (it exited to apply the OFF choice,
// flipped from the phone itself) must not keep "On your network",
// the LAN address, or the access code alive on screen.
var publicReportLive = false;
var publicMsg = "";
var publicRestartPolling = false; // a toggle/restart confirmation poll is running (build .61)
// Confirmation polling for a Local server restart (build .61):
// after the toggle (or Restart bridge) saves, the bridge exits and
// the supervisor relaunches it — this page polls /api/status until
// the bridge that answers reports the saved choice live with the
// restart confirmed, or the window runs out. Running out is a
// NAMED failure (step: the new bridge answering), never a silent
// pending: the row says the bridge did not come back and offers
// Restart bridge and the quit-and-relaunch fallback.
function pollPublicRestart() {
  if (publicRestartPolling) return;
  publicRestartPolling = true;
  var tries = 0;
  var tick = function () {
    tries++;
    fetch("/api/status").then(function (r) { return r.json(); }).then(function (j) {
      publicReportLive = !!(j && j.publicServer);
      if (j && j.publicServer) publicState = j.publicServer;
      var ps = publicState;
      if (ps && !ps.pending && ps.restart && ps.restart.status === "confirmed") {
        publicRestartPolling = false;
        publicMsg = ps.restart.message || "Restart complete — the live state matches your choice.";
        render();
        return;
      }
      if (ps && ps.restart && ps.restart.status === "failed") {
        publicRestartPolling = false;
        render();
        return;
      }
      if (tries >= 25) {
        publicRestartPolling = false;
        if (publicState) {
          publicState.restart = { status: "failed", step: "answer", message: "The new bridge did not answer in time, so the saved choice could not be confirmed live. Still live: " + (publicState.activePublic ? "Local — on your network (the old bridge, untouched)." : "This machine only — 127.0.0.1:" + BRIDGE_PORT + " (the old bridge, untouched).") + " Press Restart bridge to try again, or quit Apex fully and relaunch." };
        }
        render();
        return;
      }
      setTimeout(tick, 1000);
    }).catch(function () {
      // The bridge is mid-restart (or gone): that is the expected
      // silence while it swaps. Keep polling inside the window.
      publicReportLive = false;
      if (tries >= 25) {
        publicRestartPolling = false;
        if (publicState) {
          publicState.restart = { status: "failed", step: "answer", message: "The bridge did not come back — nothing answers at this address, so no new state is live. Relaunch Apex; if Apex was started from a terminal that has since closed, nothing was left running to relaunch the bridge for it." };
        }
        render();
        return;
      }
      setTimeout(tick, 1000);
    });
  };
  setTimeout(tick, 800);
}
function fetchHardware(thenRender) {
  if (CONFIG.backend !== "live") { hardwareState = { profile: (CONFIG.hardwareProfile || null) }; if (thenRender) render(); return; }
  fetch("/api/hardware").then(function (r) { return r.json(); }).then(function (j) { hardwareState = j; if (thenRender) render(); }).catch(function () { hardwareState = { profile: null, error: "The bridge did not answer /api/hardware — a bridge from before build .34 has no hardware profile. Relaunch after reinstalling." }; if (thenRender) render(); });
}
var voiceWarmed = false;     // the bridge's engines were asked to warm this session
var voiceFetching = false;
var voiceMsg = "";
var call = null;             // {startedAt, turns:[{who,text,exec,ts}]} while a call runs
var badgeMsg = "";           // Operator Badge minting note (issue #116)
var badgeFaceChoice = "photo"; // badge face: the picture, or generated art
var callState = "idle";      // idle | listening | thinking | speaking
var callTimer = null;
var callSeconds = 0;
var callStarting = false;    // a /api/voice/call/start request is in flight
var mediaStream = null;      // the open mic: for a whole call, or one chat take
// Talking to her (voice.js): the take being recorded, the key or
// button holding it, the call's listening state, the mic meter,
// and her interruptible speech.
var talkTake = null;         // {rec, chunks, target, how: hold|tap|auto, ...} while recording
var talkHold = null;         // {src: space|pointer, target, at, up} while Space or the mic button is held
var talkBusy = 0;            // chat takes being transcribed
var callMuted = false;
var callMicOff = false;      // the mic failed on this call; it hears typing only
var callHear = "";           // "" | "speech" | "transcribing": what the call's listening is doing
var callTurnSeq = 0;         // bumps per turn; a reply to a turn you've talked over isn't read out
var micCtx = null;           // the session's AudioContext, for the meter
var micMeter = null;         // {src, an, mute, buf, timer, last} while the mic is open
var micLevel = 0;            // 0..1, the open mic's smoothed level
var micNoise = 0.006;        // the room's noise floor, as the voice-activity check learns it
var micOpening = null;       // the getUserMedia promise in flight
var micEpoch = 0;            // bumps when the mic closes, so a stream that opens late is dropped
var speechGen = 0;           // bumps when her speech is cut off
var speechAudio = null;      // the <audio> playing her current line
var speechAudioDone = null;  // ends that line's promise early
var speakQueue = [];
var speakPlaying = false;
// Bridge build handshake: bridge.py reports its build stamp from
// /api/status. This page carries the stamp of the package build it
// shipped in. A mismatch means the process answering on the bridge
// port is an older bridge that was never restarted after a reinstall
// — it serves this (new) dashboard from disk while running old code,
// which is exactly how chat 400s and sudo-auth 404s present. The
// status column says so, loudly, instead of leaving the operator to
// decode bare error strings.
var BRIDGE_BUILD = "2026-11-14.12";
var SHIPPED_BUILD_SEQ = 12;
var BRIDGE_PORT = 8675;
var bridgeStale = false;
var pageStale = false;   // build .91: the reverse mismatch — this PAGE is older than the bridge answering (an update landed under an open dashboard); the status column offers a reload
var bridgeBuildSeq = 0;  // build .91: the buildSeq the answering bridge last reported
var bridgeRoot = "";   // live: the bridge's install tree, from /api/status (build .86, issue #79)
// Known chats: every conversation is saved; the Chats tab switches
// between them. "messages" always references the active chat's list.
var chats = null;
var activeChatId = 1;
var messages = [];
var memory = [];
// Chat uploads (build .49): an attachment lives in the thread where
// it was uploaded. A text file's contents inline as conversation
// context with the next message; an image is stored (as a data URL,
// capped) and referenced by name — the local model is text-only, so
// nothing anywhere claims she can see it. Every upload is also
// indexed in navi.uploads so the Chats tab's "Uploaded files"
// section can find and delete it later.
var pendingUpload = null;
var uploads = [];
try { uploads = JSON.parse(localStorage.getItem("navi.uploads") || "[]"); } catch (e) { uploads = []; }
function persistUploads() { try { localStorage.setItem("navi.uploads", JSON.stringify(uploads)); } catch (e) {} chatsWriteThrough(); }
var docs = [];
// Updater state (build .47; end-to-end apply in build .56): the
// real check's last answer plus the apply's live record, kept in
// one place so the Updater view and the status column's UPDATER
// element read the same truth. state: idle (never checked) |
// checking | uptodate | available | failed (the check could not
// complete — error says why) | applying (the one-click apply is
// running; step names where it is: downloading | verifying |
// staging | installing | restarting) | updated (the apply
// finished and the relaunched app's VERSION read confirmed it;
// fromLabel → toLabel are the actual versions) | applyfailed
// (a step failed; applyError names the step and the reason, and
// stagedDir + command carry the manual fallback when staging
// was reached). Nothing here is simulated: in Mock backend
// mode no check runs at all (checks go through the live bridge),
// and the view says so.
var updater = { state: "idle", channel: (typeof CONFIG !== "undefined" && CONFIG.updaterChannel) || "stable", latest: "", releaseName: "", releaseUrl: "", publishedAt: "", prerelease: false, buildSeq: null, currentBuildSeq: SHIPPED_BUILD_SEQ, bgTag: "", assetName: "", assetSize: 0, notes: "", notesSource: "", currentRelease: null, error: "", stageError: "", stagedDir: "", command: "", step: "", fromLabel: "", toLabel: "", applyError: "", tailFailure: "", pollTimer: null, diagnoseCommand: "" };
// Whether the channel on screen is the operator's own pick
// (Build 2): the bridge stamps a panel choice as explicit and
// reports both the effective channel and the stamp on
// /api/status and every check. An Edge build sitting on Stable
// WITHOUT the stamp is on its inherited default — which the
// bridge resolves to Edge — never a mismatch; WITH the stamp it
// is a real choice, and the panel says what that choice costs.
var updaterChannelExplicit = false;
// Chips screen: three tabs — Navi User Repo (NUR) (the GitHub navi-chips
// catalog + installs, served live by the bridge), Chip Studio (the
// code editor), and Workflows (chips chained output → input).
var chipsTab = "management";
var chipCatalog = null;      // last /api/chips/catalog answer
var chipCatalogBusy = false;
// NUR topic tabs: SaintsSec's own chips vs everyone else's, split
// by repo owner. The Community tab's search text filters its list
// only while something is typed; empty means the full list.
var nurTab = "saintssec";
var nurQuery = "";
// The catalog auto-populates: this runs once at app launch (live
// mode) so the Navi User Repo list is already there when the Chips
// screen opens, again as a backstop when the screen opens empty,
// and from the Search NUR button as a manual refresh.
function loadChipCatalog() {
  if (CONFIG.backend !== "live" || chipCatalogBusy) return;
  chipCatalogBusy = true;
  if (view === "Chips") render();
  fetch("/api/chips/catalog").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) { chipCatalog = j; chipCatalogBusy = false; if (view === "Chips") render(); }).catch(function (e) { chipCatalog = { error: "GitHub search failed: " + e.message, fetchedAt: null, chips: [] }; chipCatalogBusy = false; if (view === "Chips") render(); });
}
var chipMsg = "";
// RAG screen: two tabs — Packs (the GitHub navi-rag catalog +
// installs + active toggles, served live by the bridge) and RAG
// Studio (package documents from disk into a knowledge pack).
var ragTab = "packs";
var ragCatalog = null;       // last /api/rag/catalog answer
var ragCatalogBusy = false;
var ragMsg = "";
var ragPacksState = null;    // last /api/rag/packs answer's packs
var ragPacksFetching = false;
var ragForgeDocs = [];       // documents picked in RAG Studio [{title, body}]
var ragDragOver = false;     // RAG Studio drop zone highlight while dragging
var ragForgeMsg = "";
var ragExp = {};             // GitHub export results by pack slug {file, files} or {error}
var ragCart = {};            // cartridge export results by pack slug {file, size} or {error}
var deckData = null;         // live: last /api/deck answer (ChipDeck)
var deckMsg = "";
var ragPub = {};             // pack slug -> Publish to GitHub panel state
var ragReadmeEd = {};        // pack slug -> README editor state
var chipPub = {};            // chip file -> Publish to GitHub panel state
var chipReadmeEd = {};       // chip file -> README editor state
function repoSlug(n) { return String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "repo"; }
function pubPanelHtml(pub, kind, key) {
  if (!pub || !pub.open) return "";
  var h = "<div class='mt-8 divider-top pt-8'>";
  if (!githubState || !githubState.signedIn) {
    h += "<span class='text-sm'>Publish to GitHub needs a GitHub sign-in — sign in under <b>Settings → GitHub &amp; Backup</b>, or use <b>Export for GitHub</b> and upload the ZIP yourself.</span>";
  } else {
    h += "<label class='text-sm'>Repo name <input class='mono' data-pubrepo='" + kind + ":" + esc(key) + "' value='" + esc(pub.repo || "") + "' style='width:220px' aria-label='Repository name'></label> <button class='act' data-pubgo='" + kind + ":" + esc(key) + "'" + (pub.busy ? " disabled" : "") + ">" + (pub.busy ? "Publishing…" : "Publish") + "</button>";
    h += "<br><span class='note'>Navi does the whole chain: creates the repo if it is new (public — the catalog only finds public repos), sets the topic automatically, uploads the same files the export builds, then creates the tag and publishes the release with the cartridge picture attached. Nothing is left to do on GitHub.</span>";
  }
  if (pub.msg) h += "<br><span class='text-sm t-ok'>" + esc(pub.msg) + (pub.url ? " <a class='ghost' href='" + esc(pub.url) + "' target='_blank' rel='noreferrer'>Open the repo</a>" : "") + "</span>";
  if (pub.err) h += "<br><span class='text-sm t-warn'>" + esc(pub.err) + "</span>";
  return h + "</div>";
}
function readmeEdHtml(ed, kind, key) {
  if (!ed || !ed.open) return "";
  var h = "<div class='mt-8 divider-top pt-8'><b class='text-sm'>README.md</b> <span class='note'>" + (ed.edited ? "your edited version — it ships in the export and the upload alike" : "the generated version") + "</span>";
  if (ed.loading) h += "<br><span class='note'>Loading the README…</span>";
  else if (ed.preview) h += "<div class='md mt-6' style='border:1px solid var(--line);border-radius:6px;padding:10px 12px;max-height:280px;overflow:auto'>" + mdToHtml(ed.text || "") + "</div>";
  else h += "<div class='mded mt-6'><pre aria-hidden='true'>" + highlightMd(ed.text || "") + "\n</pre><textarea data-readmearea='" + kind + ":" + esc(key) + "' spellcheck='false' aria-label='README markdown editor'>" + esc(ed.text || "") + "</textarea></div>";
  h += "<div class='mt-6'><button class='ghost' data-readmepreview='" + kind + ":" + esc(key) + "'>" + (ed.preview ? "Back to editing" : "Preview") + "</button> <button class='act' data-readmesave='" + kind + ":" + esc(key) + "'>Save README</button> <button class='ghost' data-readmerestore='" + kind + ":" + esc(key) + "'>Restore generated README</button> <button class='ghost' data-readmeclose='" + kind + ":" + esc(key) + "'>Close</button>" + (ed.msg ? " <span class='text-sm t-ok'>" + esc(ed.msg) + "</span>" : "") + (ed.err ? " <span class='text-sm t-warn'>" + esc(ed.err) + "</span>" : "") + "</div></div>";
  return h;
}
var ragEdit = null;          // {slug, sourceKey} while RAG Studio edits an existing pack
var ragEditPrefill = null;   // {name, description, icon} consumed by the Studio form in edit mode
// The packs catalog auto-populates like the chips one: when the
// RAG screen opens empty, and from its Search GitHub button.
function loadRagCatalog() {
  if (CONFIG.backend !== "live" || ragCatalogBusy) return;
  ragCatalogBusy = true;
  if (view === "RAG") render();
  fetch("/api/rag/catalog").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) { ragCatalog = j; ragCatalogBusy = false; if (view === "RAG") render(); }).catch(function (e) { ragCatalog = { error: "GitHub search failed: " + e.message, fetchedAt: null, packs: [] }; ragCatalogBusy = false; if (view === "RAG") render(); });
}
function refreshRagPacks(thenRender) {
  if (CONFIG.backend !== "live" || ragPacksFetching) return;
  ragPacksFetching = true;
  fetch("/api/rag/packs").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) {
      ragPacksState = (j && j.packs) || []; ragPacksFetching = false; if (thenRender) render();
    })
    .catch(function () { ragPacksFetching = false; });
}
var studioMade = null;       // {filename} after a successful forge
