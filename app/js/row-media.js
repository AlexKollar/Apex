"use strict";
// row-media.js: Nocturne Row's dispatches and podcast, and the pinned player.

/* ---------------- Nocturne Row (v0.7.0e, #390) ----------------
   The Row's own record, fed from nocturnerow.com at runtime
   through the bridge's /api/row doors — nothing of it ships
   in the build. One view, two tabs: Dispatches (the site's
   cards, opening in the Wire's reader, the one reading
   surface) and Podcast (From The Night Shift: the show's
   name and line, the episodes newest-first, each card
   carrying its player controls and its transcript folded
   under it).
   The pinned player is the heart: ONE app-level audio
   element and ONE state object (rowPlayer) are the only
   playback truth. The episode cards and the status rail's
   pinned block both drive that state and both repaint from
   it, so the two controllers can never disagree — the
   switch gate, applied to playback, reload included: the
   state persists to localStorage and a fresh boot restores
   the rail block paused at the saved position, the episode
   named. Queue law (the bake's choice, #390): the list
   stands newest-first; Next walks DOWN it to the next
   OLDER episode, Previous back UP to the newer one; at an
   episode's end the player STOPS — no auto-advance — and
   the ended state stands until the operator picks a move. */
var rowTab = "dispatches";
var rowDispatchState = null, rowDispatchFetching = false;
var rowPodcastState = null, rowPodcastFetching = false;
var rowOpenTranscripts = {};
var rowMsg = "";
var ROW_PLAYER_KEY = "navi.rowPlayer";
var rowPlayer = { ep: null, episodes: [], playing: false, ended: false, position: 0 };
var rowAudio = null, rowSeekPending = null, rowLastPersist = 0;
function rowEpKey(e) { return String((e && (e.slug || e.n)) || ""); }

function refreshRowDispatches() {
  if (rowDispatchFetching) return;
  rowDispatchFetching = true;
  fetch("/api/row/dispatches").then(function (r) { return r.json(); }).then(function (j) {
    rowDispatchState = j; rowDispatchFetching = false;
    if (view === "NocturneRow") render();
  }).catch(function () {
    rowDispatchFetching = false;
    rowDispatchState = { ok: false, error: "The bridge did not answer for the Row's Dispatches." };
    if (view === "NocturneRow") render();
  });
}
function refreshRowPodcast() {
  if (rowPodcastFetching) return;
  rowPodcastFetching = true;
  fetch("/api/row/podcast").then(function (r) { return r.json(); }).then(function (j) {
    rowPodcastState = j; rowPodcastFetching = false;
    if (j && j.ok && Array.isArray(j.episodes)) {
      // The player's queue is the feed's list, newest-first;
      // a standing episode keeps its seat in it.
      rowPlayer.episodes = j.episodes;
      if (rowPlayer.ep) {
        var keepEp = null;
        j.episodes.forEach(function (e) { if (e.audio && e.audio === rowPlayer.ep.audio) keepEp = e; });
        if (!keepEp) j.episodes.forEach(function (e) { if (!keepEp && rowEpKey(e) === rowEpKey(rowPlayer.ep)) keepEp = e; });
        if (keepEp) rowPlayer.ep = { n: keepEp.n, slug: keepEp.slug || "", title: keepEp.title, audio: keepEp.audio };
      }
    }
    if (view === "NocturneRow") render();
  }).catch(function () {
    rowPodcastFetching = false;
    rowPodcastState = { ok: false, error: "The bridge did not answer for the Row's podcast." };
    if (view === "NocturneRow") render();
  });
}
function rowCacheNoteHtml(state) {
  // The named cached fallback (#390, the house law): a copy
  // that is not live says so, with the moment it was fetched
  // — never silent staleness.
  // #411: the note names WHY the copy stands, off the
  // payload's own word (staleKind). A fetch failure is the
  // site not answering; a read failure is the site answering
  // in a shape this seat could not read. The shipped note
  // blamed the site for both — a shaping crash wore the
  // dead-site banner while the site stood answering.
  if (!state || state.source !== "cache") return "";
  var when = state.fetchedAt ? new Date(state.fetchedAt).toLocaleString() : "an earlier visit";
  var why = state.staleKind === "read"
    ? "the Row answered, but its feed could not be read."
    : "the Row's site did not answer.";
  return "<div class='row-cache-note'>Showing the cached copy from " + esc(when) + " — " + why + "</div>";
}
var ROW_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
var ROW_MONTHS_L = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function rowDateParts(dateStr) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ""));
  if (!m) return null;
  return { y: m[1], mo: parseInt(m[2], 10), d: m[3] };
}
function rowStamp(dateStr) {
  // The site's card heads each Dispatch TRANSMISSION // <DTG>
  // — a full Zulu stamp off the post's filing time.
  // presence.json carries the date only, so the fed stamp
  // stands at day resolution: the same form, honestly
  // missing its hour (named in the bake's report).
  var p = rowDateParts(dateStr);
  if (!p) return "TRANSMISSION // " + esc(dateStr || "");
  return "TRANSMISSION // " + p.d + " " + ROW_MONTHS[p.mo - 1] + " " + p.y.slice(2);
}
function rowDateLong(dateStr) {
  var p = rowDateParts(dateStr);
  if (!p) return esc(dateStr || "");
  return ROW_MONTHS_L[p.mo - 1] + " " + Number(p.d) + ", " + p.y;
}
function rowViewHtml() {
  var h = "<div class='row-view'><h3>Nocturne Row</h3>";
  h += "<p style='font-size:13px;color:var(--dim);margin-bottom:10px'>The Row's own record, fed in from nocturnerow.com as it publishes — the Dispatches and the show, From The Night Shift. Nothing here ships with the build; the site is the source, and a copy that is not live says so.</p>";
  h += "<div role='tablist' aria-label='Nocturne Row sections' class='tabbar' style='margin-bottom:10px'>"
    + [["dispatches", "Dispatches"], ["podcast", "Podcast"]].map(function (t) {
        return "<button type='button' role='tab' aria-selected='" + (rowTab === t[0]) + "' class='" + (rowTab === t[0] ? "act" : "ghost") + "' data-rowtab='" + t[0] + "'>" + t[1] + "</button>";
      }).join("") + "</div>";
  if (rowMsg) h += "<div class='row-article-error' role='alert'>" + esc(rowMsg) + "</div>";
  h += (rowTab === "podcast") ? rowPodcastHtml() : rowDispatchesHtml();
  // The reader's markup rides the view that opens it — the
  // Wire surface's own idiom (threatIntelHtml carries
  // wireReaderHtml() the same way); render()'s portal step
  // lifts it to <body> while it stands.
  if (wireReader) h += wireReaderHtml();
  return h + "</div>";
}
function rowDispatchesHtml() {
  if (!rowDispatchState) { if (!rowDispatchFetching) refreshRowDispatches(); return "<div class='card'>Reaching the Row…</div>"; }
  var s = rowDispatchState;
  if (s.ok === false) return "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(s.error || "The Row did not answer.") + "</div>";
  var h = rowCacheNoteHtml(s);
  var items = s.items || [];
  if (!items.length) return h + "<div class='card'>No Dispatches stand on the Row's record right now.</div>";
  items.forEach(function (it, idx) {
    h += "<article class='card' style='margin-top:10px'><div class='mono row-tx' style='font-size:11px;display:flex;justify-content:space-between;gap:8px'><span>" + rowStamp(it.date) + "</span><span aria-hidden='true'>▂▄▆</span></div>";
    h += "<h3 style='margin:6px 0 2px'><button type='button' class='ghost' data-row-open='" + idx + "' aria-label='Read this Dispatch in the reader' style='text-align:left;font-size:16px;min-height:40px'><b>" + esc(it.title) + "</b></button></h3>";
    h += "<div class='mono' style='font-size:11px;color:var(--dim)'>" + rowDateLong(it.date) + "</div>";
    if (it.dek) h += "<p style='font-size:13px;margin-top:6px'>" + esc(it.dek) + "</p>";
    h += "</article>";
  });
  return h;
}
function rowPodcastHtml() {
  if (!rowPodcastState) { if (!rowPodcastFetching) refreshRowPodcast(); return "<div class='card'>Reaching the Row…</div>"; }
  var s = rowPodcastState;
  if (s.ok === false) return "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(s.error || "The Row did not answer.") + "</div>";
  var h = rowCacheNoteHtml(s);
  var show = s.show || {};
  h += "<div class='card'><b style='font-size:17px'>" + esc(show.name || "From The Night Shift") + "</b>";
  if (show.tagline) h += "<p style='font-size:13px;color:var(--dim);margin-top:4px'>" + esc(show.tagline) + "</p>";
  h += "<p style='font-size:13px;margin-top:6px'>Start an episode and it pins to the status rail — it keeps playing from anywhere in the app, and the rail and this page drive the one player.</p></div>";
  var eps = (s.episodes || []).slice().sort(function (a, b) { var d = (Number(b.n) || 0) - (Number(a.n) || 0); return d !== 0 ? d : String(b.date || "").localeCompare(String(a.date || "")); });
  if (!eps.length) h += "<div class='card' style='margin-top:10px'>No episodes stand on the feed right now.</div>";
  eps.forEach(function (ep) { h += rowEpCardHtml(ep); });
  return h;
}
function rowEpCardHtml(ep) {
  var cur = !!(rowPlayer.ep && rowEpKey(rowPlayer.ep) === rowEpKey(ep));
  var btn = !cur ? "Play" : (rowPlayer.playing ? "Pause" : (rowPlayer.ended ? "Replay" : "Resume"));
  var h = "<div class='card row-ep' style='margin-top:10px' data-row-ep='" + ep.n + "'>";
  h += "<b style='font-size:15px'>Ep. " + esc(ep.n) + " — " + esc(ep.title || "") + "</b>";
  h += "<div class='mono' style='font-size:11px;color:var(--dim)'>" + rowDateLong(ep.date) + (ep.duration ? " · " + esc(ep.duration) : "") + (cur ? " · on the rail" : "") + "</div>";
  if (ep.summary) h += "<p style='font-size:13px;margin-top:6px'>" + esc(ep.summary) + "</p>";
  if (ep.topics && ep.topics.length) h += "<div style='margin-top:2px'>" + ep.topics.map(function (t) { return "<span class='mono' style='font-size:11px;color:var(--dim);border:1px solid var(--line);border-radius:999px;padding:2px 8px;margin:4px 6px 0 0;display:inline-block'>" + esc(t) + "</span>"; }).join("") + "</div>";
  // v0.7.2e (#396): the standing episode's card carries
  // the full player in place of the lone button; every
  // other card keeps its single Play door.
  if (cur) h += rowCardPlayerHtml(ep);
  else h += "<div class='row' style='margin-top:8px;gap:8px'><button type='button' class='ghost' data-row-play='" + rowEpKey(ep) + "' aria-label='" + btn + " episode " + esc(ep.n) + "' style='min-height:40px;padding:4px 14px'>" + btn + "</button></div>";
  if (ep.log) h += "<details class='foldcard row-transcript' data-row-transcript='" + rowEpKey(ep) + "'" + (rowOpenTranscripts[rowEpKey(ep)] ? " open" : "") + "><summary>Transcript — the script, as aired</summary><div>" + esc(ep.log) + "</div></details>";
  return h + "</div>";
}
function rowFindEp(n) {
  var lists = [(rowPodcastState && rowPodcastState.episodes) || [], rowPlayer.episodes || []];
  for (var i = 0; i < lists.length; i++) {
    for (var k = 0; k < lists[i].length; k++) if (rowEpKey(lists[i][k]) === String(n)) return lists[i][k];
  }
  return null;
}
function rowAudioEl() {
  // The ONE audio element (#390): created once, at the first
  // need or at a restore, and never again — every controller
  // in the app drives this element and no other.
  if (rowAudio) return rowAudio;
  var a = new Audio();
  a.addEventListener("loadedmetadata", function () {
    if (rowSeekPending != null) { try { a.currentTime = rowSeekPending; } catch (e) {} rowSeekPending = null; }
  });
  a.addEventListener("timeupdate", function () {
    rowPlayer.position = a.currentTime || 0;
    var now = Date.now();
    if (now - rowLastPersist > 4000) { rowLastPersist = now; rowPlayerPersist(); }
  });
  a.addEventListener("ended", function () {
    // The bake's queue law: at an episode's end the player
    // STOPS — no auto-advance — and the ended state stands
    // on both controllers until the operator picks a move.
    rowPlayer.playing = false;
    rowPlayer.ended = true;
    rowPlayer.position = 0;
    rowPlayerPersist();
    rowPlayerPaint();
  });
  rowAudio = a;
  return a;
}
function rowPlayerPersist() {
  if (!rowPlayer.ep) return;
  try {
    localStorage.setItem(ROW_PLAYER_KEY, JSON.stringify({
      n: rowPlayer.ep.n, slug: rowPlayer.ep.slug || "", title: rowPlayer.ep.title || "",
      audio: rowPlayer.ep.audio || "",
      position: rowPlayer.position || 0, playing: false
    }));
  } catch (e) {}
}
function rowPlayerRestore() {
  // The switch gate across a reload: what stands saved is
  // restored as it stands — the episode named on the rail,
  // paused, at its saved position; nothing autoplays.
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(ROW_PLAYER_KEY) || "null"); } catch (e) {}
  if (!saved || !saved.audio) return;
  rowPlayer.ep = { n: saved.n, slug: saved.slug || "", title: saved.title || "", audio: saved.audio };
  rowPlayer.position = Number(saved.position) || 0;
  rowPlayer.playing = false;
  rowPlayer.ended = false;
  rowPlayer.episodes = [rowPlayer.ep];
  var a = rowAudioEl();
  a.src = saved.audio;
  rowSeekPending = rowPlayer.position;
  try { a.currentTime = rowPlayer.position; } catch (e) {}
}
function rowPlayerPlayEp(ep) {
  if (!ep || !ep.audio) return;
  var a = rowAudioEl();
  if (!rowPlayer.ep || rowEpKey(rowPlayer.ep) !== rowEpKey(ep)) {
    rowPlayer.ep = { n: ep.n, slug: ep.slug || "", title: ep.title || "", audio: ep.audio };
    rowPlayer.position = 0;
    rowSeekPending = null;
    a.src = ep.audio;
    try { a.currentTime = 0; } catch (e) {}
  } else if (rowPlayer.ended) {
    try { a.currentTime = 0; } catch (e) {}
    rowPlayer.position = 0;
  }
  rowPlayer.ended = false;
  a.play();
  rowPlayer.playing = true;
  rowPlayerPersist();
  rowPlayerPaint();
}
function rowPlayerPause() {
  var a = rowAudioEl();
  a.pause();
  rowPlayer.playing = false;
  rowPlayer.position = a.currentTime || rowPlayer.position || 0;
  rowPlayerPersist();
  rowPlayerPaint();
}
function rowPlayerToggle() {
  if (!rowPlayer.ep) return;
  if (rowPlayer.playing) rowPlayerPause();
  else rowPlayerPlayEp(rowFindEp(rowEpKey(rowPlayer.ep)) || rowPlayer.ep);
}
function rowCardToggle(n) {
  if (rowPlayer.ep && rowEpKey(rowPlayer.ep) === String(n) && rowPlayer.playing) { rowPlayerPause(); return; }
  var ep = rowFindEp(n);
  if (ep) rowPlayerPlayEp(ep);
}
function rowPlayerStep(dir) {
  // Queue law (#390): the list stands newest-first — Next
  // (dir +1) walks DOWN it to the next OLDER episode,
  // Previous (dir -1) back UP to the newer one. At either
  // end the step does not wrap; the rail names the end with
  // a disabled button instead.
  var eps = rowPlayer.episodes || [];
  if (!rowPlayer.ep || !eps.length) return;
  var i = -1;
  eps.forEach(function (e, ix) { if (rowEpKey(e) === rowEpKey(rowPlayer.ep)) i = ix; });
  if (i < 0) return;
  var j = i + dir;
  if (j < 0 || j >= eps.length) return;
  rowPlayerPlayEp(eps[j]);
}
function rowPlayerPaint() {
  // Both controllers repaint from the one state: the rail
  // block in place — it must answer even while another view
  // stands — and the whole view when the Row's page is open.
  var rp = document.getElementById("row-player");
  if (rp) {
    var tmp = document.createElement("div");
    tmp.innerHTML = rowPlayerHtml();
    if (tmp.firstChild) rp.replaceWith(tmp.firstChild);
    wireRowPlayer();
  } else if (rowPlayer.ep && statusPaneTab === "status") {
    // v0.7.3e (#399): the fallback repaint belongs to the
    // foot's own tab — off-tab the player's absence is
    // the ruled state, not a staleness to repair, and a
    // repaint must not rebuild the pane being read.
    renderStatus(null);
  }
  if (view === "NocturneRow") render();
}
function rowPlayerHtml() {
  // The pinned block, in the rail beside the presence
  // surfaces. Its head is the presence bar's own equalizer —
  // the .rows-eq markup presenceMusicHtml wears, the same
  // bars in the theme's accent — then the episode's name,
  // then Previous | Play/Pause | Next, in that order (#390).
  if (!rowPlayer.ep) return "";
  var eps = rowPlayer.episodes || [];
  var i = -1;
  eps.forEach(function (e, ix) { if (rowEpKey(e) === rowEpKey(rowPlayer.ep)) i = ix; });
  var cls = "row-player" + (rowPlayer.ended ? " ended" : (rowPlayer.playing ? "" : " paused"));
  var h = "<div class='" + cls + "' id='row-player'>";
  h += "<span class='rows-eq' aria-hidden='true'><i></i><i></i><i></i><i></i><i></i></span>";
  h += "<div class='rp-name'>" + esc(rowPlayer.ep.title || ("Episode " + rowPlayer.ep.n)) + "</div>";
  h += "<div class='rp-ctl'>";
  h += "<button type='button' class='ghost' id='row-prev' aria-label='Previous episode — the newer one above'" + (i <= 0 ? " disabled" : "") + ">Previous</button>";
  h += "<button type='button' class='act' id='row-playpause' aria-label='" + (rowPlayer.playing ? "Pause the episode" : "Play the episode") + "'>" + (rowPlayer.playing ? "Pause" : (rowPlayer.ended ? "Replay" : "Play")) + "</button>";
  h += "<button type='button' class='ghost' id='row-next' aria-label='Next episode — the older one below'" + (i < 0 || i >= eps.length - 1 ? " disabled" : "") + ">Next</button>";
  h += "</div>";
  h += "<div class='rp-state'>" + (rowPlayer.ended ? "Ended — pick the next move." : (rowPlayer.playing ? "Playing" : "Paused")) + (rowPlayer.ep.n ? " · Ep. " + esc(rowPlayer.ep.n) + " · From The Night Shift" : "") + "</div>";
  return h + "</div>";
}
function rowCardPlayerHtml(ep) {
  // v0.7.2e (#396): the standing episode's card carries
  // the full player — a THIRD controller for the one
  // state, not a second player. The markup is the rail
  // block's own (.row-player, .rows-eq, .rp-name,
  // .rp-ctl, .rp-state), but the buttons carry data
  // doors, not the rail's ids: the rail's #row-player
  // keeps its id-addressed wiring (wireRowPlayer), and
  // this seat is wired by wireRow() beside the cards'
  // other doors. rowPlayerPaint repaints this seat the
  // way it repaints everything on this view — by
  // re-rendering the view from the one state — so the
  // card, the foot and the state can never disagree,
  // reload included (the restore stands the episode,
  // and the card seats its player on the same fact).
  var eps = rowPlayer.episodes || [];
  var i = -1;
  eps.forEach(function (e, ix) { if (rowEpKey(e) === rowEpKey(ep)) i = ix; });
  var cls = "row-player" + (rowPlayer.ended ? " ended" : (rowPlayer.playing ? "" : " paused"));
  var h = "<div class='" + cls + "' data-row-card-player='" + ep.n + "'>";
  h += "<span class='rows-eq' aria-hidden='true'><i></i><i></i><i></i><i></i><i></i></span>";
  h += "<div class='rp-name'>" + esc(ep.title || ("Episode " + ep.n)) + "</div>";
  h += "<div class='rp-ctl'>";
  h += "<button type='button' class='ghost' data-row-cprev aria-label='Previous episode — the newer one above'" + (i <= 0 ? " disabled" : "") + ">Previous</button>";
  h += "<button type='button' class='act' data-row-cpp aria-label='" + (rowPlayer.playing ? "Pause the episode" : "Play the episode") + "'>" + (rowPlayer.playing ? "Pause" : (rowPlayer.ended ? "Replay" : "Play")) + "</button>";
  h += "<button type='button' class='ghost' data-row-cnext aria-label='Next episode — the older one below'" + (i < 0 || i >= eps.length - 1 ? " disabled" : "") + ">Next</button>";
  h += "</div>";
  h += "<div class='rp-state'>" + (rowPlayer.ended ? "Ended — pick the next move." : (rowPlayer.playing ? "Playing" : "Paused")) + (ep.n ? " · Ep. " + esc(ep.n) + " · From The Night Shift" : "") + "</div>";
  return h + "</div>";
}
function wireRowPlayer() {
  var pp = document.getElementById("row-playpause");
  if (pp) pp.onclick = function () { rowPlayerToggle(); };
  var pv = document.getElementById("row-prev");
  if (pv) pv.onclick = function () { rowPlayerStep(-1); };
  var nx = document.getElementById("row-next");
  if (nx) nx.onclick = function () { rowPlayerStep(1); };
}
function wireRow() {
  mainEl.querySelectorAll("[data-rowtab]").forEach(function (b) {
    b.onclick = function () { rowTab = b.getAttribute("data-rowtab"); render(); };
  });
  mainEl.querySelectorAll("[data-row-open]").forEach(function (b) {
    b.onclick = function () {
      var it = ((rowDispatchState && rowDispatchState.items) || [])[Number(b.getAttribute("data-row-open"))];
      // A Dispatch opens in the shared reader through the
      // Row's own door (openRowReader, /api/row/article) —
      // the one reading surface, but a door that vouches for
      // Dispatches; the Wire door refuses them by design.
      if (it && it.url) openRowReader(it);
    };
  });
  mainEl.querySelectorAll("[data-row-play]").forEach(function (b) {
    b.onclick = function () { rowCardToggle(b.getAttribute("data-row-play")); };
  });
  // v0.7.2e (#396): the card player's doors — the same
  // three moves the rail's buttons make, on the one state.
  mainEl.querySelectorAll("[data-row-cprev]").forEach(function (b) {
    b.onclick = function () { rowPlayerStep(-1); };
  });
  mainEl.querySelectorAll("[data-row-cpp]").forEach(function (b) {
    b.onclick = function () { rowPlayerToggle(); };
  });
  mainEl.querySelectorAll("[data-row-cnext]").forEach(function (b) {
    b.onclick = function () { rowPlayerStep(1); };
  });
  mainEl.querySelectorAll("[data-row-transcript]").forEach(function (d) {
    d.addEventListener("toggle", function () { rowOpenTranscripts[d.getAttribute("data-row-transcript")] = d.open; });
  });
}
rowPlayerRestore();
