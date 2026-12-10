"use strict";
// state.js: The page's shared state: the current view and panes, engine and
// bridge status, the chat route, chats and uploads, and the chip and
// RAG catalogs.

// Build 3 (#210): the app opens to Home \u2014 the fused Wire
// surface. Chat is one click down the rail, as it always was.
var view = "ThreatIntel";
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
var navGroupsOpen = { systems: false, navi: false, apps: false, siem: false, utilities: false };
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
var llama = { status: "stopped", endpoint: "http://localhost:8080", error: null, modelState: "unreachable" };
var engineLive = null; // v0.9.1e: the bridge's compact engine truth from the status poll — presence and chat mode judge her by her engine source, not the local llamafile alone
// v0.9.2e (Live Test Two, Defect 2): has /api/status EVER
// answered on this page load, and the boot driver's state.
// Until the first answer lands, the page is in its designed
// boot state — presence says "waking up", never "model
// disconnected" — because the factory snapshot it booted
// with is not a fact about the seat. statusFailStreak
// counts consecutive failed acquisitions; bridgeUnreachable
// is the NAMED state the boot driver reaches when its
// bounded backoff is spent (it keeps knocking slowly after
// that, so a late bridge still lands without a reload).
var statusSeen = false;
var statusFailStreak = 0;
var bridgeUnreachable = false;
var BOOT_STATUS_DELAYS = [300, 700, 1500, 3000, 6000]; // the boot driver's bounded backoff; past the bound it knocks at twice the last step
var lastGoodView = null; // v0.9.2e: the last view whose pane built whole — render()'s fault-isolation anchor
// Sudo mode (Build 3, #209): NO password lives in this page at
// all. Arming happens in Settings \u2192 System \u2014 a masked prompt
// whose value rides exactly one /api/sudo/arm request into the
// bridge's "sudo -v" and is forgotten by both sides. The page's
// only sudo truth is sudoState, read from /api/status; CONFIG.sudo
// mirrors its enabled flag so chat payloads can ask for elevation.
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
// The chat's route (v0.4.1e, #228): the composer's pill is
// the route control, and the BRIDGE is its one source of
// truth — this page holds only the bridge's last answer for
// the active chat (chatRoute), renders the face from it, and
// asks the bridge to flip. Face, stored state, and the view
// after a reload agree because all three read the same
// answer; a refusal lands in chatRouteMsg ON the pill row and
// the face does not move. (The pre-#228 "This chat only"
// latch kept its state in this page's localStorage and could
// disagree with the road the bridge actually took; that
// latch is retired, and the bridge still honors a meshLocal
// field from an older page caught mid-update.)
var chatRoute = null;        // the bridge's /api/chat/route answer for chatRouteChatId
var chatRouteChatId = null;  // the chat that answer belongs to
var chatRouteMsg = "";       // a flip refusal, in the bridge's words, shown on the pill row
function refreshChatRoute() {
  var cid = activeChatId;
  if (CONFIG.backend !== "live" || cid === null || cid === undefined) return;
  chatRouteChatId = cid;
  fetch("/api/chat/route?chatId=" + encodeURIComponent(cid)).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok && String(activeChatId) === String(cid)) { chatRoute = j; if (view === "Chat") render(); }
  }).catch(function () {});
}
function routeStops() {
  // The stops a flip can land on, in cycle order, computed
  // from the bridge's access table: Local always; Mesh when a
  // paired machine can be borrowed from; one stop per joined
  // federation with a borrowable member. A mode without
  // access is never a stop — it cannot be flipped into.
  var stops = [{ mode: "local" }];
  var avail = (chatRoute && chatRoute.available) || { mesh: false, fedinets: [] };
  if (avail.mesh) stops.push({ mode: "mesh" });
  (avail.fedinets || []).forEach(function (f) { stops.push({ mode: "federation", fedinetId: f.id, name: f.name }); });
  // v0.4.3e (#235): a chat carrying a stored route gains one
  // final stop — Automatic — which hands the chat back to the
  // precedence (the bridge clears the stored route; the face
  // that lands is the automatic face). A chat with nothing
  // stored is already automatic and has no such stop: there
  // is nothing to hand back.
  if (chatRoute && chatRoute.route) stops.push({ mode: "automatic" });
  return stops;
}
function routePillHtml() {
  if (!chatRoute) return "<button type='button' id='chat-route-pill' class='routepill' disabled aria-label='Loading this chat's route from the bridge'>Route…</button>";
  var eff = chatRoute.effective || { mode: "local" };
  var stored = chatRoute.route || null;
  var avail = chatRoute.available || { mesh: false, fedinets: [] };
  // v0.4.2e (#231): an effective route the bridge computed
  // from the automatic precedence (nothing stored) is marked
  // as what it is — an "Auto · " prefix and a dashed border —
  // so an automatic face can never be mistaken for a route
  // the operator chose, nor a chosen face for the default.
  // The bridge's answer carries the distinction ("automatic");
  // the face only renders it.
  var auto = !!chatRoute.automatic;
  // v0.9.2e: engine-governed — the bridge's answer says the
  // seat's engine source (Local/None) governs this chat's
  // sends, so the effective face is Local even with another
  // route stored. The label names the governor, so the face
  // never reads as the stored route's betrayal.
  var governed = chatRoute.engineGoverned || null;
  var cls = "routepill", face = "", label = "";
  if (auto) cls += " routepill-auto";
  // v0.4.3e (#236): the faces are one word — Local / Mesh /
  // FediNet — so the pill fits the composer line on a phone
  // instead of taking a row of its own. The long forms live
  // in the descriptive label, which is also where a
  // federation's NAME now rides (the green face no longer
  // carries it): with several fedinets joined, the label is
  // what tells them apart. The automatic mark is unchanged:
  // an "Auto · " prefix and the dashed border.
  if (eff.mode === "mesh") {
    if (stored && stored.mode === "mesh" && !avail.mesh) {
      face = "Mesh Unavailable"; cls += " routepill-na";
      label = "This chat's route is the Mesh, but no paired machine can be borrowed from right now — replies answer locally until one can. Press to choose another route.";
    } else if (auto) {
      face = "Auto · Mesh"; cls += " routepill-mesh";
      label = "Automatic route: Mesh — no federation road is available, so the automatic precedence (federation, then Mesh, then local) puts this chat on the pairwise Mesh. Press to choose a route yourself.";
    } else {
      face = "Mesh"; cls += " routepill-mesh";
      label = "Route: Mesh — this chat's model work borrows over the pairwise Mesh. Press to change the route; the cycle's last stop, Automatic, hands the chat back to the automatic precedence.";
    }
  } else if (eff.mode === "federation") {
    var fed = null;
    (avail.fedinets || []).forEach(function (f) { if (f.id === eff.fedinetId) fed = f; });
    if (fed) {
      face = (auto ? "Auto · " : "") + "FediNet"; cls += " routepill-fed";
      label = auto
        ? "Automatic route: FediNet — " + fed.name + " — the automatic precedence (federation, then Mesh, then local) puts this chat on that federation while a member can be borrowed from. Press to choose a route yourself."
        : "Route: FediNet — " + fed.name + " — this chat's model work borrows through that federation. Press to change the route; the cycle's last stop, Automatic, hands the chat back to the automatic precedence.";
    } else {
      face = "FediNet Unavailable"; cls += " routepill-na";
      label = "This chat's federation route is not available right now — replies answer locally. Press to choose another route.";
    }
  } else if (auto) {
    face = "Auto · Local";
    label = "Automatic route: Local — no federation or Mesh road is available, so the automatic precedence (federation, then Mesh, then local) answers on this machine. Press to choose a route yourself.";
  } else {
    face = "Local";
    label = governed
      ? "Route: Local — this seat's engine source is " + (governed === "none" ? "None" : "Local") + ", so sends resolve on this machine whatever route is stored for this chat. The stored route is untouched and rules again when the engine source changes (Settings \u2192 Engine). Press to change the stored route."
      : "Route: Local — this chat's model work runs on this machine. Press to change the route; the cycle's last stop, Automatic, hands the chat back to the automatic precedence.";
  }
  var h = "<button type='button' id='chat-route-pill' class='" + cls + "' aria-label='" + esc(label) + "' title='" + esc(label) + "'>" + esc(face) + "</button>";
  if (chatRouteMsg) h += "<span class='route-msg' role='status'>" + esc(chatRouteMsg) + "</span>";
  return h;
}
function cycleChatRoute() {
  if (!chatRoute) return;
  var stops = routeStops();
  var eff = chatRoute.effective || { mode: "local" };
  var idx = -1;
  for (var i = 0; i < stops.length; i++) {
    if (stops[i].mode === eff.mode && (eff.mode !== "federation" || stops[i].fedinetId === eff.fedinetId)) { idx = i; break; }
  }
  var next = stops[(idx + 1) % stops.length];
  if (!next) return;
  if (next.mode === eff.mode && next.fedinetId === eff.fedinetId) return;
  chatRouteMsg = "";
  fetch("/api/chat/route", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: activeChatId, route: next }) }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) {
      chatRoute = j; chatRouteChatId = activeChatId;
      // v0.4.3e (#235): the return to automatic is NAMED on
      // the pill row, the way a refusal is — the operator
      // sees the hand-back land, not just a face change.
      if (next.mode === "automatic") chatRouteMsg = "Handed back to Automatic — no route is stored for this chat; the precedence (federation, then Mesh, then local) routes it again.";
      // v0.9.2e: a flip that lands while the engine source
      // governs is NAMED on the pill row — the route stored,
      // the face honestly unmoved, the reason on the same
      // card. Never a silent snap-back.
      else if (j.engineGoverned) chatRouteMsg = "Stored — but this seat's engine source is " + (j.engineGoverned === "none" ? "None" : "Local") + ", so sends stay on this machine until the source changes in Settings \u2192 Engine.";
    }
    else chatRouteMsg = (j && j.error) || "The bridge refused that route — the route is unchanged.";
    render();
  }).catch(function () { chatRouteMsg = "The bridge did not answer — the route is unchanged."; render(); });
}
var meshBorrowNoticed = false;  // the first-borrow notice fires once per page session
var meshPrivacyAcked = false;   // the first-enable borrowing privacy copy, seen and saved past
try { meshPrivacyAcked = localStorage.getItem("navi.meshPrivacyAck") === "1"; } catch (e) {}
// Her voice: the last /api/voice answer (settings + engine
// availability), the live call as this page drives it (turns mirror
// the bridge's record), and the push-to-talk recorder. In mock mode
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
var mediaRecorder = null;
var mediaChunks = [];
var mediaStream = null;
var pttBridge = false;       // v0.9.6e: in the standalone window the BRIDGE holds the mic (bridge-side recording in flight) — WebKitGTK's MediaRecorder hands this page zero-byte recordings from a live stream, so the shell road never constructs one
var pttShell = false;        // v0.10.0e: in the Python shell the SHELL holds the mic (shell-side recording in flight) — the shell's own recorder helper captures, the bridge only transcribes
var pttTarget = null;        // "call" — where a recording goes (the composer's own mic retired in v0.6.20e, #364; the call's Push to talk is the one voice door)
var speakQueue = [];
var speakPlaying = false;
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
var updater = { state: "idle", channel: (typeof CONFIG !== "undefined" && CONFIG.updaterChannel) || "stable", latest: "", releaseName: "", releaseUrl: "", publishedAt: "", prerelease: false, buildSeq: null, currentBuildSeq: SHIPPED_BUILD_SEQ, bgTag: "", assetName: "", assetSize: 0, notes: "", notesSource: "", currentRelease: null, error: "", stageError: "", stagedDir: "", command: "", step: "", fromLabel: "", toLabel: "", applyError: "", tailFailure: "", pollTimer: null, diagnoseCommand: "", rollbackPoint: null, rollbackOffer: "", managedBy: "", handoffNote: "", handoffCommand: "" };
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
  var h = "<div style='margin-top:8px;border-top:1px solid var(--border);padding-top:8px'>";
  if (!githubState || !githubState.signedIn) {
    h += "<span style='font-size:12px'>Publish to GitHub needs a GitHub sign-in — sign in under <b>Settings → GitHub &amp; Backup</b>, or use <b>Export for GitHub</b> and upload the ZIP yourself.</span>";
  } else {
    h += "<label style='font-size:12px'>Repo name <input class='mono' data-pubrepo='" + kind + ":" + esc(key) + "' value='" + esc(pub.repo || "") + "' style='width:220px' aria-label='Repository name'></label> <button class='act' data-pubgo='" + kind + ":" + esc(key) + "'" + (pub.busy ? " disabled" : "") + ">" + (pub.busy ? "Publishing…" : "Publish") + "</button>";
    h += "<br><span style='color:var(--dim);font-size:12px'>Navi does the whole chain: creates the repo if it is new (public — the catalog only finds public repos), sets the topic automatically, uploads the same files the export builds, then creates the tag and publishes the release with the cartridge picture attached. Nothing is left to do on GitHub.</span>";
  }
  if (pub.msg) h += "<br><span style='font-size:12px;color:#34d399'>" + esc(pub.msg) + (pub.url ? " <a class='ghost' href='" + esc(pub.url) + "' target='_blank' rel='noreferrer'>Open the repo</a>" : "") + "</span>";
  if (pub.err) h += "<br><span style='font-size:12px;color:var(--am)'>" + esc(pub.err) + "</span>";
  return h + "</div>";
}
function readmeEdHtml(ed, kind, key) {
  if (!ed || !ed.open) return "";
  var h = "<div style='margin-top:8px;border-top:1px solid var(--border);padding-top:8px'><b style='font-size:12px'>README.md</b> <span style='color:var(--dim);font-size:12px'>" + (ed.edited ? "your edited version — it ships in the export and the upload alike" : "the generated version") + "</span>";
  if (ed.loading) h += "<br><span style='color:var(--dim);font-size:12px'>Loading the README…</span>";
  else if (ed.preview) h += "<div class='md flip-scroll' data-readmepress='" + kind + ":" + esc(key) + "' title='Press inside the text to edit' style='border:1px solid var(--line);border-radius:6px;padding:10px 12px;max-height:280px;overflow:auto;margin-top:6px;cursor:text'>" + mdToHtml(ed.text || "") + "</div>";
  else h += "<div class='mded' style='margin-top:6px'><pre aria-hidden='true'>" + highlightMd(ed.text || "") + "\n</pre><textarea data-readmearea='" + kind + ":" + esc(key) + "' spellcheck='false' aria-label='README markdown editor'>" + esc(ed.text || "") + "</textarea></div>";
  h += "<div style='margin-top:6px'><button class='act' data-readmesave='" + kind + ":" + esc(key) + "'>Save README</button> <button class='ghost' data-readmerestore='" + kind + ":" + esc(key) + "'>Restore generated README</button> <button class='ghost' data-readmeclose='" + kind + ":" + esc(key) + "'>Close</button>" + (ed.msg ? " <span style='font-size:12px;color:#34d399'>" + esc(ed.msg) + "</span>" : "") + (ed.err ? " <span style='font-size:12px;color:var(--am)'>" + esc(ed.err) + "</span>" : "") + "</div></div>";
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
