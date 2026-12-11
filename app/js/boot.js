"use strict";
// boot.js: Link routing, saving downloads in the shell, and startup.

// Link routing (build .48, issue #10): plain anchors did nothing
// inside the standalone shell — WebKitGTK drops target=_blank and
// plain navigation out of the webview without a word, so every link
// on the page (card links, the Updater's release-notes link, the
// GitHub device sign-in link, links inside her markdown replies)
// died on the click while the same page in a browser opened them
// all. One delegated handler, installed once here at startup,
// routes each anchor click by where its href points. Left alone,
// with their default behavior standing: non-left-button clicks,
// clicks with ctrl/meta/shift/alt held, empty or javascript:
// hrefs, pure in-page #fragment hrefs, and same-origin addresses
// that are not the docs pop-out form. Download anchors keep their
// native behavior in a browser — but inside the shell the webview
// cannot save a file at all, so there a download click (a download
// attribute, a blob: address, or one of the bridge's file/export
// addresses) runs the save flow below instead: the dashboard
// fetches the bytes itself and the bridge writes them into the
// operator's Downloads folder, saying where they landed.
function naviFileEndpoint(href) {
  try {
    var u = new URL(href, location.href);
    if (u.origin !== location.origin) return false;
    return u.pathname === "/api/chips/file" || u.pathname === "/api/chips/export-file" || u.pathname === "/api/rag/export-file";
  } catch (e) { return false; }
}
function naviDownloadName(href, attrName) {
  if (attrName) return attrName;
  try {
    var u = new URL(href, location.href);
    var n = u.searchParams.get("name");
    if (n) return n;
    var seg = u.pathname.split("/").filter(function (s) { return !!s; });
    if (seg.length) return decodeURIComponent(seg[seg.length - 1]);
  } catch (e) {}
  return "navi-download";
}
function naviB64(buf) {
  var bytes = new Uint8Array(buf);
  var out = "";
  var CHUNK = 32768;
  for (var i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
  }
  return btoa(out);
}
function naviDownloadNote(text) {
  if (view === "RAG") ragMsg = text; else chipMsg = text;
  render();
}
function saveShellDownload(href, attrName) {
  var name = naviDownloadName(href, attrName);
  naviDownloadNote("Saving " + name + " to the Downloads folder…");
  // Issue #10's standing rule covers downloads too: a failed
  // save in the desktop app ends at the warning toast — the
  // target address plus the Web UI stand-in — alongside the
  // in-view note that names the reason.
  var absHref = href;
  try { absHref = new URL(href, location.href).href; } catch (e) {}
  var fail = function (reason) {
    naviDownloadNote("That download could not be saved: " + reason);
    naviToast("That download could not be opened — the desktop app could not save it (" + reason + "). The address is: " + absHref + " Stand-in until this is fixed: open the Apex Web UI (http://localhost:8675) in your browser — links work there.");
  };
  fetch(href).then(function (r) {
    if (!r.ok) throw new Error("the bridge answered " + r.status);
    return r.arrayBuffer();
  }).then(function (buf) {
    return fetch("/api/downloads/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename: name, dataBase64: naviB64(buf) }) });
  }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) naviDownloadNote("Saved " + name + " — " + (j.path || "in the Downloads folder") + ".");
    else fail((j && j.error) || "the bridge did not answer.");
  }).catch(function (err) {
    fail(err && err.message ? err.message : "the fetch failed.");
  });
}
document.addEventListener("click", function (e) {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  var el = e.target;
  while (el && el.nodeType === 1 && String(el.tagName).toUpperCase() !== "A") el = el.parentNode;
  if (!el || el.nodeType !== 1 || String(el.tagName).toUpperCase() !== "A") return;
  var href = el.getAttribute("href") || "";
  if (docsInShell() && href && (el.hasAttribute("download") || href.toLowerCase().indexOf("blob:") === 0 || naviFileEndpoint(href))) {
    e.preventDefault();
    saveShellDownload(href, el.getAttribute("download") || "");
    return;
  }
  if (el.hasAttribute("download")) return;
  if (!href || href.toLowerCase().indexOf("javascript:") === 0) return;
  var url;
  try { url = new URL(href, location.href); } catch (err) { return; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  var popdocs = url.hash.indexOf("popdocs") !== -1 || url.search.indexOf("popdocs") !== -1;
  if (url.origin === location.origin) {
    if (!popdocs) return;
    // The docs pop-out form: inside the shell, run the same
    // open_docs_window flow the Docs view's own pop-out button
    // uses; in a browser, open the address in its own window.
    e.preventDefault();
    if (docsInShell()) {
      if (docsShellOut) { docsTauriInvoke("open_docs_window").catch(function (e) { docsNoteInvokeError(e); }); return; }
      docsShellOut = true;
      docsTauriInvoke("open_docs_window").then(function () { docsShellOut = true; }).catch(function (e) { docsShellOut = false; docsPopBlocked = true; render(); var why = docsNoteInvokeError(e); naviToast("The documentation window could not be opened — " + (why ? "the shell refused: " + why : "the shell did not answer") + ". Use the direct link in the Docs view instead. The address is: " + url.href + " Stand-in until this is fixed: open the Apex Web UI (http://localhost:8675) in your browser — links work there."); });
    } else {
      window.open(url.href, "_blank");
    }
    return;
  }
  // Another site entirely: the app itself never navigates
  // away, and (v0.9.3e) the open is a breakout — the
  // bridge's browser act, in every seat, never the window's
  // or the shell's discretion. (breakoutUrl is the test this
  // branch embodies; same-origin addresses returned above.)
  e.preventDefault();
  openExternal(url.href);
  return;
});
// In live mode, pick up persona edits made directly to the config
// files since the app last ran — and start the chip catalog search
// in the background, so the Navi User Repo list has auto-populated by
// the time the Chips screen is opened.
if (CONFIG.backend === "live") {
  // v0.9.2e: status acquisition starts NOW, driven by its
  // own bounded-backoff loop — not by whichever render the
  // persona fetch happens to trigger (Defect 2's latch).
  bootStatusKick();
  loadChipCatalog();
  hydrateChatsFromServer();
  noteSeat();
  // One real update check per session, shortly after load, so the
  // status column's UPDATER element can light up on its own when a
  // newer release exists — the operator never has to go looking.
  checkForUpdates();
  // And pick up the last apply's record: if this page load is the
  // relaunched app after a one-click update, the panel's first
  // paint already carries its "Updated vX → vY" confirmation (or
  // the failure and its fallback).
  fetchUpdateResult(false);
  fetch("/api/persona").then(function (r) { return r.json(); }).then(function (j) {
    if (j.soul) CONFIG.soul = j.soul;
    if (j.memory) CONFIG.memory = j.memory;
  }).catch(function () {}).then(function () { render(); });
} else {
  render();
}
