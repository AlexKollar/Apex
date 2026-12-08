"use strict";
// vault.js: Markdown rendering and the Vault.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

/* ----------------------------- Markdown -------------------------------- */
/* ------------------------------- The Vault ------------------------------- */
// Build .72, issue #54: the shared desk. Live mode talks to the
// bridge's /api/vault/* endpoints over the real folder at
// config/vault/; mock mode keeps the same shape in localStorage so
// the view is exercisable offline. Paths ride data attributes
// URI-encoded — note paths carry apostrophes (Navi's Desk/…).
var vaultState = null;
var vaultSel = null;
var vaultDraft = null;
var vaultDraftPath = null;
var vaultMode = "split";
var vaultFocus = false;
var vaultMsg = "";
var vaultLoading = false;
var vaultSaveTimer = null;
var vaultRenamePath = null;
var vaultConfirmPath = null;
var vaultConfirmFolder = null;
var vaultCollapsed = {};
var vaultMissing = null;
// The path of the note currently being dragged (build .73): tracked
// in a variable, not only in the dataTransfer, whose custom type
// some webviews drop. A drag that ends anywhere but on a folder
// header or the Vault root row changes nothing.
var vaultDragFrom = null;
// The note whose Move picker is open (build .73): moving by touch
// or click, no literal drag required, on any screen size.
var vaultMovePath = null;
// The tree rows whose ⋯ action menu is open (build .79):
// Move / Rename / Delete live behind one per-row menu button so
// the note and folder NAMES get the row's width back.
var vaultMenuPath = null;
var vaultFolderMenuPath = null;
var VAULT_LS_KEY = "navi.vault.v1";

function vaultSeedFiles() {
  var today = new Date().toISOString().slice(0, 10);
  return [
    { path: "Welcome.md", content: ["---", "tags: [vault, guide]", "---", "", "# Welcome to the Vault", "", "This folder is a shared desk: plain markdown files you can open here, in Obsidian, or in any text editor — same files, no conversion, nothing locked in.", "", "## The two areas", "", "- **Navi's Desk/** — her side of the desk. When a conversation produces something worth keeping — a decision, a finding, something you asked her to remember — she files a dated note here and tells you she did.", "- **Operator/** — your side. She never edits your notes silently: she writes here only when you ask her to in chat, and she says what she filed.", "- **Daily/** — one note per day, from the Daily Note button.", "- **Templates/** — files here are offered as starting templates when you make a new note.", "", "## Conventions", "", "- Link notes with [[wikilinks]] — click one in Preview to jump (or to create the note).", "- Tag with #tags anywhere in the text.", "- YAML frontmatter at the top of a note stays exactly as written; the preview never mangles it.", "", "The vault folder rides the installer's keep-list, so updates and fresh installs preserve it. See [[Start here]] on your side of the desk, and [[First note]] on hers.", ""].join("\n"), updatedAt: today },
    { path: "Navi's Desk/First note.md", content: ["---", "filed: " + today, "---", "", "# First note", "", "Filed " + today + " — my first note on my side of the desk.", "", "This is where I'll keep what a conversation produces that's worth more than the conversation: decisions we made and why, findings from the work, things you asked me to remember. Dated, first person, in my own words — and when one of these notes informs an answer I give you, I'll name it as a source, the way I name a RAG pack.", "", "Your notes live in [[Start here]]'s folder, and I won't touch them unless you ask. The desk is shared; the sides are respected.", "", "#navi #desk", ""].join("\n"), updatedAt: today },
    { path: "Operator/Start here.md", content: ["# Start here", "", "Your side of the desk. Make a note with **New note**, drag notes between folders in the tree, or drop markdown files from your computer onto the vault to import them.", "", "Ask Navi in chat to file something here and she will — out loud, never silently. Her own notes live across the desk in [[First note]].", ""].join("\n"), updatedAt: today },
    { path: "Templates/Note template.md", content: ["---", "tags: []", "---", "", "# Untitled", "", "## Notes", "", "- ", "", "## Links", "", "- [[Welcome]]", ""].join("\n"), updatedAt: today }
  ];
}
function vaultMockStore() {
  try {
    var raw = localStorage.getItem(VAULT_LS_KEY);
    if (raw) { var st = JSON.parse(raw); if (st && st.notes) return st; }
  } catch (e) {}
  var seed = { notes: vaultSeedFiles(), folders: ["Navi's Desk", "Operator", "Daily", "Templates"] };
  vaultMockSave(seed);
  return seed;
}
function vaultMockSave(st) { try { localStorage.setItem(VAULT_LS_KEY, JSON.stringify(st)); } catch (e) {} }
function vaultTitleOf(path) { var b = path.split("/").pop() || path; return b.replace(/\.md$/i, ""); }
function vaultLinksOf(content) {
  var out = []; var re = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g; var m;
  while ((m = re.exec(content || "")) !== null) { var t = m[1].trim(); if (t && out.indexOf(t) === -1) out.push(t); }
  return out;
}
function vaultTagsOf(content) {
  var out = []; var re = /(?:^|\s)#([A-Za-z][A-Za-z0-9_-]*)/gm; var m;
  while ((m = re.exec(content || "")) !== null) { if (out.indexOf(m[1]) === -1) out.push(m[1]); }
  return out;
}
function vaultCompute(notes, folders) {
  var fset = {};
  (folders || []).forEach(function (f) { fset[f] = true; });
  notes.forEach(function (n) {
    var parts = n.path.split("/");
    for (var i = 1; i < parts.length; i++) fset[parts.slice(0, i).join("/")] = true;
    n.title = vaultTitleOf(n.path);
    n.outgoing = vaultLinksOf(n.content);
    n.tags = vaultTagsOf(n.content);
  });
  notes.forEach(function (n) {
    n.backlinks = notes.filter(function (o) { return o.path !== n.path && o.outgoing.some(function (t) { return t.toLowerCase() === n.title.toLowerCase(); }); }).map(function (o) { return o.path; });
  });
  notes.sort(function (a, b) { return a.path < b.path ? -1 : 1; });
  return { notes: notes, folders: Object.keys(fset).sort() };
}
// Attribute encoding for vault paths (build .73): encodeURIComponent
// leaves apostrophes bare, and every vault attribute is single-quoted
// — so a path under "Navi's Desk" truncated at the ' and Open /
// Rename / Delete / drag all acted on the fragment "Navi" instead of
// the note. %27 keeps the attribute whole; decodeURIComponent on the
// other side restores the apostrophe.
function vaultEnc(s) { return encodeURIComponent(s).replace(/'/g, "%27"); }
var vaultLoadedAt = 0;
function vaultLoad() {
  if (CONFIG.backend !== "live") { var st = vaultMockStore(); vaultState = vaultCompute(st.notes, st.folders); vaultLoadedAt = Date.now(); return; }
  if (vaultLoading) return;
  vaultLoading = true;
  fetch("/api/vault/list").then(function (r) { return r.json(); }).then(function (j) {
    vaultState = j; vaultLoading = false; vaultLoadedAt = Date.now();
    if (view === "Vault") render();
  }).catch(function () { vaultLoading = false; vaultLoadedAt = Date.now(); vaultMsg = "The vault could not be read from the bridge."; if (view === "Vault") render(); });
  // The failure path stamps vaultLoadedAt too (Build 6 bake
  // find): without it the freshness gate in vaultHtml saw a
  // permanently stale load and every render refired the fetch
  // — a render/fetch storm against a dead bridge. Failures now
  // back off on the same 4s gate as successes; a manual
  // Refresh still reloads immediately.
}
function vaultRefresh() { if (CONFIG.backend === "live") { vaultState = null; vaultLoad(); } else { vaultLoad(); render(); } }
function vaultApply(kind, a, b) {
  // kind: save {path, content} · del {path} · move {from, to} · folder {path} · delfolder {path}
  if (CONFIG.backend === "live") {
    var url = { save: "/api/vault/save", del: "/api/vault/delete", move: "/api/vault/move", folder: "/api/vault/folder", delfolder: "/api/vault/delete-folder" }[kind];
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(a) }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok === false) vaultMsg = j.error || "That vault change was refused.";
      if (b) b(j || {});
      vaultRefresh();
    }).catch(function () { vaultMsg = "The bridge did not answer — the change was not saved."; render(); });
    return;
  }
  var st = vaultMockStore();
  var err = "";
  if (kind === "save") {
    var ex = st.notes.filter(function (n) { return n.path === a.path; })[0];
    if (ex) { ex.content = a.content; ex.updatedAt = new Date().toISOString(); }
    else st.notes.push({ path: a.path, content: a.content, updatedAt: new Date().toISOString() });
  } else if (kind === "del") {
    st.notes = st.notes.filter(function (n) { return n.path !== a.path; });
    if (vaultSel === a.path) vaultSel = null;
  } else if (kind === "move") {
    if (st.notes.some(function (n) { return n.path === a.to; })) err = "A note already exists at " + a.to + " — pick another name.";
    else st.notes.forEach(function (n) { if (n.path === a.from) { n.path = a.to; n.updatedAt = new Date().toISOString(); } });
  } else if (kind === "folder") {
    if (st.folders.indexOf(a.path) === -1) st.folders.push(a.path);
  } else if (kind === "delfolder") {
    st.notes = st.notes.filter(function (n) { return n.path !== a.path && n.path.indexOf(a.path + "/") !== 0; });
    st.folders = st.folders.filter(function (f) { return f !== a.path && f.indexOf(a.path + "/") !== 0; });
    if (vaultSel && vaultSel.indexOf(a.path + "/") === 0) vaultSel = null;
  }
  if (err) vaultMsg = err;
  vaultMockSave(st);
  if (b) b({ ok: !err });
  vaultLoad();
  render();
}
function vaultSplitFm(content) {
  var norm = String(content || "").replace(/\r\n/g, "\n");
  if (norm.indexOf("---\n") !== 0) return { fm: null, body: norm };
  var end = norm.indexOf("\n---\n", 4);
  if (end === -1) return { fm: null, body: norm };
  return { fm: norm.slice(4, end), body: norm.slice(end + 5) };
}
function vaultWordCount(t) { return String(t || "").split(/\s+/).filter(Boolean).length; }
function vaultNoteHtml(n, depth) {
  var enc = vaultEnc(n.path);
  var h = "<div style='padding-left:" + (depth * 12) + "px'>";
  if (vaultRenamePath === n.path) {
    h += "<div class='row' style='margin:2px 0'><input class='grow' id='vault-rename-in' type='text' value='" + esc(n.title) + "' aria-label='New name for " + esc(n.title) + "'><button class='ghost' data-vault-renamesave='" + enc + "'>Save</button></div>";
  } else if (vaultConfirmPath === n.path) {
    h += "<p class='text-sm'>Delete <b>" + esc(n.title) + "</b>? This can't be undone. <button class='ghost t-danger' data-vault-delok='" + enc + "'>Delete</button> <button class='ghost' data-vault-delcancel='1'>Cancel</button></p>";
  } else if (vaultMovePath === n.path) {
    var curDir = n.path.indexOf("/") === -1 ? "" : n.path.slice(0, n.path.lastIndexOf("/"));
    h += "<div class='row' style='margin:2px 0'><select class='grow' id='vault-move-sel' aria-label='Move " + esc(n.title) + " to folder'><option value=''" + (curDir === "" ? " selected" : "") + ">Vault root</option>" + vaultState.folders.map(function (f) { return "<option value='" + esc(f) + "'" + (f === curDir ? " selected" : "") + ">" + esc(f) + "</option>"; }).join("") + "</select><button class='ghost' data-vault-movego='" + enc + "'>Move here</button><button class='ghost' data-vault-movecancel='1'>Cancel</button></div>";
  } else {
    h += "<div draggable='true' data-vault-drag='" + enc + "' class='flex gap-4 items-center' style='padding:1px 0'>" +
      "<button class='ghost' data-vault-open='" + enc + "' style='flex:1;text-align:left;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" + (vaultSel === n.path ? ";border-color:var(--cy);color:var(--text);font-weight:700" : "") + "'>" + esc(n.title) + "</button>" +
      "<button class='ghost tap' data-vault-menu='" + enc + "' aria-label='More actions for " + esc(n.title) + "' aria-haspopup='true' aria-expanded='" + (vaultMenuPath === n.path ? "true" : "false") + "' title='Move, rename or delete this note' style='min-width:44px;font-size:15px;line-height:1'>⋯</button></div>";
    if (vaultMenuPath === n.path) {
      h += "<div class='row' style='margin:2px 0 2px 10px'><button class='ghost' data-vault-move='" + enc + "' aria-label='Move " + esc(n.title) + " to another folder'>Move</button>" +
        "<button class='ghost' data-vault-rename='" + enc + "' aria-label='Rename " + esc(n.title) + "'>Rename</button>" +
        "<button class='ghost' data-vault-del='" + enc + "' aria-label='Delete " + esc(n.title) + "'>Delete</button></div>";
    }
  }
  return h + "</div>";
}
function vaultFolderHtml(folder, depth) {
  var kids = vaultState.folders.filter(function (f) { var p = f.indexOf("/") === -1 ? "" : f.slice(0, f.lastIndexOf("/")); return p === folder; });
  var own = vaultState.notes.filter(function (n) { var d = n.path.indexOf("/") === -1 ? "" : n.path.slice(0, n.path.lastIndexOf("/")); return d === folder; });
  var inside = vaultState.notes.filter(function (n) { return n.path.indexOf(folder + "/") === 0; }).length;
  var enc = vaultEnc(folder);
  var h = "";
  if (folder) {
    h += "<div data-vault-drop='" + enc + "' style='display:flex;gap:4px;align-items:center;padding-left:" + (depth * 12) + "px'>" +
      "<button class='ghost flex-1 text-left' data-vault-fold='" + enc + "' aria-expanded='" + (vaultCollapsed[folder] ? "false" : "true") + "'><b>" + (vaultCollapsed[folder] ? "▸ " : "▾ ") + esc(folder.split("/").pop()) + "</b> <span class='t-dim'>" + inside + "</span></button>" +
      "<button class='ghost tap' data-vault-fmenu='" + enc + "' aria-label='More actions for folder " + esc(folder) + "' aria-haspopup='true' aria-expanded='" + (vaultFolderMenuPath === folder || vaultConfirmFolder === folder ? "true" : "false") + "' title='New note in, or delete, this folder' style='min-width:44px;font-size:15px;line-height:1'>⋯</button>";
    h += "</div>";
    if (vaultFolderMenuPath === folder || vaultConfirmFolder === folder) {
      h += "<div class='row' style='margin:2px 0 2px " + (depth * 12 + 10) + "px'><button class='ghost' data-vault-newin='" + enc + "'>+ Note</button>";
      if (vaultConfirmFolder === folder) {
        // Build 3 (#177): the confirm NAMES the folder — it used
        // to read only "Delete 3?", the bare count of notes
        // inside, which names nothing at the moment of no return.
        h += "<button class='ghost t-danger' data-vault-foldelok='" + enc + "'>Delete folder " + esc(folder.split("/").pop()) + " and its " + inside + " note" + (inside === 1 ? "" : "s") + "?</button><button class='ghost' data-vault-foldelcancel='1'>Cancel</button>";
      } else {
        h += "<button class='ghost' data-vault-foldel='" + enc + "' aria-label='Delete folder " + esc(folder) + "'>Delete</button>";
      }
      h += "</div>";
    }
  }
  if (!folder || !vaultCollapsed[folder]) {
    own.forEach(function (n) { h += vaultNoteHtml(n, depth + (folder ? 1 : 0)); });
    kids.forEach(function (k) { h += vaultFolderHtml(k, depth + 1); });
  }
  return h;
}
function vaultFocusGlyph() {
  // The focus door's two faces (0.1.9e Build 11, issue #135),
  // drawn in the app's icon hand — the 24-grid stroke style
  // of the presence bar's panel glyph: corners out to expand,
  // corners in to exit.
  var box = "<svg aria-hidden='true' focusable='false' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>";
  return box + (vaultFocus
    ? "<path d='M8 3v3a2 2 0 0 1-2 2H3'/><path d='M21 8h-3a2 2 0 0 1-2-2V3'/><path d='M3 16h3a2 2 0 0 1 2 2v3'/><path d='M16 21v-3a2 2 0 0 1 2-2h3'/></svg>"
    : "<path d='M8 3H5a2 2 0 0 0-2 2v3'/><path d='M21 8V5a2 2 0 0 0-2-2h-3'/><path d='M3 16v3a2 2 0 0 0 2 2h3'/><path d='M16 21h3a2 2 0 0 0 2-2v-3'/></svg>");
}
function vaultHtml() {
  // Fresh on entry (build .73): the tree refetches when the view is
  // shown with a stale (or never-loaded) listing, so a note Navi
  // filed from chat is simply there — no manual app refresh.
  if (!vaultLoading && Date.now() - vaultLoadedAt > 4000) vaultLoad();
  var h = "<h3 class='vault-head'>Vault · the shared desk</h3>";
  h += "<p class='vault-head t-dim'>A folder of plain markdown notes — in the live app it is a real folder at <span class='mono'>config/vault/</span> that Obsidian opens as-is. Her side is <b>Navi's Desk</b>; yours is <b>Operator</b>. Drop .md files onto this view to import them.</p>";
  h += "<div class='row vault-head'><input class='grow' id='vault-search' type='text' placeholder='Search the vault — titles and text…' aria-label='Search the vault'><button class='ghost' id='vault-daily'>Daily note</button><button class='ghost' id='vault-export'>Export vault</button></div>";
  h += "<div id='vault-search-results' class='vault-head'></div>";
  if (vaultMsg) h += "<p role='status' class='vault-head'>" + esc(vaultMsg) + "</p>";
  if (vaultMissing) {
    h += "<div class='card vault-head'>No note called <b>" + esc(vaultMissing) + "</b> yet. <button class='ghost' data-vault-createmissing='1'>Create it</button> <button class='ghost' data-vault-dismissmissing='1'>Dismiss</button></div>";
  }
  if (!vaultState) return h + "<p class='t-dim'>Opening the vault…</p>";
  var templates = vaultState.notes.filter(function (n) { return n.path.indexOf("Templates/") === 0; });
  var recent = vaultState.notes.slice().sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); }).slice(0, 5);
  if (recent.length) {
    h += "<div class='row vault-head mt-8'><span class='mono text-2xs t-dim'>RECENT</span>" + recent.map(function (n) { return "<button class='ghost' data-vault-open='" + vaultEnc(n.path) + "'>" + esc(n.title) + "</button>"; }).join("") + "</div>";
  }
  // Obsidian-style layout (build .73; rebuilt in build .80,
  // issue #68; placement reversed in 0.1.9e Build 11, issue
  // #134, superseding #68): the pair is a .vault-pair grid —
  // the files panel assigned to column 1, the editor to
  // column 2, BOTH pinned to row 1 — so the panel sits on
  // the LEFT by explicit placement, identically in the shell
  // webview and in a browser, at any desktop width. (#68 put
  // it on the right; the operator's 2026-11-11 direction
  // reverses it.) The row pin is load-bearing, not ceremony
  // (Build 11 bake find): with the row left to auto-placement
  // the editor — whose column's contents overflow it while
  // the frame settles — was auto-placed into an implicit
  // second row sized to a sliver of its content, and the
  // declared stretching row went to the tree alone; the
  // editor card sat at the pair's head at content height
  // with the textarea one line tall. The files card is
  // built into its own string here and joins the pair after
  // the editor below; the grid assignments, not the source
  // order, decide the sides. On narrow screens the pair
  // stacks with the tree first (see the phone CSS block,
  // which restates the same pins for the stacked rows).
  var filesHtml = "<div class='card vault-files'><div class='row wrap'><input class='grow min-w-0' id='vault-new-name' type='text' style='flex:1 1 55%' placeholder='New note name…' aria-label='New note name'>" +
    "<select id='vault-new-folder' aria-label='New note folder' title='Folder for the new note' class='min-w-0' style='flex:1 1 45%'><option value=''>Vault root</option>" + vaultState.folders.map(function (f) { return "<option value='" + esc(f) + "'>" + esc(f) + "</option>"; }).join("") + "</select>" +
    (templates.length ? "<select id='vault-new-template' aria-label='Start from a template' title='Start from a template' class='min-w-0' style='flex:1 1 45%'><option value=''>No template</option>" + templates.map(function (t) { return "<option value='" + vaultEnc(t.path) + "'>" + "Template: " + esc(t.title) + "</option>"; }).join("") + "</select>" : "") +
    "<button class='act nowrap flex-none' id='vault-new-create'>New note</button></div>" +
    "<div class='row mt-6'><input class='grow' id='vault-folder-name' type='text' placeholder='New folder…' aria-label='New folder name'><button class='ghost' id='vault-folder-add'>Add folder</button></div>" +
    "<div data-vault-drop='' title='Drop a note here to move it to the vault root' style='margin-top:8px;border-top:1px solid var(--line);padding-top:6px'><b>▾ Vault root</b> <span class='t-dim'>" + vaultState.notes.filter(function (n) { return n.path.indexOf("/") === -1; }).length + "</span></div>" +
    "<div class='mt-2'>" + vaultFolderHtml("", 0) + "</div>" +
    "<p class='mono note-sm mt-6'>" + vaultState.notes.length + " notes · " + vaultState.notes.reduce(function (acc, n) { return acc + vaultWordCount(n.content); }, 0) + " words</p></div>";
  var cur = vaultState.notes.filter(function (n) { return n.path === vaultSel; })[0];
  if (cur) {
    if (vaultDraftPath !== cur.path) { vaultDraft = cur.content; vaultDraftPath = cur.path; }
    var split = vaultSplitFm(vaultDraft != null ? vaultDraft : cur.content);
    h += "<div class='vault-pair'><div class='card vault-editor' data-vault-curmode='" + vaultMode + "'><div class='row'><b class='mono truncate flex-1 min-w-0'>" + esc(cur.path) + "</b>" +
      ["edit", "split", "preview"].map(function (m) { return "<button class='" + (vaultMode === m ? "act" : "ghost") + "' data-vault-mode='" + m + "'>" + (m === "edit" ? "Edit" : m === "split" ? "Split" : "Preview") + "</button>"; }).join("") +
      "<button class='ghost' id='vault-focus-btn' data-vault-focus='1' aria-pressed='" + (vaultFocus ? "true" : "false") + "' aria-label='" + (vaultFocus ? "Exit focus — restore the full Vault view" : "Expand the editor to fill the window") + "' title='" + (vaultFocus ? "Exit focus (Esc)" : "Focus — the editor fills the window") + "'>" + vaultFocusGlyph() + "</button></div>" +
      "<p class='mono note-sm' id='vault-saved'>Saved · " + vaultWordCount(vaultDraft || "") + " words" + (split.fm ? " · frontmatter kept raw, exactly as written" : "") + "</p>";
    if (vaultMode !== "preview") {
      h += "<textarea id='vault-ed' class='mono w-full' spellcheck='false' style='box-sizing:border-box' aria-label='Note editor — markdown'>" + esc(vaultDraft || "") + "</textarea>";
    }
    if (vaultMode !== "edit") {
      h += "<div class='card vault-preview mt-8'>" + (split.fm ? "<pre class='mono note-sm' style='overflow-x:auto' aria-label='Frontmatter, shown raw'>---\n" + esc(split.fm) + "\n---</pre>" : "") + "<div class='md'>" + mdToHtml(split.body) + "</div></div>";
    }
    h += "<div class='vault-links flex gap-8 wrap mt-8'>" +
      "<div class='card flex-1' style='min-width:150px'><p class='mono text-2xs t-dim'>BACKLINKS</p>" + (cur.backlinks.length ? cur.backlinks.map(function (b) { return "<button class='ghost' data-vault-open='" + vaultEnc(b) + "'>" + esc(b) + "</button>"; }).join(" ") : "<p class='note'>Nothing links here yet.</p>") + "</div>" +
      "<div class='card flex-1' style='min-width:150px'><p class='mono text-2xs t-dim'>OUTGOING LINKS</p>" + (cur.outgoing.length ? cur.outgoing.map(function (t) { return "<button class='ghost' data-vault-wiki='" + vaultEnc(t) + "'>[[" + esc(t) + "]]</button>"; }).join(" ") : "<p class='note'>No wikilinks in this note.</p>") + "</div>" +
      "<div class='card flex-1' style='min-width:150px'><p class='mono text-2xs t-dim'>TAGS</p>" + (cur.tags.length ? cur.tags.map(function (t) { return "<span class='mono text-xs t-am'>#" + esc(t) + "</span>"; }).join(" ") : "<p class='note'>No #tags in this note.</p>") + "</div>" +
      "</div></div>";
  } else {
    h += "<div class='vault-pair'><div class='card vault-editor'><p class='t-dim'>Pick a note in the tree — or make one. <b>Welcome.md</b> explains the desk. In chat, try “file a note: …” and watch her side of the desk.</p></div>";
  }
  return h + filesHtml + "</div>";
}
function vaultOpenPath(path) {
  var hit = vaultState && vaultState.notes.filter(function (n) { return n.path === path; })[0];
  if (hit) { vaultSel = path; vaultDraftPath = null; vaultMissing = null; render(); }
  else {
    // Never fail silently onto the placeholder (build .73): say why,
    // in plain words, and pull a fresh listing in case the tree was
    // stale.
    vaultMsg = "That note couldn't be opened — “" + path + "” isn't in the vault listing. The tree has been refreshed; if it still isn't there, it was moved or deleted outside the app.";
    vaultRefresh();
    if (view === "Vault") render();
  }
}
// One move path for drag-and-drop and the Move picker alike
// (build .73): refuses in plain words when the note isn't in the
// listing, expands the destination, selects the moved note, and
// confirms where it went.
function vaultDoMove(from, folder) {
  if (!vaultState || !vaultState.notes.some(function (n) { return n.path === from; })) {
    vaultMsg = "That note couldn't be moved — it isn't in the vault listing. The tree has been refreshed.";
    vaultRefresh();
    if (view === "Vault") render();
    return;
  }
  var base = from.split("/").pop();
  var to = (folder ? folder + "/" : "") + base;
  if (to === from) { vaultMsg = "“" + base + "” is already in " + (folder || "the vault root") + " — nothing moved."; render(); return; }
  if (folder) vaultCollapsed[folder] = false;
  vaultSel = to;
  vaultMovePath = null;
  vaultApply("move", { from: from, to: to }, function (j) { if (!j || j.ok !== false) { vaultMsg = "Moved “" + base + "” to " + (folder || "the vault root") + "."; render(); } });
}
function vaultOpenWiki(title) {
  var hit = vaultState && vaultState.notes.filter(function (n) { return n.title.toLowerCase() === String(title).toLowerCase(); })[0];
  if (hit) vaultOpenPath(hit.path);
  else { vaultMissing = title; render(); }
}
function vaultImportFiles(files, folder) {
  Array.prototype.forEach.call(files, function (f) {
    if (!/\.(md|markdown|txt)$/i.test(f.name)) { vaultMsg = "“" + f.name + "” isn't a text or markdown file — the vault only imports .md, .markdown, or .txt files; nothing was imported from it."; render(); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var name = f.name.replace(/\.(markdown|txt)$/i, ".md");
      var path = (folder ? folder + "/" : "") + name;
      var n = 2; var base = path;
      while (vaultState && vaultState.notes.some(function (x) { return x.path === path; })) { path = base.replace(/\.md$/i, " " + n + ".md"); n++; }
      vaultSel = path;
      vaultApply("save", { path: path, content: String(reader.result || "") }, function () { vaultMsg = "Imported " + f.name + " as " + path + "."; });
    };
    reader.readAsText(f);
  });
}

// Focus mode's keyboard door (0.1.9e Build 11, issue #135):
// Escape leaves focus — only while focus is on and the Vault
// is the view. It is registered ahead of the phone chrome's
// own Escape handler and consumes the key, so one press does
// one thing. Entering and leaving touch nothing but the
// vaultFocus flag and the render: the draft, the selected
// note and the mode survive the round trip exactly.
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && vaultFocus && view === "Vault") { e.preventDefault(); e.stopImmediatePropagation(); vaultFocus = false; render(); }
});

// Studio focus mode's keyboard door (0.1.9e Build 13, issue
// #146): the same one-press-one-thing discipline as the
// Vault's above — Escape leaves Studio focus, only while
// focus is on and the Studio is what is on screen.
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && studioFocus && view === "Chips" && chipsTab === "studio") { e.preventDefault(); e.stopImmediatePropagation(); studioFocus = false; render(); }
});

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
function mdInline(s) {
  s = s.replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, function (m, t, _p, label) { return "<a href='#' data-wikilink='" + t + "'>" + (label || t) + "</a>"; });
  s = s.replace(/`([^`\n]+)`/g, "<code class='ic'>$1</code>");
  s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  s = s.replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
  s = s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "<a href='$2' target='_blank' rel='noreferrer'>$1</a>");
  return s;
}
function mdToHtml(text) {
  // Line endings normalize at the door (build .72, issue #53):
  // GitHub release bodies arrive CRLF, and a trailing CR broke
  // heading matches — headings rendered as literal text while
  // lists survived. Every source renders the same now.
  text = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  var lines = String(text).split("\n"), out = [], i = 0, para = [];
  function flush() { if (para.length) { out.push("<p>" + mdInline(esc(para.join(" "))) + "</p>"); para = []; } }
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
      var thHtml = headCells.map(function (c) { return "<th>" + mdInline(esc(c)) + "</th>"; }).join("");
      var trHtml = bodyRows.map(function (r) { return "<tr>" + headCells.map(function (hc, ci) { return "<td>" + mdInline(esc(r[ci] || "")) + "</td>"; }).join("") + "</tr>"; }).join("");
      out.push("<div class='md-twrap'><table class='md-t'><thead><tr>" + thHtml + "</tr></thead><tbody>" + trHtml + "</tbody></table></div>");
      continue;
    }
    var hd = /^(#{1,6})\s+(.*)$/.exec(line);
    if (hd) { flush(); var lvl = Math.min(6, hd[1].length + 3); out.push("<h" + lvl + " class='md-h'>" + mdInline(esc(hd[2])) + "</h" + lvl + ">"); i++; continue; }
    if (/^\s*[-*]\s+/.test(line)) {
      flush(); var items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push("<li>" + mdInline(esc(lines[i].replace(/^\s*[-*]\s+/, ""))) + "</li>"); i++; }
      out.push("<ul class='md-ul'>" + items.join("") + "</ul>"); continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flush(); var oitems = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { oitems.push("<li>" + mdInline(esc(lines[i].replace(/^\s*\d+[.)]\s+/, ""))) + "</li>"); i++; }
      out.push("<ol class='md-ul'>" + oitems.join("") + "</ol>"); continue;
    }
    if (/^>\s?/.test(line)) { flush(); var qlines = []; while (i < lines.length && /^>\s?/.test(lines[i])) { qlines.push(lines[i].replace(/^>\s?/, "")); i++; } out.push("<blockquote class='md-q'>" + qlines.map(function (q) { return mdInline(esc(q)); }).join("<br>") + "</blockquote>"); continue; }
    para.push(line); i++;
  }
  flush();
  return out.join("");
}
