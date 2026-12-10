"use strict";
// voice.js: Her voice: speech, calls, and push-to-talk through the browser,
// the shell or the bridge.

/* ------------------------------- voice ------------------------------- */
/* Mock mode's simulated voice catalog. Live mode never uses these:
   the bridge enumerates the installed engine's real voices and the
   picker is built from that list (see the Voice view). */
var KOKORO_VOICES = [["bf_isabella", "Isabella (UK female)"], ["af_heart", "Heart — warm, natural (US female)"], ["af_bella", "Bella (US female)"], ["af_sarah", "Sarah (US female)"], ["af_nicole", "Nicole (US female)"], ["am_michael", "Michael (US male)"], ["bf_emma", "Emma (UK female)"], ["ff_siwis", "Siwis (French female)"]];
var PIPER_VOICES = [["en_US-lessac-medium", "Lessac (US female)"], ["en_US-ryan-high", "Ryan (US male)"], ["en_GB-alan-medium", "Alan (UK male)"], ["en_GB-alba-medium", "Alba (UK female)"]];
var pttRecording = false;
var voiceCalls = null;
function fmtCallTime(sec) { var m = Math.floor(sec / 60), s = sec % 60; return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; }
function uploadSvg() { return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48'/></svg>"; }
function micSvg() { return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z'/><path d='M19 10v2a7 7 0 0 1-14 0v-2'/><path d='M12 19v3'/></svg>"; }
function caseSvg() { return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'/><path d='M12 10v6'/><path d='M9 13h6'/></svg>"; }
// The phone glyph (the same Lucide path as the Voice nav icon) for
// the Call Navi buttons: the Voice view's call button, the Call
// button beside the chat composer, and the status column's Call
// Navi button all carry it.
function phoneSvg(size) { var s = size || 16; return "<svg aria-hidden='true' focusable='false' width='" + s + "' height='" + s + "' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z'/></svg>"; }
function refreshVoice(thenRender) {
  if (CONFIG.backend !== "live" || voiceFetching) return;
  voiceFetching = true;
  fetch("/api/voice").then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.config || !j.stt || !j.tts) throw new Error(j && j.error ? j.error : "the bridge answered the voice check with an unreadable response");
      voiceState = j; voiceFetching = false;
      // One source of truth: this response is the same probe the
      // pipeline strip and the status column render. When it says
      // the engines are here, a stale "not installed" line left by
      // an earlier failed speak clears instead of bannering over a
      // working voice in both views.
      if (j.stt.available && j.tts.available && /not installed/i.test(voiceMsg)) voiceMsg = "";
      if (thenRender) render();
    })
    .catch(function (e) { var why = e && e.message ? e.message : "no answer"; voiceState = { enabled: true, config: { stt_model: "small.en", tts_engine: "kokoro", tts_voice: "ff_siwis", rate: 1.15, pitch: 1.05 }, stt: { available: false, detail: "The voice check itself failed: " + why + "." }, tts: { available: false, detail: "If the rest of this page works, the bridge is up and its /api/voice endpoint is the failing piece — a bridge and dashboard from different builds can do that; fully relaunching the app lines them up." }, voices: [], voices_source: "current", call: null, offline: true }; voiceFetching = false; if (thenRender) render(); });
}
function refreshVoiceCalls() {
  if (CONFIG.backend !== "live") return;
  fetch("/api/voice/calls").then(function (r) { return r.json(); }).then(function (j) { voiceCalls = j.calls || []; if (view === "Settings") render(); }).catch(function () {});
}
function warmVoice() {
  // Warm her engines — once per session, fire-and-forget — so a
  // call never pays the model load inside the pickup. Opening
  // the Voice view asks, and so does starting a call from the
  // chat window. Never at bridge boot: on a small machine those
  // models are real RAM.
  if (CONFIG.backend !== "live" || voiceWarmed) return;
  voiceWarmed = true;
  fetch("/api/voice/warmup", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(function () {});
}
function callBlockReason() {
  // Why a call can't start right now, from the same voice probe
  // everything else reads — "" when she can be called. It backs
  // the chat window's Call button the way the Voice view's own
  // disabled state backs its panel.
  if (CONFIG.backend !== "live" || !voiceState) return "";
  if (!voiceState.enabled) return "Voice is turned off — switch it on in Settings → Voice.";
  if (!voiceState.stt.available || !voiceState.tts.available) return "Her speech engines aren't installed yet — Settings → Voice names the install step.";
  return "";
}
function renderVoiceStatus() {
  // Build 2 (#204): the status-bar law — voice off in
  // Settings means no VOICE row in the status column at all.
  if (CONFIG.backend === "live" && voiceState && !voiceState.enabled) return "";
  var inCall = !!call;
  var avail = CONFIG.backend === "live" && voiceState ? (voiceState.stt.available && voiceState.tts.available) : null;
  var label = CONFIG.backend !== "live" ? "Simulated (mock mode)" : inCall ? "In a call with you" : voiceState && !voiceState.enabled ? "Off" : avail === false ? "Engines not installed" : "On — she can be called";
  var dot = inCall ? "#34d399" : avail === false ? "var(--am)" : "#22d3ee";
  var sub = CONFIG.backend === "live" && voiceState ? "hears: faster-whisper " + esc(voiceState.config.stt_model) + " · speaks: " + esc(voiceState.config.tts_engine) + " " + esc(voiceState.config.tts_voice) : "local speech — faster-whisper hears, Kokoro speaks";
  return "<div class='stat'><span class='dot" + (inCall ? " pdot" : "") + "' style='background:" + dot + "'></span><span style='color:var(--dim)'>VOICE</span><br>" +
    "<span class='v mono'>" + esc(label) + "</span><br><span style='color:var(--dim);font-size:12px'>" + sub + "</span></div>";
}
function playWavB64(b64) {
  return new Promise(function (resolve) {
    // v0.10.6e (#553): the promise ALWAYS settles. The old
    // shape resolved only on the element's ended/error or a
    // rejected play() — an element that played its line but
    // never raised 'ended' (a WebKit data-URL quirk) stranded
    // every sentence chained behind it: the reply went
    // text-only after its first sentence with nothing named
    // anywhere. A watchdog sized from the clip's own
    // duration (plus slack) settles the promise either way,
    // so the chain moves on and the next line is spoken.
    var settled = false, watchdog = null;
    function settle() { if (settled) return; settled = true; if (watchdog) clearTimeout(watchdog); resolve(); }
    try {
      var audio = new Audio("data:audio/wav;base64," + b64);
      audio.onended = settle;
      audio.onerror = settle;
      audio.onloadedmetadata = function () {
        var d = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
        watchdog = setTimeout(settle, (d * 1000) + 5000);
      };
      watchdog = setTimeout(settle, 30000);
      var p = audio.play();
      if (p && p.catch) p.catch(settle);
    } catch (e) { settle(); }
  });
}
function mockSpeak(text) {
  // Mock mode's stand-in voice: the browser's own speech synthesis.
  // It is a simulation and the UI says so — the real engines are
  // faster-whisper + Kokoro/Piper through the live bridge.
  return new Promise(function (resolve) {
    try {
      if (!("speechSynthesis" in window)) { resolve(); return; }
      var u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      u.onend = function () { resolve(); };
      u.onerror = function () { resolve(); };
      speechSynthesis.speak(u);
    } catch (e) { resolve(); }
  });
}
function splitSentences(text) {
  var BT = String.fromCharCode(96);
  var fence = new RegExp(BT + "{3}[\s\S]*?" + BT + "{3}", "g");
  var clean = String(text || "").replace(fence, " (code on your screen) ").split(BT).join("").replace(/[#>*_]/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  var raw = clean.match(/[^.!?]+[.!?]+["')\]]*|\S[^.!?]*$/g) || [clean];
  var out = [];
  raw.forEach(function (s) { s = s.trim(); if (s) out.push(s); });
  return out.length ? out : [clean];
}
function speakText(text) {
  if (CONFIG.backend !== "live") return mockSpeak(text);
  // Build 6 (#224): one sentence's synthesis is bounded — a
  // hung TTS request used to strand the call panel at "Navi is
  // speaking…" forever, because the speaking state only lifts
  // when this promise settles. Ninety seconds is far beyond a
  // sentence's honest synthesis time on CPU; past it, the line
  // is named unsaid and the chain moves on.
  var ctl = null, timer = null;
  try {
    if (window.AbortController) {
      ctl = new AbortController();
      timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 90000);
    }
  } catch (e) {}
  var opts = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text }) };
  if (ctl) opts.signal = ctl.signal;
  return fetch("/api/voice/tts", opts)
    .then(function (r) { return r.json(); })
    .then(function (j) { if (j.ok && j.audio_b64) return playWavB64(j.audio_b64); if (!j.ok) voiceMsg = j.error || "She couldn't speak that line."; })
    .catch(function () { voiceMsg = "That line didn't get spoken — the speech request didn't finish."; })
    .then(function () { if (timer) clearTimeout(timer); });
}
function speakSentences(text) {
  // Her reply, spoken sentence by sentence in order — she starts
  // talking as soon as the first sentence exists instead of waiting
  // for the whole reply to synthesize.
  var parts = splitSentences(text);
  var chain = Promise.resolve();
  parts.forEach(function (p) { chain = chain.then(function () { return speakText(p); }); });
  return chain;
}
function recordCallTurn(who, text, exec) {
  if (CONFIG.backend !== "live") return;
  fetch("/api/voice/call/turn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ who: who, text: text, exec: exec || null }) }).catch(function () {});
}
function startCall() {
  if (call || callStarting) return;
  voiceMsg = "";
  var begin = function () {
    callStarting = false;
    voiceMsg = "";
    call = { startedAt: Date.now(), turns: [] };
    callSeconds = 0; callState = "listening";
    if (callTimer) clearInterval(callTimer);
    callTimer = setInterval(function () { callSeconds++; var el = document.getElementById("call-clock"); if (el) el.textContent = fmtCallTime(callSeconds); }, 1000);
    if (CONFIG.backend !== "live") {
      // Mock mode is a simulation and says so — its greeting is
      // the simulation's stand-in. Live mode never reaches this
      // line: its greeting is composed by Navi herself, below.
      var mockGreeting = "Hey " + opName() + " — it's me, Navi. Good to hear you. What's on your mind?";
      call.turns.push({ who: "NAVI", text: mockGreeting, exec: null, ts: Date.now() });
      messages.push({ who: "NAVI", text: mockGreeting, exec: null, ts: Date.now() });
      persist(); render();
      callState = "speaking"; render();
      speakText(mockGreeting).then(function () { if (call) { callState = "listening"; render(); } }, function () { if (call) { callState = "listening"; render(); } });
      return;
    }
    // v0.10.6e (#554): she picks up with a greeting she
    // GENERATES — a real model turn in persona, composed for
    // this call (the hour, the operator, the standing thread),
    // never a canned string and never a replay. While it
    // composes the panel says she is picking up; the greeting
    // is filed as the call's first turn and spoken whole when
    // it lands. If her engine can't compose — dark, unchosen,
    // a silent lender — the bridge says so in plain words and
    // the panel shows them: the call opens in text, and no
    // fake hello is ever filed in her name.
    callState = "thinking"; render();
    var recent = messages.slice(-4).map(function (m) { return (m.who === "YOU" ? opName() : "Navi") + ": " + String(m.text || "").slice(0, 140); }).join(" · ");
    fetch("/api/voice/call/greeting", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operator_name: opName(), recent: recent }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!call) return;
        if (!j.ok || !j.text) {
          voiceMsg = j.error || "Navi can't greet you just now — her engine didn't compose a greeting. The call is open; type below.";
          callState = "listening"; render();
          return;
        }
        call.turns.push({ who: "NAVI", text: j.text, exec: null, ts: Date.now() });
        messages.push({ who: "NAVI", text: j.text, exec: null, ts: Date.now() });
        recordCallTurn("navi", j.text, null);
        persist();
        callState = "speaking"; render();
        speakText(j.text).then(function () { if (call) { callState = "listening"; render(); } }, function () { if (call) { callState = "listening"; render(); } });
      }, function () {
        if (!call) return;
        voiceMsg = "Navi can't greet you — the greeting request didn't reach the bridge. The call is open; type below.";
        callState = "listening"; render();
      });
  };
  if (CONFIG.backend === "live") {
    callStarting = true;
    fetch("/api/voice/call/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) { callStarting = false; voiceMsg = j.error || "The call couldn't start."; render(); return; }
        // The bridge answered and the call is open on its side.
        // Opening the local panel is a separate step: an error in
        // it must never be reported as a bridge failure, so begin()
        // runs outside this chain's rejection path.
        try { begin(); } catch (e) { callStarting = false; if (window.console) console.error(e); }
      }, function () {
        // Only a genuine failure to reach the bridge lands here —
        // and it never banners over a call that has since begun.
        callStarting = false;
        if (!call) voiceMsg = "Could not reach the bridge to start the call.";
        render();
      });
  } else begin();
}
function callNaviTurn(text) {
  if (!call) return;
  call.turns.push({ who: "YOU", text: text, exec: null, ts: Date.now() });
  messages.push({ who: "YOU", text: text, exec: null, ts: Date.now() });
  recordCallTurn("you", text, null);
  persist(); callState = "thinking"; render();
  var done = function (r) {
    if (!call) return;
    call.turns.push({ who: "NAVI", text: r.text, exec: r.exec, sources: r.sources || null, shard: r.shard || null, ts: Date.now() });
    messages.push({ who: "NAVI", text: r.text, exec: r.exec, sources: r.sources || null, shard: r.shard || null, ts: Date.now() });
    recordCallTurn("navi", r.text, r.exec);
    persist(); callState = "speaking"; render();
    // A CLI-routed turn carries no reply text — what she says on
    // the call is the terminal output itself.
    // Build 6 (#224): the return to listening is unconditional —
    // a rejected speech chain lifts the speaking state too.
    speakSentences(r.text || (r.exec ? r.exec.output : "")).then(function () { if (call) { callState = "listening"; render(); } }, function () { if (call) { callState = "listening"; render(); } });
  };
  // Build 6 (#224): a failed model request is a SNAG, not a
  // reply. It used to be fed through done() as if it were her
  // answer — the panel entered "speaking" for an error sentence
  // and, when the speech chain then hung, never left it. The
  // snag path leaves the speaking/thinking state at once, shows
  // the reason in the panel, and files the turn in the thread
  // and the call record as what it was: unanswered.
  var fail = function (e) {
    if (!call) return;
    var why = (e && e.message) ? e.message : "the model didn't answer";
    var note = "— that turn didn't get an answer (" + why + ") —";
    call.turns.push({ who: "NAVI", text: note, exec: null, ts: Date.now() });
    messages.push({ who: "NAVI", text: note, exec: null, ts: Date.now() });
    recordCallTurn("navi", note, null);
    callState = "listening";
    voiceMsg = "That one didn't get an answer — " + why + " The call is still open: say it again, or type below.";
    persist(); render();
  };
  if (CONFIG.backend === "live") {
    if (llama.status !== "running" && !/^\s*\/chip\b/i.test(text)) {
      // No model home: on a call her fallback is the same as typed
      // chat's — what you say runs as a command and she reads the
      // system output back to you.
      var cmd = text.replace(/^\$\s*/, "");
      liveShell(cmd).then(function (r) { done({ text: "Here's what that gave us:", exec: r }); })
        .catch(function () { done({ text: "That didn't run — the bridge didn't answer.", exec: null }); });
    } else {
      liveChat(text).then(done, fail);
    }
  } else {
    setTimeout(function () { done(mockChat(text)); }, 450);
  }
}
function endCall() {
  if (!call) return;
  var finished = call;
  var secs = callSeconds;
  call = null; callState = "idle"; callSeconds = 0;
  if (callTimer) { clearInterval(callTimer); callTimer = null; }
  stopPtt();
  try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
  var finish = function () {
    var n = finished.turns.filter(function (t) { return t.who === "YOU"; }).length;
    messages.push({ who: "NAVI", ts: Date.now(), text: "— voice call ended · " + n + " exchange" + (n === 1 ? "" : "s") + " over " + fmtCallTime(secs) + " — the call is recorded in voice/calls.json and stays part of this conversation.", exec: null });
    persist(); refreshVoiceCalls(); render();
  };
  if (CONFIG.backend === "live") {
    fetch("/api/voice/call/end", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(finish).catch(finish);
  } else finish();
}
function blobToB64(blob) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () { var s = String(reader.result || ""); resolve(s.slice(s.indexOf(",") + 1)); };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
function markPttButtons() {
  var btns = document.querySelectorAll("[data-ptt]");
  btns.forEach(function (b) {
    if (pttRecording) { b.classList.add("rec"); b.textContent = "● Listening… click to send"; }
    else if (b.id === "call-ptt") { b.classList.remove("rec"); b.textContent = "Push to talk"; }
    else { b.classList.remove("rec"); b.innerHTML = micSvg(); }
  });
}
function reportMicState() {
  // Build 6 (#6, telemetry half): every push-to-talk attempt
  // reports this window's own mic reading to the bridge, which
  // logs it — the reading the Voice tab shows has existed only
  // on this screen since 2026-11-07, which is exactly why the
  // app-window capture question stayed open. Fire and forget:
  // a failed report changes nothing about the attempt.
  if (CONFIG.backend !== "live") return;
  try {
    fetch("/api/voice/mic-report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: micState }) }).catch(function () {});
  } catch (e) {}
}
function startPtt(target) {
  // v0.10.0e: in the Python shell the SHELL holds the mic.
  // The shell process records the OS source natively (its
  // own recorder helper, stopped by signal — never a
  // blocking call against its own capture) and hands the
  // WAV to the bridge's /api/voice/stt, the road Firefox
  // proved. This is the third road, ahead of the bridge
  // road: neither the webview's MediaRecorder (zero-byte
  // captures, v0.9.5e) nor the bridge's own recorder (the
  // stop-wedge of #512) is on it.
  if (shellPttRoad() && CONFIG.backend === "live") { startPttShell(target); return; }
  // v0.9.6e: in the standalone window the bridge holds the
  // mic. The field conviction (2026-12-05): WebKitGTK's
  // MediaRecorder returned a zero-byte recording from a live
  // stream on the operator's seat — the window reported its
  // mic "granted", the bridge never saw a transcription
  // request, and the empty recording left by the one silent
  // exit below. Firefox on the same seat transcribed fine.
  // So the shell road sends start/stop acts and the bridge
  // records the OS source itself; a plain browser keeps the
  // MediaRecorder road, which works there.
  if (docsInShell() && CONFIG.backend === "live") { startPttBridge(target); return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) { micState = "unavailable"; reportMicState(); voiceMsg = "This browser can't record audio — type what you'd say instead."; render(); return; }
  navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
    micState = "ok"; reportMicState();
    mediaStream = stream; mediaChunks = []; pttTarget = target; pttRecording = true;
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = function (e) { if (e.data && e.data.size) mediaChunks.push(e.data); };
    mediaRecorder.onstop = finishPtt;
    mediaRecorder.start();
    markPttButtons();
  }).catch(function () { micState = "refused"; reportMicState(); voiceMsg = "Microphone access was refused — Navi can't hear you until the mic is allowed. In the standalone window, check the OS privacy/sound settings for Apex (her shell grants the dashboard's own mic requests; the OS prompt is the gate). In a browser, allow the mic for this page. Or type instead."; render(); });
}
function stopPtt() {
  if (pttShell) { finishPttShell(); return; }
  if (pttBridge) { finishPttBridge(); return; }
  if (mediaRecorder && mediaRecorder.state !== "inactive") { try { mediaRecorder.stop(); } catch (e) {} }
  else if (mediaStream) { mediaStream.getTracks().forEach(function (t) { t.stop(); }); mediaStream = null; }
}
function pttDeliver(j, target) {
  // The one transcript doorstep, shared by both recording
  // roads: the bridge's answer ({ok, text} or a named
  // refusal) becomes the spoken turn, the typed send, or the
  // named failure on this face — identically, whichever road
  // captured the words.
  voiceMsg = "";
  if (!j.ok) { voiceMsg = j.error || "Transcription failed."; render(); return; }
  var text = (j.text || "").trim();
  if (!text) { voiceMsg = "I didn't catch any words in that — try again, a little closer to the mic."; render(); return; }
  if (j.capped) voiceMsg = "That recording hit the two-minute cap — it was stopped there and transcribed as far as it got.";
  if (target === "call" && call) callNaviTurn(text);
  else if (target === "chat") { if (call) callNaviTurn(text); else sendChat(text); }
  else render();
}
function shellPttRoad() {
  // The Python shell advertises native capture by standing
  // window.__APEX_SHELL__ with ptt:true (its injected shim
  // sets it beside the __TAURI__ invoke surface the docs
  // flow already rides). A Tauri shell — or a browser —
  // never sets it, and those roads stand as they were.
  try { return !!(window.__APEX_SHELL__ && window.__APEX_SHELL__.ptt && docsInShell()); } catch (e) { return false; }
}
function startPttShell(target) {
  // The shell road (v0.10.0e): the press asks the SHELL to
  // start its recorder; the recording state stands only
  // once the shell confirms capture, and a refusal is named
  // at the press — the button never dresses a dead
  // recording as a live one.
  pttTarget = target;
  docsTauriInvoke("shell_ptt_start").then(function (j) {
    if (!j || !j.ok) { pttTarget = null; voiceMsg = (j && j.error) || "The shell could not start recording."; render(); return; }
    pttShell = true; pttRecording = true; micState = "ok"; reportMicState();
    markPttButtons();
  }).catch(function (e) { pttTarget = null; voiceMsg = "The shell didn't answer the recording start" + (docsErrText(e) ? " — " + docsErrText(e) : "") + "."; render(); });
}
function finishPttShell() {
  // The stop asks the shell to finalize: it stops its
  // recorder by signal, uploads the WAV to the bridge's
  // /api/voice/stt and resolves with the transcription in
  // the stt shape — pttDeliver takes it from there, the
  // same doorstep every road uses. A hang on the shell side
  // is bounded there (its watchdog), and whatever it
  // answers — words or a named refusal — paints here.
  var target = pttTarget;
  pttShell = false; pttRecording = false;
  voiceMsg = "Transcribing..."; render();
  docsTauriInvoke("shell_ptt_stop").then(function (j) {
    pttDeliver(j || { ok: false, error: "The shell did not answer the transcription." }, target);
  }).catch(function (e) {
    pttDeliver({ ok: false, error: "The shell didn't answer the transcription" + (docsErrText(e) ? " — " + docsErrText(e) : "") + "." }, target);
  });
}
function startPttBridge(target) {
  // The shell road (v0.9.6e): the press sends the bridge a
  // start act and the bridge opens the OS microphone itself.
  // A refusal is named HERE, at the press — the recording
  // state only stands once the bridge confirms it is
  // capturing, so the button can never dress a dead
  // recording as a live one.
  pttTarget = target;
  fetch("/api/voice/ptt/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) { return r.json(); }).then(function (j) {
    if (!j.ok) { pttTarget = null; voiceMsg = j.error || "The bridge could not start recording."; render(); return; }
    pttBridge = true; pttRecording = true; micState = "ok"; reportMicState();
    markPttButtons();
  }).catch(function () { pttTarget = null; voiceMsg = "The bridge didn't answer the recording start."; render(); });
}
function finishPttBridge() {
  // The send: the stop act ends the bridge's capture and
  // answers with the transcript in /api/voice/stt's shape —
  // pttDeliver takes it from there, unchanged.
  var target = pttTarget; pttTarget = null; pttRecording = false; pttBridge = false;
  voiceMsg = "Transcribing…"; render();
  fetch("/api/voice/ptt/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) { return r.json(); }).then(function (j) {
    pttDeliver(j, target);
  }).catch(function () { voiceMsg = "Transcription failed — the bridge didn't answer."; render(); });
}
function finishPtt() {
  var target = pttTarget; pttTarget = null; pttRecording = false;
  if (mediaStream) { mediaStream.getTracks().forEach(function (t) { t.stop(); }); mediaStream = null; }
  var blob = new Blob(mediaChunks, { type: mediaRecorder && mediaRecorder.mimeType ? mediaRecorder.mimeType : "audio/webm" });
  mediaChunks = [];
  // v0.9.6e: the silent exit dies. Through v0.9.5e an empty
  // recording returned here without a word — on the
  // operator's seat that silence WAS the bug's whole visible
  // shape (a live stream, a granted mic, and "nadda"). An
  // empty recording is a failure, and failures are named.
  if (!blob.size) { voiceMsg = "The recording came back empty — the window's recorder produced no audio, so nothing was sent."; render(); return; }
  if (CONFIG.backend !== "live") { voiceMsg = "Mock mode simulates the call — type what you'd say; real transcription runs through the live bridge."; render(); return; }
  voiceMsg = "Transcribing…"; if (view === "Settings") render();
  blobToB64(blob).then(function (b64) {
    return fetch("/api/voice/stt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio_b64: b64 }) }).then(function (r) { return r.json(); });
  }).then(function (j) {
    pttDeliver(j, target);
  }).catch(function () { voiceMsg = "Transcription failed — the bridge didn't answer."; render(); });
}
function pttToggle(target) {
  if (pttRecording) { stopPtt(); return; }
  reportMicState();
  startPtt(target);
}
