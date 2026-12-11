"use strict";
// config.js: The dashboard's settings (CONFIG), saved per browser, and the
// theme, motion, layout and scale they drive.
// One of the dashboard's classic scripts: index.html loads them in
// order and they share one global scope.

// Backend: this app is always Live — it talks to bridge.py, which
// proxies the real llamafile server and runs real shell commands.
// There is no backend switch in the shipped app (build .49): a saved
// config carrying backend "mock" from an older build is forced to
// Live below, so it can never strand the app in a dead mode. The
// in-page mock code remains only as the bridge-unreachable fallback
// paths' simulator inside this file; it is never a selectable mode.
var CONFIG = { backend: "live", version: "0.10.5", versionStatus: "edge", updaterChannel: "edge", threat: "Guarded", sudo: false, operatorName: "", theme: "nocturne", layout: "standard", motion: "full", uiScale: 1, installed: ["nmap", "grep"], soul: "", memory: "", memoryMode: "autonomous" };
Object.assign(CONFIG, NAVI_SETTINGS);
try {
  var savedCfg = localStorage.getItem("navi.config");
  if (savedCfg) {
    var parsedCfg = JSON.parse(savedCfg);
    if ((parsedCfg.rev || 0) >= (NAVI_SETTINGS.rev || 0)) {
      Object.assign(CONFIG, parsedCfg);
    } else {
      var bakedBackend = CONFIG.backend;
      Object.assign(CONFIG, parsedCfg);
      CONFIG.backend = bakedBackend;
      CONFIG.rev = NAVI_SETTINGS.rev;
    }
    // The version is a fact about this build, never an operator
    // setting: a config saved by an older dashboard carries that
    // build's version along (a 1.0.0-era save says 1.0.0), and
    // letting it through repainted the menu footer with the stale
    // number. The baked settings — and, in live mode, the bridge's
    // /api/status, which reads the VERSION file — are the only
    // sources the version ever comes from.
    CONFIG.version = NAVI_SETTINGS.version;
    CONFIG.versionStatus = NAVI_SETTINGS.versionStatus;
  }
} catch (e) {}
// Always Live (build .49): whatever a saved config claims, the
// shipped app's backend is Live — a "mock" value saved by an older
// build must never strand the app in a dead mode.
CONFIG.backend = "live";
function saveCfg() { try { localStorage.setItem("navi.config", JSON.stringify(CONFIG)); } catch (e) {} }
function gateGuard(r) {
  // Issue #71 (build .86): when this session's access cookie is
  // gone, the bridge's API answers 403 {"error":"access code
  // required"} — the dashboard must bounce to the gate page
  // instead of rendering confidently-empty tabs. Reloading lands
  // on the gate page the bridge serves in place of the dashboard;
  // the returned promise never settles, so no empty state paints
  // in the meantime.
  if (r && r.status === 403) {
    try { window.location.reload(); } catch (e) {}
    return new Promise(function () {});
  }
  return r;
}
function applyTheme() { document.body.dataset.theme = CONFIG.theme || "nocturne"; }
// Potato mode (Build 6, #109): the Appearance switch rides a
// body attribute the stylesheet's potato block keys on, the
// same shape as the theme beside it. "full" is the default —
// the attribute always names the effective choice.
function applyMotion() { document.body.dataset.motion = CONFIG.motion === "potato" ? "potato" : "full"; }
// The Layout axis (v0.6.5e, #325; the PET layout, v0.11.5e,
// #642): beside the theme. The layout is a root-level rendering
// fact — a body attribute the stylesheet's layout block keys
// on — stored in the config exactly like the theme and riding
// the same backup. "standard" is the default and the shipped
// geometry; "lcars" re-geometries the same DOM; "pet" rearranges
// it into the handheld device. The attribute always names the
// effective choice; an unknown stored value reads standard.
var LAYOUTS = ["standard", "lcars", "pet"];
function layoutOf(v) { return LAYOUTS.indexOf(v) !== -1 ? v : "standard"; }
function applyLayout() { document.body.dataset.layout = layoutOf(CONFIG.layout); }
// The translation contract (#325): flipping layout, in either
// direction, from anywhere, is a re-render — never a navigation
// or a reset. State that lives in a store (the open case, the
// Vault draft, the rail's group state, every switch) rides the
// render as it always has. What lives only in the DOM — a
// half-filled form's fields, the thread's and the view's scroll
// — is snapshotted here and put back after the render, so the
// operator's place survives the flip exactly.
function setLayout(next) {
  var target = layoutOf(next);
  if (layoutOf(CONFIG.layout) === target) { CONFIG.layout = target; applyLayout(); return; }
  var fields = {}, scrolls = {};
  try {
    document.querySelectorAll("#view-root input, #view-root textarea, #view-root select").forEach(function (el) {
      if (el.id) fields[el.id] = { v: el.value, c: el.checked };
    });
    var msgsEl0 = document.getElementById("msgs");
    if (msgsEl0) scrolls.msgs = msgsEl0.scrollTop;
    if (typeof mainEl !== "undefined" && mainEl) scrolls.main = mainEl.scrollTop;
    scrolls.win = window.scrollY || 0;
  } catch (e) {}
  CONFIG.layout = target;
  saveCfg(); applyLayout(); render();
  try {
    Object.keys(fields).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (typeof fields[id].v === "string" && el.value !== fields[id].v) el.value = fields[id].v;
      if (typeof fields[id].c === "boolean" && el.checked !== fields[id].c) el.checked = fields[id].c;
    });
    var msgsEl1 = document.getElementById("msgs");
    if (msgsEl1 && scrolls.msgs != null) msgsEl1.scrollTop = scrolls.msgs;
    if (typeof mainEl !== "undefined" && mainEl && scrolls.main != null) mainEl.scrollTop = scrolls.main;
    if (scrolls.win) window.scrollTo(0, scrolls.win);
  } catch (e) {}
}
// UI scale (Build 6, #111): ONE control for interface size —
// the root zoom. Zoom is the honest single mechanism: it
// scales text and layout in proportion, exactly like an OS
// display scale, so nothing can overflow a fixed row the way
// a text-only bump would (the group headers at 150% text in a
// fixed rail are the standing example). The frame heights
// divide by --uiscale so the app still lands exactly on the
// viewport. Two knobs (a UI scale AND a text size) would
// multiply into each other and fight; there is one, and the
// Appearance copy says why.
function applyUiScale() {
  var z = [1, 1.1, 1.25, 1.5].indexOf(Number(CONFIG.uiScale)) !== -1 ? Number(CONFIG.uiScale) : 1;
  document.documentElement.style.setProperty("--uiscale", String(z));
  document.body.style.zoom = String(z);
  document.body.dataset.uiscale = String(z);
}
