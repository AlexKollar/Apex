"use strict";
// chat.js: Live calls, memory from chat, autocomplete.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

/* ------------------------------ live calls ------------------------------ */
function stripCite(text) {
  // Citations are presentation, not prose: sources ride the chat
  // payload and render as pills under the message (srcPills). A
  // footer in the old shape ("— from …") is stripped wherever one
  // survives — a thread stored by an older build — so it never
  // shows as part of her words, never gets spoken, and never
  // rides back to the model as history.
  var lines = String(text || "").replace(/\s+$/, "").split("\n");
  while (lines.length && lines[lines.length - 1].trim().indexOf("— from ") === 0) {
    lines.pop();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  }
  return lines.join("\n");
}
/* --------------------- memory from chat (build .81, #72) --------------------- */
// The dashboard half of memory-from-chat: the bridge decides
// (trigger extraction, and the model's [[remember:]] markers
// stripped into payload data); the filing happens here, against
// the local store, with the correction rule — a save about the
// same fact as an existing entry replaces it (matched by fact
// key or heavy word overlap), an exact repeat is "already", and
// every outcome becomes a receipt on the message. In mock mode
// the same analysis runs in-page (jsMemoryTrigger /
// jsMemoryAutonomous mirror the bridge's rules).
var MEMORY_SECRET_RE = /\b(password|passcode|passwd|api[\s_-]?key|secret|token|credential|ssn|social security|credit card|card number|cvv)\b/i;
var MEMORY_LONG_DIGITS_RE = /\b(?:\d[ -]?){13,19}\b/;
function jsMemorySecret(text) { return MEMORY_SECRET_RE.test(text || "") || MEMORY_LONG_DIGITS_RE.test(text || ""); }
function jsNormalizeFact(text) {
  var t = String(text || "").replace(/\s+/g, " ").trim().replace(/^["']|["']$/g, "");
  if (!t) return "";
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(t) ? t : t + ".";
}
function jsFactKey(text) {
  var t = String(text || "").toLowerCase();
  if (/(?:operator'?s|my) name is\b/.test(t) || /^name\s*:/.test(t)) return "name";
  if (/(?:operator lives|i live|i'?m based|operator'?s (?:home|hometown) is|my (?:home|hometown) is)\b/.test(t)) return "home";
  if (/(?:operator works|i work|my job is|operator'?s job is)\b/.test(t)) return "work";
  var fav = t.match(/favou?rite\s+([a-z][a-z -]*?)\s+is\b/);
  if (fav && fav[1]) return "favorite:" + fav[1].trim();
  return null;
}
var MEMORY_STOPWORDS = { a: 1, an: 1, the: 1, is: 1, are: 1, was: 1, were: 1, my: 1, i: 1, to: 1, in: 1, at: 1, for: 1, of: 1, on: 1, and: 1, or: 1, that: 1, this: 1, it: 1, its: 1, operator: 1, operators: 1, s: 1, me: 1, we: 1, you: 1 };
function jsWordSet(text) {
  var out = {};
  String(text || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).forEach(function (w) { if (w.length >= 3 && !MEMORY_STOPWORDS[w]) out[w] = 1; });
  return out;
}
function jsSameFact(a, b) {
  var ka = jsFactKey(a), kb = jsFactKey(b);
  if (ka && kb) return ka === kb;
  var sa = jsWordSet(a), sb = jsWordSet(b), ak = Object.keys(sa), bk = Object.keys(sb);
  if (!ak.length || !bk.length) return false;
  var shared = 0;
  ak.forEach(function (w) { if (sb[w]) shared++; });
  return shared / Math.max(ak.length, bk.length) >= 0.55;
}
function jsMemoryTrigger(raw) {
  var line = String(raw || "").trim().replace(/^>\s*/, "");
  if (/\?/.test(line) && /^(?:do|did|can|could|what|why|how|remember when)\b/i.test(line)) return null;
  var saveTo = line.match(/^(?:please\s+)?(?:navi[,\s]+)?(?:save|write|put)\s+(?:this|that)\s+(?:to|in|into)\s+(?:your\s+)?memory\s*[:-]?\s*(.*)$/i);
  if (saveTo) { var r0 = (saveTo[1] || "").trim(); return r0 ? { kind: "fact", fact: r0 } : { kind: "prior" }; }
  var m = line.match(/^(?:please\s+)?(?:navi[,\s]+)?remember[\s:]+(.*)$/i);
  if (!m) return null;
  var rest = (m[1] || "").trim();
  if (!rest) return null;
  if (/^(?:when|me|us|the time)\b/i.test(rest)) return null;
  var pointed = rest.match(/^(?:this|that)\b\s*[:-—,]?\s*(.*)$/i);
  if (pointed) { rest = (pointed[1] || "").trim(); return rest ? { kind: "fact", fact: rest } : { kind: "prior" }; }
  if (rest.charAt(0) === ":" || rest.charAt(0) === "-") { rest = rest.slice(1).trim(); return rest ? { kind: "fact", fact: rest } : { kind: "prior" }; }
  return { kind: "fact", fact: rest };
}
function jsMemoryAutonomous(raw) {
  var line = String(raw || "").trim().replace(/^>\s*/, "");
  if (!line || line.length < 10) return null;
  if (line.charAt(line.length - 1) === "?") return null;
  if (/\bremember\b/i.test(line)) return null;
  function cap(s) { return s.trim().replace(/\s+/g, " "); }
  var m = line.match(/\bmy name is\s+([^.,;!?]+)/i);
  if (m && m[1]) return jsNormalizeFact("Operator's name is " + cap(m[1]));
  m = line.match(/\bi (?:live|am living) in\s+([^.,;!?]+)/i) || line.match(/\bi'?m based in\s+([^.,;!?]+)/i);
  if (m && m[1]) return jsNormalizeFact("Operator lives in " + cap(m[1]));
  m = line.match(/\bi work\s+(at|for|as)\s+([^.,;!?]+)/i);
  if (m && m[1] && m[2]) return jsNormalizeFact("Operator works " + m[1].toLowerCase() + " " + cap(m[2]));
  m = line.match(/\bmy job is\s+([^.,;!?]+)/i);
  if (m && m[1]) return jsNormalizeFact("Operator's job is " + cap(m[1]));
  m = line.match(/\bmy favou?rite\s+([a-z][a-z -]*?)\s+is\s+([^.,;!?]+)/i);
  if (m && m[1] && m[2]) return jsNormalizeFact("Operator's favorite " + cap(m[1]).toLowerCase() + " is " + cap(m[2]));
  if (/\bi (?:prefer|like|love|hate|dislike)\b/i.test(line) || /\bi don'?t (?:like|want)\b/i.test(line) || /\bwe (?:decided|agreed)\b/i.test(line)) return jsNormalizeFact(line.replace(/[.!?]+$/, ""));
  return null;
}
function jsMemoryCapture(text) {
  // Mock-mode autonomous capture (the live path's judgment is
  // the model's, via the bridge). Returns the payload shape
  // sendChat's done() applies, or null.
  if ((CONFIG.memoryMode || "autonomous") === "trigger") return null;
  var fact = jsMemoryAutonomous(text);
  if (!fact) return null;
  if (jsMemorySecret(fact) || jsMemorySecret(text)) return { saves: null, refused: true };
  return { saves: [{ text: fact, origin: "autonomous", proposed: CONFIG.memoryMode === "ask" }], refused: false };
}
function applyMemorySave(save) {
  var text = save.text;
  var norm = text.toLowerCase().replace(/\s+/g, " ").trim();
  for (var i = 0; i < memory.length; i++) {
    if (memory[i].t.toLowerCase().replace(/\s+/g, " ").trim() === norm) return { kind: "already", text: memory[i].t, replacedText: null, origin: save.origin, undone: false, proposalId: null };
  }
  for (var j = 0; j < memory.length; j++) {
    if (jsSameFact(text, memory[j].t)) {
      var replaced = memory[j].t;
      memory[j] = { t: text, o: "correction" };
      persist();
      return { kind: "corrected", text: text, replacedText: replaced, origin: save.origin, undone: false, proposalId: null };
    }
  }
  memory.push({ t: text, o: save.origin === "trigger" ? "trigger" : "autonomous" });
  persist();
  return { kind: "saved", text: text, replacedText: null, origin: save.origin, undone: false, proposalId: null };
}
function applyMemorySaves(saves, refused) {
  var receipts = [];
  (saves || []).forEach(function (s) {
    if (s.proposed) {
      var p = { id: "memprop-" + Date.now() + "-" + Math.floor(Math.random() * 1e6), text: s.text, origin: s.origin || "autonomous" };
      memoryProposals.push(p);
      receipts.push({ kind: "proposed", text: s.text, replacedText: null, origin: p.origin, undone: false, proposalId: p.id });
    } else {
      receipts.push(applyMemorySave(s));
    }
  });
  persistMemoryProposals();
  if (refused) receipts.push({ kind: "refused", text: "", replacedText: null, origin: "autonomous", undone: false, proposalId: null });
  return receipts;
}
function undoMemoryReceipt(rc) {
  if (rc.kind === "saved") {
    var i = memory.findIndex(function (mm) { return mm.t === rc.text; });
    if (i >= 0) memory.splice(i, 1);
  } else if (rc.kind === "corrected") {
    var j = memory.findIndex(function (mm) { return mm.t === rc.text; });
    if (j >= 0 && rc.replacedText) memory[j] = { t: rc.replacedText, o: "manual" };
  } else if (rc.kind === "proposed" && rc.proposalId) {
    memoryProposals = memoryProposals.filter(function (p) { return p.id !== rc.proposalId; });
    persistMemoryProposals();
  } else return false;
  rc.undone = true;
  persist();
  return true;
}
function resolveMemoryProposal(rc, accept) {
  if (!rc.proposalId) return;
  var p = memoryProposals.filter(function (x) { return x.id === rc.proposalId; })[0];
  memoryProposals = memoryProposals.filter(function (x) { return x.id !== rc.proposalId; });
  persistMemoryProposals();
  if (accept && p) {
    var r = applyMemorySave({ text: p.text, origin: p.origin });
    rc.kind = r.kind; rc.text = r.text; rc.replacedText = r.replacedText; rc.proposalId = null;
  } else if (!accept) { rc.kind = "dismissed"; rc.proposalId = null; }
  persist();
}
function resolveProposalEverywhere(pid, accept) {
  var found = null;
  chats.forEach(function (c) { c.messages.forEach(function (m) { (m.memoryReceipts || []).forEach(function (rc) { if (rc.proposalId === pid) found = rc; }); }); });
  if (found) resolveMemoryProposal(found, accept);
  else {
    var p = memoryProposals.filter(function (x) { return x.id === pid; })[0];
    memoryProposals = memoryProposals.filter(function (x) { return x.id !== pid; });
    persistMemoryProposals();
    if (accept && p) applyMemorySave({ text: p.text, origin: p.origin });
  }
  persist(); render();
}
function memoryReceiptHtml(m, idx) {
  if (!m.memoryReceipts || !m.memoryReceipts.length) return "";
  return m.memoryReceipts.map(function (rc, ri) {
    var head = rc.kind === "corrected" ? "Memory updated" : rc.kind === "already" ? "Already remembered" : rc.kind === "proposed" ? "Navi wants to remember this" : rc.kind === "refused" ? "Not saved" : rc.kind === "dismissed" ? "Memory proposal dismissed" : "Saved to memory";
    var originLine = rc.origin === "trigger" ? "From chat — you asked" : "From chat — her call";
    var h = "<div class='card' style='margin-top:8px;padding:8px 10px" + (rc.kind === "refused" ? ";border-color:#f87171" : "") + "'><div class='mono text-sm'><b>" + head + "</b> <span class='t-dim'>" + (rc.kind === "refused" ? "secret refused" : originLine) + (rc.undone ? " · undone" : "") + "</span></div>";
    if (rc.kind === "refused") {
      h += "<div class='t-dim text-md mt-4'>That looked like a secret — a password, a key, or a card number — and secrets never go into her memory, on any path.</div>";
    } else {
      if (rc.kind === "corrected" && rc.replacedText) h += "<div class='t-dim text-md mt-4'><s>" + esc(rc.replacedText) + "</s></div>";
      h += "<div style='font-size:13px;margin-top:2px" + ((rc.kind === "dismissed" || rc.undone) ? ";opacity:.6" : "") + "'>“" + esc(rc.text) + "”</div>";
    }
    if (!rc.undone && (rc.kind === "saved" || rc.kind === "corrected")) {
      h += "<div class='mt-6'><button class='ghost' data-memundo='" + idx + ":" + ri + "' aria-label='Undo this memory save' style='padding:1px 8px'>" + (rc.kind === "corrected" ? "Undo — restore the old line" : "Undo") + "</button></div>";
    }
    if (!rc.undone && rc.kind === "proposed") {
      h += "<div class='mt-6'><button class='act' data-memsave='" + idx + ":" + ri + "' aria-label='Save this memory proposal' style='padding:2px 10px'>Save it</button> <button class='ghost' data-memdismiss='" + idx + ":" + ri + "' aria-label='Dismiss this memory proposal' style='padding:2px 10px'>Dismiss</button></div>";
    }
    return h + "</div>";
  }).join("");
}
function caseFilingsHtml(m) {
  // Build 15 (#161): the receipt for Navi's own case filings —
  // what she filed, into which case, at which path. Filed in
  // her name; the finding itself lives in the case's findings/.
  if (!m.caseFilings || !m.caseFilings.length) return "";
  return m.caseFilings.map(function (f) {
    return "<div class='card mt-8' style='padding:8px 10px'><div class='mono text-sm'><b>Filed to the case</b> <span class='t-dim'>her finding, in her name</span></div>"
      + "<div class='text-md mt-2'>“" + esc(f.title) + "” — into <b>" + esc(f.caseName || f.case) + "</b></div>"
      + "<div class='mono note-sm mt-2'>" + esc(f.path) + "</div></div>";
  }).join("");
}
var MEMORY_ORIGIN_LABELS = { manual: "Added by hand", trigger: "From chat — you asked", autonomous: "From chat — her call", correction: "From chat — correction" };
function srcPills(sources) {
  // The breadcrumb path of where an answer came from: one quiet
  // pill per source, pack › document, drawn under the message it
  // belongs to. Only a message that actually drew on a pack
  // carries any — once the conversation moves on, they stop.
  // The pills are returned BARE (no row wrapper of their own):
  // pillRow() owns the one row under a reply, so a Mesh pill and
  // source pills can share it — Build 8 (#88).
  if (!sources || !sources.length) return "";
  return sources.map(function (s) { return "<span class='srcpill'>" + esc(s.pack) + " <span class='srcsep' aria-hidden='true'>›</span> " + esc(s.document) + "</span>"; }).join("");
}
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
function liveChat(text, speak) {
  // Sliding history: only the last 20 messages ride to the model
  // (the slice above). Prefill is paid per token on CPU — an
  // ever-growing transcript would make every reply slower than the
  // last. The full conversation stays in this tab; only her view
  // of it slides. The bridge caps again on its side.
  // Reply presentation rule (the operator's call, stated plainly):
  // her answers are never typed out character by character. The
  // bridge request is non-streaming, the typing indicator covers
  // the whole wait, and when the reply is ready it renders complete,
  // all at once. Do not add a typewriter reveal here.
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
      hist.push({ role: "system", content: "Terminal output from earlier in this conversation — the operator ran this command directly in the chat:\n" + execContextText(x.exec) });
      return;
    }
    var content = x.who === "NAVI" ? stripCite(x.text) : String(x.text || "").replace(/^>\s+/, "");
    if (x.exec) content += "\n\n[terminal]\n" + execContextText(x.exec);
    hist.push({ role: x.who === "YOU" ? "user" : "assistant", content: content });
  });
  var payload = { messages: hist.concat([{ role: "user", content: text }]), sudo: !!CONFIG.sudo, sudo_password: CONFIG.sudo ? sudoPassword : "", operator_name: CONFIG.operatorName || "", speak: !!speak, mode: chatMode, memory_mode: CONFIG.memoryMode || "autonomous", meshLocal: meshLocal, chatId: activeChatId };
  return fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "bridge error"); return j; }); })
    .then(function (j) { vaultLoadedAt = 0; if (j.exec) lastChatExec = { command: j.exec.command, output: j.exec.output, at: Date.now() }; return { text: stripCite(j.reply), exec: j.exec ? { command: j.exec.command, output: j.exec.output, exit_code: typeof j.exec.exit_code === "number" ? j.exec.exit_code : 0 } : null, sources: (j.rag && j.rag.length) ? j.rag : null, mode: j.mode || "model", operation: j.operation || null, memorySaves: j.memorySaves || null, memoryRefused: !!j.memoryRefused, mesh: j.mesh || null, caseFilings: j.caseFilings || null, chatId: activeChatId }; });
}
function isDhdChatIntent(text) {
  return /\bdhd\b/i.test(text || "") && /\b(turn on|turn off|switch on|switch off|enable|disable|start|stop|activate|set up|setup|open)\b/i.test(text || "") && !/^\s*(how|what|why|explain)\b/i.test(text || "");
}
function liveShell(cmd) {
  return fetch("/api/shell", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: cmd, sudo: !!CONFIG.sudo, sudo_password: CONFIG.sudo ? sudoPassword : "" }) })
    .then(function (r) { return r.json(); })
    .then(function (j) { return { command: j.command, output: j.output, exit_code: typeof j.exit_code === "number" ? j.exit_code : 0 }; });
}

// The chat bar's hint text, from the state she is in right now:
// on a call it speaks to the call; with the model disconnected —
// or the latch on CLI — it invites a command; otherwise it
// invites a question. One source for the render and for every
// live mode change (build .52, issue #12): the placeholder used
// to be picked only at render time, so flipping the CLI/Navi
// latch left the old mode's words sitting in the bar.
// Phone widths (build .67): at ≤800px the bar shares its row
// with the 44px clip/mic/call buttons, leaving ~165–195px of
// text room — the full teaching placeholders clipped mid-word
// in Alex's field photo even though every box measured fine.
// The narrow variants are short enough to sit fully visible
// with room to spare at 360px; desktop keeps the long forms.
function chatPlaceholder() {
  var talk = talkPlaceholder();
  if (talk) return talk;
  var narrow = false;
  try { narrow = window.innerWidth <= 800; } catch (e) {}
  if (call) return narrow ? "Type what you'd say…" : "You're on a call — type what you'd say…";
  if (llama.status !== "running" || chatMode === "cli") return narrow ? "Run a command…" : "Run a command — try: ls";
  return narrow ? "Ask Navi…" : "Ask Navi — try: what’s in my home folder?";
}
function pressHint() {
  // The plain words beside the CLI | Navi latch. "Hold Space to
  // talk" shows only where Space does talk (see spaceTalkTarget).
  if (chatMode === "cli") return "| Press enter to run.";
  return "| Press enter to send" + (CONFIG.backend === "live" && llama.status === "running" ? ", or hold Space to talk." : ".");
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
        btn.textContent = r.kind === "cli" ? "⏎ CLI — runs as a system command" : "⏎ Navi — goes to Navi";
        btn.className = r.kind === "cli" ? "pill cli" : "pill";
      }
      opts.hintEl.querySelectorAll("button[data-mode]").forEach(function (b) {
        var m = b.getAttribute("data-mode");
        var on = chatMode === m;
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.className = on ? (m === "cli" ? "on-cli" : "on-navi") : "";
      });
      var press = opts.hintEl.querySelector(".press-hint[data-latch]");
      if (press) press.textContent = pressHint();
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
