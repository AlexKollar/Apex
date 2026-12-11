"use strict";
// chat-stream.js: A turn in flight: streamed replies, the shell road, and the
// composer's autocomplete.

// Ghost-hint history for the chat composer: the CLI lines already
// run in this conversation, newest first — terminal blocks carry
// their command; operator lines count when they routed to the CLI.
function chatCliHistory() {
  var store = cliHistoryStore();
  if (store) { var out = [], seen = {}; for (var i = store.length - 1; i >= 0; i--) { var l = store[i]; if (l && !seen[l]) { seen[l] = 1; out.push(l); } } return out; }
  var out2 = [], seen2 = {};
  for (var j = messages.length - 1; j >= 0 && out2.length < 50; j--) { var m = messages[j]; var line = null; if (m.exec && !m.text) line = m.exec.command; else if (m.who === "YOU" && routeOfLine(m.text).kind === "cli") line = m.text; if (line && !seen2[line]) { seen2[line] = 1; out2.push(line); } }
  return out2;
}
function execContextText(x) {
  var out = String(x.output || "");
  var note = "";
  if (out.length > 1200) { note = "\n… [terminal output truncated for context — " + out.length + " characters in full]"; out = out.slice(0, 1200); }
  return "$ " + x.command + "\n" + out + note;
}
var CHAT_STREAM_STALL_MS = 30000; // v0.9.2e: the chat stream's stall bound — the bridge heartbeats every 5s while a turn composes, so 30s without any frame is a dead road, not a slow answer
function readChatStream(r) {
  // v0.6.11e (#278): read a streamed chat delivery (NDJSON
  // frames over a chunked response). "working" frames are
  // heartbeats — they prove the road is alive while the turn
  // composes and are otherwise ignored; the "final" frame
  // carries the turn's whole payload. Resolves to the final
  // frame, or null when the stream ends without one (a
  // delivery failure, named by the caller).
  // v0.9.2e (Live Test Two, Defect 1): a stream that never
  // ends AND never emits a final frame used to hang this
  // promise forever — naviThinking never cleared, the status
  // poll stayed suppressed behind it, and the seat froze
  // mid-send. Every read is now raced against the stall
  // bound: a stalled read cancels the stream and resolves
  // exactly like a frameless end — the caller's named
  // delivery failure — so every send reaches a terminal
  // state and the thinking flag always comes down.
  var reader = r.body.getReader();
  var dec = new TextDecoder();
  var buf = "";
  var finalFrame = null;
  function readWithStall() {
    var timer = null;
    var stall = new Promise(function (resolve) { timer = setTimeout(function () { resolve({ stalled: true }); }, CHAT_STREAM_STALL_MS); });
    return Promise.race([reader.read(), stall]).then(function (res) { if (timer) clearTimeout(timer); return res; });
  }
  function pump() {
    return readWithStall().then(function (res) {
      if (res && res.stalled) { try { reader.cancel(); } catch (e) {} return finalFrame; }
      if (res.done) return finalFrame;
      buf += dec.decode(res.value, { stream: true });
      var lines = buf.split("\n");
      buf = lines.pop();
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i].trim();
        if (!ln) continue;
        var fr = null;
        try { fr = JSON.parse(ln); } catch (e) { fr = null; }
        if (fr && fr.frame === "final") finalFrame = fr;
      }
      if (finalFrame) { try { reader.cancel(); } catch (e) {} return finalFrame; }
      return pump();
    });
  }
  return pump();
}
function liveChat(text, speak) {
  // Sliding history: only the last 20 messages ride to the model
  // (the slice above). Prefill is paid per token on CPU — an
  // ever-growing transcript would make every reply slower than the
  // last. The full conversation stays in this tab; only her view
  // of it slides. The bridge caps again on its side.
  // Reply presentation rule (the operator's call, stated plainly):
  // her answers are never typed out character by character. The
  // typing indicator covers the whole wait, and when the reply is
  // ready it renders complete, all at once. Do not add a typewriter
  // reveal here. (v0.6.11e, #278: the DELIVERY is streamed — the
  // bridge exercises the socket with heartbeat frames while the
  // turn composes, so a dead connection is detected in seconds
  // instead of at the end of a long generation — but the reply
  // itself still arrives whole, in the stream's final frame, and
  // renders all at once exactly as before.)
  // Terminal blocks ride as context: a block the operator produced
  // by running a command directly (CLI-first) becomes a system note
  // carrying the command and its output, and a block attached to
  // one of her replies folds into that reply's content — so her
  // next answer can reason over what the terminal showed (list a
  // folder, then ask her about a file in the listing) instead of
  // starting blind. Earlier builds filtered exec blocks out of
  // history entirely; that is exactly what CLI-first reverses.
  var hist = [];
  messages.slice(-20).forEach(function (x) {
    if (x.exec && !x.text) {
      hist.push({ role: "system", content: "Terminal output from earlier in this conversation — the operator ran this command directly in the chat:\n" + execContextText(x.exec), ts: (typeof x.ts === "number" && x.ts > 0) ? x.ts : undefined });
      return;
    }
    var content = x.who === "NAVI" ? stripCite(x.text) : String(x.text || "").replace(/^>\s+/, "");
    if (x.exec) content += "\n\n[terminal]\n" + execContextText(x.exec);
    // Build 6 (#224): a hollow history entry never rides — the
    // model server refuses the whole request over one empty
    // content (the call-killing 400). The bridge guards the
    // same line for every other caller; the page keeps its own
    // history clean at the source.
    if (!String(content).trim()) return;
    // v0.6.24e (#371): the turn's own stamp rides along —
    // the thread entry has carried its moment since it was
    // written (ts, stamped at write time); the bridge
    // renders it as a bracket in the context she reads, so
    // "that, from five minutes ago" resolves to an exact
    // turn. A legacy entry with no ts sends none, and no
    // time is ever invented for it.
    hist.push({ role: x.who === "YOU" ? "user" : "assistant", content: content, ts: (typeof x.ts === "number" && x.ts > 0) ? x.ts : undefined });
  });
  var payload = { messages: hist.concat([{ role: "user", content: text, ts: Date.now() }]), sudo: !!CONFIG.sudo, operator_name: CONFIG.operatorName || "", speak: !!speak, mode: chatMode, memory_mode: CONFIG.memoryMode || "autonomous", chatId: activeChatId, stream: true };
  function handleChatBody(t, okStatus) {
    // v0.6.10e (#278): the answer is read as text and parsed
    // under guard. Whatever stands between this page and the
    // model — a restarting bridge, the DHD door, a loading
    // server — a body that is not JSON is a STATE, never a
    // parse error wearing a reply's clothes: the named state
    // is the bridge's own, carried on the answer when there is
    // one and otherwise the last state the status poll knew.
    // The raw parse string is unreachable UI.
    var j = null;
    try { j = JSON.parse(t); } catch (e) { j = null; }
    if (!j) return { modelState: llama.modelState === "warming" ? "warming" : (llama.modelState === "ready" ? "backend-error" : "unreachable") };
    if (j.modelState) return { modelState: j.modelState, modelStateNote: j.modelStateNote || null };
    if (!okStatus) { var err = new Error(j.error || "bridge error"); err.bridgeError = true; throw err; }
    return j;
  }
  // v0.9.2e: the fetch itself carries the same bound — a
  // bridge that accepts the connection but never sends
  // headers aborts at the stall bound and lands in the catch
  // below as the named unreachable state, instead of leaving
  // the send (and naviThinking) standing forever.
  var _ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
  var _headTimer = _ctrl ? setTimeout(function () { try { _ctrl.abort(); } catch (e) {} }, CHAT_STREAM_STALL_MS) : null;
  return fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: _ctrl ? _ctrl.signal : undefined })
    .then(function (r) {
      if (_headTimer) { clearTimeout(_headTimer); _headTimer = null; }
      var ct = (r.headers && r.headers.get && r.headers.get("Content-Type")) || "";
      if (ct.indexOf("x-ndjson") >= 0 && r.body && r.body.getReader) {
        // v0.6.11e (#278): the streamed delivery — heartbeat
        // frames while the turn composes, the whole answer in
        // the final frame. A stream that ends WITHOUT a final
        // frame is a delivery failure, named as itself: the
        // turn may have composed, but nothing arrived, and
        // nothing is rendered as if it had.
        return readChatStream(r).then(function (fin) {
          if (!fin) return { modelState: "delivery-failed", modelStateNote: "Her answer was still being delivered when the connection broke — nothing arrived, and nothing was saved as if it had. Ask again." };
          return handleChatBody(JSON.stringify(fin.payload), fin.status >= 200 && fin.status < 300);
        });
      }
      return r.text().then(function (t) { return handleChatBody(t, r.ok); });
    })
    .then(function (j) { if (j.modelState) return j; vaultLoadedAt = 0; if (j.exec) lastChatExec = { command: j.exec.command, output: j.exec.output, at: Date.now() }; return { text: stripCite(j.reply), exec: j.exec ? { command: j.exec.command, output: j.exec.output, exit_code: typeof j.exec.exit_code === "number" ? j.exec.exit_code : 0 } : null, sources: (j.rag && j.rag.length) ? j.rag : null, shard: j.shard || null, mode: j.mode || "model", operation: j.operation || null, memorySaves: j.memorySaves || null, memoryRefused: !!j.memoryRefused, mesh: j.mesh || null, caseFilings: j.caseFilings || null, refPulls: j.refPulls || null, caseLog: j.caseLog || null, caseIntake: j.caseIntake || null, spoken: j.spoken || null, chatId: activeChatId }; })
    .catch(function (e) {
      if (e && e.bridgeError) throw e;
      // The fetch itself failed — nothing answered at all. The
      // same named state, from the last state the poll knew.
      return { modelState: llama.modelState === "warming" ? "warming" : "unreachable" };
    });
}
function isDhdChatIntent(text) {
  return /\bdhd\b/i.test(text || "") && /\b(turn on|turn off|switch on|switch off|enable|disable|start|stop|activate|set up|setup|open)\b/i.test(text || "") && !/^\s*(how|what|why|explain)\b/i.test(text || "");
}
function liveShell(cmd) {
  return fetch("/api/shell", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: cmd, sudo: !!CONFIG.sudo, sudo_password: "" }) })
    .then(function (r) { return r.json(); })
    .then(function (j) { return { command: j.command, output: j.output, exit_code: typeof j.exit_code === "number" ? j.exit_code : 0 }; });
}

// The chat bar's hint text. v0.6.15e (#354) made it one
// line in every state — "Ask Navi ..." — retiring the
// per-mode teaching placeholders of builds .52/.67 (and
// their home-path suggestion with them). v0.7.7e (#414)
// supersedes the one-line ruling on the operator's word:
// the send hint leaves the pill row under the bar and
// moves INTO the placeholder, and the modes split —
// latched to Navi, the placeholder carries the hint as
// part of itself; latched to CLI, there is no send hint
// at all, and the placeholder names the mode the
// operator has entered. The strings are the operator's
// exact words. One source for the render and for every
// live mode change, as before: the callers are unchanged.
function chatPlaceholder() {
  return chatMode === "cli" ? "You have entered DFU mode."
                            : "Ask Navi... Press enter to send.";
}

/* ----------------------------- autocomplete ----------------------------- */
// One completion system with two completers: the dropdown completes
// the command word from the system's commands; the ghost —
// zsh-autosuggestions style — completes the whole line from command
// history. They never fight: while the dropdown is open it owns
// Tab/Enter/arrows (and swallows the keystroke whole, so accepting
// a suggestion never also submits the line); the ghost shows only
// when the dropdown is closed, and Tab or Right Arrow accepts it.
// In rich mode the input also wears the highlight layer — the typed
// line, colored as it's typed when it routes to the CLI — and, when
// a hint element is supplied, drives the route hint under the
// composer, whose button flips the line's route by rewriting its
// marker prefix.
function attachAutocomplete(input, opts) {
  if (!input || input.dataset.acReady) return;
  input.dataset.acReady = "1";
  opts = opts || {};
  var wrap = input.parentElement;
  wrap.classList.add("ac-wrap");
  var box = document.createElement("div");
  box.className = "ac"; box.style.display = "none"; box.setAttribute("role", "listbox"); box.setAttribute("aria-label", "Command suggestions");
  wrap.appendChild(box);
  var searchEl = document.createElement("div");
  searchEl.className = "acsearch"; searchEl.style.display = "none";
  wrap.appendChild(searchEl);
  var layer = null, ghostLine = "", ghostOffFor = "";
  if (opts.rich) {
    layer = document.createElement("div");
    layer.className = "hlayer";
    layer.setAttribute("aria-hidden", "true");
    wrap.insertBefore(layer, input);
    input.classList.add("rich");
  }
  var items = [], active = 0, tokCtx = null;
  var recall = { active: false, idx: -1, stash: "" };
  var search = { active: false, q: "", idx: 0, stash: "", matches: [] };
  var killBuf = "";
  var armedPreview = null;
  var compSeq = 0;
  function lineRoute() { return routeOfLine(input.value, chatMode); }
  function histNote(msg) {
    if (!opts.hintEl) return;
    var n = opts.hintEl.querySelector("#hist-note");
    if (!n) { n = document.createElement("span"); n.id = "hist-note"; n.style.color = "var(--am)"; opts.hintEl.appendChild(n); }
    n.textContent = msg || "";
  }
  function latchMode(m) {
    chatMode = m;
    persistChatMode();
    chatModeToggled(m);
    input.placeholder = chatPlaceholder();
    var v = input.value;
    if (m === "cli" && (v.trim() === ">" || v.indexOf("> ") === 0)) input.value = v.replace(/^>\s*/, "");
    else if (m === "navi" && v.charAt(0) === "$") input.value = v.replace(/^\$\s*/, "");
  }
  function close() { box.style.display = "none"; items = []; tokCtx = null; input.dataset.acOpen = ""; }
  function replaceToken(c) {
    var v = input.value, caret = input.selectionStart == null ? v.length : input.selectionStart;
    if (!tokCtx) { input.value = c.name + " "; return false; }
    var startT = tokCtx.tokStart;
    var endT = caret; while (endT < v.length && !/\s/.test(v.charAt(endT))) endT++;
    var rep = c.replacement || c.name;
    input.value = v.slice(0, startT) + rep + v.slice(endT);
    var pos = startT + rep.length;
    try { input.setSelectionRange(pos, pos); } catch (e) {}
    return rep.charAt(rep.length - 1) === "/";
  }
  function accept(i) {
    var c = items[i]; if (!c) return;
    var reopen = replaceToken(c);
    close(); input.focus();
    if (reopen) refresh(); else refresh();
  }
  function paint() {
    box.innerHTML = items.map(function (c, i) { return "<div class='ac-it" + (i === active ? " on" : "") + "' role='option' data-i='" + i + "'><b>" + esc(c.name) + "</b><span>" + esc(c.description) + "</span><em>" + esc(c.source === "default" ? "built-in" : c.source === "installed" ? "installed" : String(c.source || "")) + "</em></div>"; }).join("");
    box.querySelectorAll(".ac-it").forEach(function (el) { el.addEventListener("mousedown", function (e) { e.preventDefault(); accept(Number(el.getAttribute("data-i"))); }); });
  }
  function findGhost() {
    if (!opts.rich || !opts.history) return "";
    var v = input.value;
    if (!v || ghostOffFor === v) return "";
    if (input.selectionStart !== v.length) return "";
    if (lineRoute().kind !== "cli") return "";
    var hist = opts.history() || [];
    for (var i = 0; i < hist.length; i++) { var h = hist[i]; if (h.length > v.length && h.toLowerCase().indexOf(v.toLowerCase()) === 0) return h; }
    return "";
  }
  function paintLayer() {
    if (layer) {
      var v = input.value;
      var html = (lineRoute().kind === "cli" || looksLikeCommandLine(v)) ? cmdTokensHtml(v) : esc(v);
      if (ghostLine) html += "<span class='ghost'>" + esc(ghostLine.slice(v.length)) + "</span>";
      layer.innerHTML = html;
      layer.scrollLeft = input.scrollLeft;
    }
    // The bar dresses for the latch (build .66): CLI latched, its
    // edge takes the terminal green; Navi latched, it lets go.
    wrap.classList.toggle("cli-mode", chatMode === "cli");
    if (opts.hintEl) {
      var btn = opts.hintEl.querySelector("button.pill");
      if (btn) {
        var r = lineRoute();
        btn.textContent = r.kind === "cli" ? (chatMode === "cli" && CONFIG.backend === "live" ? "⏎ CLI — types into the shell session" : "⏎ CLI — runs as a system command") : "⏎ Navi — goes to Navi";
        btn.className = r.kind === "cli" ? "pill cli" : "pill";
      }
      opts.hintEl.querySelectorAll("button[data-mode]").forEach(function (b) {
        var m = b.getAttribute("data-mode");
        var on = chatMode === m;
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.className = on ? (m === "cli" ? "on-cli" : "on-navi") : "";
      });
    }
  }
  function searchMatches() {
    var hist = chatCliHistory();
    search.matches = search.q ? hist.filter(function (h) { return h.toLowerCase().indexOf(search.q.toLowerCase()) !== -1; }) : hist.slice();
    if (search.idx >= search.matches.length) search.idx = Math.max(0, search.matches.length - 1);
  }
  function paintSearch() {
    if (!search.active) { searchEl.style.display = "none"; return; }
    var cur = search.matches[search.idx] || null;
    searchEl.innerHTML = "<b>reverse search</b> <span class='mono'>" + esc(search.q) + "</span> — " + (cur ? "<span class='mono'>" + esc(cur) + "</span>" : "<span>no match</span>");
    searchEl.style.display = "block";
  }
  function endSearch(restore) {
    if (restore) input.value = search.stash;
    search.active = false; paintSearch(); refresh();
  }
  function refresh() {
    var v = input.value;
    var caret = input.selectionStart == null ? v.length : input.selectionStart;
    var open = false; tokCtx = null;
    if (v && v.indexOf("./") === 0 && v.indexOf(" ") === -1 && CONFIG.backend === "live" && wfData && chatMode !== "cli") {
      // ./ completes chip names (0.1.9e, issue #97): the shelf,
      // offered as you type the invocation itself.
      var dtok = v.slice(2).toLowerCase();
      items = wfData.chips.filter(function (c) { return !c.unreadable; }).filter(function (c) { var slug = String(c.file || "").replace(/.png$/i, ""); return slug.toLowerCase().indexOf(dtok) === 0 || slug.toLowerCase().replace(/^navi-/, "").indexOf(dtok) === 0; }).map(function (c) { var slug = String(c.file || "").replace(/.png$/i, ""); return { name: "./" + slug, description: String(c.name || slug) + " — chip", source: "chip" }; }).slice(0, 8);
      if (items.length) { active = 0; paint(); box.style.display = "block"; input.dataset.acOpen = "1"; open = true; }
    }
    if (!open && v && v.indexOf(" ") === -1 && caret <= v.indexOf(" ") + 1) {
      var t = v.toLowerCase();
      items = getCommands().filter(function (c) { return c.name.indexOf(t) === 0 && c.name !== t; }).slice(0, 8);
      if (items.length) { active = 0; paint(); box.style.display = "block"; input.dataset.acOpen = "1"; open = true; }
    }
    if (!open && v && v.indexOf(" ") !== -1) {
      var ctx = tokenItemsForLine(v, caret);
      if (ctx) {
        tokCtx = ctx;
        if (ctx.isPathy) {
          var seq = ++compSeq; var captured = v;
          var dirKey = ctx.tok.slice(0, ctx.tok.lastIndexOf("/") + 1);
          var done = function (entries) {
            if (seq !== compSeq || input.value !== captured) return;
            items = entries.map(function (e2) { return { name: e2.name, description: e2.description, source: e2.isDir ? "folder" : "file", replacement: e2.replacement }; });
            if (items.length) { active = 0; paint(); box.style.display = "block"; input.dataset.acOpen = "1"; } else close();
            ghostLine = ""; paintLayer();
          };
          if (pathCompleteCache[dirKey]) done(pathCompleteCache[dirKey]);
          else if (CONFIG.backend === "live") fetch("/api/pathcomplete?prefix=" + encodeURIComponent(ctx.tok)).then(function (r) { return r.json(); }).then(function (j) { pathCompleteCache[dirKey] = j.entries || []; done(j.entries || []); }).catch(function () { done([]); });
          else done(mockPathComplete(ctx.tok));
          items = ctx.items;
          if (items.length) { active = 0; paint(); box.style.display = "block"; input.dataset.acOpen = "1"; open = true; }
        } else if (ctx.items.length) {
          items = ctx.items; active = 0; paint(); box.style.display = "block"; input.dataset.acOpen = "1"; open = true;
        }
      }
    }
    if (!open && box.style.display !== "block") close();
    else if (!open) close();
    ghostLine = open ? "" : findGhost();
    paintLayer();
  }
  if (opts.hintEl) {
    var pillBtn = opts.hintEl.querySelector("button.pill");
    if (pillBtn) pillBtn.onclick = function () { latchMode(lineRoute().kind === "cli" ? "navi" : "cli"); input.focus(); refresh(); };
    opts.hintEl.querySelectorAll("button[data-mode]").forEach(function (b) { b.onclick = function () { latchMode(b.getAttribute("data-mode") || "navi"); input.focus(); refresh(); }; });
  }
  input.addEventListener("input", function () {
    recall.active = false;
    if (armedPreview !== null && input.value !== armedPreview) { armedPreview = null; histNote(""); }
    refresh();
  });
  input.addEventListener("focus", refresh);
  input.addEventListener("scroll", function () { if (layer) layer.scrollLeft = input.scrollLeft; });
  input.addEventListener("blur", function () { setTimeout(close, 150); });
  input.addEventListener("keydown", function (e) {
    var ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && (e.key === "r" || e.key === "R")) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!search.active) { search.active = true; search.q = ""; search.idx = 0; search.stash = input.value; searchMatches(); }
      else if (search.matches.length) search.idx = Math.min(search.idx + 1, search.matches.length - 1);
      paintSearch(); return;
    }
    if (search.active) {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); endSearch(true); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); var cur = search.matches[search.idx]; var keep = cur || search.stash; search.active = false; paintSearch(); if (cur) input.value = cur; refresh(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); if (search.matches.length) search.idx = Math.min(search.idx + 1, search.matches.length - 1); paintSearch(); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); if (search.matches.length) search.idx = Math.max(search.idx - 1, 0); paintSearch(); return; }
      if (e.key === "Backspace") { e.preventDefault(); search.q = search.q.slice(0, -1); search.idx = 0; searchMatches(); paintSearch(); return; }
      if (e.key.length === 1 && !ctrl) { e.preventDefault(); search.q += e.key; search.idx = 0; searchMatches(); paintSearch(); return; }
      return;
    }
    if (ctrl && opts.rich) {
      var v0 = input.value, c0 = input.selectionStart == null ? v0.length : input.selectionStart;
      var setV = function (nv, pos) { input.value = nv; try { input.setSelectionRange(pos, pos); } catch (err) {} recall.active = false; refresh(); };
      if (e.key === "a" || e.key === "A") { e.preventDefault(); try { input.setSelectionRange(0, 0); } catch (err2) {} paintLayer(); return; }
      if (e.key === "e" || e.key === "E") { e.preventDefault(); try { input.setSelectionRange(v0.length, v0.length); } catch (err3) {} paintLayer(); return; }
      if (e.key === "u" || e.key === "U") { e.preventDefault(); if (c0 > 0) { killBuf = v0.slice(0, c0); setV(v0.slice(c0), 0); } return; }
      if (e.key === "k" || e.key === "K") { e.preventDefault(); if (c0 < v0.length) { killBuf = v0.slice(c0); setV(v0.slice(0, c0), c0); } return; }
      if (e.key === "w" || e.key === "W") { e.preventDefault(); var st = c0; while (st > 0 && /\s/.test(v0.charAt(st - 1))) st--; while (st > 0 && !/\s/.test(v0.charAt(st - 1))) st--; if (st < c0) { killBuf = v0.slice(st, c0); setV(v0.slice(0, st) + v0.slice(c0), st); } return; }
      if (e.key === "y" || e.key === "Y") { e.preventDefault(); if (killBuf) setV(v0.slice(0, c0) + killBuf + v0.slice(c0), c0 + killBuf.length); return; }
    }
    if (box.style.display !== "none") {
      if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % items.length; paint(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + items.length) % items.length; paint(); }
      else if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); accept(active); }
      else if (e.key === "Escape") { close(); }
      return;
    }
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && opts.rich) {
      var hist2 = chatCliHistory();
      var v2 = input.value;
      var engages = recall.active || v2 === "" || lineRoute().kind === "cli" || hist2.indexOf(v2) !== -1 || (llama && llama.status !== "running") || chatMode === "cli";
      if (engages && hist2.length) {
        e.preventDefault();
        if (!recall.active) { recall.active = true; recall.stash = v2; recall.idx = e.key === "ArrowUp" ? 0 : -1; }
        else if (e.key === "ArrowUp") recall.idx = Math.min(recall.idx + 1, hist2.length - 1);
        else recall.idx = recall.idx - 1;
        if (recall.idx < 0) { recall.active = false; input.value = recall.stash; }
        else input.value = hist2[recall.idx];
        refresh(); return;
      }
    }
    if (e.key === "Enter" && opts.rich && armedPreview === null) {
      var rv = input.value;
      var rr = routeOfLine(rv, chatMode);
      var isCliLine = rr.kind === "cli" || (llama && llama.status !== "running" && !/^\s*\/(chip|rag)\b/i.test(rv));
      if (isCliLine && rv.indexOf("!") !== -1) {
        var ex = expandHistoryRefs(rv, cliHistoryStore() || []);
        if (ex.error) { e.preventDefault(); e.stopImmediatePropagation(); histNote("History expansion: " + ex.error + " — nothing was sent."); return; }
        if (ex.changed) { e.preventDefault(); e.stopImmediatePropagation(); input.value = ex.line; armedPreview = ex.line; histNote("History expansion — check it, then press Enter again to run: " + ex.line); refresh(); return; }
      }
    }
    if (e.key === "Enter" && armedPreview !== null && input.value === armedPreview) { armedPreview = null; histNote(""); }
    if (ghostLine && (e.key === "Tab" || e.key === "ArrowRight")) { e.preventDefault(); input.value = ghostLine; ghostLine = ""; refresh(); return; }
    if (e.key === "Escape" && ghostLine) { ghostOffFor = input.value; ghostLine = ""; paintLayer(); }
  });
  paintLayer();
}
