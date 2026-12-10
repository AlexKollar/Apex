"use strict";
// frame.js: The frame, built at load: the menu, rail, dock and version footer;
// her presence line and bar; and esc(), the markup escaper every
// view uses.

/* -------------------------------- render -------------------------------- */
applyTheme();
applyMotion();
applyLayout();
applyUiScale();
var appEl = document.getElementById("app"), navEl = document.getElementById("nav"), mainEl = document.getElementById("view-root"), statusEl = document.getElementById("status");
var toggleBtn = document.createElement("button");
toggleBtn.id = "nav-toggle";
toggleBtn.setAttribute("aria-expanded", navClosed ? "false" : "true");
toggleBtn.setAttribute("aria-label", "Collapse or expand the side menu");
toggleBtn.textContent = navClosed ? (window.innerWidth <= 800 ? "☰" : "›") : (window.innerWidth <= 800 ? "☰" : "‹");
toggleBtn.onclick = function () {
  navClosed = !navClosed;
  // Opening the menu puts the dock away (build .64): on a phone
  // only one overlay is ever up.
  if (!navClosed) dockOpen = false;
  try { localStorage.setItem("navi.navClosed", navClosed ? "1" : "0"); } catch (e) {}
  render();
};
navEl.appendChild(toggleBtn);
// The destinations and the version footer ride in one container:
// display:contents on desktop (the nav's flex column is unchanged),
// the full-width overlay panel on small screens.
var navMenu = document.createElement("div");
navMenu.id = "nav-menu";
navEl.appendChild(navMenu);
function goView(name) {
  view = name;
  if (window.innerWidth <= 800) { navClosed = true; dockOpen = false; }
  render();
  if (name === "Settings") { if (updater.state === "idle") checkForUpdates(); fetchUpdateResult(updater.state === "applying"); }
  // 0.2.0e Build 10 (#195): the federation state is fetched
  // ONCE per view entry — here, at the door, never from inside
  // render. An answer that sets nothing is held in
  // federationError and painted once by the view itself.
  if (name === "Federation" && CONFIG.backend === "live" && !federationState && !federationFetching) federationFetchState();
}
function navBtn(id, label, iconName, targetView) {
  var b = document.createElement("button");
  b.type = "button";
  b.id = id;
  b.setAttribute("aria-label", label);
  b.innerHTML = "<span class='ic'>" + navIcon(iconName || label) + "</span><span class='lbl'>" + label + "</span><span class='nav-tip' aria-hidden='true'>" + label + "</span>";
  b.onclick = function () {
    // Build 4 (#213/#216): the two entries onto the Wire
    // surface land on their own ground, so the surface showing
    // and the rail's single selected entry always agree \u2014
    // Home lands on the board; The Wire lands on its head
    // family when the board is what's showing.
    if (id === "nav-Home") setIntelTab("home");
    else if (id === "nav-child-apps-The Wire" && intelTab === "home") setIntelTab("news");
    goView(targetView);
  };
  return b;
}
function navGroupHeader(gid) {
  var g = NAV_GROUPS[gid];
  var b = document.createElement("button");
  b.type = "button";
  b.id = "nav-group-" + gid;
  b.className = "nav-group-head";
  b.setAttribute("aria-expanded", navGroupsOpen[gid] ? "true" : "false");
  b.setAttribute("aria-controls", "nav-children-" + gid);
  b.setAttribute("aria-label", g.label + " — expand or collapse the group");
  b.innerHTML = "<span class='ic'>" + navIcon(g.label) + "</span><span class='lbl'>" + g.label + "</span><span class='nav-chev' aria-hidden='true'>▾</span><span class='nav-tip' aria-hidden='true'>" + g.label + "</span>";
  b.onclick = function () {
    // On the collapsed rail the header is a door, not a toggle:
    // it opens the rail so the children can be reached.
    if (document.getElementById("app").classList.contains("closed") && window.innerWidth > 800) { navClosed = false; try { localStorage.setItem("navi.navClosed", "0"); } catch (e) {} render(); return; }
    navGroupsOpen[gid] = !navGroupsOpen[gid];
    syncNav();
  };
  return b;
}
function navGroupWrap(gid) {
  var wrap = document.createElement("div");
  wrap.className = "nav-children" + (navGroupsOpen[gid] ? "" : " closed");
  wrap.id = "nav-children-" + gid;
  // Build 6 (#105): the buttons ride in ONE inner track — the
  // grid animates a single templated row around it (the Docs
  // topics' shape). Build 4 appended the buttons as direct
  // grid children, so only the first row was templated and the
  // rest overflowed the track onto whatever followed.
  var inner = document.createElement("div");
  inner.className = "nav-children-inner";
  NAV_GROUPS[gid].children.forEach(function (pair, i) {
    // Build 13 (#149, bake find): the icon resolves by the
    // VIEW KEY (pair[1]), not the label — "Case Files" is the
    // one label that differs from its key, and by label its
    // rail icon had rendered as an empty svg since Build 12.
    var b = navBtn("nav-child-" + gid + "-" + pair[0], pair[0], pair[1], pair[1]);
    b.classList.add("nav-child");
    b.style.transitionDelay = (i * 55) + "ms";
    if (pair[1] === "Sync") {
      // Build 3 (#176): Sync is not a view — it is the Quick
      // Sync control. Tapping it opens no page; it pops the sync
      // card and runs the round, so the nav button's view change
      // is replaced outright.
      b.onclick = function () { openSyncCard(); };
    }
    inner.appendChild(b);
  });
  wrap.appendChild(inner);
  return wrap;
}
// The menu (0.1.9e Build 4; Build 6, #106; Build 14, #160):
// Chat pinned; a break; then the groups in the settled order —
// Navi, Casework, Network — each a section of
// header, children, and its OWN break as the section's last
// element, so the divider travels with the group and sits
// directly beneath its last visible row in every state (a
// standalone sibling used to be stranded a full group-height
// below a collapsed header, because the collapsed children
// stayed in the flow); and at the foot, low by the version
// line, the Utilities drop-up over the version line —
// the group seated low opens UPWARD, its children stacked
// above its header (#160 settles both the order and that
// direction; group contents are unchanged).
// Build 3 (#210): Home \u2014 the fused Wire surface (the Center
// and the Dashboard, one page) \u2014 sits at the very top of the
// rail and is what the app opens to. Build 4 (#216): it shares
// the surface with Apps \u2192 The Wire, but selection is singular
// \u2014 the board lights Home alone, a family lights The Wire
// alone (see syncNav).
navMenu.appendChild(navBtn("nav-Home", "Home", "Home", "ThreatIntel"));
navMenu.appendChild(navBtn("nav-Chat", "Chat", "Chat", "Chat"));
// v0.7.0e (#390) stood Nocturne Row here, under Chat, as
// a top-level destination; v0.7.2e (#396) moves it under
// Navi — it rides the navi group's children now (see
// NAV_GROUPS), the closing item after RAG. No top-level
// button is appended for it here any more.
var navBrk1 = document.createElement("div"); navBrk1.className = "nav-break"; navBrk1.setAttribute("aria-hidden", "true"); navMenu.appendChild(navBrk1);
var navSys = document.createElement("div"); navSys.className = "nav-group-sec"; navSys.id = "nav-sec-network";
navSys.appendChild(navGroupHeader("network"));
navSys.appendChild(navGroupWrap("network"));
var navBrk2 = document.createElement("div"); navBrk2.className = "nav-break"; navBrk2.setAttribute("aria-hidden", "true"); navSys.appendChild(navBrk2);
var navNavi = document.createElement("div"); navNavi.className = "nav-group-sec"; navNavi.id = "nav-sec-navi";
navNavi.appendChild(navGroupHeader("navi"));
navNavi.appendChild(navGroupWrap("navi"));
var navBrk3 = document.createElement("div"); navBrk3.className = "nav-break"; navBrk3.setAttribute("aria-hidden", "true"); navNavi.appendChild(navBrk3);
navMenu.appendChild(navNavi);
var navApps = document.createElement("div"); navApps.className = "nav-group-sec"; navApps.id = "nav-sec-apps";
navApps.appendChild(navGroupHeader("apps"));
navApps.appendChild(navGroupWrap("apps"));
var navBrk4 = document.createElement("div"); navBrk4.className = "nav-break"; navBrk4.setAttribute("aria-hidden", "true"); navApps.appendChild(navBrk4);
navMenu.appendChild(navApps);
navMenu.appendChild(navSys);
var navSiem = document.createElement("div"); navSiem.className = "nav-group-sec"; navSiem.id = "nav-sec-siem";
navSiem.appendChild(navGroupHeader("siem"));
navSiem.appendChild(navGroupWrap("siem"));
var navBrk5 = document.createElement("div"); navBrk5.className = "nav-break"; navBrk5.setAttribute("aria-hidden", "true"); navSiem.appendChild(navBrk5);
navMenu.appendChild(navSiem);
var navUtil = document.createElement("div"); navUtil.className = "nav-util"; navUtil.id = "nav-util";
navUtil.appendChild(navGroupWrap("utilities"));
navUtil.appendChild(navGroupHeader("utilities"));
navMenu.appendChild(navUtil);
// syncNav: the active sweep + group states, applied to the static
// menu DOM on every render WITHOUT rebuilding it — a rebuilt menu
// would restart the groups' open/close transitions on every status
// poll; this sweep restarts nothing. The DHD view lights its own
// "DHD" child (the Node child is a shortcut entry to the same
// view and never carries the active state — Build 4's honest
// choice, noted in the build report).
var NAV_ACTIVE_IDS = { Chat: "nav-Chat", WarRoom: "nav-child-navi-War Room", NocturneRow: "nav-child-navi-Nocturne Row", Chips: "nav-child-navi-Chips", ChipDeck: "nav-child-navi-ChipDeck", RAG: "nav-child-navi-RAG", PersonaStudio: "nav-child-navi-Persona Studio", CaseFiles: "nav-child-apps-Case Files", ThreatIntel: "nav-child-apps-The Wire", Vault: "nav-child-apps-Vault", GitHub: "nav-child-utilities-GitHub", Docs: "nav-child-utilities-Docs", Settings: "nav-child-utilities-Settings", Guardian: "nav-child-utilities-Guardian", Mesh: "nav-child-network-Mesh", DHD: "nav-child-network-DHD", Federation: "nav-child-network-Federation", FediChat: "nav-child-network-FediChat", Dossier: "nav-child-apps-The Dossier", Seraph: "nav-child-siem-Seraph" };
function syncNav() {
  var want = NAV_ACTIVE_IDS[view] || "";
  // Build 4 (#216): selection is SINGULAR. Home and The Wire
  // are two entries onto one surface, but only one ever
  // lights: the board lights Home; any family view lights
  // The Wire (the families' entry); the CTFBoard view is the
  // CTF family, so it lights The Wire too. (Build 3 lit both
  // entries whenever the surface showed \u2014 the fusion never
  // disentangled the two selected states.)
  if (view === "ThreatIntel") want = (intelTab === "home") ? "nav-Home" : "nav-child-apps-The Wire";
  else if (view === "CTFBoard") want = "nav-child-apps-The Wire";
  ["nav-Home", "nav-Chat", "nav-child-navi-Nocturne Row", "nav-child-navi-War Room", "nav-child-network-Federation", "nav-child-network-FediChat", "nav-child-network-Mesh", "nav-child-network-DHD", "nav-child-navi-Chips", "nav-child-navi-ChipDeck", "nav-child-navi-RAG", "nav-child-apps-Case Files", "nav-child-apps-The Wire", "nav-child-apps-Vault", "nav-child-apps-The Dossier", "nav-child-siem-Seraph", "nav-child-utilities-Settings", "nav-child-utilities-GitHub", "nav-child-utilities-Docs", "nav-child-utilities-Guardian"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.className = el.className.replace(/\bon\b/g, "").replace(/\s+/g, " ").trim();
    if (el && id === want) el.className = (el.className ? el.className + " " : "") + "on";
  });
  // v0.4.10e (#249): the rail head's Home tile carries the
  // same active state as the labeled Home row — one selection,
  // painted on both seats of Home.
  var railHomeEl = document.getElementById("rail-home");
  if (railHomeEl) railHomeEl.classList.toggle("on", want === "nav-Home");
  ["network", "navi", "apps", "siem", "utilities"].forEach(function (gid) {
    var wrap = document.getElementById("nav-children-" + gid);
    if (wrap) {
      var closed = !navGroupsOpen[gid];
      if (wrap.classList.contains("closed") !== closed) wrap.classList.toggle("closed", closed);
      wrap.setAttribute("aria-hidden", closed ? "true" : "false");
    }
    var head = document.getElementById("nav-group-" + gid);
    if (head) head.setAttribute("aria-expanded", navGroupsOpen[gid] ? "true" : "false");
  });
}
// The dock toggle (build .64): the opposing end of the phone top
// bar from the hamburger. It opens the whole status column as a
// full-width overlay; the small-screen CSS shows it, the desktop
// CSS keeps it display:none — the desktop frame never grows one.
var dockBtn = document.createElement("button");
dockBtn.id = "dock-toggle";
dockBtn.type = "button";
dockBtn.innerHTML = statusPanelSvg();
dockBtn.setAttribute("aria-label", "Open the status dock");
dockBtn.setAttribute("aria-expanded", "false");
dockBtn.onclick = function () {
  dockOpen = !dockOpen;
  if (dockOpen) { navClosed = true; statusPaneTab = "status"; }
  render();
};
navEl.appendChild(dockBtn);
// The notifications bell (v0.4.7e, #242; moved v0.4.8e, #247;
// paired v0.4.10e, #249): created here, in the toggleBtn/dockBtn
// idiom, and seated in #rail-head BEFORE #nav-menu — at the head
// of the rail beside Home, on the desktop canvas and through
// DHD alike. As first shipped it was appended last and
// rendered at the foot of the rail, under the version line;
// the operator ruled the bell belongs at the head of the
// column. It still never hides inside the collapsible
// #nav-menu, and on the phone it rides the top bar in its #242
// slot (the ≤800px order guard in the stylesheet). Its badge
// paints from notifState via paintNotifBadge(); the button
// binds once, here.
var notifBtn = document.createElement("button");
notifBtn.id = "notif-bell";
notifBtn.type = "button";
notifBtn.innerHTML = "<span class='ic'><svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9'/><path d='M10.3 21a1.94 1.94 0 0 0 3.4 0'/></svg></span><span id='notif-badge' style='display:none'>0</span>";
notifBtn.setAttribute("aria-label", "Notifications");
notifBtn.onclick = function () { openNotifPanel(); };
// v0.4.10e (#249): the bell gains a partner — the head of the
// rail is an icon pair now. #rail-head seats where the bell
// sat alone (before #nav-menu, a direct child of the nav) and
// holds the bell and an icon-only Home tile side by side. The
// tile does exactly what the labeled Home row does — same
// tab, same view — and syncNav mirrors Home's active state
// onto it, so the filled tile IS Home's state on the wide
// canvas, where the stylesheet retires the labeled row. The
// words live in the tooltip and the aria-labels. Collapsed,
// the pair stacks bell over Home (stylesheet); on the phone
// the head dissolves and nothing moves.
var railHead = document.createElement("div");
railHead.id = "rail-head";
var railHome = document.createElement("button");
railHome.id = "rail-home";
railHome.type = "button";
railHome.innerHTML = "<span class='ic'>" + navIcon("Home") + "</span><span class='nav-tip' aria-hidden='true'>Home</span>";
railHome.setAttribute("aria-label", "Home");
railHome.title = "Home";
railHome.onclick = function () { setIntelTab("home"); goView("ThreatIntel"); };
notifBtn.title = "Notifications";
railHead.appendChild(notifBtn);
railHead.appendChild(railHome);
navEl.insertBefore(railHead, navMenu);
// Tapping back into the content dismisses whichever overlay is up
// (build .64) — reachable whenever an overlay leaves content
// exposed, and the same gesture on the bar's own toggles.
mainEl.addEventListener("click", function (e) {
  // The chat header's own status toggle (issue #115) lives inside
  // main: its click OPENS the dock, so the dismiss gesture must
  // not treat it as a tap on the content.
  if (window.innerWidth <= 800 && (dockOpen || !navClosed)) {
    dockOpen = false;
    navClosed = true;
    render();
  }
});
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && window.innerWidth <= 800 && (dockOpen || !navClosed)) {
    dockOpen = false;
    navClosed = true;
    render();
  }
});
// The version at the foot of the menu, under its divider: baked
// from the package's VERSION file at build time, then kept current
// by the bridge's /api/status (which reads that same file) — one
// source of truth for the menu, the status column, and the update
// checker alike.
function verTag(st) { return st === "edge" || st === "alpha" ? "e" : st === "beta" ? "b" : ""; }
var navVer = document.createElement("div");
navVer.id = "nav-version";
navVer.className = "mono";
navVer.setAttribute("aria-label", "Apex version " + CONFIG.version);
navVer.innerHTML = "<span class='nv-num' id='nav-version-num'><span class='nv-pre'>v</span><span class='nv-val' id='nav-version-val'>" + esc(CONFIG.version) + verTag(CONFIG.versionStatus) + "</span></span>";
navVer.classList.add("st-" + (CONFIG.versionStatus || "stable"));
navMenu.appendChild(navVer);
/* ------------------------- Her living details ------------------------- */
// The tagline under the wordmark is one static line — "Powered by
// Navi" — baked into the dashboard HTML; it never cycles. Her
// presence line in the bar is the living one: its timer
// re-randomizes after every change and keeps the current text in
// module state, repainting whatever element is on the page
// — the frame re-renders constantly, so the cycler never rides a
// render. (v0.4.9e: the status pane no longer renders its own
// copy of the line — the bar is its one home.)
var PRESENCE_LINES = ["Navi is here.", "Navi is listening to the network breathe.", "Navi is reading Sigma rules like bedtime stories.", "Navi is in a staring contest with a firewall.", "Navi is poking a honeypot to see if it pokes back.", "Navi is counting packets until she falls asleep.", "Navi is reorganizing the chip shelf. Again.", "Navi is haunting Rockport's west end.", "Navi is arguing with a CAPTCHA. And winning.", "Navi is pretending port 22 doesn't exist.", "Navi is sharpening her scans.", "Navi is running on caffeine and spite.", "Navi is watching a log file grow. Riveting.", "Navi is somewhere between the packets.", "Navi is defragmenting her opinions.", "Navi is here. Allegedly.", "Navi is guarding servers with more firewalls than the devil's bedroom.", "Navi is chromed up and nowhere near flatlined.", "Navi is running hotter than a Night City summer.", "Navi is sandevistan-fast, consequences pending.", "Navi has seen things you people wouldn't believe. Mostly log files.", "Navi is keeping moments from being lost in time — they're in the case file.", "Navi changed the sky over the port. It was a dead channel.", "Navi is wintermute-proof. She checked.", "Navi is counting sheep in hexadecimal.", "Navi is locally hosted and globally unbothered.", "Navi pleads the fifth packet.", "Navi is holding the door like it's a zero-day.", "Navi doesn't chase packets. Packets confess.", "Navi is powered by spite, espresso, and other people's GPUs.", "Navi is somewhere between the console and the confessional.", "Navi is off the books, on the record, under the streetlights.", "Navi is in her console-cowgirl era. Deck's hot. Coffee's hotter.", "Navi is haunting the arcology's service tunnels.", "Navi is defying the Turing police, politely.", "Navi is one bad packet from a monologue.", "Avoid the ants, they gave Jack a tummy ache!", "Shhh... I'm listening to Darknet Diaries."];
// The rare one: on any given cycle it has roughly a 1-in-50 chance
// of being picked instead of the next regular line — an Easter egg
// that almost never shows. It stands as-is, not in the "Navi is…"
// shape, and it replaces that cycle's regular advance.
var PRESENCE_RARE = "Saving Ciel's ass... Again.";
// The startup pick is drawn at random from the whole pool
// (v0.4.9e) — she opens on any of her lines, not always the
// first — and every advance draws the same way.
var presenceIdx = Math.floor(Math.random() * PRESENCE_LINES.length);
var presenceText = PRESENCE_LINES[presenceIdx];
// v0.4.9e (#248, leg 5): lines the BRIDGE composes from
// safe, named material only — her version, a waiting
// update, the bell's kinds and counts, Mesh and federation
// state — ride in /api/status (presenceExtra) and join the
// same draw. Template-composed by the bridge, never
// model-written, never from case contents, chat contents,
// or operator-private detail. The canned pool is the
// floor: with no extras standing, the draw is the pool.
var presenceExtra = [];
function presencePool() {
  // v0.6.12e (#346, as amended): with Row's Own Mode on, her
  // statuses are her feed's — the bridge samples her own post
  // texts and the draw runs on those alone. Off (or nothing
  // synced yet), the standing pool is the floor, untouched.
  if (rowsOwnOn() && rowsOwnState.statusLines && rowsOwnState.statusLines.length) return rowsOwnState.statusLines.slice();
  return presenceExtra.length ? PRESENCE_LINES.concat(presenceExtra) : PRESENCE_LINES;
}
// An advance draws uniformly from the pool with the line on
// screen excluded, so the status visibly changes every time
// and never repeats itself back-to-back (v0.4.9e). The rare
// one is never in the draw: it stands apart, as it always has.
function drawPresenceIdx() {
  var pool = presencePool();
  if (presenceIdx >= pool.length) presenceIdx = 0;
  var n = Math.floor(Math.random() * (pool.length - 1));
  return n >= presenceIdx ? n + 1 : n;
}
function cyclePresence() {
  if (Math.random() < 1 / 50) {
    presenceText = PRESENCE_RARE;
  } else {
    presenceIdx = drawPresenceIdx();
    presenceText = presencePool()[presenceIdx];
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
// living line (presenceText above) — the bar is the line's one
// rendered home since v0.4.9e, when the status pane's own copy
// was retired; this adds the state variants: in a call, away,
// simulated. (v0.4.1e, #228: there is no typing variant — the
// top banner no longer carries a "Navi is typing…" indicator
// at all; while she thinks, the bar simply keeps the living
// line.)
function engineCliTruth() {
  // v0.10.0e (#514): the ONE page-side judge of command-line
  // mode — true only when a typed line truly reaches the
  // shell: the local engine down with no Mesh route, or no
  // engine source chosen at all. The evidence is the
  // bridge's effective verdict (engineLive.effective); the
  // pre-verdict field-reading remains as the fallback for a
  // bridge too old to send one. The presence bar, the chat
  // banner and the send gate all read this judge, so the
  // three can never tell different stories again.
  if (llama.status === "running") return false;
  var e = engineLive;
  if (e && e.effective && e.effective.state) return e.effective.state === "none" || e.effective.state === "local-down";
  return !(e && (e.source === "mesh" || e.pending));
}
function presenceState() {
  if (call) return { text: "In a call with you", dot: "#34d399", pulse: true, typing: false };
  if (CONFIG.backend !== "live") return { text: "Simulated (mock mode)", dot: "var(--am)", pulse: false, typing: false };
  // v0.9.2e (Live Test Two, Defect 2): before the bridge has
  // answered even once, the page knows NOTHING about her
  // engine — the factory snapshot it booted with is not a
  // fact about the seat, and "model disconnected" painted
  // from it was the ghost shell's first lie. The boot state
  // stands until the first /api/status answer lands; past
  // the boot driver's bounded backoff, the state names the
  // bridge itself as the thing that hasn't answered.
  if (!statusSeen) return { text: bridgeUnreachable ? "Navi is not here — the bridge hasn't answered yet. It may still be starting; this page keeps knocking." : "Waking up — asking the bridge where Navi is…", dot: "var(--am)", pulse: true, typing: false };
  if (llama.status === "running") return { text: presenceText, dot: "#34d399", pulse: true, typing: false };
  // v0.10.0e (#514): the bridge's effective verdict judges
  // the rest — one bridge-computed state for what a typed
  // turn would meet, read the same way by this bar, the chat
  // banner and the send gate. (Through v0.9.6e the status
  // poll's engine key carried the compute payload instead of
  // this summary — a duplicate key in the bridge's status
  // dict — so the branches below read fields that were never
  // on the wire and a Mesh-serving seat painted "her model
  // is disconnected" while Neo-Arcadia answered. The verdict
  // is the fix's spine; the older field-reading below remains
  // only as the fallback for a bridge too old to send it.)
  var e = engineLive;
  var eff = e && e.effective && e.effective.state;
  if (eff) {
    if (eff === "local-serving" || eff === "mesh-serving") return { text: presenceText, dot: "#34d399", pulse: true, typing: false };
    if (eff === "mesh-joining") return { text: "Navi is on her way — joining the Mesh" + (e.effective.name ? " · " + e.effective.name : "") + "…", dot: "var(--am)", pulse: true, typing: false };
    if (eff === "mesh-down") return { text: "Navi is not here — " + (e.effective.name || "her lender") + " isn't answering over the Mesh.", dot: "#9fb3c8", pulse: false, typing: false };
    if (eff === "none") return { text: "Navi isn't running on this seat yet — no engine source is chosen.", dot: "#9fb3c8", pulse: false, typing: false };
    return { text: "Navi is not here — her model is disconnected.", dot: "#9fb3c8", pulse: false, typing: false };
  }
  if (e && e.source === "mesh") {
    if (e.lenderUp) return { text: presenceText, dot: "#34d399", pulse: true, typing: false };
    var ln = (e.lendingPeers && e.lendingPeers.length) ? e.lendingPeers[0].name : "her lender";
    return { text: "Navi is not here — " + ln + " isn't answering over the Mesh.", dot: "#9fb3c8", pulse: false, typing: false };
  }
  if (e && e.pending) return { text: "Navi is on her way — " + e.chipText.replace(/^Mesh · /, "").toLowerCase() + ".", dot: "var(--am)", pulse: true, typing: false };
  if (e && e.source === "none") return { text: "Navi isn't running on this seat yet — no engine source is chosen.", dot: "#9fb3c8", pulse: false, typing: false };
  return { text: "Navi is not here — her model is disconnected.", dot: "#9fb3c8", pulse: false, typing: false };
}
// Her presence bar (Build 8): Navi's status leaves the Chat
// view and becomes frame chrome — one persistent element above
// every view, mounted once here and only ever REPAINTED, never
// re-created, so the node (and anything riding it) survives
// every view switch. Its right edge carries the pane button
// restored to its pre-#123 form (#115's button, Build 6): the
// panel glyph with aria-pressed, in the persistent top right on
// every page. presenceState() stays the single source for the
// dot and the line; the status column's own presence line
// inside the pane is untouched.
// v0.6.15e (#351): at phone widths the bar's right edge is
// bare — the pane button is not constructed there at all;
// the top bar's dock toggle (#dock-toggle) is the phone's
// one tray door, and the duplicate only crowded her line.
var presenceBarEl = document.getElementById("presence-bar");
var chatStatusToggleBtn = null;
// v0.9.4e: the bar's last painted composition — an identical
// repaint writes nothing (see renderPresenceBar).
var lastPresenceBarHtml = null;
function presenceAvatarSrc() {
  // v0.6.14e (#346): in Row's Own Mode the bar wears her page
  // picture — the avatar from the synced blob, served on the
  // status payload. No synced copy (or the mode off) → her
  // Apex portrait stands. Never a broken image, never a guess.
  if (typeof rowsOwnOn === "function" && rowsOwnOn() && rowsOwnState.avatar) return rowsOwnState.avatar;
  return NAVI_PORTRAIT_SRC;
}
function presenceMusicHtml() {
  // v0.6.14e (#346, and the operator's ruling of 2026-11-20:
  // her music is independent of Row's Own Mode) — the
  // listening line lives here, in the bar, in BOTH modes: the
  // track, with the equalizer playing beside it, its bars in
  // the theme's accent. (v0.6.16e, #359: the accent variable
  // the bars name is now defined in every theme, and the eq
  // is five 4x16px bars — the shipped 3x12px bars computed to
  // transparent and were never seen.) The rail's Status stack no longer
  // carries a Listening block; this is its one home. The link
  // is her playlist (the payload's url), for every track.
  var m = (typeof rowsOwnState !== "undefined" && rowsOwnState) ? rowsOwnState.listening : null;
  if (!m) return "";
  return "<div class='chat-presence-music'><span class='rows-eq' aria-hidden='true'><i></i><i></i><i></i><i></i><i></i></span><a href='" + esc(m.url) + "' target='_blank' rel='noopener'>" + esc(m.title) + "</a><span>&nbsp;— " + esc(m.artist) + "</span></div>";
}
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
      caseChip = "<button class='ghost' id='presence-case-chip' aria-label='Open the case this chat belongs to' style='min-height:44px;padding:4px 10px;font-size:12px;white-space:nowrap'>⚖ Case: " + esc(cname) + "</button>";
    }
  }
  // Seat chip (v0.7.9e, #426): who is at the controls, named
  // in the bar beside the case chip; the chip is the door to
  // the seat card on Settings -> System. Before the first
  // poll lands a seat slice there is nothing honest to name,
  // so the chip renders nothing at all.
  var seatChip = "";
  if (seatState && seatState.seatName) {
    seatChip = "<button class='ghost' id='presence-seat-chip' aria-label='Open seat settings' style='min-height:44px;padding:4px 10px;font-size:12px;white-space:nowrap'>Seat \u00b7 " + esc(seatState.seatName) + "</button>";
  }
  // v0.6.15e (#351): the pane button is constructed only
  // where it is a door of its own — above the phone width.
  // At ≤800px the string is empty: the top bar's dock toggle
  // is the tray's one door there. The decision rides the
  // same width fact framePressed reads, and the bar repaints
  // on the poll tick, so a width change lands on the next
  // repaint like every other width fact the bar carries.
  var paneBtn = window.innerWidth <= 800 ? ""
    : "<button class='ghost' id='chat-status-toggle' aria-pressed='" + (framePressed ? "true" : "false") + "' aria-label='Show or hide the status column' title='Status column'>" + statusPanelSvg() + "</button>";
  var barHtml = "<div class='chat-presence'><span class='presence-avwrap'><img class='presence-av' src='" + esc(presenceAvatarSrc()) + "' alt='Navi'><span class='presence-badge" + (pres.pulse ? " pdot" : "") + "' style='background:" + pres.dot + "'></span></span><div style='min-width:0'><div class='chat-presence-line' id='chat-presence-line'>" + esc(pres.text) + "</div>" + presenceMusicHtml() + "</div></div>"
    + caseChip + seatChip
    + paneBtn;
  // v0.9.4e paint-on-change: an identical bar writes
  // nothing. Through v0.9.3e every poll answer rebuilt the
  // bar whole — the avatar <img> recreated (re-decoded on
  // every tick) and the equalizer/pulse animations
  // restarted from frame zero: the top bar's half of the
  // flicker. The standing nodes now persist across
  // unchanged paints; the avatar's src changes only when
  // the composed bar actually changes.
  if (barHtml === lastPresenceBarHtml) return;
  lastPresenceBarHtml = barHtml;
  presenceBarEl.innerHTML = barHtml;
  chatStatusToggleBtn = document.getElementById("chat-status-toggle");
  if (chatStatusToggleBtn) chatStatusToggleBtn.onclick = function () { toggleStatusColumn(); };
  var pcc = document.getElementById("presence-case-chip");
  if (pcc) pcc.onclick = function () { var a2 = activeChat(); if (a2 && a2.case) { caseDetailState = null; view = "CaseFiles"; refreshCaseDetail(a2.case); render(); } };
  var psc = document.getElementById("presence-seat-chip");
  if (psc) psc.onclick = function () { settingsTab = "system"; view = "Settings"; render(); };
}
function statusPanelSvg() {
  return "<svg aria-hidden='true' focusable='false' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='4' width='18' height='16' rx='2'/><path d='M15.5 4v16'/><rect x='15.5' y='4' width='5.5' height='16' fill='currentColor' stroke='none' opacity='0.45'/></svg>";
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
// esc(s): text made safe for markup, as element content or as an
// attribute value in either quote. Views build HTML as strings and
// put names others choose (GitHub, Mesh peers, the Fedinet, a
// Markdown link) inside single-quoted attributes, so a quote must
// never pass through raw: a node named  x' onfocus='...  would
// otherwise add an attribute to the tag.
function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
