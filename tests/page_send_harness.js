#!/usr/bin/env node
/* page_send_harness.js — v0.9.2e page bench harness.
 *
 * Drives the REAL dashboard scripts (index.html's, then app/js, in order) in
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
    _listeners: {},
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, new FakeEl("div"));
      return byId.get(id);
    },
    createElement(tag) { return new FakeEl(tag); },
    createTextNode(t) { const e = new FakeEl("#text"); e.textContent = String(t); return e; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementsByTagName() { return []; },
    addEventListener(type, fn) { (doc._listeners[type] = doc._listeners[type] || []).push(fn); },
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
const DETAILS = [];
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
  if (b.kind === "bytes") return Promise.resolve({
    status: 200, ok: true,
    headers: { get: (h) => (String(h).toLowerCase() === "content-type" ? "application/zip" : null) },
    arrayBuffer: async () => new Uint8Array([80, 75, 3, 4, 20, 0]).buffer,
    json: async () => { throw new Error("not json"); },
    text: async () => ""
  });
  return Promise.resolve(jsonRes({ ok: true }));
}
function makeFetch(plan) {
  const queues = {};
  for (const k of Object.keys(plan)) queues[k] = plan[k].slice();
  function next(kind, opts) {
    const q = queues[kind];
    if (!q || !q.length) {
      // The GitHub state call's standing answer is a valid
      // payload (the Settings → GitHub tab renders it whole);
      // a bare {ok:true} is not a payload the card can read.
      if (kind === "github") return Promise.resolve(jsonRes(GITHUB_PAYLOAD));
      return behave(null, opts);
    }
    const b = q.length > 1 ? q.shift() : q[0];
    return behave(b, opts);
  }
  return function (url, opts) {
    url = String(url);
    CALLS.push(url);
    DETAILS.push({ url, method: (opts && opts.method) || "GET", body: (opts && opts.body) || "" });
    if (url.indexOf("/api/status") === 0) return next("status", opts);
    if (url.indexOf("/api/chat/route") === 0) return next("route", opts);
    if (url === "/api/chat") return next("chat", opts);
    if (url.indexOf("/api/shell/session") === 0) return next("shellsession", opts);
    if (url === "/api/shell") return next("shell", opts);
    if (url.indexOf("/api/rowaccount/signin/start") === 0) return next("rastart", opts);
    if (url.indexOf("/api/rowaccount") === 0) return next("rowaccount", opts);
    if (url.indexOf("/api/github/issues") === 0) return next("ghissues", opts);
    if (url.indexOf("/api/github/pulse") === 0) return next("ghpulse", opts);
    if (url === "/api/github") return next("github", opts);
    if (url === "/api/open") return next("open", opts);
    if (url.indexOf("/api/vault/export") === 0) return next("vaultexport", opts);
    if (url.indexOf("/api/downloads/save") === 0) return next("downloadsave", opts);
    if (url === "/api/voice/ptt/start") return next("pttstart", opts);
    if (url === "/api/voice/ptt/stop") return next("pttstop", opts);
    if (url === "/api/voice/stt") return next("stt", opts);
    if (url === "/api/voice/mic-report") return next("micreport", opts);
    if (url.indexOf("/api/guardian/state") === 0) return next("guardian", opts);
    return Promise.resolve(jsonRes({ ok: true }));
  };
}

/* ---------------- status payloads ---------------- */
const BRIDGE_STAMP = { bridge: "2026-12-06.105", buildSeq: 105, version: "0.10.5", versionStatus: "edge" };
function statusWith(engine, llamafileUp, modelState) {
  return Object.assign({}, BRIDGE_STAMP, {
    llamafile_reachable: !!llamafileUp,
    modelState: modelState || (llamafileUp ? "ready" : "unreachable"),
    engine,
    mesh: { enabled: true, role: "both" },
    sudo: { enabled: false }
  });
}
const ENGINE_MESH = { source: "mesh", chipText: "Mesh · Neo-Arcadia", present: false, pending: null, lendingPeers: [{ name: "Neo-Arcadia", nodeId: "gw" }], lenderUp: true, emptyText: "",
  effective: { state: "mesh-serving", name: "Neo-Arcadia", detail: "" } };
const ENGINE_LOCAL_UP = { source: "local", chipText: "Local", present: true, pending: null, lendingPeers: [], lenderUp: false, emptyText: "",
  effective: { state: "local-serving", name: "", detail: "" } };
const ENGINE_LOCAL_DOWN = { source: "local", chipText: "Local", present: true, pending: null, lendingPeers: [], lenderUp: false, emptyText: "",
  effective: { state: "local-down", name: "", detail: "Her local engine is installed but not running. What you type runs as a shell command and you get the system output. Start the model from the status column to bring Navi back." } };
const ENGINE_NONE = { source: "none", chipText: "None — no engine yet", present: false, pending: null, lendingPeers: [], lenderUp: false, emptyText: "Navi isn't running on this seat yet.",
  effective: { state: "none", name: "", detail: "No engine source is chosen on this seat. What you type runs as a shell command and you get the system output. Choose an engine in Settings → Engine — or let the Mesh lend one — to bring Navi here." } };
const ENGINE_JOINING = { source: "mesh", chipText: "Mesh · Neo-Arcadia", present: false, pending: { kind: "borrow" }, lendingPeers: [{ name: "Neo-Arcadia", nodeId: "gw" }], lenderUp: false, emptyText: "",
  effective: { state: "mesh-joining", name: "Neo-Arcadia", detail: "Joining the Mesh — Neo-Arcadia is being reached. What you type is a question for Navi; it is never run as a command." } };
const ENGINE_MESH_DOWN = { source: "mesh", chipText: "Mesh · Neo-Arcadia", present: false, pending: null, lendingPeers: [{ name: "Neo-Arcadia", nodeId: "gw" }], lenderUp: false, emptyText: "",
  effective: { state: "mesh-down", name: "Neo-Arcadia", detail: "Neo-Arcadia isn't answering over the Mesh right now, so no model can answer. What you type is still a question for Navi — it is never run as a command; the bridge answers with the Mesh state until the road is back." } };
const MESH_STATUS = statusWith(ENGINE_MESH, false);
const LOCAL_UP_STATUS = statusWith(ENGINE_LOCAL_UP, true);
const LOCAL_DOWN_STATUS = statusWith(ENGINE_LOCAL_DOWN, false);
const NONE_STATUS = statusWith(ENGINE_NONE, false);
const JOINING_STATUS = statusWith(ENGINE_JOINING, false);
const MESHDOWN_STATUS = statusWith(ENGINE_MESH_DOWN, false);

function streamFinal(payload) {
  return { kind: "stream", frames: [
    JSON.stringify({ frame: "working", started: "2026-12-05T00:00:00Z" }) + "\n",
    JSON.stringify({ frame: "final", status: 200, payload }) + "\n"
  ], end: "done" };
}

/* ---------------- plans per scenario ---------------- */
const ROW_PAYLOAD = { ok: true, issuer: "https://git.nocturnerow.com", clientId: "bench-client-id", clientIdConfigured: true, redirectUri: "http://127.0.0.1:8675/api/rowaccount/callback", linked: false, link: null, pending: null };
const GITHUB_PAYLOAD = { ok: true, repoUrl: "https://github.com/AlexKollar/Apex", issuesUrl: "https://github.com/AlexKollar/Apex/issues", clientId: "bench-gh-client", clientIdConfigured: true, signedIn: false, login: "", backupRepo: "navi-backup", backupPrivate: true, backupItems: ["soul", "memory"], intervalDays: 1, lastBackupAt: null, lastBackupFileCount: null, lastBackupResult: "", lastImportAt: null, lastImportResult: "", hasBackup: false, identities: null };
const AUTH_URL = "https://git.nocturnerow.com/oauth/authorize?client_id=bench-client-id&response_type=code&state=benchstate";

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
    case "rowcard-delayed":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               rowaccount: [{ kind: "delay", ms: 600, then: { kind: "json", body: ROW_PAYLOAD } }] };
    case "rowcard-hung":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               rowaccount: [{ kind: "hang" }] };
    case "rowcard-reject":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               rowaccount: [{ kind: "reject", msg: "bridge down (bench)" }, { kind: "reject", msg: "bridge down (bench)" }, { kind: "reject", msg: "bridge down (bench)" }, { kind: "json", body: ROW_PAYLOAD }] };
    case "rowcard-navigate":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               rowaccount: [{ kind: "delay", ms: 700, then: { kind: "json", body: ROW_PAYLOAD } }] };
    case "rowcard-double-mount":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               rowaccount: [{ kind: "delay", ms: 800, then: { kind: "json", body: ROW_PAYLOAD } }] };
    case "breakout-row":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               rowaccount: [{ kind: "json", body: ROW_PAYLOAD }],
               rastart: [{ kind: "json", body: { ok: true, authorizeUrl: AUTH_URL } }],
               open: [{ kind: "json", body: { ok: true, url: AUTH_URL } }] };
    case "breakout-row-fail":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               rowaccount: [{ kind: "json", body: ROW_PAYLOAD }],
               rastart: [{ kind: "json", body: { ok: true, authorizeUrl: AUTH_URL } }],
               open: [{ kind: "json", body: { ok: false, error: "no browser could be opened on this seat (bench)" } }] };
    case "breakout-link":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               open: [{ kind: "json", body: { ok: true } }] };
    case "breakout-link-fail":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               open: [{ kind: "json", body: { ok: false, error: "xdg-open could not open a browser on this seat (bench)" } }] };
    case "breakout-internal":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "flicker-poll":
      return { status: [{ kind: "json", body: MESH_STATUS }, { kind: "json", body: MESH_STATUS }, { kind: "json", body: MESH_STATUS }, { kind: "json", body: MESH_STATUS }] };
    case "flicker-entrance":
      return { status: [{ kind: "json", body: MESH_STATUS }, { kind: "json", body: MESH_STATUS }] };
    case "flicker-scroll":
      return { status: [{ kind: "json", body: MESH_STATUS }, { kind: "json", body: MESH_STATUS }] };
    case "flicker-guardian":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               guardian: [{ kind: "json", body: { enabled: true, level: "watch" } },
                          { kind: "json", body: { enabled: true, level: "watch" } },
                          { kind: "json", body: { enabled: true, level: "watch" } },
                          { kind: "json", body: { enabled: true, level: "strict" } }] };
    case "studio-nav":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "docs-acl-fail":
    case "docs-acl-toast":
    case "docs-invoke-ok":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "vault-export-shell":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               vaultexport: [{ kind: "bytes" }],
               downloadsave: [{ kind: "json", body: { ok: true, path: "/home/bench/Downloads/apex-vault-export.zip" } }] };
    case "vault-export-shell-fail":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               vaultexport: [{ kind: "bytes" }],
               downloadsave: [{ kind: "json", body: { ok: false, error: "the Downloads folder is not writable (bench)" } }] };
    case "vault-export-browser":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "ptt-shell":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               pttstart: [{ kind: "json", body: { ok: true, recording: true } }],
               pttstop: [{ kind: "json", body: { ok: true, text: "the bridge heard me", seconds: 1.2, bytes: 38444 } }] };
    case "ptt-shell-fail":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               pttstart: [{ kind: "json", body: { ok: false, error: "the bridge could not open a microphone: no input device (bench)" } }] };
    case "ptt-browser":
      return { status: [{ kind: "json", body: MESH_STATUS }],
               stt: [{ kind: "json", body: { ok: true, text: "the browser heard me" } }] };
    case "ptt-empty":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "ptt-pyshell":
    case "ptt-pyshell-fail":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "presented-mesh":
      return { status: [{ kind: "json", body: MESH_STATUS }] };
    case "presented-joining":
      return { status: [{ kind: "json", body: JOINING_STATUS }] };
    case "presented-meshdown":
      return { status: [{ kind: "json", body: MESHDOWN_STATUS }] };
    case "presented-none":
      return { status: [{ kind: "json", body: NONE_STATUS }] };
    case "presented-localdown":
      return { status: [{ kind: "json", body: LOCAL_DOWN_STATUS }] };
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
/* v0.9.5e: the shell scenarios. In "reject" mode the stub
 * shell answers every invoke the way Tauri's ACL gate did
 * through v0.9.4e — with the framework's own sentence. In
 * "ok" mode it keeps the docs window's state the way the
 * real shell's commands do. Either way the page's REAL
 * invoke path (docsTauriInvoke and its catches) is what is
 * under test — only the shell on the other side of the IPC
 * is stood in for, and its answers are the field's. */
const TAURI_SCENARIOS = {
  "docs-acl-fail": "reject",
  "docs-acl-toast": "reject",
  "docs-invoke-ok": "ok",
  "vault-export-shell": "ok",
  "vault-export-shell-fail": "ok",
  "ptt-shell": "ok",
  "ptt-shell-fail": "ok"
};

/* v0.9.6e: the push-to-talk scenarios. The media stubs are
 * the bench's hands on the two recording roads: a counting
 * MediaRecorder (the shell scenarios assert it is NEVER
 * constructed; the browser scenario asserts it is), a
 * getUserMedia that grants a track-bearing fake stream, a
 * Blob whose size is the sum of its chunks, and a FileReader
 * that hands blobToB64 a data URL to slice. EMIT is the byte
 * size of the chunk the fake recorder produces at stop —
 * 0 is the field's own shape: a live stream, a granted mic,
 * and a zero-byte recording. */
const PTT_STUBS = {
  "ptt-shell": 0,
  "ptt-shell-fail": 0,
  "ptt-browser": 2048,
  "ptt-empty": 0,
  "ptt-pyshell": 0,
  "ptt-pyshell-fail": 0
};

/* v0.10.0e: the Python shell scenarios. The stub stands on
 * the far side of the injected shim's contract: __TAURI__
 * .core.invoke answering the shell's command set, and
 * __APEX_SHELL__ raised the way bridge_shim.js raises it.
 * In "fail" mode shell_ptt_start rejects with a STRING —
 * the shim rejects with the shell's own words, never an
 * Error object — and the page must name them as they came. */
const PYSHELL_SCENARIOS = {
  "ptt-pyshell": "ok",
  "ptt-pyshell-fail": "fail"
};

function buildContext(plan) {
  const doc = makeDocument();
  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, TextDecoder, AbortController, URL, btoa, atob, Blob: class Blob {},
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    document: doc,
    location: { href: "http://127.0.0.1:8675/", origin: "http://127.0.0.1:8675", hash: "", search: "", reload() {} },
    navigator: { userAgent: "page-send-harness", standalone: false, clipboard: { writeText: async () => {} }, mediaDevices: {}, serviceWorker: { register: async () => ({}) } },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    fetch: makeFetch(plan),
    WINOPEN: 0,
    open: () => { sandbox.WINOPEN++; return null; },
    FileReader: class FileReader {},
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    __CALLS: CALLS,
    __DETAILS: DETAILS,
    __DOC: doc
  };
  if (SCENARIO in PTT_STUBS) {
    const emit = PTT_STUBS[SCENARIO];
    const mr = { count: 0 };
    sandbox.__MR = mr;
    sandbox.Blob = class Blob {
      constructor(parts, opts) {
        this.parts = parts || [];
        this.size = this.parts.reduce((a, p) => a + (p && p.size ? p.size : 0), 0);
        this.type = (opts && opts.type) || "";
      }
    };
    sandbox.FileReader = class FileReader {
      readAsDataURL(blob) {
        this.result = "data:" + (blob.type || "audio/webm") + ";base64,QUJD";
        if (this.onload) this.onload();
      }
    };
    sandbox.MediaRecorder = class MediaRecorder {
      constructor(stream) { mr.count++; this.stream = stream; this.state = "inactive"; this.mimeType = "audio/webm"; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        if (emit > 0 && this.ondataavailable) this.ondataavailable({ data: { size: emit } });
        if (this.onstop) this.onstop();
      }
    };
    sandbox.navigator.mediaDevices = {
      getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] })
    };
  }
  const pmode = PYSHELL_SCENARIOS[SCENARIO];
  if (pmode) {
    const invokeCalls = [];
    const shellState = { docsOpen: false };
    sandbox.__INVOKE_CALLS = invokeCalls;
    sandbox.__APEX_SHELL__ = { python: true, ptt: true, shell: "0.10.5" };
    sandbox.__TAURI__ = { core: { invoke: (cmd, args) => {
      invokeCalls.push(cmd);
      if (cmd === "shell_ptt_start") {
        if (pmode === "fail") return Promise.resolve({ ok: false, error: "the shell could not open a microphone: PortAudio library not found (bench)" });
        return Promise.resolve({ ok: true, recording: true });
      }
      if (cmd === "shell_ptt_stop") return Promise.resolve({ ok: true, text: "the python shell heard me", seconds: 1.1, bytes: 38000, capped: false });
      if (cmd === "open_docs_window") { shellState.docsOpen = true; return Promise.resolve(null); }
      if (cmd === "close_docs_window") { shellState.docsOpen = false; return Promise.resolve(null); }
      if (cmd === "docs_window_open") return Promise.resolve(shellState.docsOpen);
      return Promise.resolve(null);
    } } };
  }
  const tmode = TAURI_SCENARIOS[SCENARIO];
  if (tmode) {
    const invokeCalls = [];
    const shellState = { docsOpen: false };
    sandbox.__INVOKE_CALLS = invokeCalls;
    sandbox.__TAURI__ = { core: { invoke: (cmd, args) => {
      invokeCalls.push(cmd);
      if (tmode === "reject") return Promise.reject(new Error("Command " + cmd + " not allowed by ACL"));
      if (cmd === "open_docs_window") { shellState.docsOpen = true; return Promise.resolve(null); }
      if (cmd === "close_docs_window") { shellState.docsOpen = false; return Promise.resolve(null); }
      if (cmd === "docs_window_open") return Promise.resolve(shellState.docsOpen);
      return Promise.resolve(null);
    } } };
  }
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
function rowCalls() { return __CALLS.filter(function (u) { return u === "/api/rowaccount"; }).length; }
function openDetails() { return __DETAILS.filter(function (d) { return d.url === "/api/open"; }); }
function openCalls() { return openDetails().length; }
function gotoGithubSettings() { settingsTab = "github"; goView("Settings"); }
function instrumentWrites(el) { var rec = { writes: 0 }; var v = el.innerHTML; Object.defineProperty(el, "innerHTML", { configurable: true, get: function () { return v; }, set: function (x) { rec.writes++; v = x; } }); return rec; }
function instrumentAdds(el) { var rec = { list: [] }; var orig = el.classList.add.bind(el.classList); el.classList.add = function () { for (var i = 0; i < arguments.length; i++) rec.list.push(arguments[i]); return orig.apply(null, arguments); }; return rec; }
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
    check("factory stamp: version is the build's, pre-status", CONFIG.version === "0.10.5", CONFIG.version);
    await sleep(250);
    check("boot state: status not yet seen during the outage", statusSeen === false, "statusSeen=" + statusSeen);
    check("boot state: presence is waking, not disconnected", /Waking up/.test(presenceState().text), presenceState().text);
    check("boot: delayed status lands without a reload", await until(function () { return statusSeen; }, 15000));
    check("boot: presence now reads the engine truth", presenceState().text === presenceText, presenceState().text);
    var nv = document.getElementById("nav-version-val");
    check("boot: footer carries the build version", !!nv && nv.textContent.indexOf("0.10.5") !== -1, nv && nv.textContent);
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
  "rowcard-delayed": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    gotoGithubSettings();
    check("card: first paint is the loading line", mainEl.innerHTML.indexOf("Loading Row Account state") !== -1);
    check("card: the delayed answer paints the real payload with NO navigation", await until(function () { return mainEl.innerHTML.indexOf("Sign in with your Row Account") !== -1; }, 5000));
    check("card: still on the Settings surface (no yank, no reload)", view === "Settings" && settingsTab === "github");
    check("card: the state is the bridge's payload", !!rowState && rowState.clientIdConfigured === true && rowState.clientId === "bench-client-id");
    check("card: fetch latch released", rowFetching === false);
    check("card: exactly one state call was needed", rowCalls() === 1, "calls=" + rowCalls());
  `,
  "rowcard-hung": `
    STATE_FETCH_TIMEOUT_MS = 300;
    STATE_FETCH_RETRY_DELAYS = [10, 10];
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    gotoGithubSettings();
    check("hung: the load reaches its NAMED failure within the bound", await until(function () { return mainEl.innerHTML.indexOf("did not answer the Row Account state call") !== -1; }, 6000));
    check("hung: the spinner is gone", mainEl.innerHTML.indexOf("Loading Row Account state") === -1);
    check("hung: a Retry act is painted", mainEl.innerHTML.indexOf("ra-retry") !== -1);
    check("hung: no simulated state dresses as the live answer", rowState === null, JSON.stringify(rowState));
    check("hung: the failure is recorded by name", typeof rowLoadError === "string" && rowLoadError.length > 0);
    check("hung: fetch latch released (a re-ask is possible)", rowFetching === false);
    check("hung: attempts were bounded (initial + 2 retries)", rowCalls() === 3, "calls=" + rowCalls());
  `,
  "rowcard-reject": `
    STATE_FETCH_RETRY_DELAYS = [10, 10];
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    gotoGithubSettings();
    check("reject: the named failure paints", await until(function () { return mainEl.innerHTML.indexOf("did not answer the Row Account state call") !== -1; }, 5000));
    check("reject: no simulated state dresses as the live answer", rowState === null);
    raRetry();
    check("reject: Retry recovers when the bridge answers", await until(function () { return mainEl.innerHTML.indexOf("Sign in with your Row Account") !== -1; }, 5000));
    check("reject: the recovered state is the real payload", !!rowState && rowState.clientId === "bench-client-id");
    check("reject: the failure is cleared", rowLoadError === "");
  `,
  "rowcard-navigate": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    gotoGithubSettings();
    goView("Chat");
    check("away: the operator is on Chat while the load is in flight", view === "Chat" && mainEl.innerHTML.indexOf("chat-in") !== -1);
    check("away: the settle lands in state without touching the view", await until(function () { return !!rowState; }, 5000));
    check("away: the current view is uncorrupted (still Chat, composer intact)", view === "Chat" && mainEl.innerHTML.indexOf("chat-in") !== -1);
    gotoGithubSettings();
    check("away: returning paints the standing payload at once", mainEl.innerHTML.indexOf("Sign in with your Row Account") !== -1);
    check("away: no second state call was needed", rowCalls() === 1, "calls=" + rowCalls());
  `,
  "rowcard-double-mount": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    gotoGithubSettings();
    goView("Chat"); gotoGithubSettings(); goView("Chat"); gotoGithubSettings();
    check("mounts: rapid in-out fired exactly ONE state call", rowCalls() === 1, "calls=" + rowCalls());
    check("mounts: the payload paints when it lands", await until(function () { return mainEl.innerHTML.indexOf("Sign in with your Row Account") !== -1; }, 5000));
    check("mounts: the latch is not wedged", rowFetching === false && !!rowState);
  `,
  "breakout-row": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    gotoGithubSettings();
    check("row hop: card state loaded", await until(function () { return !!rowState && rowState.clientIdConfigured; }, 4000));
    raSignInStart();
    check("row hop: the bridge was asked to open the authorize address", await until(function () { return openCalls() === 1; }, 4000), JSON.stringify(openDetails()));
    check("row hop: the act carries the authorize URL verbatim", openDetails().length === 1 && JSON.parse(openDetails()[0].body).url === "https://git.nocturnerow.com/oauth/authorize?client_id=bench-client-id&response_type=code&state=benchstate", openDetails().length ? openDetails()[0].body : "none");
    check("row hop: window.open was never used", WINOPEN === 0, "winopen=" + WINOPEN);
    check("row hop: the card claims the browser only after the bridge confirmed", rowAwaiting === true && /passport office/.test(rowMsg), rowMsg);
  `,
  "breakout-row-fail": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    gotoGithubSettings();
    check("row hop fail: card state loaded", await until(function () { return !!rowState && rowState.clientIdConfigured; }, 4000));
    raSignInStart();
    check("row hop fail: the named failure lands ON THE CARD", await until(function () { return /could not be opened in your browser/.test(rowMsg); }, 4000), rowMsg);
    check("row hop fail: the bridge's reason rides the message", /no browser could be opened on this seat/.test(rowMsg), rowMsg);
    check("row hop fail: no round-trip is left waiting", rowAwaiting === false && rowPollTimer === null);
    check("row hop fail: the message is an error, not a success", rowError === true);
  `,
  "breakout-link": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    openExternal("https://github.com/AlexKollar/Apex");
    check("link: the bridge open act fired", await until(function () { return openCalls() === 1; }, 4000), JSON.stringify(openDetails()));
    check("link: the act carries the address", openDetails().length === 1 && JSON.parse(openDetails()[0].body).url === "https://github.com/AlexKollar/Apex");
    check("link: window.open was never used", WINOPEN === 0, "winopen=" + WINOPEN);
    openGithubPageWindow("roadmap");
    check("link: the Roadmap tab rides the same act", await until(function () { return openCalls() === 2; }, 4000));
    check("link: the Roadmap address is the project's", openDetails().length === 2 && JSON.parse(openDetails()[1].body).url === NAVI_ROADMAP_URL, openDetails().length === 2 ? openDetails()[1].body : "none");
  `,
  "breakout-link-fail": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    openExternal("https://github.com/AlexKollar/Apex");
    check("link fail: the failure is announced on the toast", await until(function () {
      var t = document.getElementById("navi-toast");
      return !!t && /could not be opened in your browser/.test(t.textContent || "");
    }, 4000));
    check("link fail: the toast names the bridge's reason and the address", (function () {
      var t = document.getElementById("navi-toast");
      return !!t && /xdg-open could not open a browser/.test(t.textContent || "") && (t.textContent || "").indexOf("https://github.com/AlexKollar/Apex") !== -1;
    })(), document.getElementById("navi-toast") && document.getElementById("navi-toast").textContent);
  `,
  "breakout-internal": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("internal: an external https address IS a breakout", breakoutUrl("https://github.com/AlexKollar/Apex") === "https://github.com/AlexKollar/Apex", String(breakoutUrl("https://github.com/AlexKollar/Apex")));
    check("internal: a loopback bridge address is NOT a breakout", breakoutUrl("http://127.0.0.1:8675/api/vault/export") === null);
    check("internal: a relative address is NOT a breakout", breakoutUrl("/api/status") === null);
    check("internal: a fragment is NOT a breakout", breakoutUrl("#section") === null);
    check("internal: a file address is refused outright", breakoutUrl("file:///etc/passwd") === null);
    goView("Chat"); goView("Settings"); goView("Chat"); render();
    check("internal: plain navigation never fires the open act", openCalls() === 0, "open calls=" + openCalls());
  `,
  "flicker-poll": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("poll: the github card's state settled", await until(function () { return !!githubState; }, 4000));
    await sleep(200);
    var stW = instrumentWrites(statusEl);
    var pbW = instrumentWrites(presenceBarEl);
    pollStatus();
    await sleep(250);
    pollStatus();
    await sleep(250);
    check("poll: identical answers write NOTHING to the status column", stW.writes === 0, "writes=" + stW.writes);
    check("poll: identical answers write NOTHING to the presence bar", pbW.writes === 0, "writes=" + pbW.writes);
  `,
  "flicker-entrance": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    chats = [{ id: "c1", title: "Bench thread", messages: [
      { who: "YOU", text: "first question", ts: 1000 },
      { who: "NAVI", text: "first answer", ts: 2000 }] }];
    activeChatId = "c1"; messages = chats[0].messages;
    goView("Chat");
    check("entrance: a message's first appearance carries the fade", (mainEl.innerHTML.match(/msg-in/g) || []).length === 2, "fades=" + (mainEl.innerHTML.match(/msg-in/g) || []).length);
    var adds = instrumentAdds(mainEl);
    render();
    check("same-view: the entrance class is NOT replayed", adds.list.indexOf("view-in") === -1, adds.list.join(","));
    check("same-view: standing messages do NOT replay their fade", mainEl.innerHTML.indexOf("msg-in") === -1);
    messages.push({ who: "NAVI", text: "a fresh line", ts: 3000 });
    render();
    check("same-view: the NEW message carries the fade, the standing ones do not", (mainEl.innerHTML.match(/msg-in/g) || []).length === 1 && mainEl.innerHTML.indexOf("a fresh line") !== -1, "fades=" + (mainEl.innerHTML.match(/msg-in/g) || []).length);
    goView("WarRoom");
    check("view change: the entrance plays exactly once", adds.list.filter(function (c) { return c === "view-in"; }).length === 1, adds.list.join(","));
    render();
    check("view change: a same-view repaint after it stays still", adds.list.filter(function (c) { return c === "view-in"; }).length === 1, adds.list.join(","));
    goView("Settings");
    settingsTab = "github"; render();
    check("tab change: a Settings tab switch plays the entrance", adds.list.filter(function (c) { return c === "view-in"; }).length === 3, adds.list.join(","));
    render();
    check("tab change: a same-tab repaint stays still", adds.list.filter(function (c) { return c === "view-in"; }).length === 3, adds.list.join(","));
  `,
  "flicker-scroll": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    chats = [{ id: "c1", title: "Bench thread", messages: [
      { who: "YOU", text: "first question", ts: 1000 },
      { who: "NAVI", text: "first answer", ts: 2000 }] }];
    activeChatId = "c1"; messages = chats[0].messages;
    goView("Chat");
    var msgsEl = document.getElementById("msgs");
    msgsEl.scrollHeight = 1000; msgsEl.clientHeight = 300; msgsEl.offsetHeight = 300; msgsEl.scrollTop = 200;
    render();
    check("scroll: a background render preserves a scrolled-up position", msgsEl.scrollTop === 200, "scrollTop=" + msgsEl.scrollTop);
    msgsEl.scrollTop = 700;
    render();
    check("scroll: at the foot, a render follows to the foot", msgsEl.scrollTop === 1000, "scrollTop=" + msgsEl.scrollTop);
    msgsEl.scrollTop = 200; chatOwnSendPaint = true;
    render();
    check("scroll: the operator's own send follows to the foot (and consumes the flag)", msgsEl.scrollTop === 1000 && chatOwnSendPaint === false, "scrollTop=" + msgsEl.scrollTop + " flag=" + chatOwnSendPaint);
  `,
  "flicker-guardian": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Guardian");
    await sleep(300);
    var mw = instrumentWrites(mainEl);
    var settleTries = 0;
    while (guardianPaintKey === null && settleTries < 3) { fetchGuardianState(); await sleep(250); settleTries++; }
    check("guardian: the tick's paint key is established", guardianPaintKey !== null, "key=" + guardianPaintKey);
    var w0 = mw.writes;
    var sawIdenticalNoPaint = false, flippedWithOnePaint = false;
    for (var gi = 0; gi < 6 && !flippedWithOnePaint; gi++) {
      var before = mw.writes;
      fetchGuardianState();
      await sleep(250);
      if (guardianState && guardianState.level === "strict") flippedWithOnePaint = (mw.writes === before + 1);
      else if (mw.writes === before) sawIdenticalNoPaint = true;
    }
    check("guardian: an identical 3s tick renders NOTHING", sawIdenticalNoPaint, "writes=" + mw.writes);
    check("guardian: a changed answer paints exactly once", flippedWithOnePaint, "writes=" + mw.writes + " level=" + (guardianState && guardianState.level));
  `,
  "studio-nav": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    function allEls(el, out) { out.push(el); (el.children || []).forEach(function (c) { allEls(c, out); }); return out; }
    function studioBtn() { var found = null; allEls(document.getElementById("nav"), []).forEach(function (e) { if (!found && e.tagName === "BUTTON" && e.innerHTML && e.innerHTML.indexOf("Persona Studio") !== -1) found = e; }); return found; }
    navGroupsOpen.navi = true; syncNav();
    var b1 = studioBtn();
    check("studio nav: the entry paints in the expanded Navi group", !!b1, b1 ? b1.innerHTML.slice(0, 120) : "entry not found");
    check("studio nav: the entry's icon slot carries a glyph", !!b1 && /class='ic'><svg[^>]*>(?:(?!<\\/svg>)[\\s\\S])*<path/.test(b1.innerHTML), b1 ? b1.innerHTML.slice(0, 200) : "");
    syncNav();
    var b2 = studioBtn();
    check("studio nav: the glyph HOLDS across a nav rebuild", !!b2 && /class='ic'><svg[^>]*>(?:(?!<\\/svg>)[\\s\\S])*<path/.test(b2.innerHTML), b2 ? b2.innerHTML.slice(0, 200) : "");
    var missing = [];
    Object.keys(NAV_GROUPS).forEach(function (gid) { (NAV_GROUPS[gid].children || []).forEach(function (c) { var ic = navIcon(c[1] || c[0]); var resolved = !!ic && (/<(path|circle|rect|line|polyline|polygon)/.test(ic) || ic.indexOf("nav-ico-rowmask") !== -1); if (!resolved) missing.push(c[0]); }); });
    check("studio nav: EVERY nav entry resolves a non-empty glyph", missing.length === 0, "missing=" + missing.join(","));
    goView("PersonaStudio");
    check("studio view: the header mark paints with its asset", mainEl.innerHTML.indexOf("persona-studio-icon.webp") !== -1, mainEl.innerHTML.slice(0, 200));
    render();
    check("studio view: the header mark HOLDS across a re-render", mainEl.innerHTML.indexOf("persona-studio-icon.webp") !== -1);
  `,
  "docs-acl-fail": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("shell: the page sees the shell", docsInShell() === true);
    goView("Docs");
    popOutDocs();
    check("acl: the refused pop-out is marked blocked", await until(function () { return docsPopBlocked === true; }, 4000));
    check("acl: the shell's own words are recorded, not discarded", docsInvokeError === "Command open_docs_window not allowed by ACL", docsInvokeError);
    check("acl: the blocked card NAMES the refusal", mainEl.innerHTML.indexOf("The shell's answer") !== -1 && mainEl.innerHTML.indexOf("not allowed by ACL") !== -1, mainEl.innerHTML.slice(0, 400));
    check("acl: no window is dressed as open", docsShellOut === false && docsPoppedOut() === false);
  `,
  "docs-acl-toast": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    var anchor = { nodeType: 1, tagName: "A", parentNode: null,
      getAttribute: function (k) { return k === "href" ? "http://127.0.0.1:8675/#popdocs" : null; },
      hasAttribute: function () { return false; } };
    var ev = { button: 0, target: anchor, preventDefault: function () {} };
    (__DOC._listeners.click || []).forEach(function (fn) { fn(ev); });
    check("toast: the interceptor fired the docs invoke", await until(function () { return __INVOKE_CALLS.indexOf("open_docs_window") !== -1; }, 4000), __INVOKE_CALLS.join(","));
    check("toast: the refusal toast NAMES the shell's answer", await until(function () {
      var t = document.getElementById("navi-toast");
      return !!t && (t.textContent || "").indexOf("not allowed by ACL") !== -1;
    }, 4000), document.getElementById("navi-toast") && document.getElementById("navi-toast").textContent);
    check("toast: the refusal is the shell's, in words — never 'did not answer'", (function () {
      var t = document.getElementById("navi-toast");
      return !!t && (t.textContent || "").indexOf("the shell refused") !== -1 && (t.textContent || "").indexOf("did not answer") === -1;
    })(), document.getElementById("navi-toast") && document.getElementById("navi-toast").textContent);
  `,
  "docs-invoke-ok": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    goView("Docs");
    popOutDocs();
    check("invoke ok: open_docs_window was invoked", await until(function () { return __INVOKE_CALLS.indexOf("open_docs_window") !== -1; }, 4000), __INVOKE_CALLS.join(","));
    check("invoke ok: the page holds the window open", docsShellOut === true && docsPoppedOut() === true);
    render();
    check("invoke ok: the Docs view shows the popped-out placeholder", mainEl.innerHTML.indexOf("popped out in its own window") !== -1, mainEl.innerHTML.slice(0, 200));
    check("invoke ok: no refusal is recorded", docsInvokeError === "", docsInvokeError);
    dockDocs();
    check("invoke ok: docking invokes close_docs_window", __INVOKE_CALLS.indexOf("close_docs_window") !== -1, __INVOKE_CALLS.join(","));
    check("invoke ok: the page state docks", docsShellOut === false);
  `,
  "vault-export-shell": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("vault shell: the page sees the shell", docsInShell() === true);
    vaultState = { notes: [] };
    vaultExportLive();
    check("vault shell: the export was fetched and the save was asked", await until(function () {
      return __CALLS.indexOf("/api/vault/export") !== -1 && __CALLS.indexOf("/api/downloads/save") !== -1;
    }, 4000), __CALLS.join(","));
    check("vault shell: window.open was never used", WINOPEN === 0, "winopen=" + WINOPEN);
    check("vault shell: the save carried the export's filename", (function () { var d = __DETAILS.filter(function (x) { return x.url === "/api/downloads/save"; }); return d.length === 1 && JSON.parse(d[0].body).filename === "apex-vault-export.zip"; })(), JSON.stringify(__DETAILS.filter(function (x) { return x.url === "/api/downloads/save"; })));
    check("vault shell: the surface names where the .zip landed", await until(function () { return vaultMsg.indexOf("/home/bench/Downloads/apex-vault-export.zip") !== -1; }, 4000), vaultMsg);
  `,
  "vault-export-shell-fail": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    vaultState = { notes: [] };
    vaultExportLive();
    check("vault shell fail: the failure is NAMED on the surface", await until(function () { return vaultMsg.indexOf("could not be saved") !== -1; }, 4000), vaultMsg);
    check("vault shell fail: the bridge's reason rides the message", vaultMsg.indexOf("not writable (bench)") !== -1, vaultMsg);
    check("vault shell fail: the manual address is spelled out", vaultMsg.indexOf("/api/vault/export") !== -1, vaultMsg);
    check("vault shell fail: window.open was never used", WINOPEN === 0, "winopen=" + WINOPEN);
    check("vault shell fail: no success is claimed", vaultMsg.indexOf("Exported the vault") === -1, vaultMsg);
  `,
  "vault-export-browser": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("vault browser: the page is NOT in the shell", docsInShell() === false);
    vaultState = { notes: [] };
    vaultExportLive();
    check("vault browser: window.open carried the export (behavior unchanged)", WINOPEN === 1, "winopen=" + WINOPEN);
    check("vault browser: the classic success line stands", vaultMsg.indexOf("Exported the vault as a .zip of the folder") !== -1, vaultMsg);
    check("vault browser: no bridge save was asked", __CALLS.indexOf("/api/downloads/save") === -1, __CALLS.join(","));
  `,
  "ptt-shell": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("ptt shell: the page sees the shell", docsInShell() === true);
    var sent = [];
    sendChat = function (t) { sent.push(t); };
    pttToggle("chat");
    check("ptt shell: the start act reached the bridge", await until(function () { return __CALLS.indexOf("/api/voice/ptt/start") !== -1; }, 4000), __CALLS.join(","));
    check("ptt shell: the recording state stands once the bridge confirms", await until(function () { return pttRecording === true && pttBridge === true; }, 4000));
    check("ptt shell: MediaRecorder was NEVER constructed", __MR.count === 0, "constructed=" + __MR.count);
    check("ptt shell: the mic telemetry still reported", __CALLS.indexOf("/api/voice/mic-report") !== -1, __CALLS.join(","));
    pttToggle("chat");
    check("ptt shell: the stop act followed the start act", await until(function () {
      var s = __CALLS.indexOf("/api/voice/ptt/start"), e = __CALLS.indexOf("/api/voice/ptt/stop");
      return s !== -1 && e !== -1 && e > s;
    }, 4000), __CALLS.join(","));
    check("ptt shell: the bridge's transcript was delivered as the send", await until(function () { return sent.indexOf("the bridge heard me") !== -1; }, 4000), JSON.stringify(sent));
    check("ptt shell: no failure stands on the face", voiceMsg === "", voiceMsg);
    check("ptt shell: the recording state cleared", pttRecording === false && pttBridge === false);
  `,
  "ptt-shell-fail": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    pttToggle("chat");
    check("ptt shell fail: the bridge's refusal is NAMED on the face", await until(function () { return voiceMsg.indexOf("could not open a microphone") !== -1; }, 4000), voiceMsg);
    check("ptt shell fail: the bridge's reason rides the message", voiceMsg.indexOf("no input device (bench)") !== -1, voiceMsg);
    check("ptt shell fail: no recording state is dressed as live", pttRecording === false && pttBridge === false);
    check("ptt shell fail: no stop act was sent", __CALLS.indexOf("/api/voice/ptt/stop") === -1, __CALLS.join(","));
    check("ptt shell fail: MediaRecorder was NEVER constructed", __MR.count === 0, "constructed=" + __MR.count);
  `,
  "ptt-browser": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("ptt browser: the page is NOT in the shell", docsInShell() === false);
    var sent = [];
    sendChat = function (t) { sent.push(t); };
    pttToggle("chat");
    check("ptt browser: the legacy recorder was constructed", await until(function () { return __MR.count === 1; }, 4000), "constructed=" + __MR.count);
    check("ptt browser: no bridge recording acts were sent", __CALLS.indexOf("/api/voice/ptt/start") === -1 && __CALLS.indexOf("/api/voice/ptt/stop") === -1, __CALLS.join(","));
    pttToggle("chat");
    check("ptt browser: the clip went to /api/voice/stt as before", await until(function () { return __CALLS.indexOf("/api/voice/stt") !== -1; }, 4000), __CALLS.join(","));
    check("ptt browser: the transcript was delivered as the send", await until(function () { return sent.indexOf("the browser heard me") !== -1; }, 4000), JSON.stringify(sent));
    check("ptt browser: no failure stands on the face", voiceMsg === "", voiceMsg);
  `,
  "ptt-empty": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    var sent = [];
    sendChat = function (t) { sent.push(t); };
    pttToggle("chat");
    check("ptt empty: the recorder ran", await until(function () { return __MR.count === 1 && pttRecording === true; }, 4000));
    pttToggle("chat");
    check("ptt empty: the empty recording is NAMED, not swallowed", await until(function () { return voiceMsg === "The recording came back empty — the window's recorder produced no audio, so nothing was sent."; }, 4000), voiceMsg);
    check("ptt empty: nothing was sent for transcription", __CALLS.indexOf("/api/voice/stt") === -1, __CALLS.join(","));
    check("ptt empty: nothing was delivered as a send", sent.length === 0, JSON.stringify(sent));
    check("ptt empty: the recording state cleared", pttRecording === false);
  `,
  "ptt-pyshell": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("pyshell: the page sees the shell", docsInShell() === true);
    check("pyshell: the shell PTT road stands", shellPttRoad() === true);
    var sent = [];
    sendChat = function (t) { sent.push(t); };
    pttToggle("chat");
    check("pyshell: the start went to the SHELL, not the bridge", await until(function () { return __INVOKE_CALLS.indexOf("shell_ptt_start") !== -1; }, 4000), __INVOKE_CALLS.join(","));
    check("pyshell: no bridge recording acts were sent", __CALLS.indexOf("/api/voice/ptt/start") === -1 && __CALLS.indexOf("/api/voice/ptt/stop") === -1, __CALLS.join(","));
    check("pyshell: the recording state stands on the shell flag", await until(function () { return pttRecording === true && pttShell === true && pttBridge === false; }, 4000));
    check("pyshell: MediaRecorder was NEVER constructed", __MR.count === 0, "constructed=" + __MR.count);
    pttToggle("chat");
    check("pyshell: the stop went to the shell too", await until(function () { return __INVOKE_CALLS.indexOf("shell_ptt_stop") !== -1; }, 4000), __INVOKE_CALLS.join(","));
    check("pyshell: the shell's transcript was delivered as the send", await until(function () { return sent.indexOf("the python shell heard me") !== -1; }, 4000), JSON.stringify(sent));
    check("pyshell: no failure stands on the face", voiceMsg === "", voiceMsg);
    check("pyshell: the recording state cleared", pttRecording === false && pttShell === false);
  `,
  "ptt-pyshell-fail": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("pyshell fail: the shell PTT road stands", shellPttRoad() === true);
    pttToggle("chat");
    check("pyshell fail: the shell's refusal is NAMED on the face", await until(function () { return voiceMsg.indexOf("could not open a microphone") !== -1; }, 4000), voiceMsg);
    check("pyshell fail: the shell's reason rides the message verbatim (the refusal rides in the start verdict, named as it came)", voiceMsg.indexOf("PortAudio library not found (bench)") !== -1, voiceMsg);
    check("pyshell fail: no recording state is dressed as live", pttRecording === false && pttShell === false);
    check("pyshell fail: no stop was invoked", __INVOKE_CALLS.indexOf("shell_ptt_stop") === -1, __INVOKE_CALLS.join(","));
    check("pyshell fail: no bridge recording acts were sent", __CALLS.indexOf("/api/voice/ptt/start") === -1, __CALLS.join(","));
    check("pyshell fail: MediaRecorder was NEVER constructed", __MR.count === 0, "constructed=" + __MR.count);
  `,
  "presented-mesh": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("presented mesh: presence is the living line (she is here)", presenceState().text === presenceText && presenceState().dot === "#34d399", presenceState().text);
    check("presented mesh: typing does NOT reach the shell (no CLI truth)", engineCliTruth() === false);
    goView("Chat");
    check("presented mesh: no command-line banner over a live borrow", mainEl.innerHTML.indexOf("Command-line mode") === -1, mainEl.innerHTML.slice(0, 300));
  `,
  "presented-joining": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("presented joining: presence shows the joining state", /on her way — joining the Mesh · Neo-Arcadia/.test(presenceState().text), presenceState().text);
    check("presented joining: typing does NOT reach the shell", engineCliTruth() === false);
    goView("Chat");
    check("presented joining: the amber banner carries the state's own words", mainEl.innerHTML.indexOf("Joining the Mesh — Neo-Arcadia is being reached") !== -1, mainEl.innerHTML.slice(0, 300));
    check("presented joining: no command-line banner", mainEl.innerHTML.indexOf("Command-line mode") === -1);
  `,
  "presented-meshdown": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("presented mesh-down: presence names the silent lender", presenceState().text === "Navi is not here — Neo-Arcadia isn't answering over the Mesh.", presenceState().text);
    check("presented mesh-down: typing still does NOT reach the shell", engineCliTruth() === false);
    goView("Chat");
    // esc() writes an apostrophe as &#39;, which a browser shows as '.
    check("presented mesh-down: the banner names the state and the typing truth", mainEl.innerHTML.replace(/&#39;/g, "'").indexOf("isn't answering over the Mesh right now") !== -1 && mainEl.innerHTML.indexOf("never run as a command") !== -1, mainEl.innerHTML.slice(0, 300));
    check("presented mesh-down: no command-line banner", mainEl.innerHTML.indexOf("Command-line mode") === -1);
  `,
  "presented-none": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("presented none: presence names the unchosen source", presenceState().text === "Navi isn't running on this seat yet — no engine source is chosen.", presenceState().text);
    check("presented none: typing DOES reach the shell", engineCliTruth() === true);
    goView("Chat");
    check("presented none: the command-line banner stands", mainEl.innerHTML.indexOf("Command-line mode") !== -1, mainEl.innerHTML.slice(0, 300));
    check("presented none: the banner names the actual state", mainEl.innerHTML.indexOf("No engine source is chosen on this seat") !== -1, mainEl.innerHTML.slice(0, 300));
  `,
  "presented-localdown": `
    check("boot: status seen", await until(function () { return statusSeen; }, 4000));
    check("presented local-down: presence names the disconnected model", presenceState().text === "Navi is not here — her model is disconnected.", presenceState().text);
    check("presented local-down: typing DOES reach the shell", engineCliTruth() === true);
    goView("Chat");
    check("presented local-down: the command-line banner stands", mainEl.innerHTML.indexOf("Command-line mode") !== -1, mainEl.innerHTML.slice(0, 300));
    check("presented local-down: the banner names the actual state and remedy", mainEl.innerHTML.indexOf("Her local engine is installed but not running") !== -1, mainEl.innerHTML.slice(0, 300));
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
  // The page's scripts in document order, the way a browser runs
  // them: index.html's inline script, then each <script src> file
  // (app/js) as its own script in the one shared context, so a file
  // that needs something only a later file declares fails here too.
  const html = fs.readFileSync(HTML_PATH, "utf8");
  const scripts = [];
  const tagRe = /<script(?:\s+src="([^"]+)")?\s*>([\s\S]*?)<\/script>/g;
  let tm;
  while ((tm = tagRe.exec(html)) !== null) {
    if (tm[1]) scripts.push({ name: tm[1], code: fs.readFileSync(path.join(path.dirname(HTML_PATH), tm[1]), "utf8") });
    else scripts.push({ name: "index.html (inline)", code: tm[2] });
  }
  if (!scripts.length) { console.log(JSON.stringify({ scenario: SCENARIO, fatal: "no script block", results: [] })); process.exit(2); }
  const ctx = buildContext(planFor(SCENARIO));
  for (const s of scripts) {
    try {
      vm.runInContext(s.code, ctx, { filename: s.name });
    } catch (e) {
      console.log(JSON.stringify({ scenario: SCENARIO, fatal: "page script failed to load: " + s.name + ": " + String(e && e.message || e) + " || " + String(e && e.stack || "").split("\n").slice(1, 4).join(" | "), results: [] }));
      process.exit(2);
    }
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
