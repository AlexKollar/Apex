"use strict";
// servers.js: The servers cards: the local engine, the local network, command
// blocks, operation cards, and the DHD and Node doors.

function renderLlama() {
  var h = "<div class='stat'><span class='dot" + (llama.status === "running" ? " pdot" : "") + "' style='background:" + (llama.status === "running" ? "#34d399" : "#9fb3c8") + "'></span><span style='color:var(--dim)'>NAVI</span> <span class='mono' style='color:var(--dim);font-size:11px'>llamafile · port 8080</span><br>";
  if (llama.status === "running") {
    h += "<span class='mono' style='color:#34d399;font-weight:700'>Running</span><details style='margin-top:2px'><summary style='color:var(--dim);font-size:12px;cursor:pointer'>Server details</summary><div style='margin-top:2px'><div style='color:var(--text);font-size:12px;font-weight:700'>Local Llamafile Server</div><div class='mono' style='color:var(--dim);font-size:12px'>http://localhost:8080</div><div style='color:var(--text);font-size:12px;font-weight:700;margin-top:4px'>Apex Web UI</div><div class='mono' style='color:var(--dim);font-size:12px'>http://localhost:" + BRIDGE_PORT + "</div><div style='color:var(--text);font-size:12px;font-weight:700;margin-top:4px'>Bridge</div><div class='mono' style='color:var(--dim);font-size:12px'>build " + BRIDGE_BUILD + (bridgeRoot ? " · " + esc(bridgeRoot) : "") + "</div></div></details><button class='ghost' id='llama-disc' style='margin-top:6px'>Disconnect</button>";
  } else {
    h += "<button class='ghost' id='llama-conn' style='border-color:var(--red);color:var(--red);font-weight:700;margin-top:4px'>Disconnected. Click to Connect.</button>";
    if (llama.error) h += "<div style='color:var(--red);font-size:12px;margin-top:4px'>" + esc(llama.error) + "</div>";
    h += "<div style='color:var(--dim);font-size:12px;margin-top:4px'>No model connected — chat is a plain command line until it connects.</div>";
  }
  return h + "</div>";
}
function wireLlama() {
  var conn = document.getElementById("llama-conn");
  if (conn) conn.onclick = function () {
    conn.textContent = "Starting navi.llamafile — first load can take a minute…"; conn.disabled = true;
    if (CONFIG.backend === "mock") {
      setTimeout(function () { llama.status = "running"; llama.error = null; render(); }, 250);
    } else {
      fetch("/api/llamafile/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
        .then(function (r) { return r.json(); })
        .then(function (j) { llama.status = j.ok ? "running" : "stopped"; llama.error = j.ok ? null : (j.error || "No answer from navi.llamafile."); render(); })
        .catch(function () { llama.status = "stopped"; llama.error = "No answer from navi.llamafile — is bridge.py running?"; render(); });
    }
  };
  var disc = document.getElementById("llama-disc");
  if (disc) disc.onclick = function () { llama.status = "stopped"; llama.error = null; render(); };
}
function renderLocalNetwork() {
  var ps = publicState || CONFIG.publicServer || { enabled: false, activePublic: false, pending: false, lanUrl: "", accessCode: "" };
  // Build 2 (#204): the status-bar law — the Apex | Node
  // (local server) row shows only while the feature is on,
  // live, or mid-switch (the flip's own feedback); switched
  // off and settled, the row is ABSENT. Off = no trace.
  if (!ps.enabled && !ps.activePublic && !ps.pending) return "";
  // Build .65: the ON face — the face line, the address, the code —
  // stands only on a live report that the answering bridge is
  // serving the LAN right now. The saved choice alone no longer
  // opens the details (it kept the last-used address and code on
  // screen while the server was off), and in live mode a
  // last-known report from a bridge that has stopped answering
  // does not count either (publicReportLive above).
  var live = !!ps.activePublic && (CONFIG.backend !== "live" || publicReportLive);
  var pending = !!ps.pending;
  var hasCode = !!(ps.accessCode);
  var dot = pending ? "var(--am)" : live ? "#34d399" : "#9fb3c8";
  var stateText = pending ? "Switching\u2026" : live ? "On your network" : "This machine only";
  var h = "<div class='stat'><span class='dot' style='background:" + dot + "'></span><span style='color:var(--dim)'>APEX NODE</span> <span style='border:1px solid var(--line);border-radius:4px;padding:0 4px;font-size:10px;color:var(--dim)'>[local]</span><br>" +
    "<span class='v mono' style='font-weight:700'>" + esc(stateText) + "</span>" +
    "<details id='local-net-details'" + (localNetOpen ? " open" : "") + " style='margin-top:2px'><summary style='color:var(--dim);font-size:12px;cursor:pointer'>Access details</summary><div style='margin-top:6px'>";
  if (live) {
    if (ps.lanUrl) {
      h += "<div style='color:var(--dim);font-size:11px;letter-spacing:.06em'>ON YOUR PHONE, OPEN THIS ADDRESS</div>" +
        "<button class='ghost' id='local-net-copy-lan' aria-label='Copy the local network address " + esc(ps.lanUrl) + "' style='margin-top:4px;display:block;width:100%;text-align:left;font-weight:700;color:var(--cy);border-color:var(--cy);word-break:break-all;min-height:40px'>" + (localNetCopied === "lan" ? "Copied \u2014 " : "") + esc(ps.lanUrl) + "</button>";
    }
    if (hasCode) {
      h += "<div style='color:var(--dim);font-size:11px;letter-spacing:.06em;margin-top:8px'>ACCESS CODE</div>" +
        "<div style='display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px'><span class='mono' style='border:1px solid var(--line);background:var(--panel2);padding:6px 10px;font-weight:700;letter-spacing:.2em'>" + esc(ps.accessCode) + "</span>" +
        "<button class='ghost' id='local-net-copy-code' aria-label='Copy the Apex | Node access code' style='min-height:40px'>" + (localNetCopied === "code" ? "Copied" : "Copy code") + "</button></div>";
    }
  } else {
    h += "<div style='color:var(--dim);font-size:12px'>Apex | Node is off. Its controls live on the DHD page, under the DHD options.</div>";
  }
  h += "<button class='ghost' id='local-net-settings' aria-label='Open the DHD page for the Apex | Node toggle and Regenerate' style='margin-top:8px;display:block;width:100%;text-align:center;font-weight:700;min-height:40px'>Open DHD page</button>" +
    (live ? "<div style='color:var(--dim);font-size:12px;margin-top:4px'>The Apex | Node toggle and Regenerate live there.</div>" : "") +
    "</div></details></div>";
  return h;
}
function commandBlockHtml(commands, label) {
  if (!commands || !commands.length) return "";
  var text = commands.join("\n");
  return "<div style='margin-top:8px'><div style='color:var(--dim);font-size:12px'>" + esc(label || "Manual commands — paste into Apex chat (CLI mode) or a terminal") + "</div>" +
    "<pre class='exec mono' style='margin:6px 0;padding:8px 10px;font-size:12px;white-space:pre-wrap;word-break:break-word'>" + esc(text) + "</pre>" +
    "<button type='button' class='ghost cmd-copy' data-copy=\"" + encodeURIComponent(text) + "\" aria-label='Copy the manual commands' style='min-height:40px'>Copy commands</button></div>";
}
function wireCommandBlocks(root) {
  var scope = root || document;
  var buttons = scope.querySelectorAll ? scope.querySelectorAll(".cmd-copy") : [];
  buttons.forEach(function (b) {
    if (b.dataset.wired) return;
    b.dataset.wired = "1";
    b.onclick = function () {
      var text = decodeURIComponent(b.getAttribute("data-copy") || "");
      var done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy commands"; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(function () { done(); });
      else {
        var ta = document.createElement("textarea");
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); } catch (e) {}
        document.body.removeChild(ta); done();
      }
    };
  });
}
function operationCardHtml(op) {
  if (!op) return "";
  var icons = { done: ["✓", "var(--green)"], running: ["●", "var(--cy)"], waiting: ["◐", "var(--am)"], failed: ["✕", "var(--red)"], pending: ["○", "var(--dim)"] };
  var h = "<section class='card op-card' data-op-id='" + esc(op.id) + "' aria-label='" + esc(op.title || "Operation") + "' style='margin-top:8px'><b>" + esc(op.title || "Operation") + "</b>";
  h += "<div style='color:var(--dim);font-size:12px;margin-top:2px'>" + (op.state === "done" ? "Complete" : op.state === "failed" ? "Failed" : op.state === "waiting" ? "Waiting for an action" : "Working") + (op.detail ? " — " + esc(op.detail) : "") + "</div>";
  (op.steps || []).forEach(function (s) {
    var ic = icons[s.state] || icons.pending;
    h += "<div style='display:flex;gap:8px;margin-top:8px;align-items:flex-start'><span aria-hidden='true' style='color:" + ic[1] + ";font-weight:700;line-height:1.4'>" + ic[0] + "</span><div style='min-width:0;flex:1'><b style='font-size:13px'>" + esc(s.name) + "</b>";
    if (s.detail) h += "<div style='color:var(--dim);font-size:12px'>" + esc(s.detail) + "</div>";
    if (s.output) h += "<details style='margin-top:4px'><summary style='color:var(--dim);font-size:12px;cursor:pointer'>Step output</summary><pre class='exec mono' style='margin-top:6px;padding:8px 10px;font-size:12px;white-space:pre-wrap;word-break:break-word'>" + esc(s.output) + "</pre></details>";
    if (s.commands && s.commands.length && (s.state === "failed" || s.state === "waiting")) h += commandBlockHtml(s.commands);
    if (s.id === "prerequisites" && s.state === "waiting") h += "<button type='button' class='act' data-op-install='" + esc(op.id) + "' aria-label='Install the missing DHD prerequisites' style='min-height:44px;margin-top:8px'>Install missing prerequisites</button>";
    h += "</div></div>";
  });
  if (op.kind === "badge-sync" && op.state === "waiting") h += "<div class='row' style='margin-top:10px'><button type='button' class='act' data-badge-apply='" + esc(op.id) + "' style='min-height:44px'>Confirm — land this sync</button> <button type='button' class='ghost' data-badge-dismiss='" + esc(op.id) + "' style='min-height:44px'>Not now</button></div>";
  return h + "</section>";
}
function wireOperationCards(root) {
  wireCommandBlocks(root);
  var bscope = root || document;
  if (bscope.querySelectorAll) {
    bscope.querySelectorAll("[data-badge-apply]").forEach(function (b) {
      if (b.dataset.wired) return;
      b.dataset.wired = "1";
      b.onclick = function () {
        var opId = b.getAttribute("data-badge-apply");
        b.disabled = true; b.textContent = "Landing it…";
        fetch("/api/github/badge-sync/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operationId: opId }) })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j && j.dashboard) adoptDashboardSlice(j.dashboard);
            fetch("/api/persona").then(function (r) { return r.json(); }).then(function (p) { if (p.soul) CONFIG.soul = p.soul; if (p.memory) CONFIG.memory = p.memory; }).catch(function () {});
            hydrateChatsFromServer();
            refreshOperation(opId);
          })
          .catch(function () { refreshOperation(opId); });
      };
    });
    bscope.querySelectorAll("[data-badge-dismiss]").forEach(function (b) {
      if (b.dataset.wired) return;
      b.dataset.wired = "1";
      b.onclick = function () {
        var opId = b.getAttribute("data-badge-dismiss");
        b.disabled = true;
        fetch("/api/github/badge-sync/dismiss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operationId: opId }) })
          .then(function () { refreshOperation(opId); })
          .catch(function () { refreshOperation(opId); });
      };
    });
  }
  var scope = root || document;
  if (!scope.querySelectorAll) return;
  scope.querySelectorAll("[data-op-install]").forEach(function (b) {
    if (b.dataset.wired) return;
    b.dataset.wired = "1";
    b.onclick = function () {
      b.disabled = true; b.textContent = "Installing…";
      fetch("/api/dhd/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sudo_password: "" }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.dhd) dhdState = j.dhd;
          if (j && !j.ok) {
            // The waiting operation is released as failed by the
            // bridge and its card repaints with commands; refresh
            // once more so the failure is what stays in view.
          }
          refreshOperation(b.getAttribute("data-op-install"));
        })
        .catch(function () { b.disabled = false; b.textContent = "Install missing prerequisites"; });
    };
  });
}
function refreshOperation(opId) {
  if (!opId || CONFIG.backend !== "live") return;
  fetch("/api/operations/" + encodeURIComponent(opId))
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (!j || !j.operation) return;
      var op = j.operation;
      if (dhdOperation && dhdOperation.id === opId) dhdOperation = op;
      messages.forEach(function (m) { if (m.operation && m.operation.id === opId) m.operation = op; });
      persist();
      document.querySelectorAll("[data-op-id='" + opId + "']").forEach(function (el) {
        var tmp = document.createElement("div");
        tmp.innerHTML = operationCardHtml(op);
        var fresh = tmp.firstElementChild;
        if (fresh) { el.replaceWith(fresh); wireOperationCards(fresh); }
      });
      if (view === "DHD" && dhdOperation && dhdOperation.id === opId && op.state !== "running" && op.state !== "waiting") {
        fetch("/api/status").then(function (r) { return r.json(); }).then(function (s) { if (s && s.dhd) { dhdState = s.dhd; dhdMsg = op.detail || ""; } render(); }).catch(function () { render(); });
        return;
      }
      if (op.state === "running" || op.state === "waiting") {
        if (opPollTimers[opId]) clearTimeout(opPollTimers[opId]);
        opPollTimers[opId] = setTimeout(function () { refreshOperation(opId); }, 800);
      }
    })
    .catch(function () {
      if (opPollTimers[opId]) clearTimeout(opPollTimers[opId]);
      opPollTimers[opId] = setTimeout(function () { refreshOperation(opId); }, 1500);
    });
}
function watchOperation(opId) {
  if (!opId) return;
  if (opPollTimers[opId]) clearTimeout(opPollTimers[opId]);
  opPollTimers[opId] = setTimeout(function () { refreshOperation(opId); }, 350);
}
function dhdPrereqCardHtml(d) {
  var p = d.prereqs;
  if (!p || !p.items) return "";
  var missing = p.items.filter(function (i) { return !i.ok; });
  var h = "<div class='card'><b>Prerequisites</b><p style='color:var(--dim)'>Installed with Apex on " + esc(p.label || "this machine") + " and checked again here. If a piece is ever removed, Apex can install it in this flow and then continue.</p>";
  p.items.forEach(function (i) {
    h += "<div style='display:flex;gap:8px;margin-top:7px;align-items:flex-start'><span class='dot' style='background:" + (i.ok ? "#34d399" : "var(--am)") + ";margin-top:5px'></span><div style='min-width:0'><b style='font-size:13px'>" + esc(i.name) + "</b><div style='color:var(--dim);font-size:12px'>" + esc(i.detail) + "</div>";
    if (!i.ok) h += commandBlockHtml(i.commands, i.installable ? "If the install does not work, run these exact commands" : "Manual remedy — exact commands for this machine");
    h += "</div></div>";
  });
  if (missing.some(function (i) { return i.installable; })) h += "<button class='act' id='dhd-install' aria-label='Install the missing DHD prerequisites' style='min-height:44px;margin-top:10px'>Install missing prerequisites</button>";
  var op = dhdOperation || d.lastOperation;
  if (op) { dhdOperation = op; h += operationCardHtml(op); }
  return h + "</div>";
}
function apexNodeCardHtml() {
  // Apex | Node (the home-network door; display name decided
  // 2026-11-08): its controls live on the DHD page, under the
  // DHD options - Settings keeps only a pointer. Same config
  // keys, same API paths, same fluid bridge-restart activation
  // as the control always had; only the home moved.
  var h = "";
      var ps = publicState || CONFIG.publicServer || { enabled: false, activePublic: false, bindHost: "127.0.0.1", pending: false, lanIp: "", lanUrl: "", accessCode: "", restart: { status: "idle", step: "", message: "" } };
      var rst = ps.restart || { status: "idle", step: "", message: "" };
      // Build .65: the row's live claim follows the same rule as
      // the status column's section — a last-known report from a
      // bridge that has stopped answering never reads as live.
      var rowLive = !!ps.activePublic && (CONFIG.backend !== "live" || publicReportLive);
      h += "<div class='card'><h3>Apex | Node <span style='border:1px solid var(--line);border-radius:4px;padding:0 5px;font-size:11px;color:var(--dim)'>[local]</span></h3>";
      h += "<p style='color:var(--dim)'>Turn this on and Apex serves its web page to your local network, so you can open her from a phone or tablet on the same network — same Apex, in the phone's browser. Off (the default), she answers only this machine. Flipping the switch is the whole job: the choice is saved in <span class='mono'>config/navi.config.json</span> and <b>Apex restarts her own bridge right then</b> so it takes effect — no relaunching the app yourself.</p>";
      h += "<p style='color:var(--am)'><b>Warning:</b> the access code is the knock on this door — a device that presents it still has to be approved (the first device is confirmed on this machine itself), and an approved device can use Apex in full: chat, the command line, and settings included. Share the code like a house key.</p>";
      h += "<p><button type='button' id='pub-toggle' class='" + (ps.enabled ? "act" : "ghost") + "' aria-pressed='" + (ps.enabled ? "true" : "false") + "' aria-label='Apex | Node toggle'>" + (ps.enabled ? "Apex | Node: On" : "Apex | Node: Off") + "</button></p>";
      h += "<p style='color:var(--dim)'><b style='color:var(--text)'>" + (rowLive ? "On your network" : "This machine only — 127.0.0.1:" + BRIDGE_PORT) + "</b>";
      if (rst.status === "restarting" || publicRestartPolling) h += "<br><span style='color:var(--cy)'>Restarting the bridge…</span>";
      else if (rst.status === "failed") h += "<br><span style='color:var(--red)'><b>Restart failed — step: " + esc(rst.step === "stop" ? "stopping the old bridge" : rst.step === "verify" ? "checking the new bridge's bind" : "the new bridge answering") + ".</b> " + esc(rst.message || "") + "</span>";
      else if (rst.status === "confirmed" && !ps.pending) h += "<br><span style='color:var(--green)'>" + esc(rst.message || "Live — the bridge that answers runs the saved choice.") + "</span>";
      else if (ps.pending) h += "<br><span style='color:var(--am)'>The saved choice is not live yet — the running bridge still uses the old setting. Press Restart bridge and Apex applies it herself.</span>";
      else h += "<br>The running bridge matches the saved choice.";
      h += "</p>";
      if ((rst.status === "failed" || (ps.pending && rst.status !== "restarting")) && !publicRestartPolling) h += "<p><button type='button' class='ghost' id='pub-restart' aria-label='Restart the bridge to apply the Apex | Node choice'>Restart bridge</button> <span style='color:var(--dim)'>Fallback if it still will not take: quit Apex fully and relaunch.</span></p>";
      if (ps.enabled || rowLive) {
        h += "<p style='color:var(--dim)'>Access code — shown only here, on this machine:<br><span class='mono' style='font-size:18px;letter-spacing:.2em;color:var(--text)'>" + esc(ps.accessCode || "—") + "</span> <button type='button' class='ghost' id='pub-regen' aria-label='Regenerate the Apex | Node access code'>Regenerate</button></p>";
        h += "<p style='color:var(--dim)'>A phone visiting Apex knocks with this code and a name for itself; the first phone is confirmed on this machine itself, and every phone after that waits for an approval in the Door list. Regenerating makes a new code and stops new knocks with the old one — phones already approved keep their own sessions, and the Door list revokes them one by one.</p>";
        if (ps.lanUrl) h += "<p style='color:var(--dim)'>On your phone, open this address:<br><button type='button' class='act' id='pub-lan' data-url='" + esc(ps.lanUrl) + "' aria-label='Copy the LAN address " + esc(ps.lanUrl) + "'>" + esc(ps.lanUrl) + "</button></p>";
        h += "<p style='color:var(--dim)'>Same network, that address, then the code above. This machine never needs the code.</p>";
      }
      if (publicMsg) h += "<p style='color:var(--dim)'>" + esc(publicMsg) + "</p>";
      h += "</div>";
  return h;
}
function doorWhen(epochSeconds) {
  if (!epochSeconds) return "—";
  var d = new Date(epochSeconds * 1000);
  var mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  return mon + " " + d.getDate() + ", " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
}
function seatCardHtml() {
  // Seat (v0.7.9e, #426): who is at the controls — the card on
  // Settings -> System, after the Door devices card. The list
  // is the bridge's (seatState.seats, off /api/status): the
  // active seat is marked, every other seat takes its door
  // code here and switches only on the bridge's ok (the
  // wiring reloads; a refusal names itself on this card, the
  // seat unmoved). Shotgun's door code is managed on the same
  // card: the operator tends it from his seat, and from her
  // own seat Ciel tends it herself — either way the code the
  // door manages is hers (account "ciel").
  // v0.7.10e (#436): the operator seat has NO door code of
  // its own — it opens with the NODE ACCESS CODE (the code
  // on the Public Server card) — and the card says so
  // plainly, on the operator's own card and wherever the
  // operator appears as a switch target. Copy only: no
  // behavior, ids, or API calls change.
  var h = "<div class='card'><h3>Seat \u2014 who is at the controls</h3>";
  if (!seatState) {
    h += "<p style='color:var(--dim);font-size:12px'>Reading the seat from the bridge\u2026</p>";
  } else {
    var seats = seatState.seats || [];
    seats.forEach(function (s) {
      if (s.account === seatState.account) {
        h += "<div style='margin-top:8px'><b>" + esc(s.seatName || s.account) + "</b> <span class='mono' style='color:var(--cy);font-size:11px'>Active</span></div>";
        if (s.account === "operator") h += "<p style='color:var(--dim);font-size:12px'>Your seat opens with your node access code — the code on the Public Server card. It is not a door code and is never shown here.</p>";
      } else {
        var codeWhat = s.account === "operator" ? "Operator — node access code" : "Door code";
        h += "<div style='margin-top:8px'><b>" + esc(s.seatName || s.account) + "</b><div class='row' style='gap:8px;margin-top:6px'><input class='grow' id='seat-code-" + esc(s.account) + "' type='password' autocomplete='off' placeholder='" + esc(codeWhat) + "' aria-label='" + esc(codeWhat) + " for " + esc(s.seatName || s.account) + "' style='min-height:44px'><button type='button' class='act' data-seat-switch='" + esc(s.account) + "' style='min-height:44px'>Switch to " + esc(s.seatName || s.account) + "</button></div></div>";
      }
    });
    var codeLabel = seatState.account === "operator" ? "Shotgun's door code" : "Your door code";
    h += "<p class='mono' style='color:var(--dim);font-size:12px;margin-top:14px'>" + esc(codeLabel.toUpperCase()) + "</p>";
    h += "<div class='row' style='gap:8px;margin-top:6px'><span class='mono' style='border:1px solid var(--line);background:var(--panel2);padding:8px 12px;font-weight:700;letter-spacing:.2em;font-size:16px'>" + (seatCodeShown ? esc(seatCodeShown) : "\u2022\u2022\u2022\u2022-\u2022\u2022\u2022\u2022") + "</span><button type='button' class='ghost' data-seat-code-act='show' style='min-height:44px'>Show</button><button type='button' class='ghost' data-seat-code-act='regen' style='min-height:44px'>Regenerate</button></div>";
    if (seatCodeNote) h += "<p style='color:var(--dim);font-size:12px'>" + esc(seatCodeNote) + "</p>";
  }
  if (seatMsg) h += "<p style='color:var(--am);font-size:12px'>" + esc(seatMsg) + "</p>";
  h += "</div>";
  return h;
}
function doorDevicesCardHtml() {
  // The Door — trusted devices (Build 2, #173). One renderer for
  // both homes: the DHD page (where the door's controls live) and
  // Settings → System → Door. Buttons carry the device id in a
  // data attribute, so the two homes never fight over element ids.
  var ps = publicState || CONFIG.publicServer || {};
  var devices = ps.devices || [];
  var pending = devices.filter(function (d) { return d.status === "pending"; });
  var trusted = devices.filter(function (d) { return d.status === "approved"; });
  var h = "<div class='card'><h3>The Door — trusted devices</h3>";
  h += "<p style='color:var(--dim)'>The access code no longer opens Apex by itself — it <b>knocks</b>. A new device that enters the code and names itself waits here as a pending device until a session that is already trusted approves it. An approved device gets its <b>own</b> session — 30 days, renewed while it stays in use — and can be revoked on its own, without changing the code under everyone else. The very first device at a door is confirmed <b>here, on the machine itself</b> — a code typed at a network door never lets a device in on its own, not even the first; from then on, any trusted session can approve the next knock.</p>";
  if (doorMsg) h += "<p style='color:var(--dim)'>" + esc(doorMsg) + "</p>";
  if (pending.length) {
    h += "<p class='mono' style='color:var(--am);font-size:12px;margin-top:10px'>WAITING AT THE DOOR</p>";
    pending.forEach(function (d) {
      h += "<div style='border:1px solid var(--am);border-radius:8px;padding:10px 12px;margin-top:8px'><b>" + esc(d.name || "Unnamed device") + "</b> <span style='color:var(--dim);font-size:12px'>knocked " + esc(doorWhen(d.firstSeen)) + (d.userAgent ? " · " + esc(d.userAgent) : "") + "</span><div style='margin-top:8px'><button type='button' class='act' data-door-approve='" + esc(d.id) + "' style='min-height:44px'>Approve — let it in</button> <button type='button' class='ghost' data-door-deny='" + esc(d.id) + "' style='min-height:44px'>Deny</button></div></div>";
    });
  }
  h += "<p class='mono' style='color:var(--dim);font-size:12px;margin-top:12px'>TRUSTED DEVICES</p>";
  if (!trusted.length) h += "<p style='color:var(--dim)'>None yet. The first device to knock waits here like every other — approve it from this machine and it appears here.</p>";
  trusted.forEach(function (d) {
    h += "<div style='border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-top:8px'><b>" + esc(d.name || "Unnamed device") + "</b>" + (d.expired ? " <span style='color:var(--red);font-size:12px'>EXPIRED</span>" : "") + "<div style='color:var(--dim);font-size:12px'>First seen " + esc(doorWhen(d.firstSeen)) + " · last seen " + esc(doorWhen(d.lastSeen)) + " · " + (d.expired ? "expired " : "expires ") + esc(doorWhen(d.expiresAt)) + "</div><div style='margin-top:8px'><button type='button' class='ghost' data-door-revoke='" + esc(d.id) + "' style='min-height:44px'>Revoke this device</button></div></div>";
  });
  // v0.6.11e (#313 leg 3): trusted proxies — the doors
  // believe forwarded headers only from these addresses.
  var proxies = ps.trustedProxies || [];
  h += "<p class='mono' style='color:var(--dim);font-size:12px;margin-top:14px'>TRUSTED PROXIES</p>";
  h += "<p style='color:var(--dim)'>If a reverse proxy stands in front of a door, name its address here and the doors will judge the visitor it names in its forwarded headers — throttles and the Mesh knock ledger key on the visitor, not the proxy. Naming an address lets that proxy say who really knocked; naming <span class='mono'>127.0.0.1</span> lets any process on this machine claim any visitor it likes. Empty (the default) trusts no headers at all.</p>";
  h += "<div class='row' style='gap:8px;margin-top:8px'><input class='grow mono' data-door-proxies-input type='text' placeholder='e.g. 203.0.113.7' aria-label='Trusted proxy addresses, comma separated' value='" + esc(proxies.join(", ")).replace(/'/g, "&#39;") + "'><button type='button' class='ghost' data-door-proxies-save style='min-height:44px'>Save proxies</button></div>";
  h += "</div>";
  return h;
}
function wireDoorDevices() {
  var act = function (kind, id) {
    if (CONFIG.backend !== "live") {
      var ps = CONFIG.publicServer = CONFIG.publicServer || { devices: [] };
      var list = ps.devices || [];
      if (kind === "approve") list.forEach(function (d) { if (d.id === id) { d.status = "approved"; d.expiresAt = Math.floor(Date.now() / 1000) + 30 * 24 * 3600; } });
      if (kind === "deny" || kind === "revoke") ps.devices = list.filter(function (d) { return d.id !== id; });
      publicState = ps;
      doorMsg = "Simulated: the device was " + (kind === "approve" ? "approved" : kind === "deny" ? "denied" : "revoked") + " (mock mode).";
      render();
      return;
    }
    fetch("/api/settings/public/devices/" + kind, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.publicServer) publicState = j.publicServer; doorMsg = j && j.ok ? "Done — the list above is the door as it stands now." : ((j && j.error) || "The bridge refused that."); render(); })
      .catch(function () { doorMsg = "The bridge did not answer — is it running?"; render(); });
  };
  document.querySelectorAll("[data-door-approve]").forEach(function (b) { b.onclick = function () { act("approve", b.getAttribute("data-door-approve")); }; });
  document.querySelectorAll("[data-door-deny]").forEach(function (b) { b.onclick = function () { act("deny", b.getAttribute("data-door-deny")); }; });
  document.querySelectorAll("[data-door-revoke]").forEach(function (b) { b.onclick = function () { act("revoke", b.getAttribute("data-door-revoke")); }; });
  document.querySelectorAll("[data-door-proxies-save]").forEach(function (b) { b.onclick = function () {
    var card = b.closest(".card");
    var input = card ? card.querySelector("[data-door-proxies-input]") : null;
    var value = input ? input.value : "";
    if (CONFIG.backend !== "live") { doorMsg = "Simulated: the trusted-proxy list was saved (mock mode)."; render(); return; }
    fetch("/api/settings/trusted-proxies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proxies: value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.publicServer) publicState = j.publicServer; doorMsg = j && j.ok ? "Saved — the doors read the list on every knock, starting now." : ((j && j.error) || "The bridge refused that."); render(); })
      .catch(function () { doorMsg = "The bridge did not answer — is it running?"; render(); });
  }; });
}
function dhdHtml() {
  var d = dhdViewState();
  var ps = publicState || CONFIG.publicServer || { accessCode: "" };
  var code = d.accessCode || ps.accessCode || "";
  var modeLine = !d.active ? "Off" : d.mode === "domain" ? "Domain certificate (Let's Encrypt)" : "Self-signed certificate";
  var h = "<h3>Apex | DHD - the way home</h3>";
  h += "<p style='color:var(--dim);max-width:640px'>DHD takes the same Apex you use at home and gives it a public door: Apex itself stands up a reverse proxy with TLS on this machine - no Tailscale, no tunnel service, no Certbot - and you reach her from anywhere with one address and the access code. One click is the whole setup.</p>";
  h += "<div class='card'><div class='row' style='justify-content:space-between'><b>DHD - public access <span style='border:1px solid var(--line);border-radius:4px;padding:0 5px;font-size:11px;color:var(--dim)'>[public]</span></b>" +
    "<button class='ghost' id='dhd-toggle' role='switch' aria-checked='" + (d.enabled ? "true" : "false") + "' aria-label='DHD - public access to Apex from anywhere' style='min-width:64px;min-height:44px;font-weight:700;border-color:" + (d.enabled ? "var(--green)" : "var(--line)") + ";color:" + (d.enabled ? "var(--green)" : "var(--dim)") + "'>" + (d.enabled ? "ON" : "OFF") + "</button></div>" +
    "<p class='mono' style='font-weight:700;color:" + (d.active ? "var(--green)" : "var(--text)") + "'>" + (d.active ? "On - " + modeLine : d.enabled ? "Saved on - bringing the door up..." : "Off") + "</p>";
  if (dhdMsg) h += "<p style='color:var(--dim)'>" + esc(dhdMsg) + "</p>";
  if (d.lastError) h += "<p style='color:var(--am)'>" + esc(d.lastError) + "</p>";
  h += "<p><button class='ghost' id='dhd-docs' aria-label='Open the DHD documentation page' style='min-height:40px'>Read the DHD guide in Docs</button></p></div>";
  h += dhdPrereqCardHtml(d);
  h += "<div class='card'><b>Status</b><div class='mono' style='margin-top:8px;font-size:12px;line-height:1.9'>" +
    "MODE<br><span style='color:var(--text);font-size:14px'>" + esc(modeLine) + "</span><br>" +
    "PUBLIC ADDRESS<br>" + (d.publicVerified && d.publicUrl ? "<span style='color:var(--cy);font-size:14px;word-break:break-all'>" + esc(d.publicUrl) + "</span> <span style='color:var(--green);font-size:12px'>- outside reach verified</span>" : d.publicUrl ? "<span style='color:var(--cy);font-size:14px;word-break:break-all'>" + esc(d.publicUrl) + "</span> <span style='color:var(--am);font-size:12px'>- outside reach unverified</span>" : d.active ? "<span style='color:var(--text);font-size:14px'>No public address yet - the outside door is not set up</span>" : "<span style='color:var(--text);font-size:14px'>- DHD is off</span>") + "<br>" +
    "ON THIS NETWORK (LAN)<br>" + (d.lanUrl ? "<span style='color:var(--cy);font-size:14px;word-break:break-all'>" + esc(d.lanUrl) + "</span> <span style='color:var(--dim);font-size:12px'>- works only on this network</span>" : "<span style='color:var(--text);font-size:14px'>-</span>") + "<br>" +
    "OUTSIDE REACH<br><span style='color:var(--text);font-size:14px'>" + (d.publicVerified ? "Verified - the domain resolves to this machine and its certificate is live." : d.active ? "Unverified - " + esc(d.nextStep || "Forward ports 443 and 80 on your router to this machine, or add your domain.") + (d.wanNote ? " " + esc(d.wanNote) : "") : "-") + "</span><br>" +
    "CERTIFICATE<br><span style='color:var(--text);font-size:14px'>" + (d.active ? (d.certPending ? "Domain saved - certificate pending (door answering on the self-signed certificate meanwhile)" : d.certExpiresAt ? "Expires " + esc(String(d.certExpiresAt).slice(0, 10)) + (d.certDaysLeft != null ? " - " + d.certDaysLeft + " days left" : "") + (d.mode === "domain" ? " - Apex renews it on its own at 30 days or less" : "") : "Self-signed, generated by Apex") : "-") + "</span><br>" +
    "THE DOOR ITSELF<br><span style='color:var(--text);font-size:14px'>Proxy on 80/443, forwarding to the bridge on 127.0.0.1:" + BRIDGE_PORT + ". In DHD mode the bridge never binds publicly - the proxy is the only public face, and it serves nothing before the code.</span></div></div>";
  h += "<div class='card'><b>Access code - the same key as home</b><p style='color:var(--dim)'>One code guards both doors: Apex | Node and DHD use the same access code. It is shown only here, on the machine Apex runs on. Since Build 2 the code <b>knocks</b> rather than opens: a device that presents it waits for an approval in the Door list below (the very first device is confirmed on this machine itself), and an approved device holds its own 30-day session. Share the code like a house key all the same - it is still the only way to knock. A session that comes in through DHD is a full session, the Updater included, end to end.</p>" +
    "<div class='row'><span class='mono' style='border:1px solid var(--line);background:var(--panel2);padding:8px 12px;font-weight:700;letter-spacing:.2em;font-size:16px'>" + (code ? (dhdCodeShown ? esc(code) : "••••-••••") : "No code yet - it is generated when a door first opens") + "</span>" +
    "<button class='ghost' id='dhd-code-show' aria-label='" + (dhdCodeShown ? "Hide the access code" : "Show the access code") + "' style='min-height:40px'>" + (dhdCodeShown ? "Hide" : "Show") + "</button>" +
    "<button class='ghost' id='dhd-code-regen' aria-label='Regenerate the access code - new knocks need the new code; approved devices keep their own sessions' style='min-height:40px'>Regenerate</button></div>" +
    "<p style='color:var(--dim);font-size:12px'>Regenerating stops new knocks with the old code at once. Devices already approved keep their own tokens — revoke those one by one in the Door list below.</p></div>";
  h += doorDevicesCardHtml();
  h += "<div class='card'><b>Your domain - optional, any time</b><p style='color:var(--dim)'>DHD never needs a domain: without one it runs on the self-signed certificate and your browser shows a warning that is expected (the Docs page explains it). Add your own domain whenever you like and Apex obtains its real Let's Encrypt certificate with its own built-in ACME client - no Certbot - proving the domain over port 80, then renewing on its own. Your router still has to forward 80/443 to this machine; the guide walks through it.</p>" +
    "<div class='row'><input class='grow' id='dhd-domain' type='text' placeholder='e.g. apex.example.com - blank is fine' aria-label='Custom domain for DHD' value='" + esc(d.domain || "") + "' style='min-height:44px'><button class='act' id='dhd-domain-save' aria-label='Save the DHD domain' style='min-height:44px'>Save domain</button></div>" +
    (d.domain && d.certPending ? "<p style='margin-top:8px'><button class='act' id='dhd-cert' aria-label='Run the certificate step for the saved domain' style='min-height:40px'>Get " + esc(d.domain) + "'s certificate</button></p><p style='color:var(--dim);font-size:12px'>The certificate step: account key, order, HTTP-01 challenge served through the Apex proxy on port 80, finalize, install, proxy reloads with the real certificate.</p>" : "") +
    "</div>";
  if (CONFIG.backend !== "live") h += "<div class='card'>In mock mode this page is simulated - the live bridge runs the proxy, certificates, and ACME client for real.</div>";
  h += apexNodeCardHtml();
  return h;
}
function wireDhd() {
  wireOperationCards(document);
  wireDoorDevices();
  wireApexNode();
  if (dhdOperation && (dhdOperation.state === "running" || dhdOperation.state === "waiting")) watchOperation(dhdOperation.id);
  var install = document.getElementById("dhd-install");
  if (install) install.onclick = function () {
    if (CONFIG.backend !== "live") { dhdMsg = "Simulated: prerequisites installed; the enable can continue."; render(); return; }
    install.disabled = true; install.textContent = "Installing…";
    fetch("/api/dhd/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sudo_password: "" }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.dhd) dhdState = j.dhd;
        if (j && j.operation) { dhdOperation = j.operation; watchOperation(j.operation.id); }
        dhdMsg = j && j.ok ? "Prerequisites installed and verified." : "A prerequisite install failed — its exact manual commands are in the Prerequisites card.";
        render();
      })
      .catch(function () { dhdMsg = "The bridge did not answer."; render(); });
  };
  var t = document.getElementById("dhd-toggle");
  if (t) t.onclick = function () {
    var d = dhdViewState();
    var next = !d.enabled;
    if (CONFIG.backend !== "live") {
      CONFIG.dhd = CONFIG.dhd || { enabled: false, active: false, domain: "", mode: "off", status: "off", publicUrl: "", lanIp: "", lanUrl: "", wanIp: "", wanState: "undetected", wanNote: "", publicVerified: false, outsideReach: "none", nextStep: "", domainResolvesHere: false, certExpiresAt: null, certDaysLeft: null, certPending: false, lastError: "" };
      CONFIG.dhd.enabled = next;
      CONFIG.dhd.active = next;
      CONFIG.dhd.mode = next ? (CONFIG.dhd.domain ? "domain" : "self-signed") : "off";
      CONFIG.dhd.status = next ? (CONFIG.dhd.domain && CONFIG.dhd.certPending ? "degraded" : "healthy") : "off";
      CONFIG.dhd.domainResolvesHere = next && !!CONFIG.dhd.domain && !CONFIG.dhd.certPending;
      CONFIG.dhd.publicVerified = next && CONFIG.dhd.mode === "domain" && CONFIG.dhd.domainResolvesHere;
      CONFIG.dhd.lanIp = next ? "192.168.1.50" : "";
      CONFIG.dhd.lanUrl = next ? "https://192.168.1.50" : "";
      CONFIG.dhd.wanIp = next ? "192.0.2.44" : "";
      CONFIG.dhd.wanState = next ? "public" : "undetected";
      CONFIG.dhd.wanNote = "";
      CONFIG.dhd.outsideReach = next ? (CONFIG.dhd.publicVerified ? "verified" : "unverified") : "none";
      CONFIG.dhd.nextStep = next && !CONFIG.dhd.publicVerified ? "Forward ports 443 and 80 on your router to this machine, or add your domain - outside reach stays unverified until the public path is proven." : "";
      CONFIG.dhd.publicUrl = next ? "https://" + (CONFIG.dhd.publicVerified ? CONFIG.dhd.domain : "192.0.2.44") : "";
      dhdState = CONFIG.dhd;
      dhdMsg = next ? "Simulated: the proxy answers on 443 and the local check passed (answered on this machine). Outside reach is shown separately in Status." : "DHD is off.";
      render();
      return;
    }
    fetch("/api/dhd/toggle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: next, sudo_password: "" }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.dhd) dhdState = j.dhd;
        if (next && j && j.operation) {
          dhdOperation = j.operation;
          dhdMsg = "Working — the operation card below is the live record.";
          render();
          watchOperation(j.operation.id);
        } else {
          dhdOperation = null;
          dhdMsg = "DHD is off.";
          render();
        }
      })
      .catch(function () { dhdMsg = "The bridge did not answer - is it running?"; render(); });
  };
  var docs = document.getElementById("dhd-docs");
  if (docs) docs.onclick = function () { docsPage = "dhd"; view = "Docs"; render(); };
  var show = document.getElementById("dhd-code-show");
  if (show) show.onclick = function () { dhdCodeShown = !dhdCodeShown; render(); };
  var regen = document.getElementById("dhd-code-regen");
  if (regen) regen.onclick = function () {
    if (CONFIG.backend !== "live") { dhdMsg = "Simulated: the code is regenerated from Settings in mock mode."; render(); return; }
    fetch("/api/settings/public/regenerate", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.publicServer) publicState = j.publicServer; dhdMsg = "New code saved - new knocks need the new code. Devices already approved keep their own sessions; revoke them in the Door list if you want them out."; render(); })
      .catch(function () { dhdMsg = "The bridge did not answer."; render(); });
  };
  var save = document.getElementById("dhd-domain-save");
  if (save) save.onclick = function () {
    var inp = document.getElementById("dhd-domain");
    var domain = inp ? inp.value.trim() : "";
    if (CONFIG.backend !== "live") {
      CONFIG.dhd = CONFIG.dhd || { enabled: false, active: false, domain: "", mode: "off", status: "off", publicUrl: "", lanIp: "", lanUrl: "", wanIp: "", wanState: "undetected", wanNote: "", publicVerified: false, outsideReach: "none", nextStep: "", domainResolvesHere: false, certExpiresAt: null, certDaysLeft: null, certPending: false, lastError: "" };
      CONFIG.dhd.domain = domain;
      if (CONFIG.dhd.active && domain) CONFIG.dhd.certPending = true;
      dhdState = CONFIG.dhd;
      dhdMsg = domain ? "Domain saved: " + domain + " (simulated)." : "Domain cleared (simulated).";
      render();
      return;
    }
    fetch("/api/dhd/domain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: domain }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.dhd) dhdState = j.dhd; dhdMsg = domain ? "Domain saved: " + domain + ". Its certificate step runs in the background while the door keeps answering." : "Domain cleared."; render(); })
      .catch(function () { dhdMsg = "The bridge did not answer."; render(); });
  };
  var cert = document.getElementById("dhd-cert");
  if (cert) cert.onclick = function () {
    if (CONFIG.backend !== "live") {
      CONFIG.dhd.certPending = false; CONFIG.dhd.mode = "domain"; CONFIG.dhd.status = "healthy";
      CONFIG.dhd.certExpiresAt = new Date(Date.now() + 90 * 86400000).toISOString(); CONFIG.dhd.certDaysLeft = 90;
      dhdState = CONFIG.dhd; dhdMsg = "Simulated: certificate installed and the proxy reloaded with it."; render(); return;
    }
    dhdMsg = "Running the certificate step - order, challenge on port 80, finalize, install...";
    render();
    fetch("/api/dhd/cert", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.dhd) dhdState = j.dhd; dhdMsg = j && j.ok ? "Certificate installed - the proxy reloaded with the real certificate." : (dhdState && dhdState.lastError) || "The certificate step did not finish - see the status line."; render(); })
      .catch(function () { dhdMsg = "The bridge did not answer."; render(); });
  };
}
function dhdViewState() {
  return dhdState || CONFIG.dhd || { enabled: false, active: false, domain: "", mode: "off", status: "off", publicUrl: "", lanIp: "", lanUrl: "", wanIp: "", wanState: "undetected", wanNote: "", publicVerified: false, outsideReach: "none", nextStep: "", domainResolvesHere: false, certExpiresAt: null, certDaysLeft: null, certPending: false, lastError: "" };
}
function renderDhdStatus() {
  var d = dhdViewState();
  // Build 2 (#204): the status-bar law — DHD off means the
  // DHD row is ABSENT from the status column, not an "Off"
  // placeholder. Off = no trace.
  if (!d.active) return "";
  var dot = d.status === "healthy" ? "#34d399" : (d.status === "degraded" || d.status === "starting") ? "var(--am)" : "#9fb3c8";
  var line = !d.active ? "Off - no public door" : d.status === "degraded" ? "On - domain saved, certificate pending" : d.publicVerified ? "On - " + d.domain + ", reachable anywhere" : "On - listening, outside reach unverified";
  var h = "<div class='stat'><span class='dot" + (d.active ? " pdot" : "") + "' style='background:" + dot + "'></span><span style='color:var(--dim)'>APEX DHD</span><br>" +
    "<span class='v mono' style='font-weight:700'>" + esc(line) + "</span>";
  h += "<details id='dhd-details'" + (dhdDetailsOpen ? " open" : "") + " style='margin-top:2px'><summary style='color:var(--dim);font-size:12px;cursor:pointer'>Access details</summary><div style='margin-top:6px'>";
  if (d.active && d.publicVerified && d.publicUrl) {
    h += "<div style='color:var(--dim);font-size:11px;letter-spacing:.06em'>FROM ANYWHERE, OPEN THIS ADDRESS</div>" +
      "<button class='ghost' id='dhd-copy-url' aria-label='Copy the public DHD address " + esc(d.publicUrl) + "' style='margin-top:4px;display:block;width:100%;text-align:left;font-weight:700;color:var(--cy);border-color:var(--cy);word-break:break-all;min-height:44px'>" + (dhdUrlCopied ? "Copied \u2014 " : "") + esc(d.publicUrl) + "</button>";
  } else if (d.active && d.publicUrl) {
    h += "<div style='color:var(--dim);font-size:11px;letter-spacing:.06em'>PUBLIC ADDRESS - OUTSIDE REACH NOT YET PROVEN</div>" +
      "<button class='ghost' id='dhd-copy-url' aria-label='Copy the public DHD address " + esc(d.publicUrl) + "' style='margin-top:4px;display:block;width:100%;text-align:left;font-weight:700;color:var(--cy);border-color:var(--cy);word-break:break-all;min-height:44px'>" + (dhdUrlCopied ? "Copied \u2014 " : "") + esc(d.publicUrl) + "</button>" +
      "<div style='color:var(--dim);font-size:12px;margin-top:4px'>" + esc(d.nextStep || "") + "</div>";
  } else if (d.active) {
    h += "<div style='color:var(--dim);font-size:12px'>No public address yet - outside reach unverified. " + esc(d.nextStep || "") + "</div>";
  } else {
    h += "<div style='color:var(--dim);font-size:12px'>Not set up yet - DHD is off, so there is no public address. Turn it on from the DHD page and the address will live here.</div>";
  }
  if (d.active && d.lanUrl) {
    h += "<div style='color:var(--dim);font-size:11px;letter-spacing:.06em;margin-top:8px'>ON THIS NETWORK (LAN)</div>" +
      "<button class='ghost' id='dhd-copy-lan' aria-label='Copy the LAN DHD address " + esc(d.lanUrl) + "' style='margin-top:4px;display:block;width:100%;text-align:left;font-weight:700;color:var(--cy);border-color:var(--cy);word-break:break-all;min-height:44px'>" + esc(d.lanUrl) + "</button>" +
      "<div style='color:var(--dim);font-size:12px;margin-top:2px'>Works only on this network.</div>";
  }
  var modeLine = !d.active ? "Off" : d.mode === "domain" ? "Domain certificate (Let's Encrypt)" : "Self-signed certificate";
  var certLine = !d.active ? "-" : d.certPending ? "Domain saved - certificate pending; the self-signed door answers meanwhile" : d.certExpiresAt ? "Expires " + String(d.certExpiresAt).slice(0, 10) + (d.certDaysLeft != null ? " - " + d.certDaysLeft + " days left" : "") : "Self-signed, generated by Apex";
  h += "<div style='color:var(--dim);font-size:11px;letter-spacing:.06em;margin-top:8px'>MODE</div><div class='mono' style='font-size:12px'>" + esc(modeLine) + "</div>" +
    "<div style='color:var(--dim);font-size:11px;letter-spacing:.06em;margin-top:8px'>CERTIFICATE</div><div style='font-size:12px'>" + esc(certLine) + "</div>" +
    "</div></details>";
  h += "<button class='ghost' id='dhd-open' aria-label='Open the DHD page - public access to Apex' style='margin-top:6px;display:block;width:100%;text-align:center;font-weight:700;min-height:44px'>Open DHD</button></div>";
  return h;
}
function wireApexNode() {
    // Apex | Node card (build .59; fluid activation .61): the
    // toggle saves the choice through the bridge AND starts the
    // bridge restart that applies it; the row then polls for the
    // relaunched bridge's confirmation (pollPublicRestart).
    // Regenerate persists the same way it always did.
    var pubToggle = document.getElementById("pub-toggle");
    if (pubToggle) pubToggle.onclick = function () {
      var ps = publicState || CONFIG.publicServer || { enabled: false };
      var next = !ps.enabled;
      if (CONFIG.backend !== "live") {
        CONFIG.publicServer = CONFIG.publicServer || { enabled: false, activePublic: false, bindHost: "127.0.0.1", pending: false, lanIp: "", lanUrl: "", accessCode: "", restart: { status: "idle", step: "", message: "" } };
        CONFIG.publicServer.enabled = next;
        CONFIG.publicServer.pending = next !== CONFIG.publicServer.activePublic;
        if (next && !CONFIG.publicServer.accessCode) CONFIG.publicServer.accessCode = "SIMULATED";
        if (CONFIG.publicServer.pending) {
          CONFIG.publicServer.restart = { status: "restarting", step: "restart", message: "Restarting the bridge…" };
          publicMsg = "Restarting the bridge… (mock mode — simulated).";
          render();
          var target = next;
          setTimeout(function () {
            CONFIG.publicServer.activePublic = target;
            CONFIG.publicServer.bindHost = target ? "0.0.0.0" : "127.0.0.1";
            CONFIG.publicServer.pending = false;
            CONFIG.publicServer.restart = { status: "confirmed", step: "", message: target ? "Restart complete — the bridge that answers now reports Apex | Node — on your network." : "Restart complete — the bridge that answers now reports This machine only." };
            saveCfg();
            publicMsg = CONFIG.publicServer.restart.message;
            render();
          }, 1200);
        } else {
          CONFIG.publicServer.restart = { status: "confirmed", step: "", message: "The bridge that answers already runs this choice — no restart was needed." };
          saveCfg();
          publicMsg = CONFIG.publicServer.restart.message;
          render();
        }
        return;
      }
      fetch("/api/settings/public", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: next }) }).then(function (r) { return r.json(); }).then(function (j) { publicReportLive = !!(j && j.publicServer); if (j && j.publicServer) publicState = j.publicServer; publicMsg = publicState && publicState.pending ? "Restarting the bridge…" : "Saved — the bridge that answers already runs this choice."; render(); if (publicState && publicState.pending) pollPublicRestart(); }).catch(function () { publicReportLive = false; publicMsg = "The bridge did not answer — is it running?"; render(); });
    };
    var pubRestart = document.getElementById("pub-restart");
    if (pubRestart) pubRestart.onclick = function () {
      if (CONFIG.backend !== "live") {
        var cps = CONFIG.publicServer || { enabled: false, activePublic: false };
        cps.restart = { status: "restarting", step: "restart", message: "Restarting the bridge…" };
        publicMsg = "Restarting the bridge… (mock mode — simulated).";
        render();
        setTimeout(function () {
          cps.activePublic = cps.enabled;
          cps.bindHost = cps.enabled ? "0.0.0.0" : "127.0.0.1";
          cps.pending = false;
          cps.restart = { status: "confirmed", step: "", message: cps.enabled ? "Restart complete — the bridge that answers now reports Apex | Node — on your network." : "Restart complete — the bridge that answers now reports This machine only." };
          saveCfg();
          publicMsg = cps.restart.message;
          render();
        }, 1200);
        return;
      }
      fetch("/api/settings/public/restart", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) { return r.json(); }).then(function (j) { publicReportLive = !!(j && j.publicServer); if (j && j.publicServer) publicState = j.publicServer; publicMsg = "Restarting the bridge…"; render(); pollPublicRestart(); }).catch(function () { publicReportLive = false; publicMsg = "The bridge did not answer — is it running?"; render(); });
    };
    var pubRegen = document.getElementById("pub-regen");
    if (pubRegen) pubRegen.onclick = function () {
      if (CONFIG.backend !== "live") {
        CONFIG.publicServer = CONFIG.publicServer || { enabled: true, activePublic: false, bindHost: "127.0.0.1", pending: false, lanIp: "", lanUrl: "", accessCode: "" };
        CONFIG.publicServer.accessCode = "MOCK-" + Math.floor(1000 + Math.random() * 9000);
        saveCfg();
        publicMsg = "New code (mock mode — simulated). New knocks need the new code; approved devices keep their own sessions.";
        render();
        return;
      }
      fetch("/api/settings/public/regenerate", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) { return r.json(); }).then(function (j) { publicReportLive = !!(j && j.publicServer); if (j && j.publicServer) publicState = j.publicServer; publicMsg = "New code saved — new knocks need the new code. Devices already approved keep their own sessions; revoke them in the Door list if you want them out."; render(); }).catch(function () { publicReportLive = false; publicMsg = "The bridge did not answer — is it running?"; render(); });
    };
    var pubLan = document.getElementById("pub-lan");
    if (pubLan) pubLan.onclick = function () {
      var url = pubLan.getAttribute("data-url") || "";
      var done = function () { publicMsg = "Copied " + url + " — open it on your phone, on the same network, and enter the access code."; render(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(function () { publicMsg = url; render(); });
      else { publicMsg = url; render(); }
    };
}
function wireDhdStatus() {
  var b = document.getElementById("dhd-open");
  if (b) b.onclick = function () { view = "DHD"; dockOpen = false; render(); };
  var det = document.getElementById("dhd-details");
  if (det) det.addEventListener("toggle", function () { dhdDetailsOpen = det.open; });
  var cp = document.getElementById("dhd-copy-url");
  if (cp) cp.onclick = function () {
    var d = dhdViewState();
    if (!d.publicUrl) return;
    var done = function () { dhdUrlCopied = true; render(); setTimeout(function () { if (dhdUrlCopied) { dhdUrlCopied = false; render(); } }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(d.publicUrl).then(done).catch(function () {});
  };
  var cpl = document.getElementById("dhd-copy-lan");
  if (cpl) cpl.onclick = function () {
    var d = dhdViewState();
    if (!d.lanUrl) return;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(d.lanUrl).catch(function () {});
  };
}
