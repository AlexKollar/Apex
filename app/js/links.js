"use strict";
// links.js: Runs at load: link routing, file downloads from chat, and the page-wide link handler.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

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
      if (docsShellOut) { docsTauriInvoke("open_docs_window").catch(function () {}); return; }
      docsShellOut = true;
      docsTauriInvoke("open_docs_window").then(function () { docsShellOut = true; }).catch(function () { docsShellOut = false; docsPopBlocked = true; render(); naviToast("The documentation window could not be opened — the shell did not answer. Use the direct link in the Docs view instead. The address is: " + url.href + " Stand-in until this is fixed: open the Apex Web UI (http://localhost:8675) in your browser — links work there."); });
    } else {
      window.open(url.href, "_blank");
    }
    return;
  }
  // Another site entirely: the app itself never navigates away.
  // Inside the shell the link opens in the real browser through
  // openExternal; in a browser an anchor already aimed at a new
  // tab keeps its default, and any other anchor gets a new tab
  // rather than replacing the dashboard.
  if (docsInShell()) { e.preventDefault(); openExternal(url.href); return; }
  if (el.getAttribute("target") === "_blank") return;
  e.preventDefault();
  window.open(url.href, "_blank", "noopener");
});
