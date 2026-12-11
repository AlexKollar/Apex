"use strict";
// markdown.js: Markdown rendering for replies, docs and notes, and chip matching
// in chat.

function stripLeadH1(md, rel) {
  // The Updater panel's header already names the release, so a
  // leading H1 that merely repeats it is skipped (build .72,
  // issue #53); the rest of the notes render faithfully.
  var t = String(md || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  var lines = t.split("\n"); var i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  var m = /^#\s+(.*)$/.exec((lines[i] || "").trim());
  if (m) {
    var h = m[1].toLowerCase();
    var name = String((rel && (rel.releaseName || rel.latest)) || "").toLowerCase().replace(/^v/, "");
    if (!name || h.indexOf(name) !== -1 || h.indexOf("apex") !== -1) { lines.splice(0, i + 1); return lines.join("\n").replace(/^\n+/, ""); }
  }
  return t;
}
// Navi speaks markdown; chat renders it, the Docs and README
// previews render through the same function. Full markdown
// (build .70, issue #51): fenced code becomes a real code block
// — syntax-highlighted with the app's per-theme token palette
// for python and shell, plain for anything else — tables,
// inline code, bold, italic, bulleted and numbered lists,
// headings, quotes and links all render, so a page reads the
// same here as it does on the GitHub wiki. Input is escaped
// first; the transforms only ever emit the tags below.
function mdInline(s, imgBase) {
  s = s.replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, function (m, t, _p, label) { return "<a href='#' data-wikilink='" + t + "'>" + (label || t) + "</a>"; });
  s = s.replace(/`([^`\n]+)`/g, "<code class='ic'>$1</code>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  s = s.replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
  // Images (v0.5.3e, #265): an image reference presents as an
  // image — but only when the bridge serves the bytes: a data
  // URI (self-contained), a bridge path (leading /), or a
  // reference relative to the reading view's Vault folder
  // (imgBase), which resolves through /api/vault/raw. An
  // external http(s) image is NEVER auto-fetched — viewing a
  // case must not leak the operator to a third-party host —
  // it renders as a link instead. Any other scheme stays
  // literal text. Runs before the link pass so the image's
  // brackets are not read as a link.
  s = s.replace(/!\[([^\]]*)\]\(([^)\s'"]+)\)/g, function (m, alt, src) { return mdImageHtml(alt, src, imgBase); });
  s = s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "<a href='$2' target='_blank' rel='noreferrer'>$1</a>");
  return s;
}
function mdImageHtml(alt, src, imgBase) {
  if (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(src)) return "<img class='md-img' src='" + src + "' alt='" + alt + "'>";
  if (src.charAt(0) === "/") return "<img class='md-img' src='" + src + "' alt='" + alt + "'>";
  if (/^https?:\/\//i.test(src)) return "<a href='" + src + "' target='_blank' rel='noreferrer'>" + (alt || src) + "</a>";
  if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return "![" + alt + "](" + src + ")";
  var parts = (imgBase || "").split("/").filter(function (x) { return x; });
  src.split("/").forEach(function (seg) { if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg); });
  return "<img class='md-img' src='/api/vault/raw?path=" + encodeURIComponent(parts.join("/")) + "' alt='" + alt + "'>";
}
function mdToHtml(text, imgBase) {
  // Line endings normalize at the door (build .72, issue #53):
  // GitHub release bodies arrive CRLF, and a trailing CR broke
  // heading matches — headings rendered as literal text while
  // lists survived. Every source renders the same now.
  text = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  var lines = String(text).split("\n"), out = [], i = 0, para = [];
  function flush() { if (para.length) { out.push("<p>" + mdInline(esc(para.join(" ")), imgBase) + "</p>"); para = []; } }
  while (i < lines.length) {
    var line = lines[i];
    if (/^```/.test(line)) {
      flush(); var lang = line.replace(/^```/, "").trim().toLowerCase(); var buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
      i++;
      var codeText = buf.join("\n");
      var hl = (lang === "python" || lang === "py") ? highlightPy(codeText)
        : (lang === "bash" || lang === "sh" || lang === "shell" || lang === "zsh") ? highlightSh(codeText)
        : esc(codeText);
      out.push("<pre class='md-code mono'>" + hl + "</pre>");
      continue;
    }
    if (/^\s*$/.test(line)) { flush(); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1]) && /-/.test(lines[i + 1])) {
      flush();
      var splitRow = function (r) { return r.trim().replace(/^\||\|$/g, "").split("|").map(function (c) { return c.trim(); }); };
      var headCells = splitRow(line);
      i += 2;
      var bodyRows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { bodyRows.push(splitRow(lines[i])); i++; }
      var thHtml = headCells.map(function (c) { return "<th>" + mdInline(esc(c), imgBase) + "</th>"; }).join("");
      var trHtml = bodyRows.map(function (r) { return "<tr>" + headCells.map(function (hc, ci) { return "<td>" + mdInline(esc(r[ci] || ""), imgBase) + "</td>"; }).join("") + "</tr>"; }).join("");
      out.push("<div class='md-twrap'><table class='md-t'><thead><tr>" + thHtml + "</tr></thead><tbody>" + trHtml + "</tbody></table></div>");
      continue;
    }
    var hd = /^(#{1,6})\s+(.*)$/.exec(line);
    if (hd) { flush(); var lvl = Math.min(6, hd[1].length + 3); out.push("<h" + lvl + " class='md-h'>" + mdInline(esc(hd[2]), imgBase) + "</h" + lvl + ">"); i++; continue; }
    if (/^\s*[-*]\s+/.test(line)) {
      flush(); var items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push("<li>" + mdInline(esc(lines[i].replace(/^\s*[-*]\s+/, "")), imgBase) + "</li>"); i++; }
      out.push("<ul class='md-ul'>" + items.join("") + "</ul>"); continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flush(); var oitems = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { oitems.push("<li>" + mdInline(esc(lines[i].replace(/^\s*\d+[.)]\s+/, "")), imgBase) + "</li>"); i++; }
      out.push("<ol class='md-ul'>" + oitems.join("") + "</ol>"); continue;
    }
    if (/^>\s?/.test(line)) { flush(); var qlines = []; while (i < lines.length && /^>\s?/.test(lines[i])) { qlines.push(lines[i].replace(/^>\s?/, "")); i++; } out.push("<blockquote class='md-q'>" + qlines.map(function (q) { return mdInline(esc(q), imgBase); }).join("<br>") + "</blockquote>"); continue; }
    para.push(line); i++;
  }
  flush();
  return out.join("");
}

/* ------------------------- Chat chip matching -------------------------- */
// "/chip <name>", "run the <name> chip", "run <name>", or the name on
// its own — matched against a list of {id, name} chips. Returns the
// chip or null.
function matchChipText(text, defs) {
  var t = String(text || "").trim(), lower = t.toLowerCase(), q = null;
  var slash = /^\/chip\s+(.+)$/i.exec(t);
  if (slash) q = slash[1];
  else {
    var run = /^run\s+(?:the\s+)?(.+?)(?:\s+chip)?$/i.exec(t);
    if (run) q = run[1];
    else q = t;
  }
  q = String(q || "").trim().toLowerCase();
  if (!q) return null;
  for (var i = 0; i < defs.length; i++) {
    var keys = [defs[i].id.toLowerCase(), defs[i].name.toLowerCase(), defs[i].name.toLowerCase().replace(/[^a-z0-9]+/g, "-")];
    for (var k = 0; k < keys.length; k++) {
      if (q === keys[k] || q.indexOf(keys[k] + " ") === 0) return defs[i];
    }
  }
  return null;
}
