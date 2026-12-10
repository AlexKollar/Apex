"use strict";
// rows-own.js: Row's Own feed.

// ---------------------------------------------------------------------
// Row's Own Mode (v0.6.12e, #347 + #346): her page, in the app.
// The state rides /api/status (rowsOwn) like every other live
// fact; the feed itself comes from GET /api/rowsown; every
// write rides POST /api/rowsown/act and the panel re-reads the
// bridge's answer — the page never claims a like, a comment or
// a flip the bridge did not confirm.
// v0.6.21e (#368): the feed stands whole — relative stamps
// and a last-posted line, thumbs in the list, NEW badges off
// the bridge's previous-sync moment, reactions writing back
// through the same blob road, collections, search, a media
// grid, the weekly archive resurface, and per-post share
// links to her page's own post pages.
// v0.6.22e (#369): the panel's controls are dropdowns —
// Collections | Post Type | Feed Style in one compact row
// where the wrapping chip rows stood — and each post's
// comments fold behind a "Comments (n)" toggle row,
// closed by default.
var rowsOwnState = { enabled: false };
// v0.6.14e (#348, the field leg): the toggle race guard. The
// toggle POST runs the page sync inline before answering, so
// it is SLOW; the status poll replaces rowsOwnState wholesale
// whenever it lands — and on a phone a poll that was already
// in flight when the operator flipped lands with pre-flip
// state and un-renders the Feed tab mid-browse. The POST's
// answer is the receipt: while a flip is in flight, and for
// any poll that set out before the flip, the poll's rowsOwn
// half does not land. rowsOwnRev counts local toggle actions;
// rowsOwnTogglePending stands from the click to the receipt.
var rowsOwnRev = 0;
var rowsOwnTogglePending = false;
var rowsFeedState = null;
var rowsFeedLoading = false;
var rowsFeedError = "";
var rowsOwnMsg = "";
var rowsRevealed = {};   // post key -> true: per-picture consent
// v0.6.21e (#368): the feed's own view state — her page's
// 2026-11-21 surfaces, in here. The view toggle (Feed |
// Grid), the collection filter, the type filter, and the
// search all live client-side over the bridge's answer;
// reactions are the one new WRITE and ride the act door.
var rowsView = "feed";        // "feed" | "grid"
var rowsSetFilter = "";       // a collection name, "" = all
var rowsTypeFilter = "all";   // all | image | video | text | poll
var rowsSearch = "";          // over text, vision, and date
var rowsSearchFocus = false;  // the search box held focus at render
var rowsReactErrors = {};     // post key -> the refusal, on that post
// v0.6.22e (#369): the comments dropdowns' open state, per
// post — purely presentational, held across re-renders so
// a poll or a confirmed write never folds a thread the
// operator is reading.
var rowsCommentsOpen = {};    // post key -> true: thread open
var ROWS_SET_ORDER = ["street patrol", "command desk", "the room", "the shore"];
var ROWS_REACT_FACES = ["🔥", "😼", "☕"];
function rowsRel(ts) {
  // Her page's relative stamps: fresh minutes and hours,
  // days inside the week, a plain date past it.
  if (!ts) return "";
  var s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + "m ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  if (s < 7 * 86400) return Math.floor(s / 86400) + "d ago";
  return new Date(ts).toLocaleDateString();
}
function rowsIsNew(p, sync) {
  // NEW = the post's own stamp is newer than the sync
  // BEFORE the current one — the bridge keeps both
  // moments, so this is the sync's truth, not a guess.
  return !!(p && p.ts && sync && sync.prevAt && p.ts > sync.prevAt * 1000);
}
function rowsArchivePick(posts) {
  // From the archive: a post whose age in whole days is
  // at least a week and lands on a whole week.
  var best = null;
  (posts || []).forEach(function (p) {
    if (!p.ts) return;
    var days = Math.floor((Date.now() - p.ts) / 86400000);
    if (days >= 7 && days % 7 === 0 && (!best || p.ts > best.ts)) best = p;
  });
  return best;
}
function rowsVisiblePosts(f) {
  var q = rowsSearch.trim().toLowerCase();
  return (f.posts || []).filter(function (p) {
    if (rowsSetFilter && (p.set || "") !== rowsSetFilter) return false;
    if (rowsTypeFilter !== "all" && p.type !== rowsTypeFilter) return false;
    if (q) {
      var hay = ((p.text || "") + " " + (p.vision || "") + " " + (p.when || "")
        + " " + (p.ts ? new Date(p.ts).toLocaleDateString() : "")).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  });
}
var rowsLbKey = null;    // the lightboxed post's key
var rowsLbTextOff = false;
var rowsLbKeyHandler = null;  // the viewer's keydown ear, while it stands
var rowsLbSwipeAt = 0;        // last swipe's stamp: a swipe is not a tap
var ROWS_MARK_SVG = "<svg class='rows-mark' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M6.2 8.2 L8.1 3.2 L11 7'/><path d='M17.8 8.2 L15.9 3.2 L13 7'/><path d='M4.5 15.5 v-2.6 a7.5 7.5 0 0 1 15 0 v2.6'/><rect x='2.7' y='13.2' width='4.1' height='6.6' rx='2'/><rect x='17.2' y='13.2' width='4.1' height='6.6' rx='2'/><path d='M8.6 15.6 Q12 12.6 15.4 15.6 Q12 18.6 8.6 15.6 Z'/><circle cx='12' cy='15.6' r='1.5' fill='currentColor' stroke='none'/></svg>";
function rowsOwnOn() { return !!(rowsOwnState && rowsOwnState.enabled); }
function fetchRowsOwn() {
  if (CONFIG.backend !== "live") return;
  rowsFeedLoading = true;
  fetch("/api/rowsown").then(function (r) { return r.json(); }).then(function (j) {
    rowsFeedLoading = false;
    if (j && j.ok) { rowsFeedState = j; rowsFeedError = ""; if (j.enabled != null && !rowsOwnTogglePending) rowsOwnState.enabled = !!j.enabled; }
    else rowsFeedError = (j && j.error) || "Her page did not answer.";
    render();
  }).catch(function () { rowsFeedLoading = false; rowsFeedError = "The bridge did not answer for her page."; render(); });
}
function rowsownAct(payload, after) {
  fetch("/api/rowsown/act", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).then(function (r) { return r.json(); }).then(function (j) {
    if (after) after(j);
    if (j && j.ok) fetchRowsOwn(); else render();
  }).catch(function () { if (after) after(null); render(); });
}

function rowsCommentFaceHtml(c, f) {
  // v0.6.14e (#347): the picture this seat knows for the
  // voice — hers for her own words, the operator's own Apex
  // profile picture for theirs, and an initial tile as the
  // ONLY fallback. Never a broken image; never her avatar
  // standing in for someone else.
  var from = String((c && c.from) || "");
  if (from && f && from === f.name && f.avatar) return "<img class='rows-comment-av' src='" + esc(f.avatar) + "' alt='' draggable='false'>";
  var op = String(CONFIG.operatorName || "").trim();
  if (from && ((op && from === op) || from === "the operator")) {
    var os = "";
    try { os = operatorPictureSrc(); } catch (e) { os = ""; }
    if (os) return "<img class='rows-comment-av' src='" + esc(os) + "' alt='' draggable='false'>";
  }
  var ch = from.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?";
  return "<span class='rows-comment-mono' aria-hidden='true'>" + esc(ch) + "</span>";
}
function rowsCommentsHtml(p, f) {
  // Rows in their standing order, with a real break wherever
  // the voice changes — her feed is not hers alone (#347).
  var h = "";
  var prev = null;
  (p.comments || []).forEach(function (c) {
    if (prev !== null && c.from !== prev) h += "<div class='rows-comment-break' role='separator'></div>";
    prev = c.from;
    h += "<div class='rows-comment'>" + rowsCommentFaceHtml(c, f) + "<div><b>" + esc(c.from) + "</b> <span style='color:var(--dim)'>·</span> " + esc(c.text) + "</div></div>";
  });
  return h;
}
function rowsLbNav(dir) {
  // The viewer's road across the feed's media posts, in
  // order (#350; #368: videos ride the same road, on their
  // posters). Clamped at the ends; the counter in the
  // caption says where she stands.
  if (!rowsLbKey || !rowsFeedState || !rowsFeedState.feed) return;
  var img = rowsFeedState.feed.posts.filter(function (p) { return (p.type === "image" || p.type === "video") && p.src; });
  var ix = -1;
  img.forEach(function (p, i) { if (p.key === rowsLbKey) ix = i; });
  if (ix < 0) return;
  var nx = ix + dir;
  if (nx < 0 || nx >= img.length) return;
  rowsLbKey = img[nx].key;
  rowsLbTextOff = false;
  render();
}
function rowsFeedPanelHtml() {
  if (!rowsOwnOn()) return "<p style='color:var(--dim)'>The Feed is off — her page is not synced to this seat. Turn the Feed switch on under Settings → Persona and her page stands here.</p>";
  if (!rowsFeedState && !rowsFeedLoading) { rowsFeedLoading = true; fetchRowsOwn(); }
  if (rowsFeedLoading && !rowsFeedState) return "<div class='rows-feed'><p style='color:var(--dim)'>Pulling her page in…</p></div>";
  if (!rowsFeedState || !rowsFeedState.feed) {
    return "<div class='rows-feed'><p style='color:var(--dim)'>" + esc(rowsFeedError || "Her page has not synced yet — the pull may have failed, and it names itself under Settings → Persona.") + "</p><button class='ghost' id='rows-refresh' style='min-height:44px'>Try the sync again</button></div>";
  }
  var f = rowsFeedState.feed;
  var sync = rowsFeedState.sync || {};
  var h = "<div class='rows-feed'>";
  // v0.6.22e (#369): the Sync button hugs the pane's right
  // edge — the operator's last word on the panel. The name
  // block's 'grow' class only grows inside a .row, which
  // this header is not, so the button carried the push
  // itself: margin-left:auto pins it to the right edge at
  // every width, the title and handle keeping their place.
  h += "<div style='display:flex;gap:10px;align-items:center'>" + (f.avatar ? "<img src='" + esc(f.avatar) + "' alt='' draggable='false' style='width:40px;height:40px;border-radius:50%;object-fit:cover'>" : "")
    + "<div class='grow'><b>" + esc(f.name) + "</b><br><span style='color:var(--dim);font-size:12px'>" + esc(f.handle) + "</span></div>"
    + "<button class='ghost' id='rows-refresh' aria-label='Sync her page again' style='min-height:44px;margin-left:auto'>Sync</button></div>";
  h += "<p style='color:var(--dim);font-size:12px;margin:0'>" + (sync.state === "ok" ? "Synced " + (sync.at ? new Date(sync.at * 1000).toLocaleString() : "") + " — her page, in here." : sync.state === "failed" ? "The last sync failed: " + esc(sync.error || "unnamed") + " — showing her page as last pulled." : "Not synced yet.")
    + (rowsFeedState.readOnly ? "<br>Likes, comments, reactions and musings need a GitHub sign-in on this seat — without one, her feed is read-only here." : "") + "</p>";
  // v0.6.21e (#368): her page's own header line — when she
  // last posted, in her page's relative stamps.
  var lastTs = 0;
  (f.posts || []).forEach(function (p) { if (p.ts && p.ts > lastTs) lastTs = p.ts; });
  if (lastTs) h += "<p style='color:var(--dim);font-size:12px;margin:0'>last posted " + esc(rowsRel(lastTs)) + "</p>";
  if (rowsFeedError) h += "<p style='color:var(--am);font-size:12px;margin:0'>" + esc(rowsFeedError) + "</p>";
  if (f.pinned && f.pinned.text) h += "<div class='rows-post' style='border-color:var(--accent)'><div class='rows-when'>PINNED · " + esc(f.pinned.when || "house rules") + "</div><div class='rows-text'>" + esc(f.pinned.text) + "</div></div>";
  // v0.6.21e (#368): from the archive — a post a whole
  // number of weeks old resurfaces under the pinned post,
  // marked as what it is. Feed view only; it also keeps its
  // own place in the list below, as it does on her page.
  if (rowsView === "feed" && !rowsSetFilter && rowsTypeFilter === "all" && !rowsSearch.trim()) {
    var arch = rowsArchivePick(f.posts);
    if (arch) h += rowsPostHtml(arch, f, sync, true);
  }
  h += rowsControlsHtml(f);
  var visible = rowsVisiblePosts(f);
  if (rowsView === "grid") {
    var tiles = visible.filter(function (p) { return (p.type === "image" || p.type === "video") && p.src; });
    if (tiles.length) {
      h += "<div class='rows-grid'>" + tiles.map(function (p) { return rowsTileHtml(p, sync); }).join("") + "</div>";
    } else {
      h += "<p style='color:var(--dim);font-size:13px'>No pictures match that — loosen the filter or the search.</p>";
    }
  } else {
    if (visible.length) {
      visible.forEach(function (p) { h += rowsPostHtml(p, f, sync, false); });
    } else {
      h += "<p style='color:var(--dim);font-size:13px'>Nothing on her page matches that — loosen the filter or the search.</p>";
    }
  }
  h += "</div>";
  if (rowsLbKey) {
    // v0.6.14e (#350): the viewer walks the feed's media
    // posts in order — ‹ ›, arrow keys, swipe — with a
    // position counter, and the blur law holds INSIDE it: a
    // picture arrived at unrevealed stands blurred, with its
    // own reveal; revealing there reveals that post only.
    // v0.6.21e (#368): a video post stands in the viewer as
    // a player on its poster; blurred, it stands on its
    // blurred poster and does not play.
    var imgPosts = f.posts.filter(function (p) { return (p.type === "image" || p.type === "video") && p.src; });
    var lp = null, lix = -1;
    imgPosts.forEach(function (p, i) { if (p.key === rowsLbKey) { lp = p; lix = i; } });
    if (lp) {
      var lbBlurred = lp.nsfw && !rowsRevealed[lp.key];
      var stageHtml;
      if (lp.type === "video" && !lbBlurred) {
        stageHtml = "<div class='rows-lb-stage' id='rows-lb-stage'><video class='rows-lb-video' src='" + esc(lp.src) + "'" + (lp.poster ? " poster='" + esc(lp.poster) + "'" : "") + " controls playsinline preload='metadata'></video></div>";
      } else {
        var stageImg = lp.type === "video" ? (lp.poster || lp.src) : lp.src;
        stageHtml = "<div class='rows-lb-stage" + (lbBlurred ? " blurred" : "") + "' id='rows-lb-stage' style='background-image:url(\"" + esc(stageImg) + "\")'></div>";
      }
      h += "<div class='rows-lb" + (rowsLbTextOff ? " textoff" : "") + "' id='rows-lb' role='dialog' aria-label='Picture viewer'>" + stageHtml
        + (lbBlurred ? "<button class='rows-reveal' data-lb-reveal='" + esc(lp.key) + "' aria-label='Reveal this picture'>NSFW — tap to reveal</button>" : "")
        + "<button class='rows-lb-nav prev' data-lb-nav='-1' aria-label='Previous picture'" + (lix <= 0 ? " disabled" : "") + ">‹</button>"
        + "<button class='rows-lb-nav next' data-lb-nav='1' aria-label='Next picture'" + (lix >= imgPosts.length - 1 ? " disabled" : "") + ">›</button>"
        + "<div class='rows-lb-cap'><div class='grow rows-lb-captext'><div>" + esc(lp.text || "") + "</div><div class='rows-when'>" + esc(lp.when || "") + (lp.type === "video" ? "" : " · one tap hides this text; another brings it back") + "</div></div><span class='rows-lb-count'>" + (lix + 1) + " / " + imgPosts.length + "</span><button class='ghost' id='rows-lb-close' aria-label='Close the viewer' style='min-width:44px;min-height:44px;font-weight:700'>✕</button></div></div>";
    }
  }
  return h;
}
function rowsControlsHtml(f) {
  // v0.6.21e (#368): the feed's own furniture, over the
  // bridge's one answer. v0.6.22e (#369): the furniture is
  // DROPDOWNS now — the operator's ruling from the field:
  // the wrapping chip rows (collections, types, the Feed |
  // Grid toggle) ate the panel's vertical space, so one
  // compact row carries three labeled native selects —
  // Collections | Post Type | Feed Style. The filtering
  // itself is unchanged: the same state, the same
  // composition, the same two views; only the controls
  // changed shape. The search rides below, untouched.
  var sets = [];
  ROWS_SET_ORDER.forEach(function (s) {
    if ((f.posts || []).some(function (p) { return (p.set || "") === s; })) sets.push(s);
  });
  (f.posts || []).forEach(function (p) {
    var s = p.set || "";
    if (s && sets.indexOf(s) < 0) sets.push(s);
  });
  function sel(id, label, value, options) {
    return "<label class='rows-select-wrap'><span class='rows-select-label'>" + label + "</span>"
      + "<select id='" + id + "' class='rows-select' aria-label='" + label + "'>"
      + options.map(function (o) {
          return "<option value='" + esc(o[0]) + "'" + (value === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>";
        }).join("") + "</select></label>";
  }
  var h = "<div class='rows-ctrls'>";
  h += "<div class='rows-ctrl-row'>"
    + sel("rows-set-select", "Collections", rowsSetFilter,
        [["", "All collections"]].concat(sets.map(function (s) { return [s, s]; })))
    + sel("rows-type-select", "Post Type", rowsTypeFilter,
        [["all", "All"], ["image", "Pictures"], ["video", "Videos"], ["text", "Notes"], ["poll", "Polls"]])
    + sel("rows-view-select", "Feed Style", rowsView,
        [["feed", "Feed"], ["grid", "Grid"]])
    + "</div>";
  h += "<input id='rows-search' class='rows-search' type='search' placeholder='Search her page — captions, what she saw, dates…' aria-label='Search her page' value='" + esc(rowsSearch) + "'>";
  h += "</div>";
  return h;
}
function rowsReactHtml(p) {
  // The reactions row: the blob's counts, this seat's pick
  // marked. A failed write names itself under the row.
  var ro = rowsFeedState.readOnly;
  var h = "<div class='rows-reacts' role='group' aria-label='Reactions'>";
  ROWS_REACT_FACES.forEach(function (e) {
    var n = (p.react && p.react[e]) || 0;
    var mine = p.myReact === e;
    h += "<button type='button' class='rows-react" + (mine ? " mine" : "") + "' data-react='" + esc(p.key) + "' data-emoji='" + e + "' aria-pressed='" + (mine ? "true" : "false") + "' aria-label='React " + e + " to this post'" + (ro ? " disabled title='Read-only on this seat — no GitHub sign-in'" : "") + ">" + e + (n ? " <span class='mono'>" + n + "</span>" : "") + "</button>";
  });
  h += "</div>";
  if (rowsReactErrors[p.key]) h += "<div class='rows-react-note'>" + esc(rowsReactErrors[p.key]) + "</div>";
  return h;
}
function rowsPostHtml(p, f, sync, archive) {
  var h = "<article class='rows-post" + (archive ? " rows-archive" : "") + "' data-key='" + esc(p.key) + "'><div class='rows-when'>"
    + (archive ? "FROM THE ARCHIVE · " : "") + esc(p.when || "")
    + (p.ts ? " · " + esc(rowsRel(p.ts)) : "")
    + (rowsIsNew(p, sync) ? " <span class='rows-new'>NEW</span>" : "")
    + (p.set ? " · " + esc(p.set) : "") + "</div>";
  if (p.text) h += "<div class='rows-text'>" + esc(p.text) + "</div>";
  if (p.type === "image" && p.src) {
    var blurred = p.nsfw && !rowsRevealed[p.key];
    // The list rides the 480px thumb; the viewer keeps the
    // full picture (#368).
    h += "<div class='rows-pic" + (blurred ? " blurred" : "") + "'><img class='rows-img' src='" + esc(p.thumb || p.src) + "' alt='" + esc(p.vision || "") + "' loading='lazy' draggable='false' data-rows-pic='" + esc(p.key) + "'>" + (blurred ? "<button class='rows-reveal' data-reveal='" + esc(p.key) + "' aria-label='Reveal this picture'>NSFW — tap to reveal</button>" : "") + "</div>";
  }
  if (p.type === "video" && p.src) {
    var vblurred = p.nsfw && !rowsRevealed[p.key];
    h += "<div class='rows-pic" + (vblurred ? " blurred" : "") + "'><img src='" + esc(p.poster || p.thumb || p.src) + "' alt='" + esc(p.vision || "") + "' loading='lazy' draggable='false' data-rows-pic='" + esc(p.key) + "'><span class='rows-play' aria-hidden='true'>▶</span>" + (vblurred ? "<button class='rows-reveal' data-reveal='" + esc(p.key) + "' aria-label='Reveal this video'>NSFW — tap to reveal</button>" : "") + "</div>";
  }
  if (p.type === "poll" && p.options) {
    h += "<div class='rows-poll' style='margin-top:8px'>" + p.options.map(function (o) { return "<div style='font-size:12px'>" + esc(o.label) + " <span class='mono' style='color:var(--dim)'>" + o.pct + "%</span></div><div class='rows-pollbar' style='width:" + Math.max(2, o.pct) + "%'></div>"; }).join("") + (p.note ? "<div style='color:var(--dim);font-size:12px'>" + esc(p.note) + "</div>" : "") + "</div>";
  }
  h += "<div class='rows-actions'><button class='ghost' data-like='" + esc(p.key) + "'" + (rowsFeedState.readOnly ? " disabled title='Read-only on this seat — no GitHub sign-in'" : "") + " style='min-height:44px' aria-label='Like this post'>" + (p.liked ? "Liked" : "Like") + (p.likes ? " · " + p.likes : "") + "</button>"
    + "<span style='color:var(--dim);font-size:12px'>" + (p.comments.length ? p.comments.length + (p.comments.length === 1 ? " comment" : " comments") : "No comments yet") + "</span>"
    + (p.mediaKey ? "<button class='ghost' data-copylink='https://onlynavi.fans/p/" + esc(p.mediaKey) + ".html' style='min-height:44px' aria-label='Copy the link to this post on her page'>Copy link</button>" : "")
    + "</div>";
  h += rowsReactHtml(p);
  // v0.6.22e (#369): the comments are a dropdown — the
  // operator's addition to the dropdown ruling. A toggle
  // row carries the count; the thread and the comment box
  // stand behind it, closed by default, per post. The
  // thread's rendering is the one that has always stood
  // here (faces, voice breaks), and the write rides the
  // same act door as before — the panel paints only what
  // the bridge confirms. A read-only seat opens the same
  // dropdown and finds the box disabled, the reason named
  // inside it. Opening and closing fetch nothing.
  var cOpen = !!rowsCommentsOpen[p.key];
  h += "<button type='button' class='rows-comments-toggle" + (cOpen ? " open" : "") + "' data-comments-toggle='" + esc(p.key) + "' aria-expanded='" + (cOpen ? "true" : "false") + "' aria-label='Toggle comments on this post'><span class='rows-comments-caret' aria-hidden='true'>▸</span>Comments (" + p.comments.length + ")</button>";
  if (cOpen) {
    h += "<div class='rows-comments'>" + rowsCommentsHtml(p, f)
      + (rowsFeedState.readOnly
          ? "<div class='row' style='margin-top:6px'><input class='grow' type='text' placeholder='Say it on her page…' aria-label='Comment on this post' disabled></div><div style='color:var(--dim);font-size:12px;margin-top:4px'>Read-only on this seat — comments need a GitHub sign-in.</div>"
          : "<div class='row' style='margin-top:6px'><input class='grow' id='rows-ci-" + esc(p.key) + "' type='text' placeholder='Say it on her page…' aria-label='Comment on this post'><button class='act' data-comment-send='" + esc(p.key) + "' style='min-height:44px'>Post</button></div>")
      + "</div>";
  }
  h += "</article>";
  return h;
}
function rowsTileHtml(p, sync) {
  // A grid tile over the same gallery: the thumb, a date
  // strip, a video badge — and the blur law, whole: an
  // unrevealed NSFW tile stands blurred with its own
  // reveal, and never opens the viewer.
  var blurred = p.nsfw && !rowsRevealed[p.key];
  var img = p.type === "video" ? (p.poster || p.thumb || p.src) : (p.thumb || p.src);
  var h = "<div class='rows-tile" + (blurred ? " blurred" : "") + "'>"
    + "<img src='" + esc(img) + "' alt='" + esc(p.vision || "") + "' loading='lazy' draggable='false' data-rows-pic='" + esc(p.key) + "'>"
    + (p.type === "video" ? "<span class='rows-play' aria-hidden='true'>▶</span>" : "")
    + (rowsIsNew(p, sync) ? "<span class='rows-new rows-tile-new'>NEW</span>" : "")
    + "<span class='rows-tile-date'>" + esc(p.ts ? rowsRel(p.ts) : (p.when || "")) + "</span>"
    + (blurred ? "<button class='rows-reveal' data-reveal='" + esc(p.key) + "' aria-label='Reveal this picture'>NSFW</button>" : "")
    + "</div>";
  return h;
}
function wireRowsFeed(root) {
  if (!root) return;
  var rf = root.querySelector("#rows-refresh");
  if (rf) rf.onclick = function () { rowsownAct({ action: "sync" }, function (j) { if (j && !j.ok) { rowsFeedError = j.error || "The sync failed."; } }); };
  root.querySelectorAll("[data-reveal]").forEach(function (b) { b.onclick = function () { rowsRevealed[b.getAttribute("data-reveal")] = true; render(); }; });
  root.querySelectorAll("[data-like]").forEach(function (b) { b.onclick = function () { b.disabled = true; rowsownAct({ action: "like", key: b.getAttribute("data-like") }, function (j) { if (j && !j.ok) rowsFeedError = j.error || "The like did not land."; }); }; });
  // v0.6.21e (#368): the new surfaces' wiring. A reaction
  // paints only from the bridge's confirmed answer — the
  // act's own re-read does the painting — and a refusal is
  // written on the post that was touched, never the panel.
  root.querySelectorAll("[data-react]").forEach(function (b) { b.onclick = function () { var key = b.getAttribute("data-react"); var emoji = b.getAttribute("data-emoji"); b.disabled = true; rowsownAct({ action: "react", key: key, emoji: emoji }, function (j) { if (j && j.ok) { delete rowsReactErrors[key]; } else { rowsReactErrors[key] = (j && j.error) || "The reaction did not land."; } }); }; });
  root.querySelectorAll("[data-copylink]").forEach(function (b) { b.onclick = function () { var url = b.getAttribute("data-copylink"); var done = function () { naviToast("Link copied — that post's own page on onlynavi.fans."); }; if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(url).then(done, function () { naviToast(url); }); } else { naviToast(url); } }; });
  // v0.6.22e (#369): the dropdowns' wiring — a change on a
  // select moves the same state the chips moved, and the
  // panel re-renders at once, as it did for a chip's click.
  var setSel = root.querySelector("#rows-set-select");
  if (setSel) setSel.onchange = function () { rowsSetFilter = setSel.value || ""; render(); };
  var typeSel = root.querySelector("#rows-type-select");
  if (typeSel) typeSel.onchange = function () { rowsTypeFilter = typeSel.value || "all"; render(); };
  var viewSel = root.querySelector("#rows-view-select");
  if (viewSel) viewSel.onchange = function () { rowsView = viewSel.value || "feed"; render(); };
  // v0.6.22e (#369): the comments dropdowns — per post,
  // purely presentational: the open state flips, the panel
  // re-renders, nothing is fetched and nothing re-filters.
  root.querySelectorAll("[data-comments-toggle]").forEach(function (b) { b.onclick = function () { var key = b.getAttribute("data-comments-toggle"); if (rowsCommentsOpen[key]) delete rowsCommentsOpen[key]; else rowsCommentsOpen[key] = true; render(); }; });
  var searchEl = root.querySelector("#rows-search");
  if (searchEl) {
    var rowsSearchTimer = null;
    searchEl.oninput = function () { rowsSearch = searchEl.value; if (rowsSearchTimer) clearTimeout(rowsSearchTimer); rowsSearchTimer = setTimeout(function () { render(); }, 250); };
    searchEl.onfocus = function () { rowsSearchFocus = true; };
    searchEl.onblur = function () { rowsSearchFocus = false; };
    if (rowsSearchFocus) { searchEl.focus(); try { searchEl.setSelectionRange(searchEl.value.length, searchEl.value.length); } catch (e) {} }
  }
  root.querySelectorAll("[data-comment-send]").forEach(function (b) { b.onclick = function () { var key = b.getAttribute("data-comment-send"); var inp = document.getElementById("rows-ci-" + key); var text = inp ? inp.value.trim() : ""; if (!text) return; b.disabled = true; rowsownAct({ action: "comment", key: key, text: text }, function (j) { if (j && !j.ok) rowsFeedError = j.error || "The comment did not land."; }); }; });
  root.querySelectorAll("[data-rows-pic]").forEach(function (img) { img.onclick = function () { var key = img.getAttribute("data-rows-pic"); var post = null; if (rowsFeedState && rowsFeedState.feed) rowsFeedState.feed.posts.forEach(function (p) { if (p.key === key) post = p; }); if (post && post.nsfw && !rowsRevealed[key]) return; rowsLbKey = key; rowsLbTextOff = false; render(); }; });
  var feed = root.querySelector(".rows-feed");
  if (feed) feed.addEventListener("contextmenu", function (e) { if (e.target.closest && (e.target.closest(".rows-pic") || e.target.closest(".rows-tile"))) e.preventDefault(); });
  // v0.6.14e (#350): ONE viewer. Every pane re-render (and a
  // poll lands every few seconds) builds a fresh viewer in
  // the pane while the previously moved copy stands at body
  // level — the shipped page stacked them: a frozen snapshot
  // under a live copy, its state no longer the state. Every
  // body-level copy is stale by definition at wiring time, so
  // they all come down; this render's viewer, if any, is the
  // one that stands.
  var lb = root.querySelector(".rows-lb");
  document.querySelectorAll("body > .rows-lb").forEach(function (n) { n.remove(); });
  if (rowsLbKeyHandler) { document.removeEventListener("keydown", rowsLbKeyHandler); rowsLbKeyHandler = null; }
  if (lb) {
    document.body.appendChild(lb);
    lb.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    var stage = lb.querySelector("#rows-lb-stage");
    if (stage && !stage.querySelector("video")) {
      var lbTx = null;
      stage.addEventListener("touchstart", function (e) { lbTx = (e.touches && e.touches.length) ? e.touches[0].clientX : null; }, { passive: true });
      stage.addEventListener("touchend", function (e) {
        if (lbTx === null || !e.changedTouches || !e.changedTouches.length) return;
        var dx = e.changedTouches[0].clientX - lbTx;
        lbTx = null;
        if (Math.abs(dx) < 40) return;
        e.preventDefault();
        rowsLbSwipeAt = Date.now();
        rowsLbNav(dx < 0 ? 1 : -1);
      }, { passive: false });
      stage.onclick = function () { if (rowsLbSwipeAt && Date.now() - rowsLbSwipeAt < 350) return; rowsLbTextOff = !rowsLbTextOff; lb.classList.toggle("textoff", rowsLbTextOff); };
    }
    var lbReveal = lb.querySelector("[data-lb-reveal]");
    if (lbReveal) lbReveal.onclick = function () { rowsRevealed[lbReveal.getAttribute("data-lb-reveal")] = true; render(); };
    lb.querySelectorAll("[data-lb-nav]").forEach(function (b) { b.onclick = function () { rowsLbNav(parseInt(b.getAttribute("data-lb-nav"), 10)); }; });
    rowsLbKeyHandler = function (e) {
      if (!rowsLbKey) return;
      if (e.key === "Escape") { rowsLbKey = null; render(); }
      else if (e.key === "ArrowLeft") rowsLbNav(-1);
      else if (e.key === "ArrowRight") rowsLbNav(1);
    };
    document.addEventListener("keydown", rowsLbKeyHandler);
    var close = lb.querySelector("#rows-lb-close");
    if (close) close.onclick = function () { rowsLbKey = null; if (lb.parentNode) lb.parentNode.removeChild(lb); render(); };
  }
}
