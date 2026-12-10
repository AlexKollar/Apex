"use strict";
// docs-shell.js: The docs page and its pop-out window, and how the page talks to
// the desktop shell.

var naviThinking = false;    // typing indicator while a reply is in flight
var modelStateNotice = null; // v0.6.10e (#278): the named model state (warming / unreachable / backend-error) shown as a system notice in the thread — never a message, never persisted; clears when readiness returns
var chatFocusWanted = false; // a chat send asked for the composer to take focus back
var studioDraft = null;      // {file|null, name, description, code, output, files, active, folds, snapshot} in the editor
var docsPage = "getting-started";  // the Documentation wiki's open page
// Docs pop-out: the wiki's home is the Docs view — the main
// documentation window; popping out opens the documentation in
// another window entirely — a separate window holding this same
// dashboard flagged #popdocs, which boots straight into a
// docs-only window. Inside the standalone shell the webview
// refuses window.open, so the dashboard asks the shell itself for
// its native second window (the open_docs_window command in
// shell/src/main.rs); in a plain browser, window.open is that
// second window. There is no in-page panel: if a browser refuses
// the new window, the Docs view says so and offers a direct
// new-window link instead of pretending a panel was a pop-out.
// The two windows share the open page through localStorage
// ("navi.docs.page") and the popped window asks to pop back with
// "navi.docs.dock".
var DOCS_POP = false;
try { DOCS_POP = location.hash.indexOf("popdocs") !== -1 || new URLSearchParams(location.search).has("popdocs"); } catch (e) {}
if (DOCS_POP) { try { var savedDocsPage = localStorage.getItem("navi.docs.page"); if (savedDocsPage) docsPage = savedDocsPage; } catch (e) {} }
var docsPopWin = null;       // the browser pop-out window, while it lives
var docsShellOut = false;    // the standalone shell's native docs window is open
var docsPopBlocked = false;  // a pop-out was refused — no window opened at all
var docsDockSeen = "";       // last "navi.docs.dock" value the main window acted on
function docsInShell() { try { return !!(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function"); } catch (e) { return false; } }
function docsTauriInvoke(cmd, args) { try { return window.__TAURI__.core.invoke(cmd, args); } catch (e) { return Promise.reject(e); } }
var docsInvokeError = "";    // the shell's own words for its last refused invoke — named, never swallowed
function docsErrText(e) {
  // Tauri rejects an invoke with the framework's own sentence
  // ("Command open_docs_window not allowed by ACL" was the
  // one this page ate silently for a whole chapter). Until
  // v0.9.5e every catch in this flow discarded the rejection
  // and painted "the shell did not answer" — the refusal had
  // a name and the page threw it away, which is why the field
  // could never name the failure. The words ride the failure
  // copy now, on every invoke catch in this flow.
  if (e == null) return "";
  if (typeof e === "string") return e;
  if (e.message) return String(e.message);
  try { return String(e); } catch (err) { return ""; }
}
function docsNoteInvokeError(e) { var t = docsErrText(e); if (t) docsInvokeError = t; return t; }
function docsPopUrl() { return location.href.split("#")[0].split("?")[0] + "#popdocs"; }
function docsPageTitle(id) { var hit = DOC_PAGES.filter(function (x) { return x.id === id; })[0]; return hit ? hit.title : id; }
// The wiki's pages, grouped by topic: the page list renders these
// topic headings with their pages nested under them, in this
// order — start first, everyday talking next, making things after
// that, then settings and help. Every page appears in exactly one
// topic. Each topic is a dropdown: its heading expands and
// collapses its pages with a smooth animation. Topics start open;
// navigating to a page (a cross-link, the other window) opens its
// topic, so the list never greets the operator fully shut.
var DOC_GROUPS = [
  { id: "topic-start", title: "Getting started", pages: ["getting-started"] },
  { id: "topic-talking", title: "Talking to Navi", pages: ["chat-cli", "working-day", "rowsown", "voice"] },
  { id: "topic-chips", title: "Chips", pages: ["chips-guide", "navi-functions", "studio-editor", "chips-publishing", "chipdeck"] },
  { id: "topic-knowledge", title: "Knowledge & RAG", pages: ["rag", "vault", "case-files", "threat-intelligence"] },
  { id: "topic-settings", title: "Settings & updates", pages: ["settings", "dhd", "mesh", "federation", "fleet-answers", "fedichat", "doors", "guardian", "github", "installing", "server-mode", "headless-autostart"] },
  { id: "topic-help", title: "Help", pages: ["troubleshooting", "glossary"] }
];
var docsTopicClosed = {};    // topic id -> true while the operator has it collapsed
var docsPageTopicSeen = "";  // last open page, for topic auto-open on navigation
function docsEnsureTopicOpen() {
  if (docsPageTopicSeen === docsPage) return;
  docsPageTopicSeen = docsPage;
  DOC_GROUPS.forEach(function (g) { if (g.pages.indexOf(docsPage) !== -1) delete docsTopicClosed[g.id]; });
}
// Topic dropdowns: flip the state and the DOM in place — no
// render, so the grid-rows glide actually animates instead of
// the rebuilt list snapping to its final shape. Shared by the
// Docs view's wiring and the popped window's own wiring.
function wireDocTopics(rootEl) {
  rootEl.querySelectorAll("[data-doctopic]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-doctopic");
    var open = !!docsTopicClosed[id];
    if (open) delete docsTopicClosed[id]; else docsTopicClosed[id] = true;
    var box = rootEl.querySelector("[data-doctopic-pages='" + id + "']");
    if (box) box.classList.toggle("closed", !open);
    b.setAttribute("aria-expanded", open ? "true" : "false");
    var title = b.querySelector("span") ? b.querySelector("span").textContent : "topic";
    b.setAttribute("aria-label", (open ? "Collapse" : "Expand") + " the " + title + " topic");
  }; });
}
// The menu's scroll position survives re-renders (issue #119):
// captured from the live menu before any rebuild of the Docs
// view or the popped window, restored after — and the active
// page is scrolled into view when a navigation leaves it
// outside the menu's visible stretch (instantly under reduced
// motion or Potato, a gentle glide otherwise).
var docsNavScrollTop = 0;
function docsCaptureNav() {
  var n = mainEl.querySelector(".docs-wiki-nav");
  if (n) docsNavScrollTop = n.scrollTop;
}
function docsRestoreNav() {
  var n = mainEl.querySelector(".docs-wiki-nav");
  if (!n) return;
  n.scrollTop = docsNavScrollTop;
  var act = n.querySelector("button.act[data-docpage]");
  if (!act) return;
  var nr = n.getBoundingClientRect(), ar = act.getBoundingClientRect();
  if (ar.top < nr.top || ar.bottom > nr.bottom) {
    var calm = CONFIG.motion === "potato" || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    act.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }
}
function docsWikiHtml() {
  docsEnsureTopicOpen();
  var dp = DOC_PAGES.filter(function (x) { return x.id === docsPage; })[0] || DOC_PAGES[0];
  var nav = DOC_GROUPS.map(function (g, gi) {
    var open = !docsTopicClosed[g.id];
    var items = g.pages.map(function (pid) {
      var x = DOC_PAGES.filter(function (y) { return y.id === pid; })[0];
      if (!x) return "";
      return "<li><button class='" + (x.id === dp.id ? "act" : "ghost") + "' style='width:100%;text-align:left' data-docpage='" + x.id + "' aria-label='Open the " + esc(x.title) + " documentation page'" + (x.id === dp.id ? " aria-current='page'" : "") + ">" + esc(x.title) + "</button></li>";
    }).join("");
    return "<div style='" + (gi === 0 ? "" : "margin-top:12px") + "'><button type='button' class='doc-topic-head' data-doctopic='" + g.id + "' aria-expanded='" + (open ? "true" : "false") + "' aria-label='" + (open ? "Collapse" : "Expand") + " the " + esc(g.title) + " topic'><span>" + esc(g.title) + "</span><span class='doc-chev' aria-hidden='true'>▾</span></button>"
      + "<div class='doc-topic-pages" + (open ? "" : " closed") + "' data-doctopic-pages='" + g.id + "'><div class='doc-topic-inner'><ul style='list-style:none;margin:4px 0 0;padding:0;display:flex;flex-direction:column;gap:4px'>" + items + "</ul></div></div></div>";
  }).join("");
  // The phone page picker (build .66): one grouped select naming
  // every page under its topic — rendered always, shown only at
  // phone widths, where the topic list beside it hides (the CSS
  // owns both halves). Its value is the open page; choosing one
  // navigates exactly like the list's buttons do.
  var picker = "<select id='docs-picker' class='docs-picker' aria-label='Choose a documentation page'>" + DOC_GROUPS.map(function (g) {
    return "<optgroup label='" + esc(g.title) + "'>" + g.pages.map(function (pid) {
      var x = DOC_PAGES.filter(function (y) { return y.id === pid; })[0];
      return x ? "<option value='" + x.id + "'" + (x.id === dp.id ? " selected" : "") + ">" + esc(x.title) + "</option>" : "";
    }).join("") + "</optgroup>";
  }).join("") + "</select>";
  return picker + "<div class='docs-panes'><nav class='docs-wiki-nav' aria-label='Documentation pages'>" + nav + "</nav>"
    + "<div class='docs-wiki-body'>" + dp.html
    + "<p style='color:var(--dim)'>See also: " + dp.related.map(function (r) { return "<button class='ghost' data-docpage='" + r + "' aria-label='Open the " + esc(docsPageTitle(r)) + " documentation page'>" + esc(docsPageTitle(r)) + "</button>"; }).join(" ") + "</p></div></div>";
}
function docsPoppedOut() { return docsShellOut || !!(docsPopWin && !docsPopWin.closed); }
function popOutDocs() {
  try { localStorage.setItem("navi.docs.page", docsPage); } catch (e) {}
  docsPopBlocked = false;
  if (docsInShell()) {
    // The shell's webview will not honor window.open — ask the
    // shell for its own second window instead. That window is a
    // real window: separate, movable, closable on its own.
    if (docsShellOut) { docsTauriInvoke("open_docs_window").catch(function (e) { docsNoteInvokeError(e); }); return; }
    docsShellOut = true;
    docsTauriInvoke("open_docs_window").then(function () { docsShellOut = true; }).catch(function (e) { docsShellOut = false; docsPopBlocked = true; docsNoteInvokeError(e); render(); });
    return;
  }
  if (docsPopWin && !docsPopWin.closed) { docsPopWin.focus(); return; }
  docsPopWin = window.open(docsPopUrl(), "navi-docs", "width=900,height=1020,popup=1");
  if (!docsPopWin) { docsPopBlocked = true; return; }
  docsPopWin.focus();
}
// Pop back in (main window side): close the popped window — the
// shell's own window through the shell, a browser window through
// its handle — take back the page it was left on, and let the
// Docs view show the wiki again.
function dockDocs() {
  if (docsShellOut && docsInShell()) docsTauriInvoke("close_docs_window").catch(function (e) { docsNoteInvokeError(e); });
  docsShellOut = false;
  if (docsPopWin && !docsPopWin.closed) docsPopWin.close();
  docsPopWin = null;
  docsPopBlocked = false;
  try { var p = localStorage.getItem("navi.docs.page"); if (p) docsPage = p; } catch (e) {}
  render();
}
// The Docs view's wiki block: its home, with its way out — and,
// while the docs are out, its placeholder and way back. When a
// pop-out was refused outright, a plain note under the wiki says
// so and carries a direct link that opens the documentation in a
// new window on the operator's own click.
function docsHomeHtml() {
  var h = "<div class='docs-frame'><div style='display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap'><p style='color:var(--dim);max-width:640px;margin:0'>One page per topic, written plainly — short steps, in order. This view is the wiki's home: pop it out of here when you want it beside your work, and pop it back in when you're done.</p>";
  if (docsPoppedOut()) {
    h += "</div><div class='card' style='margin-top:10px'><span style='color:var(--dim)'>The documentation is popped out in its own window, open at <b>" + esc(docsPageTitle(docsPage)) + "</b> — read it side-by-side with the chat or the editor.</span><br><button class='ghost' id='docs-pop-in' style='margin-top:6px' aria-label='Pop the documentation back into the Docs view'>⇙ Pop back in</button></div>";
  } else {
    h += "<button class='ghost' id='docs-pop-out' aria-label='Pop the documentation out of the Docs view into its own window'>⧉ Pop out</button></div>"
      + docsWikiHtml();
    if (docsPopBlocked) {
      h += "<div class='card docs-blocked' style='margin-top:10px;border-color:var(--am);color:var(--am)'>The pop-out was blocked — the documentation did not open anywhere." + (docsInvokeError ? " The shell's answer: " + esc(docsInvokeError) + "." : "") + " <a class='ghost' style='border-color:var(--am);color:var(--am)' href='" + esc(docsPopUrl()) + "' target='_blank' rel='noopener' aria-label='Open the documentation in a new window'>Open the documentation in a new window</a> — the same wiki, in a window of its own. Stand-in until this is fixed: open the Apex Web UI (http://localhost:8675) in your browser — links work there.</div>";
    }
  }
  return h + "</div>";
}
// The popped window itself: no nav, no status column — the wiki,
// a header, and the way back. Pop back in leaves the page in
// localStorage for the main window and asks it to dock, then
// closes; if the host refuses the close, the note says the rest.
function renderDocsPop() {
  docsCaptureNav();
  var pbar = document.getElementById("presence-bar");
  if (pbar) pbar.style.display = "none";
  if (navEl) navEl.style.display = "none";
  if (statusEl) statusEl.style.display = "none";
  if (toggleBtn) toggleBtn.style.display = "none";
  if (appEl) appEl.style.display = "block";
  document.title = "Apex — Documentation";
  mainEl.classList.remove("chat-view");
  mainEl.classList.add("docs-pop");
  mainEl.style.height = "";
  mainEl.innerHTML = "<div style='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap'><h3 style='margin:0'>Documentation</h3><button class='ghost' id='docs-pop-back' aria-label='Pop the documentation back into the Docs view'>⇙ Pop back in</button></div>"
    + "<p id='docs-pop-note' style='color:var(--dim);font-size:12px'>Popped out of the Docs view — the Docs view in the main window is holding your place.</p>"
    + "<div class='docs-frame'>" + docsWikiHtml() + "</div>";
  docsRestoreNav();
  mainEl.querySelectorAll("[data-docpage]").forEach(function (b) { b.onclick = function () { docsPage = b.getAttribute("data-docpage") || "getting-started"; try { localStorage.setItem("navi.docs.page", docsPage); } catch (e) {} renderDocsPop(); }; });
  wireDocTopics(mainEl);
  var popPicker = document.getElementById("docs-picker");
  if (popPicker) popPicker.onchange = function () { docsPage = popPicker.value || "getting-started"; try { localStorage.setItem("navi.docs.page", docsPage); } catch (e) {} renderDocsPop(); };
  var back = document.getElementById("docs-pop-back");
  if (back) back.onclick = function () {
    try { localStorage.setItem("navi.docs.page", docsPage); localStorage.setItem("navi.docs.dock", String(Date.now())); } catch (e) {}
    // In the shell, this window is the shell's own — ask it to
    // close this window; window.close() alone is refused there.
    var closeErr = "";
    if (docsInShell()) docsTauriInvoke("close_docs_window").catch(function (e) { closeErr = docsNoteInvokeError(e); });
    window.close();
    setTimeout(function () { var n = document.getElementById("docs-pop-note"); if (n) n.textContent = closeErr ? "The shell would not close this window — its answer: " + closeErr + " You can close it yourself; the Docs view in the main window is holding your place." : "Back in the Docs view in the main window — you can close this window now."; }, 400);
  };
}
// Cross-window manners: follow the page the other window is on,
// and dock when the popped window asks.
window.addEventListener("storage", function (e) {
  if (DOCS_POP) return;
  if (e.key === "navi.docs.page" && e.newValue) {
    docsPage = e.newValue;
    if (view === "Docs") render();
  } else if (e.key === "navi.docs.dock") {
    docsDockSeen = e.newValue || "";
    dockDocs();
  }
});
// Storage events do not reliably cross between the shell's two
// webview windows, so the main window also polls: a dock request
// left in localStorage is honored within the second, and a shell
// docs window the operator closed on its own docks the wiki here.
setInterval(function () {
  if (DOCS_POP) return;
  try {
    var dockReq = localStorage.getItem("navi.docs.dock") || "";
    if (dockReq && dockReq !== docsDockSeen) {
      docsDockSeen = dockReq;
      if (docsPoppedOut()) { dockDocs(); return; }
    }
  } catch (e) {}
  if (docsShellOut && docsInShell()) {
    docsTauriInvoke("docs_window_open").then(function (open) {
      if (!open && docsShellOut) {
        docsShellOut = false;
        try { var p = localStorage.getItem("navi.docs.page"); if (p) docsPage = p; } catch (e) {}
        if (view === "Docs") render();
      }
    }).catch(function (e) { docsNoteInvokeError(e); });
  }
}, 800);
