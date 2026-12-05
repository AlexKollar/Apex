#!/usr/bin/env node
/* page_send_harness.js — v0.9.2e page bench harness.
 *
 * Drives the REAL app/index.html script (extracted verbatim) in
 * a Node vm context behind a permissive fake DOM and a scripted
 * fetch, and runs ONE scenario per process. The page's own
 * functions and state are the units under test — sendChat,
 * liveChat, readChatStream, presenceState, render, goView,
 * routePillHtml — nothing is re-implemented here. The fake DOM
 * absorbs chrome; the scripted fetch stands in for the bridge
 * with per-scenario answers (the bridge itself is benched
 * separately, against its real code, in send_path_bench.py).
 *
 * Usage: node tests/page_send_harness.js <index.html> <scenario>
 * Prints: {"scenario": ..., "results": [{label, pass, evidence}]}
 */
"use strict";
const fs = require("fs");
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
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; }
  hasAttribute(k) { return k in this._attrs; }
  removeAttribute(k) { delete this._attrs[k]; }
  appendChild(c) { if (c) { c.parentNode = this; c.parentElement = this; this.children.push(c); } return c; }
  insertBefore(c) { return this.appendChild(c); }
  prepend(c) { return this.appendChild(c); }
  removeChild(c) { return c; }
  remove() {}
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
  const doc = {
    body,
    documentElement: new FakeEl("html"),
    head: new FakeEl("head"),
    activeElement: null,
    hidden: false,
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, new FakeEl("div"));
      return byId.get(id);
    },
    createElement(tag) { return new FakeEl(tag); },
    createTextNode(t) { const e = new FakeEl("#text"); e.textContent = String(t); return e; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementsByTagName() { return []; },
    addEventListener() {},
    removeEventListener() {}
  };
  return doc;
}

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear()
  };
}

/* ---------------- scripted fetch ---------------- */
const CALLS = [];
function jsonRes(body, status, ct) {
  status = status || 200;
  return {
    status, ok: status >= 200 && status < 300,
    headers: { get: (h) => (String(h).toLowerCase() === "content-type" ? (ct || "application/json") : null) },
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body))
  };
}
function streamRes(frames, end, frameDelay) {
  let i = 0;
  const enc = new TextEncoder();
  const reader = {
    read() {
      if (i < frames.length) {
        const f = frames[i++];
        const deliver = () => ({ done: false, value: enc.encode(f) });
        if (frameDelay) return new Promise(res => setTimeout(() => res(deliver()), frameDelay));
        return Promise.resolve(deliver());
      }
      if (end === "hang") return new Promise(() => {});
      if (end === "error") return Promise.reject(new Error("stream broke mid-turn (bench)"));
      return Promise.resolve({ done: true });
    },
    cancel() { return Promise.resolve(); }
  };
  return {
    status: 200, ok: true,
    headers: { get: (h) => (String(h).toLowerCase() === "content-type" ? "application/x-ndjson" : null) },
    body: { getReader: () => reader },
    json: async () => { throw new Error("not json"); },
    text: async () => frames.join("")
  };
}
function behave(b, opts) {
  if (!b) return Promise.resolve(jsonRes({ ok: true }));
  if (b.kind === "reject") return Promise.reject(new Error(b.msg || "fetch failed (bench)"));
  if (b.kind === "hang") {
    return new Promise((resolve, reject) => {
      if (opts && opts.signal) opts.signal.addEventListener("abort", () => reject(Object.assign(new Error("The operation was aborted (bench)"), { name: "AbortError" })));
    });
  }
  if (b.kind === "delay") return new Promise(res => setTimeout(() => res(behave(b.then, opts)), b.ms));
  if (b.kind === "json") return Promise.resolve(jsonRes(b.body, b.status));
  if (b.kind === "nonjson") {
    return Promise.resolve({
      status: 200, ok: true,
      headers: { get: (h) => (String(h).toLowerCase() === "content-type" ? "text/html" : null) },
      json: async () => { throw new SyntaxError("Unexpected token < in JSON (bench)"); },
      text: async () => "<html>not json</html>"
    });
  }
  if (b.kind === "stream") return Promise.resolve(streamRes(b.frames, b.end || "done", b.frameDelay || 0));
  return Promise.resolve(jsonRes({ ok: true }));
}
function makeFetch(plan) {
  const queues = {};
  for (const k of Object.keys(plan)) queues[k] = plan[k].slice();
  function next(kind, opts) {
    const q = queues[kind];
    if (!q || !q.length) return behave(null, opts);
    const b = q.length > 1 ? q.shift() : q[0];
    return behave(b, opts);
  }
  return function (url, opts) {
    url = String(url);
    CALLS.push(url);
    if (url.indexOf("/api/status") === 0) return next("status", opts);
    if (url.indexOf("/api/chat/route") === 0) return next("route", opts);
    if (url === "/api/chat") return next("chat", opts);
    if (url.indexOf("/api/shell/session") === 0) return next("shellsession", opts);
    if (url === "/api/shell") return next("shell", opts);
    return Promise.resolve(jsonRes({ ok: true }));
  };
}

/* ---------------- status payloads ---------------- */
const BRIDGE_STAMP = { bridge: "2026-12-05.95", buildSeq: 95, version: "0.9.2", versionStatus: "edge" };
function statusWith(engine, llamafileUp, modelState) {
  return Object.assign({}, BRIDGE_STAMP, {
    llamafile_reachable: !!llamafileUp,
    modelState: modelState || (llamafileUp ? "ready" : "unreachable"),
    engine,
    mesh: { enabled: true, role: "both" },
    sudo: { enabled: false }
  });
}
const ENGINE_MESH = { source: "mesh", chipText: "Mesh · Neo-Arcadia", present: false, pending: null, lendingPeers: [{ name: "Neo-Arcadia", nodeId: "gw" }], lenderUp: true, emptyText: "" };
const ENGINE_LOCAL = { source: "local", chipText: "Local", present: true, pending: null, lendingPeers: [], lenderUp: false, emptyText: "" };
const ENGINE_NONE = { source: "none", chipText: "None — no engine yet", present: false, pending: null, lendingPeers: [], lenderUp: false, emptyText: "Navi isn't running on this seat yet." };
const MESH_STATUS = statusWith(ENGINE_MESH, false);
const LOCAL_UP_STATUS = statusWith(ENGINE_LOCAL, true);
const LOCAL_DOWN_STATUS = statusWith(ENGINE_LOCAL, false);
const NONE_STATUS = statusWith(ENGINE_NONE, false);

function streamFinal(payload) {
  return { kind: "stream", frames: [
    JSON.stringify({ frame: "working", started: "2026-12-05T00:00:00Z" }) + "\n",
    JSON.stringify({ frame: "final", status: 200, payload }) + "\n"
  ], end: "done" };
}

/* ---------------- plans per scenario ---------------- */
function planFor(scenario) {
  switch (scenario) {
    case "mesh-send":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               chat: [streamFinal({ reply: "Borrowed and answered.", mode: "model", mesh: { servedBy: "mesh", node: "Neo-Arcadia" } }),
                      streamFinal({ reply: "Second answer.", mode: "model", mesh: { servedBy: "mesh", node: "Neo-Arcadia" } })] };
    case "local-stopped":
      return { status: [{ kind: "json", body: LOCAL_DOWN_STATUS }],
               chat: [{ kind: "json", body: { modelState: "unreachable" } }] };
    case "local-running":
      return { status: [{ kind: "json", body: LOCAL_UP_STATUS }],
               chat: [streamFinal({ reply: "Local answer.", mode: "model" })] };
    case "shell-session-fail":
      return { status: [{ kind: "json", body: NONE_STATUS }],
               shellsession: [{ kind: "reject", msg: "session door dead (bench)" }] };
    case "stream-stall":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               chat: [{ kind: "stream", frames: [JSON.stringify({ frame: "working" }) + "\n", JSON.stringify({ frame: "working" }) + "\n"], end: "hang" },
                      streamFinal({ reply: "Back again.", mode: "model", mesh: { servedBy: "mesh", node: "Neo-Arcadia" } })] };
    case "stream-error":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               chat: [{ kind: "stream", frames: [JSON.stringify({ frame: "working" }) + "\n"], end: "error" }] };
    case "send-navigate":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               chat: [{ kind: "stream", frameDelay: 220, frames: [
                 JSON.stringify({ frame: "working" }) + "\n",
                 JSON.stringify({ frame: "working" }) + "\n",
                 JSON.stringify({ frame: "final", status: 200, payload: { reply: "Slow answer.", mode: "model", mesh: { servedBy: "mesh", node: "Neo-Arcadia" } } }) + "\n"
               ], end: "done" }] };
    case "double-send":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               chat: [streamFinal({ reply: "One.", mode: "model" }), streamFinal({ reply: "Two.", mode: "model" })] };
    case "render-fault":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "cold-delayed": {
      const delayed = [];
      for (let i = 0; i < 8; i++) delayed.push({ kind: "reject", msg: "bridge not up yet (bench)" });
      delayed.push({ kind: "json", body: MESH_STATUS });
      return { status: delayed };
    }
    case "cold-late": {
      const rejects = [];
      for (let i = 0; i < 40; i++) rejects.push({ kind: "reject", msg: "bridge down (bench)" });
      rejects.push({ kind: "json", body: MESH_STATUS });
      return { status: rejects };
    }
    case "pill-governed":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               route: [{ kind: "json", body: { ok: true, chatId: "1",
                 route: { mode: "federation", fedinetId: "f1", name: "Row Mesh" },
                 effective: { mode: "local" }, automatic: false, engineGoverned: "local",
                 available: { mesh: true, fedinets: [{ id: "f1", name: "Row Mesh" }] } } }] };
    default:
      return {};
  }
}

/* ---------------- context + drivers ---------------- */
function buildContext(plan) {
  const doc = makeDocument();
  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, TextDecoder, AbortController, URL, Blob: class Blob {},
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    document: doc,
    location: { href: "http://127.0.0.1:8675/", origin: "http://127.0.0.1:8675", hash: "", search: "", reload() {} },
    navigator: { userAgent: "page-send-harness", standalone: false, clipboard: { writeText: async () => {} }, mediaDevices: {}, serviceWorker: { register: async () => ({}) } },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    fetch: makeFetch(plan),
    open: () => null,
    FileReader: class FileReader {},
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    __CALLS: CALLS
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

const DRIVER_PRELUDE = `
var R = [];
function check(label, cond, ev) { R.push({ label: label, pass: !!cond, evidence: String(ev === undefined ? "" : ev) }); }
globalThis.__R = R;
var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
async function until(fn, timeout) { var t0 = Date.now(); while (Date.now() - t0 < timeout) { var v = false; try { v = fn(); } catch (e) {} if (v) return true; await sleep(25); } return false; }
function naviText(t) { return messages.some(function (m) { return m.who === "NAVI" && m.text === t; }); }
function shellCalls() { return __CALLS.filter(function (u) { return u === "/api/shell"; }).length; }
function chatCalls() { return __CALLS.filter(function (u) { return u === "/api/chat"; }).length; }
`;

const DRIVERS = {
  "mesh-send": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("engine truth is Mesh", engineLive && engineLive.source === "mesh", engineLive && engineLive.source);
    goView("Chat");
    sendChat("Are you there?");
    check("mesh send: borrowed reply landed", await until(function () { return naviText("Borrowed and answered."); }, 4000));
    check("mesh send: /api/shell never called", shellCalls() === 0, "shell calls=" + shellCalls());
    check("mesh send: thinking cleared", naviThinking === false);
    check("mesh send: no model-state notice", modelStateNotice === null, JSON.stringify(modelStateNotice));
    sendChat("And once more?");
    check("mesh send: second send answers too", await until(function () { return naviText("Second answer."); }, 4000));
    check("mesh send: thinking cleared after second", naviThinking === false);
  `,
  "local-stopped": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("local engine truth", engineLive && engineLive.source === "local", engineLive && engineLive.source);
    check("local server is stopped", llama.status === "stopped", llama.status);
    goView("Chat");
    sendChat("Are you there?");
    check("local stopped: named model state paints", await until(function () { return !!modelStateNotice; }, 4000), JSON.stringify(modelStateNotice));
    check("local stopped: the state is 'unreachable'", modelStateNotice && modelStateNotice.state === "unreachable", modelStateNotice && modelStateNotice.state);
    check("local stopped: /api/shell never called", shellCalls() === 0, "shell calls=" + shellCalls());
    check("local stopped: no SHELL block filed", !messages.some(function (m) { return m.who === "SHELL"; }));
    check("local stopped: thinking cleared", naviThinking === false);
    sendChat("Trying again");
    check("local stopped: second send reaches the same named state", await until(function () { return chatCalls() >= 2 && naviThinking === false && !!modelStateNotice; }, 4000), "chat calls=" + chatCalls());
    check("local stopped: thinking cleared after second", naviThinking === false);
  `,
  "local-running": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("local server running", llama.status === "running", llama.status);
    goView("Chat");
    sendChat("Are you there?");
    check("local running: reply landed", await until(function () { return naviText("Local answer."); }, 4000));
    check("local running: /api/shell never called", shellCalls() === 0);
    check("local running: thinking cleared", naviThinking === false);
  `,
  "shell-session-fail": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Chat");
    chatMode = "cli"; persistChatMode();
    sendChat("ls -la");
    check("cli line: the session failure is NAMED in the thread", await until(function () {
      return messages.some(function (m) { return m.shell && m.shell.events && m.shell.events.some(function (e) { return /could not be opened|could not reach the shell session/.test(e.text || ""); }); });
    }, 4000), JSON.stringify(messages.map(function (m) { return m.who; })));
    check("cli line: never fell back to the one-shot shell door", shellCalls() === 0, "shell calls=" + shellCalls());
    check("cli line: no fake exec output filed", !messages.some(function (m) { return m.exec; }));
    chatMode = "navi"; persistChatMode();
    goView("Settings");
    check("after the failure: navigation works", view === "Settings" && mainEl.innerHTML.indexOf("Settings") !== -1);
  `,
  "stream-stall": `
    CHAT_STREAM_STALL_MS = 250;
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Chat");
    sendChat("Are you there?");
    check("stall: send reaches the named delivery failure", await until(function () { return !!modelStateNotice; }, 5000), JSON.stringify(modelStateNotice));
    check("stall: the state is 'delivery-failed'", modelStateNotice && modelStateNotice.state === "delivery-failed", modelStateNotice && modelStateNotice.state);
    check("stall: thinking cleared (no freeze)", naviThinking === false);
    sendChat("Once more, properly");
    check("stall: send after the failure answers", await until(function () { return naviText("Back again."); }, 4000));
    check("stall: thinking cleared after recovery", naviThinking === false);
  `,
  "stream-error": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Chat");
    sendChat("Are you there?");
    check("mid-turn break: named state paints", await until(function () { return !!modelStateNotice; }, 4000), JSON.stringify(modelStateNotice));
    check("mid-turn break: thinking cleared", naviThinking === false);
    goView("Settings");
    check("mid-turn break: navigation works after", view === "Settings" && mainEl.innerHTML.indexOf("Settings") !== -1);
    goView("Chat");
    check("mid-turn break: composer is back", mainEl.innerHTML.indexOf("chat-in") !== -1);
  `,
  "send-navigate": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Chat");
    sendChat("A slow question");
    goView("Settings");
    check("send-then-navigate: the view switched mid-send", view === "Settings" && mainEl.innerHTML.indexOf("Settings") !== -1);
    check("send-then-navigate: the reply still landed", await until(function () { return naviText("Slow answer."); }, 5000));
    check("send-then-navigate: thinking cleared", naviThinking === false);
    goView("Chat");
    check("send-then-navigate: back to Chat with composer", mainEl.innerHTML.indexOf("chat-in") !== -1);
  `,
  "double-send": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Chat");
    sendChat("First question");
    sendChat("Second question");
    check("double-send: both replies landed", await until(function () { return naviText("One.") && naviText("Two."); }, 5000),
      JSON.stringify(messages.filter(function (m) { return m.who === "NAVI"; }).map(function (m) { return m.text; })));
    check("double-send: thinking cleared", naviThinking === false);
    goView("Settings");
    check("double-send: navigation works after", view === "Settings");
  `,
  "render-fault": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Chat");
    check("fault: Chat renders whole first", mainEl.innerHTML.indexOf("chat-in") !== -1);
    messages = null;
    render();
    check("fault: a throwing builder paints the fallback pane", mainEl.innerHTML.indexOf("could not be built") !== -1, mainEl.innerHTML.slice(0, 120));
    check("fault: the fallback names the view", mainEl.innerHTML.indexOf("Chat could not be built") !== -1);
    messages = [];
    goView("Settings");
    check("fault: navigation to another view works", view === "Settings" && mainEl.innerHTML.indexOf("Settings") !== -1);
    goView("Chat");
    check("fault: the failed view renders again once healed", mainEl.innerHTML.indexOf("chat-in") !== -1);
  `,
  "cold-delayed": `
    check("factory stamp: version is the build's, pre-status", CONFIG.version === "0.9.2", CONFIG.version);
    await sleep(250);
    check("boot state: status not yet seen during the outage", statusSeen === false, "statusSeen=" + statusSeen);
    check("boot state: presence is waking, not disconnected", /Waking up/.test(presenceState().text), presenceState().text);
    check("boot: delayed status lands without a reload", await until(function () { return statusSeen; }, 15000));
    check("boot: presence now reads the engine truth", presenceState().text === presenceText, presenceState().text);
    var nv = document.getElementById("nav-version-val");
    check("boot: footer carries the build version", !!nv && nv.textContent.indexOf("0.9.2") !== -1, nv && nv.textContent);
    goView("Chat");
    check("boot: full Chat UI (composer, no CLI banner)", mainEl.innerHTML.indexOf("chat-in") !== -1 && mainEl.innerHTML.indexOf("Command-line mode") === -1);
  `,
  "cold-late": `
    BOOT_STATUS_DELAYS = [10, 10, 10, 10, 10];
    check("late bridge: the named unreachable state is reached", await until(function () { return bridgeUnreachable; }, 6000));
    check("late bridge: presence names the bridge", /bridge hasn't answered/.test(presenceState().text), presenceState().text);
    check("late bridge: it still lands when the bridge answers", await until(function () { return statusSeen; }, 6000));
    check("late bridge: presence recovers", presenceState().text === presenceText, presenceState().text);
    goView("Chat");
    check("late bridge: full Chat UI arrives", mainEl.innerHTML.indexOf("chat-in") !== -1 && mainEl.innerHTML.indexOf("Command-line mode") === -1);
  `,
  "pill-governed": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Chat");
    refreshChatRoute();
    check("pill: route answer arrived", await until(function () { return !!chatRoute; }, 4000));
    var h = routePillHtml();
    check("pill: the face is Local under a Local engine source", h.indexOf(">Local<") !== -1, h.slice(0, 200));
    check("pill: the face is NOT the stored FediNet", h.indexOf(">FediNet<") === -1 && h.indexOf(">Auto · FediNet<") === -1);
    check("pill: the label names the governing source", h.indexOf("engine source is Local") !== -1);
  `
};

async function main() {
  const html = fs.readFileSync(HTML_PATH, "utf8");
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) { console.log(JSON.stringify({ scenario: SCENARIO, fatal: "no script block", results: [] })); process.exit(2); }
  const ctx = buildContext(planFor(SCENARIO));
  try {
    vm.runInContext(m[1], ctx, { filename: "app-index-script.js" });
  } catch (e) {
    console.log(JSON.stringify({ scenario: SCENARIO, fatal: "page script failed to load: " + String(e && e.message || e) + " || " + String(e && e.stack || "").split("\n").slice(1, 4).join(" | "), results: [] }));
    process.exit(2);
  }
  const driver = DRIVER_PRELUDE + "\nglobalThis.__done = (async function () {\n" + (DRIVERS[SCENARIO] || "") + "\n})();\n";
  try {
    vm.runInContext(driver, ctx, { filename: "driver.js" });
    await ctx.__done;
  } catch (e) {
    console.log(JSON.stringify({ scenario: SCENARIO, fatal: "driver failed: " + String(e && e.stack || e).split("\n").slice(0, 4).join(" | "), results: ctx.__R || [] }));
    process.exit(2);
  }
  console.log(JSON.stringify({ scenario: SCENARIO, results: ctx.__R || [], calls: CALLS.length }));
  process.exit(0);
}
main();
