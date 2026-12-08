"use strict";
// voice.js: Sudo, voice, calls, and talking to her by voice.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

function renderSudo() {
  var needsAuth = CONFIG.sudo && CONFIG.backend === "live" && !sudoAuthed;
  var h = "<div class='stat'><span class='dot' style='background:" + (CONFIG.sudo ? "var(--danger)" : "var(--dim)") + "'></span><span class='t-dim'>SUDO MODE</span><br>" +
    "<span class='inline-flex items-center gap-8 mt-4'><button class='switch' id='sudo-sw' role='switch' aria-checked='" + (CONFIG.sudo ? "true" : "false") + "' aria-label='Sudo mode — Navi executes commands with admin privileges'><span class='knob'></span></button>" +
    "<span class='mono' style='font-weight:700;color:" + (CONFIG.sudo ? "var(--danger)" : "var(--text)") + "'>" + (CONFIG.sudo ? (needsAuth ? "On — authenticate" : "On — root") : "Off") + "</span></span>";
  if (needsAuth) {
    h += "<div class='mt-6'><label class='note' for='sudo-pw'>Sudo password — asked once per session:</label>" +
      "<input id='sudo-pw' type='password' autocomplete='off' aria-label='Sudo password for this session' placeholder='sudo password' class='mt-4'>" +
      "<button class='act mt-6' id='sudo-auth' style='padding:6px 10px'>Authenticate sudo</button>" +
      (sudoAuthError ? "<div class='t-danger text-sm mt-4'>" + esc(sudoAuthError) + "</div>" : "") +
      "</div>";
  }
  h += "<details id='sudo-warn'" + (sudoWarnOpen ? " open" : "") + " class='mt-6'>" +
    "<summary class='t-danger text-sm pointer'>Sudo Mode Warning</summary>" +
    "<div class='t-danger text-sm mt-4'>" + esc(SUDO_WARNING_LINE) + "</div></details></div>";
  return h;
}
function wireSudo() {
  var warn = document.getElementById("sudo-warn");
  if (warn) warn.addEventListener("toggle", function () { sudoWarnOpen = warn.open; });
  var sw = document.getElementById("sudo-sw");
  if (sw) sw.onclick = function () {
    CONFIG.sudo = !CONFIG.sudo;
    if (!CONFIG.sudo) {
      sudoPassword = ""; sudoAuthed = false; sudoAuthError = null;
      // Forget the password here AND close the bridge's root shell
      // there — turning sudo off should leave nothing root-shaped
      // open anywhere.
      if (CONFIG.backend === "live") fetch("/api/sudo/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(function () {});
    }
    saveCfg(); render();
  };
  var authBtn = document.getElementById("sudo-auth");
  if (authBtn) authBtn.onclick = function () {
    var field = document.getElementById("sudo-pw");
    var pw = field ? field.value : "";
    if (!pw) { sudoAuthError = "Enter the sudo password first."; render(); return; }
    authBtn.textContent = "Checking…"; authBtn.disabled = true;
    fetch("/api/sudo/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.ok) { sudoPassword = pw; sudoAuthed = true; sudoAuthError = null; }
        else if (j.error === "not found") { sudoPassword = ""; sudoAuthed = false; sudoAuthError = "That answer came from an older bridge with no sudo-auth endpoint — the bridge process was never restarted after the reinstall. Fully quit the app and relaunch it; see the BRIDGE OUT OF DATE note at the top of this column."; }
        else { sudoPassword = ""; sudoAuthed = false; sudoAuthError = j.error || "sudo authentication failed."; }
        render();
      })
      .catch(function () { sudoAuthError = "Could not reach the bridge to authenticate."; render(); });
  };
  var pwField = document.getElementById("sudo-pw");
  if (pwField) pwField.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); var b = document.getElementById("sudo-auth"); if (b) b.click(); } };
}
/* ------------------------------- voice ------------------------------- */
/* Mock mode's simulated voice catalog. Live mode never uses these:
   the bridge enumerates the installed engine's real voices and the
   picker is built from that list (see the Voice view). */
var KOKORO_VOICES = [["bf_isabella", "Isabella (UK female)"], ["af_heart", "Heart — warm, natural (US female)"], ["af_bella", "Bella (US female)"], ["af_sarah", "Sarah (US female)"], ["af_nicole", "Nicole (US female)"], ["am_michael", "Michael (US male)"], ["bf_emma", "Emma (UK female)"]];
var PIPER_VOICES = [["en_US-lessac-medium", "Lessac (US female)"], ["en_US-ryan-high", "Ryan (US male)"], ["en_GB-alan-medium", "Alan (UK male)"], ["en_GB-alba-medium", "Alba (UK female)"]];
var voiceCalls = null;
function fmtCallTime(sec) { var m = Math.floor(sec / 60), s = sec % 60; return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; }
function uploadSvg() { return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48'/></svg>"; }
function micSvg(size) { var s = size || 16; return "<svg aria-hidden='true' focusable='false' width='" + s + "' height='" + s + "' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z'/><path d='M19 10v2a7 7 0 0 1-14 0v-2'/><path d='M12 19v3'/></svg>"; }
function micOffSvg(size) { var s = size || 16; return "<svg aria-hidden='true' focusable='false' width='" + s + "' height='" + s + "' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M2 2l20 20'/><path d='M18.89 13.23A7.12 7.12 0 0 0 19 12v-2'/><path d='M5 10v2a7 7 0 0 0 12 5'/><path d='M15 9.34V5a3 3 0 0 0-5.68-1.33'/><path d='M9 9v3a3 3 0 0 0 5.12 2.12'/><path d='M12 19v3'/></svg>"; }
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
    .catch(function (e) { var why = e && e.message ? e.message : "no answer"; voiceState = { enabled: true, config: { stt_model: "small.en", tts_engine: "kokoro", tts_voice: "bf_isabella", rate: 1, pitch: 1 }, stt: { available: false, detail: "The voice check itself failed: " + why + "." }, tts: { available: false, detail: "If the rest of this page works, the bridge is up and its /api/voice endpoint is the failing piece — a bridge and dashboard from different builds can do that; fully relaunching the app lines them up." }, voices: [], voices_source: "current", call: null, offline: true }; voiceFetching = false; if (thenRender) render(); });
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
  var inCall = !!call;
  var avail = CONFIG.backend === "live" && voiceState ? (voiceState.stt.available && voiceState.tts.available) : null;
  var label = CONFIG.backend !== "live" ? "Simulated (mock mode)" : inCall ? "In a call with you" : voiceState && !voiceState.enabled ? "Off" : avail === false ? "Engines not installed" : "On — she can be called";
  var dot = inCall ? "var(--ok)" : avail === false ? "var(--warn)" : "#22d3ee";
  var sub = CONFIG.backend === "live" && voiceState ? "hears: faster-whisper " + esc(voiceState.config.stt_model) + " · speaks: " + esc(voiceState.config.tts_engine) + " " + esc(voiceState.config.tts_voice) : "local speech — faster-whisper hears, Kokoro speaks";
  return "<div class='stat'><span class='dot" + (inCall ? " pdot" : "") + "' style='background:" + dot + "'></span><span class='t-dim'>VOICE</span><br>" +
    "<span class='v mono'>" + esc(label) + "</span><br><span class='note'>" + sub + "</span></div>";
}
/* ----------------------------- her speech ----------------------------- */
// Her speech can be cut off. stopSpeaking() stops the line playing
// now and every line queued after it: each spoken chain remembers
// the speechGen it started under and goes quiet once that changes.
function playWavB64(b64) {
  return new Promise(function (resolve) {
    var audio = null;
    var settled = false;
    var done = function () {
      if (settled) return;
      settled = true;
      if (speechAudio === audio) { speechAudio = null; speechAudioDone = null; }
      resolve();
    };
    try {
      audio = new Audio("data:audio/wav;base64," + b64);
      speechAudio = audio; speechAudioDone = done;
      audio.onended = done;
      audio.onerror = done;
      var p = audio.play();
      if (p && p.catch) p.catch(done);
    } catch (e) { done(); }
  });
}
function stopSpeaking() {
  speechGen++;
  var a = speechAudio, d = speechAudioDone;
  speechAudio = null; speechAudioDone = null;
  if (a) { try { a.pause(); } catch (e) {} }
  if (d) d();
  try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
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
function fetchSpeech(text) {
  // One line of her speech as base64 WAV, or null when she can't
  // say it (the reason lands in voiceMsg).
  return fetch("/api/voice/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text }) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j.ok && j.audio_b64) return j.audio_b64;
      if (!j.ok) voiceMsg = j.error || "She couldn't speak that line.";
      return null;
    })
    .catch(function () { return null; });
}
function speakText(text) {
  var gen = speechGen;
  if (CONFIG.backend !== "live") return mockSpeak(text);
  return fetchSpeech(text).then(function (b64) { if (b64 && gen === speechGen) return playWavB64(b64); });
}
function speakSentences(text) {
  // Her reply, spoken sentence by sentence in order. She starts as
  // soon as the first sentence is ready, and each next sentence is
  // synthesized while the one before it plays, so there's no gap
  // between them. stopSpeaking() ends the chain.
  var parts = splitSentences(text);
  var gen = speechGen;
  var live = CONFIG.backend === "live";
  var audio = [];
  var fetchAt = function (i) {
    if (i < parts.length && !audio[i]) audio[i] = fetchSpeech(parts[i]);
    return audio[i];
  };
  var sayFrom = function (i) {
    if (i >= parts.length || gen !== speechGen) return Promise.resolve();
    if (!live) return mockSpeak(parts[i]).then(function () { return sayFrom(i + 1); });
    return fetchAt(i).then(function (b64) {
      if (gen !== speechGen) return null;
      fetchAt(i + 1);
      return b64 ? playWavB64(b64) : null;
    }).then(function () { return sayFrom(i + 1); });
  };
  return sayFrom(0);
}
function recordCallTurn(who, text, exec) {
  if (CONFIG.backend !== "live") return;
  fetch("/api/voice/call/turn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ who: who, text: text, exec: exec || null }) }).catch(function () {});
}
function startCall() {
  if (call || callStarting) return;
  voiceMsg = "";
  // The mic opens now, inside the click that started the call, so
  // the browser asks for it at a moment that makes sense and it's
  // ready by the time she has said hello.
  if (CONFIG.backend === "live") { wakeAudio(); openMic().catch(micFailed); }
  var begin = function () {
    callStarting = false;
    voiceMsg = "";
    call = { startedAt: Date.now(), turns: [] };
    callSeconds = 0; callState = "listening";
    callMuted = false; callMicOff = false; callHear = "";
    if (callTimer) clearInterval(callTimer);
    callTimer = setInterval(function () { callSeconds++; var el = document.getElementById("call-clock"); if (el) el.textContent = fmtCallTime(callSeconds); }, 1000);
    // She picks up: a greeting in her voice, recorded as the call's
    // first turn and filed into the conversation like the rest.
    var greeting = "Hey " + opName() + " — it's me, Navi. Good to hear you. What's on your mind?";
    call.turns.push({ who: "NAVI", text: greeting, exec: null, ts: Date.now() });
    messages.push({ who: "NAVI", text: greeting, exec: null, ts: Date.now() });
    recordCallTurn("navi", greeting, null);
    persist(); render();
    callState = "speaking"; render();
    var turn = callTurnSeq;
    speakText(greeting).then(function () { backToListening(turn); });
  };
  if (CONFIG.backend === "live") {
    callStarting = true;
    fetch("/api/voice/call/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) { callStarting = false; closeMic(); voiceMsg = j.error || "The call couldn't start."; render(); return; }
        // The bridge answered and the call is open on its side.
        // Opening the local panel is a separate step: an error in
        // it must never be reported as a bridge failure, so begin()
        // runs outside this chain's rejection path.
        try { begin(); } catch (e) { callStarting = false; if (window.console) console.error(e); }
      }, function () {
        // Only a genuine failure to reach the bridge lands here —
        // and it never banners over a call that has since begun.
        callStarting = false;
        if (!call) { closeMic(); voiceMsg = "Could not reach the bridge to start the call."; }
        render();
      });
  } else begin();
}
function backToListening(turn) {
  // She finished a reply: the call listens again. A reply she was
  // cut off from, or one a newer turn replaced, changes nothing.
  if (!call || turn !== callTurnSeq || callState !== "speaking") return;
  callState = "listening"; render();
  syncListening();
}
function interruptNavi() {
  // Cut her off mid-reply. The caller decides what listens next.
  if (!call || callState !== "speaking") return;
  stopSpeaking();
  callState = "listening";
  render();
}
function callNaviTurn(text) {
  if (!call) return;
  // A new turn replaces whatever she was saying and any hands-free
  // take that was still open.
  stopSpeaking();
  if (talkTake && talkTake.how === "auto") endTake(false);
  var turn = ++callTurnSeq;
  callHear = "";
  call.turns.push({ who: "YOU", text: text, exec: null, ts: Date.now() });
  messages.push({ who: "YOU", text: text, exec: null, ts: Date.now() });
  recordCallTurn("you", text, null);
  persist(); callState = "thinking"; render();
  var done = function (r) {
    if (!call) return;
    call.turns.push({ who: "NAVI", text: r.text, exec: r.exec, sources: r.sources || null, ts: Date.now() });
    messages.push({ who: "NAVI", text: r.text, exec: r.exec, sources: r.sources || null, ts: Date.now() });
    recordCallTurn("navi", r.text, r.exec);
    persist();
    // The answer to a turn you've since talked over stays in the
    // thread, but she doesn't read it out.
    if (turn !== callTurnSeq) { render(); return; }
    callState = "speaking"; render();
    // A CLI-routed turn carries no reply text — what she says on
    // the call is the terminal output itself.
    speakSentences(r.text || (r.exec ? r.exec.output : "")).then(function () { backToListening(turn); });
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
      liveChat(text).then(done).catch(function (e) { done({ text: "I hit a snag answering that: " + e.message, exec: null }); });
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
  callTurnSeq++;
  if (callTimer) { clearInterval(callTimer); callTimer = null; }
  talkHold = null;
  if (talkTake) endTake(false);
  stopSpeaking();
  closeMic();
  callMuted = false; callMicOff = false; callHear = "";
  var finish = function () {
    var n = finished.turns.filter(function (t) { return t.who === "YOU"; }).length;
    messages.push({ who: "NAVI", ts: Date.now(), text: "— voice call ended · " + n + " exchange" + (n === 1 ? "" : "s") + " over " + fmtCallTime(secs) + " — the call is recorded in voice/calls.json and stays part of this conversation.", exec: null });
    persist(); refreshVoiceCalls(); render();
  };
  if (CONFIG.backend === "live") {
    fetch("/api/voice/call/end", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(finish).catch(finish);
  } else finish();
}
function toggleMute() {
  if (!call) return;
  callMuted = !callMuted;
  callMicOff = false;
  setMicEnabled(!callMuted);
  if (callMuted && talkTake && talkTake.how === "auto") endTake(false);
  render();
  syncListening();
}
function blobToB64(blob) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () { var s = String(reader.result || ""); resolve(s.slice(s.indexOf(",") + 1)); };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/* ---------------------------- talking to her ---------------------------- */
// How you talk to her:
//  - In chat, hold Space (the composer empty, in Navi mode) or hold
//    the mic button, talk, and let go to send. A quick tap on the
//    mic listens hands-free instead and sends when you pause; tap
//    again to send sooner. Esc throws the take away.
//  - A call is hands-free. The mic stays open for the call, and a
//    pause in your talking sends what you said. Nothing listens
//    while she speaks, so she never hears herself: hold Space to
//    cut in, or tap it to stop her. Mute stops the listening;
//    holding Space still talks while muted.
// A take is one MediaRecorder recording on the shared mic stream.
// The meter reads the same stream through an AnalyserNode, and
// takeStep() is the voice-activity check that ends hands-free
// takes.
var VU_SHAPE = [0.55, 0.8, 1, 0.8, 0.55];
function wakeAudio() {
  // One AudioContext for the session, made or resumed inside a
  // click or key press: WebKit keeps one made outside a gesture
  // suspended, and a suspended meter reads silence.
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!micCtx && AC) { try { micCtx = new AC(); } catch (e) { micCtx = null; } }
  if (micCtx && micCtx.state === "suspended" && micCtx.resume) micCtx.resume().catch(function () {});
  return micCtx;
}
function openMic() {
  if (mediaStream && mediaStream.active) return Promise.resolve(mediaStream);
  if (micOpening) return micOpening;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
    micState = "unavailable";
    return Promise.reject(new Error("unavailable"));
  }
  var epoch = micEpoch;
  micOpening = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    .then(function (stream) {
      micOpening = null;
      // closeMic() ran while the browser was still asking: nobody
      // wants this stream any more, so it closes at once.
      if (epoch !== micEpoch) { stream.getTracks().forEach(function (t) { t.stop(); }); throw new Error("closed"); }
      micState = "ok"; mediaStream = stream; micNoise = 0.006;
      if (call && callMuted) setMicEnabled(false);
      startMeter(stream);
      return stream;
    }, function (e) {
      micOpening = null;
      micState = e && e.name === "NotFoundError" ? "unavailable" : "refused";
      throw e;
    });
  return micOpening;
}
function closeMic() {
  micEpoch++;
  stopMeter();
  if (mediaStream) { mediaStream.getTracks().forEach(function (t) { t.stop(); }); mediaStream = null; }
}
function setMicEnabled(on) {
  if (mediaStream) mediaStream.getAudioTracks().forEach(function (t) { t.enabled = on; });
}
function micFailed(e) {
  if (e && e.message === "closed") return;
  if (call) callMicOff = true;
  voiceMsg = micState === "unavailable"
    ? "No microphone is available here, so Navi can't hear you. Type what you'd say instead."
    : "Microphone access was refused — Navi can't hear you until the mic is allowed. In the standalone window, check the OS privacy/sound settings for Apex (her shell grants the dashboard's own mic requests; the OS prompt is the gate). In a browser, allow the mic for this page. Or type instead.";
  render();
}
function startMeter(stream) {
  stopMeter();
  var ctx = wakeAudio();
  if (!ctx) return;
  try {
    var src = ctx.createMediaStreamSource(stream);
    var an = ctx.createAnalyser();
    an.fftSize = 1024;
    // A silent path to the speakers: some engines only process
    // nodes that lead somewhere.
    var mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(an); an.connect(mute); mute.connect(ctx.destination);
    micMeter = { src: src, an: an, mute: mute, buf: new Float32Array(an.fftSize), bytes: null, last: Date.now(), timer: setInterval(meterTick, 40) };
  } catch (e) { micMeter = null; }
}
function stopMeter() {
  if (!micMeter) return;
  clearInterval(micMeter.timer);
  try { micMeter.src.disconnect(); micMeter.mute.disconnect(); } catch (e) {}
  micMeter = null; micLevel = 0;
  paintMeters();
}
function meterTick() {
  var m = micMeter;
  if (!m) return;
  var now = Date.now(), dt = Math.min(200, now - m.last);
  m.last = now;
  var sum = 0, i;
  if (m.an.getFloatTimeDomainData) {
    m.an.getFloatTimeDomainData(m.buf);
    for (i = 0; i < m.buf.length; i++) sum += m.buf[i] * m.buf[i];
  } else {
    m.bytes = m.bytes || new Uint8Array(m.an.fftSize);
    m.an.getByteTimeDomainData(m.bytes);
    for (i = 0; i < m.bytes.length; i++) { var v = (m.bytes[i] - 128) / 128; sum += v * v; }
  }
  var rms = Math.sqrt(sum / m.an.fftSize);
  // The meter: about -58 dBFS reads as nothing and -12 dBFS as full.
  var lvl = Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-7) + 58) / 46));
  micLevel = lvl > micLevel ? lvl : micLevel * 0.75 + lvl * 0.25;
  if (talkTake) takeStep(talkTake, rms, dt);
  paintMeters();
}
function takeStep(r, rms, dt) {
  // The voice-activity check. The room's noise floor is learned
  // while nobody talks; talking is a level well above it for more
  // than 120 ms, and a pause is the level falling back near it.
  r.age += dt;
  var start = Math.max(0.018, micNoise * 3);
  var stop = Math.max(0.01, micNoise * 1.8);
  if (r.age < 300) {
    // The first moments only learn the room: on a call, the tail
    // of her own last word may still be in the air. Anything as
    // loud as talking is left out of the noise floor.
    if (rms < start) micNoise += (rms - micNoise) * 0.1;
    return;
  }
  if (!r.talking) {
    if (rms > start) {
      r.above += dt;
      if (r.above >= 120) { r.talking = true; r.heard = true; r.silence = 0; if (call) { callHear = "speech"; paintTalk(); } }
    } else {
      r.above = Math.max(0, r.above - dt);
      r.idle += dt;
      micNoise += (Math.min(rms, 0.05) - micNoise) * 0.03;
    }
  } else {
    r.speech += dt;
    r.silence = rms < stop ? r.silence + dt : 0;
  }
  if (r.how === "hold") return;
  if (r.talking && r.silence >= (r.how === "auto" ? 850 : 1300)) {
    if (r.how === "auto" && r.speech < 350) {
      // A cough or a click, not words: keep listening.
      r.talking = false; r.speech = 0; r.above = 0;
      if (call) { callHear = ""; paintTalk(); }
      return;
    }
    endTake(true);
    return;
  }
  // A minute is plenty for one turn; send what's there.
  if (r.age >= 60000) { endTake(true); return; }
  // A tapped take that never got loud enough: send it anyway and
  // let the transcriber decide, rather than lose quiet words.
  if (r.how === "tap" && !r.heard && r.age >= 12000) { endTake(true); return; }
  // A hands-free call take with nothing said for a few seconds
  // starts over (never while the level is rising), so the silence
  // ahead of your words stays short and transcribing stays quick.
  if (r.how === "auto" && !r.talking && r.idle >= 4000 && r.above === 0) recycleTake(r);
}
function recycleTake(r) {
  // The fresh recorder starts before the old one stops, so no
  // moment of the call goes unrecorded.
  talkTake = null;
  beginTake(r.target, r.how);
  r.send = false;
  try { if (r.rec.state !== "inactive") r.rec.stop(); else finishTake(r); } catch (e) { finishTake(r); }
}
function beginTake(target, how) {
  if (!mediaStream || talkTake) return;
  var rec;
  try { rec = new MediaRecorder(mediaStream); rec.start(); } catch (e) { micFailed(e); return; }
  var r = { rec: rec, chunks: [], target: target, how: how, send: false, done: false, started: Date.now(), age: 0, above: 0, idle: 0, speech: 0, silence: 0, talking: false, heard: false };
  rec.ondataavailable = function (e) { if (e.data && e.data.size) r.chunks.push(e.data); };
  rec.onstop = function () { finishTake(r); };
  talkTake = r;
  if (call) callHear = "";
  if (voiceMsg && how !== "auto") { voiceMsg = ""; render(); }
  paintTalk();
}
function endTake(send) {
  var r = talkTake;
  if (!r) return;
  r.send = !!send;
  talkTake = null;
  if (send && call) callHear = "transcribing";
  try { if (r.rec.state !== "inactive") r.rec.stop(); else finishTake(r); } catch (e) { finishTake(r); }
  paintTalk();
}
function finishTake(r) {
  if (r.done) return;
  r.done = true;
  // Dictation closes the mic as soon as it's done; a call keeps it.
  if (!call && !talkTake && !talkHold) closeMic();
  var blob = new Blob(r.chunks, { type: r.rec.mimeType || "audio/webm" });
  if (!r.send || !blob.size) {
    if (call) { callHear = ""; syncListening(); }
    paintTalk();
    return;
  }
  if (CONFIG.backend !== "live") { voiceMsg = "Mock mode simulates the call — type what you'd say; real transcription runs through the live bridge."; render(); return; }
  var chatTake = !call;
  if (chatTake) talkBusy++;
  paintTalk();
  var settle = function () { if (chatTake) talkBusy = Math.max(0, talkBusy - 1); if (call) callHear = ""; paintTalk(); };
  blobToB64(blob).then(function (b64) {
    return fetch("/api/voice/stt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audio_b64: b64 }) }).then(function (res) { return res.json(); });
  }).then(function (j) {
    settle();
    if (!j.ok) { voiceMsg = j.error || "Transcription failed."; render(); syncListening(); return; }
    var text = String(j.text || "").trim();
    if (!text) {
      // A hands-free take with no words in it is just the room:
      // listen again without a word. A take you asked for gets a
      // note.
      if (r.how !== "auto") { voiceMsg = "I didn't catch any words in that — try again, a little closer to the mic."; render(); }
      else paintTalk();
      syncListening();
      return;
    }
    voiceMsg = "";
    // On a call, whatever started the take, the words go to the
    // call; a chat take sends like the composer. A call take whose
    // call has ended goes nowhere.
    if (call) callNaviTurn(text);
    else if (r.target === "chat") sendChat(text);
    else render();
  }).catch(function () { settle(); voiceMsg = "Transcription failed — the bridge didn't answer."; render(); syncListening(); });
}
function syncListening() {
  // On a call, keep a hands-free take open whenever it's your turn.
  if (!call || CONFIG.backend !== "live" || callState !== "listening" || callMuted || callMicOff || callHear === "transcribing" || talkTake) return;
  openMic().then(function () {
    if (call && callState === "listening" && !callMuted && callHear !== "transcribing" && !talkTake) beginTake("call", "auto");
  }, micFailed);
}
function startHold(src, target) {
  // Space or the mic button went down: record until it comes up.
  wakeAudio();
  var h = talkHold = { src: src, target: target, at: Date.now(), up: 0 };
  if (call && callState === "speaking") interruptNavi();
  if (call && callMuted) setMicEnabled(true);
  if (call) callMicOff = false;
  if (talkTake) { talkTake.how = "hold"; paintTalk(); return; }
  openMic().then(function () {
    if (talkHold === h) {
      if (talkTake) { talkTake.how = "hold"; paintTalk(); } else beginTake(target, "hold");
      return;
    }
    // Let go before the mic opened (the first time, the browser
    // asks first). A quick tap on the button still means "listen
    // hands-free"; a longer hold was talking into nothing, so say
    // the mic is ready now.
    if (talkTake) return;
    if (h.src === "pointer" && h.up - h.at < 300) { beginTake(target, "tap"); return; }
    if (call) syncListening(); else closeMic();
    if (h.up - h.at >= 300) { voiceMsg = "The mic is on now — hold Space or the mic button while you talk."; render(); }
  }, function (e) { if (talkHold === h) talkHold = null; micFailed(e); });
}
function releaseHold() {
  var h = talkHold;
  if (!h) return;
  talkHold = null;
  h.up = Date.now();
  var r = talkTake;
  // Still opening the mic: startHold() finishes the job.
  if (!r || r.how !== "hold") return;
  var held = h.up - h.at;
  if (h.src === "pointer" && held < 300) {
    // A tap on the button: listen hands-free and send at the pause.
    r.how = "tap";
    paintTalk();
  } else if (held < 250) {
    // A tap of Space. On a call it only stops her, and hands-free
    // listening carries on; in chat it does nothing.
    if (call && !callMuted) { r.how = "auto"; paintTalk(); }
    else endTake(false);
  } else endTake(true);
  if (call && callMuted) setMicEnabled(false);
}
function cancelTake() {
  talkHold = null;
  if (talkTake) endTake(false);
  if (call && callMuted) setMicEnabled(false);
}
function toggleTap(target) {
  // The mic button pressed from the keyboard: start a hands-free
  // take, or send the one that's open.
  wakeAudio();
  if (talkTake && talkTake.how !== "auto") { endTake(true); return; }
  if (talkTake) { talkTake.how = "tap"; paintTalk(); return; }
  openMic().then(function () { beginTake(target, "tap"); }, micFailed);
}
function wireMicButton(btn, target) {
  btn.onpointerdown = function (e) {
    if (e.button !== 0) return;
    e.preventDefault();
    // A second tap sends the hands-free take the first one opened.
    if (talkTake && talkTake.how === "tap") { endTake(true); return; }
    startHold("pointer", target);
    // The button may be rebuilt by a render while it's held, so the
    // release is heard on the document.
    var up = function (ev) {
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      if (!talkHold || talkHold.src !== "pointer") return;
      if (ev.type === "pointercancel") cancelTake();
      else releaseHold();
    };
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
  };
  // Enter or Space on the focused button arrives as a click with
  // no pointer behind it (detail 0).
  btn.onclick = function (e) { if (e.detail === 0) toggleTap(target); };
  btn.oncontextmenu = function (e) { e.preventDefault(); };
}
function spaceTalkTarget(e) {
  // Where a Space press should talk to, or null to leave Space
  // alone: a focused button, link, field with text, or other
  // control keeps its own Space.
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return null;
  var el = document.activeElement;
  if (el && el !== document.body) {
    var tag = el.tagName;
    if (el.isContentEditable || /^(TEXTAREA|SELECT|BUTTON|A|SUMMARY|OPTION|IFRAME|AUDIO|VIDEO)$/.test(tag)) return null;
    if (tag === "INPUT" && (!/^(chat-in|call-type)$/.test(el.id) || el.value !== "")) return null;
    var role = el.getAttribute && el.getAttribute("role");
    if (role && /^(button|switch|checkbox|radio|tab|menuitem|option|link|slider|textbox|combobox|listbox)$/.test(role)) return null;
  }
  if (call) {
    // Only where the call panel is on screen.
    if (!document.getElementById("call-end") || CONFIG.backend !== "live") return null;
    return callState === "thinking" || callHear === "transcribing" ? "busy" : "call";
  }
  if (view === "Chat" && CONFIG.backend === "live" && document.getElementById("chat-mic") && llama.status === "running" && chatMode !== "cli") return "chat";
  return null;
}
function isSpace(e) { return e.code === "Space" || e.key === " "; }
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && talkTake && talkTake.how !== "auto") { e.preventDefault(); e.stopPropagation(); cancelTake(); return; }
  if (!isSpace(e)) return;
  // Held down: the key repeats, and none of the repeats may type.
  if (talkHold && talkHold.src === "space") { e.preventDefault(); return; }
  var where = spaceTalkTarget(e);
  if (!where) return;
  e.preventDefault();
  if (e.repeat || where === "busy") return;
  startHold("space", where);
}, true);
document.addEventListener("keyup", function (e) {
  if (isSpace(e) && talkHold && talkHold.src === "space") { e.preventDefault(); releaseHold(); }
}, true);
// Switching away mid-hold means no keyup or pointerup ever comes:
// treat it as letting go.
window.addEventListener("blur", function () { if (talkHold) releaseHold(); });

/* ------------------------------ painting ------------------------------ */
function callStatusText() {
  var live = CONFIG.backend === "live";
  if (callState === "thinking") return "Navi is thinking…";
  if (callState === "speaking") return live ? "Navi is speaking — hold Space to cut in" : "Navi is speaking…";
  if (!live) return "Your turn — type what you'd say";
  if (callMicOff) return "The mic is off — type what you'd say";
  if (callHear === "transcribing") return "Got it…";
  if (talkTake && talkTake.how === "hold") return "Listening — let go to send";
  if (talkTake && talkTake.how === "tap") return "Listening — pause to send";
  if (callMuted) return "Muted — hold Space to talk anyway";
  if (callHear === "speech") return "Hearing you…";
  if (!talkTake) return "Opening the mic…";
  return "Listening — just talk";
}
function callWaveClass() {
  if (callState === "speaking") return "speaking";
  if (talkTake) return "live" + (talkTake.talking ? " heard" : "");
  return "idle";
}
function callPanelHtml(note) {
  // The call's controls, shared by the chat window and the Voice
  // page: the meter, clock and status, then Interrupt (while she
  // speaks), Mute and End.
  var live = CONFIG.backend === "live";
  return "<div class='flex gap-14 items-center wrap'>" +
    "<span class='wave " + callWaveClass() + "' id='call-wave' aria-hidden='true'><i></i><i></i><i></i><i></i><i></i></span>" +
    "<div><b class='mono text-xl' id='call-clock'>" + fmtCallTime(callSeconds) + "</b><br><span class='note' id='call-status'>" + esc(callStatusText()) + "</span></div>" +
    "<span class='ml-auto flex gap-8 items-center'>" +
    (callState === "speaking" ? "<button class='ghost' id='call-stop' aria-label='Interrupt Navi and listen again'>Interrupt</button>" : "") +
    (live ? "<button class='callbtn sm mute' id='call-mute' aria-pressed='" + (callMuted ? "true" : "false") + "' aria-label='Mute your microphone' title='" + (callMuted ? "Unmute" : "Mute") + "'>" + (callMuted ? micOffSvg(22) : micSvg(22)) + "</button>" : "") +
    "<button class='callbtn sm end' id='call-end' aria-label='End the call'>End</button></span></div>" +
    "<div class='mt-8 note'>" + note + "</div>";
}
function wireCallControls() {
  var end = document.getElementById("call-end");
  if (end) end.onclick = function () { endCall(); };
  var mute = document.getElementById("call-mute");
  if (mute) mute.onclick = function () { wakeAudio(); toggleMute(); };
  var stop = document.getElementById("call-stop");
  if (stop) stop.onclick = function () { wakeAudio(); interruptNavi(); syncListening(); };
  paintMeters();
}
function micButtonHtml() {
  var on = !!talkTake && talkTake.how !== "auto";
  return "<button class='ghost mic" + (on ? " rec" : "") + (talkBusy ? " busy" : "") + "' id='chat-mic' data-ptt='chat' aria-pressed='" + (on ? "true" : "false") + "' aria-label='Talk to Navi: hold to talk and let go to send, or tap and talk, and she sends when you pause' title='Hold to talk, or tap and talk. You can also hold Space.'>" + micSvg() + "</button>";
}
function talkPlaceholder() {
  if (talkTake && talkTake.how === "hold") return "Listening… let go to send";
  if (talkTake && talkTake.how === "tap") return "Listening… pause or tap the mic to send";
  if (talkBusy) return "Transcribing…";
  return "";
}
function calmMotion() {
  if (document.body && document.body.getAttribute("data-motion") === "potato") return true;
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
}
function paintMeters() {
  // The level meters, painted in place every tick: the call's wave
  // follows your voice, and the mic button's ring grows with it.
  // With reduced motion the bars hold still and only brighten while
  // you talk.
  var calm = calmMotion();
  var w = document.getElementById("call-wave");
  if (w) {
    var live = w.classList.contains("live");
    var bars = w.children;
    for (var i = 0; i < bars.length; i++) {
      bars[i].style.transform = live && !calm ? "scaleY(" + Math.min(1, 0.18 + micLevel * VU_SHAPE[i] * (0.85 + Math.random() * 0.3)).toFixed(3) + ")" : "";
    }
  }
  var m = document.getElementById("chat-mic");
  if (m) m.style.setProperty("--lvl", m.classList.contains("rec") && !calm ? micLevel.toFixed(3) : "0");
}
function paintTalk() {
  // Talking state changes often, so it's painted in place instead of
  // re-rendering the view.
  var st = document.getElementById("call-status");
  if (st) { var t = callStatusText(); if (st.textContent !== t) st.textContent = t; }
  var w = document.getElementById("call-wave");
  if (w) w.className = "wave " + callWaveClass();
  var m = document.getElementById("chat-mic");
  if (m) {
    var on = !!talkTake && talkTake.how !== "auto";
    m.classList.toggle("rec", on);
    m.classList.toggle("busy", talkBusy > 0);
    m.setAttribute("aria-pressed", on ? "true" : "false");
  }
  var inp = document.getElementById("chat-in");
  if (inp) {
    inp.placeholder = chatPlaceholder();
    if (inp.parentNode && inp.parentNode.classList) inp.parentNode.classList.toggle("talking", !!talkTake && talkTake.how !== "auto");
  }
  paintMeters();
}
