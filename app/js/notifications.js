"use strict";
// notifications.js: Notifications and web push.

// --- Notifications (v0.4.7e, #242) ---------------------------------
// The bridge keeps the list and the read state; this page holds
// only the last payload it was handed — on /api/status, on
// GET /api/notifications, and as the answer to every read POST,
// all the one shape: {unread, items}, unread first, newest
// first. The bell's badge, the panel, and Home's Needs-your-eyes
// card all paint from this one state, so the surfaces can never
// tell different stories.
var notifState = { unread: 0, items: [] };
var notifSig = "";
var notifPanelOpen = false;
function notifUnreadSig() {
  return (notifState.items || []).filter(function (it) { return !it.read; }).map(function (it) { return String(it.id); }).join(",") + ":" + notifState.unread;
}
function paintNotifBadge() {
  var badge = document.getElementById("notif-badge");
  if (!badge) return;
  badge.textContent = notifState.unread > 99 ? "99+" : String(notifState.unread || 0);
  badge.style.display = notifState.unread > 0 ? "" : "none";
  var bell = document.getElementById("notif-bell");
  if (bell) bell.setAttribute("aria-label", notifState.unread > 0 ? "Notifications \u2014 " + notifState.unread + " unread" : "Notifications");
}
function applyNotifications(p) {
  if (!p || typeof p !== "object") return;
  var prevSig = notifSig;
  notifState = {
    unread: typeof p.unread === "number" ? p.unread : (p.items || []).filter(function (it) { return !it.read; }).length,
    items: Array.isArray(p.items) ? p.items : []
  };
  notifSig = notifUnreadSig();
  paintNotifBadge();
  if (notifPanelOpen) renderNotifPanel();
  // Home's eyes card is a resident of the board: when the unread
  // set changes under an operator standing on Home, re-render so
  // the card is fresh rather than a stale count.
  if (prevSig !== notifSig && view === "ThreatIntel" && intelTab === "home") render();
}
function notifApplyResponse(j) {
  if (!j || typeof j !== "object") return;
  if (j.notifications) applyNotifications(j.notifications);
  else if (Array.isArray(j.items) || typeof j.unread === "number") applyNotifications(j);
}
function notifFetch() {
  fetch("/api/notifications").then(function (r) { return r.json(); }).then(notifApplyResponse).catch(function () {});
}
function notifMarkRead(body) {
  fetch("/api/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(function (r) { return r.json(); }).then(notifApplyResponse).catch(function () {});
}
function notifClearAll() {
  // v0.8.4e (#463): Clear means obliterate — the bridge deletes
  // the standing records outright and leaves durable marks that
  // hold the badge at 0; the answer's payload paints the panel
  // empty on the spot.
  fetch("/api/notifications/clear", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
    .then(function (r) { return r.json(); }).then(notifApplyResponse).catch(function () {});
}
function notifWhen(created) {
  if (created === null || created === undefined || created === "") return "";
  var n = Number(created);
  if (isFinite(n) && n > 1000000000) { try { return new Date(n * 1000).toLocaleString(); } catch (e) { return ""; } }
  var d = new Date(created);
  if (!isNaN(d.getTime())) { try { return d.toLocaleString(); } catch (e) {} }
  return String(created);
}
function ensureNotifPanel() {
  if (document.getElementById("notifPanel")) return;
  var shade = document.createElement("div");
  shade.id = "notifShade";
  shade.style.display = "none";
  shade.addEventListener("click", closeNotifPanel);
  var panel = document.createElement("div");
  panel.id = "notifPanel";
  panel.style.display = "none";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Notifications \u2014 needs your eyes");
  panel.innerHTML = "<div class='notif-head'><div class='notif-title'>Needs your eyes</div><button type='button' class='ghost' id='notifMarkAll' style='min-height:44px'>Mark all read</button><button type='button' class='ghost' id='notifClear' style='min-height:44px'>Clear all</button><button type='button' class='notif-x' id='notifClose' aria-label='Close notifications'>\u00d7</button></div><div id='notifBody'></div>";
  document.body.appendChild(shade);
  document.body.appendChild(panel);
  document.getElementById("notifClose").addEventListener("click", closeNotifPanel);
  document.getElementById("notifMarkAll").addEventListener("click", function () { notifMarkRead({ all: true }); });
  document.getElementById("notifClear").addEventListener("click", function () { notifClearAll(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && notifPanelOpen) closeNotifPanel(); });
}
function renderNotifPanel() {
  var body = document.getElementById("notifBody");
  if (!body) return;
  var items = notifState.items || [];
  // v0.5.14e (#272): the phone door stands at the panel's
  // head, and every row carries its own phone delivery line
  // — the outcome the bridge recorded when the record was
  // born, named, never silent.
  var head = pushDoorHtml();
  if (!items.length) { body.innerHTML = head + "<div class='notif-empty'>Nothing needs your eyes.</div>"; return; }
  body.innerHTML = head + items.map(function (it) {
    return "<div class='notif-row" + (it.read ? " read" : "") + "' data-notif-row='" + esc(it.id) + "'" + (pushFocusId && it.id === pushFocusId ? " style='outline:2px solid var(--ac);outline-offset:-2px'" : "") + "><div class='notif-main'><div class='notif-item-title'>" + esc(it.title || "") + (it.count > 1 ? " <span class='mono' style='font-size:11px;color:var(--dim)'>\u00d7" + esc(it.count) + "</span>" : "") + "</div>" + (it.body ? "<div class='notif-item-body'>" + esc(it.body) + "</div>" : "") + (it.created ? "<div class='notif-when mono'>" + esc(notifWhen(it.created)) + "</div>" : "") + (it.push ? "<div class='notif-when mono'>Phone: " + esc(it.push.detail || it.push.state || "") + "</div>" : "") + "</div><button type='button' class='ghost' data-notif-go='" + esc(it.id) + "' style='min-height:44px'>Go</button></div>";
  }).join("");
  wireNotifications();
}
function openNotifPanel() {
  ensureNotifPanel();
  notifPanelOpen = true;
  document.getElementById("notifShade").style.display = "block";
  document.getElementById("notifPanel").style.display = "block";
  renderNotifPanel();
  pushRefresh();
  if (CONFIG.backend === "live") notifFetch();
}
function closeNotifPanel() {
  notifPanelOpen = false;
  var shade = document.getElementById("notifShade");
  var panel = document.getElementById("notifPanel");
  if (shade) shade.style.display = "none";
  if (panel) panel.style.display = "none";
}
// --- Phone notifications: the tray's doorbell (v0.5.14e, #272) ------
// Parity is the law: whatever earns a tray record rings the
// subscribed phones with the tray record's own summary, sent
// by the operator's own node — the bridge holds the keys,
// signs and encrypts every delivery itself, and the only
// other parties are the platform's own push services. The
// door below names its own state on a four-rung ladder and
// never renders a button that cannot work.
var pushState = { vapidPublicKey: "", subscriptions: [], here: false, hereEndpoint: "", busy: false, note: "" };
var pushFocusId = "";
function pushEnv() {
  var supported = ("serviceWorker" in navigator) && ("PushManager" in window) && ("Notification" in window);
  var installed = false;
  try { installed = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true; } catch (e) {}
  return { supported: supported, installed: installed,
           permission: ("Notification" in window) ? Notification.permission : "unsupported",
           ios: /iphone|ipad|ipod/i.test(navigator.userAgent || "") };
}
function pushLadderState(env) {
  // The four rungs, by name: a device that cannot be rung
  // says so; an iPhone in a browser tab gets the install
  // card, never a dead button; a blocked permission names
  // itself and its fix; anything else is live.
  if (!env || !env.supported) return "unsupported";
  if (env.ios && !env.installed) return "install-first";
  if (env.permission === "denied") return "denied";
  return "live";
}
function rowContentNotifyHtml() {
  // Row content notifications (v0.7.8e, #419): the Settings
  // -> System switch for the Row-content bell — the flip the
  // operator sees is the bridge's stored answer, re-rendered;
  // a refusal names itself on this card, the state unmoved
  // (the switch gate, the rowsLight contract).
  var on = !rowContentState || rowContentState.enabled !== false;
  var h = "<div style='display:flex;align-items:center;gap:8px'><button class='switch' id='rowcontent-toggle' role='switch' aria-checked='" + (on ? "true" : "false") + "' aria-label='Row content notifications'><span class='knob'></span></button><span><b>" + (on ? "On \u2014 new episodes and Dispatches ring the bell" : "Off \u2014 the Row publishes quietly") + "</b></span></div>";
  h += "<p style='color:var(--dim);font-size:12px;margin:6px 0 0'>When a new From The Night Shift episode or a new Dispatch lands on Nocturne Row, Navi notes it once \u2014 in the bell tray, in chat, and on a subscribed phone \u2014 with its title and its path on the Row. What already stands on the Row when this first runs is the baseline, never a flood. The switch is this seat's own and is not synced.</p>";
  if (rowContentMsg) h += "<p style='color:var(--am);font-size:12px'>" + esc(rowContentMsg) + "</p>";
  return h;
}
function pushDoorHtml() {
  var env = pushEnv();
  var state = pushLadderState(env);
  var h = "<div class='push-door' data-push-state='" + state + "' style='border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-bottom:10px'><div style='font-weight:700;font-size:13px'>Phone notifications</div>";
  if (pushState.note) h += "<div style='font-size:12px;color:var(--dim);margin-top:2px'>" + esc(pushState.note) + "</div>";
  if (state === "unsupported") {
    h += "<p style='font-size:12px;color:var(--dim);margin:6px 0 0'>This browser has no Push API, so it cannot be rung. The tray still holds everything \u2014 it just cannot reach this device. (On iPhone, push exists only for Apex added to the Home Screen and opened from its icon.)</p>";
  } else if (state === "install-first") {
    h += "<p style='font-size:12px;color:var(--dim);margin:6px 0 0'>On this phone, push only exists for the <b>installed</b> app \u2014 a browser tab cannot subscribe, and no setting changes that. Tap <b>Share</b>, then <b>Add to Home Screen</b>, open Apex from the new icon, and this door lights up here.</p>";
  } else if (state === "denied") {
    h += "<p style='font-size:12px;color:var(--dim);margin:6px 0 0'>Notifications are <b>blocked</b> for Apex in this browser's site settings, so this device cannot be rung. Allow notifications there and reopen this panel \u2014 the door lights up on its own. Nothing nags you meanwhile.</p>";
  } else if (pushState.here) {
    h += "<p style='font-size:12px;color:var(--dim);margin:6px 0 0'>This device rings when a tray item lands \u2014 the tray's own summary, on the lock screen, sent by your own node. Tapping it opens the tray at that item; reading the item on any seat clears the phone copy.</p>"
      + "<div style='margin-top:8px'><button type='button' class='ghost' data-push-disable='1' style='min-height:44px'>Stop ringing this device</button></div>";
  } else {
    h += "<p style='font-size:12px;color:var(--dim);margin:6px 0 0'>Ring this device when a tray item lands \u2014 the tray's own summary, on the lock screen, sent by your own node (no relay, no account). Tapping it opens the tray at that item.</p>"
      + "<div style='margin-top:8px'><button type='button' class='act' data-push-enable='1' style='min-height:44px'" + (pushState.busy ? " disabled" : "") + ">Ring this device</button></div>";
  }
  if (pushState.subscriptions && pushState.subscriptions.length) {
    // v0.6.7e (#332): the roster can be told apart and
    // cleaned — each record shows WHEN it subscribed, and
    // any seat can remove a stale one (that record stops
    // ringing; the tray is untouched).
    h += "<div style='font-size:12px;color:var(--dim);margin-top:8px'>Ringing:</div>" + pushState.subscriptions.map(function (s) {
      var when = "";
      try { if (s.created) when = " · since " + new Date(s.created).toLocaleDateString(); } catch (e) {}
      return "<div class='row' style='gap:8px;align-items:center;margin-top:4px'><span style='font-size:12px'>" + esc(s.label || "a phone") + esc(when) + "</span><button type='button' class='ghost' data-push-remove='" + esc(s.id || "") + "' style='min-height:32px;padding:2px 10px;font-size:12px'>Remove</button></div>";
    }).join("");
  }
  return h + "</div>";
}
function pushRenderDoors() {
  if (notifPanelOpen) renderNotifPanel();
  if (view === "Settings") render();
}
function pushRefresh() {
  fetch("/api/push/state").then(function (r) { return r.json(); }).then(function (j) {
    pushState.vapidPublicKey = (j && j.vapidPublicKey) || "";
    pushState.subscriptions = (j && j.subscriptions) || [];
    if (!("serviceWorker" in navigator)) { pushRenderDoors(); return; }
    navigator.serviceWorker.getRegistration().then(function (reg) {
      if (!reg) { pushState.here = false; pushRenderDoors(); return; }
      reg.pushManager.getSubscription().then(function (sub) {
        pushState.here = !!sub;
        pushState.hereEndpoint = sub ? sub.endpoint : "";
        pushRenderDoors();
      }).catch(function () { pushRenderDoors(); });
    }).catch(function () { pushRenderDoors(); });
  }).catch(function () {});
}
function pushUrlB64ToUint8(b64) {
  var pad = "=".repeat((4 - (b64.length % 4)) % 4);
  var raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  var out = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function pushDeviceLabel() {
  var ua = navigator.userAgent || "";
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  if (/android/i.test(ua)) return "Android phone";
  return "This browser";
}
function pushEnable() {
  if (!("serviceWorker" in navigator)) return;
  pushState.busy = true; pushState.note = ""; pushRenderDoors();
  navigator.serviceWorker.register("/sw.js").then(function (reg) {
    return Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") {
        pushState.busy = false;
        pushState.note = "Permission was not granted \u2014 the door stays dark until it is.";
        pushRenderDoors();
        return null;
      }
      return fetch("/api/push/state").then(function (r) { return r.json(); }).then(function (j) {
        pushState.vapidPublicKey = (j && j.vapidPublicKey) || pushState.vapidPublicKey;
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushUrlB64ToUint8(pushState.vapidPublicKey) });
      });
    });
  }).then(function (sub) {
    if (!sub) return;
    return fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), label: pushDeviceLabel() }) }).then(function (r) { return r.json(); }).then(function (j) {
      pushState.busy = false;
      pushState.note = (j && j.ok) ? "This device will ring for tray items now." : ("The bridge refused the subscription \u2014 " + ((j && j.error) || "unnamed refusal."));
      pushRefresh();
    });
  }).catch(function (e) {
    pushState.busy = false;
    pushState.note = "Subscribing failed on this device \u2014 " + String((e && e.message) || e);
    pushRenderDoors();
  });
}
function pushRemove(id) {
  if (!id) return;
  fetch("/api/push/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) }).then(function (r) { return r.json(); }).then(function (j) {
    pushState.note = (j && j.ok) ? "That record was removed \u2014 it will not ring again. The tray is untouched." : ("The removal was refused \u2014 " + ((j && j.error) || "unnamed refusal."));
    pushRefresh();
  }).catch(function (e) {
    pushState.note = "Removing that record failed \u2014 " + String((e && e.message) || e);
    pushRenderDoors();
  });
}
function pushDisable() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.getRegistration().then(function (reg) {
    if (!reg) return null;
    return reg.pushManager.getSubscription();
  }).then(function (sub) {
    if (!sub) { pushRefresh(); return; }
    var endpoint = sub.endpoint;
    return fetch("/api/push/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: endpoint }) }).then(function () {
      return sub.unsubscribe();
    }).then(function () {
      pushState.here = false;
      pushState.note = "This device no longer rings. The tray is untouched.";
      pushRefresh();
    });
  }).catch(function (e) {
    pushState.note = "Unsubscribing failed on this device \u2014 " + String((e && e.message) || e);
    pushRenderDoors();
  });
}
document.addEventListener("click", function (e) {
  var b = (e.target && e.target.closest) ? e.target.closest("[data-push-enable],[data-push-disable],[data-push-remove]") : null;
  if (!b) return;
  if (b.getAttribute("data-push-enable")) pushEnable();
  else if (b.getAttribute("data-push-remove")) pushRemove(b.getAttribute("data-push-remove"));
  else pushDisable();
});
window.addEventListener("load", function () {
  if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register("/sw.js").catch(function () {}); } catch (e) {} }
  var m = /#notice=([A-Za-z0-9:._\-]+)/.exec(location.hash || "");
  if (m) { pushFocusId = m[1]; setTimeout(function () { openNotifPanel(); }, 500); }
  pushRefresh();
});

function notifGo(item) {
  if (!item) return;
  // Going is seeing: the item is marked read on the way out, and
  // the fresh payload the POST returns repaints badge and card.
  notifMarkRead({ ids: [item.id] });
  closeNotifPanel();
  var t = item.target || {};
  if (t.view === "FediChat") {
    // v0.5.4e (#267): a FediChat tray record lands IN the
    // room it names — the room is selected before the view
    // opens, and the room's state refreshes on the way in.
    if (t.fedinetId) fcFed = t.fedinetId;
    fcRoomId = t.roomId || "";
    goView("FediChat");
    refreshFedichat(false);
    return;
  }
  if (t.view === "Federation") { goView("Federation"); return; }
  if (t.view === "DHD") { goView("DHD"); return; }
  if (t.view === "Settings") { goView("Settings"); return; }
  if (t.view === "CaseFiles") {
    goView("CaseFiles");
    if (t.case) {
      // The case opens through the case page's own mechanism —
      // refreshCaseDetail, the same road the list's
      // [data-case-open] buttons walk. If the loaded case list
      // knows this slug is gone, the landing on Case Files is
      // the whole answer; nothing is faked open.
      var known = casesState ? (casesState || []).filter(function (c) { return c.slug === t.case; })[0] : null;
      if (!casesState || known) refreshCaseDetail(t.case);
    }
    return;
  }
  if (t.view === "NocturneRow") {
    // v0.7.8e (#419): a Row-content record lands on the Row
    // view, on the tab its kind names — the episode list or
    // the Dispatch shelf — refreshed on the way in.
    if (t.tab) rowTab = t.tab;
    goView("NocturneRow");
    if (t.tab === "podcast") refreshRowPodcast(); else refreshRowDispatches();
    return;
  }
  if (t.view) goView(t.view);
}
function homeEyesHtml() {
  // Home's Needs-your-eyes card (v0.4.7e, #242): the first
  // resident of the board whenever anything is unread — up to
  // four items, title and a one-line body, each with its Go —
  // and nothing at all when the list is quiet.
  var unread = (notifState.items || []).filter(function (it) { return !it.read; });
  if (!unread.length) return "";
  var h = "<div class='card eyes-card'><div class='eyes-title'>Needs your eyes</div>";
  unread.slice(0, 4).forEach(function (it) {
    h += "<div class='eyes-row'><div class='eyes-main'><b>" + esc(it.title || "") + "</b>" + (it.count > 1 ? " <span class='mono' style='font-size:11px;color:var(--dim)'>\u00d7" + esc(it.count) + "</span>" : "") + "<div class='eyes-body'>" + esc(it.body || "") + "</div></div><button type='button' class='ghost' data-notif-go='" + esc(it.id) + "' style='min-height:44px'>Go</button></div>";
  });
  if (unread.length > 4) h += "<div class='eyes-more'>+ " + (unread.length - 4) + " more \u2014 the bell carries them all.</div>";
  return h + "</div>";
}
function wireNotifications() {
  // The wireFederation() idiom (v0.4.7e, #242): bind every Go
  // button wherever it exists — the Home eyes card rides mainEl,
  // the panel rides <body> — by resolving its id against
  // notifState at click time. The bell binds once, at creation.
  document.querySelectorAll("[data-notif-go]").forEach(function (b) {
    b.onclick = function () {
      var id = b.getAttribute("data-notif-go");
      var it = (notifState.items || []).filter(function (x) { return String(x.id) === String(id); })[0];
      if (it) notifGo(it);
    };
  });
}
