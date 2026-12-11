#!/usr/bin/env node
/* pet_page_harness.js — v0.11.5e page bench harness for the
 * PET theme + layout (#642).
 *
 * Drives the REAL dashboard scripts (index.html's, in order)
 * in a Node vm context behind a fake DOM and a benign fetch,
 * the page_send_harness.js road. The units under test are the
 * page's own functions — CONFIG, saveCfg, applyTheme,
 * applyLayout, setLayout, pet.js's chrome — nothing is
 * re-implemented here. The fake DOM carries one upgrade over
 * the send harness's: a real mini-tree (#app > nav/main/aside,
 * main > #presence-bar + #view-root) with a getElementById
 * that searches it and a querySelectorAll that can see fields
 * registered inside #view-root, so setLayout's snapshot /
 * restore path runs against named fields instead of an empty
 * list.
 *
 * Usage: node tests/pet_page_harness.js <index.html> <scenario>
 * Seed:  PET_SEED env, a JSON object of localStorage key ->
 *        value, laid down before any script runs (the reload
 *        leg of the three-way contract).
 * Prints: {"scenario": ..., "results": [{label, pass, evidence}]}
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

process.on("unhandledRejection", () => {});
process.on("uncaughtException", (e) => {
  console.log(JSON.stringify({ scenario: SCENARIO, fatal: String(e && e.stack || e), results: [] }));
  process.exit(2);
});

const HTML_PATH = process.argv[2];
const SCENARIO = process.argv[3];

/* ---------------- fake DOM ---------------- */
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = [];
    this.className = "";
    this.id = "";
    this.style = {
      setProperty(k, v) { this[k] = String(v); },
      removeProperty(k) { delete this[k]; },
      getPropertyValue(k) { return this[k] || ""; }
    };
    this.dataset = {};
    this._attrs = {};
    this._classes = new Set();
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.parentNode = null;
    this._parentElement = null;
    Object.defineProperty(this, "parentElement", {
      get() { if (!this._parentElement) this._parentElement = new FakeEl("div"); return this._parentElement; },
      set(v) { this._parentElement = v; }
    });
    this.offsetWidth = 0; this.offsetHeight = 0;
    this.scrollHeight = 0; this.scrollTop = 0; this.clientWidth = 0;
    const self = this;
    this.classList = {
      add: (...cs) => cs.forEach(c => self._classes.add(c)),
      remove: (...cs) => cs.forEach(c => self._classes.delete(c)),
      toggle: (c, force) => { const on = force === undefined ? !self._classes.has(c) : !!force; if (on) self._classes.add(c); else self._classes.delete(c); return on; },
      contains: (c) => self._classes.has(c)
    };
  }
  setAttribute(k, v) { this._attrs[k] = String(v); if (k === "id") this.id = String(v); }
  getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; }
  hasAttribute(k) { return k in this._attrs; }
  removeAttribute(k) { delete this._attrs[k]; }
  appendChild(c) { if (c) { c.parentNode = this; c.parentElement = this; this.children.push(c); } return c; }
  insertBefore(c) { return this.appendChild(c); }
  prepend(c) { return this.appendChild(c); }
  removeChild(c) { const i = this.children.indexOf(c); if (i !== -1) this.children.splice(i, 1); return c; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent() { return true; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  getElementsByTagName() { return []; }
  closest() { return null; }
  focus() {}
  blur() {}
  click() {}
  scrollIntoView() {}
  setSelectionRange() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; }
}

function makeDocument() {
  const byId = new Map();
  const body = new FakeEl("body");
  const app = new FakeEl("div"); app.id = "app";
  const nav = new FakeEl("nav"); nav.id = "nav";
  const logo = new FakeEl("div"); logo.className = "logo mono"; logo.textContent = "APEX";
  const tagline = new FakeEl("div"); tagline.className = "tagline mono"; tagline.id = "tagline"; tagline.textContent = "Powered by Navi";
  const bartitle = new FakeEl("div"); bartitle.className = "bar-title mono"; bartitle.textContent = "Apex | Powered by Navi";
  nav.appendChild(logo); nav.appendChild(tagline); nav.appendChild(bartitle);
  const main = new FakeEl("main"); main.id = "main";
  const pbar = new FakeEl("div"); pbar.id = "presence-bar";
  const vroot = new FakeEl("div"); vroot.id = "view-root";
  const aside = new FakeEl("aside"); aside.id = "status";
  main.appendChild(pbar); main.appendChild(vroot);
  app.appendChild(nav); app.appendChild(main); app.appendChild(aside);
  body.appendChild(app);
  function dfs(el, id) {
    if (!el) return null;
    if (el.id === id) return el;
    for (const c of el.children) { const hit = dfs(c, id); if (hit) return hit; }
    return null;
  }
  const doc = {
    body,
    documentElement: new FakeEl("html"),
    head: new FakeEl("head"),
    activeElement: null,
    hidden: false,
    _listeners: {},
    getElementById(id) {
      const hit = dfs(body, id);
      if (hit) return hit;
      if (!byId.has(id)) { const stub = new FakeEl("div"); stub.__stub = true; byId.set(id, stub); }
      return byId.get(id);
    },
    createElement(tag) { return new FakeEl(tag); },
    createTextNode(t) { const e = new FakeEl("#text"); e.textContent = String(t); return e; },
    querySelector(sel) {
      sel = String(sel).trim();
      function matches(el) {
        if (sel[0] === ".") return (el.className || "").split(/\s+/).indexOf(sel.slice(1)) !== -1;
        if (sel[0] === "#") return el.id === sel.slice(1);
        return el.tagName === sel.toUpperCase();
      }
      return (function walk(el) {
        if (matches(el)) return el;
        for (const c of el.children) { const hit = walk(c); if (hit) return hit; }
        return null;
      })(body);
    },
    querySelectorAll(sel) {
      // The one selector family the layout contract reads:
      // "#view-root input, #view-root textarea, #view-root select".
      if (String(sel).indexOf("#view-root") === -1) return [];
      const tags = [];
      String(sel).split(",").forEach(part => {
        const m = part.trim().match(/(\w+)\s*$/);
        if (m) tags.push(m[1].toUpperCase());
      });
      const out = [];
      (function walk(el) {
        el.children.forEach(c => { if (tags.indexOf(c.tagName) !== -1 && c.id) out.push(c); walk(c); });
      })(vroot);
      return out;
    },
    getElementsByTagName() { return []; },
    addEventListener(type, fn) { (doc._listeners[type] = doc._listeners[type] || []).push(fn); },
    removeEventListener() {}
  };
  return doc;
}

function makeStorage(seed) {
  const m = new Map();
  if (seed) for (const k of Object.keys(seed)) m.set(k, String(seed[k]));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear()
  };
}

/* ---------------- benign fetch ---------------- */
function jsonRes(body, status) {
  status = status || 200;
  return {
    status, ok: status >= 200 && status < 300,
    headers: { get: (h) => (String(h).toLowerCase() === "content-type" ? "application/json" : null) },
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body))
  };
}
const STATUS = { ok: true, bridge: "bench", buildSeq: 113, version: "0.11.5", versionStatus: "edge",
  llamafile_reachable: false, modelState: "unreachable",
  engine: { source: "none", chipText: "None", present: false, pending: null, lendingPeers: [], lenderUp: false, emptyText: "",
    effective: { state: "none", name: "", detail: "" } },
  mesh: { enabled: false, role: "both" }, sudo: { enabled: false } };
function makeFetch() {
  return function (url) {
    url = String(url);
    if (url.indexOf("/api/status") === 0) return Promise.resolve(jsonRes(STATUS));
    return Promise.resolve(jsonRes({ ok: true }));
  };
}

/* ---------------- context ---------------- */
function buildContext(seed) {
  const doc = makeDocument();
  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, TextDecoder, AbortController, URL, btoa, atob, Blob: class Blob {},
    localStorage: makeStorage(seed),
    sessionStorage: makeStorage(),
    document: doc,
    location: { href: "http://127.0.0.1:8675/", origin: "http://127.0.0.1:8675", hash: "", search: "", reload() {} },
    navigator: { userAgent: "pet-page-harness", standalone: false, clipboard: { writeText: async () => {} }, mediaDevices: {}, serviceWorker: { register: async () => ({}) } },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    fetch: makeFetch(),
    open: () => null,
    FileReader: class FileReader {},
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    __DOC: doc
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.innerWidth = 1280;
  sandbox.innerHeight = 900;
  sandbox.addEventListener = () => {};
  sandbox.removeEventListener = () => {};
  return vm.createContext(sandbox);
}

/* ---------------- drivers ---------------- */
const PRELUDE = `
var R = [];
function check(label, cond, ev) { R.push({ label: label, pass: !!cond, evidence: String(ev === undefined ? "" : ev) }); }
globalThis.__R = R;
var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
function stored() { try { return JSON.parse(localStorage.getItem("navi.config") || "{}"); } catch (e) { return {}; } }
function triple(axis) { return { cfg: CONFIG[axis], stored: stored()[axis], attr: document.body.dataset[axis] }; }
`;

const DRIVERS = {
  "boot": PRELUDE + `
    check("boot: layout attribute names the effective choice", document.body.dataset.layout === (CONFIG.layout || "standard") || document.body.dataset.layout === "standard", document.body.dataset.layout);
    check("boot: theme attribute stands", !!document.body.dataset.theme, document.body.dataset.theme);
    check("boot: the chrome strip was injected by pet.js", !!document.getElementById("pet-chrome") && !document.getElementById("pet-chrome").__stub, "");
    var strip = document.getElementById("pet-chrome");
    check("boot: the strip's nameplate names her and the operator", !!strip && strip.innerHTML.indexOf("pet-opname") !== -1 && strip.innerHTML.indexOf(esc(opName())) !== -1 && strip.innerHTML.indexOf("NAVI") !== -1, strip ? strip.innerHTML.slice(0, 120) : "no strip");
  `,
  "boot-pet": PRELUDE + `
    check("reload leg: a saved pet config boots into the device (layout)", document.body.dataset.layout === "pet", document.body.dataset.layout);
    check("reload leg: a saved pet config boots into the palette (theme)", document.body.dataset.theme === "pet", document.body.dataset.theme);
    check("reload leg: CONFIG carries the saved facts", CONFIG.layout === "pet" && CONFIG.theme === "pet", CONFIG.layout + "/" + CONFIG.theme);
  `,
  "boot-unknown": PRELUDE + `
    check("unknown stored layout degrades to standard, honestly", document.body.dataset.layout === "standard", document.body.dataset.layout);
  `,
  "flip": PRELUDE + `
    setLayout("pet");
    var t1 = triple("layout");
    check("flip to pet: UI fact, stored fact and rendered fact agree", t1.cfg === "pet" && t1.stored === "pet" && t1.attr === "pet", JSON.stringify(t1));
    setLayout("standard");
    var t2 = triple("layout");
    check("flip back to standard: the three agree again", t2.cfg === "standard" && t2.stored === "standard" && t2.attr === "standard", JSON.stringify(t2));
    setLayout("pet"); setLayout("lcars"); setLayout("pet");
    var t3 = triple("layout");
    check("adversarial: a double-flip and a three-layout round-robin land on pet, three ways", t3.cfg === "pet" && t3.stored === "pet" && t3.attr === "pet", JSON.stringify(t3));
    CONFIG.theme = "pet"; saveCfg(); applyTheme(); render();
    var th = triple("theme");
    check("theme flip (the wire.js handler's own statements): the three agree on pet", th.cfg === "pet" && th.stored === "pet" && th.attr === "pet", JSON.stringify(th));
    var t4 = triple("layout");
    check("axes independent: the theme flip never moved the layout", t4.cfg === "pet" && t4.attr === "pet", JSON.stringify(t4));
    setLayout("standard");
    var th2 = triple("theme");
    check("axes independent: the layout flip never moved the theme", th2.cfg === "pet" && th2.attr === "pet", JSON.stringify(th2));
  `,
  "field": PRELUDE + `
    var vr = document.getElementById("view-root");
    var f = document.createElement("input"); f.id = "pet-probe-field"; f.value = "half-typed line"; vr.appendChild(f);
    var msgs = document.getElementById("msgs"); msgs.scrollTop = 137;
    setLayout("pet");
    check("half-filled form: the field's words survive the flip into the device", document.getElementById("pet-probe-field").value === "half-typed line", document.getElementById("pet-probe-field").value);
    check("scroll: the thread's place survives the flip", document.getElementById("msgs").scrollTop === 137, String(document.getElementById("msgs").scrollTop));
    setLayout("standard");
    check("half-filled form: the field's words survive the flip back", document.getElementById("pet-probe-field").value === "half-typed line", document.getElementById("pet-probe-field").value);
  `,
  "brand": PRELUDE + `
    var logoEl = document.querySelector(".logo");
    var tagEl = document.getElementById("tagline");
    var barEl = document.querySelector(".bar-title");
    check("brand: the standing wordmark stands under a standing theme", !!logoEl && logoEl.textContent === "APEX" && tagEl.textContent === "Powered by Navi" && barEl.textContent === "Apex | Powered by Navi", logoEl ? logoEl.textContent : "no logo");
    CONFIG.theme = "pet"; saveCfg(); applyTheme(); render();
    check("brand: the PET theme names the device — PET, Version 1.0", logoEl.textContent === "PET" && tagEl.textContent === "Version 1.0" && barEl.textContent === "PET | Version 1.0", logoEl.textContent + " / " + tagEl.textContent + " / " + barEl.textContent);
    CONFIG.theme = "nocturne"; saveCfg(); applyTheme(); render();
    check("brand: leaving the theme restores the Apex branding exactly", logoEl.textContent === "APEX" && tagEl.textContent === "Powered by Navi" && barEl.textContent === "Apex | Powered by Navi", logoEl.textContent + " / " + tagEl.textContent);
  `,
  "boot-pet-brand": PRELUDE + `
    var logoEl2 = document.querySelector(".logo");
    check("brand: a saved pet config boots with the device already named", !!logoEl2 && logoEl2.textContent === "PET" && document.getElementById("tagline").textContent === "Version 1.0", logoEl2 ? logoEl2.textContent : "no logo");
  `
};

/* ---------------- main ---------------- */
function main() {
  const html = fs.readFileSync(HTML_PATH, "utf8");
  const scripts = [];
  const re = /<script(?:\s+src="([^"]+)")?\s*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) scripts.push({ name: m[1], code: fs.readFileSync(path.join(path.dirname(HTML_PATH), m[1]), "utf8") });
    else if (m[2].trim()) scripts.push({ name: "inline", code: m[2] });
  }
  let seed = null;
  try { seed = process.env.PET_SEED ? JSON.parse(process.env.PET_SEED) : null; } catch (e) {}
  const ctx = buildContext(seed);
  for (const s of scripts) {
    try { vm.runInContext(s.code, ctx, { filename: s.name }); }
    catch (e) { /* a script's load-time noise is the app's own; the send harness absorbs it the same way */ }
  }
  const driver = DRIVERS[SCENARIO];
  if (!driver) { console.log(JSON.stringify({ scenario: SCENARIO, fatal: "unknown scenario", results: [] })); process.exit(2); }
  (async () => {
    await new Promise(r => setTimeout(r, 350));
    try { await vm.runInContext("(async () => {\n" + driver + "\n})()", ctx, { filename: "driver.js" }); }
    catch (e) {
      console.log(JSON.stringify({ scenario: SCENARIO, fatal: String(e && e.stack || e), results: [] }));
      process.exit(2);
    }
    await new Promise(r => setTimeout(r, 50));
    const R = vm.runInContext("globalThis.__R || []", ctx);
    console.log(JSON.stringify({ scenario: SCENARIO, results: R }));
    process.exit(0);
  })();
}
main();
