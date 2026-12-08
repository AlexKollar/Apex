"use strict";
// studio.js: Chip Studio data and Python highlighting.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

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
