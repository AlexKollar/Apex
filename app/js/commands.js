"use strict";
// commands.js: Command lists, CLI-first routing and line coloring, the mock backend.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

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
  return "<div class='exec mono'><span class='t-accent'>$ </span>" + cmdTokensHtml(x.command) + "\n" + esc(x.output) + "</div>";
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

/* ------------------------- mock backend (in-page) ---------------------- */
// Same voice as the real persona: a partner, not a command executor.
var MOCK_DIRS = { "/home/name": ["documents/", "downloads/", "projects/", ".navi/"], "/home/name/documents": ["field-notes.txt", "incident-playbook.txt", "threat-summary.txt"], "/home/name/projects": ["navi/"], "/root": ["operator-notes.txt"], "/etc": ["shadow", "hostname"] };
var MOCK_FILES = {
  "/home/name/documents/threat-summary.txt": "Threat summary — phishing remains the top initial-access vector in this simulated dataset. Credential reuse across services is the second. Patch latency on edge devices is the third.",
  "/root/operator-notes.txt": "Operator notes (root-only) — gateway sensor credentials rotate monthly; the recovery key for the lab vault lives in the offline safe. (Simulated contents.)",
  "/etc/shadow": "root:*:19600:0:99999:7:::\nname:*:19600:0:99999:7::: (simulated — no real hashes in the mock)",
  "/etc/hostname": "navi-box"
};
function rootOnly(p) { return p === "/root" || p.indexOf("/root/") === 0 || p === "/etc/shadow"; }
function mockShell(cmd) {
  var typed = cmd.trim();
  var sudo = !!CONFIG.sudo, body = typed;
  if (body === "sudo" || body.indexOf("sudo ") === 0) { sudo = true; body = body.slice(4).trim(); }
  var parts = body.split(/\s+/), c = (parts[0] || "").toLowerCase(), arg = parts.slice(1).join(" ");
  if (c === "ls") { var p = arg || "/home/name"; if (rootOnly(p) && !sudo) return "ls: cannot open directory '" + p + "': Permission denied — root-only. Turn on sudo mode to run as admin."; return MOCK_DIRS[p] ? MOCK_DIRS[p].join("  ") : (MOCK_FILES[p] !== undefined ? p.split("/").pop() : "ls: cannot access '" + arg + "': No such file or directory (mock)"); }
  if (c === "cat") { if (rootOnly(arg) && !sudo) return "cat: " + arg + ": Permission denied — root-only file. Turn on sudo mode to run as admin."; return MOCK_FILES[arg] !== undefined ? MOCK_FILES[arg] : "cat: " + arg + ": No such file or directory (mock)"; }
  if (c === "pwd") return "/home/name";
  if (c === "whoami") return sudo ? "root" : "name";
  if (c === "hostname") return "navi-box (mock)";
  if (c === "date") return new Date().toString();
  if (c === "echo") return arg;
  if (c === "ps") return "  PID CMD\n 1337 navi.llamafile --server --v2 --ctx-size 4096 --threads 4 --batch-size 512 (mock)";
  if (c === "navi") return "Apex v" + CONFIG.version + " · model navi · backend: mock · sudo: " + (sudo ? "on (root)" : "off");
  if (c === "help") return "mock shell: ls, cat, pwd, whoami, hostname, date, echo, ps, navi, help" + ((CONFIG.installed || []).length ? "\ninstalled here: " + CONFIG.installed.join(", ") : "") + (sudo ? "\nsudo mode is ON — running as root." : "") + " — live mode runs real commands via bridge.py";
  if ((CONFIG.installed || []).indexOf(c) >= 0) return "'" + c + "' is installed on this system, but mock mode doesn't simulate its output — switch to live and it runs for real.";
  return "'" + c + "': not simulated in mock mode — switch to live for the real shell.";
}
function mockChat(text) {
  // CLI-first routing, mirroring the live bridge: chips resolve
  // first (they are her purpose-built tools, never eaten by the
  // route), then a command line runs at once and comes back as a
  // bare terminal block — no model framing around it.
  var chipPre = matchChipText(text, CHIP_DEFS);
  if (!chipPre && !/^\s*\/(chip|rag)\b/i.test(text)) {
    var rt = routeOfLine(text, chatMode);
    if (rt.kind === "cli") {
      var cc = rt.command;
      var effC = CONFIG.sudo && cc.indexOf("sudo") !== 0 ? "sudo " + cc : cc;
      return { text: "", exec: { command: effC, output: mockShell(cc), exit_code: 0 }, mode: "cli" };
    }
    text = rt.text;
  }
  var m = text.match(/(?:show|list|contents of|what's in)\s+(?:me\s+)?(?:the\s+)?(?:contents\s+of\s+)?(\/[^\s"']+|~[^\s"']*)/i);
  if (m) {
    var p = m[1] === "~" ? "/home/name" : m[1].replace(/\/$/, "");
    var eff = CONFIG.sudo ? "sudo ls " + p : "ls " + p;
    return { text: "On it — pulled the real listing for " + p + " straight from the shell, no guessing:", exec: { command: eff, output: mockShell("ls " + p) } };
  }
  if (text.charAt(0) === "$") { var cmd = text.slice(1).trim(); return { text: "Done — ran it for you:", exec: { command: CONFIG.sudo && cmd.indexOf("sudo") !== 0 ? "sudo " + cmd : cmd, output: mockShell(cmd) } }; }
  // Memory from chat — the trigger (build .81, #72), mirroring
  // the live bridge: deterministic, decided before the canned
  // replies. "prior" resolves against the conversation's
  // previous operator message.
  var _mt = jsMemoryTrigger(text);
  if (_mt) {
    var _mf = "";
    if (_mt.kind === "fact") _mf = jsNormalizeFact(_mt.fact);
    else {
      var _you = messages.filter(function (x) { return x.who === "YOU"; });
      if (_you.length > 1) _mf = jsNormalizeFact(String(_you[_you.length - 2].text || "").replace(/^>\s+/, ""));
    }
    if (!_mf) return { text: "Point me at the thing itself — say it first and then \"remember this\", or say \"remember:\" and the fact, and I'll write it down word for word and show you the receipt.", exec: null };
    if (jsMemorySecret(_mf)) return { text: "I didn't save that — it looks like a secret, and secrets never go into my memory, not even when you ask me directly. If it needs keeping, it belongs somewhere built for secrets, not in the memory I carry into every conversation.", exec: null, memoryRefused: true };
    return { text: "Written down. The receipt below is exactly what I saved — word for word — and Undo takes it back out if I got it wrong.", exec: null, memorySaves: [{ text: _mf, origin: "trigger", proposed: false }] };
  }
  if (/who are you|your name/i.test(text)) return { text: "I'm Navi — your Navi, specifically. I live in this machine, I run your commands for real instead of guessing, and I remember what matters to you between sessions. Operator and partner, that's the job — and honestly, it's a good one.", exec: null };
  if (/^(hi|hello|hey)\b/i.test(text)) return { text: "Hello_" + opName() + "() — hey, it's good to see you. Ask me to show you a directory, run a chip, or check the updater — or just talk to me. What are we getting into?", exec: null };
  if (/update/i.test(text)) return { text: "Good instinct checking. We're on v" + CONFIG.version + " — and the Updater tab is real now: it asks GitHub for the project's latest release and compares it against this one. Open the Updater and press Check for updates; if a newer Apex is out, one click on Download & install downloads it, installs it, and restarts me into the new version — the Updater confirms the version afterwards.", exec: null };
  var chipHit = matchChipText(text, CHIP_DEFS);
  if (chipHit) return { text: "Slotted in " + chipHit.name + " and ran it — here's what it gave me:", exec: { command: "chip " + chipHit.id, output: chipHit.output } };
  if (/chip/i.test(text)) return { text: "Chips live in the Chips tab — each one a little chip with its code inside the picture. My shelf starts empty: forge one in Chip Studio (in live mode it writes a real chip) and it can run right here — type /chip followed by its name and its output lands in our conversation.", exec: null };
  if (/remember|memory/i.test(text)) return { text: "Memory lives in two files now — yours under Settings → Operator, mine under Settings → Persona — local-only, just between us. And I pull from chat now: tell me \"remember this\" (or tap Save to memory on a message) and I write it down and show you the receipt; when you say something durable, I save it on my own the same way. Corrections replace the old line — nothing piles up, and nothing lands silently. Secrets never get saved, on any path: ask me to remember one and I'll refuse and tell you why.", exec: null };
  return { text: "(Mock reply) I'm here — I heard you: \"" + text + "\" — in live mode the llamafile answers with the real me. Try: show me the contents of /home/name/ — or keep talking; I like that too.", exec: null };
}
// The dashboard's mock backend starts with an EMPTY chip shelf, like
// the real thing: no pre-installed chips in any mode. (Live mode's
// shelf is the bridge's chips/ folder, which also starts empty.)
var CHIP_DEFS = [];
