"use strict";
// status-pane.js: The status pane's tabs and summaries, the chats panel, and
// federation status.

// Issue #17 — the first-launch race: the Chat view reads
// llama.status as it renders (a stopped model renders the
// CLI-only state), but a status change learned by the poll
// used to repaint only the status column, so an open Chat
// stayed in whichever state it first painted with until the
// operator left the view and came back. On a transition —
// either direction — an open Chat re-renders once, so it
// heals the moment the model arrives and degrades honestly
// if the model drops. The composer's half-typed line and its
// focus are carried across by hand: render() rebuilds the
// input, and a poll must never eat what the operator is
// typing. (The placeholder follows on its own —
// chatPlaceholder() reads the same status, so the fresh
// render words it right.) Returns whether it re-rendered.
function llamaTransitionHeal(prevStatus) {
  if (prevStatus === llama.status || view !== "Chat" || naviThinking || (call && callState === "thinking")) return false;
  var before = document.getElementById("chat-in");
  var typed = before ? before.value : "";
  var focused = !!before && document.activeElement === before;
  render();
  var after = document.getElementById("chat-in");
  if (after && typed) {
    after.value = typed;
    if (focused) { after.focus(); try { after.setSelectionRange(typed.length, typed.length); } catch (e) {} }
  }
  return true;
}
function serversSummaryDots() {
  // The collapsed Servers header still reports honestly (build
  // .79): one dot per row, colored exactly as that row's own dot
  // is colored below - collapsing the group never hides a problem.
  var ps = publicState || CONFIG.publicServer || { enabled: false, activePublic: false, pending: false };
  var nodeLive = !!ps.activePublic && (CONFIG.backend !== "live" || publicReportLive);
  var nodeDot = ps.pending ? "var(--am)" : nodeLive ? "#34d399" : "#9fb3c8";
  var d = dhdViewState();
  var dhdDot = d.status === "healthy" ? "#34d399" : (d.status === "degraded" || d.status === "starting") ? "var(--am)" : "#9fb3c8";
  var llamaDot = llama.status === "running" ? "#34d399" : "#9fb3c8";
  var meshDot = meshDotColor(meshViewState());
  function dot(c) { return "<span class='dot' style='background:" + c + ";margin-left:6px'></span>"; }
  // Build 2 (#204): the header's dots obey the same law as
  // the rows — a feature that is off leaves no dot behind.
  // The engine (Navi) has no off switch and always reports.
  var out = dot(llamaDot);
  if (ps.enabled || ps.activePublic || ps.pending) out += dot(nodeDot);
  if (meshViewState().enabled) out += dot(meshDot);
  if (d.active) out += dot(dhdDot);
  return out;
}
function wireStatusTabs(root) {
  if (!root) return;
  root.querySelectorAll("[data-statustab]").forEach(function (t) {
    t.onclick = function () { statusPaneTab = t.getAttribute("data-statustab"); render(); };
    t.onkeydown = function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      statusPaneTab = statusPaneTab === "status" ? "chats" : "status";
      render();
      var nt = document.getElementById("status-tab-" + statusPaneTab);
      if (nt) nt.focus();
    };
  });
}
// Choosing a conversation lands the operator ON it (Build 6,
// #108): the Chat view opens on the chosen thread, and on
// mobile the dock closes so the thread is what they land on —
// whichever view they were in when they picked it.
function landOnChat() { dockOpen = false; view = "Chat"; render(); }
// Build 3 (#177): chat deletion is a confirmed act that goes
// through the server — /api/chats/delete existed since the store
// moved server-side, but no control ever called it; the pane's
// old Delete only filtered the local array and let the write-
// through figure it out, with no confirm at all. Armed state and
// the last refusal live here; ids compare as STRINGS throughout
// (server-era ids are strings — the old Number() coercion turned
// them into NaN and silently deleted nothing).
var chatDeleteArmId = null;
var chatDeleteError = "";
function wireChatsPanel(root) {
  if (!root) return;
  root.querySelectorAll("[data-switch]").forEach(function (b) { b.onclick = function () { var id = b.getAttribute("data-switch"); var c = chats.filter(function (x) { return String(x.id) === String(id); })[0]; if (!c) return; activeChatId = c.id; messages = c.messages; persist(); landOnChat(); }; });
  root.querySelectorAll("[data-delchat]").forEach(function (b) { b.onclick = function () { chatDeleteArmId = b.getAttribute("data-delchat"); chatDeleteError = ""; render(); }; });
  root.querySelectorAll("[data-delchat-no]").forEach(function (b) { b.onclick = function () { chatDeleteArmId = null; chatDeleteError = ""; render(); }; });
  root.querySelectorAll("[data-delchat-yes]").forEach(function (b) { b.onclick = function () {
    var id = b.getAttribute("data-delchat-yes");
    var finish = function () {
      chats = chats.filter(function (x) { return String(x.id) !== String(id); });
      if (!chats.length) seedChats();
      if (!chats.some(function (x) { return String(x.id) === String(activeChatId); })) { activeChatId = chats[0].id; messages = chats[0].messages; }
      chatDeleteArmId = null; chatDeleteError = "";
      persist(); render();
    };
    if (CONFIG.backend === "live") {
      fetch("/api/chats/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) }).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.ok === false) { chatDeleteError = j.error || "The bridge refused that delete."; render(); return; }
        finish();
      }).catch(function () { chatDeleteError = "Couldn't reach the bridge — the chat is untouched."; render(); });
    } else { finish(); }
  }; });
  // Feedstock (v0.7.9e, #426): the designation posts the want
  // and the card re-renders from the bridge's answer (the chat
  // record it returns); a refusal names itself under the panel
  // title (chatFeedMsg), the designation unmoved.
  var feedstockAct = function (id, designated) {
    fetch("/api/seat/feedstock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: id, designated: designated }) }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok && j.chat) { var c = chats.filter(function (x) { return String(x.id) === String(id); })[0]; if (c) c.feedstock = j.chat.feedstock; chatFeedMsg = ""; render(); return; }
      chatFeedMsg = (j && j.error) || "The bridge refused that designation."; render();
    }).catch(function () { chatFeedMsg = "The bridge did not answer \u2014 the designation did not change."; render(); });
  };
  root.querySelectorAll("[data-feedstock-on]").forEach(function (b) { b.onclick = function () { feedstockAct(b.getAttribute("data-feedstock-on"), true); }; });
  root.querySelectorAll("[data-feedstock-off]").forEach(function (b) { b.onclick = function () { feedstockAct(b.getAttribute("data-feedstock-off"), false); }; });
  var newBtn = root.querySelector("#chat-new");
  if (newBtn) newBtn.onclick = function () { var t = root.querySelector("#chat-title"); var title = t && t.value.trim() ? t.value.trim() : "Chat " + (chats.length + 1); var c = { id: Date.now(), title: title, messages: [] }; chats.push(c); activeChatId = c.id; messages = c.messages; persist(); landOnChat(); };
  root.querySelectorAll("[data-delupload]").forEach(function (b) { b.onclick = function () { uploads.splice(Number(b.getAttribute("data-delupload")), 1); persistUploads(); render(); }; });
}

function chatsPanelHtml() {
  // The Chats pane (0.1.9e Build 6, issues #107/#108): what the
  // retired Memory view held for conversations — the saved chats
  // (switch, new, delete) and the Uploaded files section — as
  // the status pane's second tab. Same data, same storage keys,
  // same handlers (wireChatsPanel binds what the Memory wiring
  // bound); only the home changed, from Build 4's disclosure —
  // whose panel opened at the column's foot — to a pane that
  // renders directly under the tab bar.
  var h = "";
  h += "<p style='color:var(--dim);font-size:12px;margin:2px 0 8px'>Every conversation is saved locally. Switch here and the thread picks that conversation back up.</p>";
  if (chatDeleteError) h += "<p style='color:var(--red);font-size:12px;margin:2px 0 8px'>" + esc(chatDeleteError) + "</p>";
  if (chatFeedMsg) h += "<p style='color:var(--am);font-size:12px;margin:2px 0 8px'>" + esc(chatFeedMsg) + "</p>";
  if (chatsScarMsg) h += "<p style='color:var(--am);font-size:12px;margin:2px 0 8px'>" + esc(chatsScarMsg) + "</p>";
  h += chats.map(function (c) {
    var on = String(c.id) === String(activeChatId);
    var armed = chatDeleteArmId !== null && String(chatDeleteArmId) === String(c.id);
    var foot;
    // Feedstock (v0.7.9e, #426): Ciel's seat alone designates
    // chats as ecosystem feedstock — the row exists only when
    // the bridge's seat slice says this session is hers.
    var feed = "";
    if (seatState && seatState.account === "ciel") {
      if (c.feedstock && c.feedstock.designated) feed = "<div style='margin-top:6px;display:flex;gap:6px;align-items:center'><span style='color:var(--dim);font-size:12px'>Designated as ecosystem feedstock</span><button class='ghost' data-feedstock-off='" + esc(String(c.id)) + "' style='min-height:40px'>Undesignate</button></div>";
      else feed = "<div style='margin-top:6px'><button class='ghost' data-feedstock-on='" + esc(String(c.id)) + "' style='min-height:40px'>Designate as feedstock</button></div>";
    }
    if (armed && !c.case) {
      foot = "<div style='margin-top:8px;border-top:1px solid var(--line);padding-top:8px'><span style='color:var(--am);font-size:12px'>Delete <b>" + esc(c.title) + "</b>? Its " + c.messages.length + " messages go with it — and the deletion travels with Sync, so it won't come back from your other machine. Copies inside backups already taken stay in those backups.</span><div style='margin-top:6px;display:flex;gap:6px'><button class='ghost' data-delchat-yes='" + esc(String(c.id)) + "' style='min-height:44px;color:var(--red);border-color:var(--red)'>Delete it</button><button class='ghost' data-delchat-no='1' style='min-height:44px'>Keep it</button></div></div>";
    } else {
      foot = "<div style='margin-top:6px;display:flex;gap:6px'>" +
        (on ? "<span class='mono' style='color:var(--cy);font-size:11px;align-self:center'>ACTIVE</span>" : "<button class='ghost' data-switch='" + c.id + "' style='min-height:40px'>Switch</button>") +
        (String(c.id) === "1" ? "<span style='color:var(--dim);font-size:11px;align-self:center'>The main chat can't be deleted — /clear or /cls empties it.</span>" : c.case ? "<span style='color:var(--dim);font-size:11px;align-self:center'>Bound to its case — it deletes through the case: deleting the case deletes its chat.</span>" : (chats.length > 1 ? "<button class='ghost' data-delchat='" + esc(String(c.id)) + "' style='min-height:44px'>Delete</button>" : "")) + "</div>";
    }
    return "<div class='card' style='margin-bottom:8px;padding:10px;" + (on ? "border-color:var(--cy)" : "") + "'><b>" + esc(c.title) + "</b>" + (c.case ? " <span class='mono' style='font-size:11px;color:#34d399'>CASE</span>" : "") + " <span style='color:var(--dim);font-size:12px'>" + c.messages.length + " messages</span>" + foot + feed + "</div>";
  }).join("");
  h += "<div class='row'><input class='grow' id='chat-title' type='text' placeholder='New chat title (optional)' aria-label='New chat title'><button class='act' id='chat-new' style='min-height:44px'>New chat</button></div>";
  h += "<h3 style='margin-top:14px'>Uploaded files</h3>" + (uploads.length ? uploads.map(function (u, i) { return "<div class='card' style='margin-bottom:8px;padding:10px'>" + esc(u.name) + " <span style='color:var(--dim);font-size:12px'>" + esc(u.kind) + (u.chat ? " · in " + esc(u.chat) : "") + (u.at ? " · " + esc(String(u.at).slice(0, 10)) : "") + "</span> <button class='ghost' data-delupload='" + i + "' aria-label='Delete uploaded file " + esc(u.name) + "' style='min-height:40px'>Delete</button></div>"; }).join("") : "<p style='color:var(--dim);font-size:12px'>Nothing uploaded yet — attach a picture or a text file from the chat composer and it is indexed here.</p>");
  return h;
}

// The status column's federation list lives in its OWN
// variable (#212): the Federation page's federationState is
// the state OBJECT from POST /api/federation, this one is
// the status payload's [{name, state}] array. They shared a
// global once — the boot-time status poll overwrote the
// page's object with the array, federationHtml() threw on
// knownDefault, and the Federation view never painted.
var fedStatusList = null;
function renderFederationStatus(live) {
  // Build 2 (#204): the FediNet sections — under the Servers
  // list, above Sudo Mode, exactly where the decree puts
  // them. One line per fedinet this node belongs to, the name
  // colored by the federation machinery's own verdict
  // (bridge-side, in the status payload): green when the
  // fedinet is reachable, red when it cannot connect, amber
  // for a roster past its 72-hour freshness window
  // (pairing-only until a sync lands). v0.7.12e (#422): the
  // not-yet-checked state renders DIM, not amber — in the
  // Nocturne theme the amber token is a hot pink, so a
  // healthy seat whose gateway simply had not been probed
  // yet wore an alarm color on its FediNet line. Dim is the
  // honest face of "no verdict yet"; red is reserved for
  // the one state that is actually bad. Not a member of any
  // fedinet: the one line the decree names. Mock mode has no
  // federation truth to read, so the section stays absent
  // there rather than inventing one.
  if (CONFIG.backend !== "live") return "";
  if (live && Array.isArray(live.federation)) fedStatusList = live.federation;
  if (!fedStatusList) return "";
  var feds = fedStatusList;
  if (!feds.length) {
    return "<div class='stat'><span style='color:var(--dim)'>You are not federated.</span></div>";
  }
  return feds.map(function (f) {
    var color = f.state === "ok" ? "var(--green)" : f.state === "down" ? "var(--red)" : f.state === "unknown" ? "var(--dim)" : "var(--am)";
    var note = f.state === "stale" ? " title='Roster past its 72-hour freshness window — pairing-only until a roster sync lands'"
      : f.state === "unknown" ? " title='The gateway has not been checked yet'"
      : f.state === "down" ? " title='The fedinet\u2019s gateway cannot be reached'"
      : " title='Reachable'";
    return "<div class='stat'><span style='color:var(--dim)'>FediNet:</span> <span class='v mono' style='font-weight:700;color:" + color + "'" + note + ">" + esc(f.name) + "</span></div>";
  }).join("");
}
