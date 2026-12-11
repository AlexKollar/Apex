"use strict";
// warroom.js: The War Room and the Spellbook.

/* ---------------- War Room (v0.7.10e, #432; v0.7.13e, #445) ----------------
   Five members, on the record. The bridge composes the room
   at /api/warroom: who stands in it (presence as the bridge
   knows it — true, false, or no claim at null), the chats
   the room holds, the standing chat's transcript, and
   whether Navi joins when addressed. The room LIVES on its
   host (v0.7.13e): this page renders the host's record
   wherever it is read — a seat's bridge relays every read,
   post, chat change and switch flip to the host and keeps
   nothing of the room itself. Human pacing is the design:
   the Post button and Enter are the send paths — no
   auto-send, no streaming, no type-ahead sends. The view
   re-asks every twenty seconds while it stands, on the
   Doors dash's timer law (#392): armed exactly while the
   view stands on the live backend, cleared on leaving,
   reconciled in render().
   The second sitting's shape (#445): a chat surface in
   the FediChat pattern (#270) — the stream flows in a
   height-bound frame, the composer docked at its foot;
   the members row stands up top on desktop, and at phone
   widths the members and the room's chats live in the
   tray at the upper left. The chats bar carries the
   room's named chats (new / archive / delete ride
   /api/warroom/chats); /clear and /cls post as words and
   the bridge makes them commands. Typing @ offers her
   name; a landed @navi renders lit. Every post carries
   the chat's clear epoch as this page last read it, so a
   post written against a since-cleared buffer is dropped
   by name at the host, never landed in the new one. */
var warRoomState = null;
var warRoomFetching = false;
var warRoomFetchTried = false;
var warRoomDraft = "";
var warRoomAskNavi = false;
var warRoomPosting = false;
var warRoomFlipPending = false;
var warRoomError = "";
var warRoomMsg = "";
var warRoomNaviNote = "";
var warRoomChatId = null;
var warRoomTrayOpen = false;
var warRoomMembersOpen = false;
var warRoomNewOpen = false;
var warRoomMentionOffer = false;
function warRoomUrl() {
  return "/api/warroom" + (warRoomChatId ? "?chat=" + encodeURIComponent(warRoomChatId) : "");
}
function refreshWarRoom() {
  if (warRoomFetching || CONFIG.backend !== "live") return;
  warRoomFetching = true;
  fetch(warRoomUrl()).then(function (r) { return r.json(); })
    .then(function (j) {
      warRoomFetching = false;
      warRoomFetchTried = true;
      if (j && (j.ok || j.members || j.messages)) {
        var prevRoom = warRoomState;
        warRoomState = j;
        if (j.chatId) warRoomChatId = j.chatId;
        if (view === "WarRoom") warRoomPaintRefresh(prevRoom, j);
      } else if (view === "WarRoom" && !warRoomState) {
        render();
      }
    })
    .catch(function () { warRoomFetching = false; warRoomFetchTried = true; });
}
function warRoomRoomKey(st) {
  // The refresh tick's comparison (v0.8.5e, #479): the
  // room's standing surfaces, keyed — the transcript's
  // lines, the members and their presence, the chats,
  // the switch, the door. Anything else in the payload
  // does not repaint the room.
  if (!st) return "";
  return JSON.stringify({
    m: (st.messages || []).map(function (x) { return [x.id || "", x.ts || 0, x.author || "", x.text || ""]; }),
    mb: (st.members || []).map(function (x) { return [x.id || "", String(x.present), x.presenceNote || ""]; }),
    c: (st.chats || []).map(function (x) { return [x.id || "", x.name || "", x.archived ? 1 : 0, x.count || 0]; }),
    j: !!st.naviJoins, cid: st.chatId || "", ep: st.chatEpoch || 0,
    home: st.home === false ? 0 : 1,
    door: st.door ? [st.door.state || "", st.door.home || ""] : null
  });
}
function warRoomPaintRefresh(prev, next) {
  // v0.8.5e (#479): the 20 s tick paints INCREMENTALLY —
  // never a full render(), so the view's entrance
  // animation does not replay on data arriving, the
  // composer is never rebuilt (its half-typed text,
  // focus and caret are the DOM's own, untouched), and
  // a tick that changes nothing repaints nothing. A
  // structural change (another chat in front, the
  // door's state moving) is not a tick's business: the
  // full render stands for those, and the actions that
  // cause them already render themselves.
  if (!prev) { render(); return; }
  if (warRoomRoomKey(prev) === warRoomRoomKey(next)) return;
  if ((prev.chatId || "") !== (next.chatId || "")
      || (prev.home === false) !== (next.home === false)
      || ((prev.door || {}).state || "") !== ((next.door || {}).state || "")) {
    render();
    return;
  }
  var tx = document.getElementById("war-transcript");
  if (!tx) { render(); return; }
  var atFoot = (tx.scrollHeight - tx.scrollTop - tx.clientHeight) < 24;
  var oldTop = tx.scrollTop, oldH = tx.scrollHeight;
  var msgs = next.messages || [];
  tx.innerHTML = msgs.length
    ? msgs.map(function (m) { return warRoomMsgHtml(m); }).join("")
    : "<p style='color:var(--dim)'>Nothing on the record yet.</p>";
  if (atFoot) tx.scrollTop = tx.scrollHeight;
  else tx.scrollTop = oldTop + (tx.scrollHeight - oldH);
  // Presence and the members ride the tray: repaint it
  // in place while it stands open — unless its own
  // furniture is mid-use (a half-typed new-chat name),
  // in which case the standing data waits one tick.
  if (warRoomTrayOpen) {
    var nameInp = document.getElementById("war-new-name");
    if (!(nameInp && (document.activeElement === nameInp || nameInp.value))) {
      var tray = document.getElementById("war-tray");
      if (tray) {
        var tmp = document.createElement("div");
        tmp.innerHTML = warRoomTrayHtml(next);
        var fresh = tmp.querySelector("#war-tray");
        if (fresh) {
          tray.replaceWith(fresh);
          var keepTop = tx.scrollTop;
          wireWarRoom();
          tx.scrollTop = keepTop;
        }
      }
    }
  }
}
var WARROOM_REFRESH_MS = 20000;
var warRoomTimer = null;
function warRoomSyncTimer() {
  if (view === "WarRoom" && CONFIG.backend === "live") {
    if (!warRoomTimer) warRoomTimer = setInterval(function () { if (view === "WarRoom") refreshWarRoom(); }, WARROOM_REFRESH_MS);
  } else if (warRoomTimer) {
    clearInterval(warRoomTimer);
    warRoomTimer = null;
  }
}
function warRoomTextHtml(text) {
  // Mentions render lit: her address, @navi in either
  // case, lights up in the stream. The escape runs first;
  // the pattern cannot reach markup through it.
  return esc(text || "").replace(/@navi\b/gi, "<span class='war-mention'>$&</span>");
}
function warRoomMsgHtml(m) {
  var when = "";
  if (m.ts) { var d = new Date(m.ts); if (!isNaN(d.getTime())) when = d.toLocaleString(); }
  var navi = m.author === "navi";
  var room = m.author === "room";
  return "<div class='war-msg'><div><b" + (navi ? " style='color:var(--cy)'" : "") + (room ? " style='color:var(--dim)'" : "") + ">" + esc(m.name || m.author || "") + "</b>" + (when ? " <span style='color:var(--dim);font-size:11px'>" + esc(when) + "</span>" : "") + "</div><div style='white-space:pre-wrap'>" + warRoomTextHtml(m.text || "") + "</div></div>";
}
function warRoomMemberCardHtml(m) {
  var h = "<div class='card'><b>" + esc(m.name || m.id || "") + "</b>";
  if (m.seat || m.role) h += "<div style='color:var(--dim);font-size:12px'>" + esc(m.seat || "") + (m.seat && m.role ? " · " : "") + esc(m.role || "") + "</div>";
  if (m.present === true) h += "<div style='font-size:12px;margin-top:4px'><span class='dot' style='background:#34d399'></span>in the room</div>";
  else if (m.present === false) h += "<div style='font-size:12px;margin-top:4px'><span class='dot' style='background:var(--red)'></span>not in the room</div>";
  if (m.presenceNote) h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>" + esc(m.presenceNote) + "</div>";
  if (m.bound === false) h += "<div class='mono' style='color:var(--am);font-size:11px;margin-top:4px'>unbound</div>";
  return h + "</div>";
}
function warRoomChatsBarHtml(st) {
  var chats = st.chats || [];
  var h = "<div class='war-chatsbar' role='tablist' aria-label='Room chats'>";
  chats.filter(function (c) { return !c.archived; }).forEach(function (c) {
    h += "<button type='button' class='war-chat-chip" + (c.id === st.chatId ? " active" : "") + "' data-war-chat='" + esc(c.id) + "' role='tab' aria-selected='" + (c.id === st.chatId ? "true" : "false") + "'>" + esc(c.name) + "</button>";
  });
  h += "<button type='button' class='act war-chat-act' id='war-chat-new'>+ New chat</button>";
  if (st.chatId) {
    h += "<button type='button' class='ghost war-chat-act' id='war-chat-archive'>Archive</button>";
    h += "<button type='button' class='ghost war-chat-act' id='war-chat-delete'>Delete</button>";
  }
  h += "</div>";
  if (warRoomNewOpen) {
    h += "<div class='row' style='gap:6px;margin-bottom:8px'><input class='grow' id='war-new-name' type='text' placeholder='Name the new chat…' aria-label='Name the new chat' style='min-height:44px'><button type='button' class='act' id='war-new-go' style='min-height:44px'>Create</button></div>";
  }
  var arch = chats.filter(function (c) { return c.archived; });
  if (arch.length) {
    h += "<div class='war-chatsbar'><span style='color:var(--dim);font-size:12px'>Archived:</span>";
    arch.forEach(function (c) {
      h += "<button type='button' class='war-chat-chip' data-war-chat='" + esc(c.id) + "'>" + esc(c.name) + "</button><button type='button' class='ghost war-chat-act' data-war-unarchive='" + esc(c.id) + "'>Unarchive</button>";
    });
    h += "</div>";
  }
  return h;
}
function warRoomPhone() {
  // The phone surface, judged the way the app already
  // judges it (the nav's own 800px question, Build .64).
  // Since v0.8.3e (#470) the room renders ONE face at
  // every width, so this question no longer chooses a
  // shape — it chooses a SEND road: at or under the
  // breakpoint a soft keyboard is in play and its
  // return arrives as beforeinput (wireWarRoom
  // intercepts it there, #454); above it, a hardware
  // keyboard's roads stand — Enter by keydown,
  // Shift+Enter's newline untouched.
  return !!(window.matchMedia
            && window.matchMedia("(max-width: 800px)").matches);
}
function warRoomSwitchHtml(st) {
  // The naviJoins switch card, one markup for its one
  // home: the tray — the desktop column until v0.8.3e,
  // the tray on the phone since v0.7.14e (#451), and
  // the tray at every width since #470 made the phone
  // face the room's face. Exactly one instance renders
  // per surface, so its gate wiring (wireWarRoom) never
  // has to choose. The law is unchanged either way: the
  // switch renders the payload's naviJoins, the flip posts
  // the want, the card re-renders from the RESPONSE, and a
  // refusal names itself on this same card (warRoomMsg).
  var joins = !!st.naviJoins;
  var h = "<div class='card' style='flex:0 0 auto;margin-top:8px'><div style='display:flex;align-items:center;gap:8px'><button class='switch' id='war-navi-toggle' role='switch' aria-checked='" + (joins ? "true" : "false") + "' aria-label='Navi joins when addressed'><span class='knob'></span></button><span><b>" + (joins ? "On — she joins when addressed" : "Off — she stays out unless the room is hers") + "</b></span></div>";
  if (st.pacing) h += "<p style='color:var(--dim);font-size:12px;margin:6px 0 0'>" + esc(st.pacing) + "</p>";
  if (warRoomMsg) h += "<p style='color:var(--am);font-size:12px'>" + esc(warRoomMsg) + "</p>";
  h += "</div>";
  return h;
}
function warRoomTrayHtml(st) {
  var h = "<div id='war-shade'></div><div id='war-tray' role='dialog' aria-label='War Room members and chats'>";
  h += "<div style='display:flex;align-items:center;justify-content:space-between'><b>The War Room</b><button type='button' class='ghost' id='war-tray-close' style='min-height:44px'>Close</button></div>";
  var dark = st.home === false && st.door && st.door.state === "dark";
  // The tray is the room's one menu at every width
  // (v0.7.14e, #451, on the phone; v0.8.3e, #470, whole):
  // the user list as a DROPDOWN (v0.7.15e, #454 — one
  // header row naming the section; the member cards
  // render only while it stands open), the chats as its
  // sub menu (switch / new / archive / delete, the full
  // chats bar standing here instead of in the column),
  // and her switch card. The main window keeps its two
  // elements: the chat and the chat bar, the burger
  // riding inside the bar.
  h += "<button type='button' class='war-members-btn' id='war-members-btn' aria-expanded='" + (warRoomMembersOpen ? "true" : "false") + "' aria-label='Room members'>Members<span aria-hidden='true'>" + (warRoomMembersOpen ? "▾" : "▸") + "</span></button>";
  if (warRoomMembersOpen) {
    (st.members || []).forEach(function (m) { h += warRoomMemberCardHtml(m); });
  }
  if (!dark) {
    h += "<div class='tools-sect'>Chats</div>";
    h += warRoomChatsBarHtml(st);
    h += warRoomSwitchHtml(st);
  }
  return h + "</div>";
}
function renderWarRoom() {
  var h = "";
  if (CONFIG.backend !== "live") {
    h += "<h3>The War Room</h3><div class='card'>The War Room runs through the live bridge — switch the backend to Live in Settings and this page reads the room.</div>";
    return h;
  }
  if (!warRoomState && !warRoomFetching && !warRoomFetchTried) refreshWarRoom();
  if (!warRoomState) {
    h += "<h3>The War Room</h3>" + (warRoomFetchTried ? "<div class='card' style='border-color:var(--red);color:var(--red)'>The bridge did not answer for the War Room.</div>" : "<p style='color:var(--dim)'>Reading the room…</p>");
    return h;
  }
  var st = warRoomState;
  var dark = st.home === false && st.door && st.door.state === "dark";
  h += "<div class='war-room'>";
  // No topbar stands at any width, and no members row:
  // the burger lives in the composer (v0.7.15e, #454),
  // and since v0.8.3e (#470) that is the room's shape
  // on the desktop too — the column is the transcript
  // and the composer, and everything else (the members
  // behind their tray dropdown, the chats, her switch)
  // lives in the burger's tray.
  // A seat reaches the room through its door; the door
  // names itself either way, and a dark door serves no
  // transcript at all — the room lives on its host.
  if (st.home === false && st.door) {
    if (st.door.home) h += "<p style='color:var(--dim);flex:0 0 auto'>This node reaches the room through " + esc(st.door.home) + " — the room lives there; this page is a chair in it.</p>";
    if (dark) h += "<div class='card' style='border-color:var(--am);color:var(--am);flex:0 0 auto'>The room's door is dark" + (st.door.reason ? " — " + esc(st.door.reason) : "") + ". The room stands on its host; nothing of it is kept on this node.</div>";
  }
  // The chats bar lives in the tray as the members'
  // sub menu (#451), so the column never renders it.
  // A refusal or a dark bridge names itself inside the
  // composer card (below), so the main window keeps its
  // shape even when it is carrying bad news.
  // The transcript: the standing chat's lines, flowing in
  // the frame, newest at the foot.
  h += "<div class='card war-transcript' id='war-transcript'>";
  var msgs = st.messages || [];
  if (!msgs.length) h += "<p style='color:var(--dim)'>Nothing on the record yet.</p>";
  h += msgs.map(function (m) { return warRoomMsgHtml(m); }).join("");
  h += "</div>";
  // The switch gate, in full (warRoomSwitchHtml): the
  // switch renders the payload's naviJoins (the host's
  // stored answer), the flip posts the want, and the card
  // re-renders from the RESPONSE's naviJoins — never the
  // optimistic flip; a refusal reverts the switch and
  // names itself on this same card (warRoomMsg). The card
  // lives in the tray at every width (#451 on the phone;
  // #470 whole), and the column keeps its two elements.
  if (!dark) {
    // The composer, docked at the frame's foot — the
    // phone shape at every width (#454's shape, #470's
    // unification): the Post button and the Address Navi
    // tick are gone at every width — Enter sends, and
    // @Navi in the words is the address (the field proved
    // it); the burger stands at the chat bar's right end,
    // where Post used to sit on the desktop; and the
    // bar's hint carries the operator's words: "@Navi
    // Enter Sends." riding the standing placeholder. The
    // @ offer rides inside the composer card too — it is
    // the chat bar's own furniture, not a third element
    // in the window. (v0.7.16e: the hint is TRUE on the
    // phone — the soft keyboard's return sends,
    // intercepted at beforeinput in wireWarRoom; on a
    // hardware keyboard Enter sends by the keydown road
    // and Shift+Enter keeps the newline, exactly as the
    // desktop always shipped.)
    h += "<div class='card war-composer'>";
    if (warRoomError) h += "<p style='color:var(--red);font-size:12px;margin:0 0 6px'>" + esc(warRoomError) + "</p>";
    h += "<div class='war-offer' id='war-offer' style='margin:0 0 6px'>";
    if (warRoomMentionOffer) h += "<button type='button' class='war-chat-chip' id='war-offer-navi'>@Navi — address her</button>";
    h += "</div>";
    h += "<label style='color:var(--dim);font-size:12px' for='war-text'>Say it on the record</label>";
    h += "<div class='war-bar-row'><textarea id='war-text' rows='2' enterkeyhint='send' placeholder='Your words for the room… @Navi Enter Sends.' aria-label='Message for the War Room'>" + esc(warRoomDraft) + "</textarea><button type='button' class='ghost war-tray-btn war-composer-burger' id='war-tray-btn' aria-label='Room members and chats'>☰</button></div>";
    if (warRoomNaviNote) h += "<p style='color:var(--dim);font-size:12px'>" + esc(warRoomNaviNote) + "</p>";
    h += "</div>";
  }
  h += "</div>";
  if (warRoomTrayOpen) h += warRoomTrayHtml(st);
  return h;
}
function warRoomPost() {
  var ta = document.getElementById("war-text");
  if (ta) warRoomDraft = ta.value;
  var cb = document.getElementById("war-ask-navi");
  if (cb) warRoomAskNavi = !!cb.checked;
  var text = warRoomDraft.trim();
  if (!text || warRoomPosting) return;
  warRoomPosting = true;
  warRoomError = "";
  warRoomNaviNote = "";
  var st = warRoomState || {};
  fetch("/api/warroom/post", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text, askNavi: warRoomAskNavi, chatId: st.chatId || warRoomChatId, chatEpoch: st.chatEpoch || 0 }) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      warRoomPosting = false;
      if (j && (j.members || j.messages)) { warRoomState = j; if (j.chatId) warRoomChatId = j.chatId; }
      if (j && j.ok === false) {
        // A named refusal, a dropped-by-name post, or any
        // bridge no: its exact error text stands in the
        // view, the words unposted and still in the composer.
        warRoomError = (j && j.error) || "The bridge refused that post.";
      } else {
        warRoomDraft = "";
        warRoomAskNavi = false;
        warRoomMentionOffer = false;
        if (j && j.error) warRoomError = j.error;
        if (j && j.cleared) warRoomMsg = "The chat was cleared — the clearing stands on the record.";
        if (j && j.navi && j.navi.spoke === false && j.navi.reason) warRoomNaviNote = "Navi did not join: " + j.navi.reason;
      }
      if (view === "WarRoom") render();
    })
    .catch(function () { warRoomPosting = false; warRoomError = "The bridge did not answer — the post did not land."; if (view === "WarRoom") render(); });
}
function warRoomChatsAct(op, chatId, name) {
  fetch("/api/warroom/chats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: op, chatId: chatId || undefined, name: name || undefined }) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && (j.members || j.chats)) { warRoomState = j; if (j.chatId) warRoomChatId = j.chatId; }
      if (j && j.ok === false) warRoomError = j.error || "The room refused that change.";
      else { warRoomError = ""; warRoomNewOpen = false; }
      if (view === "WarRoom") render();
    })
    .catch(function () { warRoomError = "The bridge did not answer — the change did not land."; if (view === "WarRoom") render(); });
}
function wireWarRoom() {
  // The transcript opens on its newest words.
  var tx = document.getElementById("war-transcript");
  if (tx) tx.scrollTop = tx.scrollHeight;
  var ta = document.getElementById("war-text");
  if (ta) {
    ta.oninput = function () {
      warRoomDraft = ta.value;
      // The @ offer: an unfinished @ at the line's end
      // offers her name; anything else withdraws it.
      var offer = /(^|\s)@[^\s]*$/.test(ta.value);
      if (offer !== warRoomMentionOffer) {
        warRoomMentionOffer = offer;
        var box = document.getElementById("war-offer");
        if (box) {
          box.innerHTML = offer ? "<button type='button' class='war-chat-chip' id='war-offer-navi'>@Navi — address her</button>" : "";
          wireWarRoomOffer();
        }
      }
    };
    ta.onkeydown = function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); warRoomPost(); }
    };
    // v0.7.16e (#454, the field remedy): on the phone
    // the keydown above is a road the soft keyboard
    // never travels — its return key delivers a
    // beforeinput insertLineBreak to the textarea,
    // and the platform's only answer is the newline.
    // In the .15e field that left the room with NO
    // send path at all: no Post button (by ruling),
    // and a draft that sat unsent. So on the phone
    // shape — the only shape with no Post button to
    // fall back on — the return is intercepted where
    // the phone actually delivers it, and sends. The
    // textarea names the key for what it now does
    // (enterkeyhint='send', in the phone markup). The
    // desktop keeps its shipped roads untouched:
    // Enter sends by keydown, Shift+Enter keeps the
    // newline. The accepted cost, named by the
    // operator when he ruled: multi-line room posts
    // from the phone.
    // v0.8.3e (#470): no width wears a Post button
    // anymore, and the gate STAYS width-judged — on a
    // hardware keyboard, Shift+Enter's newline arrives
    // as this same insertLineBreak, and intercepting
    // it at desktop widths would eat the newline the
    // operator asked to keep. The desktop's send road
    // is its keydown, as shipped; the interception
    // stands only where a soft keyboard is in play.
    if (warRoomPhone()) {
      ta.addEventListener("beforeinput", function (e) {
        if (e.inputType === "insertLineBreak") { e.preventDefault(); warRoomPost(); }
      });
    }
  }
  var cb = document.getElementById("war-ask-navi");
  if (cb) cb.onchange = function () { warRoomAskNavi = !!cb.checked; };
  var post = document.getElementById("war-post");
  if (post) post.onclick = function () { warRoomPost(); };
  document.querySelectorAll("[data-war-chat]").forEach(function (b) {
    b.onclick = function () {
      warRoomChatId = b.getAttribute("data-war-chat");
      warRoomTrayOpen = false;
      warRoomDraft = "";
      refreshWarRoom();
      if (view === "WarRoom") render();
    };
  });
  document.querySelectorAll("[data-war-unarchive]").forEach(function (b) {
    b.onclick = function () { warRoomChatsAct("unarchive", b.getAttribute("data-war-unarchive")); };
  });
  var nw = document.getElementById("war-chat-new");
  if (nw) nw.onclick = function () { warRoomNewOpen = !warRoomNewOpen; render(); var inp = document.getElementById("war-new-name"); if (inp) inp.focus(); };
  var ngo = document.getElementById("war-new-go");
  if (ngo) ngo.onclick = function () { var inp = document.getElementById("war-new-name"); warRoomChatsAct("new", null, inp ? inp.value : ""); };
  var arc = document.getElementById("war-chat-archive");
  if (arc) arc.onclick = function () { if (warRoomState && warRoomState.chatId) warRoomChatsAct("archive", warRoomState.chatId); };
  var del = document.getElementById("war-chat-delete");
  if (del) del.onclick = function () { if (warRoomState && warRoomState.chatId) warRoomChatsAct("delete", warRoomState.chatId); };
  var tb = document.getElementById("war-tray-btn");
  if (tb) tb.onclick = function () { warRoomTrayOpen = true; render(); };
  var mb = document.getElementById("war-members-btn");
  if (mb) mb.onclick = function () { warRoomMembersOpen = !warRoomMembersOpen; render(); };
  var tc = document.getElementById("war-tray-close");
  if (tc) tc.onclick = function () { warRoomTrayOpen = false; render(); };
  var shade = document.getElementById("war-shade");
  if (shade) shade.onclick = function () { warRoomTrayOpen = false; render(); };
  wireWarRoomOffer();
  var tgl = document.getElementById("war-navi-toggle");
  if (tgl) tgl.onclick = function () {
    // The switch gate's adversarial leg (v0.8.5e,
    // #470): a flip already in flight owns the switch —
    // a second flip against the not-yet-answered state
    // would compute its want from the OLD state and land
    // the switch somewhere the operator never chose.
    // The second flip is a no-op, the way Seraph's mute
    // stands (srMutePending, v0.8.4e).
    if (warRoomFlipPending) return;
    warRoomFlipPending = true;
    var want = !(warRoomState && warRoomState.naviJoins);
    warRoomMsg = "";
    fetch("/api/warroom/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ naviJoins: want }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        warRoomFlipPending = false;
        if (j && j.ok && typeof j.naviJoins === "boolean") { if (warRoomState) warRoomState.naviJoins = j.naviJoins; }
        else warRoomMsg = (j && j.error) || "The bridge refused the flip.";
        render();
      })
      .catch(function () { warRoomFlipPending = false; warRoomMsg = "The bridge did not answer — the switch did not move."; render(); });
  };
}
function wireWarRoomOffer() {
  var offer = document.getElementById("war-offer-navi");
  if (offer) offer.onclick = function () {
    var ta2 = document.getElementById("war-text");
    if (!ta2) return;
    ta2.value = ta2.value.replace(/(^|\s)@[^\s]*$/, "$1@Navi ");
    warRoomDraft = ta2.value;
    warRoomMentionOffer = false;
    var box = document.getElementById("war-offer");
    if (box) box.innerHTML = "";
    ta2.focus();
  };
}

/* ---------------- Spellbook (v0.7.10e, #430) ----------------
   Her book of calls, read-only: the popup renders ONLY
   what GET /api/spellbook returns — categories in the
   payload's order (OnlyNavi arrives as its own category),
   entries under them, each entry's man page folded until
   tapped. No cast/send buttons anywhere: casting happens
   in chat. The popup rides the #nc-dialog idiom — shade +
   panel inside the Chat view's markup, so it can never
   hang over another view.
   v0.7.13e (#430 amendment): the book's PLACEMENT moves —
   under the burger menu in the chatbar, snuggled into
   the lower-right corner OF THE CHAT: the shade and
   panel anchor to the Chat view itself (absolute, in the
   CSS above), never to the screen's centre, on mobile,
   desktop and web alike. Registry, cards and search are
   untouched — only where the book stands changed. */
var spellbookOpen = false;
var spellbookState = null;
var spellbookFetching = false;
var spellbookError = "";
var spellbookQuery = "";
var spellbookExpanded = {};
function openSpellbook() {
  spellbookOpen = true;
  if (!spellbookState && !spellbookFetching) refreshSpellbook();
  render();
}
function closeSpellbook() { spellbookOpen = false; render(); }
function refreshSpellbook() {
  if (spellbookFetching || CONFIG.backend !== "live") return;
  spellbookFetching = true;
  fetch("/api/spellbook").then(function (r) { return r.json(); })
    .then(function (j) {
      spellbookFetching = false;
      if (j && (j.ok || j.entries)) { spellbookState = j; spellbookError = ""; }
      else spellbookError = (j && j.error) || "The bridge returned no book.";
      if (spellbookOpen && view === "Chat") render();
    })
    .catch(function () { spellbookFetching = false; spellbookError = "The bridge did not answer for the Spellbook."; if (spellbookOpen && view === "Chat") render(); });
}
function spellbookEntryMatches(e, q) {
  if (!q) return true;
  return ((e.call || "") + " " + (e.title || "") + " " + (e.summary || "")).toLowerCase().indexOf(q) >= 0;
}
function spellbookEntryHtml(e) {
  var open = !!spellbookExpanded[e.id];
  var h = "<div class='spell-entry'><button type='button' class='spell-head' data-spell-entry='" + esc(e.id) + "' aria-expanded='" + (open ? "true" : "false") + "' aria-label='Toggle the man page for " + esc(e.call || e.title || "") + "'><span class='mono spell-call'>" + esc(e.call || "") + "</span><span class='spell-main'><b>" + esc(e.title || "") + "</b><span style='color:var(--dim);font-size:12px'>" + esc(e.summary || "") + "</span></span></button>";
  if (open) h += "<pre class='spell-man'>" + esc(e.man || "") + "</pre>";
  return h + "</div>";
}
function spellbookListHtml() {
  if (CONFIG.backend !== "live") return "<p style='color:var(--dim)'>The Spellbook rides the live bridge.</p>";
  if (!spellbookState) return spellbookError ? "<p style='color:var(--am)'>" + esc(spellbookError) + "</p>" : "<p style='color:var(--dim)'>Reading the book…</p>";
  var q = spellbookQuery.trim().toLowerCase();
  var entries = spellbookState.entries || [];
  var cats = (spellbookState.categories || []).slice();
  entries.forEach(function (e) { if (e.category && cats.indexOf(e.category) < 0) cats.push(e.category); });
  var h = "";
  var any = false;
  cats.forEach(function (cat) {
    var inCat = entries.filter(function (e) { return (e.category || "") === cat && spellbookEntryMatches(e, q); });
    if (!inCat.length) return;
    any = true;
    h += "<div class='tools-sect'>" + esc(cat) + "</div>" + inCat.map(spellbookEntryHtml).join("");
  });
  if (!any) h = q ? "<p style='color:var(--dim)'>No entries match that search.</p>" : "<p style='color:var(--dim)'>The book is empty.</p>";
  return h;
}
function spellbookHtml() {
  if (!spellbookOpen) return "";
  var h = "<div id='spellbook-shade'></div>";
  h += "<div id='spellbook-panel' role='dialog' aria-modal='true' aria-label='Spellbook'>";
  h += "<div style='display:flex;gap:8px;align-items:flex-start;justify-content:space-between'><div style='display:flex;gap:10px;align-items:flex-start'><img src='assets/spellbook-grimoire.webp' alt='' style='width:40px;height:40px;border-radius:7px;flex:0 0 auto'><div><b style='font-size:15px'>Spellbook</b><div style='color:var(--dim);font-size:12px;margin-top:2px'>Every call Navi answers to — read-only; casting happens in chat.</div></div></div><button type='button' class='ghost' data-spell-close aria-label='Close the Spellbook' style='min-height:44px;flex:0 0 auto'>Close</button></div>";
  h += "<div class='row' style='margin-top:10px'><input class='grow' id='spell-search' type='search' placeholder='Search calls, titles, summaries…' aria-label='Search the Spellbook' value='" + esc(spellbookQuery).replace(/'/g, "&#39;") + "'></div>";
  h += "<div id='spellbook-list'>" + spellbookListHtml() + "</div>";
  return h + "</div>";
}
function bindSpellbookEntries() {
  document.querySelectorAll("[data-spell-entry]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-spell-entry");
    if (spellbookExpanded[id]) delete spellbookExpanded[id]; else spellbookExpanded[id] = true;
    paintSpellbookList();
  }; });
}
function paintSpellbookList() {
  var el = document.getElementById("spellbook-list");
  if (!el) return;
  el.innerHTML = spellbookListHtml();
  bindSpellbookEntries();
}
function ensureSpellbookEsc() {
  if (document._spellbookEscBound) return;
  document._spellbookEscBound = true;
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && spellbookOpen) closeSpellbook(); });
}
function wireSpellbook() {
  if (!spellbookOpen) return;
  ensureSpellbookEsc();
  var shade = document.getElementById("spellbook-shade");
  if (shade) shade.onclick = function () { closeSpellbook(); };
  document.querySelectorAll("[data-spell-close]").forEach(function (b) { b.onclick = function () { closeSpellbook(); }; });
  var s = document.getElementById("spell-search");
  if (s) s.oninput = function () { spellbookQuery = s.value; paintSpellbookList(); };
  bindSpellbookEntries();
}
