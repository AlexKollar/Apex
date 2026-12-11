"use strict";
// wire.js: wire(): every view's event handlers, bound after each render.

function wire() {
  wireNotifications();
  wireDay();
  // v0.9.2e: the render fallback's way back (see render()'s
  // fault isolation) — the button exists only on a fallback
  // pane.
  var vfb = document.getElementById("view-fallback-back");
  if (vfb) vfb.onclick = function () { goView(lastGoodView || "Chat"); };
  mainEl.querySelectorAll("[data-docpage]").forEach(function (b) { b.onclick = function () { docsPage = b.getAttribute("data-docpage") || "getting-started"; try { localStorage.setItem("navi.docs.page", docsPage); } catch (e) {} if (view !== "Docs") view = "Docs"; render(); }; });
  wireDocTopics(mainEl);
  var docsPicker = document.getElementById("docs-picker");
  if (docsPicker) docsPicker.onchange = function () { docsPage = docsPicker.value || "getting-started"; try { localStorage.setItem("navi.docs.page", docsPage); } catch (e) {} if (view !== "Docs") view = "Docs"; render(); };
  var docsOut = document.getElementById("docs-pop-out");
  if (docsOut) docsOut.onclick = function () { popOutDocs(); render(); };
  var docsIn = document.getElementById("docs-pop-in");
  if (docsIn) docsIn.onclick = function () { dockDocs(); };
  if (view === "Chat") {
    // Case intake receipts (v0.4.5e, #241): the "Open the case
    // chat" button on a born case's receipt walks the same
    // jump the case page uses (jumpToCaseChat) and lands the
    // operator in the bound chat. If the bridge door somehow
    // refuses, a record already in the local store still
    // lands — the button is rigged to open, never decorative.
    mainEl.querySelectorAll("[data-caseintake-open]").forEach(function (b) { b.onclick = function () {
      var slug = b.getAttribute("data-caseintake-slug") || "";
      var cid = b.getAttribute("data-caseintake-open") || "";
      var land = function () {
        var c = chats.filter(function (x) { return String(x.id) === String(cid); })[0];
        if (c) { activeChatId = c.id; messages = c.messages; persist(); landOnChat(); return true; }
        return false;
      };
      if (slug) jumpToCaseChat(slug, function () { if (!land()) hydrateChatsFromServer(); });
      else land();
    }; });
    // Memory receipts (build .81, #72): Undo and proposal
    // decisions act on the receipt object stored on the message,
    // then persist and re-render so the store, the receipt, and
    // the Settings memory files all agree.
    mainEl.querySelectorAll("[data-memundo]").forEach(function (b) { b.onclick = function () { var parts = (b.getAttribute("data-memundo") || "").split(":"); var mm = messages[Number(parts[0])]; var rc = mm && mm.memoryReceipts && mm.memoryReceipts[Number(parts[1])]; if (rc && undoMemoryReceipt(rc)) { persist(); render(); } }; });
    mainEl.querySelectorAll("[data-memsave]").forEach(function (b) { b.onclick = function () { var parts = (b.getAttribute("data-memsave") || "").split(":"); var mm = messages[Number(parts[0])]; var rc = mm && mm.memoryReceipts && mm.memoryReceipts[Number(parts[1])]; if (rc) { resolveMemoryProposal(rc, true); persist(); render(); } }; });
    mainEl.querySelectorAll("[data-memdismiss]").forEach(function (b) { b.onclick = function () { var parts = (b.getAttribute("data-memdismiss") || "").split(":"); var mm = messages[Number(parts[0])]; var rc = mm && mm.memoryReceipts && mm.memoryReceipts[Number(parts[1])]; if (rc) { resolveMemoryProposal(rc, false); persist(); render(); } }; });
    // File into this case (v0.5.2e, #261): the deterministic
    // door on Navi's replies in a case chat. The bridge files
    // the exact reply and appends its own receipt message to
    // the stored chat — on success the room rehydrates and the
    // receipt is simply there; on failure the refusal is named
    // in the room, never swallowed.
    mainEl.querySelectorAll("[data-file-reply]").forEach(function (b) { b.onclick = function () {
      var mm = messages[Number(b.getAttribute("data-file-reply"))];
      if (!mm || !mm.text) return;
      b.disabled = true;
      casePost("/api/cases/file-reply", { chatId: activeChatId, text: mm.text, part: b.getAttribute("data-file-part") || undefined }, function (j) {
        if (j && j.ok) {
          hydrateChatsFromServer();
        } else {
          b.disabled = false;
          messages.push({ who: "NAVI", ts: Date.now(), text: "That filing did not land — " + ((j && j.error) || "the bridge could not file it.") + " Nothing was written to the case.", exec: null });
          persist(); render();
        }
      });
    }; });
    // Start a case from this (v0.5.14e, #289): the
    // deterministic door on Navi's replies in a chat that is
    // not a case room. The bridge composes the case from the
    // exact reply and appends its own receipt message to the
    // stored chat — on success the room rehydrates and the
    // receipt is simply there; on failure the refusal is
    // named in the room, never swallowed.
    mainEl.querySelectorAll("[data-start-case]").forEach(function (b) { b.onclick = function () {
      var mm = messages[Number(b.getAttribute("data-start-case"))];
      if (!mm || !mm.text) return;
      b.disabled = true;
      casePost("/api/cases/start-from-reply", { chatId: activeChatId, text: mm.text, part: b.getAttribute("data-start-part") || undefined }, function (j) {
        if (j && j.ok) {
          hydrateChatsFromServer();
        } else {
          b.disabled = false;
          messages.push({ who: "NAVI", ts: Date.now(), text: "That case did not start \u2014 " + ((j && j.error) || "the bridge could not start it.") + " Nothing was created.", exec: null });
          persist(); render();
        }
      });
    }; });
    // Make a musing from this (v0.7.3e, #404): the
    // deterministic door on her replies while Row's Own is
    // on. The bridge expands the exact reply, posts it to
    // her page and appends its own receipt to the stored
    // chat — on success the room rehydrates and the receipt
    // is simply there; on failure the refusal is named in
    // the room and nothing posts.
    mainEl.querySelectorAll("[data-musing-from]").forEach(function (b) { b.onclick = function () {
      var mm = messages[Number(b.getAttribute("data-musing-from"))];
      if (!mm || !mm.text) return;
      b.disabled = true;
      casePost("/api/rowsown/musing-from-reply", { chatId: activeChatId, text: mm.text }, function (j) {
        if (j && j.ok) {
          hydrateChatsFromServer();
        } else {
          b.disabled = false;
          messages.push({ who: "NAVI", ts: Date.now(), text: "That musing did not post \u2014 " + ((j && j.error) || "the bridge could not post it.") + " Nothing went to her page.", exec: null });
          persist(); render();
        }
      });
    }; });
    // Reference shelf removal (v0.5.10e, #283): shelf-local —
    // the bridge drops the ref from this case's shelf only,
    // and the room rehydrates with the shelf as it now stands.
    // Reference shelf collapse (v0.6.7e, #333): the header
    // is the toggle — per-case view state, re-rendered in
    // place; the shelf's contents are untouched by folding.
    mainEl.querySelectorAll("[data-shelf-toggle]").forEach(function (b) { b.onclick = function () {
      shelfToggle(b.getAttribute("data-shelf-toggle"));
    }; });
    mainEl.querySelectorAll("[data-shelf-remove]").forEach(function (b) { b.onclick = function () {
      b.disabled = true;
      casePost("/api/cases/shelf", { case: b.getAttribute("data-shelf-case"), act: "remove", ref: b.getAttribute("data-shelf-remove") }, function (j) {
        if (j && j.ok) hydrateChatsFromServer();
        else { b.disabled = false; }
      });
    }; });
    mainEl.querySelectorAll("[data-memsg]").forEach(function (b) { b.onclick = function () {
      var mm = messages[Number(b.getAttribute("data-memsg"))];
      if (!mm || !mm.text) return;
      var fact = jsNormalizeFact(String(mm.text).replace(/^>\s+/, ""));
      if (!fact) return;
      if (jsMemorySecret(fact)) {
        messages.push({ who: "NAVI", ts: Date.now(), text: "I didn't save that one — it looks like a secret, and secrets never go into my memory, whichever door they knock on.", exec: null, memoryReceipts: [{ kind: "refused", text: "", replacedText: null, origin: "trigger", undone: false, proposalId: null }] });
      } else {
        var rc2 = applyMemorySave({ text: fact, origin: "trigger" });
        messages.push({ who: "NAVI", ts: Date.now(), text: rc2.kind === "corrected" ? "Saved from your message — and it corrects what I had, so the old line was replaced, not duplicated. The receipt shows both." : rc2.kind === "already" ? "That one's already in my memory, word for word — the receipt below is the entry as it stands." : "Saved from your message — the receipt below is exactly what I wrote down.", exec: null, memoryReceipts: [rc2] });
      }
      persist(); render();
    }; });
    var input = document.getElementById("chat-in");
    attachAutocomplete(input, { rich: true, hintEl: document.getElementById("chat-hint"), history: chatCliHistory });
    // While a call is live, the composer talks to the call —
    // the same routing the Voice panel's own input uses.
    var route = function (t) { if (!t) return; chatFocusWanted = true; if (call) callNaviTurn(t); else sendChat(t); };
    // Build 6 (#223): a submitted line leaves the composer. The
    // CLI/session path never re-renders the composer, so the
    // fired line simply sat in the bar after Enter — looking
    // unsent and one stray Enter away from firing twice. The
    // clear happens here, at the one funnel every Enter-submit
    // passes through, so the session path and the Navi path
    // clear identically; the input event re-arms the
    // autocomplete layer on the empty bar. (When the completion
    // dropdown is open, Enter accepts a completion instead —
    // that path returns above and clears nothing.)
    var send = function () { if (input.dataset.acOpen === "1") return; var t = input.value.trim(); if (!t) return; input.value = ""; try { input.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {} route(t); };
    // No Send button (build .49): Enter sends, exactly as it always
    // could — the button was a second way to do the same thing.
    input.onkeydown = function (e) { if (e.key === "Enter") send(); };
    // New case from chat (v0.4.5e, #241): the case door is
    // the Chat tools list's New case row now (v0.6.21e,
    // #367 — toolsAct calls openNewCaseForm directly); what
    // stands here is the form's own controls.
    mainEl.querySelectorAll("[data-nc-cancel]").forEach(function (b) { b.onclick = function () { newCaseState = null; render(); }; });
    var ncShade = document.getElementById("nc-shade");
    if (ncShade) ncShade.onclick = function () { newCaseState = null; render(); };
    var ncSubmit = document.getElementById("nc-submit");
    if (ncSubmit) ncSubmit.onclick = function () { submitNewCaseForm(); };
    // Attach (v0.6.21e, #367): the bar's Attach button is
    // retired into the Chat tools list — the list's row
    // opens this very input, and the input's change handler
    // is the whole of the machinery, as it always was.
    var fileIn = document.getElementById("chat-file");
    if (fileIn) {
      fileIn.onchange = function () {
        var f = fileIn.files && fileIn.files[0];
        if (!f) return;
        var isImage = (f.type || "").indexOf("image/") === 0;
        if (isImage) {
          if (f.size > 1500000) { naviToast("That image is too large to store in the chat (over ~1.5 MB). Pick a smaller one."); return; }
          var rd = new FileReader();
          rd.onload = function () { pendingUpload = { name: f.name, kind: "image", size: f.size, dataUrl: String(rd.result || "") }; render(); };
          rd.onerror = function () { naviToast("That image could not be read — nothing was attached."); };
          rd.readAsDataURL(f);
        } else {
          var rt = new FileReader();
          rt.onload = function () { pendingUpload = { name: f.name, kind: "text", size: f.size, text: String(rt.result || "") }; render(); };
          rt.onerror = function () { naviToast("That file could not be read — nothing was attached."); };
          rt.readAsText(f);
        }
      };
    }
    var upClear = document.getElementById("chat-upload-clear");
    if (upClear) upClear.onclick = function () { pendingUpload = null; render(); };
    if (CONFIG.backend === "live" && !wfData && !naviThinking) {
      fetch("/api/workflows").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) { wfData = j; if (view === "Chat") render(); }).catch(function () {});
    }
    mainEl.querySelectorAll("details[data-fold]").forEach(function (d) { d.addEventListener("toggle", function () { chatFoldState[d.getAttribute("data-fold")] = d.open; }); });
    var routePillEl = document.getElementById("chat-route-pill");
    if (routePillEl) routePillEl.onclick = function () { cycleChatRoute(); };
    if (CONFIG.backend === "live" && String(chatRouteChatId) !== String(activeChatId)) refreshChatRoute();
    // The bar's Call button is retired into the Chat tools
    // list too (v0.6.21e, #367): the list's Call row runs
    // the identical start path in toolsAct — block reason,
    // warm-up, startCall — and no button stands here.
    // Chat tools (v0.4.7e, #246, as amended): the burger at the
    // end of the composer row toggles the tools list; the shade
    // dismisses it; Esc dismisses it; and a re-render that lands
    // while the list is open repaints its rows from the live DOM.
    var toolsBtn = document.getElementById("chat-tools");
    if (toolsBtn) toolsBtn.onclick = function () { if (chatToolsOpen) closeChatTools(); else openChatTools(); };
    // The Spellbook (v0.7.10e, #430): the composer-row
    // button beside #chat-tools opens the same popup the
    // tools list's Spellbook row opens.
    var spellBtn = document.getElementById("chat-spellbook");
    if (spellBtn) spellBtn.onclick = function () { openSpellbook(); };
    wireSpellbook();
    var toolsShade = document.getElementById("tools-shade");
    if (toolsShade) toolsShade.onclick = function () { closeChatTools(); };
    ensureToolsEsc();
    if (chatToolsOpen) paintToolsMenu();
    var chatEndBtn = document.getElementById("call-end");
    if (chatEndBtn) chatEndBtn.onclick = function () { endCall(); };
    var chatPttBtn = document.getElementById("call-ptt");
    if (chatPttBtn) chatPttBtn.onclick = function () { pttToggle("call"); };
  } else if (view === "Chips") {
    mainEl.querySelectorAll("[data-chip]").forEach(function (b) { b.onclick = function () { var c = CHIP_DEFS.filter(function (x) { return x.id === b.getAttribute("data-chip"); })[0]; var pre = document.getElementById("chip-" + c.id); pre.style.display = "block"; if (CONFIG.backend === "mock") { pre.textContent = c.output; return; } pre.textContent = "Running " + c.name + " on the bridge…"; fetch("/api/chips/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: c.id }) }).then(function (r) { return r.json(); }).then(function (j) { pre.textContent = j.ok ? j.output : (j.error || "The chip could not be run."); }).catch(function () { pre.textContent = "The bridge could not be reached."; }); }; });
    mainEl.querySelectorAll("[data-lchip]").forEach(function (b) { b.onclick = function () { var id = b.getAttribute("data-lchip"); var pre = document.getElementById("lchip-" + id); if (!pre) return; pre.style.display = "block"; pre.textContent = "Running on the bridge…"; fetch("/api/chips/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: id }) }).then(function (r) { return r.json(); }).then(function (j) { pre.textContent = j.ok ? j.output : (j.error || "The chip could not be run."); }).catch(function () { pre.textContent = "The bridge could not be reached."; }); }; });
    mainEl.querySelectorAll("[data-ctab]").forEach(function (b) { b.onclick = function () { chipsTab = b.getAttribute("data-ctab"); chipMsg = ""; render(); }; });
    if (CONFIG.backend === "live" && chipsTab === "management") {
      var rf = document.getElementById("cat-refresh");
      if (rf) rf.onclick = loadChipCatalog;
      if (!chipCatalog && !chipCatalogBusy) loadChipCatalog();
      var chipPost = function (path, full, done) {
        fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ full_name: full }) })
          .then(function (r) { return r.json(); })
          .then(function (j) { done(j); chipCatalog = null; wfData = null; if (view === "Chips") render(); })
          .catch(function () { chipMsg = "The bridge could not be reached."; render(); });
      };
      // Edit in Studio, from a chip's Local Chips card (the
      // catalog cards are discovery-only since issue #21): load
      // the chip through the Studio's own single path, then land
      // on the Studio tab with it open. A failed read stays on
      // this tab and says why in the view's message line — never
      // a silent nothing. The data-cupdate / data-cdelete
      // bindings inside bindNurCards below query the whole view,
      // so they bind the Local Chips cards' new Update and
      // Delete buttons too — one binding set, both card kinds.
      var openChipInStudio = function (file) {
        loadChipIntoStudio(file, function () { chipsTab = "studio"; chipMsg = ""; }, function (msg) { chipMsg = msg; });
      };
      // The catalog cards' buttons, bound through one helper so
      // the Community search can rebind after re-rendering just
      // the list (typing must not lose the input's focus to a
      // full render).
      var bindNurCards = function () {
        // Flip on a card click — but never when the click lands
        // on a button, a link, or the README scroll area (those
        // do their own thing); the README/Front buttons flip on
        // purpose.
        mainEl.querySelectorAll("[data-flipcard]").forEach(function (card) {
          card.onclick = function (ev) {
            var t = ev.target;
            var flipBtn = t.closest ? t.closest("[data-flipbtn]") : null;
            if (!flipBtn && t.closest && t.closest("button, a, .flip-scroll")) return;
            card.classList.toggle("flipped");
            if (card.classList.contains("flipped")) loadNurReadme(card.getAttribute("data-flipcard"));
          };
        });
        mainEl.querySelectorAll("[data-cinstall]").forEach(function (b) { b.onclick = function () { var full = b.getAttribute("data-cinstall"); chipMsg = "Downloading " + full + " into the chips folder…"; render(); chipPost("/api/chips/install", full, function (j) { chipMsg = j.ok ? "Installed " + full + " — its chip is in the chips folder, on the pill row, and /chip runs it." : (j.error || "Install failed."); }); }; });
        mainEl.querySelectorAll("[data-cupdate]").forEach(function (b) { b.onclick = function () { var full = b.getAttribute("data-cupdate"); chipPost("/api/chips/update", full, function (j) { chipMsg = !j.ok ? (j.error || "Update check failed.") : (j.updated ? "Updated " + full + " to the latest on GitHub." : full + " is already up to date."); }); }; });
        mainEl.querySelectorAll("[data-cdelete]").forEach(function (b) { b.onclick = function () { var full = b.getAttribute("data-cdelete"); var lc = wfData && wfData.chips ? wfData.chips.filter(function (x) { return x.sourceKey === full || ("local/" + String(x.file || "").replace(/.png$/i, "")) === full; })[0] : null; if (lc && lc.locallyEdited && !window.confirm("This chip has local edits — deleting removes the cartridge and your edits with it. Delete anyway?")) return; chipPost("/api/chips/delete", full, function (j) { chipMsg = j.ok ? "Deleted " + full + " from the installed chips." : (j.error || "Delete failed."); }); }; });
        mainEl.querySelectorAll("[data-cuninstall]").forEach(function (b) { b.onclick = function () { var full = b.getAttribute("data-cuninstall"); var cat = chipCatalog && chipCatalog.chips ? chipCatalog.chips.filter(function (x) { return x.fullName === full; })[0] : null; if (cat && cat.locallyEdited && !window.confirm("This chip has local edits — uninstalling removes the cartridge and your edits with it. Uninstall anyway?")) return; chipPost("/api/chips/delete", full, function (j) { chipMsg = j.ok ? "Uninstalled " + full + " — its cartridge and install record are gone." : (j.error || "Uninstall failed."); }); }; });
        mainEl.querySelectorAll("[data-chipedit]").forEach(function (b) { b.onclick = function () { openChipInStudio(b.getAttribute("data-chipedit")); }; });
      };
      bindNurCards();
      mainEl.querySelectorAll("[data-nurtab]").forEach(function (b) { b.onclick = function () { nurTab = b.getAttribute("data-nurtab"); render(); }; });
      var nurSearchEl = document.getElementById("nur-search");
      if (nurSearchEl) nurSearchEl.oninput = function () {
        nurQuery = nurSearchEl.value;
        var listEl = document.getElementById("nur-list");
        if (listEl) { listEl.innerHTML = nurCardsHtml(); bindNurCards(); }
        var metaEl = document.getElementById("nur-meta");
        if (metaEl) metaEl.textContent = nurMetaText();
        var clrEl = document.getElementById("nur-clear");
        if (clrEl) clrEl.style.display = nurQuery ? "" : "none";
      };
      var nurClearEl = document.getElementById("nur-clear");
      if (nurClearEl) nurClearEl.onclick = function () { nurQuery = ""; render(); };
      mainEl.querySelectorAll("[data-chipexport]").forEach(function (b) { b.onclick = function () {
        var file = b.getAttribute("data-chipexport");
        var stem = String(file || "").replace(/.png$/i, "");
        var verEl = document.getElementById("chipver-" + stem);
        var version = (verEl && verEl.value.trim()) || "0.1.0";
        chipExp[file] = { error: "Building the repo ZIP…" };
        render();
        fetch("/api/chips/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: file, version: version }) })
          .then(function (r) { return r.json(); })
          .then(function (j) { chipExp[file] = j.ok ? { file: j.file, files: j.files || [] } : { error: j.error || "Export failed." }; render(); })
          .catch(function () { chipExp[file] = { error: "The bridge didn't answer." }; render(); });
      }; });
    }
    if (CONFIG.backend === "live" && !wfData) {
      fetch("/api/workflows").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) { wfData = j; if (view === "Chips") render(); }).catch(function () {});
    }
    if (chipsTab === "studio") {
      var ta = document.getElementById("st-code");
      var d = studioDraft;
      var lineH = function () { return studioZoom * 1.55; };
      var charW = function () { return studioZoom * 0.602; };
      var lineIndexOf = function (text, offset) { return text.slice(0, offset).split("\n").length - 1; };
      var offsetOfLine = function (text, idx) { var ls = text.split("\n"); var off = 0; for (var i = 0; i < idx && i < ls.length; i++) off += ls[i].length + 1; return off; };
      var gutterHtml = function (text) {
        var lines = text.split("\n");
        return lines.map(function (ln, i) {
          var btn = "";
          if (studioIsFoldLine(ln)) btn = "<button data-unfold='" + i + "' aria-label='Unfold the block at line " + (i + 1) + "'>▸</button>";
          else if (studioBlockStart(lines, i) > i) btn = "<button data-fold='" + i + "' aria-label='Fold the block at line " + (i + 1) + "'>▾</button>";
          return "<div>" + btn + (i + 1) + "</div>";
        }).join("");
      };
      var rootChecksFail = function () {
        if (!d || d.active !== "root.py") return [];
        var rc = studioRootCode(d);
        var chk = [["imports navi_internal", /^\s*import\s+navi_internal/m.test(rc)], ["declares command", /^\s*command\s*[:=]/m.test(rc)], ["declares use", /^\s*use\s*[:=]/m.test(rc)], ["defines run(arguments)", /^\s*def\s+run\s*\(/m.test(rc)]];
        return chk.filter(function (c) { return !c[1]; }).map(function (c) { return c[0]; });
      };
      var syncEd = function () {
        if (!d || !ta) return;
        d.code = ta.value;
        var pre = document.getElementById("ed-pre");
        if (pre) pre.innerHTML = highlightPy(ta.value) + "\n";
        var gut = document.getElementById("ed-gutter");
        if (gut) gut.innerHTML = gutterHtml(ta.value);
        var mini = document.getElementById("ed-mini-pre");
        if (mini) mini.textContent = ta.value;
        var lines = ta.value.split("\n");
        var guides = document.getElementById("ed-guides");
        if (guides) {
          if (studioWrap) guides.innerHTML = "";
          else {
            var gh = "";
            lines.forEach(function (ln, i) {
              var ind = (ln.match(/^\s*/) || [""])[0].length;
              for (var c = 2; c <= ind; c += 2) gh += "<i style='left:" + (12 + (c - 1) * charW()) + "px;top:" + i * lineH() + "px;height:" + lineH() + "px'></i>";
            });
            guides.innerHTML = gh;
          }
        }
        var squigs = document.getElementById("ed-squigs");
        if (squigs) {
          var fails = rootChecksFail();
          squigs.innerHTML = fails.length && !studioWrap ? "<i style='left:12px;top:" + (10 + lineH() - 3) + "px;width:" + Math.max(60, lines[0].length * charW()) + "px'></i>" : "";
        }
        var extrasEl = document.getElementById("ed-extras");
        if (extrasEl) {
          extrasEl.innerHTML = studioExtras.map(function (off) {
            var li = lineIndexOf(ta.value, off);
            var col = off - offsetOfLine(ta.value, li);
            return "<i style='left:" + (12 + col * charW()) + "px;top:" + (10 + li * lineH()) + "px;height:" + lineH() + "px'></i>";
          }).join("");
        }
        var st = document.getElementById("ed-status");
        if (st) {
          var caret = ta.selectionStart || 0;
          var li = lineIndexOf(ta.value, caret);
          var crumbs = "";
          for (var i = li; i >= 0; i--) { var m = /^(\s*)(def|class)\s+(\w+)/.exec(lines[i] || ""); if (m) { crumbs = m[2] + " " + m[3]; break; } }
          var fails2 = rootChecksFail();
          st.textContent = (studioAnyDirty(d) ? "● unsaved · " : "✓ saved · ") + "Ln " + (li + 1) + ", Col " + (caret - offsetOfLine(ta.value, li) + 1) + (crumbs ? " · " + crumbs : "") + (studioExtras.length ? " · " + (studioExtras.length + 1) + " cursors" : "") + (fails2.length ? " · ⚠ root.py: missing — it " + fails2[0] : "") + " · " + lines.length + " lines";
        }
        if (d.file && studioAnyDirty(d)) {
          if (studioSaveTimer) clearTimeout(studioSaveTimer);
          studioSaveTimer = setTimeout(function () { saveStudio(true); }, 1600);
        }
        syncAc();
      };
      var saveStudio = function (silent) {
        if (!d) return;
        if (CONFIG.backend !== "live") { if (!silent) { studioMsg = "Chip Studio forges chips through the live bridge — switch the backend to Live in Settings."; render(); } return; }
        var fs = studioFilesOf(d);
        var root = fs.filter(function (f) { return f.path === "root.py"; })[0];
        var iconRows = (d.icon || "").split("\n").map(function (s) { return s.replace(/\s+$/, ""); }).filter(function (s) { return s.length; });
        var payload = { name: (d.name || "").trim(), description: d.description || "", code: root ? root.content : "", output: d.output || "", files: fs, icon: iconRows };
        if (!payload.name || !payload.code.trim()) { if (!silent) { studioMsg = "A chip needs a name and code."; render(); } return; }
        if (d.file) {
          fetch("/api/chips/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: d.file, name: payload.name, description: payload.description, code: payload.code, output: payload.output, files: payload.files, icon: payload.icon }) })
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (j.ok) { d.snapshot = studioSnapshot(d); if (!silent) { studioMsg = "Saved — " + d.file + " was re-forged with the new code inside."; wfData = null; render(); } else { var st2 = document.getElementById("ed-status"); if (st2) st2.textContent = "✓ saved · autosaved just now"; } }
              else if (!silent) { studioMsg = j.error || "Save failed."; render(); }
            })
            .catch(function () { if (!silent) { studioMsg = "The bridge could not be reached."; render(); } });
        } else {
          fetch("/api/chips/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j.ok) { studioMade = j.filename; chipCatalog = null; studioMsg = ""; d.file = j.filename; d.snapshot = studioSnapshot(d); wfData = null; } else studioMsg = j.error || "Forge failed."; render(); })
            .catch(function () { studioMsg = "The bridge could not be reached."; render(); });
        }
      };
      var STUDIO_AC_WORDS = ["navi_internal", "navi_instance", "print_message", "llm_chat", "process_message", "get_user", "set_user", "clear_terminal", "chat_with_navi", "arguments", "command", "use", "def", "return", "import", "from", "class", "if", "else", "elif", "for", "while", "try", "except", "with", "as", "print", "len", "str", "int", "list", "dict", "True", "False", "None"];
      var syncAc = function () {
        // Build 13 (#146): the phone's autocomplete row — completes
        // the word at the caret from the chip API's own vocabulary
        // plus Python's keywords; tapping a suggestion replaces
        // the partial word. Recomputed on every editor sync, the
        // same heartbeat as the status line.
        var row = document.getElementById("st-ac-row");
        if (!row || !ta) return;
        var caret = ta.selectionStart || 0;
        var m = /[A-Za-z_][A-Za-z0-9_]*$/.exec(ta.value.slice(0, caret));
        var word = m ? m[0] : "";
        var words = word.length >= 2 ? STUDIO_AC_WORDS.filter(function (x) { return x !== word && x.indexOf(word) === 0; }).slice(0, 6) : [];
        row.innerHTML = words.map(function (x) { return "<button class='ghost' data-stac='" + x + "' data-stacword='" + word + "'>" + esc(x) + "</button>"; }).join("");
        row.querySelectorAll("[data-stac]").forEach(function (b) { b.onclick = function () {
          var w0 = b.getAttribute("data-stacword") || "";
          var c0 = ta.selectionStart || 0;
          ta.focus();
          ta.setRangeText(b.getAttribute("data-stac"), Math.max(0, c0 - w0.length), c0, "end");
          syncEd();
        }; });
      };
      var gotoLine = function (n) {
        if (!ta || !n || n < 1) return;
        var off = offsetOfLine(ta.value, n - 1);
        ta.focus(); ta.setSelectionRange(off, off);
        var sc = mainEl.querySelector(".ed-scroll");
        if (sc) sc.scrollTop = Math.max(0, (n - 4) * lineH());
        syncEd();
      };
      var switchFile = function (path) {
        if (!d || path === d.active) return;
        if (ta) d.code = ta.value;
        var full = studioUnfold(d);
        d.files = studioFilesOf(d);
        d.active = path;
        var hit = d.files.filter(function (f) { return f.path === path; })[0];
        d.code = hit ? hit.content : "";
        d.folds = [];
        studioExtras = [];
        render();
      };
      if (ta) {
        ta.addEventListener("input", syncEd);
        ta.addEventListener("click", function (e) {
          if (e.altKey) {
            var off = ta.selectionStart || 0;
            if (studioExtras.indexOf(off) < 0) { studioExtras.push(off); studioExtras.sort(function (a, b) { return a - b; }); }
          }
          syncEd();
        });
        ta.addEventListener("keyup", syncEd);
        ta.addEventListener("keydown", function (e) {
          var start = ta.selectionStart || 0, end = ta.selectionEnd || 0;
          var mod = e.ctrlKey || e.metaKey;
          if (e.key === "Escape") {
            if (studioPal) { studioPal = false; render(); return; }
            if (studioFocus) { studioFocus = false; render(); return; }
            if (studioExtras.length) { studioExtras = []; syncEd(); }
            return;
          }
          if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveStudio(false); return; }
          if (mod && e.shiftKey && e.key.toLowerCase() === "p") { e.preventDefault(); studioPal = true; studioPalQuery = ""; render(); setTimeout(function () { var q = document.getElementById("ed-pal-q"); if (q) q.focus(); }, 0); return; }
          if (mod && e.key.toLowerCase() === "g") { e.preventDefault(); var gi = document.getElementById("ed-goto"); if (gi) { gi.focus(); gi.select(); } return; }
          if (mod && (e.key === "=" || e.key === "+")) { e.preventDefault(); studioZoom = Math.min(20, studioZoom + 1); render(); return; }
          if (mod && e.key === "-") { e.preventDefault(); studioZoom = Math.max(10, studioZoom - 1); render(); return; }
          if (mod && e.shiftKey && e.key.toLowerCase() === "d") {
            e.preventDefault();
            var li1 = lineIndexOf(ta.value, start);
            var ls = ta.value.split("\n");
            ls.splice(li1, 0, ls[li1]);
            var off1 = offsetOfLine(ls.join("\n"), li1 + 1) + (start - offsetOfLine(ta.value, li1));
            ta.value = ls.join("\n"); ta.setSelectionRange(off1, off1); syncEd(); return;
          }
          if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            e.preventDefault();
            var li2 = lineIndexOf(ta.value, start);
            var ls2 = ta.value.split("\n");
            var to = e.key === "ArrowUp" ? li2 - 1 : li2 + 1;
            if (to < 0 || to >= ls2.length) return;
            var tmp = ls2[to]; ls2[to] = ls2[li2]; ls2[li2] = tmp;
            var joined = ls2.join("\n");
            var off2 = offsetOfLine(joined, to) + (start - offsetOfLine(ta.value, li2));
            ta.value = joined; ta.setSelectionRange(off2, off2); syncEd(); return;
          }
          if (mod && e.key === "/") {
            e.preventDefault();
            var ls3 = ta.value.split("\n");
            var a = lineIndexOf(ta.value, start), b = lineIndexOf(ta.value, end);
            var allCommented = true;
            for (var i = a; i <= b; i++) { var t = ls3[i].replace(/^\s+/, ""); if (t && t.indexOf("#") !== 0) { allCommented = false; break; } }
            for (var j = a; j <= b; j++) {
              if (!ls3[j].trim()) continue;
              if (allCommented) ls3[j] = ls3[j].replace(/^(\s*)# ?/, "$1");
              else { var ind = (ls3[j].match(/^\s*/) || [""])[0]; ls3[j] = ind + "# " + ls3[j].slice(ind.length); }
            }
            ta.value = ls3.join("\n"); syncEd(); return;
          }
          if (studioExtras.length && !mod && !e.altKey) {
            var isText = e.key.length === 1, isBack = e.key === "Backspace", isDel = e.key === "Delete", isEnter = e.key === "Enter";
            if (isText || isBack || isDel || isEnter) {
              e.preventDefault();
              var carets = studioExtras.concat([start]).sort(function (x, y) { return x - y; });
              var val = ta.value;
              var inserts = carets.map(function () { return isText ? e.key : isEnter ? "\n" : ""; });
              for (var ci = carets.length - 1; ci >= 0; ci--) {
                var co = carets[ci];
                if (isBack) { if (co > 0) val = val.slice(0, co - 1) + val.slice(co); }
                else if (isDel) { val = val.slice(0, co) + val.slice(co + 1); }
                else val = val.slice(0, co) + inserts[ci] + val.slice(co);
              }
              var shift = 0, next = [];
              carets.forEach(function (co, idx) {
                var at = co + shift + (isText || isEnter ? 1 : 0);
                if (idx > 0) next.push(at);
                shift += isBack || isDel ? -1 : 1;
              });
              studioExtras = next;
              ta.value = val;
              ta.setSelectionRange(carets[0] + (isText || isEnter ? 1 : 0) - (isBack ? 1 : 0), carets[0] + (isText || isEnter ? 1 : 0) - (isBack ? 1 : 0));
              syncEd(); return;
            }
          }
          if (e.key === "Tab") {
            e.preventDefault();
            ta.setRangeText("  ", start, end, "end");
            syncEd();
          } else if (e.key === "Enter" && start === end) {
            var lsx = ta.value.lastIndexOf("\n", start - 1) + 1;
            var line = ta.value.slice(lsx, start);
            var ind = (line.match(/^\s*/) || [""])[0];
            if (/:\s*$/.test(line)) ind += "  ";
            e.preventDefault();
            ta.setRangeText("\n" + ind, start, end, "end");
            syncEd();
          } else if (start === end && "([{".indexOf(e.key) >= 0) {
            var close = { "(": ")", "[": "]", "{": "}" }[e.key];
            e.preventDefault();
            ta.setRangeText(e.key + close, start, end, "end");
            ta.setSelectionRange(start + 1, start + 1);
            syncEd();
          } else if (start === end && (e.key === "\"" || e.key === "'")) {
            e.preventDefault();
            ta.setRangeText(e.key + e.key, start, end, "end");
            ta.setSelectionRange(start + 1, start + 1);
            syncEd();
          }
        });
        syncEd();
      }
      var gutEl = document.getElementById("ed-gutter");
      if (gutEl) gutEl.addEventListener("click", function (e) {
        var foldBtn = e.target.closest ? e.target.closest("[data-fold]") : null;
        var unfoldBtn = e.target.closest ? e.target.closest("[data-unfold]") : null;
        if (foldBtn && d) {
          var i = Number(foldBtn.getAttribute("data-fold"));
          var lines = d.code.split("\n");
          var endLine = studioBlockStart(lines, i);
          if (endLine > i) {
            var block = lines.slice(i, endLine + 1);
            var placeholder = lines[i] + "  # ⋯ folded block · " + block.length + " lines";
            d.folds = d.folds.concat([{ placeholder: placeholder, lines: block }]);
            lines.splice(i, endLine - i + 1, placeholder);
            d.code = lines.join("\n");
            render();
          }
        } else if (unfoldBtn && d) {
          var j = Number(unfoldBtn.getAttribute("data-unfold"));
          var lines2 = d.code.split("\n");
          var ph = lines2[j];
          var fi = d.folds.findIndex(function (f) { return f.placeholder === ph; });
          if (fi >= 0) {
            lines2.splice(j, 1, ...d.folds[fi].lines);
            d.folds.splice(fi, 1);
            d.code = lines2.join("\n");
            render();
          }
        }
      });
      var miniEl = document.getElementById("ed-mini");
      if (miniEl) miniEl.addEventListener("click", function (e) {
        var sc = mainEl.querySelector(".ed-scroll");
        if (!sc) return;
        var rect = miniEl.getBoundingClientRect();
        var ratio = (e.clientY - rect.top) / Math.max(1, rect.height);
        sc.scrollTop = ratio * sc.scrollHeight;
      });
      var nm = document.getElementById("st-name"); if (nm) nm.addEventListener("input", function () { if (d) { d.name = nm.value; syncEd(); } });
      var ds = document.getElementById("st-desc"); if (ds) ds.addEventListener("input", function () { if (d) d.description = ds.value; });
      var si = document.getElementById("st-icon"); if (si) si.addEventListener("input", function () { if (d) d.icon = si.value; });
      var ou = document.getElementById("st-output"); if (ou) ou.addEventListener("input", function () { if (d) d.output = ou.value; });
      var un = document.getElementById("ed-undo"); if (un) un.onclick = function () { ta.focus(); document.execCommand("undo"); syncEd(); };
      var re2 = document.getElementById("ed-redo"); if (re2) re2.onclick = function () { ta.focus(); document.execCommand("redo"); syncEd(); };
      var fi2 = document.getElementById("ed-find"); if (fi2) fi2.addEventListener("input", function () { studioFind = fi2.value; });
      var fn = document.getElementById("ed-find-next");
      if (fn) fn.onclick = function () {
        if (!ta || !studioFind) return;
        var from = (ta.selectionEnd || 0);
        var idx = ta.value.indexOf(studioFind, from);
        if (idx < 0) idx = ta.value.indexOf(studioFind);
        if (idx >= 0) { ta.focus(); ta.setSelectionRange(idx, idx + studioFind.length); }
      };
      var ol = document.getElementById("ed-outline"); if (ol) ol.onchange = function () { if (ol.value) gotoLine(Number(ol.value)); };
      var gb = document.getElementById("ed-goto-btn"); if (gb) gb.onclick = function () { var gi = document.getElementById("ed-goto"); gotoLine(gi ? parseInt(gi.value, 10) : NaN); };
      var gi2 = document.getElementById("ed-goto"); if (gi2) gi2.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); gotoLine(parseInt(gi2.value, 10)); } });
      var zi = document.getElementById("ed-zoom-in"); if (zi) zi.onclick = function () { studioZoom = Math.min(20, studioZoom + 1); render(); };
      var zo = document.getElementById("ed-zoom-out"); if (zo) zo.onclick = function () { studioZoom = Math.max(10, studioZoom - 1); render(); };
      var wr = document.getElementById("ed-wrap"); if (wr) wr.onclick = function () { studioWrap = !studioWrap; render(); };
      var fsBtn = document.getElementById("ed-fs"); if (fsBtn) fsBtn.onclick = function () { studioFocus = !studioFocus; render(); };
      var palBtn = document.getElementById("ed-pal"); if (palBtn) palBtn.onclick = function () { studioPal = true; studioPalQuery = ""; render(); setTimeout(function () { var q = document.getElementById("ed-pal-q"); if (q) q.focus(); }, 0); };
      var palQ = document.getElementById("ed-pal-q"); if (palQ) palQ.addEventListener("input", function () { studioPalQuery = palQ.value; render(); var q2 = document.getElementById("ed-pal-q"); if (q2) { q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); } });
      mainEl.querySelectorAll("[data-pal]").forEach(function (b) { b.onclick = function () {
        var cmd = b.getAttribute("data-pal");
        studioPal = false;
        if (cmd === "save") { saveStudio(false); return; }
        if (cmd === "focus") { studioFocus = !studioFocus; render(); return; }
        if (cmd === "wrap") { studioWrap = !studioWrap; render(); return; }
        if (cmd === "zoomin") { studioZoom = Math.min(20, studioZoom + 1); render(); return; }
        if (cmd === "zoomout") { studioZoom = Math.max(10, studioZoom - 1); render(); return; }
        if (cmd === "goto") { render(); var gi3 = document.getElementById("ed-goto"); if (gi3) { gi3.focus(); gi3.select(); } return; }
        if (cmd === "find") { render(); var fi3 = document.getElementById("ed-find"); if (fi3) { fi3.focus(); fi3.select(); } return; }
        if (cmd === "findall") { render(); var fa = document.getElementById("st-findall-q"); if (fa) { fa.focus(); fa.select(); } return; }
        if (cmd === "clearcursors") { studioExtras = []; render(); return; }
        if (!ta || !d) { render(); return; }
        render();
        setTimeout(function () {
          var t2 = document.getElementById("st-code");
          if (!t2 || !d) return;
          var lines = t2.value.split("\n");
          if (cmd === "foldall") {
            var out = [], i = 0;
            d.folds = [];
            while (i < lines.length) {
              var e2 = studioBlockStart(lines, i);
              if (e2 > i) { var block = lines.slice(i, e2 + 1); var ph = lines[i] + "  # ⋯ folded block · " + block.length + " lines"; d.folds.push({ placeholder: ph, lines: block }); out.push(ph); i = e2 + 1; }
              else { out.push(lines[i]); i++; }
            }
            d.code = out.join("\n"); render(); return;
          }
          if (cmd === "unfoldall") { d.code = studioUnfold(d); d.folds = []; render(); return; }
          t2.focus();
          var li = lineIndexOf(t2.value, t2.selectionStart || 0);
          if (cmd === "duplicate") { lines.splice(li, 0, lines[li]); t2.value = lines.join("\n"); }
          if (cmd === "moveup" && li > 0) { var t3 = lines[li - 1]; lines[li - 1] = lines[li]; lines[li] = t3; t2.value = lines.join("\n"); }
          if (cmd === "movedown" && li < lines.length - 1) { var t4 = lines[li + 1]; lines[li + 1] = lines[li]; lines[li] = t4; t2.value = lines.join("\n"); }
          if (cmd === "comment") {
            if (/^\s*#/.test(lines[li])) lines[li] = lines[li].replace(/^(\s*)# ?/, "$1");
            else { var ind = (lines[li].match(/^\s*/) || [""])[0]; lines[li] = ind + "# " + lines[li].slice(ind.length); }
            t2.value = lines.join("\n");
          }
          d.code = t2.value;
          var se = document.getElementById("st-code"); if (se) se.dispatchEvent(new Event("input"));
        }, 0);
      }; });
      mainEl.querySelectorAll("[data-stfile]").forEach(function (b) { b.onclick = function () { switchFile(b.getAttribute("data-stfile")); }; });
      mainEl.querySelectorAll("[data-strename]").forEach(function (b) { b.onclick = function () { studioRename = b.getAttribute("data-strename"); studioRenameText = studioRename; render(); }; });
      var rgo = document.getElementById("st-rename-go");
      if (rgo) rgo.onclick = function () {
        var inp = document.getElementById("st-rename-in");
        var to = inp ? inp.value.trim().replace(/^\/+/, "") : "";
        if (!d || !studioRename) return;
        if (!/^[A-Za-z0-9_][A-Za-z0-9_./-]*\.py$/.test(to) || to.indexOf("..") >= 0 || studioFilesOf(d).some(function (f) { return f.path === to; })) { studioMsg = "That new name won't work — use a plain Python path that isn't already taken."; studioRename = null; render(); return; }
        d.files = studioFilesOf(d).map(function (f) { return f.path === studioRename ? { path: to, content: f.content } : f; });
        if (d.active === studioRename) d.active = to;
        studioRename = null; render();
      };
      mainEl.querySelectorAll("[data-stdelete]").forEach(function (b) { b.onclick = function () {
        if (!d) return;
        var path = b.getAttribute("data-stdelete");
        d.files = studioFilesOf(d).filter(function (f) { return f.path !== path; });
        if (d.active === path) { d.active = "root.py"; var root = d.files.filter(function (f) { return f.path === "root.py"; })[0]; d.code = root ? root.content : ""; d.folds = []; }
        render();
      }; });
      var addBtn2 = document.getElementById("st-addfile");
      if (addBtn2) addBtn2.onclick = function () {
        var inp = document.getElementById("st-newfile");
        var path = inp ? inp.value.trim().replace(/^\/+/, "") : "";
        if (!d) return;
        if (!/^[A-Za-z0-9_][A-Za-z0-9_./-]*\.py$/.test(path) || path.indexOf("..") >= 0) { studioMsg = "A file name must be a plain Python path like helpers.py or tools/scan.py."; render(); return; }
        if (studioFilesOf(d).some(function (f) { return f.path === path; })) { studioMsg = path + " is already in this chip."; render(); return; }
        d.files = studioFilesOf(d).concat([{ path: path, content: "# " + path + " — a module root.py can import.\n" }]);
        switchFile(path);
      };
      var faBtn = document.getElementById("st-findall-btn");
      if (faBtn) faBtn.onclick = function () {
        var q = document.getElementById("st-findall-q");
        studioFindAll = q ? q.value : "";
        if (!d || !studioFindAll) { studioFindAllResults = null; render(); return; }
        var out = [];
        studioFilesOf(d).forEach(function (f) { f.content.split("\n").forEach(function (ln, i) { if (ln.indexOf(studioFindAll) >= 0) out.push({ path: f.path, line: i + 1, text: ln.trim().slice(0, 90) }); }); });
        studioFindAllResults = out.slice(0, 60);
        render();
      };
      mainEl.querySelectorAll("[data-findall-jump]").forEach(function (b) { b.onclick = function () {
        var parts = (b.getAttribute("data-findall-jump") || "").split("|");
        if (!d || parts.length !== 2) return;
        var targetLine = Number(parts[1]);
        if (parts[0] === d.active) { gotoLine(targetLine); return; }
        switchFile(parts[0]);
        setTimeout(function () { gotoLine(targetLine); }, 0);
      }; });
      var apiDocsBtn = document.getElementById("studio-api-docs");
      if (apiDocsBtn) apiDocsBtn.onclick = function () {
        // Land the wiki on the chip API page, then open the docs
        // the way the app opens them: the pop-out window (the
        // shell's own window, or a browser window) reads the page
        // from storage as it boots. If the pop-out is refused
        // outright, fall back to the Docs view itself — same page.
        docsPage = "navi-functions";
        try { localStorage.setItem("navi.docs.page", docsPage); } catch (e) {}
        popOutDocs();
        if (!docsInShell() && docsPopBlocked) { docsPopBlocked = false; view = "Docs"; render(); }
      };
      var tp = document.getElementById("st-template");
      if (tp) tp.onchange = function () {
        var t = CHIP_TEMPLATES.filter(function (x) { return x.id === tp.value; })[0];
        if (t && d) {
          d.files = studioFilesOf(d).map(function (f) { return f.path === "root.py" ? { path: f.path, content: t.code } : f; });
          if (d.active === "root.py") { d.code = t.code; d.folds = []; }
          render();
        }
      };
      var nw = document.getElementById("st-new");
      if (nw) nw.onclick = function () { studioDraft = defaultStudioDraft(); studioMsg = ""; studioMade = null; studioExtras = []; studioFindAllResults = null; render(); };
      var ob = document.getElementById("st-open-btn");
      if (ob) ob.onclick = function () {
        var sel = document.getElementById("st-open");
        var file = sel ? sel.value : "";
        if (!file) { studioMsg = "Pick a chip from the folder first."; render(); return; }
        loadChipIntoStudio(file, null, function (msg) { studioMsg = msg; });
      };
      var fg = document.getElementById("st-forge");
      // Build 13 (#146): the phone Studio's controls — the
      // segmented pane switch, the face strip's toggle, the
      // snippet shelf, and the thumb action bar. The switch and
      // the strip share one truth: choosing Face opens the
      // strip; the strip's own toggle can open it over any pane.
      mainEl.querySelectorAll("[data-stpane]").forEach(function (b) { b.onclick = function () {
        var pane = b.getAttribute("data-stpane");
        // Face is not a pane: its segment opens the strip (and
        // the strip's own toggle closes it again). Code and
        // Test are the panes — one at a time in the region.
        if (pane === "face") studioFaceOpen = true;
        else studioPane = pane;
        render();
      }; });
      var faceTgl = document.getElementById("st-face-toggle");
      if (faceTgl) faceTgl.onclick = function () { studioFaceOpen = !studioFaceOpen; render(); };
      mainEl.querySelectorAll("[data-stsnip]").forEach(function (b) { b.onclick = function () {
        if (!ta) return;
        var snip = STUDIO_SNIPPETS[b.getAttribute("data-stsnip")] || "";
        var s0 = ta.selectionStart || 0, e0 = ta.selectionEnd || 0;
        ta.focus();
        ta.setRangeText(snip, s0, e0, "end");
        syncEd();
      }; });
      var runStudioChip = function () {
        // Run tests the FORGED chip — the real .png in the chips
        // folder, through the bridge's own run route — and its
        // output lands in the Test pane.
        if (!d || !d.file) { studioRunOut = "Forge the chip first — Run tests the forged chip, the real .png in the chips folder."; studioPane = "test"; render(); return; }
        if (CONFIG.backend !== "live") { studioRunOut = "Run needs the live bridge — switch the backend to Live in Settings."; studioPane = "test"; render(); return; }
        studioRunOut = "Running " + d.file + " …";
        studioPane = "test"; render();
        fetch("/api/chips/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: String(d.file).replace(/\.png$/i, "") }) })
          .then(function (r) { return r.json(); })
          .then(function (j) { studioRunOut = (j && (j.output || j.error)) || "The chip ran and said nothing."; if (view === "Chips" && chipsTab === "studio") render(); })
          .catch(function () { studioRunOut = "The bridge didn't answer — the run never started."; if (view === "Chips" && chipsTab === "studio") render(); });
      };
      var actRun = document.getElementById("st-act-run"); if (actRun) actRun.onclick = runStudioChip;
      var actForge = document.getElementById("st-act-forge"); if (actForge) actForge.onclick = function () { saveStudio(false); };
      var actSave = document.getElementById("st-act-save"); if (actSave) actSave.onclick = function () { saveStudio(false); };
      if (fg) fg.onclick = function () { saveStudio(false); };
    }
    if (chipsTab === "workflows") {
      var stepsOf = function () { return CONFIG.backend === "live" ? wfDraftSteps : mockWfSteps; };
      var setSteps = function (next) { if (CONFIG.backend === "live") wfDraftSteps = next; else mockWfSteps = next; };
      var addBtn = document.getElementById("wf-add-btn");
      if (addBtn) addBtn.onclick = function () { var sel = document.getElementById("wf-add"); if (sel && sel.value) { setSteps(stepsOf().concat([sel.value])); render(); } };
      mainEl.querySelectorAll("[data-wf-up]").forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute("data-wf-up")); var s = stepsOf().slice(); if (i > 0) { var t = s[i - 1]; s[i - 1] = s[i]; s[i] = t; setSteps(s); render(); } }; });
      mainEl.querySelectorAll("[data-wf-down]").forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute("data-wf-down")); var s = stepsOf().slice(); if (i < s.length - 1) { var t = s[i + 1]; s[i + 1] = s[i]; s[i] = t; setSteps(s); render(); } }; });
      mainEl.querySelectorAll("[data-wf-rm]").forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute("data-wf-rm")); setSteps(stepsOf().filter(function (_, j) { return j !== i; })); render(); }; });
      var saveBtn = document.getElementById("wf-save");
      if (saveBtn) saveBtn.onclick = function () {
        var name = document.getElementById("wf-name").value.trim();
        var desc = document.getElementById("wf-desc").value.trim();
        var steps = stepsOf();
        if (!name || steps.length < 2) { chipMsg = "A workflow needs a name and at least two chip steps."; render(); return; }
        if (CONFIG.backend === "live") {
          fetch("/api/workflows/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name, description: desc, steps: steps }) })
            .then(function (r) { return r.json(); })
            .then(function (j) { chipMsg = j.ok ? "" : (j.error || "The workflow could not be saved."); if (j.ok) { wfDraftSteps = []; wfData = null; } render(); })
            .catch(function () { chipMsg = "The bridge could not be reached."; render(); });
        } else {
          mockWorkflows.push({ id: Date.now(), name: name, description: desc, steps: steps.slice() });
          mockWfSteps = [];
          persistWorkflows();
          chipMsg = "";
          render();
        }
      };
      mainEl.querySelectorAll("[data-wfrun]").forEach(function (b) { b.onclick = function () {
        var id = Number(b.getAttribute("data-wfrun"));
        if (CONFIG.backend === "live") {
          chipMsg = ""; render();
          fetch("/api/workflows/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) })
            .then(function (r) { return r.json(); })
            .then(function (j) { wfRuns[id] = j; render(); })
            .catch(function () { wfRuns[id] = { ok: false, error: "The bridge could not be reached.", steps: [], finalOutput: null }; render(); });
        } else {
          var w = mockWorkflows.filter(function (x) { return x.id === id; })[0];
          if (!w) return;
          var incoming = "", steps = [], error = null;
          for (var i = 0; i < w.steps.length; i++) {
            var def = CHIP_DEFS.filter(function (c) { return c.id === w.steps[i]; })[0];
            if (!def) { error = "Step chip \"" + w.steps[i] + "\" is no longer in the folder — the chain stops here."; break; }
            steps.push({ chipId: def.id, name: def.name, input: incoming, output: def.output });
            incoming = def.output;
          }
          mockWfRuns[id] = { ok: !error, error: error, steps: steps, finalOutput: error ? null : incoming };
          render();
        }
      }; });
      mainEl.querySelectorAll("[data-wfdel]").forEach(function (b) { b.onclick = function () {
        var id = Number(b.getAttribute("data-wfdel"));
        if (CONFIG.backend === "live") {
          fetch("/api/workflows/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) })
            .then(function () { wfData = null; delete wfRuns[id]; render(); })
            .catch(function () { chipMsg = "The bridge could not be reached."; render(); });
        } else {
          mockWorkflows = mockWorkflows.filter(function (x) { return x.id !== id; });
          delete mockWfRuns[id];
          persistWorkflows();
          render();
        }
      }; });
    }
  } else if (view === "CaseFiles") {
    wireCaseFiles();
  } else if (view === "ThreatIntel") {
    wireThreatIntel();
  } else if (view === "CTFBoard") {
    wireThreatIntel();
  } else if (view === "DHD") {
    wireDhd();
  } else if (view === "Mesh") {
    wireMeshCard();
  } else if (view === "Doors") {
    wireDoors();
  } else if (view === "WarRoom") {
    wireWarRoom();
  } else if (view === "NocturneRow") {
    wireRow();
  } else if (view === "Federation") {
    wireFederation();
  } else if (view === "FediChat") {
    wireFedichat();
  } else if (view === "Dossier") {
    wireDossier();
  } else if (view === "Vault") {
    var vq = function (sel) { return mainEl.querySelector(sel); };
    var vqa = function (sel) { return mainEl.querySelectorAll(sel); };
    vqa("[data-vault-open]").forEach(function (b) { b.onclick = function () { vaultOpenPath(decodeURIComponent(b.getAttribute("data-vault-open"))); }; });
    vqa("[data-vault-wiki]").forEach(function (b) { b.onclick = function () { vaultOpenWiki(decodeURIComponent(b.getAttribute("data-vault-wiki"))); }; });
    vqa("[data-wikilink]").forEach(function (b) { b.onclick = function (ev) { ev.preventDefault(); vaultOpenWiki(b.getAttribute("data-wikilink")); }; });
    vqa("[data-vault-fold]").forEach(function (b) { b.onclick = function () { var f = decodeURIComponent(b.getAttribute("data-vault-fold")); vaultCollapsed[f] = !vaultCollapsed[f]; render(); }; });
    vqa("[data-vault-menu]").forEach(function (b) { b.onclick = function () { var p = decodeURIComponent(b.getAttribute("data-vault-menu")); vaultMenuPath = vaultMenuPath === p ? null : p; render(); }; });
    vqa("[data-vault-fmenu]").forEach(function (b) { b.onclick = function () { var f = decodeURIComponent(b.getAttribute("data-vault-fmenu")); vaultFolderMenuPath = vaultFolderMenuPath === f ? null : f; render(); }; });
    vqa("[data-vault-rename]").forEach(function (b) { b.onclick = function () { vaultMenuPath = null; vaultRenamePath = decodeURIComponent(b.getAttribute("data-vault-rename")); render(); }; });
    vqa("[data-vault-move]").forEach(function (b) { b.onclick = function () { vaultMenuPath = null; vaultMovePath = decodeURIComponent(b.getAttribute("data-vault-move")); render(); }; });
    vqa("[data-vault-movecancel]").forEach(function (b) { b.onclick = function () { vaultMovePath = null; render(); }; });
    vqa("[data-vault-movego]").forEach(function (b) { b.onclick = function () { var from = decodeURIComponent(b.getAttribute("data-vault-movego")); var sel = document.getElementById("vault-move-sel"); vaultDoMove(from, sel ? sel.value : ""); }; });
    vqa("[data-vault-renamesave]").forEach(function (b) { b.onclick = function () {
      var from = decodeURIComponent(b.getAttribute("data-vault-renamesave"));
      var inp = document.getElementById("vault-rename-in"); var name = inp ? inp.value.trim().replace(/\.md$/i, "") : "";
      vaultRenamePath = null;
      if (!name) { render(); return; }
      var dir = from.indexOf("/") === -1 ? "" : from.slice(0, from.lastIndexOf("/"));
      var to = (dir ? dir + "/" : "") + name + ".md";
      if (to !== from) { vaultSel = to; vaultApply("move", { from: from, to: to }); } else render();
    }; });
    vqa("[data-vault-del]").forEach(function (b) { b.onclick = function () { vaultMenuPath = null; vaultConfirmPath = decodeURIComponent(b.getAttribute("data-vault-del")); render(); }; });
    vqa("[data-vault-delok]").forEach(function (b) { b.onclick = function () { var p = decodeURIComponent(b.getAttribute("data-vault-delok")); vaultConfirmPath = null; vaultApply("del", { path: p }); }; });
    vqa("[data-vault-delcancel]").forEach(function (b) { b.onclick = function () { vaultConfirmPath = null; render(); }; });
    vqa("[data-vault-foldel]").forEach(function (b) { b.onclick = function () { vaultConfirmFolder = decodeURIComponent(b.getAttribute("data-vault-foldel")); render(); }; });
    vqa("[data-vault-foldelok]").forEach(function (b) { b.onclick = function () { var f = decodeURIComponent(b.getAttribute("data-vault-foldelok")); vaultConfirmFolder = null; vaultApply("delfolder", { path: f }); }; });
    vqa("[data-vault-foldelcancel]").forEach(function (b) { b.onclick = function () { vaultConfirmFolder = null; render(); }; });
    vqa("[data-vault-newin]").forEach(function (b) { b.onclick = function () { vaultFolderMenuPath = null; var sel = document.getElementById("vault-new-folder"); if (sel) sel.value = decodeURIComponent(b.getAttribute("data-vault-newin")); var nm = document.getElementById("vault-new-name"); if (nm) nm.focus(); }; });
    vqa("[data-vault-focus]").forEach(function (b) { b.onclick = function () { vaultFocus = !vaultFocus; render(); }; });
    vqa("[data-vault-createmissing]").forEach(function (b) { b.onclick = function () { var t = vaultMissing; vaultMissing = null; if (t) { vaultSel = t + ".md"; vaultApply("save", { path: t + ".md", content: "# " + t + "\n\n" }); } }; });
    vqa("[data-vault-dismissmissing]").forEach(function (b) { b.onclick = function () { vaultMissing = null; render(); }; });
    // Drag and drop (build .73 hardening): the drag source is tracked
    // in vaultDragFrom, every real target (folder headers + the Vault
    // root row) outlines itself the moment a drag starts and fills in
    // under the pointer, and a drop anywhere else — on a note, on
    // empty tree space, on the editor — does nothing at all. Before
    // this round the whole tree sat inside the root drop zone, so a
    // missed drop silently filed the note at the top of the list.
    var vaultClearDropMarks = function () { vqa("[data-vault-drop]").forEach(function (t) { t.style.outline = ""; t.style.background = ""; }); };
    vqa("[data-vault-drag]").forEach(function (el) {
      el.addEventListener("dragstart", function (ev) {
        vaultDragFrom = decodeURIComponent(el.getAttribute("data-vault-drag"));
        el.style.opacity = "0.45";
        if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/x-vault-path", vaultDragFrom); ev.dataTransfer.setData("text/plain", vaultDragFrom); }
        vqa("[data-vault-drop]").forEach(function (t) { t.style.outline = "1px dashed var(--cy)"; t.style.outlineOffset = "-1px"; });
      });
      el.addEventListener("dragend", function () { vaultDragFrom = null; el.style.opacity = ""; vaultClearDropMarks(); });
    });
    vqa("[data-vault-drop]").forEach(function (el) {
      el.addEventListener("dragover", function (ev) { ev.preventDefault(); ev.stopPropagation(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move"; el.style.outline = "2px solid var(--cy)"; el.style.background = "rgba(127,127,127,0.14)"; });
      el.addEventListener("dragleave", function (ev) { if (!el.contains(ev.relatedTarget)) { el.style.outline = vaultDragFrom ? "1px dashed var(--cy)" : ""; el.style.background = ""; } });
      el.addEventListener("drop", function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var folder = decodeURIComponent(el.getAttribute("data-vault-drop") || "");
        vaultClearDropMarks();
        if (ev.dataTransfer.files && ev.dataTransfer.files.length) { vaultDragFrom = null; vaultImportFiles(ev.dataTransfer.files, folder); return; }
        var from = vaultDragFrom || (ev.dataTransfer ? ev.dataTransfer.getData("text/x-vault-path") : "");
        vaultDragFrom = null;
        if (!from) return;
        vaultDoMove(from, folder);
      });
    });
    if (!mainEl._vaultDropBound) {
      mainEl._vaultDropBound = true;
      mainEl.addEventListener("dragover", function (ev) { if (view === "Vault" && ev.dataTransfer && ev.dataTransfer.types && Array.prototype.indexOf.call(ev.dataTransfer.types, "Files") !== -1) ev.preventDefault(); });
      mainEl.addEventListener("drop", function (ev) { if (view === "Vault" && ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) { ev.preventDefault(); vaultImportFiles(ev.dataTransfer.files, ""); } });
    }
    var searchIn = vq("#vault-search");
    if (searchIn) searchIn.oninput = function () {
      var q = searchIn.value.trim().toLowerCase(); var box = document.getElementById("vault-search-results");
      if (!box || !vaultState) return;
      if (!q) { box.innerHTML = ""; return; }
      var hits = vaultState.notes.filter(function (n) { return n.title.toLowerCase().indexOf(q) !== -1 || n.content.toLowerCase().indexOf(q) !== -1; });
      box.innerHTML = "<div class='card'>" + (hits.length ? hits.map(function (n) { return "<button class='ghost' data-vault-open='" + vaultEnc(n.path) + "'>" + esc(n.path) + "</button>"; }).join(" ") : "<span style='color:var(--dim)'>Nothing in the vault matches.</span>") + "</div>";
      box.querySelectorAll("[data-vault-open]").forEach(function (b) { b.onclick = function () { vaultOpenPath(decodeURIComponent(b.getAttribute("data-vault-open"))); }; });
    };
    var createBtn = vq("#vault-new-create");
    if (createBtn) createBtn.onclick = function () {
      var nm = document.getElementById("vault-new-name"); var name = nm ? nm.value.trim().replace(/\.md$/i, "") : "";
      if (!name) return;
      var fo = document.getElementById("vault-new-folder"); var folder = fo ? fo.value : "";
      var tp = document.getElementById("vault-new-template");
      var content = "# " + name + "\n\n";
      if (tp && tp.value) { var tpl = vaultState.notes.filter(function (n) { return n.path === decodeURIComponent(tp.value); })[0]; if (tpl) content = tpl.content.split("Untitled").join(name); }
      var path = (folder ? folder + "/" : "") + name + ".md";
      vaultSel = path;
      vaultApply("save", { path: path, content: content });
    };
    var folderBtn = vq("#vault-folder-add");
    if (folderBtn) folderBtn.onclick = function () { var fi = document.getElementById("vault-folder-name"); var name = fi ? fi.value.trim() : ""; if (name) vaultApply("folder", { path: name }); };
    var dailyBtn = vq("#vault-daily");
    if (dailyBtn) dailyBtn.onclick = function () {
      var today = new Date().toISOString().slice(0, 10); var path = "Daily/" + today + ".md";
      if (vaultState && vaultState.notes.some(function (n) { return n.path === path; })) vaultOpenPath(path);
      else { vaultSel = path; vaultApply("save", { path: path, content: "# " + today + "\n\n## Today\n\n- \n" }); }
    };
    var exportBtn = vq("#vault-export");
    if (exportBtn) exportBtn.onclick = function () {
      if (CONFIG.backend === "live") { vaultExportLive(); return; }
      var bundle = vaultState.notes.map(function (n) { return "<!-- " + n.path + " -->\n\n" + n.content; }).join("\n\n---\n\n");
      var url = URL.createObjectURL(new Blob([bundle], { type: "text/markdown" }));
      var a = document.createElement("a"); a.href = url; a.download = "apex-vault-export.md"; a.click(); URL.revokeObjectURL(url);
      vaultMsg = "Mock mode exports a single markdown bundle; the live bridge exports the real .zip of the folder.";
      render();
    };
    // The mobile furniture (#279): the New button opens
    // the create sheet; the reader's back button returns to
    // the list with its scroll and the selection intact.
    var newOpen = vq("#vault-new-open");
    if (newOpen) newOpen.onclick = function () { vaultSheetOpen = true; render(); };
    var backBtn = vq("#vault-back");
    if (backBtn) backBtn.onclick = function () {
      vaultReader = false; render();
      window.scrollTo(0, vaultListScroll || 0);
    };
    // The Vault door of the element delete (#280): arm,
    // disarm, fire — the confirm names the blast radius
    // inline, the fire goes to the same bridge act the
    // dossier door uses, with the door marked "vault".
    vqa("[data-vault-el-del]").forEach(function (b) { b.onclick = function () { vaultElArm = b.getAttribute("data-vault-el-del"); render(); }; });
    vqa("[data-vault-el-delno]").forEach(function (b) { b.onclick = function () { vaultElArm = ""; render(); }; });
    vqa("[data-vault-el-delok]").forEach(function (b) { b.onclick = function () {
      var eid = b.getAttribute("data-vault-el-delok");
      vaultElArm = "";
      fetch("/api/dossier", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete-element", elementId: eid, from: "vault" }) }).then(function (r) { return r.json(); }).then(function (j) {
        vaultCaseEls = null;
        if (j && j.ok) vaultMsg = "Deleted the element everywhere — the dossier, every case, the Vault.";
        else vaultMsg = (j && j.error) || "The element could not be deleted.";
        refreshVault();
      }).catch(function () { vaultMsg = "The element could not be deleted — the bridge did not answer."; render(); });
    }; });
    // Press-inside opens the editor (v0.5.11e, #284): a
    // press in the rendered note's text swaps the viewer
    // for the editor on the same words — the draft is
    // untouched by the swap. Presses on the note's own
    // working furniture (wikilinks, links, buttons) keep
    // their acts, and a press that ends as a text
    // selection is a read, not an edit.
    var vp = vq("[data-vault-pressedit]");
    if (vp) vp.onclick = function (ev) {
      var t = ev.target;
      if (t.closest && t.closest("a, button, input, select, textarea, label, [data-wikilink]")) return;
      var selTx = window.getSelection ? String(window.getSelection()) : "";
      if (selTx) return;
      var r0 = vp.getBoundingClientRect();
      var frac = r0.height > 0 ? Math.min(1, Math.max(0, ((ev.clientY || 0) - r0.top) / r0.height)) : 0;
      vaultEditing = true; render();
      var ed2 = document.getElementById("vault-ed");
      if (ed2) {
        ed2.focus();
        // Best-effort caret: the pressed point's depth in
        // the rendered note maps to the same depth in the
        // source's lines — the neighborhood, not the letter.
        try {
          var dlines = String(vaultDraft || "").split("\n");
          var li = Math.min(dlines.length - 1, Math.floor(frac * dlines.length));
          var off = 0; for (var di = 0; di < li; di++) off += dlines[di].length + 1;
          ed2.setSelectionRange(off, off);
        } catch (e) {}
      }
    };
    var ed = vq("#vault-ed");
    if (ed) ed.oninput = function () {
      vaultDraft = ed.value;
      var saved = document.getElementById("vault-saved");
      if (saved) saved.textContent = "Edited — autosaving… · " + vaultWordCount(vaultDraft) + " words";
      if (vaultSaveTimer) clearTimeout(vaultSaveTimer);
      vaultSaveTimer = setTimeout(function () {
        var path = vaultSel; var content = vaultDraft;
        if (CONFIG.backend === "live") {
          fetch("/api/vault/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: path, content: content }) }).then(function () {
            var el2 = document.getElementById("vault-saved");
            if (el2 && vaultSel === path) el2.textContent = "Saved · " + new Date().toLocaleTimeString() + " · " + vaultWordCount(content) + " words";
            vaultState = null; vaultLoad();
          }).catch(function () {});
        } else {
          var st = vaultMockStore();
          st.notes.forEach(function (n) { if (n.path === path) { n.content = content; n.updatedAt = new Date().toISOString(); } });
          vaultMockSave(st); vaultLoad();
          var el3 = document.getElementById("vault-saved");
          if (el3 && vaultSel === path) el3.textContent = "Saved · " + new Date().toLocaleTimeString() + " · " + vaultWordCount(content) + " words";
        }
      }, 900);
    };
  } else if (view === "RAG") {
    mainEl.querySelectorAll("[data-ragtab]").forEach(function (b) { b.onclick = function () { ragTab = b.getAttribute("data-ragtab"); render(); }; });
    // Pack flip cards (issue #23): the same flip discipline as
    // the NUR cards — a click flips, except on a button, a link,
    // a form control, or the README scroll area; the README/Front
    // buttons flip on purpose. The README loads on first flip.
    mainEl.querySelectorAll("[data-ragflipcard]").forEach(function (card) {
      card.onclick = function (ev) {
        var t = ev.target;
        var flipBtn = t.closest ? t.closest("[data-flipbtn]") : null;
        if (!flipBtn && t.closest && t.closest("button, a, input, label, .flip-scroll")) return;
        card.classList.toggle("flipped");
        if (card.classList.contains("flipped")) loadRagReadme(card.getAttribute("data-ragflipcard"));
      };
    });
    var ragRefresh = document.getElementById("rag-refresh");
    if (ragRefresh) ragRefresh.onclick = function () { ragCatalog = null; loadRagCatalog(); };
    var ragPost = function (path, body, done) {
      fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); })
        .then(function (j) { done(j); ragCatalog = null; ragPacksState = null; if (view === "RAG") { loadRagCatalog(); refreshRagPacks(true); } })
        .catch(function () { ragMsg = "The bridge didn't answer."; render(); });
    };
    mainEl.querySelectorAll("[data-raginstall]").forEach(function (b) { b.onclick = function () { ragMsg = "Installing " + b.getAttribute("data-raginstall") + " — downloading its documents and building the index…"; render(); ragPost("/api/rag/install", { full_name: b.getAttribute("data-raginstall") }, function (j) { ragMsg = j.ok ? "Installed — the pack is on this machine and active." : (j.error || "Install failed."); }); }; });
    mainEl.querySelectorAll("[data-ragupdate]").forEach(function (b) { b.onclick = function () { ragPost("/api/rag/update", { full_name: b.getAttribute("data-ragupdate") }, function (j) { ragMsg = !j.ok ? (j.error || "Update failed.") : j.updated ? "Updated — documents re-downloaded and the index rebuilt. Its active flag is unchanged." : "Already current — no newer release or push."; }); }; });
    mainEl.querySelectorAll("[data-ragdelete]").forEach(function (b) { b.onclick = function () { ragPost("/api/rag/delete", { full_name: b.getAttribute("data-ragdelete") }, function (j) { ragMsg = j.ok ? "Deleted — the pack's documents and index are gone from this machine." : (j.error || "Delete failed."); }); }; });
    mainEl.querySelectorAll("[data-ragtoggle]").forEach(function (b) { b.onchange = function () { ragPost("/api/rag/toggle", { full_name: b.getAttribute("data-ragtoggle"), active: b.checked }, function (j) { ragMsg = j.ok ? "" : (j.error || "Toggle failed."); }); }; });
    mainEl.querySelectorAll("[data-ragedit]").forEach(function (b) { b.onclick = function () { var slug = b.getAttribute("data-ragedit"); ragForgeMsg = "Opening the pack…"; fetch("/api/rag/pack-source?slug=" + encodeURIComponent(slug)).then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) { ragMsg = j.error || "That pack could not be opened."; render(); return; } var meta = (ragPacksState || []).filter(function (p) { return p.slug === slug; })[0]; ragEdit = { slug: slug, sourceKey: meta && meta.source === "github" ? meta.fullName : null }; ragEditPrefill = { name: j.name, description: j.description, icon: (j.icon && j.icon.length) ? j.icon.join("\n") : "" }; ragForgeDocs = j.documents; ragForgeMsg = meta && meta.locallyEdited ? "This pack already carries local edits — it diverges from " + (ragEdit.sourceKey || "its source") + "." : ""; ragTab = "studio"; render(); }).catch(function () { ragMsg = "The bridge didn't answer."; render(); }); }; });
    mainEl.querySelectorAll("[data-rfremove]").forEach(function (b) { b.onclick = function () { var i = Number(b.getAttribute("data-rfremove")); ragForgeDocs = ragForgeDocs.filter(function (_, ix) { return ix !== i; }); render(); }; });
    mainEl.querySelectorAll(".rf-doc-body").forEach(function (t) { t.oninput = function () { var i = Number(t.getAttribute("data-rfdoc")); if (ragForgeDocs[i]) ragForgeDocs[i].body = t.value; }; });
    var rfNew = document.getElementById("rf-new");
    if (rfNew) rfNew.onclick = function () { ragEdit = null; ragEditPrefill = null; ragForgeDocs = []; ragForgeMsg = ""; render(); };
    mainEl.querySelectorAll("[data-ragcartridge]").forEach(function (b) { b.onclick = function () { var slug = b.getAttribute("data-ragcartridge"); var verEl = document.getElementById("ragver-" + slug); var version = (verEl && verEl.value.trim()) || "0.1.0"; ragCart[slug] = { error: "Drawing the cartridge…" }; render(); fetch("/api/rag/export-png", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: slug, version: version }) }).then(function (r) { return r.json(); }).then(function (j) { ragCart[slug] = j.ok ? { file: j.file, size: j.size } : { error: j.error || "Export failed." }; render(); }).catch(function () { ragCart[slug] = { error: "The bridge didn't answer." }; render(); }); }; });
    var ragCartPick = document.getElementById("rag-cart-pick");
    if (ragCartPick) ragCartPick.onclick = function () { var f = document.getElementById("rag-cart-file"); if (f) f.click(); };
    var ragCartFile = document.getElementById("rag-cart-file");
    if (ragCartFile) ragCartFile.onchange = function () {
      var file = ragCartFile.files && ragCartFile.files[0];
      if (!file) return;
      var rd = new FileReader();
      rd.onload = function () {
        var b64 = String(rd.result || "").split(",")[1] || "";
        ragMsg = "Installing the pack from its picture — building its index here…"; render();
        fetch("/api/rag/install-cartridge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ png: b64 }) }).then(function (r) { return r.json(); }).then(function (j) { ragMsg = j.ok ? "Installed from its picture — the pack is on this machine and active." : (j.error || "Install failed."); ragPacksState = null; render(); }).catch(function () { ragMsg = "The bridge didn't answer."; render(); });
      };
      rd.readAsDataURL(file);
    };
    mainEl.querySelectorAll("[data-ragexport]").forEach(function (b) { b.onclick = function () { var slug = b.getAttribute("data-ragexport"); var verEl = document.getElementById("ragver-" + slug); var version = (verEl && verEl.value.trim()) || "0.1.0"; ragExp[slug] = { error: "Building the repo ZIP…" }; render(); fetch("/api/rag/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: slug, version: version }) }).then(function (r) { return r.json(); }).then(function (j) { ragExp[slug] = j.ok ? { file: j.file, files: j.files || [] } : { error: j.error || "Export failed." }; render(); }).catch(function () { ragExp[slug] = { error: "The bridge didn't answer." }; render(); }); }; });

    var readRagFiles = function (files) {
      var list = Array.prototype.slice.call(files || []).filter(function (f) { return /.(md|txt|pdf)$/i.test(f.name) || f.type === "application/pdf" || String(f.type || "").indexOf("text/") === 0; });
      if (!list.length) { ragForgeMsg = "Those files aren't documents — the Studio takes .md, .txt and .pdf files."; render(); return; }
      var pending = list.length;
      list.forEach(function (f) {
        // A PDF travels as base64; the bridge extracts its text
        // when the pack is forged, and only the text is stored.
        var isPdf = /.pdf$/i.test(f.name) || f.type === "application/pdf";
        var rd = new FileReader();
        rd.onload = function () {
          if (isPdf) {
            var url = String(rd.result || "");
            var b64 = url.slice(url.indexOf(",") + 1);
            if (b64) {
              ragForgeDocs = ragForgeDocs.filter(function (d) { return d.title !== f.name; });
              ragForgeDocs.push({ title: f.name, pdf_base64: b64 });
            }
          } else {
            var body = String(rd.result || "");
            if (body) {
              ragForgeDocs = ragForgeDocs.filter(function (d) { return d.title !== f.name; });
              ragForgeDocs.push({ title: f.name, body: body });
            }
          }
          if (--pending === 0) render();
        };
        rd.onerror = function () { if (--pending === 0) render(); };
        if (isPdf) rd.readAsDataURL(f); else rd.readAsText(f);
      });
    };
    var rfFiles = document.getElementById("rf-files");
    if (rfFiles) {
      rfFiles.onclick = function (e) { e.stopPropagation(); };
      rfFiles.onchange = function () { readRagFiles(rfFiles.files); };
    }
    var rfDrop = document.getElementById("rf-drop");
    if (rfDrop) {
      rfDrop.onclick = function () { if (rfFiles) rfFiles.click(); };
      rfDrop.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (rfFiles) rfFiles.click(); } };
      rfDrop.ondragover = function (e) { e.preventDefault(); if (!ragDragOver) { ragDragOver = true; render(); } };
      rfDrop.ondragleave = function () { if (ragDragOver) { ragDragOver = false; render(); } };
      rfDrop.ondrop = function (e) { e.preventDefault(); ragDragOver = false; if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) readRagFiles(e.dataTransfer.files); else render(); };
    }
    var rfIconRows = function () { var el = document.getElementById("rf-icon"); return el ? el.value.split("\n").map(function (s) { return s.replace(/\s+$/, ""); }).filter(function (s) { return s.length; }) : []; };
    var rfForge = document.getElementById("rf-forge");
    if (rfForge) rfForge.onclick = function () {
      var nameEl = document.getElementById("rf-name");
      var descEl = document.getElementById("rf-desc");
      var dirEl = document.getElementById("rf-dir");
      var nm = (nameEl ? nameEl.value : "").trim();
      var ds = (descEl ? descEl.value : "").trim();
      if (ragEdit) {
        ragForgeMsg = "Saving…"; render();
        fetch("/api/rag/update-pack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: ragEdit.slug, name: nm, description: ds, documents: ragForgeDocs, icon: rfIconRows() }) })
          .then(function (r) { return r.json(); })
          .then(function (j) { if (j.ok) { ragMsg = "Saved — " + nm + " was re-indexed with the new document set" + (ragEdit && ragEdit.sourceKey ? " and is marked edited locally (it diverges from " + ragEdit.sourceKey + "). Export it to publish your version." : "."); ragEdit = null; ragEditPrefill = null; ragForgeDocs = []; ragPacksState = null; ragCatalog = null; ragTab = "packs"; } else { ragForgeMsg = j.error || "Saving failed."; } render(); })
          .catch(function () { ragForgeMsg = "The bridge didn't answer."; render(); });
        return;
      }
      ragForgeMsg = "Packaging…"; render();
      fetch("/api/rag/forge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nm, description: ds, source_dir: (dirEl ? dirEl.value : "").trim(), documents: ragForgeDocs, icon: rfIconRows() }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { ragForgeMsg = j.ok ? "Packaged — the pack is in rag-packs/, active and ready. Ask her something it knows, or list packs with /rag in chat." : (j.error || "Packaging failed."); if (j.ok) { ragForgeDocs = []; ragPacksState = null; ragTab = "packs"; } render(); })
        .catch(function () { ragForgeMsg = "The bridge didn't answer."; render(); });
    };
  } else if (view === "PersonaStudio") {
    wirePersonaStudio(mainEl);
  } else if (view === "ChipDeck") {
    if (CONFIG.backend === "live" && !deckData) {
      fetch("/api/deck").then(gateGuard).then(function (r) { return r.json(); }).then(function (j) { deckData = j; if (view === "ChipDeck") render(); }).catch(function () {});
    }
    var deckPost = function (path, body, done) {
      fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
        .then(function (r) { return r.json(); })
        .then(function (j) { done(j); deckData = null; wfData = null; ragPacksState = null; if (view === "ChipDeck") render(); })
        .catch(function () { deckMsg = "The bridge could not be reached."; render(); });
    };
    var deckInstallFile = function (file) {
      if (!file) return;
      var rd = new FileReader();
      rd.onload = function () {
        var b64 = String(rd.result || "").split(",")[1] || "";
        deckMsg = "Reading the picture…"; render();
        deckPost("/api/deck/install", { png: b64 }, function (j) { deckMsg = j.ok ? "Slotted in — " + (j.name || "the picture") + (j.version ? " v" + j.version : "") + " is in the binder now." : (j.error || "That picture could not be installed."); });
      };
      rd.readAsDataURL(file);
    };
    var dz = document.getElementById("deck-drop");
    if (dz) {
      dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.style.borderColor = "var(--accent)"; });
      dz.addEventListener("dragleave", function () { dz.style.borderColor = ""; });
      dz.addEventListener("drop", function (e) { e.preventDefault(); dz.style.borderColor = ""; var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; deckInstallFile(f); });
    }
    var dp = document.getElementById("deck-pick");
    if (dp) dp.onclick = function () { var f = document.getElementById("deck-file"); if (f) f.click(); };
    var df = document.getElementById("deck-file");
    if (df) df.onchange = function () { deckInstallFile(df.files && df.files[0]); };
    mainEl.querySelectorAll("[data-deckrun]").forEach(function (b) { b.onclick = function () { var slug = b.getAttribute("data-deckrun"); view = "Chat"; render(); sendChat("./" + slug); }; });
    mainEl.querySelectorAll("[data-deckstudio]").forEach(function (b) { b.onclick = function () { loadChipIntoStudio(b.getAttribute("data-deckstudio"), function () { view = "Chips"; chipsTab = "studio"; deckMsg = ""; render(); }, function (msg) { deckMsg = msg; render(); }); }; });
    mainEl.querySelectorAll("[data-deckuninstall]").forEach(function (b) { b.onclick = function () { var full = b.getAttribute("data-deckuninstall"); var lc = deckData && deckData.chips ? deckData.chips.filter(function (x) { return (x.sourceKey || ("local/" + String(x.file || "").replace(/.png$/i, ""))) === full; })[0] : null; if (lc && lc.locallyEdited && !window.confirm("This chip has local edits — uninstalling removes the cartridge and your edits with it. Uninstall anyway?")) return; deckPost("/api/chips/delete", { full_name: full }, function (j) { deckMsg = j.ok ? "Uninstalled — cartridge and record are gone." : (j.error || "Uninstall failed."); }); }; });
    mainEl.querySelectorAll("[data-deckunpair]").forEach(function (b) { b.onclick = function () { deckPost("/api/mesh/peers/remove", { nodeId: b.getAttribute("data-deckunpair") }, function (j) { deckMsg = j.ok ? "Unpaired — the card picture stays in the binder; the pairing is gone." : "Unpair failed."; }); }; });
    mainEl.querySelectorAll("[data-deckshardapply]").forEach(function (b) { b.onclick = function () { deckPost("/api/shards/apply", { slug: b.getAttribute("data-deckshardapply") }, function (j) { deckMsg = j.ok ? "Applied — the shard shapes her from the next turn, and its pill receipts it under her posts." : (j.error || "Apply refused."); }); }; });
    mainEl.querySelectorAll("[data-deckshardclear]").forEach(function (b) { b.onclick = function () { deckPost("/api/shards/apply", { slug: null }, function (j) { deckMsg = j.ok ? "Cleared — no shard is applied; she answers as herself, unadorned." : (j.error || "Clear failed."); }); }; });
    mainEl.querySelectorAll("[data-deckshardremove]").forEach(function (b) { b.onclick = function () { deckPost("/api/shards/remove", { slug: b.getAttribute("data-deckshardremove") }, function (j) { deckMsg = j.ok ? "Removed — the shard's file, index, and record are gone." : (j.error || "Remove failed."); }); }; });
    mainEl.querySelectorAll("[data-deckshardstudio]").forEach(function (b) { b.onclick = function () { openShardInStudio(b.getAttribute("data-deckshardstudio")); }; });
    mainEl.querySelectorAll("[data-deckragtoggle]").forEach(function (b) { b.onclick = function () { deckPost("/api/rag/toggle", { full_name: b.getAttribute("data-deckragtoggle"), active: !b.getAttribute("data-active") }, function (j) { deckMsg = j.ok ? "" : (j.error || "Toggle failed."); }); }; });
    mainEl.querySelectorAll("[data-deckragdelete]").forEach(function (b) { b.onclick = function () { deckPost("/api/rag/delete", { full_name: b.getAttribute("data-deckragdelete") }, function (j) { deckMsg = j.ok ? "Removed — the pack's documents and index are gone." : (j.error || "Remove failed."); }); }; });
  } else if (view === "Settings") {
    if (settingsTab === "system") { wireUpdaterFold(); wireDoorsSettings(); }
    if (settingsTab === "persona" || settingsTab === "engine") { if (!engineState) fetchEngineState(); wireEngineCards(); }
    mainEl.querySelectorAll("[data-settab]").forEach(function (b) { b.onclick = function () { settingsTab = b.getAttribute("data-settab"); render(); }; });
    if (settingsTab === "operator" || settingsTab === "persona") {
      // The two memory files' wiring (Build 6, #110; the handlers
      // are Build 4's, unchanged — same storage): Forget lives on
      // both tabs (each entry carries its true index in the one
      // list), the add row only on Operator, the leash and the
      // proposal queue only on Persona. Each handler
      // binds only where its element rendered.
      mainEl.querySelectorAll("[data-del]").forEach(function (b) { b.onclick = function () { var gone = memory[Number(b.getAttribute("data-del"))]; if (gone && gone.t) seatForgotten.push(gone.t); memory.splice(Number(b.getAttribute("data-del")), 1); persist(); render(); }; });
      var memAdd = document.getElementById("mem-add");
      if (memAdd) memAdd.onclick = function () { var inp = document.getElementById("mem-in"); var v = inp ? inp.value.trim() : ""; if (!v) return; memory.push({ t: v, o: "manual" }); persist(); render(); };
      mainEl.querySelectorAll("[data-memmode]").forEach(function (b) { b.onclick = function () { CONFIG.memoryMode = b.getAttribute("data-memmode") || "autonomous"; saveCfg(); render(); }; });
      mainEl.querySelectorAll("[data-memprop]").forEach(function (b) { b.onclick = function () { resolveProposalEverywhere(b.getAttribute("data-memprop"), true); }; });
      mainEl.querySelectorAll("[data-mempropno]").forEach(function (b) { b.onclick = function () { resolveProposalEverywhere(b.getAttribute("data-mempropno"), false); }; });
    }
    var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
    var saveVoice = function (patch) {
      if (CONFIG.backend !== "live") { voiceMsg = "Voice settings save through the live bridge — switch the backend to Live in Settings."; render(); return; }
      fetch("/api/voice/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) })
        .then(function (r) { return r.json(); })
        .then(function () { voiceState = null; refreshVoice(true); })
        .catch(function () { voiceMsg = "The settings couldn't be saved — the bridge didn't answer."; render(); });
    };
    var enSw = document.getElementById("v-enabled");
    if (enSw) enSw.onclick = function () { saveVoice({ enabled: !(voiceState ? voiceState.enabled : true) }); };
    var sttSel = document.getElementById("v-stt");
    if (sttSel) sttSel.onchange = function () { saveVoice({ stt_model: sttSel.value }); };
    var engSel = document.getElementById("v-engine");
    if (engSel) engSel.onchange = function () { saveVoice({ tts_engine: engSel.value, tts_voice: engSel.value === "piper" ? "en_US-lessac-medium" : "ff_siwis" }); };
    var voiceSel = document.getElementById("v-voice");
    if (voiceSel) voiceSel.onchange = function () { saveVoice({ tts_voice: voiceSel.value }); };
    var rateInp = document.getElementById("v-rate");
    if (rateInp) rateInp.onchange = function () { saveVoice({ rate: Number(rateInp.value) }); };
    var pitchInp = document.getElementById("v-pitch");
    if (pitchInp) pitchInp.onchange = function () { saveVoice({ pitch: Number(pitchInp.value) }); };
    // The call panel's wiring (Build 6, #113): bound here now
    // that the panel lives on this tab. Same ids, same handlers
    // the Voice view's branch carried; each binds only where
    // its element rendered, so they ride along harmlessly on
    // the tab's other renders. (The retired pointer card's
    // #voice-goto-settings binding went with the card.)
    var startBtn = document.getElementById("call-start");
    if (startBtn) startBtn.onclick = function () { startCall(); };
    var endBtn = document.getElementById("call-end");
    if (endBtn) endBtn.onclick = function () { endCall(); };
    var pttBtn = document.getElementById("call-ptt");
    if (pttBtn) pttBtn.onclick = function () { pttToggle("call"); };
    var sayBtn = document.getElementById("call-say");
    if (sayBtn) sayBtn.onclick = function () { var inp = document.getElementById("call-type"); var t = inp ? inp.value.trim() : ""; if (t) { if (inp) inp.value = ""; callNaviTurn(t); } };
    var typeInp = document.getElementById("call-type");
    if (typeInp) typeInp.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); var b = document.getElementById("call-say"); if (b) b.click(); } };
    var testBtn = document.getElementById("voice-test");
    if (testBtn) testBtn.onclick = function () {
      testBtn.textContent = "Synthesizing…"; testBtn.disabled = true;
      if (CONFIG.backend !== "live") { mockSpeak("Hey — it's me, Navi. This is the mock stand-in voice; the real one runs locally through the live bridge.").then(function () { render(); }); return; }
      fetch("/api/voice/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j.ok && j.audio_b64) return playWavB64(j.audio_b64); voiceMsg = j.error || "She couldn't speak just then."; })
        .catch(function () { voiceMsg = "The bridge didn't answer the voice test."; })
        .then(function () { render(); });
    };
    var speakRep = document.getElementById("v-speakreplies");
    if (speakRep) speakRep.onchange = function () { CONFIG.speakReplies = speakRep.checked; saveCfg(); };
    bind("gh-signin", ghSignInStart);
    bind("gh-complete", ghSignInCompleteMock);
    bind("gh-cancel", function () { ghStopPolling(); githubDevice = null; ghSetMsg("", false); render(); });
    bind("gh-signout", ghSignOut);
    bind("ra-signin", raSignInStart);
    bind("ra-retry", raRetry);
    bind("gh-retry-state", ghRetryState);
    bind("ra-link", raLink);
    bind("ra-unlink", raUnlink);
    bind("ra-cancel", raCancel);
    bind("ra-save-config", raSaveConfig);
    bind("ra-edit-config", function () { if (rowState) rowState._raEdit = true; render(); });
    bind("gh-settings-save", ghSaveBackupSettings);
    bind("gh-backup", ghBackupNow);
    bind("gh-backend-github", function () { ghSetBackend("github"); });
    bind("gh-backend-gitlab", function () { ghSetBackend("gitlab"); });
    bind("gl-grant-start", glGrantStart);
    bind("gl-grant-revoke", glGrantRevoke);
    bind("gl-retry-state", glRetryState);
    var scSw = document.getElementById("gh-sync-choice");
    if (scSw) scSw.onclick = function () { syncChoiceFlip(); };
    bind("gh-preview", ghImportPreview);
    bind("gh-apply", ghImportApply);
    bind("gh-badge-sync", ghBadgeSync);
    // Build 13 (#136/#150): the Account sync card's own badge
    // slot — the shared intake (badgeSlotFile), the same single
    // badge state the Operator room's slot feeds.
    var ghSlotBtn = document.getElementById("gh-badge-slot");
    var ghSlotFile = document.getElementById("gh-badge-file");
    if (ghSlotBtn && ghSlotFile) {
      ghSlotBtn.onclick = function () { ghSlotFile.click(); };
      ghSlotFile.addEventListener("change", function () {
        var f = ghSlotFile.files && ghSlotFile.files[0];
        ghSlotFile.value = "";
        if (!f) return;
        badgeSlotFile(f, function (okSlot, msg) { ghSetMsg(msg, !okSlot); render(); });
      });
    }
    var visSel = document.getElementById("gh-vis");
    var paintPubWarn = function () {
      var w = document.getElementById("gh-pubwarn");
      if (w) w.innerHTML = visSel && visSel.value === "public" ? "<div class='card' style='border-color:var(--red);color:var(--red);margin-top:8px'>A public backup repo puts her Soul and Memory documents on the open internet for anyone to read. Only choose this if you truly mean to publish them.</div>" : "";
    };
    if (visSel) { visSel.onchange = paintPubWarn; paintPubWarn(); }
    var th = document.getElementById("th");
    if (th) th.onchange = function () { CONFIG.theme = th.value; saveCfg(); applyTheme(); render(); };
    var lay = document.getElementById("lay");
    if (lay) lay.onchange = function () { setLayout(lay.value); };
    var mp = document.getElementById("motion-potato");
    if (mp) mp.onclick = function () { CONFIG.motion = CONFIG.motion === "potato" ? "full" : "potato"; saveCfg(); applyMotion(); render(); };
    mainEl.querySelectorAll("[data-uiscale]").forEach(function (b) { b.onclick = function () { CONFIG.uiScale = Number(b.getAttribute("data-uiscale")) || 1; saveCfg(); applyUiScale(); render(); }; });
    var opSave = document.getElementById("op-save");
    // The save also pushes the seat state, the way persist()
    // does, so /api/sync/seat writes cfg.operator_name and the seat
    // chip (which reads the registry's seatName, off operator_name)
    // follows the name the greeting already uses.
    if (opSave) opSave.onclick = function () { var inp = document.getElementById("op-name"); CONFIG.operatorName = inp ? inp.value.trim() : ""; saveCfg(); seatWriteThrough(); refreshSeedGreeting(); render(); };
    // Issue #116: the operator's picture and Operator Badge.
    var opPicPick = document.getElementById("op-pic-pick");
    var opPicFile = document.getElementById("op-pic-file");
    if (opPicPick && opPicFile) opPicPick.onclick = function () { opPicFile.click(); };
    if (opPicFile) opPicFile.onchange = function () {
      var f = opPicFile.files && opPicFile.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var cv = document.createElement("canvas"); cv.width = 256; cv.height = 256;
            var cx = cv.getContext("2d");
            var s = Math.max(256 / img.width, 256 / img.height);
            cx.drawImage(img, (256 - img.width * s) / 2, (256 - img.height * s) / 2, img.width * s, img.height * s);
            CONFIG.operatorPicture = cv.toDataURL("image/jpeg", 0.85);
          } catch (e) { CONFIG.operatorPicture = String(rd.result || ""); }
          saveCfg(); render();
        };
        img.onerror = function () { badgeMsg = "That file would not open as a picture."; render(); };
        img.src = String(rd.result || "");
      };
      rd.readAsDataURL(f);
    };
    var opPicClear = document.getElementById("op-pic-clear");
    if (opPicClear) opPicClear.onclick = function () { CONFIG.operatorPicture = ""; saveCfg(); render(); };
    var opFacePhoto = document.getElementById("op-badge-face-photo");
    if (opFacePhoto) opFacePhoto.onclick = function () { badgeFaceChoice = "photo"; render(); };
    var opFaceArt = document.getElementById("op-badge-face-art");
    if (opFaceArt) opFaceArt.onclick = function () { badgeFaceChoice = "art"; render(); };
    var opBadgeMint = document.getElementById("op-badge-mint");
    if (opBadgeMint) opBadgeMint.onclick = function () {
      refreshBadgeInfo();
      badgeMsg = "Minting your badge…"; render();
      var finishMint = function (faceImg) {
        badgeForge(faceImg, opName(), badgeNodeName, function (url) {
          if (url) { CONFIG.operatorBadge = url; badgeMsg = "Badge minted — it rides in your settings backup, and chat can wear its face."; }
          else badgeMsg = "The badge could not be minted in this browser.";
          saveCfg(); render();
        });
      };
      if (badgeFaceChoice === "photo" && CONFIG.operatorPicture) {
        var pim = new Image();
        pim.onload = function () { finishMint(pim); };
        pim.onerror = function () { finishMint(null); };
        pim.src = CONFIG.operatorPicture;
      } else finishMint(null);
    };
    var opBadgeExport = document.getElementById("op-badge-export");
    if (opBadgeExport) opBadgeExport.onclick = function () {
      if (!CONFIG.operatorBadge) return;
      var a = document.createElement("a");
      a.href = CONFIG.operatorBadge; a.download = "operator-badge.png"; a.click();
    };
    var opBadgeClear = document.getElementById("op-badge-clear");
    if (opBadgeClear) opBadgeClear.onclick = function () { CONFIG.operatorBadge = ""; badgeMsg = ""; saveCfg(); render(); };
    // Build 13 (#150): the Operator room's badge slot — a badge
    // minted on another machine slots here from its picture
    // file alone, into the same single badge state.
    refreshBadgeInfo();
    var opSlotBtn = document.getElementById("op-badge-slot");
    var opSlotFile = document.getElementById("op-badge-file");
    if (opSlotBtn && opSlotFile) {
      opSlotBtn.onclick = function () { opSlotFile.click(); };
      opSlotFile.addEventListener("change", function () {
        var f = opSlotFile.files && opSlotFile.files[0];
        opSlotFile.value = "";
        if (!f) return;
        badgeSlotFile(f, function (okSlot, msg) { badgeMsg = msg; render(); });
      });
    }
    // Hardware profile card: load the profile on first Settings open.
    if (!hardwareState) fetchHardware(true);
    // Prefill override inputs from the profile.
    var hwProf = hardwareState && hardwareState.profile ? hardwareState.profile : null;
    if (hwProf && hwProf.settings) {
      var hwSet = function (id, v) { var el = document.getElementById(id); if (el && v != null) el.value = v; };
      hwSet("hw-thr", hwProf.settings.threads); hwSet("hw-ctx", hwProf.settings.ctxSize); hwSet("hw-bat", hwProf.settings.batchSize); hwSet("hw-gpu", hwProf.settings.gpuLayers);
    }
    var hwSave = document.getElementById("hw-save");
    if (hwSave) hwSave.onclick = function () {
      if (CONFIG.backend !== "live") { hardwareMsg = "Overrides need the live bridge — switch Backend to Live."; render(); return; }
      var num = function (id) { var el = document.getElementById(id); return el ? parseInt(el.value, 10) : NaN; };
      fetch("/api/hardware/override", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ threads: num("hw-thr"), ctxSize: num("hw-ctx"), batchSize: num("hw-bat"), gpuLayers: num("hw-gpu") }) }).then(function (r) { return r.json(); }).then(function (j) { hardwareState = j; hardwareMsg = j && j.ok === false ? ("Override refused: " + (j.error || "invalid values")) : "Override saved — it applies the next time the model server starts."; render(); }).catch(function () { hardwareMsg = "The bridge did not answer — is it running?"; render(); });
    };
    var hwRedetect = document.getElementById("hw-redetect");
    if (hwRedetect) hwRedetect.onclick = function () {
      if (CONFIG.backend !== "live") { hardwareMsg = "Re-detect needs the live bridge — switch Backend to Live."; render(); return; }
      fetch("/api/hardware/redetect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) { return r.json(); }).then(function (j) { hardwareState = j; hardwareMsg = j && j.profile ? "Re-detected this machine and returned to auto settings — they apply the next time the model server starts." : "Re-detect failed: " + ((j && j.error) || "unknown error"); render(); }).catch(function () { hardwareMsg = "The bridge did not answer — is it running?"; render(); });
    };
    wireApexNode();
    wireMeshCard();
    var bootSettingsBtn = document.getElementById("boot-action-settings");
    if (bootSettingsBtn) bootSettingsBtn.onclick = function () { bootAction(); };
    if (settingsTab === "system" && !bootStateCache && !bootFetching && CONFIG.backend === "live") {
      bootFetching = true;
      fetch("/api/status").then(function (r) { return r.json(); }).then(function (j) { bootFetching = false; if (j && j.boot) { bootStateCache = j.boot; if (view === "Settings" && settingsTab === "system") render(); } }).catch(function () { bootFetching = false; });
    }
    wireDoorDevices();
    wireSudoCard();
    var savePersona = function () { saveCfg(); if (CONFIG.backend === "live") fetch("/api/persona", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ soul: CONFIG.soul, memory: CONFIG.memory }) }).catch(function () {}); };
    var soulSave = document.getElementById("soul-save");
    if (soulSave) soulSave.onclick = function () { var ta = document.getElementById("soul-doc"); if (ta) CONFIG.soul = ta.value; savePersona(); };
    var memSave = document.getElementById("memdoc-save");
    if (memSave) memSave.onclick = function () { var ta = document.getElementById("mem-doc"); if (ta) CONFIG.memory = ta.value; savePersona(); };
    // Row's Own Mode (v0.6.12e, #347): the flip the operator
    // sees is the bridge's stored answer, never a local guess —
    // the switch gate's page half. A refusal re-renders from
    // the last known state and names itself on the card.
    // The Feed switch (Build D): the flip the operator sees
    // is the bridge's stored answer, never a local guess —
    // the switch gate's page half. A refusal re-renders from
    // the last known state and names itself on the card.
    var rowsTgl = document.getElementById("feed-toggle");
    if (rowsTgl) rowsTgl.onclick = function () {
      var want = !rowsOwnOn();
      rowsOwnMsg = "";
      rowsOwnRev++;
      rowsOwnTogglePending = true;
      fetch("/api/settings/feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: want }) }).then(function (r) { return r.json(); }).then(function (j) {
        rowsOwnTogglePending = false;
        rowsOwnRev++;
        if (j && j.ok && j.feed) {
          rowsOwnState.enabled = !!j.feed.enabled;
          if (j.feed.enabled) fetchRowsOwn();
        } else rowsOwnMsg = (j && j.error) || "The bridge refused the flip.";
        render();
      }).catch(function () { rowsOwnTogglePending = false; rowsOwnRev++; rowsOwnMsg = "The bridge did not answer — the switch did not move."; render(); });
    };
    // The context-weight switch (Build D): the same
    // contract — the flip the operator sees is the bridge's
    // stored answer (the setting plus the measured counts),
    // never a local guess; a refusal re-renders from the
    // last known state and names itself on the card.
    var rowsLightTgl = document.getElementById("contextweight-toggle");
    if (rowsLightTgl) rowsLightTgl.onclick = function () {
      var want = !(rowsLightState && rowsLightState.light);
      rowsLightMsg = "";
      rowsLightRev++;
      rowsLightTogglePending = true;
      fetch("/api/settings/context-weight", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ light: want }) }).then(function (r) { return r.json(); }).then(function (j) {
        rowsLightTogglePending = false;
        rowsLightRev++;
        if (j && j.ok && j.contextWeight) rowsLightState = j.contextWeight;
        else rowsLightMsg = (j && j.error) || "The bridge refused the flip.";
        render();
      }).catch(function () { rowsLightTogglePending = false; rowsLightRev++; rowsLightMsg = "The bridge did not answer — the switch did not move."; render(); });
    };
    // Row content notifications (v0.7.8e, #419): the same
    // switch-gate contract as the toggle above — the flip
    // posts the want, the card re-renders from the bridge's
    // answer (the setting that now stands), and a refusal
    // keeps the last known state and names itself on the
    // card. The race guard is rowsLightRev's shape.
    var rowContentTgl = document.getElementById("rowcontent-toggle");
    if (rowContentTgl) rowContentTgl.onclick = function () {
      var want = !(rowContentState && rowContentState.enabled);
      rowContentMsg = "";
      rowContentRev++;
      rowContentTogglePending = true;
      fetch("/api/settings/row-content-notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: want }) }).then(function (r) { return r.json(); }).then(function (j) {
        rowContentTogglePending = false;
        rowContentRev++;
        if (j && j.ok && j.notify) rowContentState = j.notify;
        else rowContentMsg = (j && j.error) || "The bridge refused the flip.";
        render();
      }).catch(function () { rowContentTogglePending = false; rowContentRev++; rowContentMsg = "The bridge did not answer \u2014 the switch did not move."; render(); });
    };
    // Seat switch (v0.7.9e, #426): the switch posts the typed
    // door code — a blank code never posts — and on the
    // bridge's ok the page reloads into the new seat's own
    // session; a refusal names itself on the seat card, the
    // seat unmoved. seatSwitchPending makes a double-click
    // during the POST a no-op, and holds the status poll's
    // seat slice off while the switch is in flight.
    document.querySelectorAll("[data-seat-switch]").forEach(function (b) { b.onclick = function () {
      if (seatSwitchPending) return;
      var account = b.getAttribute("data-seat-switch");
      var inp = document.getElementById("seat-code-" + account);
      var code = inp ? inp.value.trim() : "";
      if (!code) { seatMsg = "Type the seat's door code first \u2014 a blank code opens nothing."; render(); return; }
      seatMsg = "";
      seatRev++;
      seatSwitchPending = true;
      fetch("/api/seat/switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code }) }).then(function (r) { return r.json(); }).then(function (j) {
        seatSwitchPending = false;
        seatRev++;
        if (j && j.ok) { window.location.reload(); return; }
        seatMsg = (j && j.error) || "The bridge refused the switch.";
        render();
      }).catch(function () { seatSwitchPending = false; seatRev++; seatMsg = "The bridge did not answer \u2014 the seat did not change."; render(); });
    }; });
    // Shotgun's door code (v0.7.9e, #426): Show and Regenerate
    // ride /api/seat/code for account "ciel" — from the
    // operator's seat he tends her code, from her seat she
    // tends her own. The returned code renders into the row
    // (seatCodeShown); a regen stands the new code with the
    // note that the old one no longer opens her seat, and a
    // refusal lands in seatMsg on the same card.
    document.querySelectorAll("[data-seat-code-act]").forEach(function (b) { b.onclick = function () {
      var act = b.getAttribute("data-seat-code-act");
      fetch("/api/seat/code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account: "ciel", act: act }) }).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.ok && j.code) { seatCodeShown = j.code; seatCodeNote = act === "regen" ? "Regenerated \u2014 the old code no longer opens her seat." : ""; seatMsg = ""; }
        else seatMsg = (j && j.error) || "The bridge refused that.";
        render();
      }).catch(function () { seatMsg = "The bridge did not answer \u2014 the code did not change."; render(); });
    }; });
    mainEl.querySelectorAll("[data-inst]").forEach(function (b) { b.onclick = function () { var n = b.getAttribute("data-inst"); if ((CONFIG.installed || []).indexOf(n) < 0) { CONFIG.installed = (CONFIG.installed || []).concat([n]); saveCfg(); } render(); }; });
    mainEl.querySelectorAll("[data-uninst]").forEach(function (b) { b.onclick = function () { var n = b.getAttribute("data-uninst"); CONFIG.installed = (CONFIG.installed || []).filter(function (x) { return x !== n; }); saveCfg(); render(); }; });
    var cmdAdd = document.getElementById("cmd-add");
    if (cmdAdd) cmdAdd.onclick = function () { var inp = document.getElementById("cmd-custom"); var n = inp ? inp.value.trim().toLowerCase().replace(/[^a-z0-9-]/g, "") : ""; if (n && (CONFIG.installed || []).indexOf(n) < 0) { CONFIG.installed = (CONFIG.installed || []).concat([n]); saveCfg(); } render(); };
  } else if (view === "Guardian") {
    // Guardian wiring (Build 14, #156): the Save button posts
    // the full settings object and the view re-renders from
    // the state the bridge returns; the poll starts here, in
    // the view's own wiring, and render() stops it the moment
    // the view changes.
    var guardianSaveBtn = document.getElementById("guardian-save");
    if (guardianSaveBtn) guardianSaveBtn.onclick = function () { guardianSaveSettings(); };
    guardianStartPolling();
  } else if (view === "GitHub") {
    var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
    bind("gh-tab-overview", function () { githubTab = "overview"; if (!githubPulse && !githubPulseFetching) fetchGithubPulse(false); render(); });
    bind("gh-tab-issues", function () { githubTab = "issues"; if (!githubIssues && !githubIssuesFetching) fetchGithubIssues(false); render(); });
    bind("gh-tab-roadmap", function () { githubTab = "roadmap"; openGithubPageWindow("roadmap"); render(); });
    bind("gh-tab-discussions", function () { githubTab = "discussions"; openGithubPageWindow("discussions"); render(); });
    bind("gh-webview-open", function () { openGithubPageWindow(githubTab); });
    mainEl.querySelectorAll("[data-gh-open]").forEach(function (b) { b.onclick = function () { var u = b.getAttribute("data-gh-open"); if (u && (u.indexOf("https://github.com/") === 0 || u.indexOf("https://github.com/users/") === 0)) openExternal(u); }; });
    bind("gh-pulse-refresh", function () { githubPulseError = ""; fetchGithubPulse(true); });
    bind("gh-issues-refresh", function () { githubIssuesError = ""; fetchGithubIssues(true); });
    bind("gh-repo", function () { openExternal(NAVI_REPO_URL); });
    bind("gh-issues-page", function () { openExternal(NAVI_REPO_URL + "/issues"); });
    bind("gh-legacy", function () { openExternal("https://github.com/SaintsSec/Navi"); });
    mainEl.querySelectorAll("[data-gh-issue]").forEach(function (b) { b.onclick = function () { var u = b.getAttribute("data-gh-issue"); if (!u || u.indexOf("https://github.com/") !== 0) return; var m = /^https:\/\/github\.com\/AlexKollar\/Apex\/issues\/(\d+)$/.exec(u); if (m && docsInShell()) { openGithubIssueWindow(m[1], u); return; } openExternal(u); }; });
    if (githubTab === "overview" && !githubPulse && !githubPulseFetching && Date.now() - githubPulseFailedAt > 30000) fetchGithubPulse(true);
    if (githubTab === "issues" && !githubIssues && !githubIssuesFetching && Date.now() - githubIssuesFailedAt > 30000) fetchGithubIssues(true);
  }
  if (view === "Chips" || view === "RAG") {
    // Publish to GitHub + README editing (packs and chips, one loop).
    function pubStore(kind) { return kind === "rag" ? ragPub : chipPub; }
    function readmeStore(kind) { return kind === "rag" ? ragReadmeEd : chipReadmeEd; }
    function pubVersion(kind, key) {
      var id = kind === "rag" ? "ragver-" + key : "chipver-" + String(key).replace(/\.png$/i, "");
      var el = document.getElementById(id);
      return (el && el.value.trim()) || "0.1.0";
    }
    mainEl.querySelectorAll("[data-ragpub]").forEach(function (b) { b.onclick = function () { var slug = b.getAttribute("data-ragpub"); var p = (ragPacksState || []).find(function (x) { return x.slug === slug; }); ragPub[slug] = ragPub[slug] && ragPub[slug].open ? { open: false } : { open: true, repo: repoSlug(p ? p.name : slug) }; render(); }; });
    mainEl.querySelectorAll("[data-chippub]").forEach(function (b) { b.onclick = function () { var file = b.getAttribute("data-chippub"); var c = wfData && wfData.chips ? wfData.chips.find(function (x) { return x.file === file; }) : null; chipPub[file] = chipPub[file] && chipPub[file].open ? { open: false } : { open: true, repo: repoSlug(c ? c.name : String(file).replace(/\.png$/i, "")) }; render(); }; });
    mainEl.querySelectorAll("[data-pubrepo]").forEach(function (inp) { inp.oninput = function () { var parts = inp.getAttribute("data-pubrepo").split(":"); var st = pubStore(parts[0])[parts.slice(1).join(":")]; if (st) st.repo = inp.value; }; });
    mainEl.querySelectorAll("[data-pubgo]").forEach(function (b) { b.onclick = function () { var parts = b.getAttribute("data-pubgo").split(":"); var kind = parts[0]; var key = parts.slice(1).join(":"); var st = pubStore(kind)[key]; if (!st) return; st.busy = true; st.msg = ""; st.err = ""; render(); var url = kind === "rag" ? "/api/rag/publish" : "/api/chips/publish"; var body = kind === "rag" ? { slug: key, version: pubVersion(kind, key), repo_name: st.repo } : { file: key, version: pubVersion(kind, key), repo_name: st.repo }; fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) { st.busy = false; if (j.ok) { st.msg = (j.created ? "Repo created: " : "Repo updated: ") + (j.repo || st.repo) + (j.release ? " — release " + j.release.tag + " is published" + (j.release.asset ? ", with " + j.release.asset + " attached" : "") + "." : " — files uploaded.") + (j.assetSkipped ? " " + j.assetSkipped : ""); st.url = (j.release && j.release.url) || j.repoUrl || ""; st.err = ""; } else { st.err = j.error || "Publish failed."; } render(); }).catch(function () { st.busy = false; st.err = "The bridge didn't answer."; render(); }); }; });
    function openReadme(kind, key) { var st = readmeStore(kind)[key]; if (st && st.open) { readmeStore(kind)[key] = { open: false }; render(); return; } readmeStore(kind)[key] = { open: true, loading: true, preview: true, text: "", edited: false, msg: "", err: "" }; render(); var url = kind === "rag" ? "/api/rag/readme" : "/api/chips/readme"; var body = kind === "rag" ? { slug: key, version: pubVersion(kind, key) } : { file: key, version: pubVersion(kind, key) }; fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) { var cur = readmeStore(kind)[key]; if (!cur || !cur.open) return; cur.loading = false; if (j.ok) { cur.text = j.readme || ""; cur.edited = !!j.edited; } else { cur.err = j.error || "The README could not be loaded."; } render(); }).catch(function () { var cur = readmeStore(kind)[key]; if (cur) { cur.loading = false; cur.err = "The bridge didn't answer."; render(); } }); }
    mainEl.querySelectorAll("[data-ragreadme]").forEach(function (b) { b.onclick = function () { openReadme("rag", b.getAttribute("data-ragreadme")); }; });
    mainEl.querySelectorAll("[data-chipreadme]").forEach(function (b) { b.onclick = function () { openReadme("chip", b.getAttribute("data-chipreadme")); }; });
    mainEl.querySelectorAll("[data-readmearea]").forEach(function (ta) { var pre = ta.parentElement ? ta.parentElement.querySelector("pre") : null; ta.oninput = function () { var parts = ta.getAttribute("data-readmearea").split(":"); var st = readmeStore(parts[0])[parts.slice(1).join(":")]; if (st) st.text = ta.value; if (pre) { pre.innerHTML = highlightMd(ta.value) + "\n"; pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; } }; ta.onscroll = function () { if (pre) { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; } }; });
    // Press-inside opens the README editor (v0.5.11e,
    // #284): the README opens rendered, like every MD
    // document in Apex now; a press in its text swaps to
    // the editor, and Save returns it to the viewer.
    // Presses on links and buttons inside keep their acts.
    mainEl.querySelectorAll("[data-readmepress]").forEach(function (pv) { pv.onclick = function (ev) { var t = ev.target; if (t.closest && t.closest("a, button, input, select, textarea, label")) return; var parts = pv.getAttribute("data-readmepress").split(":"); var st = readmeStore(parts[0])[parts.slice(1).join(":")]; if (st) { st.preview = false; render(); mainEl.querySelectorAll("[data-readmearea]").forEach(function (ta) { if (ta.getAttribute("data-readmearea") === pv.getAttribute("data-readmepress")) ta.focus(); }); } }; });
    mainEl.querySelectorAll("[data-readmesave]").forEach(function (b) { b.onclick = function () { var parts = b.getAttribute("data-readmesave").split(":"); var kind = parts[0]; var key = parts.slice(1).join(":"); var st = readmeStore(kind)[key]; if (!st) return; var url = kind === "rag" ? "/api/rag/readme-save" : "/api/chips/readme-save"; var body = kind === "rag" ? { slug: key, readme: st.text } : { file: key, readme: st.text }; fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) { if (j.ok) { st.edited = true; st.preview = true; st.msg = "Saved — this README now ships with it."; st.err = ""; } else { st.err = j.error || "Save failed."; } render(); }).catch(function () { st.err = "The bridge didn't answer."; render(); }); }; });
    mainEl.querySelectorAll("[data-readmerestore]").forEach(function (b) { b.onclick = function () { var parts = b.getAttribute("data-readmerestore").split(":"); var kind = parts[0]; var key = parts.slice(1).join(":"); var url = kind === "rag" ? "/api/rag/readme-restore" : "/api/chips/readme-restore"; var body = kind === "rag" ? { slug: key } : { file: key }; fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function () { readmeStore(kind)[key] = { open: false }; openReadme(kind, key); }).catch(function () { render(); }); }; });
    mainEl.querySelectorAll("[data-readmeclose]").forEach(function (b) { b.onclick = function () { var parts = b.getAttribute("data-readmeclose").split(":"); readmeStore(parts[0])[parts.slice(1).join(":")] = { open: false }; render(); }; });
  }
}
