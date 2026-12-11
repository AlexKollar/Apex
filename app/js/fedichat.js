"use strict";
// fedichat.js: FediChat: rooms, the tray and windows, and the Vault sheet and
// export it shares.

// -- FediChat (v0.5.3e, #267): one signed room per fedinet --
// The operators talk; their nodes carry the messages; their
// Navis are in the room. State comes from the bridge
// (POST /api/fedichat) — the log, the roster, the chain's
// verdict and the room's settings all live bridge-side; this
// page is a view, like every other surface.
var fcState = null, fcFetching = false, fcFed = "", fcMsg = "", fcCompleteIdx = 0;
var fcTrayOpen = false, fcWinOpen = false;   // the room's overlays (#270): the members tray and the About & settings window; markup exists only while open, portaled to <body> like the wire reader
var fcRoomId = "", fcCreateOpen = false, fcQuote = null, fcJump = "", fcSearchResults = null, fcPresenceAt = 0;   // Build 2 (v0.5.7e): the selected room, the create overlay, a pending quote, a jump target, search results, the presence throttle
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape" && (fcTrayOpen || fcWinOpen || fcCreateOpen)) { fcTrayOpen = false; fcWinOpen = false; fcCreateOpen = false; if (view === "FediChat") render(); }
});
function refreshFedichat(rerender) {
  if (CONFIG.backend !== "live" || fcFetching) return;
  fcFetching = true;
  fetch("/api/fedichat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "state" }) })
    .then(function (r) { return r.json(); })
    .then(function (j) { fcFetching = false; fcState = j; if (rerender !== false && view === "FediChat") render(); })
    .catch(function () { fcFetching = false; });
}
function renderFedichat() { if (view === "FediChat") render(); }
function fedichatAct(action, extra, cb) {
  var body = { action: action };
  if (extra) for (var k in extra) body[k] = extra[k];
  fetch("/api/fedichat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      fcState = j;
      fcMsg = j && j.ok === false ? (j.error || "") : "";
      renderFedichat();
      if (cb) cb(j);
    })
    .catch(function () { fcMsg = "The bridge did not answer that."; renderFedichat(); });
}
function fedichatSearch(q, room) {
  // The citable log's search door: its answer is results,
  // not room state, so it never rides fedichatAct (which
  // would mistake the answer for the state).
  fetch("/api/fedichat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "search", fed: room.fedId, room: room.roomId || "", q: q }) })
    .then(function (r) { return r.json(); })
    .then(function (j) { fcSearchResults = (j && j.results) || []; renderFedichat(); })
    .catch(function () { fcSearchResults = []; renderFedichat(); });
}
function fedichatPresence(state, room) {
  // Ephemeral gossip: fire-and-forget, throttled by the
  // caller. The answer is a bare ok — never room state.
  fetch("/api/fedichat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "presence", fed: room.fedId, room: room.roomId || "", state: state }) }).catch(function () {});
}
function fedichatRoom() {
  if (!fcState || !fcState.rooms || !fcState.rooms.length) return null;
  for (var i = 0; i < fcState.rooms.length; i++) if (fcState.rooms[i].fedId === fcFed && (fcState.rooms[i].roomId || "") === fcRoomId) return fcState.rooms[i];
  for (var i = 0; i < fcState.rooms.length; i++) if (fcState.rooms[i].fedId === fcFed) return fcState.rooms[i];
  return fcState.rooms[0];
}
function fcTtlLabel(sec) {
  if (!sec) return "";
  if (sec % 86400 === 0) return (sec / 86400) + "d";
  if (sec % 3600 === 0) return (sec / 3600) + "h";
  return Math.round(sec / 60) + "m";
}
function fcDisplayName(m) {
  // The room's display grammar (v0.5.4e, #267 amendment):
  // the OPERATOR name is who a member is in the room; the
  // node name is the machine underneath, shown secondarily.
  // Members and messages both carry opName, resolved by the
  // bridge from the author's signed presence lines.
  return String((m && (m.opName || m.authorName || m.name)) || "");
}
function fedichatUserMatches(prefix, members) {
  // Completion's one source: the signed roster as the room
  // holds it. Expelled or departed members are not on the
  // roster, so they never complete. Since v0.5.4e the
  // OPERATOR names the room holds complete too — the source
  // grows, it never swaps: node names and roster numbers
  // keep working. Pure — the bench drives this function
  // directly.
  var p = String(prefix || "").toLowerCase();
  return (members || []).filter(function (m) {
    return String(m.name || "").toLowerCase().indexOf(p) === 0
      || String(m.opName || "").toLowerCase().indexOf(p) === 0
      || String(m.n) === String(prefix || "");
  });
}
function fedichatTime(ts) {
  var d = new Date((ts || 0) * 1000);
  function p2(x) { return (x < 10 ? "0" : "") + x; }
  return p2(d.getHours()) + ":" + p2(d.getMinutes());
}
function fedichatHtml() {
  var h = "<h3>FediChat</h3>";
  h += "<p style='color:var(--dim)'>The fedinet's signed rooms — the operators talk, their nodes carry the messages, and their Navis are in the room. Every room's log is append-only and hash-chained on its member nodes; admission is the signed roster, an invite room's member set is its own boundary, and there is no server and no hub. <span class='mono'>/navi</span> asks your Navi, <span class='mono'>/navi -&lt;user&gt;</span> asks a member's Navi, <span class='mono'>/navinavi -&lt;user&gt;</span> sets your Navi to ask theirs — and <span class='mono'>/me</span> acts.</p>";
  if (CONFIG.backend !== "live") return h + "<div class='card'>FediChat runs through the live bridge — switch the backend to Live in Settings. The rooms themselves live on the member nodes, not on any server.</div>";
  if (!fcState && !fcFetching) refreshFedichat(false);
  if (!fcState) return h + "<div class='card'>Opening the room…</div>";
  if (fcMsg) h += "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(fcMsg) + "</div>";
  if (!fcState.rooms || !fcState.rooms.length) return h + "<div class='card'>No room yet — this node is not on any fedinet's roster. The roster is the room's admission: join a fedinet from the Federation page and its room opens here.</div>";
  var room = fedichatRoom();
  var st = fcState.settings || {};
  // The room as a chat surface (v0.5.5e, #270), grown by
  // Build 2 (v0.5.7e): the frame fills the view, the lines
  // scroll inside it, the composer is docked at the foot.
  // The members rail lives in the tray at the upper left
  // (fedichatTrayHtml — now the room switcher and the door
  // to new rooms), the room's facts and settings in the
  // floating About & settings window (fedichatWinHtml).
  var said = {};
  room.messages.forEach(function (m) { said[m.author] = true; });
  var byId = {};
  room.messages.forEach(function (m) { byId[m.id] = m; });
  var lines = room.messages.map(function (m) {
    var disp = fcDisplayName(m);
    var nodeBit = (m.opName && m.authorName && m.opName !== m.authorName) ? " · " + esc(m.authorName) : "";
    var who = "<b>" + esc(disp) + "</b> <span style='color:var(--dim)'>· № " + m.n + nodeBit + "</span>";
    var when = "<span style='color:var(--dim);font-size:11px'>" + fedichatTime(m.ts) + "</span>";
    var idAttr = " id='fc-line-" + esc(m.id) + "'";
    var cls = "fc-line" + (fcJump && fcJump === m.id ? " hl" : "");
    var quoteBit = "";
    if (m.quote && m.quote.id) {
      var qm = byId[m.quote.id];
      if (m.quoteState === "verified" && qm) quoteBit = "<div class='fc-quote'>❝ <b>" + esc(m.quote.name || "") + "</b>: " + esc(String(qm.body || "").slice(0, 140)) + " <span style='font-size:11px'>· line " + esc(m.quote.id.slice(0, 8)) + " · ✓ verified against the chain</span></div>";
      else quoteBit = "<div class='fc-quote fc-quote-bad'>❝ <b>" + esc(m.quote.name || "") + "</b> · line " + esc(m.quote.id.slice(0, 8)) + " · quote unverifiable — the quoted line is not held here, or no longer matches its id; it is flagged, never silently trusted</div>";
    }
    var meta = "<div class='fc-linemeta'><button type='button' class='ghost fc-mini' data-fcquote='" + esc(m.id) + "'>Quote</button></div>";
    if (m.kind === "me") return "<div class='" + cls + "'" + idAttr + " style='font-style:italic;color:var(--dim)'>* " + esc(disp) + " " + esc(m.body) + " " + when + "</div>";
    if (m.kind === "navi-a" || m.kind === "navi-na") return "<div class='" + cls + "'" + idAttr + "><span class='chip' style='font-size:10px'>NAVI</span> " + when + quoteBit + "<div style='white-space:pre-wrap'><b>Navi(" + esc(disp) + "):</b> " + esc(m.body) + "</div>" + meta + "</div>";
    if (m.kind === "navi-q") {
      return "<div class='" + cls + "'" + idAttr + ">" + who + " " + when + " <span class='chip' style='font-size:10px'>ASKS NAVI</span>" + quoteBit + "<div style='white-space:pre-wrap'>" + esc(m.body) + "</div>" + meta + "</div>";
    }
    if (m.kind === "navi-nq") {
      return "<div class='" + cls + "'" + idAttr + "><b>Navi(" + esc(disp) + ")</b> " + when + " <span class='chip' style='font-size:10px'>ASKS NAVI</span>" + quoteBit + "<div style='white-space:pre-wrap'>" + esc(m.body) + "</div>" + meta + "</div>";
    }
    if (m.kind === "media") {
      var src = "/api/fedichat/media?fed=" + encodeURIComponent(room.fedId) + "&room=" + encodeURIComponent(room.roomId || "") + "&sha=" + encodeURIComponent((m.media || {}).sha || "");
      return "<div class='" + cls + "'" + idAttr + ">" + who + " " + when + quoteBit + "<div class='fc-media'><img src='" + src + "' alt='" + esc(m.body || "image") + "'></div><div style='color:var(--dim);font-size:12px'>" + esc(m.body || "image") + "</div>" + meta + "</div>";
    }
    if (m.kind === "referral") {
      var cases = (fcState.cases || []);
      var fileBit = cases.length ? "<div class='row' style='margin-top:6px'><select id='fc-file-case-" + esc(m.id) + "' aria-label='Case to file this lead into'>" + cases.map(function (c) { return "<option value='" + esc(c.slug) + "'>" + esc(c.title) + "</option>"; }).join("") + "</select><button type='button' class='ghost' data-fcfile='" + esc(m.id) + "' style='min-height:44px'>File into the case</button></div>" : "<div style='color:var(--dim);font-size:12px;margin-top:4px'>No case stands on this node to file it into yet.</div>";
      return "<div class='" + cls + "'" + idAttr + "><div class='fc-lead'><span class='chip' style='font-size:10px'>LEAD</span> " + when + " <b>" + esc((m.ref || {}).title || "Navi referral") + "</b><div style='white-space:pre-wrap'>" + esc(m.body) + "</div><div style='color:var(--dim);font-size:12px'>A referral from Navi(" + esc(disp) + "), out of a Navi-to-Navi exchange — a lead, never a filing. It files only by your act, through the case door.</div>" + fileBit + "</div>" + meta + "</div>";
    }
    return "<div class='" + cls + "'" + idAttr + ">" + who + " " + when + quoteBit + "<div style='white-space:pre-wrap'>" + esc(m.body) + "</div>" + meta + "</div>";
  }).join("");
  var seats = room.members.filter(function (m) { return !said[m.nodeId]; }).map(function (m) {
    var nodeBit = (m.opName && m.name && m.opName !== m.name) ? " · " + esc(m.name) : "";
    return "<div class='fc-line' style='color:var(--dim)'>— " + esc(fcDisplayName(m)) + " · № " + m.n + nodeBit + " is in the room; no lines from them are held here yet.</div>";
  }).join("");
  var members = room.members.map(function (m) {
    var nodeBit = (m.opName && m.name && m.opName !== m.name) ? " · " + esc(m.name) : "";
    return "<div style='padding:3px 0'><b>" + esc(fcDisplayName(m)) + "</b> <span style='color:var(--dim)'>· № " + m.n + nodeBit + (m.self ? " · this node" : "") + "</span></div>";
  }).join("");
  var presenceBits = [];
  var pres = room.presence || {};
  room.members.forEach(function (m) { if (pres[m.nodeId]) presenceBits.push(esc(fcDisplayName(m)) + " is " + esc(pres[m.nodeId]) + "…"); });
  (room.naviThinking || []).forEach(function (nid) {
    var mm = null;
    room.members.forEach(function (x) { if (x.nodeId === nid) mm = x; });
    if (mm) presenceBits.push("Navi (" + esc(fcDisplayName(mm)) + ") is thinking…");
  });
  var facts = "";
  if (room.kind === "invite") facts += " <span class='chip' style='font-size:10px'>INVITE</span>";
  if (room.kind === "dm") facts += " <span class='chip' style='font-size:10px'>DM</span>";
  if (room.ttlSeconds) facts += " <span class='chip' style='font-size:10px'>VANISHING · " + esc(fcTtlLabel(room.ttlSeconds)) + "</span>";
  if (room.dissolved) facts += " <span class='chip' style='font-size:10px;color:var(--red)'>DISSOLVED</span>";
  if (room.caseSlug) facts += " <button type='button' class='ghost fc-mini' data-fccase='" + esc(room.caseSlug) + "'>Case: " + esc(room.caseTitle || room.caseSlug) + "</button>";
  h = "";
  if (fcMsg) h += "<div class='card' style='border-color:var(--red);color:var(--red)'>" + esc(fcMsg) + "</div>";
  h += "<div class='fc-room'>"
    + "<div class='fc-topbar'><button class='ghost' id='fc-users' aria-label='Room members and channels'><svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='vertical-align:-3px'><path d='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'/><circle cx='9' cy='7' r='4'/><path d='M22 21v-2a4 4 0 0 0-3-3.87'/><path d='M16 3.13a4 4 0 0 1 0 7.75'/></svg> Members</button>"
    + "<b class='fc-room-name'>" + esc(room.room) + "</b><span style='color:var(--dim)'>" + esc(room.name) + "</span>" + facts
    + "<button class='ghost' id='fc-settings' style='margin-left:auto' aria-label='About this room and its settings'>⚙ Settings</button></div>"
    + "<div class='card' id='fc-log'>" + (lines || "<div style='color:var(--dim)'>The room is quiet — no lines held yet. The first line opens it.</div>") + seats + "</div>"
    + "<div class='fc-presence' id='fc-presence'>" + presenceBits.join(" · ") + "</div>"
    + "<div class='fc-searchrow'><input class='grow' id='fc-search' type='text' autocomplete='off' placeholder='Search this room's log' aria-label='Search this room's log'><button class='ghost' id='fc-search-go' type='button'>Search</button></div>"
    + "<div id='fc-results'>" + (fcSearchResults ? (fcSearchResults.length ? fcSearchResults.map(function (r) { return "<div style='padding:2px 0'><button type='button' class='ghost fc-mini' data-fcjump='" + esc(r.id) + "'>" + esc(r.opName || r.authorName || "") + " · " + fedichatTime(r.ts) + " — " + esc(r.snippet || "") + "</button></div>"; }).join("") : "<div style='color:var(--dim);font-size:12px'>No held line matches.</div>") : "") + "</div>"
    + "<div id='fc-complete' class='fc-complete'></div>"
    + (fcQuote ? "<div class='fc-quotechip' style='color:var(--dim);font-size:12px'>Quoting a held line — it rides your next post, proven against the chain. <button type='button' class='ghost fc-mini' data-fcquote-clear='1'>Drop the quote</button></div>" : "")
    + "<form id='fc-form' class='row fc-composer'><input class='grow' id='fc-input' type='text' autocomplete='off' placeholder='Say it in " + esc(room.room) + " — /navi asks Navi, /navi -member asks theirs, /navinavi -member sets yours to ask theirs, /me acts' aria-label='FediChat message'><button type='button' class='ghost' id='fc-attach' aria-label='Attach an image'>📎</button><input type='file' id='fc-file' accept='image/jpeg,image/png,image/gif,image/webp' style='display:none' aria-label='Image file'><button class='act' type='submit'>Post</button></form>"
    + "<div class='fc-hint' style='color:var(--dim);font-size:12px;margin-top:4px'>Enter posts; Tab completes <span class='mono'>/navi -&lt;user&gt;</span> and <span class='mono'>/navinavi -&lt;user&gt;</span> against the roster; 📎 posts an image (2 MiB cap); Quote hangs a held line on yours; search finds a line and jumps to it.</div>"
    + "<button class='ghost fc-settings-phone' id='fc-settings-m'>⚙ Room settings &amp; about</button>"
    + "</div>";
  if (fcTrayOpen || fcWinOpen || fcCreateOpen) h += "<div id='fc-shade'></div>";
  if (fcTrayOpen) h += fedichatTrayHtml(room, members);
  if (fcWinOpen) h += fedichatWinHtml(room, st);
  if (fcCreateOpen) h += fedichatCreateHtml(room);
  return h;
}
function fedichatTrayHtml(room, members) {
  // The members tray (#270, grown by Build 2): the room's
  // name, the ROOM LIST — every room this node belongs to,
  // the switcher that replaced the in-page tabbar — the door
  // to a new room, and the users, the old rail's rows
  // verbatim, each with its Message door into a DM.
  // Rendered only while open and portaled to <body> by
  // render(), like the wire reader.
  var h = "<div id='fc-tray' role='dialog' aria-modal='true' aria-label='Room members and channels'>";
  h += "<div class='fc-ov-head'><div class='fc-ov-title'>" + esc(room.room) + "</div><button type='button' class='fc-ov-x' id='fc-tray-x' aria-label='Close the members tray'>×</button></div>";
  h += "<div style='color:var(--dim);font-size:12px'>" + esc(room.name) + " · signed roster · " + room.members.length + " members</div>";
  h += "<div style='margin-top:14px'><b>Rooms</b></div>" + fcState.rooms.map(function (r) {
    var val = r.fedId + ((r.roomId || "") ? "|" + r.roomId : "");
    var tag = r.kind === "invite" ? " · invite" : (r.kind === "dm" ? " · dm" : "");
    return "<div style='padding:3px 0'><button class='" + (r.fedId === room.fedId && (r.roomId || "") === (room.roomId || "") ? "act" : "ghost") + "' data-fcroom='" + esc(val) + "' style='width:100%;text-align:left;min-height:44px'>" + esc(r.room) + tag + "</button></div>";
  }).join("");
  h += "<div style='padding:3px 0'><button class='ghost' data-fccreate='1' style='width:100%;text-align:left;min-height:44px'>+ New room…</button></div>";
  h += "<div style='margin-top:14px'><b>Members</b></div>" + room.members.map(function (m) {
    var nodeBit = (m.opName && m.name && m.opName !== m.name) ? " · " + esc(m.name) : "";
    return "<div class='row' style='padding:3px 0'><span class='grow'><b>" + esc(fcDisplayName(m)) + "</b> <span style='color:var(--dim)'>· № " + m.n + nodeBit + (m.self ? " · this node" : "") + "</span></span>" + (m.self ? "" : "<button type='button' class='ghost fc-mini' data-fcdm='" + esc(m.nodeId) + "'>Message</button>") + "</div>";
  }).join("");
  h += "</div>";
  return h;
}
function fedichatWinHtml(room, st) {
  // The About & settings window (#270): the explanation and
  // the header card's facts, verbatim in substance — the
  // room's name and roster, the chain's verdict, the
  // carriage sentence, the retention state, the last round,
  // Sync now — above the settings controls, unchanged and
  // switch-gated in their home. Build 2 (v0.5.7e) grows the
  // facts: the room's kind, its vanishing posture in plain
  // words, its case tie, and — for the room's creator — the
  // member-set controls and the dissolution door, every one
  // a creator-signed revision at the bridge. Rendered only
  // while open; portaled to <body> by render().
  var h = "<div id='fc-win' role='dialog' aria-modal='true' aria-label='About this room and its settings'>";
  h += "<div class='fc-ov-head'><div class='fc-ov-title'>About " + esc(room.room) + "</div><button type='button' class='fc-ov-x' id='fc-win-x' aria-label='Close room settings'>×</button></div>";
  h += "<p style='color:var(--dim)'>The fedinet's signed rooms — the operators talk, their nodes carry the messages, and their Navis are in the room. Every room's log is append-only and hash-chained on its member nodes; admission is the signed roster, and there is no server and no hub. <span class='mono'>/navi</span> asks your Navi, <span class='mono'>/navi -&lt;user&gt;</span> asks a member's Navi — questions and answers post in the open — and <span class='mono'>/me</span> acts.</p>";
  h += "<div class='row'><b style='font-size:16px'>" + esc(room.room) + "</b><span style='color:var(--dim)'>" + esc(room.name) + " · signed roster · " + room.members.length + " members · " + room.held + " lines held</span><button class='ghost' id='fc-sync'>Sync now</button></div>";
  if (room.chain && room.chain.ok) h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>Chain ✓ verified — history as held is tamper-evident.</div>";
  else if (room.chain) h += "<div style='color:var(--red);font-size:12px;margin-top:4px'>Chain: " + esc(room.chain.reason || "broken") + " — named, never silently healed.</div>";
  if (room.kind === "general") h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>The general room — the fedinet's own room. Every member of the roster is a member of it.</div>";
  if (room.kind === "invite") h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>An invite room — its member set is its boundary: only member nodes are offered its lines, hold its log, or see that it stands. Membership changes are the creator's, signed and auditable.</div>";
  if (room.kind === "dm") h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>A direct message — a room of exactly two members; only their nodes hold its log.</div>";
  if (room.ttlSeconds) h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>Vanishing: lines older than " + esc(fcTtlLabel(room.ttlSeconds)) + " are pruned on every honoring node, in the retention shape — the newest older line kept as the chain's floor. <b>Vanishing is honored by every member node; it is not a proof of deletion.</b></div>";
  if (room.dissolved) h += "<div style='color:var(--red);font-size:12px;margin-top:4px'>This room was dissolved by its creator — honoring nodes pruned it to its floor, and no new lines land in it.</div>";
  if (room.caseSlug) h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>Tied to a case: <button type='button' class='ghost fc-mini' data-fccase='" + esc(room.caseSlug) + "'>" + esc(room.caseTitle || room.caseSlug) + "</button> — the case carries the link back.</div>";
  if (st.relay) h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>Relay carriage is ON for this node: when a member is reached through a relay, the carrier can read the lines it carries. Turn it off below and the room only travels direct.</div>";
  else h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>Relay carriage is OFF for this node: the room travels direct only — an unreachable member waits for a direct road.</div>";
  h += "<div style='color:var(--dim);font-size:12px'>Retention: " + (st.retention === "30d" ? "30 days — older lines prune from this node's log, with the newest older line kept as the chain's floor" : "keep — this node holds the room's whole history") + ".</div>";
  if (room.syncNotes && room.syncNotes.length) h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>Last round: " + room.syncNotes.map(function (n) { return esc(n); }).join(" · ") + "</div>";
  // The creator's controls: the member set and the case
  // tie are creator-signed revisions; dissolution likewise.
  if (room.isCreator && room.kind === "invite" && !room.dissolved) {
    var roster = room.members;
    fcState.rooms.forEach(function (r) { if (r.fedId === room.fedId && r.kind === "general") roster = r.members; });
    var inRoom = {};
    room.members.forEach(function (m) { inRoom[m.nodeId] = true; });
    h += "<div style='margin-top:14px'><b>The room's members — your room, your set</b><div style='color:var(--dim);font-size:12px'>Ticked members are offered the room and hold its log; unticking a member stops new lines reaching their node (what they already hold stays held — history is not rewritten).</div>"
      + roster.map(function (m) { return "<label class='row' style='padding:3px 0'><input type='checkbox' data-fcmember='" + esc(m.nodeId) + "'" + (inRoom[m.nodeId] ? " checked" : "") + (m.self ? " disabled" : "") + "> <span><b>" + esc(fcDisplayName(m)) + "</b> <span style='color:var(--dim)'>· № " + m.n + (m.self ? " · this node" : "") + "</span></span></label>"; }).join("")
      + "<div class='row' style='margin-top:6px'><button class='ghost' data-fcsavemembers='1' style='min-height:44px'>Save the member set</button></div></div>";
    var cases = (fcState.cases || []);
    if (cases.length) h += "<div style='margin-top:10px'><b>Tie to a case</b><div class='row' style='margin-top:4px'><select id='fc-tie-case' aria-label='Case to tie this room to'><option value=''>— no case —</option>" + cases.map(function (c) { return "<option value='" + esc(c.slug) + "'" + (room.caseSlug === c.slug ? " selected" : "") + ">" + esc(c.title) + "</option>"; }).join("") + "</select><button class='ghost' data-fctie='1' style='min-height:44px'>Tie it</button></div></div>";
    h += "<div style='margin-top:10px'><b>Dissolve the room</b><div style='color:var(--dim);font-size:12px'>A signed dissolution: honoring nodes prune the room to its floor and mark it dissolved. It cannot be undone.</div><div class='row' style='margin-top:4px'><button class='ghost' data-fcdissolve='1' style='min-height:44px;color:var(--red)'>Dissolve " + esc(room.room) + "</button></div></div>";
  }
  // Room settings — the operator's rulings, as settings.
  h += "<div style='margin-top:14px'><b>This node's room settings</b>"
    + "<div class='row' style='margin-top:8px'><span class='grow'>Navi answers in " + esc(room.room) + " <span style='color:var(--dim)'>— the muzzle: off means she speaks when asked; on means this room hears nothing from her.</span></span><button class='switch' id='fc-muzzle' role='switch' aria-checked='" + (room.muzzled ? "true" : "false") + "' aria-label='Muzzle Navi in this room'><span class='knob'></span></button><span>" + (room.muzzled ? "Muzzled" : "She answers") + "</span></div>"
    + "<div class='row' style='margin-top:8px'><span class='grow'>Relay carriage <span style='color:var(--dim)'>— let this node's room lines travel through relays (the carrier can read them; the About text above says so when it is on).</span></span><button class='switch' id='fc-relay' role='switch' aria-checked='" + (st.relay ? "true" : "false") + "' aria-label='Relay carriage for FediChat'><span class='knob'></span></button><span>" + (st.relay ? "Allowed" : "Direct only") + "</span></div>"
    + "<div class='row' style='margin-top:8px'><span class='grow'>Retention <span style='color:var(--dim)'>— this node's copy of the log.</span></span><button class='" + (st.retention === "keep" ? "act" : "ghost") + "' data-fcret='keep'>Keep everything</button><button class='" + (st.retention === "30d" ? "act" : "ghost") + "' data-fcret='30d'>30 days</button></div>"
    + "</div>";
  h += "</div>";
  return h;
}
function fedichatCreateHtml(room) {
  // The create-room overlay (Build 2): name, kind, the
  // member picker off the roster, the vanishing TTL, the
  // optional case tie. The bridge signs what the creator's
  // node mints; a DM is exactly one other member.
  var fed = null;
  fcState.rooms.forEach(function (r) { if (r.fedId === room.fedId && !fed) fed = r; });
  var roster = fed ? fed.members : room.members;
  var cases = (fcState.cases || []);
  var h = "<div id='fc-win' role='dialog' aria-modal='true' aria-label='Create a room'>";
  h += "<div class='fc-ov-head'><div class='fc-ov-title'>New room in " + esc(room.name) + "</div><button type='button' class='fc-ov-x' id='fc-win-x' aria-label='Close room creation'>×</button></div>";
  h += "<div class='row' style='margin-top:6px'><input class='grow' id='fc-new-name' type='text' placeholder='Room name — e.g. Night Desk' aria-label='New room name'></div>";
  h += "<div class='row' style='margin-top:6px'><span class='grow' style='color:var(--dim)'>Kind</span><select id='fc-new-kind' aria-label='Room kind'><option value='invite'>Invite room — a named set of members</option><option value='dm'>Direct message — exactly one other member</option></select></div>";
  h += "<div style='margin-top:8px'><b>Members</b><div style='color:var(--dim);font-size:12px'>You are always in your own room. Only ticked members' nodes are offered the room, hold its log, or see it.</div>"
    + roster.map(function (m) { return "<label class='row' style='padding:3px 0'><input type='checkbox' data-fcnewmember='" + esc(m.nodeId) + "'" + (m.self ? " checked disabled" : "") + "> <span><b>" + esc(fcDisplayName(m)) + "</b> <span style='color:var(--dim)'>· № " + m.n + (m.self ? " · this node" : "") + "</span></span></label>"; }).join("") + "</div>";
  h += "<div class='row' style='margin-top:8px'><span class='grow' style='color:var(--dim)'>Vanishing</span><select id='fc-new-ttl' aria-label='Vanishing TTL'><option value=''>Never — the room keeps its lines</option><option value='3600'>Lines vanish after 1 hour</option><option value='86400'>Lines vanish after 24 hours</option><option value='604800'>Lines vanish after 7 days</option></select></div>";
  h += "<div style='color:var(--dim);font-size:12px'>Vanishing is honored by every member node; it is not a proof of deletion.</div>";
  if (cases.length) h += "<div class='row' style='margin-top:8px'><span class='grow' style='color:var(--dim)'>Tie to a case</span><select id='fc-new-case' aria-label='Case to tie the new room to'><option value=''>— no case —</option>" + cases.map(function (c) { return "<option value='" + esc(c.slug) + "'>" + esc(c.title) + "</option>"; }).join("") + "</select></div>";
  h += "<div class='row' style='margin-top:10px'><button class='act' id='fc-new-go' style='min-height:44px'>Create the room</button></div>";
  h += "</div>";
  return h;
}
// The Vault create sheet's wiring (v0.5.9e, #279): bound
// by render() after the sheet is portaled to <body>, the
// #270 overlay pattern. Every control fires the same act
// as its desktop-card twin — the sheet is a second door to
// the same machinery, never a second implementation. A
// successful create closes the sheet and the new note
// opens in the reader, as the card's create does.
function bindVaultSheet() {
  var close = function () { vaultSheetOpen = false; render(); };
  var shade = document.getElementById("vault-shade");
  if (shade) shade.onclick = close;
  var x = document.getElementById("vault-sh-x");
  if (x) x.onclick = close;
  var create = document.getElementById("vault-sh-create");
  if (create) create.onclick = function () {
    var nm = document.getElementById("vault-sh-name"); var name = nm ? nm.value.trim().replace(/\.md$/i, "") : "";
    if (!name) return;
    var fo = document.getElementById("vault-sh-folder"); var folder = fo ? fo.value : "";
    var tp = document.getElementById("vault-sh-template");
    var content = "# " + name + "\n\n";
    if (tp && tp.value) { var tpl = vaultState.notes.filter(function (n) { return n.path === decodeURIComponent(tp.value); })[0]; if (tpl) content = tpl.content.split("Untitled").join(name); }
    var path = (folder ? folder + "/" : "") + name + ".md";
    vaultSel = path;
    vaultSheetOpen = false;
    vaultApply("save", { path: path, content: content });
  };
  var addFolder = document.getElementById("vault-sh-addfolder");
  if (addFolder) addFolder.onclick = function () { var fi = document.getElementById("vault-sh-foldername"); var name = fi ? fi.value.trim() : ""; if (name) { vaultSheetOpen = false; vaultApply("folder", { path: name }); } };
  var daily = document.getElementById("vault-sh-daily");
  if (daily) daily.onclick = function () {
    var today = new Date().toISOString().slice(0, 10); var path = "Daily/" + today + ".md";
    vaultSheetOpen = false;
    if (vaultState && vaultState.notes.some(function (n) { return n.path === path; })) vaultOpenPath(path);
    else { vaultSel = path; vaultApply("save", { path: path, content: "# " + today + "\n\n## Today\n\n- \n" }); }
  };
  var exp = document.getElementById("vault-sh-export");
  if (exp) exp.onclick = function () {
    vaultSheetOpen = false;
    if (CONFIG.backend === "live") { vaultExportLive(); return; }
    var bundle = vaultState.notes.map(function (n) { return "<!-- " + n.path + " -->\n\n" + n.content; }).join("\n\n---\n\n");
    var url = URL.createObjectURL(new Blob([bundle], { type: "text/markdown" }));
    var a = document.createElement("a"); a.href = url; a.download = "apex-vault-export.md"; a.click(); URL.revokeObjectURL(url);
    vaultMsg = "Mock mode exports a single markdown bundle; the live bridge exports the real .zip of the folder.";
    render();
  };
}

function vaultExportLive() {
  // The live vault export (v0.9.5e): the whole folder as a
  // .zip, served by the bridge at /api/vault/export. In a
  // plain browser the address opens as a download, exactly
  // as it always has. In the shell, window.open dies on the
  // webview's new-window Deny — and until this build the
  // export still claimed success for a download that never
  // happened. So in the shell the export rides the shell's
  // own download road instead — the same fetch-and-save the
  // shell's download links use (saveShellDownload, built
  // for "chip .png, export ZIP"): the bridge hands back the
  // .zip's bytes, the bridge writes them into the seat's
  // Downloads folder, and this surface names where they
  // landed. A failure at either step is named here too,
  // with the address spelled out for a manual download. The
  // shell's on_new_window floor would catch the old call —
  // a first-party flow takes the deliberate road, not the
  // floor.
  var exportUrl = location.origin + "/api/vault/export";
  if (!docsInShell()) {
    window.open("/api/vault/export", "_blank");
    vaultMsg = "Exported the vault as a .zip of the folder — unzip it and Obsidian opens it as-is.";
    render();
    return;
  }
  vaultMsg = "Exporting the vault as a .zip…";
  render();
  fetch("/api/vault/export").then(function (r) {
    if (!r.ok) throw new Error("the bridge answered " + r.status);
    return r.arrayBuffer();
  }).then(function (buf) {
    return fetch("/api/downloads/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename: "apex-vault-export.zip", dataBase64: naviB64(buf) }) });
  }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.ok) vaultMsg = "Exported the vault as a .zip — saved to " + (j.path || "the Downloads folder") + ". Unzip it and Obsidian opens it as-is.";
    else vaultMsg = "The vault export could not be saved — " + ((j && j.error) || "the bridge did not answer") + ". The address is: " + exportUrl + " — open it in your browser to download the .zip directly.";
    render();
  }).catch(function (err) {
    vaultMsg = "The vault export could not be completed — " + (err && err.message ? err.message : "the fetch failed") + ". The address is: " + exportUrl + " — open it in your browser to download the .zip directly.";
    render();
  });
}

function bindFedichatOverlays() {
  // The tray/window close furniture. The overlays are
  // portaled to <body> by render(); this runs from the
  // portal step and from wireFedichat, so the controls bind
  // whichever copy of the markup is live. Assignment only —
  // re-binding is harmless.
  var sh = document.getElementById("fc-shade");
  if (sh) sh.onclick = function () { fcTrayOpen = false; fcWinOpen = false; fcCreateOpen = false; render(); };
  var tx = document.getElementById("fc-tray-x");
  if (tx) tx.onclick = function () { fcTrayOpen = false; render(); };
  var wx = document.getElementById("fc-win-x");
  if (wx) wx.onclick = function () { fcWinOpen = false; fcCreateOpen = false; render(); };
}
function wireFedichat() {
  var room = fedichatRoom();
  document.querySelectorAll("[data-fcroom]").forEach(function (b) { b.onclick = function () { var v = b.getAttribute("data-fcroom") || ""; var parts = v.split("|"); fcFed = parts[0]; fcRoomId = parts[1] || ""; fcCompleteIdx = 0; fcTrayOpen = false; fcSearchResults = null; fcJump = ""; render(); }; });
  document.querySelectorAll("[data-fccreate]").forEach(function (b) { b.onclick = function () { fcTrayOpen = false; fcCreateOpen = true; render(); }; });
  document.querySelectorAll("[data-fcdm]").forEach(function (b) { b.onclick = function () { if (!room) return; fedichatAct("create-dm", { fed: room.fedId, member: b.getAttribute("data-fcdm") }, function (j) { if (j && j.roomId !== undefined) { fcFed = room.fedId; fcRoomId = j.roomId; } fcTrayOpen = false; render(); }); }; });
  document.querySelectorAll("[data-fcquote]").forEach(function (b) { b.onclick = function () { fcQuote = b.getAttribute("data-fcquote"); render(); var inp = document.getElementById("fc-input"); if (inp) inp.focus(); }; });
  document.querySelectorAll("[data-fcquote-clear]").forEach(function (b) { b.onclick = function () { fcQuote = null; render(); }; });
  document.querySelectorAll("[data-fcjump]").forEach(function (b) { b.onclick = function () { fcJump = b.getAttribute("data-fcjump"); render(); }; });
  document.querySelectorAll("[data-fccase]").forEach(function (b) { b.onclick = function () { var slug = b.getAttribute("data-fccase"); fcWinOpen = false; goView("CaseFiles"); refreshCaseDetail(slug); }; });
  document.querySelectorAll("[data-fcfile]").forEach(function (b) { b.onclick = function () { if (!room) return; var sel = document.getElementById("fc-file-case-" + b.getAttribute("data-fcfile")); if (sel && sel.value) fedichatAct("file-referral", { fed: room.fedId, room: room.roomId || "", line: b.getAttribute("data-fcfile"), "case": sel.value }); }; });
  document.querySelectorAll("[data-fcsavemembers]").forEach(function (b) { b.onclick = function () { if (!room) return; var members = []; document.querySelectorAll("[data-fcmember]").forEach(function (c) { if (c.checked || c.disabled) members.push(c.getAttribute("data-fcmember")); }); fedichatAct("set-members", { fed: room.fedId, room: room.roomId || "", members: members }); }; });
  document.querySelectorAll("[data-fctie]").forEach(function (b) { b.onclick = function () { if (!room) return; var sel = document.getElementById("fc-tie-case"); fedichatAct("tie-case", { fed: room.fedId, room: room.roomId || "", "case": sel ? sel.value : "" }); }; });
  document.querySelectorAll("[data-fcdissolve]").forEach(function (b) { b.onclick = function () { if (!room) return; fedichatAct("dissolve", { fed: room.fedId, room: room.roomId || "" }); }; });
  var createGo = document.getElementById("fc-new-go");
  if (createGo && room) createGo.onclick = function () {
    var kindSel = document.getElementById("fc-new-kind");
    var kind = kindSel ? kindSel.value : "invite";
    var members = [];
    document.querySelectorAll("[data-fcnewmember]").forEach(function (c) { if (c.checked || c.disabled) members.push(c.getAttribute("data-fcnewmember")); });
    if (kind === "dm") {
      var others = members.filter(function (x) { return x !== (fcState && fcState.nodeId); });
      if (others.length !== 1) { fcMsg = "A direct message takes exactly one other member — tick one."; render(); return; }
      fedichatAct("create-dm", { fed: room.fedId, member: others[0] }, function (j) { if (j && j.roomId !== undefined) { fcFed = room.fedId; fcRoomId = j.roomId; } fcCreateOpen = false; render(); });
      return;
    }
    var nameEl = document.getElementById("fc-new-name");
    var ttlEl = document.getElementById("fc-new-ttl");
    var caseEl = document.getElementById("fc-new-case");
    var extra = { fed: room.fedId, name: nameEl ? nameEl.value : "", members: members };
    if (ttlEl && ttlEl.value) extra.ttlSeconds = parseInt(ttlEl.value, 10);
    if (caseEl && caseEl.value) extra["case"] = caseEl.value;
    fedichatAct("create-room", extra, function (j) { if (j && j.roomId !== undefined) { fcFed = room.fedId; fcRoomId = j.roomId; } fcCreateOpen = false; render(); });
  };
  var usersBtn = document.getElementById("fc-users");
  if (usersBtn) usersBtn.onclick = function () { fcTrayOpen = true; render(); };
  var setBtn = document.getElementById("fc-settings");
  if (setBtn) setBtn.onclick = function () { fcWinOpen = true; render(); };
  var setBtnM = document.getElementById("fc-settings-m");
  if (setBtnM) setBtnM.onclick = function () { fcWinOpen = true; render(); };
  bindFedichatOverlays();
  document.querySelectorAll("[data-fcret]").forEach(function (b) { b.onclick = function () { fedichatAct("settings", { retention: b.getAttribute("data-fcret") }); }; });
  var sync = document.getElementById("fc-sync");
  if (sync && room) sync.onclick = function () { fedichatAct("sync", { fed: room.fedId }); };
  var mz = document.getElementById("fc-muzzle");
  if (mz && room) mz.onclick = function () { fedichatAct("settings", { fed: room.fedId, room: room.roomId || "", muzzle: !room.muzzled }); };
  var rl = document.getElementById("fc-relay");
  if (rl && fcState) rl.onclick = function () { fedichatAct("settings", { relay: !(fcState.settings || {}).relay }); };
  var searchGo = document.getElementById("fc-search-go");
  var searchIn = document.getElementById("fc-search");
  if (searchGo && room) searchGo.onclick = function () { if (searchIn && searchIn.value.trim()) fedichatSearch(searchIn.value.trim(), room); };
  if (searchIn && room) searchIn.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (searchIn.value.trim()) fedichatSearch(searchIn.value.trim(), room); } });
  var attach = document.getElementById("fc-attach");
  var fileIn = document.getElementById("fc-file");
  if (attach && fileIn) attach.onclick = function () { fileIn.click(); };
  if (fileIn && room) fileIn.addEventListener("change", function () {
    var f = fileIn.files && fileIn.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var s = String(rd.result || "");
      var b64 = s.indexOf(",") >= 0 ? s.slice(s.indexOf(",") + 1) : s;
      fedichatAct("media", { fed: room.fedId, room: room.roomId || "", name: f.name, mime: f.type, dataB64: b64 });
    };
    rd.readAsDataURL(f);
  });
  var form = document.getElementById("fc-form");
  var input = document.getElementById("fc-input");
  if (form && input && room) {
    // One post road (v0.5.5e, #270): the Post button's
    // submit and Enter in the composer both land here —
    // the main chat's semantics, where Enter sends. A
    // pending quote rides the post and clears with it.
    var postLine = function () {
      var v = input.value;
      if (!v.trim()) return;
      input.value = "";
      var extra = { fed: room.fedId, room: room.roomId || "", body: v };
      if (fcQuote) extra.quote = fcQuote;
      fcQuote = null;
      fedichatPresence("", room);
      fedichatAct("post", extra);
    };
    form.onsubmit = function (e) {
      e.preventDefault();
      postLine();
    };
    var complete = function () {
      var m = /^\/(navinavi|navi)\s+-(\S*)$/.exec(input.value);
      var box = document.getElementById("fc-complete");
      if (!m) { if (box) box.innerHTML = ""; return []; }
      var matches = fedichatUserMatches(m[2], room.members);
      if (box) box.innerHTML = matches.map(function (mm) { return "<button type='button' class='ghost' data-fccomplete='" + esc(fcDisplayName(mm)) + "' data-fccmd='" + m[1] + "'>" + esc(fcDisplayName(mm)) + " · № " + mm.n + "</button>"; }).join(" ");
      document.querySelectorAll("[data-fccomplete]").forEach(function (b) { b.onclick = function () { input.value = "/" + (b.getAttribute("data-fccmd") || "navi") + " -" + b.getAttribute("data-fccomplete") + " "; input.focus(); }; });
      return matches;
    };
    input.addEventListener("input", function () {
      fcCompleteIdx = 0; complete();
      var now = Date.now();
      if (now - fcPresenceAt > 4000) { fcPresenceAt = now; fedichatPresence("typing", room); }
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); postLine(); return; }
      if (e.key !== "Tab") return;
      var matches = complete();
      if (!matches.length) return;
      e.preventDefault();
      var pick = matches[fcCompleteIdx % matches.length];
      fcCompleteIdx++;
      var m2 = /^\/(navinavi|navi)\s+-/.exec(input.value);
      input.value = "/" + (m2 ? m2[1] : "navi") + " -" + fcDisplayName(pick) + " ";
    });
  }
  var log = document.getElementById("fc-log");
  if (log) {
    var jumpEl = fcJump ? document.getElementById("fc-line-" + fcJump) : null;
    if (jumpEl && jumpEl.scrollIntoView) jumpEl.scrollIntoView({ block: "center" });
    else log.scrollTop = log.scrollHeight;
  }
}
