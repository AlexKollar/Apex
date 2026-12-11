"use strict";
// studio.js: The in-page mock backend, Chip Studio's data, and code
// highlighting.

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

/* ---------------- Chip Studio data: the Navi chip API ------------------ */
// The methods a chip can call on Navi herself (from the project's
// chip-developer wiki — navi_internal.py's NaviApp — and the real
// published chips) live in the documentation: the wiki's Navi Chip
// Functions page carries the full list, kept current. Chip Studio
// holds no method panels — only the button that opens the Docs at
// that page.
var NAVI_WIKI_URL = "https://github.com/SaintsSec/Navi/wiki/4.-Developing-Chips-%E2%80%90-Indepth";
var CHIP_TEMPLATES = [
  { id: "blank", label: "Blank chip (full skeleton)", code: "import navi_internal\n\ncommand: str = \"my-chip\"\nuse: str = \"What this chip does, in one line\"\naliases: list = [\"my-chip\"]\nparams: dict = {\n  \"-help\": \"Display help information\",\n}\nhelp_params: tuple = (\"-help\", \"-h\")\n\ndef print_params() -> None:\n  print(f\"{'Parameter':<20} | {'Description'}\")\n  print(\"-\" * 50)\n  for param, description in params.items():\n    print(f\"{param:<20} | {description}\")\n\ndef run(arguments=None) -> None:\n  navi_instance = navi_internal.navi_instance\n  navi_instance.print_message(\"Hello from my chip\")\n" },
  { id: "llm", label: "Chip that asks the model (the navi-nmap shape)", code: "import navi_internal\nimport subprocess\n\ncommand: str = \"my-scan\"\nuse: str = \"Run a tool and let Navi summarize what it found\"\naliases: list = [\"my-scan\"]\nparams: dict = {\n  \"-help\": \"Display help information\",\n}\nhelp_params: tuple = (\"-help\", \"-h\")\n\ndef run(arguments=None) -> None:\n  navi_instance = navi_internal.navi_instance\n  navi_instance.print_message(\"Running\u2026 hang tight!\")\n  result = subprocess.run([\"echo\", \"tool output here\"], capture_output=True, text=True)\n  raw = result.stdout\n  summary, _status = navi_instance.llm_chat(\n    f\"Summarize these results for the operator:\\n{raw}\"\n  )\n  navi_instance.print_message(summary)\n  navi_instance.print_message(f\"\\nHere are the raw results:\\n{raw}\")\n" }
];
function defaultStudioDraft() {
  return { file: null, name: "", description: "", code: CHIP_TEMPLATES[0].code, output: "", files: [{ path: "root.py", content: CHIP_TEMPLATES[0].code }], active: "root.py", folds: [], snapshot: "", icon: "" };
}
// The Studio editor edits one file at a time (d.active); d.code is
// that file's text as displayed — possibly with blocks folded.
// d.folds holds the stashed lines behind each fold placeholder, in
// order; studioUnfold restores the full text, and everything that
// leaves the editor (save, forge, dirty checks) goes through it.
function studioUnfold(d) {
  if (!d.folds || !d.folds.length) return d.code;
  var lines = d.code.split("\n"), out = [], fi = 0;
  lines.forEach(function (ln) {
    if (fi < d.folds.length && ln === d.folds[fi].placeholder) { out = out.concat(d.folds[fi].lines); fi++; }
    else out.push(ln);
  });
  return out.join("\n");
}
function studioFilesOf(d) {
  var full = studioUnfold(d), hit = false;
  var fs = (d.files || []).map(function (f) {
    if (f.path === d.active) { hit = true; return { path: f.path, content: full }; }
    return { path: f.path, content: f.content };
  });
  if (!hit) fs.push({ path: d.active, content: full });
  return fs;
}
function studioRootCode(d) {
  var fs = studioFilesOf(d);
  var root = fs.filter(function (f) { return f.path === "root.py"; })[0];
  return root ? root.content : "";
}
function studioSnapshot(d) {
  return JSON.stringify({ n: d.name, de: d.description, f: studioFilesOf(d), o: d.output, i: d.icon || "" });
}
function studioFileDirty(d, path) {
  if (!d.snapshot) return false;
  try {
    var snap = JSON.parse(d.snapshot);
    var before = snap.f.filter(function (f) { return f.path === path; })[0];
    var now = studioFilesOf(d).filter(function (f) { return f.path === path; })[0];
    return (before ? before.content : undefined) !== (now ? now.content : undefined);
  } catch (e) { return false; }
}
function studioAnyDirty(d) {
  return !!d.snapshot && d.snapshot !== studioSnapshot(d);
}
var STUDIO_FOLD_RE = /# ⋯ folded block · (\d+) lines$/;
function studioIsFoldLine(line) { return STUDIO_FOLD_RE.test(line); }
function studioBlockStart(lines, i) {
  var line = lines[i];
  if (!/^\s*(def|class|if|elif|else|for|while|with|try|except|finally)\b/.test(line)) return -1;
  if (!/:\s*(#.*)?$/.test(line)) return -1;
  var ind = (line.match(/^\s*/) || [""])[0].length;
  for (var j = i + 1; j < lines.length; j++) {
    if (!lines[j].trim()) continue;
    var ind2 = (lines[j].match(/^\s*/) || [""])[0].length;
    if (ind2 <= ind) return j - 1 > i ? j - 1 : -1;
    return studioBlockEnd(lines, i, ind);
  }
  return -1;
}
function studioBlockEnd(lines, i, ind) {
  var last = i;
  for (var j = i + 1; j < lines.length; j++) {
    if (!lines[j].trim()) { continue; }
    var ind2 = (lines[j].match(/^\s*/) || [""])[0].length;
    if (ind2 <= ind) break;
    last = j;
  }
  return last > i ? last : -1;
}

/* ------------------------- Python highlighting ------------------------- */
function highlightPy(code) {
  var re = /(--[^\n]*|#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(@[A-Za-z_]\w*)|\b(def|class|return|import|from|as|if|elif|else|for|while|try|except|finally|with|pass|raise|yield|lambda|global|nonlocal|assert|del|and|or|not|in|is|None|True|False|match|case|async|await)\b|(\b\d+(?:\.\d+)?\b)|(\bnavi_instance\b|\bnavi_internal\b|\bnavi\b)|([A-Za-z_]\w*)(?=\s*\()/g;
  var out = "", last = 0, m;
  while ((m = re.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    var cls = m[1] ? "tok-com" : m[2] ? "tok-str" : m[3] ? "tok-dec" : m[4] ? "tok-kw" : m[5] ? "tok-num" : m[6] ? "tok-navi" : "tok-call";
    out += "<span class='" + cls + "'>" + esc(m[0]) + "</span>";
    last = m.index + m[0].length;
    if (!m[0].length) re.lastIndex++;
  }
  out += esc(code.slice(last));
  return out;
}

// The README editor's markdown highlighter — the studio editor's
// overlay trick with markdown's own tokens: headings, fenced code,
// quotes, list markers, inline code, bold, links.
function highlightMd(code) {
  var lines = String(code).split("\n"), out = [], inFence = false;
  lines.forEach(function (line, idx) {
    var html;
    if (/^\s*```/.test(line)) { inFence = !inFence; html = "<span class='tok-str'>" + esc(line) + "</span>"; }
    else if (inFence) { html = "<span class='tok-str'>" + esc(line) + "</span>"; }
    else if (/^#{1,6}\s/.test(line)) { html = "<span class='tok-kw'>" + esc(line) + "</span>"; }
    else if (/^\s*>/.test(line)) { html = "<span class='tok-com'>" + esc(line) + "</span>"; }
    else {
      html = esc(line);
      html = html.replace(/`([^`\n]+)`/g, "<span class='tok-str'>`$1`</span>");
      html = html.replace(/\*\*([^*]+)\*\*/g, "<span class='tok-call'>**$1**</span>");
      html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "<span class='tok-dec'>[$1]($2)</span>");
      html = html.replace(/^(\s*)([-*+]\s|\d+\.\s)/, "$1<span class='tok-num'>$2</span>");
    }
    out.push(html);
  });
  return out.join("\n");
}

// Shell highlighting for fenced code blocks (build .70, issue
// #51): the same tok-* palette the Python highlighter and the
// code editor already use — comments, strings, $variables,
// flags, numbers — tuned per theme by the same CSS variables.
// No new colors; Docs and chat code dress like the editor's.
function highlightSh(code) {
  var re = /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\$\{[^}\n]*\}|\$[A-Za-z_]\w*)|(--[A-Za-z0-9][A-Za-z0-9-]*|-[A-Za-z])(?=[\s=]|$)|(\b\d+(?:\.\d+)?\b)/g;
  var out = "", last = 0, m;
  while ((m = re.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    var cls = m[1] ? "tok-com" : m[2] ? "tok-str" : m[3] ? "tok-dec" : m[4] ? "tok-kw" : "tok-num";
    out += "<span class='" + cls + "'>" + esc(m[0]) + "</span>";
    last = m.index + m[0].length;
    if (!m[0].length) re.lastIndex++;
  }
  out += esc(code.slice(last));
  return out;
}
