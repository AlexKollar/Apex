"use strict";
// nav.js: Runs at load: applies settings and builds the side menu and dock.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

function statusPanelSvg() {
  return "<svg aria-hidden='true' focusable='false' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='4' width='18' height='16' rx='2'/><path d='M15.5 4v16'/><rect x='15.5' y='4' width='5.5' height='16' fill='currentColor' stroke='none' opacity='0.45'/></svg>";
}
/* -------------------------------- render -------------------------------- */
applyTheme();
applyMotion();
applyUiScale();
var appEl = document.getElementById("app"), navEl = document.getElementById("nav"), mainEl = document.getElementById("view-root"), statusEl = document.getElementById("status");
var toggleBtn = document.createElement("button");
toggleBtn.id = "nav-toggle";
toggleBtn.setAttribute("aria-expanded", navClosed ? "false" : "true");
toggleBtn.setAttribute("aria-label", "Collapse or expand the side menu");
toggleBtn.textContent = navClosed ? (window.innerWidth <= 800 ? "☰" : "»") : (window.innerWidth <= 800 ? "☰" : "« Menu");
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
  b.onclick = function () { goView(targetView); };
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
// Apex | Navi, Apex | Apps, Apex | Network — each a section of
// header, children, and its OWN break as the section's last
// element, so the divider travels with the group and sits
// directly beneath its last visible row in every state (a
// standalone sibling used to be stranded a full group-height
// below a collapsed header, because the collapsed children
// stayed in the flow); and at the foot, low by the version
// line, the Apex | Utilities drop-up over the version line —
// the group seated low opens UPWARD, its children stacked
// above its header (#160 settles both the order and that
// direction; group contents are unchanged).
navMenu.appendChild(navBtn("nav-Chat", "Chat", "Chat", "Chat"));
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
var NAV_ACTIVE_IDS = { Chat: "nav-Chat", Chips: "nav-child-navi-Chips", ChipDeck: "nav-child-navi-ChipDeck", RAG: "nav-child-navi-RAG", CaseFiles: "nav-child-apps-Case Files", ThreatIntel: "nav-child-apps-The Wire", Vault: "nav-child-apps-Vault", GitHub: "nav-child-utilities-GitHub", Docs: "nav-child-utilities-Docs", Settings: "nav-child-utilities-Settings", Guardian: "nav-child-utilities-Guardian", Mesh: "nav-child-network-Mesh", DHD: "nav-child-network-DHD", Federation: "nav-child-network-Federation" };
function syncNav() {
  var want = NAV_ACTIVE_IDS[view] || "";
  ["nav-Chat", "nav-child-network-Federation", "nav-child-network-Mesh", "nav-child-network-DHD", "nav-child-navi-Chips", "nav-child-navi-ChipDeck", "nav-child-navi-RAG", "nav-child-apps-Case Files", "nav-child-apps-The Wire", "nav-child-apps-Vault", "nav-child-utilities-Settings", "nav-child-utilities-GitHub", "nav-child-utilities-Docs", "nav-child-utilities-Guardian"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) { el.className = el.className.replace(/\bon\b/g, "").replace(/\s+/g, " ").trim(); el.removeAttribute("aria-current"); }
    if (el && id === want) { el.className = (el.className ? el.className + " " : "") + "on"; el.setAttribute("aria-current", "page"); }
  });
  ["network", "navi", "apps", "utilities"].forEach(function (gid) {
    var wrap = document.getElementById("nav-children-" + gid);
    if (wrap) {
      var closed = !navGroupsOpen[gid];
      if (wrap.classList.contains("closed") !== closed) wrap.classList.toggle("closed", closed);
      wrap.setAttribute("aria-hidden", closed ? "true" : "false");
      // A closed group's buttons still render (for the close
      // animation) but must not be tab stops: inert takes them
      // out of the focus order and the accessibility tree.
      wrap.inert = closed;
    }
    var head = document.getElementById("nav-group-" + gid);
    if (head) {
      head.setAttribute("aria-expanded", navGroupsOpen[gid] ? "true" : "false");
      // "You are here" survives a collapsed group: its header
      // carries the mark while it hides the active page.
      var holds = !navGroupsOpen[gid] && want.indexOf("nav-child-" + gid + "-") === 0;
      head.classList.toggle("holds-on", holds);
      head.setAttribute("aria-label", NAV_GROUPS[gid].label + " — expand or collapse the group" + (holds ? " (the current page is in this group)" : ""));
    }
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
