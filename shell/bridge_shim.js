(function () {
  // Apex — the Python shell's bridge shim (v0.10.0e).
  //
  // Injected at document start into the dashboard the shell
  // serves itself. It stands up the exact surface the page
  // has always tested for — window.__TAURI__.core.invoke —
  // over WebKit's script-message handler, so docsInShell()
  // is true in her window and the docs pop-out, its dock
  // poll, and the shell's own acts ride the same invoke door
  // the Tauri shell served. There is no ACL here and no
  // remote origin: the shell loads only this page, and the
  // command set on the other side is closed and narrow.
  //
  // A refused invoke rejects with the shell's own words
  // (a string), exactly as the Rust commands' Result errors
  // did — the page names them on the card (docsErrText).
  //
  // __APEX_SHELL__ is the Python shell's own flag: ptt:true
  // tells the page the shell holds the mic natively
  // (shellPttRoad), a road neither the Tauri shell nor a
  // browser ever advertises.
  if (window.__TAURI__ && window.__TAURI__.core &&
      typeof window.__TAURI__.core.invoke === "function") return;
  var pending = {};
  var nextId = 1;
  window.__apexShellResolve = function (id, ok, value) {
    var p = pending[id];
    if (!p) return;
    delete pending[id];
    if (ok) p.resolve(value === undefined ? null : value);
    else p.reject(typeof value === "string" ? value : String(value));
  };
  function invoke(cmd, args) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      try {
        window.webkit.messageHandlers.apexShell.postMessage(
          JSON.stringify({ id: id, cmd: cmd, args: args || {} }));
      } catch (e) {
        delete pending[id];
        reject(String(e && e.message ? e.message : e));
      }
    });
  }
  window.__TAURI__ = { core: { invoke: invoke } };
  window.__APEX_SHELL__ = { python: true, ptt: true, shell: "0.10.2" };
})();
