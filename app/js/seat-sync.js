"use strict";
// seat-sync.js: The Quick Sync card and the seat's state across machines.

// --- Quick Sync card (0.2.0e Build 3, #176) -------------------------
// The Sync control in Utilities opens nothing: it pops this
// card and runs the round (pull + converge + push over the backup
// repo, on the Operator identity). Essentials only — the state,
// what moved, the route actually used, at most one action. A
// success dismisses itself after five seconds (tap-away sooner);
// a held, failed, or Needs-your-eyes card NEVER auto-dismisses.
var syncCardState = { last: null, resting: null, timer: null, direction: "" };
function ensureSyncCard() {
  if (document.getElementById("syncCard")) return;
  var shade = document.createElement("div");
  shade.id = "syncShade";
  shade.style.display = "none";
  shade.addEventListener("click", closeSyncCard);
  var card = document.createElement("div");
  card.id = "syncCard";
  card.style.display = "none";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Sync");
  card.innerHTML = "<div class='sc-head'><div class='sc-title'>Sync</div><button type='button' class='sc-x' id='scClose' aria-label='Close the sync card'>×</button></div><div id='scBody'></div>";
  document.body.appendChild(shade);
  document.body.appendChild(card);
  document.getElementById("scClose").addEventListener("click", closeSyncCard);
}
function syncAgoText(epoch) {
  if (!epoch) return "";
  var s = Math.max(0, Math.floor(Date.now() / 1000 - epoch));
  if (s < 45) return "just now";
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return Math.round(s / 86400) + " d ago";
}
// --- The seat (v0.3.0e Build 1, #200) ------------------------------
// A window notes itself to the bridge when it opens. Its seat
// state — her memory entries, the operator's picture and badge,
// the things that have always lived in this page's own storage —
// rides up; the bridge merges it into the account's seat state
// and, under the same session-gap + debounce discipline the DHD
// door uses, fires the refresh pull a long-lived bridge would
// otherwise only ever run at its own boot. When a pull lands
// (the sync state's clock advances), the window re-reads its
// chats and cases, so a conversation started at another seat is
// simply there — the desk side of picking it up on the phone,
// and the phone side of picking it up at the desk. The bridge
// answers every note with the converged seat state, and the
// window adopts it.
var seatKey = "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
var seatAck = { operatorPicture: "", operatorBadge: "", operatorName: "" };
var seatPendingStamps = { pictureAt: 0, badgeAt: 0, nameAt: 0 };
// v0.5.1e (#256): the facts this window has forgotten since the
// last seat push — the bridge records each as a tombstone, so
// the forget lands on every seat and a stale copy cannot
// resurrect it. Cleared only when a push carries them.
var seatForgotten = [];
var seatWatchTimer = null;

function seatFactKey(t) { return String(t || "").toLowerCase().replace(/\s+/g, " ").trim(); }

function seatStateOut() {
  var pic = CONFIG.operatorPicture || "";
  var badge = CONFIG.operatorBadge || "";
  var name = CONFIG.operatorName || "";
  if (pic && pic !== seatAck.operatorPicture && !seatPendingStamps.pictureAt) seatPendingStamps.pictureAt = Date.now() / 1000;
  if (badge && badge !== seatAck.operatorBadge && !seatPendingStamps.badgeAt) seatPendingStamps.badgeAt = Date.now() / 1000;
  if (name && name !== seatAck.operatorName && !seatPendingStamps.nameAt) seatPendingStamps.nameAt = Date.now() / 1000;
  return {
    entries: memory.map(function (m) { return { t: m.t, o: m.o }; }),
    operatorPicture: pic, operatorBadge: badge,
    pictureAt: seatPendingStamps.pictureAt, badgeAt: seatPendingStamps.badgeAt,
    operatorName: name, nameAt: seatPendingStamps.nameAt,
    forgotten: seatForgotten.map(function (t) { return { t: t }; })
  };
}

function seatOrigin(o) {
  // The page's origin vocabulary, with the bridge's legacy
  // stamps folded back into it — an entry's origin is part of
  // the fact, and it survives the road in its own words.
  if (o === "manual" || o === "trigger" || o === "autonomous" || o === "correction") return o;
  if (o === "auto") return "autonomous";
  return "manual";
}

function adoptSeat(seat) {
  if (!seat || typeof seat !== "object") return;
  var changed = false;
  if (Array.isArray(seat.entries)) {
    // v0.5.1e (#256): the bridge's seat state is the truth and
    // this list is its cache. Every adopt answers a push that
    // carried this window's whole list up first, so the
    // converged answer may REPLACE the cache outright —
    // arrivals land, and a fact forgotten on another seat
    // leaves here too, instead of unioning forever under a
    // stale local copy. (Through v0.4.10e the adopt only ever
    // added, which is why each seat kept its own list.)
    var converged = [];
    seat.entries.forEach(function (e) {
      if (e && e.t) converged.push({ t: String(e.t), o: seatOrigin(e.o) });
    });
    var before = JSON.stringify(memory.map(function (m) { return [m.t, m.o]; }));
    var after = JSON.stringify(converged.map(function (m) { return [m.t, m.o]; }));
    if (before !== after) { memory = converged; changed = true; }
  }
  if (typeof seat.operatorName === "string" && seat.operatorName && seat.operatorName !== (CONFIG.operatorName || "")) {
    // The name is a single value, last-writer-wins by stamp —
    // adopt the converged name unless this window holds a
    // newer unsent change of its own.
    if (!seatPendingStamps.nameAt || (typeof seat.nameAt === "number" && seat.nameAt >= seatPendingStamps.nameAt)) {
      CONFIG.operatorName = seat.operatorName; seatPendingStamps.nameAt = 0; changed = true;
    }
  }
  if (seat.operatorName && seat.operatorName === (CONFIG.operatorName || "")) { seatAck.operatorName = seat.operatorName; seatPendingStamps.nameAt = 0; }
  if (typeof seat.operatorPicture === "string" && seat.operatorPicture && seat.operatorPicture !== (CONFIG.operatorPicture || "")) { CONFIG.operatorPicture = seat.operatorPicture; changed = true; }
  if (typeof seat.operatorBadge === "string" && seat.operatorBadge && seat.operatorBadge !== (CONFIG.operatorBadge || "")) { CONFIG.operatorBadge = seat.operatorBadge; changed = true; }
  if (seat.operatorPicture) seatAck.operatorPicture = seat.operatorPicture;
  if (seat.operatorBadge) seatAck.operatorBadge = seat.operatorBadge;
  if (seatPendingStamps.pictureAt && seatAck.operatorPicture === (CONFIG.operatorPicture || "")) seatPendingStamps.pictureAt = 0;
  if (seatPendingStamps.badgeAt && seatAck.operatorBadge === (CONFIG.operatorBadge || "")) seatPendingStamps.badgeAt = 0;
  if (changed) { saveCfg(); persist(); render(); }
}

var seatPushTimer = null;
var seatPushSig = "";
function seatWriteThrough() {
  if (CONFIG.backend !== "live") return;
  if (seatPushTimer) return;
  seatPushTimer = setTimeout(function () {
    seatPushTimer = null;
    var out = seatStateOut();
    var sig = JSON.stringify([out.entries, out.operatorName, out.operatorPicture ? "pic" : "", out.operatorBadge ? "badge" : ""]);
    if (sig === seatPushSig && !seatForgotten.length) return;
    var sentForgotten = seatForgotten.length;
    fetch("/api/sync/seat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seat: out, seatKey: seatKey }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        seatPushSig = sig;
        // Only the forgets this push actually carried are
        // cleared — one recorded mid-flight rides the next.
        seatForgotten.splice(0, sentForgotten);
        if (seatPendingStamps.nameAt && seatAck.operatorName === (CONFIG.operatorName || "")) seatPendingStamps.nameAt = 0;
        if (j && j.seat) adoptSeat(j.seat);
      }).catch(function () {});
  }, 900);
}

function noteSeat() {
  if (CONFIG.backend !== "live") return;
  fetch("/api/sync").then(function (r) { return r.json(); }).then(function (before) {
    var epoch0 = (before && before.lastSyncEpoch) || 0;
    fetch("/api/sync/seat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seat: seatStateOut(), seatKey: seatKey }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.seat) adoptSeat(j.seat);
        // Watch the sync clock for the pull this note set in
        // motion: a handful of checks over a few minutes, then
        // stop — a window, not a polling daemon.
        var tries = 0;
        if (seatWatchTimer) clearInterval(seatWatchTimer);
        seatWatchTimer = setInterval(function () {
          tries += 1;
          if (tries > 9) { clearInterval(seatWatchTimer); seatWatchTimer = null; return; }
          fetch("/api/sync").then(function (r) { return r.json(); }).then(function (s) {
            if (s && (s.lastSyncEpoch || 0) > epoch0) {
              clearInterval(seatWatchTimer); seatWatchTimer = null;
              hydrateChatsFromServer();
              casesState = null; caseDetailState = null;
              fetch("/api/sync/seat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seat: seatStateOut(), seatKey: seatKey }) })
                .then(function (r) { return r.json(); })
                .then(function (j2) { if (j2 && j2.seat) adoptSeat(j2.seat); })
                .catch(function () {});
              render();
            }
          }).catch(function () {});
        }, 20000);
      }).catch(function () {});
  }).catch(function () {});
}

function openSyncCard() {
  ensureSyncCard();
  document.getElementById("syncShade").style.display = "block";
  document.getElementById("syncCard").style.display = "block";
  if (CONFIG.backend !== "live") { runSyncRound(""); return; }
  // v0.6.2e (#303): the override — with the setting on (its
  // default), a press offers Send / Receive before anything
  // moves; with it off, the press runs the legacy full round
  // at once, exactly as it always did. The setting is the
  // bridge's word, read fresh on every open.
  fetch("/api/sync").then(function (r) { return r.json(); }).then(function (j) {
    syncCardState.resting = j;
    if (j && j.choiceOnPress === false) runSyncRound("");
    else renderSyncCard({ state: "choice" });
  }).catch(function () { renderSyncCard({ state: "choice" }); });
}
// The override setting's page half (v0.6.2e, #303): the
// bridge's stored choice, fetched from GET /api/sync and
// flipped only through its settings door — the page never
// holds a private copy of the truth.
var syncChoiceState = null, syncChoiceFetching = false, syncChoiceMsg = "";
function fetchSyncChoice() {
  if (CONFIG.backend !== "live") { syncChoiceState = true; return; }
  syncChoiceFetching = true;
  fetch("/api/sync").then(function (r) { return r.json(); }).then(function (j) {
    syncChoiceFetching = false;
    if (j && typeof j.choiceOnPress === "boolean") { syncChoiceState = j.choiceOnPress; if (view === "Settings") render(); }
  }).catch(function () { syncChoiceFetching = false; });
}
function syncChoiceFlip() {
  var want = !(syncChoiceState !== false);
  if (CONFIG.backend !== "live") { syncChoiceState = want; syncChoiceMsg = ""; render(); return; }
  fetch("/api/settings/sync-choice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ choiceOnPress: want }) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && j.ok) { syncChoiceState = j.choiceOnPress; syncChoiceMsg = ""; }
      else syncChoiceMsg = (j && j.error) || "The bridge refused the change — the setting stands as it was.";
      render();
    })
    .catch(function () { syncChoiceMsg = "The bridge did not answer — the setting stands as it was."; render(); });
}
function closeSyncCard() {
  if (syncCardState.timer) { clearTimeout(syncCardState.timer); syncCardState.timer = null; }
  var shade = document.getElementById("syncShade");
  var card = document.getElementById("syncCard");
  if (shade) shade.style.display = "none";
  if (card) card.style.display = "none";
}
function runSyncRound(direction) {
  if (syncCardState.timer) { clearTimeout(syncCardState.timer); syncCardState.timer = null; }
  syncCardState.direction = direction || "";
  if (CONFIG.backend !== "live") {
    renderSyncCard({ state: "mock" });
    return;
  }
  renderSyncCard({ state: "working", direction: syncCardState.direction });
  var body = { openChatId: (typeof activeChatId !== "undefined" ? activeChatId : ""), seat: seatStateOut() };
  if (syncCardState.direction) body.direction = syncCardState.direction;
  fetch("/api/sync/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) {
    syncCardState.last = j;
    if (j && j.seat) adoptSeat(j.seat);
    renderSyncCard(j || { state: "held", error: "The bridge answered without a verdict — the round is held." });
    if (j && (j.state === "partial" || (j.ok && ((j.pulledChats || 0) > 0 || (j.caseFilesPulled || 0) > 0 || (j.deckFilesPulled || 0) > 0 || (j.docsPulled || 0) > 0 || (j.entriesPulled || 0) > 0 || (j.cardsImported || 0) > 0 || j.seatChanged || (j.needsEyes || []).length)))) {
      hydrateChatsFromServer();
      if (typeof view !== "undefined" && view === "CaseFiles") { casesState = null; caseDetailState = null; render(); }
    }
  }).catch(function () {
    renderSyncCard({ state: "held", error: "Can't reach the bridge — the round is held; the next trigger retries it." });
  });
}
function syncMovedHtml(j) {
  function n(count, one, many) { return count + " " + (count === 1 ? one : many); }
  var bits = [];
  if (j.pulledChats) bits.push(n(j.pulledChats, "chat", "chats") + " pulled");
  if (j.pushedChats) bits.push(n(j.pushedChats, "chat", "chats") + " pushed");
  if (j.filesWritten) bits.push(n(j.filesWritten, "file", "files") + " published");
  if (j.caseFilesPulled) bits.push(n(j.caseFilesPulled, "case file", "case files") + " pulled");
  if (j.deckFilesPulled) bits.push(n(j.deckFilesPulled, "deck file", "deck files") + " pulled");
  if (j.cardsImported) bits.push(n(j.cardsImported, "card", "cards") + " taken in");
  if (j.docsPulled) bits.push(n(j.docsPulled, "document", "documents") + " pulled");
  if (j.entriesPulled) bits.push(n(j.entriesPulled, "memory entry", "memory entries") + " pulled");
  if (j.entriesRemoved) bits.push(n(j.entriesRemoved, "memory entry", "memory entries") + " forgotten");
  if (j.seatChanged) bits.push("your picture or badge updated");
  if (j.removed) bits.push(n(j.removed, "deletion", "deletions") + " carried");
  var s = bits.length ? bits.join(" · ") : "Nothing moved — already in step.";
  if (j.openIncluded) s += "<br>The thread on screen is in this round.";
  return s;
}
function renderSyncCard(j) {
  ensureSyncCard();
  var body = document.getElementById("scBody");
  if (!body) return;
  if (syncCardState.timer) { clearTimeout(syncCardState.timer); syncCardState.timer = null; }
  var h = "";
  if (j.state === "choice") {
    h = "<div class='sc-state'>Sync — your call</div><div class='sc-moved'>Move now, in the direction you name — not at the cadence's pace. The full round still runs on its own occasions either way.</div>" +
      "<div class='row' style='margin-top:8px;gap:8px'><button type='button' class='sc-act' data-sync-dir='send' style='min-height:44px'>Send a sync</button><button type='button' class='sc-act' data-sync-dir='receive' style='min-height:44px'>Receive a sync</button></div>" +
      "<div class='sc-moved' style='margin-top:8px'><b>Send</b> publishes this seat's set and pulls nothing down. <b>Receive</b> pulls the converged set and publishes nothing.</div>";
  } else if (j.state === "working") {
    if (j.direction === "send") h = "<div class='sc-state'>Sending…</div><div class='sc-moved'>Publishing this seat's set — nothing comes down.</div>";
    else if (j.direction === "receive") h = "<div class='sc-state'>Receiving…</div><div class='sc-moved'>Pulling the converged set — nothing goes up.</div>";
    else h = "<div class='sc-state'>Syncing…</div><div class='sc-moved'>Pulling, converging, pushing — one round, both ways.</div>";
  } else if (j.state === "mock") {
    h = "<div class='sc-state'>Sync runs over the live bridge</div><div class='sc-moved'>This window is in Mock backend mode (Settings → System), so no round runs from here. Switch to Live and one tap moves your chats, Case Files, the ChipDeck, her Soul and memory, and your seat between your machines.</div>";
  } else if (j.state === "synced") {
    var dirWord = j.direction === "send" ? "Sent" : (j.direction === "receive" ? "Received" : "Synced");
    var moved = (j.direction && j.message) ? esc(j.message) : syncMovedHtml(j);
    h = "<div class='sc-state'>" + dirWord + " · just now</div><div class='sc-moved'>" + moved + "</div>";
  } else if (j.state === "eyes") {
    h = "<div class='sc-state' style='color:var(--am)'>Needs your eyes</div><div class='sc-moved'>" + esc(j.message || "A pair parked both copies.") + "</div><div class='sc-moved'>Both copies are kept — nothing was overwritten. Open the thread or case to settle it.</div>";
  } else if (j.state === "superseded") {
    // v0.6.3e (#317): this round was overridden by the
    // operator's own newer choice — the card says the override
    // landed, never that the round was "held" behind itself.
    h = "<div class='sc-state'>Overridden — your call runs now</div><div class='sc-moved'>" + esc(j.message || "This round stopped at a phase boundary; the direction you chose runs instead.") + "</div>";
  } else if (j.state === "partial") {
    // v0.6.3e (#318): the verdict honesty gate — the main
    // thread disagrees, and the card names it instead of
    // printing a clean "converged" over it.
    h = "<div class='sc-state' style='color:var(--am)'>Mostly synced</div><div class='sc-moved'>" + esc(j.message || "The main thread disagrees with the converged set.") + "</div><button type='button' class='sc-act' id='scRetry'>Retry</button>";
  } else if (j.state === "auth") {
    h = "<div class='sc-state' style='color:var(--am)'>Held — sign-in needed</div><div class='sc-moved'>" + esc(j.error || "Not signed in to GitHub.") + "</div>" +
      "<button type='button' class='sc-act' id='scSignIn'>Sign in to GitHub</button>";
  } else {
    h = "<div class='sc-state' style='color:var(--am)'>Held</div><div class='sc-moved'>" + esc(j.error || "The round could not finish.") + "</div>" +
      "<button type='button' class='sc-act' id='scRetry'>Retry</button>";
  }
  h += "<div class='sc-route'>Route: " + esc(j.route || (syncCardState.resting && syncCardState.resting.route) || "Backup repo") + "</div>";
  if (syncCardState.resting && syncCardState.resting.lastSyncEpoch && j.state !== "synced") {
    h += "<div class='sc-route'>Last round: " + esc(syncAgoText(syncCardState.resting.lastSyncEpoch)) + (syncCardState.resting.lastResult ? " — " + esc(syncCardState.resting.lastResult) : "") + "</div>";
  }
  body.innerHTML = h;
  body.querySelectorAll("[data-sync-dir]").forEach(function (b) {
    b.addEventListener("click", function () { runSyncRound(b.getAttribute("data-sync-dir")); });
  });
  var retry = document.getElementById("scRetry");
  if (retry) retry.addEventListener("click", function () { runSyncRound(syncCardState.direction); });
  var signin = document.getElementById("scSignIn");
  if (signin) signin.addEventListener("click", function () { closeSyncCard(); goView("Settings"); });
  if (j.state === "synced") {
    // Alex's ruling: a success lingers five seconds, then
    // dismisses itself. Held and Needs-your-eyes cards stay
    // until they are dealt with — this timer is armed ONLY here.
    syncCardState.timer = setTimeout(closeSyncCard, 5000);
  }
}
