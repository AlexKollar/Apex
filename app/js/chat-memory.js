"use strict";
// chat-memory.js: Cleaning live-call text, memory captured from chat, and filing
// replies into cases.

/* ------------------------------ live calls ------------------------------ */
function stripLeadStamps(text) {
  // v0.7.4e (#406, render belt-and-braces): a leading run
  // of bracketed clock stamps comes off her text for
  // DISPLAY — a thread an older build stored may still
  // carry them, and the furniture already shows the time.
  // Display only: the stored text is untouched here; the
  // fix itself is the generation law and the bridge's
  // history-door strip. Mid-text brackets are references
  // and stand.
  return String(text || "").replace(/^(\s*\[(?:\d{1,2}:\d{2}|\d{1,2} [A-Za-z]{3}(?: \d{4})?, \d{1,2}:\d{2})\]\s*)+/, "");
}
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
    if (i >= 0) { seatForgotten.push(memory[i].t); memory.splice(i, 1); }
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
    var h = "<div class='card' style='margin-top:8px;padding:8px 10px" + (rc.kind === "refused" ? ";border-color:var(--red)" : "") + "'><div class='mono' style='font-size:12px'><b>" + head + "</b> <span style='color:var(--dim)'>" + (rc.kind === "refused" ? "secret refused" : originLine) + (rc.undone ? " · undone" : "") + "</span></div>";
    if (rc.kind === "refused") {
      h += "<div style='color:var(--dim);font-size:13px;margin-top:4px'>That looked like a secret — a password, a key, or a card number — and secrets never go into her memory, on any path.</div>";
    } else {
      if (rc.kind === "corrected" && rc.replacedText) h += "<div style='color:var(--dim);font-size:13px;margin-top:4px'><s>" + esc(rc.replacedText) + "</s></div>";
      h += "<div style='font-size:13px;margin-top:2px" + ((rc.kind === "dismissed" || rc.undone) ? ";opacity:.6" : "") + "'>“" + esc(rc.text) + "”</div>";
    }
    if (!rc.undone && (rc.kind === "saved" || rc.kind === "corrected")) {
      h += "<div style='margin-top:6px'><button class='ghost' data-memundo='" + idx + ":" + ri + "' aria-label='Undo this memory save' style='padding:1px 8px'>" + (rc.kind === "corrected" ? "Undo — restore the old line" : "Undo") + "</button></div>";
    }
    if (!rc.undone && rc.kind === "proposed") {
      h += "<div style='margin-top:6px'><button class='act' data-memsave='" + idx + ":" + ri + "' aria-label='Save this memory proposal' style='padding:2px 10px'>Save it</button> <button class='ghost' data-memdismiss='" + idx + ":" + ri + "' aria-label='Dismiss this memory proposal' style='padding:2px 10px'>Dismiss</button></div>";
    }
    return h + "</div>";
  }).join("");
}
function caseLogHtml(m) {
  // Build 2 (#199): the receipt for Navi's case logging — what
  // she wrote into the case's registers from this reply, every
  // entry badged UNVERIFIED (it lands as a lead until the
  // operator reviews it in Case Files), plus the cross-case
  // flags: a detail that matches another case is NAMED here
  // and never written across.
  if (!m.caseLog) return "";
  var h = "";
  var entries = m.caseLog.entries || [];
  if (entries.length) {
    h += "<div class='card' style='margin-top:8px;padding:8px 10px'><div class='mono' style='font-size:12px'><b>Logged to the case</b> <span style='color:var(--am)'>unverified — review in Case Files</span></div>"
      + entries.map(function (e) {
        return "<div style='font-size:13px;margin-top:2px'><span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(e.kind.toUpperCase()) + "</span> “" + esc(e.label) + "” <span class='mono' style='font-size:11px;color:var(--am)'>LEAD</span></div>";
      }).join("") + "</div>";
  }
  (m.caseLog.flags || []).forEach(function (f) {
    h += "<div class='card' style='margin-top:8px;padding:8px 10px;border-color:var(--am)'><div style='font-size:13px'><b>Cross-case detail:</b> “" + esc(f.value) + "” also appears in <b>" + esc(f.caseName || f.case) + "</b> — flagged here, not written across. Mention it to Navi if the cases connect.</div></div>";
  });
  // v0.5.2e (#261): the grounding flags and the named refusals
  // ride the same receipt — a filing that contradicted its
  // Wire record is flagged on its face, and a malformed filing
  // attempt is refused by name, never silently dropped.
  (m.caseLog.grounding || []).forEach(function (g) {
    h += "<div class='card' style='margin-top:8px;padding:8px 10px;border-color:var(--am)'><div style='font-size:13px'><b>Grounding flag:</b> this filing states " + esc(g.field) + " " + esc(g.claimed) + " for " + esc(g.cve) + " — the Wire record says " + esc(g.field) + " " + esc(g.record) + ". Filed as written; the record's values govern.</div></div>";
  });
  (m.caseLog.refusals || []).forEach(function (r) {
    h += "<div class='card' style='margin-top:8px;padding:8px 10px;border-color:var(--red)'><div class='mono' style='font-size:12px'><b>Filing did not land</b></div><div style='font-size:13px;margin-top:2px'>" + esc(r) + "</div></div>";
  });
  return h;
}
function caseFiledReplyHtml(m) {
  // v0.5.2e (#261, leg 1): the receipt for the deterministic
  // door — a reply the operator filed into its case with the
  // "File into this case" tap. The bridge appended this
  // message itself, from what it actually did; the card
  // carries the finding's path and any grounding flag.
  var f = m.caseFiledReply;
  if (!f) return "";
  var h = "<div class='card' style='margin-top:8px;padding:8px 10px'><div class='mono' style='font-size:12px'><b>Filed to the case</b> <span style='color:var(--dim)'>by your tap · receipted by the bridge</span></div>"
    + "<div style='font-size:13px;margin-top:2px'>Into <b>" + esc(f.caseName || f.case) + "</b> " + (f.part === "task" ? "as tasks (" + (f.count || 1) + ")" : "as " + casePartArticle(f.part || "finding") + " " + esc(f.part || "finding")) + "</div>"
    + "<div class='mono' style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc(f.path) + "</div>";
  (f.grounding || []).forEach(function (g) {
    h += "<div style='font-size:12px;color:var(--am);margin-top:2px'>Grounding flag: the reply states " + esc(g.field) + " " + esc(g.claimed) + " for " + esc(g.cve) + " — the Wire record says " + esc(g.record) + ". Filed as written; the record's values govern.</div>";
  });
  return h + "</div>";
}
function casePartArticle(part) { return (part === "observable" || part === "entity" || part === "event" || part === "evidence") ? "an" : "a"; }
// v0.6.6e (#327): the page-side mirror of the bridge's
// case_suggest_detail and its helpers — the same
// deterministic read, helper for helper, so the button's
// named destination and the bridge's landing can never
// disagree. She senses the shape: a chronological narrative
// is a timeline, a list of indicator data is observables, an
// imperative next-step list is tasks, a short typed subject
// is an entity, a reply opening on a date is an event, a
// reply carrying its sourcing is a lead — and anything else
// is the honest plain default, a finding. The operator's
// words naming a part govern over the sense on every door.
var CASE_DATE_SRC = "(?:\\d{4}-\\d{2}-\\d{2}\\b|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s+\\d{1,2},?\\s+\\d{4}\\b|\\d{1,2}\\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s+\\d{4}\\b)";
var CASE_DATE_RE = new RegExp("\\b" + CASE_DATE_SRC, "i");
var CASE_DATE_START_RE = new RegExp("^" + CASE_DATE_SRC, "i");
var CASE_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
var CASE_TASK_VERBS = {};
("pull check review patch update verify confirm contact interview search scan collect file send draft write run test audit trace map monitor follow ask get fetch dump extract examine inspect document schedule deploy fix build create add remove escalate notify preserve acquire hunt triage correlate enumerate identify isolate contain flag export import compare watch read open close rotate revoke reset enable disable block quarantine snapshot capture record log ping call book sweep parse enrich pivot brief stage").split(" ").forEach(function (v) { CASE_TASK_VERBS[v] = 1; });
var CASE_ENTITY_TYPES = "(?:person|organi[sz]ation|org|company|vendor|account|system|place|service|tool|actor|group|host|server|domain|wallet|exchange)";
function caseStripTok(w) { return String(w || "").replace(/^[`*,.:;()\[\]<>"'\u2014-]+/, "").replace(/[`*,.:;()\[\]<>"'\u2014-]+$/, ""); }
function caseNamedDate(text) {
  var m = new RegExp("\\b(\\d{4})-(\\d{2})-(\\d{2})\\b|\\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})\\b|\\b(\\d{1,2})\\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s+(\\d{4})\\b", "i").exec(String(text || ""));
  if (!m) return null;
  var y, mo, d;
  if (m[1]) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if (m[4]) { mo = CASE_MONTHS[m[4].toLowerCase().slice(0, 3)]; d = +m[5]; y = +m[6]; }
  else { d = +m[7]; mo = CASE_MONTHS[m[8].toLowerCase().slice(0, 3)]; y = +m[9]; }
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  return y + "-" + p2(mo) + "-" + p2(d);
}
function caseListItems(text) {
  var items = [], prose = [];
  String(text || "").split("\n").forEach(function (ln) {
    var s = ln.trim();
    if (!s) return;
    var m = /^(?:[-*\u2022]|\d{1,3}[.)])\s+(.*)$/.exec(s);
    if (m && m[1].trim()) items.push(m[1].trim()); else prose.push(s);
  });
  return { items: items, prose: prose };
}
function caseIndicatorToken(tok) {
  var w = caseStripTok(tok);
  return /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(w)
    || /^[a-fA-F0-9]{32,64}$/.test(w)
    || /^CVE-\d{4}-\d{4,}$/i.test(w)
    || /^[\w.\-]+@[\w.\-]+\.\w+$/.test(w)
    || /^https?:\/\/\S+$/.test(w)
    || /^[\w\-]+(\.[\w\-]+){2,}(\/\S*)?$/.test(w);
}
function caseIndicatorLine(line) {
  var toks = String(line || "").split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  if (caseIndicatorToken(toks[0])) return true;
  var hits = 0;
  toks.forEach(function (tk) { if (caseIndicatorToken(tk)) hits++; });
  return hits * 5 >= toks.length * 3;
}
function caseImperativeItem(item) {
  var toks = String(item || "").trim().replace(/^[`*_]+/, "").replace(/[`*_]+$/, "").split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  var first = caseStripTok(toks[0]).toLowerCase();
  if (first === "to" && toks.length > 1) first = caseStripTok(toks[1]).toLowerCase();
  return !!CASE_TASK_VERBS[first];
}
function caseTaskSplit(text) {
  var sp = caseListItems(text);
  if (sp.items.length) return sp;
  var lines = String(text || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
  if (!lines.length) return { items: [], prose: [] };
  var head = lines[0].replace(/#/g, " ").split(/\s+/).filter(Boolean).join(" ").replace(/^[ .:—-]+/, "").replace(/[ .:—-]+$/, "");
  return { items: head ? [head] : [], prose: lines.slice(1) };
}
function caseSuggestDetail(text) {
  var t = String(text || "").trim();
  if (!t) return { part: "finding", sensed: false };
  var lines = t.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
  var dated = lines.filter(function (ln) { return CASE_DATE_RE.test(ln); });
  if (dated.length >= 3) return { part: "timeline", sensed: true };
  var low0 = t.toLowerCase();
  var sourced = /\baccording to\b/.test(low0)
    || /\b(reports?|advisory|bulletin|record|sources?|writeup|post)\s+(says?|said|reports?|shows?|states?|notes?|found)\b/.test(low0)
    || /\]\((https?:\/\/|www\.)/.test(t)
    || /\bis reported(ly)?\b/.test(low0)
    || /\bclaims?\s+that\b/.test(low0);
  var sp = caseListItems(t);
  if (sp.items.length >= 2 && !sourced) {
    var ind = 0, imp = 0;
    sp.items.forEach(function (it) { if (caseIndicatorLine(it)) ind++; if (caseImperativeItem(it)) imp++; });
    if (ind * 2 >= sp.items.length) return { part: "observable", sensed: true };
    var leadin = sp.prose.some(function (ln) { return /\bnext steps?\b|\btasks?\b|\bto[- ]do\b/i.test(ln); });
    if (leadin || imp * 2 >= sp.items.length) return { part: "task", sensed: true };
  }
  var words = t.split(/\s+/).filter(Boolean);
  if (words.length <= 6) {
    for (var i = 0; i < words.length; i++) if (caseIndicatorToken(words[i])) return { part: "observable", sensed: true };
  }
  if (words.length <= 30 && lines.length <= 2) {
    if (new RegExp("\\bis\\s+an?\\s+" + CASE_ENTITY_TYPES + "\\b", "i").test(t)
        || new RegExp("\\s[\u2014\u2013-]\\s+an?\\s+" + CASE_ENTITY_TYPES + "\\b", "i").test(t)
        || new RegExp("\\s[\u2014\u2013-]\\s+" + CASE_ENTITY_TYPES + "\\s*$", "i").test(t)) return { part: "entity", sensed: true };
  }
  if (lines.length && (CASE_DATE_START_RE.test(lines[0])
      || /^on\s+(the\s+)?\d/i.test(lines[0])
      || (caseNamedDate(lines[0]) && lines[0].toLowerCase().indexOf("on ") === 0))) return { part: "event", sensed: true };
  if (sourced) return { part: "lead", sensed: true };
  return { part: "finding", sensed: false };
}
function caseSuggestPart(text) { return caseSuggestDetail(text).part; }
function casePartDestLabel(part, text) {
  // The destination as the button names it (#326/#327): a
  // task filing names its count from the same split the
  // bridge lands; the other new parts name their section.
  if (part === "task") { var n = caseTaskSplit(text).items.length; return n > 1 ? "as tasks (" + n + ")" : "as a task"; }
  if (part === "timeline") return "as a timeline entry";
  if (part === "evidence") return "as evidence";
  if (part === "report") return "as report material";
  return "as " + casePartArticle(part) + " " + part;
}
function caseFileReplyBtnHtml(m, idx) {
  // The tap itself: on Navi's replies, only while the open
  // chat is bound to a case, and never on the bridge's own
  // receipt messages (filing a receipt would file nothing new).
  if (!m.text || m.caseFiledReply) return "";
  var ac = (typeof activeChat === "function") ? activeChat() : null;
  if (!ac || !ac.case) return "";
  var part = caseSuggestPart(m.text);
  var dest = casePartDestLabel(part, m.text);
  return "<div style='margin-top:6px'><button class='ghost' data-file-reply='" + idx + "' data-file-part='" + part + "' aria-label='File this reply into the bound case " + dest + "' style='min-height:36px;padding:4px 12px;font-size:12px'>File into this case — " + dest + "</button></div>";
}
function caseStartedHtml(m) {
  // v0.5.14e (#289): the receipt for the "Start a case from
  // this" door — a case the operator started from one of her
  // replies by pressing its button. The bridge appended this
  // message itself, from what it actually did; the card
  // carries the case's name and the finding's path, any
  // grounding flag, and the door into the case's own chat —
  // the standing intake-receipt button wiring
  // (data-caseintake-open) walks it, unchanged.
  var s = m.caseStarted;
  if (!s) return "";
  var h = "<div class='card' style='margin-top:8px;padding:8px 10px'><div class='mono' style='font-size:12px'><b>Case started</b> <span style='color:var(--dim)'>by your tap \u00b7 receipted by the bridge</span></div>"
    + "<div style='font-size:13px;margin-top:2px'><b>" + esc(s.name || s.slug) + "</b> (" + esc(s.type || "investigation") + ") \u2014 " + (!s.part || s.part === "finding" ? "the reply stands in its findings, in her name" : (s.part === "event" || s.part === "timeline" ? "the reply stands on its timeline, in her name" : (s.part === "task" ? "the reply stands in its tasks, in her name" : (s.part === "evidence" ? "the reply stands in its evidence, in her name" : (s.part === "report" ? "the reply stands in its report material, in her name" : "the reply stands in the case as " + casePartArticle(s.part) + " " + esc(s.part) + ", in her name"))))) + "</div>"
    + "<div class='mono' style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc(s.path || "") + "</div>";
  (s.grounding || []).forEach(function (g) {
    h += "<div style='font-size:12px;color:var(--am);margin-top:2px'>Grounding flag: the reply states " + esc(g.field) + " " + esc(g.claimed) + " for " + esc(g.cve) + " \u2014 the Wire record says " + esc(g.record) + ". Filed as written; the record's values govern.</div>";
  });
  if (s.chatId) h += "<div style='margin-top:8px'><button class='act' data-caseintake-open='" + esc(String(s.chatId)) + "' data-caseintake-slug='" + esc(s.slug || "") + "' aria-label='Open the case chat for " + esc(s.name || "the new case") + "' style='min-height:44px;padding:6px 14px'>Open the case chat \u2014 " + esc(s.name || "the case") + "</button></div>";
  return h + "</div>";
}
function musingPostedHtml(m) {
  // v0.7.3e (#404): the receipt for the "Make a musing from
  // this" door — the bridge appended this message itself,
  // from what it actually posted; the card carries the
  // posted text whole, as it stands on her page.
  var s = m.musingFromReply;
  if (!s) return "";
  return "<div class='card' style='margin-top:8px;padding:8px 10px'><div class='mono' style='font-size:12px'><b>Posted to her page</b> <span style='color:var(--dim)'>by your tap \u00b7 receipted by the bridge</span></div>"
    + "<div style='font-size:13px;margin-top:2px'>" + esc(s.text || "") + "</div></div>";
}
function musingFromReplyBtnHtml(m, idx) {
  // v0.7.3e (#404): the standing offer on her replies while
  // Row's Own is on — the deterministic sibling of the chat
  // ask. Never on the bridge's own receipts or notices.
  if (!m.text || m.caseFiledReply || m.caseStarted || m.musingFromReply || m.notice) return "";
  if (typeof rowsOwnOn !== "function" || !rowsOwnOn()) return "";
  return "<button class='ghost' data-musing-from='" + idx + "' aria-label='Make a musing from this reply' style='min-height:36px;padding:4px 12px;font-size:12px'>Make a musing from this</button>";
}
function replyActionsRowHtml(m, idx) {
  // v0.7.4e (#409): the per-reply actions stand on ONE row —
  // the musing button beside the case button, never stacked
  // under it (the operator's ruling from the field shot).
  // One flex row of chips that wraps within the reply's own
  // width: at phone widths the pair still reads as a single
  // row of action chips, no horizontal scrolling. A reply
  // carrying only one action gets the same row with the one
  // chip — visually the button it always was.
  var btns = caseStartBtnHtml(m, idx) + musingFromReplyBtnHtml(m, idx);
  if (!btns) return "";
  return "<div class='reply-actions' style='display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;align-items:center'>" + btns + "</div>";
}
function caseStartBtnHtml(m, idx) {
  // v0.5.14e (#289): the standing offer — on Navi's
  // replies in a chat that is NOT a case room (the mirror of
  // the filing tap, which stands in case rooms). Never on the
  // bridge's own receipt messages, and never on her tray
  // announcements: a notification is not case material.
  if (!m.text || m.caseFiledReply || m.caseStarted || m.notice) return "";
  var ac = (typeof activeChat === "function") ? activeChat() : null;
  if (!ac || ac.case) return "";
  var spart = caseSuggestPart(m.text);
  var sdest = casePartDestLabel(spart, m.text);
  return "<button class='ghost' data-start-case='" + idx + "' data-start-part='" + spart + "' aria-label='Start a case from this reply, filed " + sdest + "' style='min-height:36px;padding:4px 12px;font-size:12px'>Start a case from this — " + sdest + "</button>";
}
function caseFilingsHtml(m) {
  // Build 15 (#161): the receipt for Navi's own case filings —
  // what she filed, into which case, at which path. Filed in
  // her name; the finding itself lives in the case's findings/.
  if (!m.caseFilings || !m.caseFilings.length) return "";
  return m.caseFilings.map(function (f) {
    return "<div class='card' style='margin-top:8px;padding:8px 10px'><div class='mono' style='font-size:12px'><b>Filed to the case</b> <span style='color:var(--dim)'>her finding, in her name</span></div>"
      + "<div style='font-size:13px;margin-top:2px'>“" + esc(f.title) + "” — into <b>" + esc(f.caseName || f.case) + "</b></div>"
      + "<div class='mono' style='color:var(--dim);font-size:11px;margin-top:2px'>" + esc(f.path) + "</div>"
      + (f.grounding && f.grounding.length ? f.grounding.map(function (g) { return "<div style='font-size:12px;color:var(--am);margin-top:2px'>Grounding flag: states " + esc(g.field) + " " + esc(g.claimed) + " for " + esc(g.cve) + " — the Wire record says " + esc(g.record) + ". The record's values govern.</div>"; }).join("") : "")
      + "</div>";
  }).join("");
}
function spokenErrorHtml(m) {
  // v0.10.6e (#553): the named refusal under a reply that was
  // asked to be spoken and wasn't — the bridge's own words,
  // rendered where the reply stands.
  if (!m.spokenError) return "";
  return "<div style='margin-top:6px;font-size:12px;color:var(--am)'>Not spoken aloud — " + esc(m.spokenError) + "</div>";
}
function caseIntakeHtml(m) {
  // v0.4.5e (#241): the receipt for a case started from chat —
  // built from the BRIDGE's record of what it did, never from
  // her prose. A born case gets its counts and the door into
  // its own chat: the button rides the receipt's chatId and
  // walks the same /api/cases/chat jump the case page uses.
  // No chatId, no button — a button that does nothing is
  // never rendered. A refusal renders as a named card with no
  // button at all.
  var it = m.caseIntake;
  if (!it) return "";
  if (it.ok === false) {
    return "<div class='card' style='margin-top:8px;padding:8px 10px;border-color:var(--am)'><div class='mono' style='font-size:12px'><b>Case not started</b></div>"
      + "<div style='font-size:13px;margin-top:2px'>" + esc(it.error || "The intake could not be read.") + " Nothing was created — the <b>New case</b> button beside the composer will pre-fill a form from this conversation instead.</div></div>";
  }
  var bits = [];
  if (it.findings) bits.push(it.findings + (it.findings === 1 ? " finding" : " findings") + " filed");
  if (it.entities) bits.push(it.entities + (it.entities === 1 ? " entity" : " entities"));
  if (it.observables) bits.push(it.observables + (it.observables === 1 ? " observable" : " observables"));
  if (it.events) bits.push(it.events + (it.events === 1 ? " timeline beat" : " timeline beats"));
  if (it.tasks) bits.push(it.tasks + (it.tasks === 1 ? " task" : " tasks") + " proposed");
  var h = "<div class='card' style='margin-top:8px;padding:8px 10px'><div class='mono' style='font-size:12px'><b>Case opened</b> <span style='color:var(--dim)'>from this chat · set as the open case</span></div>"
    + "<div style='font-size:13px;margin-top:2px'><b>" + esc(it.name || it.slug || "Case") + "</b>" + (it.type ? " <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(it.type.toUpperCase()) + "</span>" : "") + "</div>"
    + (bits.length ? "<div style='font-size:13px;margin-top:2px'>" + esc(bits.join(" · ")) + ((it.entities || it.observables) ? " <span style='color:var(--am)'>— logged unverified, review in Case Files</span>" : "") + "</div>" : "")
    + (it.dropped ? "<div style='font-size:12px;color:var(--am);margin-top:2px'>" + it.dropped + (it.dropped === 1 ? " further item" : " further items") + " did not fit the intake caps and were dropped — named, not silent.</div>" : "");
  (it.grounding || []).forEach(function (g) {
    h += "<div style='font-size:12px;color:var(--am);margin-top:2px'>Grounding flag: a filed finding states " + esc(g.field) + " " + esc(g.claimed) + " for " + esc(g.cve) + " — the Wire record says " + esc(g.record) + ". The flag rides the finding; the record's values govern.</div>";
  });
  if (it.chatId) {
    h += "<div style='margin-top:8px'><button class='act' data-caseintake-open='" + esc(String(it.chatId)) + "' data-caseintake-slug='" + esc(it.slug || "") + "' aria-label='Open the case chat for " + esc(it.name || "the new case") + "' style='min-height:44px;padding:6px 14px'>Open the case chat — " + esc(it.name || "the case") + "</button></div>";
  }
  return h + "</div>";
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
