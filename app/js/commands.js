"use strict";
// commands.js: Command lists, CLI-first routing, and the shell pane: sessions,
// history and path completion.

/* --------------------------- command lists ----------------------------- */
// Autocomplete draws from what the system has installed: the built-in
// default set, plus installed commands. In live mode the installed list
// is bridge.py's real PATH scan; in mock mode it is managed in Settings.
var DEFAULT_COMMANDS = [
  { name: "ls", description: "List directory contents" },
  { name: "cat", description: "Print a file's contents" },
  { name: "cd", description: "Change directory" },
  { name: "pwd", description: "Print the working directory" },
  { name: "echo", description: "Print text back" },
  { name: "whoami", description: "Print the current user" },
  { name: "hostname", description: "Print the host name" },
  { name: "date", description: "Print the current date and time" },
  { name: "uname", description: "Print system information" },
  { name: "ps", description: "List running processes" },
  { name: "navi", description: "Navi system status" },
  { name: "help", description: "List the shell's commands" }
];
var CATALOG = [
  { name: "nmap", description: "Network discovery and port scanning" },
  { name: "grep", description: "Search text with patterns" },
  { name: "find", description: "Find files by name or attribute" },
  { name: "curl", description: "Transfer data from a URL" },
  { name: "ssh", description: "Remote shell to another host" },
  { name: "ping", description: "Check whether a host answers" },
  { name: "tail", description: "Print the end of a file" },
  { name: "dig", description: "DNS lookups" },
  { name: "netstat", description: "Show network connections and sockets" },
  { name: "whois", description: "Look up domain registration" }
];
var liveCommands = null;   // names from /api/commands (live mode)
function getCommands() {
  var out = DEFAULT_COMMANDS.map(function (c) { return { name: c.name, description: c.description, source: "default" }; });
  if (CONFIG.backend === "live" && liveCommands) {
    liveCommands.forEach(function (n) {
      if (!DEFAULT_COMMANDS.some(function (c) { return c.name === n; })) out.push({ name: n, description: "Installed on this system", source: "installed" });
    });
  } else {
    (CONFIG.installed || []).forEach(function (n) {
      var cat = CATALOG.filter(function (c) { return c.name === n; })[0];
      out.push({ name: n, description: cat ? cat.description : "Installed by the operator", source: "installed" });
    });
  }
  return out;
}
function ensureLiveCommands() {
  if (CONFIG.backend !== "live" || liveCommands) return;
  fetch("/api/commands").then(function (r) { return r.json(); }).then(function (j) { liveCommands = j.commands || []; }).catch(function () { liveCommands = []; });
}

/* ------------------ CLI-first routing + line coloring ----------------- */
// The dashboard mirror of the bridge's cli_route: "$" forces the
// shell, "> " forces Navi, the composer's latched mode (its CLI /
// Navi press-once toggles) decides unmarked lines, and only with
// no latch passed does a first word the system knows — the same
// getCommands() universe autocomplete offers — make a command.
// The composer predicts the route for its mode hint and live
// styling; the bridge makes the real call in live mode.
function routeOfLine(raw, latchedMode) {
  var text = String(raw || "").trim();
  if (text.charAt(0) === "$") return { kind: "cli", command: text.slice(1).trim(), forced: true };
  if (text === ">" || text.indexOf("> ") === 0) return { kind: "navi", text: text.slice(1).trim(), forced: true };
  if (latchedMode === "cli") return { kind: "cli", command: text, forced: false };
  if (latchedMode === "navi") return { kind: "navi", text: text, forced: false };
  var body = text;
  if (body === "sudo") body = "";
  else if (body.indexOf("sudo ") === 0) body = body.slice(5).trim();
  var first = (body.split(/\s+/)[0] || "").toLowerCase();
  if (first.indexOf("/") !== -1) first = first.split("/").pop();
  if (first && getCommands().some(function (c) { return c.name === first; })) return { kind: "cli", command: text, forced: false };
  return { kind: "navi", text: text, forced: false };
}
// The zsh-syntax-highlighting read of a command line, as HTML: the
// command word colored by whether the system knows it, sudo a
// keyword, flags, quoted strings, and paths each their own color.
// Used by the composer's live overlay and by the thread's terminal
// blocks, so a command reads the same while typed and once echoed.
function cmdTokensHtml(line) {
  var known = function (n) { return n === "chip" || getCommands().some(function (c) { return c.name === n; }); };
  var out = "", i = 0, expect = true;
  while (i < line.length) {
    var ch = line.charAt(i);
    if (/\s/.test(ch)) { var j = i; while (j < line.length && /\s/.test(line.charAt(j))) j++; out += esc(line.slice(i, j)); i = j; continue; }
    if (ch === '"' || ch === "'") { var k = i + 1; while (k < line.length && line.charAt(k) !== ch) k++; if (k < line.length) k++; out += "<span class='tk-str'>" + esc(line.slice(i, k)) + "</span>"; expect = false; i = k; continue; }
    if (ch === "$" && line.charAt(i + 1) === "{") { var b = line.indexOf("}", i + 2); var vend = b === -1 ? line.length : b + 1; out += "<span class='tk-kw'>" + esc(line.slice(i, vend)) + "</span>"; expect = false; i = vend; continue; }
    var two = line.slice(i, i + 2);
    if (two === ">>" || two === "&&" || two === "||") { out += "<span class='tk-op'>" + esc(two) + "</span>"; expect = true; i += 2; continue; }
    if (ch === "|" || ch === ">" || ch === "<" || ch === ";") { out += "<span class='tk-op'>" + esc(ch) + "</span>"; expect = true; i++; continue; }
    var e = i; while (e < line.length && !/\s/.test(line.charAt(e)) && "|><;".indexOf(line.charAt(e)) === -1 && !(line.charAt(e) === "&" && line.charAt(e + 1) === "&")) e++;
    if (e === i) { out += esc(ch); i++; continue; }
    var w = line.slice(i, e); i = e;
    if (w.charAt(0) === "$" && /^\$[A-Za-z_][A-Za-z0-9_]*$/.test(w)) { out += "<span class='tk-kw'>" + esc(w) + "</span>"; expect = false; continue; }
    if (/^-?\d+(\.\d+)?$/.test(w)) { out += "<span class='tk-num'>" + esc(w) + "</span>"; expect = false; continue; }
    if (expect && (w === "sudo" || w === "$")) { out += "<span class='tk-kw'>" + esc(w) + "</span>"; continue; }
    if (expect) { expect = false; var base = w.indexOf("/") !== -1 ? w.split("/").pop() : w; out += "<span class='" + (known(String(base).toLowerCase()) ? "tk-cmd" : "tk-bad") + "'>" + esc(w) + "</span>"; continue; }
    if (w.length > 1 && w.charAt(0) === "-") out += "<span class='tk-flag'>" + esc(w) + "</span>";
    else if (w.charAt(0) === "~" || w.indexOf("/") !== -1) out += "<span class='tk-path'>" + esc(w) + "</span>";
    else out += esc(w);
  }
  return out;
}
function execHtml(x) {
  return "<div class='exec mono'><span style='color:var(--cy)'>$ </span>" + cmdTokensHtml(x.command) + "\n" + esc(x.output) + "</div>";
}
function execExitInfo(x) {
  if (x && typeof x.exit_code === "number") return { code: x.exit_code, label: "exit " + x.exit_code, known: true };
  var m = String((x && x.output) || "").match(/\[exit (\d+)\]\s*$/);
  if (m) return { code: Number(m[1]), label: "exit " + m[1], known: true };
  return { code: null, label: "finished", known: false };
}
function execOutputClean(x) {
  var out = String((x && x.output) || "");
  if (x && typeof x.exit_code !== "number" && /\[exit \d+\]\s*$/.test(out)) out = out.replace(/\n?\[exit \d+\]\s*$/, "");
  return out;
}
function execChatHtml(x) {
  var info = execExitInfo(x);
  var h = "<div class='exec mono'>" + esc(execOutputClean(x)) + "</div>";
  if (info.known) h += "<div class='execstat mono'>" + esc(info.label) + "</div>";
  return h;
}
/* CLI Mode shell sessions (Build 3, #209): the page side. The
   session itself lives in the bridge; this is its record and its
   controls. Events poll in on a light timer while the Chat view
   is open, fold into the thread as SHELL records (persisted with
   the chat like exec blocks), and a full-screen program renders
   on the grid the bridge keeps \u2014 desktop pane only; a phone
   gets the streamed record and a note naming the difference. */
var shellUi = { chatId: null, live: false, ended: false, altScreen: false, screen: null, seq: 0, timer: null, fetching: false, credPending: false };
function modelStateNoticeHtml() {
  // v0.6.10e (#278): the named model state, rendered as itself —
  // a system notice in the chat surface, distinct from a Navi
  // message and from the red backend-error form. The bridge's
  // own words ride when it sent them; otherwise the state's
  // standing sentence speaks.
  var t;
  if (modelStateNotice.note) t = modelStateNotice.note;
  else if (modelStateNotice.state === "warming") t = "Navi is warming up — her model is still loading on this machine. Give her a moment, then ask again.";
  else if (modelStateNotice.state === "backend-error") t = "Something between this page and her answer broke the reply — if the failure was the bridge's, it is logged in the bridge's own record. Your ask wasn't answered; try again.";
  else if (modelStateNotice.state === "delivery-failed") t = "Her answer was still being delivered when the connection broke — nothing arrived, and nothing was saved as if it had. Ask again.";
  else t = "Navi's model isn't answering — the llamafile server doesn't appear to be running on this machine. Commands still work; check the server, then ask again.";
  return "<div class='modelstate' role='status'><span class='modelstate-dot'></span><span>" + esc(t) + "</span></div>";
}
function shellEventsHtml(events) {
  var h = "<div class='shellrec mono'>";
  (events || []).forEach(function (e) {
    if (e.kind === "in" && e.cred) h += "<div class='shell-in shell-cred'><span class='shell-badge " + (e.author === "navi" ? "navi" : "op") + "'>" + (e.author === "navi" ? "NAVI" : "OPERATOR") + "</span> " + esc(e.text) + " <span class='shell-cred-note'>password — fed to the prompt, never recorded</span></div>";
    else if (e.kind === "in") h += "<div class='shell-in'><span class='shell-badge " + (e.author === "navi" ? "navi" : "op") + "'>" + (e.author === "navi" ? "NAVI" : "OPERATOR") + "</span> " + esc(e.text) + "</div>";
    else if (e.kind === "out") h += "<pre class='shell-out'>" + esc(e.text) + "</pre>";
    else h += "<div class='shell-note'>" + esc(e.text) + "</div>";
  });
  return h + "</div>";
}
function shellFoldEvents(events, endedNow) {
  if (!events.length && !endedNow) return;
  var last = messages[messages.length - 1];
  if (!last || last.who !== "SHELL" || !last.shell || !last.shell.open) {
    last = { who: "SHELL", text: "", shell: { events: [], open: true }, ts: Date.now() };
    messages.push(last);
  }
  events.forEach(function (e) { last.shell.events.push(e); });
  if (endedNow) last.shell.open = false;
  persist();
  var msgsEl = document.getElementById("msgs");
  if (msgsEl) {
    var kids = msgsEl.querySelectorAll(".msg");
    var lastMsgEl = kids.length ? kids[kids.length - 1] : null;
    var rec = lastMsgEl ? lastMsgEl.querySelector(".shellrec") : null;
    if (rec && messages[messages.length - 1] === last && lastMsgEl.dataset.shellrec === "1") {
      rec.outerHTML = shellEventsHtml(last.shell.events);
    } else {
      var holder = document.createElement("div");
      holder.innerHTML = "<div class='msg' data-shellrec='1'><div class='msg-row'>" + msgAvatarHtml(last) + "<div class='msg-body'><div class='who'>" + msgWhoHtml(last) + "</div>" + shellEventsHtml(last.shell.events) + "</div></div></div>";
      msgsEl.appendChild(holder.firstChild);
    }
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
}
function shellPoll() {
  // Returns the poll's promise (resolving once the state has
  // folded in) so callers that act on the session's surface —
  // the open, the bring-forward — can wait for the fold
  // instead of racing it. Fire-and-forget callers (the 900 ms
  // watch) simply ignore the return.
  if (view !== "Chat" || CONFIG.backend !== "live" || shellUi.fetching) return Promise.resolve();
  var cid = String(activeChatId);
  if (shellUi.chatId !== cid) { shellUi.chatId = cid; shellUi.seq = 0; shellUi.live = false; shellUi.ended = false; shellUi.altScreen = false; shellUi.screen = null; }
  shellUi.fetching = true;
  return fetch("/api/shell/session/state?chatId=" + encodeURIComponent(cid) + "&since=" + shellUi.seq)
    .then(function (r) { return r.json(); })
    .then(function (st) {
      shellUi.fetching = false;
      if (!st || view !== "Chat" || String(activeChatId) !== cid) return;
      var hadLive = shellUi.live;
      var wasAlt = shellUi.altScreen;
      var wasLive = shellUi.live;
      var wasCred = shellUi.credPending;
      shellUi.live = !!st.live; shellUi.ended = !!st.ended;
      shellUi.altScreen = !!st.altScreen; shellUi.screen = st.screen || null;
      shellUi.credPending = !!st.credPending;
      if (typeof st.seq === "number") shellUi.seq = st.seq;
      if (st.events && st.events.length) shellFoldEvents(st.events, shellUi.ended);
      if (hadLive && !st.live && !st.ended) {
        shellFoldEvents([{ kind: "note", author: null, text: "the session ended when the bridge restarted \u2014 the shell is gone; nothing was carried over" }], true);
        shellUi.ended = true;
      }
      if (wasAlt !== shellUi.altScreen || wasLive !== shellUi.live || wasCred !== shellUi.credPending) { render(); return; }
      if (shellUi.altScreen && shellUi.screen) {
        var pre = document.getElementById("shell-screen");
        if (pre) pre.textContent = shellUi.screen.join("\n");
      }
    })
    .catch(function () { shellUi.fetching = false; });
}
function watchShellSession() {
  if (shellUi.timer) return;
  shellUi.timer = setInterval(shellPoll, 900);
}
function shellPost(path, body) {
  return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); });
}
function shellSessionOpen() {
  // Open (or return) this chat's standing session. Resolves
  // with the bridge's state payload; REJECTS with the refusal's
  // own words when the bridge will not open one, so callers can
  // degrade honestly instead of swallowing the failure.
  var cols = Math.max(40, Math.min(200, Math.floor(window.innerWidth / 8)));
  return shellPost("/api/shell/session/open", { chatId: String(activeChatId), cols: cols, rows: 24 }).then(function (j) {
    if (j && j.ok === false) throw new Error(j.error || "the bridge refused the session");
    shellUi.seq = 0; shellUi.chatId = String(activeChatId);
    // The open completes only once the session's state has
    // folded into the thread — callers that bring the session
    // forward (Build 5, #219) scroll to a record that exists.
    return shellPoll().then(function () { render(); return j; });
  });
}
function shellNoteInThread(text) {
  // A session-shaped note in the thread: the refusal, named in
  // the terminal record's own voice, never a silent failure.
  messages.push({ who: "SHELL", text: "", shell: { events: [{ kind: "note", author: null, text: text }], open: false }, ts: Date.now() });
  persist(); render();
}
var shellOpenInFlight = false;
function shellBringForward() {
  // Build 5 (#219): bringing the session forward is an ACT,
  // not a state check. Build 4's resume path trusted the
  // poll-fed shellUi.live cache and, when it read live, did
  // NOTHING \u2014 no render, no scroll, no focus \u2014 so a
  // session whose surface had drifted out of view (or whose
  // cached flag had drifted from the bridge) stayed
  // invisible, and the flip that should have restored it was
  // a no-op. Now every CLI latch re-asserts the surface: a
  // fresh state poll (the cache is never the last word on a
  // flip), a render, the thread scrolled to the terminal
  // record, and the composer focused \u2014 the session's
  // input, now that the composer is its only bar.
  watchShellSession();
  shellPoll();
  render();
  var msgsEl = document.getElementById("msgs");
  if (msgsEl) {
    var recs = msgsEl.querySelectorAll("[data-shellrec]");
    if (recs.length) { try { recs[recs.length - 1].scrollIntoView({ block: "end" }); } catch (e) { msgsEl.scrollTop = msgsEl.scrollHeight; } }
    else msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  var inp = document.getElementById("chat-in");
  if (inp) inp.focus();
}
function chatModeToggled(m) {
  // Build 4 (#214): the composer's CLI latch IS CLI Mode now.
  // Flipping to CLI opens (or resumes) this chat's standing
  // session; flipping back to Navi just routes input to chat
  // again \u2014 the session persists behind the toggle under
  // its own close rules. The switch gate: if the bridge
  // refuses the open, the flip degrades honestly \u2014 the latch
  // reverts to Navi and the refusal is named in the thread.
  // Build 5 (#219): a resume brings the session FORWARD \u2014
  // shellBringForward() runs on every CLI latch, whether the
  // session was just opened or was alive behind the toggle.
  if (m !== "cli") return;
  if (CONFIG.backend !== "live" || view !== "Chat") return;
  if (shellUi.live && shellUi.chatId === String(activeChatId)) { shellBringForward(); return; }
  if (shellOpenInFlight) return;
  shellOpenInFlight = true;
  shellSessionOpen().then(function () { shellOpenInFlight = false; shellBringForward(); }).catch(function (e) {
    shellOpenInFlight = false;
    chatMode = "navi"; persistChatMode();
    shellNoteInThread("The shell session could not be opened \u2014 " + (e && e.message ? e.message : "the bridge could not be reached") + ". The mode stayed with Navi.");
  });
}
function sendLineToShellSession(text) {
  // Build 4 (#214): a CLI-latched line is typed into the chat's
  // standing session \u2014 the terminal record is its rendering,
  // its input badged OPERATOR by the bridge's own event fold.
  // A leading $ is the latch gesture, not part of the line.
  // If the session cannot take the line, the failure is named
  // in the thread and the line runs NOWHERE else \u2014 never a
  // silent fallback to a one-shot or to Navi.
  var line = String(text || "").replace(/^\$\s*/, "");
  try { cliHistoryAppend(line); } catch (e) {}
  var deliver = function () {
    shellPost("/api/shell/session/input", { chatId: String(activeChatId), text: line + "\n" }).then(function (j) {
      if (j && j.ok === false) shellNoteInThread("The line was not typed into the session \u2014 " + (j.error || "no live session") + " It was not run anywhere else.");
      if (j && j.cred) { try { cliHistoryForget(line); } catch (e) {} }
      shellPoll();
    }).catch(function () {
      shellNoteInThread("The line could not reach the shell session \u2014 the bridge could not be reached. It was not run anywhere else.");
    });
  };
  if (shellUi.live && shellUi.chatId === String(activeChatId)) deliver();
  else shellSessionOpen().then(deliver).catch(function (e) {
    shellNoteInThread("The shell session could not be opened \u2014 " + (e && e.message ? e.message : "the bridge could not be reached") + ". The line was not run.");
  });
}
function wireShellUi() {
  // Build 5 (#219): the session's only control is Close, and
  // it lives in the session header / the pane head — both
  // carry data-shell-close and both bind here. (The retired
  // bar's own input and Type button are gone: the composer is
  // the session's input, wired with the rest of the composer.)
  document.querySelectorAll("[data-shell-close]").forEach(function (close) {
    close.onclick = function () {
      shellPost("/api/shell/session/close", { chatId: String(activeChatId) }).then(function () { shellPoll(); }).catch(function () {});
    };
  });
  var pane = document.getElementById("shell-pane");
  if (pane) pane.onkeydown = function (e) {
    var k = null;
    if (e.key === "Enter") k = "\r";
    else if (e.key === "Backspace") k = "\x7f";
    else if (e.key === "Tab") k = "\t";
    else if (e.key === "Escape") k = "\x1b";
    else if (e.key === "ArrowUp") k = "\x1b[A";
    else if (e.key === "ArrowDown") k = "\x1b[B";
    else if (e.key === "ArrowRight") k = "\x1b[C";
    else if (e.key === "ArrowLeft") k = "\x1b[D";
    else if (e.ctrlKey && e.key.length === 1) k = String.fromCharCode(e.key.toUpperCase().charCodeAt(0) - 64);
    else if (e.key.length === 1) k = e.key;
    if (k !== null) { e.preventDefault(); shellPost("/api/shell/session/input", { chatId: String(activeChatId), text: k, raw: true }).then(function () { shellPoll(); }).catch(function () {}); }
  };
}
function shellPaneVisible() {
  // The desktop full-screen pane: live, a program holding the
  // alternate screen, and a screen wide enough that the pane
  // renders (the phone block hides it by CSS — there the
  // header below carries the session instead).
  return !!(shellUi.live && shellUi.altScreen && shellUi.screen && window.innerWidth > 800);
}
function shellHeadHtml() {
  // Build 5 (#219): the session's header — status and Close,
  // NO input. The Build 3 session bar duplicated the composer
  // once Build 4 made the composer the session's input, so
  // the bar retired; what it carried that the composer does
  // not — the live status and the Close — lives here, and in
  // the pane head when the pane is the session's face.
  if (CONFIG.backend !== "live" || !shellUi.live) return "";
  if (shellPaneVisible()) return "";
  return "<div class='shellhead' id='shell-head' data-live='1'><span class='dot' style='background:#34d399'></span><span style='font-size:12px'><b>Shell session</b> \u2014 live in this chat" + (shellUi.altScreen ? " \u00b7 a program holds the full screen" : "") + "</span>" +
    "<button class='ghost shell-close' data-shell-close>Close session</button>" +
    (shellUi.altScreen ? "<span class='shell-mobile-note'>A full-screen program is running. On this screen size Apex streams its output into the thread instead of rendering the terminal pane \u2014 the pane is a desktop surface.</span>" : "") +
    "</div>";
}
function shellPaneHtml() {
  if (!shellUi.live || !shellUi.altScreen || !shellUi.screen) return "";
  return "<div class='shellpane' id='shell-pane' tabindex='0' aria-label='Terminal pane \u2014 click and type to the full-screen program'><div class='shellpane-head'><span>TERMINAL \u2014 FULL-SCREEN PROGRAM (CLICK AND TYPE)</span><span style='letter-spacing:0'><span class='dot' style='background:#34d399'></span> <b>Shell session</b> \u2014 live in this chat</span><button class='ghost shell-close' data-shell-close>Close session</button></div><pre id='shell-screen'>" + esc(shellUi.screen.join("\n")) + "</pre></div>";
}
function isLongNavi(text) {
  var t = String(text || "");
  return t.length >= 500 || t.split("\n").length >= 8 || t.indexOf("\x60\x60\x60") !== -1;
}
function firstHintLine(text, stripMd) {
  var lines = String(text || "").split("\n");
  for (var i = 0; i < lines.length; i++) { var l = lines[i].trim(); if (stripMd) l = l.replace(/^[#>*\-\x60\s]+/, "").replace(/[*_\x60]/g, "").trim(); if (l) return l.length > 90 ? l.slice(0, 90) + "…" : l; }
  return "";
}
var chatFoldState = {};
function looksLikeCommandLine(v) {
  var t = String(v || "").trim();
  if (!t) return false;
  if (t.charAt(0) === "$") return true;
  var first = (t.split(/\s+/)[0] || "").toLowerCase();
  if (first.indexOf("/") !== -1) first = first.split("/").pop();
  return getCommands().some(function (c) { return c.name === first; });
}
/* Persistent CLI history store (#27a): localStorage navi.cliHistory, chronological, cap 200. */
function cliHistoryStore() {
  try { var raw = localStorage.getItem("navi.cliHistory"); if (raw !== null) { var a = JSON.parse(raw); return Array.isArray(a) ? a.filter(function (x) { return typeof x === "string"; }) : []; } } catch (e) { return null; }
  try {
    var seed = [];
    (typeof chats !== "undefined" ? chats : []).forEach(function (c) { (c.messages || []).forEach(function (m) { if (m.exec && m.exec.command) seed.push(m.exec.command); else if (m.who === "YOU" && m.text) { try { if (routeOfLine(m.text).kind === "cli") seed.push(String(m.text).replace(/^\$\s*/, "")); } catch (e2) {} } }); });
    (typeof messages !== "undefined" ? messages : []).forEach(function (m) { if (m.exec && m.exec.command) seed.push(m.exec.command); });
    seed = seed.slice(-200);
    try { localStorage.setItem("navi.cliHistory", JSON.stringify(seed)); } catch (e3) {}
    return seed;
  } catch (e4) { return []; }
}
function cliHistoryAppend(line) {
  var v = String(line || "").trim(); if (!v) return;
  var a = cliHistoryStore(); if (!a) return;
  a.push(v); if (a.length > 200) a = a.slice(a.length - 200);
  try { localStorage.setItem("navi.cliHistory", JSON.stringify(a)); } catch (e) {}
}
function cliHistoryForget(line) {
  // v0.6.10e (#220): a line the bridge consumed as a credential
  // comes back out of the composer history — it was never a
  // command, and the history is a record like any other.
  var v = String(line || "").trim(); if (!v) return;
  var a = cliHistoryStore(); if (!a) return;
  var i = a.lastIndexOf(v); if (i < 0) return;
  a.splice(i, 1);
  try { localStorage.setItem("navi.cliHistory", JSON.stringify(a)); } catch (e) {}
}
function expandHistoryRefs(line, history) {
  var hist = history || [];
  var prev = hist.length ? hist[hist.length - 1] : null;
  var out = "", i = 0, changed = false, inS = false;
  while (i < line.length) {
    var ch = line.charAt(i);
    if (ch === "'") { inS = !inS; out += ch; i++; continue; }
    if (!inS && ch === "!") {
      var rest = line.slice(i);
      var mNum = rest.match(/^!(\d+)\b/);
      if (rest.indexOf("!!") === 0) { if (!prev) return { error: "No previous command for !!" }; out += prev; changed = true; i += 2; continue; }
      if (rest.indexOf("!$") === 0) { if (!prev) return { error: "No previous command for !$" }; var parts = prev.trim().split(/\s+/); out += parts[parts.length - 1]; changed = true; i += 2; continue; }
      if (mNum) { var n = Number(mNum[1]); if (n < 1 || n > hist.length) return { error: "No history event !" + n }; out += hist[n - 1]; changed = true; i += mNum[0].length; continue; }
    }
    out += ch; i++;
  }
  return changed ? { line: out, changed: true } : { line: line, changed: false };
}
var ARG_TABLE = { ls: ["-l", "-a", "-la", "-h"], cat: ["-n", "-b"], grep: ["-i", "-r", "-n", "-v", "--color"], ps: ["aux", "-ef", "-a"], git: ["status", "log", "diff", "add", "commit", "push", "pull", "branch", "checkout"], systemctl: ["status", "start", "stop", "restart", "enable", "disable"], cd: ["..", "~", "-"], find: ["-name", "-type", "-maxdepth"], tar: ["-czf", "-xzf", "-tzf", "-x", "-c"] };
var pathCompleteCache = {};
function mockPathComplete(prefix) {
  var slash = prefix.lastIndexOf("/");
  var dir = slash === -1 ? "" : prefix.slice(0, slash + 1), partial = slash === -1 ? prefix : prefix.slice(slash + 1);
  var base = dir === "" ? "/home/name" : (dir.replace(/\/$/, "") || "/");
  var entries = MOCK_DIRS[base] || [];
  var out = [];
  entries.forEach(function (nm) { if (nm.toLowerCase().indexOf(partial.toLowerCase()) === 0) { var isDir = nm.charAt(nm.length - 1) === "/"; out.push({ name: nm.replace(/\/$/, ""), description: isDir ? "Folder" : "File", replacement: dir + nm, source: isDir ? "folder" : "file", isDir: isDir }); } });
  Object.keys(MOCK_FILES).forEach(function (fp) { var parent = fp.slice(0, fp.lastIndexOf("/") + 1); if (parent === dir || (dir === "" && fp.indexOf("/home/name/") === 0)) { var nm = fp.split("/").pop(); if (nm.toLowerCase().indexOf(partial.toLowerCase()) === 0) out.push({ name: nm, description: "File", replacement: dir + nm, source: "file", isDir: false }); } });
  out.sort(function (a, b) { if (a.isDir !== b.isDir) return a.isDir ? -1 : 1; return a.name < b.name ? -1 : 1; });
  return out.slice(0, 12);
}
function tokenItemsForLine(value, caret) {
  var upto = value.slice(0, caret == null ? value.length : caret);
  var sp = upto.lastIndexOf(" ");
  var tok = sp === -1 ? upto : upto.slice(sp + 1);
  var tokStart = sp + 1;
  if (sp === -1) return null;
  var words = upto.slice(0, tokStart).trim().split(/\s+/).filter(Boolean);
  var cmd = (words[0] || "").replace(/^\$\s*/, "").toLowerCase();
  var items = [];
  var isPathy = tok.indexOf("/") !== -1 || tok.charAt(0) === "~" || tok.charAt(0) === ".";
  if (!isPathy) {
    (ARG_TABLE[cmd] || []).forEach(function (a) { if (a.toLowerCase().indexOf(tok.toLowerCase()) === 0 && a !== tok) items.push({ name: a, description: "Argument for " + cmd, source: "argument", replacement: a }); });
    var hist = cliHistoryStore() || [];
    var seen = {};
    hist.forEach(function (h) { var hw = h.trim().split(/\s+/); if ((hw[0] || "").toLowerCase() === cmd) hw.slice(1).forEach(function (t) { if (t.toLowerCase().indexOf(tok.toLowerCase()) === 0 && t !== tok && !seen[t]) { seen[t] = 1; items.push({ name: t, description: "Used before with " + cmd, source: "used-before", replacement: t }); } }); });
  }
  return { tok: tok, tokStart: tokStart, items: items.slice(0, 8), isPathy: isPathy, cmd: cmd };
}
