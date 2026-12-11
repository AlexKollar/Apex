"use strict";
// pet.js: The PET layout's device chrome (v0.11.5e, #642).
// One of the dashboard's classic scripts: index.html loads them
// in order and they share one global scope. This file runs
// after render.js so the globals it touches (CONFIG, opName,
// render) already stand.
//
// The layout's geometry lives in css/pet.css; this script owns
// the one piece of the device that is DOM rather than dress:
// the header strip (#pet-chrome) the layout's grid names as
// its chrome area — the PET wordmark, the jack-in light, and
// the nameplate that names her and the operator. The strip is
// presentational: it carries no controls and makes no network
// calls of any kind, which is also what lets the gateway-served
// dashboard (the PeT door) wear the layout whole — there is
// nothing in this file for the mount's serve-time adaptations
// to rewrite. css/pet.css keeps the strip hidden under every
// other layout, so it is injected once, here, whatever layout
// is active, and the layout flip stays a pure re-dress.

function petChromeHtml() {
  return "<span class='pet-mark'>PET</span>"
    + "<span class='pet-words'>PERSONAL TERMINAL &middot; POWERED BY NAVI</span>"
    + "<span class='pet-spacer'></span>"
    + "<span class='pet-ledwrap'><span class='pet-led' aria-hidden='true'></span><span class='pet-led-label'>JACKED IN</span></span>"
    + "<span class='pet-nameplate'>NAVI &middot; <b id='pet-opname'>" + esc(opName()) + "</b></span>";
}
function petSyncChrome() {
  var el = document.getElementById("pet-opname");
  if (el) { var n = opName(); if (el.textContent !== n) el.textContent = n; }
  petSyncBrand();
}
// The branding amendment (Alex, 2026-12-11 ~09:44 EST): in
// the PET theme, the header wordmark — where Apex normally
// brands itself — names the device instead: PET, Version
// 1.0. Theme-scoped only: any other palette restores the
// APEX wordmark and the "Powered by Navi" tagline exactly.
// The lineage line itself moves to the device's chrome
// strip (petChromeHtml above) — she is on the screen, after
// all. The brand block is static shell markup, so the swap
// is a text swap, re-asserted on every render like the
// nameplate (a theme flip renders).
var petBrandOrig = null;
function petSyncBrand() {
  var logo = document.querySelector(".logo");
  if (!logo) return;
  var tag = document.getElementById("tagline");
  var bar = document.querySelector(".bar-title");
  if (!petBrandOrig) petBrandOrig = {
    logo: logo.textContent,
    tag: tag ? tag.textContent : "",
    bar: bar ? bar.textContent : ""
  };
  var pet = document.body.dataset.theme === "pet";
  logo.textContent = pet ? "PET" : petBrandOrig.logo;
  if (tag) tag.textContent = pet ? "Version 1.0" : petBrandOrig.tag;
  if (bar) bar.textContent = pet ? "PET | Version 1.0" : petBrandOrig.bar;
}
(function petInit() {
  var app = document.getElementById("app");
  var existing = document.getElementById("pet-chrome");
  if (!app || (existing && existing.parentNode)) return;
  var strip = document.createElement("div");
  strip.id = "pet-chrome";
  strip.className = "mono";
  strip.setAttribute("aria-hidden", "true");
  strip.innerHTML = petChromeHtml();
  app.insertBefore(strip, app.firstChild);
  petSyncBrand();
  // The operator's name changes on the Settings road, and
  // every save there ends in a render — so the nameplate rides
  // the render cycle: the standing render runs first, exactly
  // as it always has, and the plate is re-read after it. The
  // wrap installs once and calls through untouched otherwise.
  if (typeof render === "function" && !render.__petWrapped) {
    var standingRender = render;
    var wrapped = function () { var r = standingRender.apply(this, arguments); petSyncChrome(); return r; };
    wrapped.__petWrapped = true;
    render = wrapped;
  }
})();
