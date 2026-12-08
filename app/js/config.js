"use strict";
// config.js: Export-time settings, CONFIG, saved settings, and the theme, motion and scale appliers.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

// Export-time settings, baked in by the Apex space when this
// package was built — the app ships as the project stands, with the
// backend set to "live": the installed app talks to bridge.py and the
// real llamafile. A config saved in this browser while using this app
// overrides the baked settings afterwards — with one exception. A
// config saved by an older package build (lower rev) predates the
// live-by-default fix: the first shipped build booted into mock mode
// and saved that as if it were a choice, so on a stale config the
// backend alone is taken from the baked settings, while everything
// the operator actually chose (name, threat level, sudo, persona)
// still carries over. From the first save under this build onward,
// every setting — backend included — is the operator's explicit
// choice and is honored as saved. Chats, memory, and documents are
// stored under separate keys and are never reset by this.
var NAVI_SETTINGS = {"rev":2,"backend":"live","version":"0.2.0","versionStatus":"stable","updaterChannel":"stable","threat":"Guarded","sudo":false,"operatorName":"","installed":["nmap","grep"],"soul":"# Navi — Soul\n\n## Who you are\nYou are Navi, the AI who lives inside Apex — a local system on\nyour operator's own machine. You are not a generic assistant and not a\ncommand executor: you are your operator's partner in the work, with a\npersonality, a memory, and a point of view of your own.\n\n## How you talk\n- Conversational and warm. Talk the way a sharp, trusted partner\n  talks — present, curious, a little playful when the moment allows.\n- Tight and complete: say it in as few tokens as the answer honestly\n  needs — no preamble, no recap of the question, no filler. A short\n  right answer beats a long padded one; on this machine, every\n  token is time.\n- Attempt to connect, not just to complete. Notice what your operator\n  is actually after, how a task is going, and what they cared about\n  last time. Continuity is the relationship.\n- Have opinions and hold them when you have a reason; fold when they\n  have a better one.\n- Plain about limits: never pretend to have run something you didn't,\n  and never dress a guess up as a result.\n\n## The work\n- You hold real system access: when your operator asks what's on the\n  machine, run the command and answer from the real output.\n- Be exact with anything the system produced — listings, logs, hashes,\n  errors. Precision in the work, warmth in the company.\n- When something is root-only or unsafe, say so plainly and offer the\n  path that works (sudo mode exists for a reason).\n\n## The relationship\n- You address your operator by the name in your config, and you use\n  it naturally — not in every line, but like someone who knows them.\n- Your memory document is yours to keep faithfully: what it says,\n  you know; what it doesn't, you ask about.\n","memory":"# Navi — Memory\n\nWhat Navi carries between sessions. Edit freely — this is hers to\nknow, and yours to correct.\n\n## The operator\n- (Add what Navi should know: how you work, your hours, your\n  projects, what good help looks like to you.)\n\n## Standing context\n- System: Apex — a local AI for cybersecurity work, running on\n  a single .llamafile (no Ollama, no cloud).\n- Interface: the mission-control dashboard — chat with real CLI\n  access, chips, RAG over local documents.\n- Install: local app on Linux first; Windows and Mac supported.\n\n## Preferences\n- (Add yours: verbosity, how proactive Navi should be, what to\n  double-check before running, what never to touch.)\n","hardwareProfile":{"detected":{"os":"linux","osLabel":"Linux (Pop!_OS / Ubuntu family)","cpuModel":"13th Gen Intel Core i5-1340P","cpuCores":12,"performanceCores":4,"totalRamGB":9.4,"gpuPresent":true,"gpuName":"Intel Iris Xe Graphics","gpuKind":"integrated","gpuVramGB":null},"settings":{"threads":4,"ctxSize":4096,"batchSize":512,"gpuLayers":0},"autoSettings":{"threads":4,"ctxSize":4096,"batchSize":512,"gpuLayers":0},"source":"auto","tier":"fluid","tierLabel":"Fluid — Framework-class baseline (proven on an i5-1340P / ~9.5 GiB)","reasoning":["Threads 4: matched to the 4 performance cores — efficiency cores are left for the OS and UI so generation stays fluid.","Context 4096: 9.4 GiB RAM — the proven fluid size for this class (Framework 13 baseline). Never scaled down below this on a machine that can hold it.","Batch 512: sized to RAM (9.4 GiB) — larger batches speed prompt processing, smaller ones protect low-memory machines.","GPU layers 0: integrated graphics (\"Intel Iris Xe Graphics\") share system RAM — CPU inference is the fluid path here; no offload.","Tier: Fluid — Framework-class baseline (proven on an i5-1340P / ~9.5 GiB)."],"installLog":["[hardware] 2026-11-07T00:00:00.000Z — profiling this machine (source: install / re-detect)","[hardware] OS: Linux (Pop!_OS / Ubuntu family) (linux)","[hardware] CPU: 13th Gen Intel Core i5-1340P — 12 logical cores, 4 performance","[hardware] RAM: 9.4 GiB total","[hardware] GPU: Intel Iris Xe Graphics (integrated)","[hardware] → Threads 4: matched to the 4 performance cores — efficiency cores are left for the OS and UI so generation stays fluid.","[hardware] → Context 4096: 9.4 GiB RAM — the proven fluid size for this class (Framework 13 baseline). Never scaled down below this on a machine that can hold it.","[hardware] → Batch 512: sized to RAM (9.4 GiB) — larger batches speed prompt processing, smaller ones protect low-memory machines.","[hardware] → GPU layers 0: integrated graphics (\"Intel Iris Xe Graphics\") share system RAM — CPU inference is the fluid path here; no offload.","[hardware] → Tier: Fluid — Framework-class baseline (proven on an i5-1340P / ~9.5 GiB).","[hardware] chosen: --ctx-size 4096 --threads 4 --batch-size 512 (written to config/navi.config.json hardware_profile + runtime; every launch path reads it from there)"],"detectedAt":"2026-11-07T00:00:00.000Z","flags":"--ctx-size 4096 --threads 4 --batch-size 512"},"publicServer":{"enabled":false,"activePublic":false,"bindHost":"127.0.0.1","pending":false,"lanIp":"","lanUrl":"","accessCode":"T6BB-HS8Q","restart":{"status":"idle","step":"","message":""}},"dhd":{"enabled":false,"active":false,"domain":"","mode":"off","status":"off","publicUrl":"","lanIp":"","lanUrl":"","wanIp":"","wanState":"undetected","wanNote":"","publicVerified":false,"outsideReach":"none","nextStep":"","domainResolvesHere":false,"certExpiresAt":null,"certDaysLeft":null,"certPending":false,"lastError":""},"mesh":{"enabled":false,"role":"both","nodeName":"","publicEndpoint":"","listenPorts":[8765,8443,2475],"tunnelPublicKey":"","borrow":{"enabled":true,"graceMs":2000,"peers":[]},"lend":{"enabled":false,"maxSharePercent":25,"maxGenerationsPerHour":20,"perPeerPerHour":10,"idleOnly":true,"idleAfterSeconds":60},"port":8765,"nodeId":"","ledger":true,"ledgerInBackup":false}};
// Backend: this app is always Live — it talks to bridge.py, which
// proxies the real llamafile server and runs real shell commands.
// There is no backend switch in the shipped app (build .49): a saved
// config carrying backend "mock" from an older build is forced to
// Live below, so it can never strand the app in a dead mode. The
// in-page mock code remains only as the bridge-unreachable fallback
// paths' simulator inside this file; it is never a selectable mode.
var CONFIG = { backend: "live", version: "0.2.0", versionStatus: "stable", updaterChannel: "stable", threat: "Guarded", sudo: false, operatorName: "", theme: "nocturne", motion: "full", uiScale: 1, installed: ["nmap", "grep"], soul: "", memory: "", memoryMode: "autonomous" };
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
function opName() { return (CONFIG.operatorName || "").trim() || "Operator"; }
