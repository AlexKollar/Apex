"use strict";
// boot.js: Runs at load, last: the live-mode boot.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

// In live mode, pick up persona edits made directly to the config
// files since the app last ran — and start the chip catalog search
// in the background, so the Navi User Repo list has auto-populated by
// the time the Chips screen is opened.
if (CONFIG.backend === "live") {
  loadChipCatalog();
  hydrateChatsFromServer();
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
