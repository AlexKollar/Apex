"use strict";
// cases.js: Case Files: the list, a case's detail, new cases and evidence.

function caseSevColor(sev) { return { critical: "var(--red)", high: "var(--am)", medium: "var(--cy)", low: "#9fb3c8", info: "var(--dim)" }[sev] || "var(--dim)"; }
function caseFilesHtml() {
  var h = "<h3>Case Files</h3>";
  h += "<p style='color:var(--dim)'>The engagement workspace. A case is a folder of plain markdown on the shared desk — <span class='mono'>cases/</span> in the Vault — so it rides the Vault's backups, opens in Obsidian as it lies, and outlives any one screen. One case at a time is <b>open</b>: the open case is where Navi files findings from chat, out loud, and where chip runs can be filed.</p>";
  if (caseMsg) h += "<p style='font-size:13px'>" + esc(caseMsg) + "</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>Case Files work through the live bridge — the cases live in this install's Vault folder. Switch the backend to Live in Settings and they will be here.</div>"; return h; }
  if (caseDetailState) {
    var d = caseDetailState;
    var isOpen = caseOpenSlug === d.slug;
    h += "<div class='card'><button class='ghost' id='cf-back' style='min-height:44px'>← All cases</button>";
    h += "<h3 style='margin:10px 0 4px'>" + esc(d.name) + "</h3>";
    h += "<p class='mono' style='color:var(--dim);font-size:12px;margin:2px 0'>" + esc(d.slug) + " · status " + esc(d.status) + " · opened " + esc(d.opened) + "</p>";
    if (d.client) h += "<p style='color:var(--dim);margin:2px 0'><b>Client:</b> " + esc(d.client) + "</p>";
    if (d.scope) h += "<p style='color:var(--dim);margin:2px 0'><b>Scope:</b> " + esc(d.scope) + "</p>";
    h += "<div class='row cf-actions' style='margin-top:8px'><button class='ghost' id='cf-setopen' style='min-height:44px'>" + (isOpen ? "This is the open case — close it" : "Make this the open case") + "</button> <button class='act' id='cf-report' style='min-height:44px'>Export the report</button> <button class='ghost' id='cf-chat' style='min-height:44px'>Open the case chat</button></div>";
    h += "<p style='color:var(--dim);font-size:12px'>" + (isOpen ? "Navi files to this case from chat — say <i>“file that as a finding.”</i>" : "Only the open case receives filings from chat.") + "</p>";
    if (caseReportState && caseReportState.slug === d.slug) {
      h += "<div class='card' style='border-color:var(--cy)'><b>Report exported</b> — saved as <span class='mono'>report.md</span> in the case folder" + (caseReportState.withheld ? ", with <b>" + caseReportState.withheld + " internal note" + (caseReportState.withheld === 1 ? "" : "s") + " withheld and counted</b> in the document itself" : "") + ". <button class='ghost' id='cf-report-dl' style='min-height:44px'>Download report.md</button><details style='margin-top:6px'><summary style='color:var(--dim);font-size:12px;cursor:pointer'>Read the report</summary><pre class='exec mono' style='margin-top:6px;padding:8px 10px;font-size:12px;white-space:pre-wrap;word-break:break-word'>" + esc(caseReportState.text) + "</pre></details></div>";
    }
    // Build 2 (#199): the grown-up manifest — summary first,
    // then the fields, then the edit fold that writes them.
    if (d.summary) h += "<p style='margin:6px 0'><b>Summary:</b> " + esc(d.summary) + "</p>";
    h += "<p class='mono' style='color:var(--dim);font-size:12px;margin:2px 0'>type " + esc(d.type || "investigation") + " · priority " + esc(d.priority || "normal") + (d.owner ? " · owner " + esc(d.owner) : "") + (d.tags && d.tags.length ? " · tags " + esc(d.tags.join(", ")) : "") + (d.related && d.related.length ? " · related " + esc(d.related.join(", ")) : "") + (d.status === "closed" ? " · closed " + esc(d.closed || "") + (d.outcome ? " — outcome: " + esc(d.outcome) : "") : "") + "</p>";
    h += "<div class='row' style='margin-top:6px'><label style='font-size:13px'><input type='checkbox' id='cf-sensitive-toggle'" + (d.sensitive ? " checked" : "") + "> Sensitive case — its name and summary stay off the DHD list, and Sync badges it</label></div>";
    if (caseEditMsg) h += "<p style='font-size:13px;color:" + (caseEditMsg.indexOf("could not") === -1 && caseEditMsg.indexOf("refused") === -1 ? "var(--green)" : "var(--red)") + "'>" + esc(caseEditMsg) + "</p>";
    h += "<div class='row' style='margin-top:4px'><button class='ghost' id='cf-edit-toggle' style='min-height:44px'>" + (caseEditOpen ? "Close the editor" : "Edit the case") + "</button></div>";
    if (caseEditOpen) {
      h += "<div style='margin-top:8px;border-top:1px solid var(--line);padding-top:8px'>"
        + "<div class='row'><input class='grow' id='cf-e-summary' type='text' placeholder='Summary — one line' aria-label='Edit summary' value='" + esc(d.summary || "") + "'></div>"
        + "<div class='row' style='margin-top:6px'><select id='cf-e-type' aria-label='Edit type'>" + ["incident", "investigation", "research", "hunt", "locate"].map(function (t) { return "<option value='" + t + "'" + (d.type === t ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select>"
        + "<select id='cf-e-priority' aria-label='Edit priority'>" + ["low", "normal", "high", "critical"].map(function (t) { return "<option value='" + t + "'" + (d.priority === t ? " selected" : "") + ">" + t + " priority</option>"; }).join("") + "</select>"
        + "<select id='cf-e-status' aria-label='Edit status'>" + ["open", "closed"].map(function (t) { return "<option value='" + t + "'" + (d.status === t ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select></div>"
        + "<div class='row' style='margin-top:6px'><input class='grow' id='cf-e-tags' type='text' placeholder='Tags — comma separated' aria-label='Edit tags' value='" + esc((d.tags || []).join(", ")) + "'><input class='grow' id='cf-e-owner' type='text' placeholder='Owner' aria-label='Edit owner' value='" + esc(d.owner || "") + "'></div>"
        + "<div class='row' style='margin-top:6px'><input class='grow' id='cf-e-related' type='text' placeholder='Related cases — slugs, comma separated' aria-label='Edit related' value='" + esc((d.related || []).join(", ")) + "'><input class='grow' id='cf-e-outcome' type='text' placeholder='Outcome — when closing: the one-line disposition' aria-label='Edit outcome' value='" + esc(d.outcome || "") + "'></div>"
        + "<div class='row' style='margin-top:6px'><button class='act' id='cf-edit-save' style='min-height:44px'>Save the case</button></div></div>";
    }
    h += "</div>";
    if (d.unverified) {
      h += "<div class='card' style='border-color:var(--am)'><b>" + d.unverified + " unverified " + (d.unverified === 1 ? "entry awaits" : "entries await") + " review</b> — logged by Navi as leads. Promote what holds, strike what doesn't; a strike is noted in the timeline.</div>";
    }
    // Wire matches (Build 2, #199): awareness flowing in —
    // badged as MATCHES against the case's observables and
    // entities, never as findings.
    if (d.wireMatches && d.wireMatches.length) {
      h += "<div class='card'><h3>Wire matches</h3><p style='color:var(--dim);font-size:12px'>Stories and CVEs matching this case's observables or entities. A match is a lead to check — <b>not a finding</b>.</p>";
      d.wireMatches.forEach(function (w) {
        h += "<div style='margin-top:6px'><span class='mono' style='font-size:11px;color:var(--am)'>MATCH</span> <b>" + esc(w.title) + "</b><br><span style='color:var(--dim);font-size:12px'>" + esc(w.kind || "") + " · matched “" + esc(w.term) + "”" + (w.sourceLabel ? " · " + esc(w.sourceLabel) : "") + (w.kev ? " · <span style='color:var(--red)'>KEV</span>" : "") + "</span>" + (w.link ? " <a href='" + esc(w.link) + "' target='_blank' rel='noreferrer' style='color:var(--cy);font-size:12px'>Open ↗</a>" : "") + "</div>";
      });
      h += "</div>";
    }
    // Rooms on this case (v0.5.7e, #273): the case face of
    // the typed link — the room's header carries it back.
    if (d.rooms && d.rooms.length) {
      h += "<div class='card'><h3>Rooms on this case</h3><p style='color:var(--dim);font-size:12px'>FediChat rooms tied to this case. The room's header carries the link back here.</p>";
      d.rooms.forEach(function (r) {
        h += "<div style='margin-top:6px'><b>" + esc(r.name) + "</b> <span style='color:var(--dim);font-size:12px'>" + esc(r.fedName) + " · " + esc(r.kind) + "</span> <button class='ghost' data-case-room='" + esc(r.fedId) + "|" + esc(r.roomId) + "' style='min-height:44px'>Open the room</button></div>";
      });
      h += "</div>";
    }
    // Findings
    h += "<div class='card'><h3>Findings</h3>";
    h += "<div class='row'><input class='grow' id='cf-f-title' type='text' placeholder='Finding title — e.g. Expired TLS certificate on the portal' aria-label='Finding title'></div>";
    h += "<div class='row' style='margin-top:6px'><select id='cf-f-sev' aria-label='Finding severity'><option value='critical'>Critical</option><option value='high'>High</option><option value='medium' selected>Medium</option><option value='low'>Low</option><option value='info'>Info</option></select><label style='color:var(--dim);font-size:13px'><input type='checkbox' id='cf-f-internal'> Internal — withheld from report exports (and counted there)</label></div>";
    h += "<textarea id='cf-f-body' rows='4' placeholder='What you found, how you proved it, what it means.' aria-label='Finding detail' style='margin-top:6px'></textarea>";
    h += "<div class='row' style='margin-top:6px'><button class='act' id='cf-f-add' style='min-height:44px'>File the finding</button>" + (lastChatExec ? " <button class='ghost' id='cf-file-exec' style='min-height:44px'>File the latest chat output as a finding</button>" : "") + "</div>";
    if (!d.findings.length) h += "<p style='color:var(--dim)'>No findings yet.</p>";
    d.findings.forEach(function (f) {
      h += "<div class='card' style='margin-top:8px'><b>" + esc(f.title) + "</b> <span class='mono' style='font-size:11px;color:" + caseSevColor(f.severity) + "'>" + esc(f.severity.toUpperCase()) + "</span>" + (f.internal ? " <span class='mono' style='font-size:11px;color:var(--am)'>INTERNAL</span>" : "") + (f.author === "navi" ? " <span class='mono' style='font-size:11px;color:#34d399'>FILED BY NAVI</span>" : "") + (f.state === "lead" ? " <span class='mono' style='font-size:11px;color:var(--am)'>LEAD — UNVERIFIED</span>" : " <span class='mono' style='font-size:11px;color:var(--dim)'>CONFIRMED</span>") + "<br><span style='color:var(--dim);font-size:12px'>" + esc(f.filed) + " · " + esc(f.file) + "</span><div class='md' style='margin-top:4px'>" + mdToHtml(f.body, "cases/" + d.slug + "/") + "</div>"
        + (f.state === "lead" ? "<div class='row' style='margin-top:6px'><button class='act' data-cf-review='findings' data-cf-key='" + esc(f.file) + "' data-cf-action='promote' style='min-height:44px'>Promote to confirmed</button><button class='ghost' data-cf-review='findings' data-cf-key='" + esc(f.file) + "' data-cf-action='strike' style='min-height:44px;color:var(--red)'>Strike it</button></div>" : "")
        // The delete door (v0.5.9e, #280): every finding
        // carries one. A finding born from a dossier element
        // deletes the ELEMENT — from the dossier, every case
        // it stands in, the Vault formations — and the arm
        // strip says so before it fires; any other finding
        // is removed from this case alone. The case's
        // custody record keeps the line either way.
        + (cfDelArm === f.file
          ? "<div class='card' style='margin-top:6px;border-color:var(--red)'><p style='font-size:13px'>"
            + (f.element
              ? "Delete <b>" + esc(f.title) + "</b>? It is a dossier element — it also leaves " + (f.homes && f.homes.dossier ? "the dossier <b>" + esc(f.homes.dossier) + "</b>" : "its dossier") + (f.homes && f.homes.cases && f.homes.cases.length > 1 ? ", every case it stands in (" + f.homes.cases.length + ")" : "") + " and the Vault formations. Every case it leaves keeps a custody line naming this case as where it was deleted from."
              : (f.elements && f.elements.length
                ? "Delete <b>" + esc(f.title) + "</b>? This filing carries " + f.elements.length + " dossier element(s) into this case. Deleting the filing removes it from this case and its formed Vault document only — the elements stay in their dossier, where each can be deleted on its own."
                : "Delete <b>" + esc(f.title) + "</b>? It leaves this case and its formed Vault document; nothing else is touched. The case's custody record keeps the line."))
            + "</p><div class='row' style='margin-top:6px'><input class='grow' id='cf-del-reason' type='text' placeholder='Reason (optional) — irrelevant / repeat / incorrect…' aria-label='Reason for deleting (optional)'><button class='ghost' data-cf-delfinding-ok='" + esc(f.file) + "' style='min-height:44px;color:var(--red)'>Delete</button><button class='ghost' data-cf-delfinding-no='1' style='min-height:44px'>Keep it</button></div></div>"
          : "<div class='row' style='margin-top:6px'><button class='ghost' data-cf-delfinding='" + esc(f.file) + "' style='min-height:44px' aria-label='Delete finding " + esc(f.title) + "'>Delete</button></div>")
        + "</div>";
    });
    h += "</div>";
    // Entities (Build 2, #199): the cast register. Navi's
    // auto-logged entries wear their LEAD badge and their
    // provenance; review is one tap.
    h += "<div class='card'><h3>Entities</h3>";
    h += "<div class='row'><input class='grow' id='cf-ent-name' type='text' placeholder='Name — a person, org, account, system, or place' aria-label='Entity name'><select id='cf-ent-type' aria-label='Entity type'><option value='person'>person</option><option value='org'>org</option><option value='account'>account</option><option value='system'>system</option><option value='place'>place</option><option value='other'>other</option></select><input class='grow' id='cf-ent-role' type='text' placeholder='Role in the case' aria-label='Entity role'></div>";
    h += "<div class='row' style='margin-top:6px'><button class='act' id='cf-ent-add' style='min-height:44px'>Add the entity</button></div>";
    if (!(d.entities || []).length) h += "<p style='color:var(--dim)'>No entities yet — the cast assembles here.</p>";
    (d.entities || []).forEach(function (e) {
      var f = e.fields || {};
      h += "<div class='card' style='margin-top:8px'><b>" + esc(e.heading) + "</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(f.type || "other") + "</span>" + (f.author === "navi" ? " <span class='mono' style='font-size:11px;color:#34d399'>LOGGED BY NAVI</span>" : "") + (f.state === "lead" ? " <span class='mono' style='font-size:11px;color:var(--am)'>LEAD — UNVERIFIED</span>" : " <span class='mono' style='font-size:11px;color:var(--dim)'>CONFIRMED</span>")
        + (f.role ? "<br><span style='font-size:13px'>" + esc(f.role) + "</span>" : "")
        + (f.aliases ? "<br><span style='color:var(--dim);font-size:12px'>aliases: " + esc(f.aliases) + "</span>" : "")
        + (f.identifiers ? "<br><span style='color:var(--dim);font-size:12px'>identifiers: " + esc(f.identifiers) + "</span>" : "")
        + "<br><span style='color:var(--dim);font-size:12px'>" + esc(f.filed || "") + (f.source ? " · " + esc(f.source) : "") + "</span>"
        + (e.body ? "<div class='md' style='margin-top:4px'>" + mdToHtml(e.body, "cases/" + d.slug + "/") + "</div>" : "")
        + (f.state === "lead" ? "<div class='row' style='margin-top:6px'><button class='act' data-cf-review='entities' data-cf-key='" + esc(e.key) + "' data-cf-action='promote' style='min-height:44px'>Promote to confirmed</button><button class='ghost' data-cf-review='entities' data-cf-key='" + esc(e.key) + "' data-cf-action='strike' style='min-height:44px;color:var(--red)'>Strike it</button></div>" : "")
        + "</div>";
    });
    h += "</div>";
    // Observables (Build 2, #199): the IOC register — also
    // the Wire/TIC case-terms source.
    h += "<div class='card'><h3>Observables</h3>";
    h += "<div class='row'><input class='grow' id='cf-obs-value' type='text' placeholder='Value — an IP, domain, URL, hash, file, wallet…' aria-label='Observable value'><select id='cf-obs-kind' aria-label='Observable kind'><option value='ip'>ip</option><option value='domain'>domain</option><option value='url'>url</option><option value='hash'>hash</option><option value='file'>file</option><option value='wallet'>wallet</option><option value='other'>other</option></select><input class='grow' id='cf-obs-ctx' type='text' placeholder='Context — where it was seen' aria-label='Observable context'></div>";
    h += "<div class='row' style='margin-top:6px'><button class='act' id='cf-obs-add' style='min-height:44px'>Add the observable</button></div>";
    if (!(d.observables || []).length) h += "<p style='color:var(--dim)'>No observables yet. What lands here feeds the Wire's case matching.</p>";
    (d.observables || []).forEach(function (e) {
      var f = e.fields || {};
      h += "<div class='card' style='margin-top:8px'><span class='mono'><b>" + esc(e.heading) + "</b></span> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(f.kind || "other") + "</span>" + (f.author === "navi" ? " <span class='mono' style='font-size:11px;color:#34d399'>LOGGED BY NAVI</span>" : "") + (f.state === "lead" ? " <span class='mono' style='font-size:11px;color:var(--am)'>LEAD — UNVERIFIED</span>" : " <span class='mono' style='font-size:11px;color:var(--dim)'>CONFIRMED</span>")
        + "<br><span style='color:var(--dim);font-size:12px'>" + esc(f.filed || "") + (f.source ? " · " + esc(f.source) : "") + "</span>"
        + (e.body ? "<div class='md' style='margin-top:4px'>" + mdToHtml(e.body, "cases/" + d.slug + "/") + "</div>" : "")
        + (f.state === "lead" ? "<div class='row' style='margin-top:6px'><button class='act' data-cf-review='observables' data-cf-key='" + esc(e.key) + "' data-cf-action='promote' style='min-height:44px'>Promote to confirmed</button><button class='ghost' data-cf-review='observables' data-cf-key='" + esc(e.key) + "' data-cf-action='strike' style='min-height:44px;color:var(--red)'>Strike it</button></div>" : "")
        + "</div>";
    });
    h += "</div>";
    // Tasks (Build 2, #199): next steps — Navi proposes, the
    // operator checks off.
    h += "<div class='card'><h3>Tasks</h3>";
    h += "<div class='row'><input class='grow' id='cf-task-text' type='text' placeholder='A next step — e.g. Pull the mailbox audit log' aria-label='Task text'></div>";
    h += "<div class='row' style='margin-top:6px'><button class='act' id='cf-task-add' style='min-height:44px'>Add the task</button></div>";
    if (!(d.tasks || []).length) h += "<p style='color:var(--dim)'>No tasks yet.</p>";
    (d.tasks || []).forEach(function (e) {
      var f = e.fields || {};
      var done = String(f.done || "").toLowerCase() === "yes";
      // v0.6.6e (#330): a task standing as her PROPOSAL is
      // settled, not checked off — Approve opens it as a
      // standing task, Dismiss strikes it (the strike stands
      // on the case's timeline). The badge names the state
      // the register carries, never a guess from authorship.
      var proposed = String(f.state || "").toLowerCase() === "proposed";
      h += "<div class='row' style='margin-top:6px'><span class='grow' style='font-size:13px;" + (done ? "color:var(--dim);text-decoration:line-through" : "") + "'>" + esc(e.heading) + (proposed ? " <span class='mono' style='font-size:11px;color:#34d399'>PROPOSED BY NAVI — AWAITING APPROVAL</span>" : (f.author === "navi" ? " <span class='mono' style='font-size:11px;color:#34d399'>PROPOSED BY NAVI</span>" : "")) + "</span>"
        + (proposed
          ? "<button class='act' data-cf-review='tasks' data-cf-key='" + esc(e.key) + "' data-cf-action='approve' style='min-height:44px'>Approve</button><button class='ghost' data-cf-review='tasks' data-cf-key='" + esc(e.key) + "' data-cf-action='dismiss' style='min-height:44px;color:var(--red)'>Dismiss</button>"
          : "<button class='ghost' data-cf-review='tasks' data-cf-key='" + esc(e.key) + "' data-cf-action='" + (done ? "reopen" : "done") + "' style='min-height:44px'>" + (done ? "Reopen" : "Done") + "</button>")
        + "</div>";
    });
    h += "</div>";
    // Evidence
    h += "<div class='card'><h3>Evidence</h3>";
    h += "<div id='cf-drop' tabindex='0' role='button' aria-label='Drop evidence files here or activate to upload' style='border:1px dashed " + (caseDragOver ? "var(--accent)" : "var(--line)") + ";border-radius:8px;padding:16px 12px;text-align:center;cursor:pointer'><b>" + (caseDragOver ? "Drop the evidence to file it" : "Drag files here") + "</b><br><span style='color:var(--dim);font-size:12px'>anything the case needs to keep — or click to upload</span><input id='cf-files' type='file' multiple style='display:none' aria-label='Upload evidence files'></div>";
    if (!d.evidence.length) h += "<p style='color:var(--dim)'>No evidence files yet.</p>";
    d.evidence.forEach(function (ev) {
      h += "<div style='margin-top:8px'><div class='row'><span class='mono grow' style='font-size:12px'>" + esc(ev.name) + "</span><span style='color:var(--dim);font-size:12px'>" + ev.size + " bytes</span></div>"
        + (ev.sha256 ? "<div class='mono' style='color:var(--dim);font-size:11px;word-break:break-all'>SHA-256 " + esc(ev.sha256) + "</div>" : "<div style='color:var(--am);font-size:12px'>Not yet in the custody register — no hash on file.</div>")
        + (ev.description ? "<div style='font-size:13px;margin-top:2px'>" + esc(ev.description) + "</div>" : "")
        + (ev.acquired ? "<div style='color:var(--dim);font-size:12px'>Acquired: " + esc(ev.acquired) + "</div>" : "")
        + (ev.custody ? "<div style='color:var(--dim);font-size:12px'>Custody: " + esc(ev.custody) + "</div>" : "")
        + "</div>";
    });
    h += "</div>";
    // Timeline
    h += "<div class='card'><h3>Timeline</h3>";
    h += "<div class='row'><input class='grow' id='cf-t-title' type='text' placeholder='Entry title — e.g. Kickoff call with the client' aria-label='Timeline entry title'></div>";
    h += "<textarea id='cf-t-body' rows='3' placeholder='What happened.' aria-label='Timeline entry detail' style='margin-top:6px'></textarea>";
    h += "<div class='row' style='margin-top:6px'><button class='act' id='cf-t-add' style='min-height:44px'>Add the entry</button></div>";
    if (!d.timeline.length) h += "<p style='color:var(--dim)'>No entries yet.</p>";
    d.timeline.forEach(function (e) { h += "<div style='margin-top:10px'><b>" + esc(e.title) + "</b> <span class='mono' style='color:var(--dim);font-size:11px'>" + esc(e.date) + "</span><div class='md' style='color:var(--dim)'>" + mdToHtml(e.body, "cases/" + d.slug + "/") + "</div></div>"; });
    h += "</div>";
    // Delete this case (Build 15, #163): complete, and confirmed
    // in words before it happens — the confirm names the case,
    // everything of it in the Vault, and its tied chat, and
    // states the backup truth. No one-tap accidents.
    h += "<div class='card' style='border-color:var(--red)'><h3 style='color:var(--red)'>Delete this case</h3>";
    if (caseDeleteArm === d.slug) {
      h += "<p>Deleting <b>" + esc(d.name) + "</b> removes all of it, for good:</p>";
      h += "<p style='color:var(--dim)'>· the case itself and <b>every file it owns in the Vault</b> — " + d.findings.length + " finding" + (d.findings.length === 1 ? "" : "s") + ", " + d.evidence.length + " evidence file" + (d.evidence.length === 1 ? "" : "s") + ", " + d.timeline.length + " timeline entr" + (d.timeline.length === 1 ? "y" : "ies") + ", its manifest and any exported report;<br>· <b>its tied chat</b> — the whole case conversation goes with it.</p>";
      h += "<p style='color:var(--dim)'>Backups already taken keep the copies inside them — deleting here does not reach into backup history.</p>";
      h += "<div class='row' style='margin-top:8px'><button class='act' id='cf-del-yes' style='min-height:44px;background:var(--red);border-color:var(--red);color:#14100f'>Delete the case, its files, and its chat</button> <button class='ghost' id='cf-del-no' style='min-height:44px'>Keep the case</button></div>";
    } else {
      h += "<p style='color:var(--dim)'>Removing a case removes all of its files from the Vault as well — and its tied chat. There is no undo here; backups already taken keep their snapshot copies.</p>";
      h += "<div class='row' style='margin-top:8px'><button class='ghost' id='cf-del' style='min-height:44px;color:var(--red)'>Delete this case…</button></div>";
    }
    h += "</div>";
    return h;
  }
  // The list (cold start lands here, always — #114's rule).
  if (!casesState && !casesFetching) refreshCases();
  h += "<div class='card'><h3>Open a case</h3><div class='row'><input class='grow' id='cf-name' type='text' placeholder='Case name — e.g. Q3 external assessment' aria-label='Case name'></div><div class='row' style='margin-top:6px'><input class='grow' id='cf-client' type='text' placeholder='Client' aria-label='Case client'><input class='grow' id='cf-scope' type='text' placeholder='Scope — e.g. external, one host' aria-label='Case scope'></div>"
    + "<div class='row' style='margin-top:6px'><input class='grow' id='cf-summary' type='text' placeholder='Summary — one line: what this case is and where it stands' aria-label='Case summary'></div>"
    + "<div class='row' style='margin-top:6px'><select id='cf-type' aria-label='Case type'><option value='incident'>Incident</option><option value='investigation' selected>Investigation</option><option value='research'>Research</option><option value='hunt'>Hunt</option><option value='locate'>Locate</option></select><select id='cf-priority' aria-label='Case priority'><option value='low'>Low priority</option><option value='normal' selected>Normal priority</option><option value='high'>High priority</option><option value='critical'>Critical priority</option></select><input class='grow' id='cf-tags' type='text' placeholder='Tags — comma separated' aria-label='Case tags'><label style='color:var(--dim);font-size:13px'><input type='checkbox' id='cf-sensitive'> Sensitive</label></div>"
    + "<div class='row' style='margin-top:6px'><button class='act' id='cf-create' style='min-height:44px'>Create the case</button></div></div>";
  if (casesFetching && !casesState) h += "<p style='color:var(--dim)'>Reading the cases from the desk…</p>";
  (casesState || []).forEach(function (c) {
    var delArm = caseListDeleteArm === c.slug;
    h += "<div class='card' style='margin-top:8px'><b>" + esc(c.name) + "</b>" + (caseOpenSlug === c.slug ? " <span class='mono' style='font-size:11px;color:#34d399'>OPEN</span>" : "") + (c.sensitive ? " <span class='mono' style='font-size:11px;color:var(--red)'>SENSITIVE</span>" : "") + (c.priority && c.priority !== "normal" ? " <span class='mono' style='font-size:11px;color:" + caseSevColor(c.priority === "critical" ? "critical" : c.priority === "high" ? "high" : "low") + "'>" + esc(c.priority.toUpperCase()) + "</span>" : "") + (c.unverified ? " <span class='mono' style='font-size:11px;color:var(--am)'>" + c.unverified + " UNVERIFIED</span>" : "")
      + (c.summary ? "<br><span style='font-size:13px'>" + esc(c.summary) + "</span>" : "")
      + "<br><span style='color:var(--dim);font-size:12px'>" + esc(c.client || "—") + " · " + esc(c.status) + (c.type ? " · " + esc(c.type) : "") + " · opened " + esc(c.opened) + (c.status === "closed" && c.outcome ? " · outcome: " + esc(c.outcome) : "") + "</span>"
      + (c.tags && c.tags.length ? "<br><span style='color:var(--dim);font-size:12px'>tags: " + esc(c.tags.join(", ")) + "</span>" : "")
      + "<br><span style='color:var(--dim);font-size:12px'>" + c.findings + " finding" + (c.findings === 1 ? "" : "s") + " · " + c.evidence + " evidence · " + c.timeline + " timeline" + (typeof c.entities === "number" ? " · " + c.entities + " entities · " + c.observables + " observables · " + c.tasksOpen + " open tasks" : "") + "</span><div class='row' style='margin-top:6px'><button class='act' data-case-open='" + esc(c.slug) + "' style='min-height:44px'>Open the case</button>" +
      (delArm ? "" : "<button class='ghost' data-case-del='" + esc(c.slug) + "' style='min-height:44px;color:var(--red)'>Delete</button>") + "</div>" +
      (delArm ? "<div style='margin-top:8px;border-top:1px solid var(--line);padding-top:8px'><span style='color:var(--am);font-size:12px'>Delete <b>" + esc(c.name) + "</b>? That removes the case and every file it owns in the Vault — " + c.findings + " finding" + (c.findings === 1 ? "" : "s") + ", " + c.evidence + " evidence file" + (c.evidence === 1 ? "" : "s") + ", " + c.timeline + " timeline entr" + (c.timeline === 1 ? "y" : "ies") + " — and its tied chat. The deletion travels with Sync, so it won't come back from your other machine; copies inside backups already taken stay in those backups.</span><div class='row' style='margin-top:6px'><button class='act' data-case-del-yes='" + esc(c.slug) + "' data-case-name='" + esc(c.name) + "' style='min-height:44px;background:var(--red);border-color:var(--red);color:#14100f'>Delete the case</button><button class='ghost' data-case-del-no='1' style='min-height:44px'>Keep it</button></div></div>" : "") +
      "</div>";
  });
  if (casesState && !casesState.length) h += "<p style='color:var(--dim)'>No cases yet — the desk is clear. Open the first one above.</p>";
  return h;
}
function casePost(path, body, done) {
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(function (r) { return r.json(); })
    .then(function (j) { done(j || {}); })
    .catch(function () { caseMsg = "The bridge didn't answer — nothing was filed."; render(); });
}
function jumpToCaseChat(slug, onFail) {
  // The one road into a case's own chat (Build 15, #161): the
  // bridge ensures the bound thread and hands back its record;
  // the app seats it in the store and lands on it. The case
  // page's "Open the case chat" walks it, and so does the
  // intake receipt's button (v0.4.5e, #241) — one path, rigged
  // the same way in both places, never a decorative door.
  casePost("/api/cases/chat", { case: slug }, function (j) {
    if (j.ok && j.chat) {
      var rec = j.chat;
      if (!chats.some(function (c) { return c.id === rec.id; })) chats.push(rec);
      activeChatId = rec.id; messages = rec.messages; persist(); landOnChat();
    } else if (onFail) {
      onFail(j || {});
    }
  });
}
// --- New case from chat (v0.4.5e, #241, Route B) ----------------
// The deterministic companion to the conversational intake:
// the composer's New case button asks the bridge to swipe the
// active conversation into a draft (/api/cases/draft), shows
// it as a form the operator confirms or corrects, and on
// submit composes the ordinary doors — create, the lead door
// for the checked register entries, open, and the jump into
// the case's own chat. Every refusal lands on the form itself.
function ncPost(path, body, done, fail) {
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(function (r) { return r.json(); })
    .then(function (j) { done(j || {}); })
    .catch(function () { if (fail) fail(); });
}
function openNewCaseForm() {
  newCaseState = { busy: true, submitting: false, note: "", name: "", client: "", scope: "", summary: "", type: "", priority: "", tags: "", sensitive: false, entities: [], observables: [] };
  render();
  ncPost("/api/cases/draft", { chatId: activeChatId }, function (j) {
    if (!newCaseState) return; // closed while she swiped
    newCaseState.busy = false;
    if (j.ok && j.draft) {
      var dr = j.draft;
      newCaseState.name = dr.name || ""; newCaseState.client = dr.client || "";
      newCaseState.scope = dr.scope || ""; newCaseState.summary = dr.summary || "";
      newCaseState.type = dr.type || ""; newCaseState.priority = dr.priority || "";
      newCaseState.tags = dr.tags || ""; newCaseState.sensitive = !!dr.sensitive;
      newCaseState.entities = (dr.entities || []).map(function (e) { return { name: e.name || "", type: e.type || "other", role: e.role || "", on: true }; });
      newCaseState.observables = (dr.observables || []).map(function (o) { return { value: o.value || "", kind: o.kind || "other", context: o.context || "", on: true }; });
    } else {
      newCaseState.note = j.error || "The draft could not be read — the form is blank, and the fields are yours to fill.";
    }
    render();
  }, function () {
    if (!newCaseState) return;
    newCaseState.busy = false;
    newCaseState.note = "The bridge didn't answer, so there is no swipe — the form is blank, and the fields are yours to fill.";
    render();
  });
}
function newCaseFormHtml() {
  var st = newCaseState;
  if (!st) return "";
  var typeOpts = ["incident", "investigation", "research", "hunt", "locate"].map(function (t) { return "<option value='" + t + "'" + (st.type === t ? " selected" : "") + ">" + t + "</option>"; }).join("");
  var prioOpts = ["low", "normal", "high", "critical"].map(function (t) { return "<option value='" + t + "'" + (st.priority === t ? " selected" : "") + ">" + t + "</option>"; }).join("");
  var h = "<div id='nc-shade'></div>";
  h += "<div id='nc-dialog' role='dialog' aria-modal='true' aria-label='Start a new case from this chat'>";
  h += "<div style='display:flex;gap:8px;align-items:flex-start;justify-content:space-between'><div><b style='font-size:15px'>New case — from this chat</b><div style='color:var(--dim);font-size:12px;margin-top:2px'>Navi swiped this conversation for the shape of the case. Confirm or correct it — nothing is created until you start it, and what she swiped lands as unverified leads for your review.</div></div><button class='ghost' data-nc-cancel aria-label='Close the new case form' style='min-height:44px;flex:0 0 auto'>Close</button></div>";
  if (st.busy) h += "<p style='margin-top:10px;color:var(--dim)'>Navi is swiping this conversation…</p>";
  if (st.note) h += "<p style='margin-top:10px;color:var(--am)'>" + esc(st.note) + "</p>";
  h += "<div class='row' style='margin-top:10px'><input class='grow' id='nc-name' type='text' placeholder='Case name — required' aria-label='Case name' value='" + esc(st.name) + "'></div>";
  h += "<div class='row' style='margin-top:8px'><input class='grow' id='nc-client' type='text' placeholder='Client' aria-label='Client' value='" + esc(st.client) + "'><input class='grow' id='nc-scope' type='text' placeholder='Scope' aria-label='Scope' value='" + esc(st.scope) + "'></div>";
  h += "<div class='row' style='margin-top:8px'><input class='grow' id='nc-summary' type='text' placeholder='Summary — one or two lines' aria-label='Summary' value='" + esc(st.summary) + "'></div>";
  h += "<div class='row' style='margin-top:8px'><select id='nc-type' aria-label='Case type'>" + typeOpts + "</select><select id='nc-priority' aria-label='Priority'>" + prioOpts + "</select><input class='grow' id='nc-tags' type='text' placeholder='Tags, comma-separated' aria-label='Tags' value='" + esc(st.tags) + "'></div>";
  h += "<label style='display:flex;gap:8px;align-items:center;margin-top:10px;font-size:13px'><input type='checkbox' id='nc-sensitive' style='width:20px;height:20px'" + (st.sensitive ? " checked" : "") + "> Sensitive — its name and details stay home through the DHD door</label>";
  if (st.entities.length) {
    h += "<div class='mono' style='font-size:11px;color:var(--dim);margin-top:12px'>ENTITIES SHE SWIPED — UNVERIFIED LEADS</div>";
    st.entities.forEach(function (e, i) {
      h += "<label class='nc-check'><input type='checkbox' id='nc-ent-" + i + "'" + (e.on !== false ? " checked" : "") + "><span><b>" + esc(e.name) + "</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(e.type.toUpperCase()) + "</span>" + (e.role ? "<br><span style='color:var(--dim);font-size:12px'>" + esc(e.role) + "</span>" : "") + "</span></label>";
    });
  }
  if (st.observables.length) {
    h += "<div class='mono' style='font-size:11px;color:var(--dim);margin-top:12px'>OBSERVABLES SHE SWIPED — UNVERIFIED LEADS</div>";
    st.observables.forEach(function (o, i) {
      h += "<label class='nc-check'><input type='checkbox' id='nc-obs-" + i + "'" + (o.on !== false ? " checked" : "") + "><span><b class='mono' style='font-size:13px'>" + esc(o.value) + "</b> <span class='mono' style='font-size:11px;color:var(--dim)'>" + esc(o.kind.toUpperCase()) + "</span>" + (o.context ? "<br><span style='color:var(--dim);font-size:12px'>" + esc(o.context) + "</span>" : "") + "</span></label>";
    });
  }
  h += "<div class='row' style='margin-top:14px'><button class='ghost' data-nc-cancel style='min-height:44px'>Cancel</button><button class='act grow' id='nc-submit' style='min-height:44px'" + (st.busy || st.submitting ? " disabled" : "") + ">" + (st.submitting ? "Starting…" : "Start the case") + "</button></div>";
  return h + "</div>";
}
function harvestNewCaseForm() {
  var st = newCaseState;
  if (!st) return;
  var g = function (id) { var el = document.getElementById(id); return el ? el.value : ""; };
  st.name = g("nc-name"); st.client = g("nc-client"); st.scope = g("nc-scope"); st.summary = g("nc-summary");
  st.type = g("nc-type"); st.priority = g("nc-priority"); st.tags = g("nc-tags");
  var sen = document.getElementById("nc-sensitive");
  st.sensitive = !!(sen && sen.checked);
  st.entities.forEach(function (e, i) { var c = document.getElementById("nc-ent-" + i); if (c) e.on = !!c.checked; });
  st.observables.forEach(function (o, i) { var c = document.getElementById("nc-obs-" + i); if (c) o.on = !!c.checked; });
}
function submitNewCaseForm() {
  var st = newCaseState;
  if (!st || st.submitting || st.busy) return;
  harvestNewCaseForm();
  if (!st.name.trim()) { st.note = "A case needs a name — give it one and it can be started."; render(); return; }
  st.submitting = true; st.note = ""; render();
  var fail = function (what) {
    if (!newCaseState) return;
    newCaseState.submitting = false;
    newCaseState.note = what;
    render();
  };
  ncPost("/api/cases/create", { name: st.name, client: st.client, scope: st.scope, fields: { summary: st.summary, type: st.type || "investigation", priority: st.priority || "normal", tags: st.tags, sensitive: !!st.sensitive } }, function (j) {
    if (!newCaseState) return;
    if (!j.ok || !j.case) { fail(j.error || "The case could not be opened."); return; }
    var slug = j.case.slug;
    var queue = [];
    st.entities.forEach(function (e) { if (e.on !== false) queue.push({ register: "entities", heading: e.name, fields: { type: e.type || "other", role: e.role || "" }, body: "" }); });
    st.observables.forEach(function (o) { if (o.on !== false) queue.push({ register: "observables", heading: o.value, fields: { kind: o.kind || "other" }, body: o.context || "" }); });
    var step = function (i) {
      if (!newCaseState) return;
      if (i >= queue.length) {
        ncPost("/api/cases/open", { case: slug }, function () {
          newCaseState = null;
          caseOpenSlug = slug;
          try { localStorage.setItem("navi.openCase", slug); } catch (e) {}
          hydrateChatsFromServer();
          jumpToCaseChat(slug, function () { render(); });
        }, function () { newCaseState = null; jumpToCaseChat(slug, function () { render(); }); });
        return;
      }
      var q = queue[i];
      ncPost("/api/cases/register", { case: slug, register: q.register, heading: q.heading, fields: q.fields, body: q.body, unverified: true }, function (rj) {
        if (!newCaseState) return;
        if (!rj.ok) { fail((rj.error || "An entry could not be filed.") + " The case itself stands — find it in Case Files, and the rest can be filed from there."); return; }
        step(i + 1);
      }, function () { fail("The bridge stopped answering mid-filing. The case itself stands — find it in Case Files, and the rest can be filed from there."); });
    };
    step(0);
  }, function () { fail("The bridge didn't answer — nothing was created."); });
}
function afterCaseDeleted(slug, name) {
  // After a case delete lands (Build 15, #163; shared by the
  // detail card and, since Build 3's #177, the cases list): the
  // tied chat goes with the case — out of this window's store
  // too, so the write-through cannot resurrect it at the next
  // persist — the open-case pointer clears if it pointed here,
  // and the view resets to the list with the verdict stated.
  var before = chats.length;
  chats = chats.filter(function (c) { return c.case !== slug; });
  if (!chats.length) seedChats();
  if (!chats.some(function (c) { return c.id === activeChatId; })) { activeChatId = chats[0].id; messages = chats[0].messages; }
  if (caseOpenSlug === slug) { caseOpenSlug = ""; try { localStorage.setItem("navi.openCase", ""); } catch (e) {} openCaseState = null; }
  caseDetailState = null; casesState = null; caseReportState = null;
  caseMsg = "Deleted — " + name + " and all of its files are gone from the Vault" + (chats.length !== before ? ", and its chat went with it" : "") + ". The deletion travels with Sync, so it won't come back from your other machine. Copies inside backups already taken are untouched.";
  persist();
}
function wireCaseFiles() {
  var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
  bind("cf-create", function () {
    var name = (document.getElementById("cf-name") || {}).value || "";
    var client = (document.getElementById("cf-client") || {}).value || "";
    var scope = (document.getElementById("cf-scope") || {}).value || "";
    var fields = {
      summary: (document.getElementById("cf-summary") || {}).value || "",
      type: (document.getElementById("cf-type") || {}).value || "investigation",
      priority: (document.getElementById("cf-priority") || {}).value || "normal",
      tags: (document.getElementById("cf-tags") || {}).value || "",
      sensitive: !!((document.getElementById("cf-sensitive") || {}).checked),
    };
    casePost("/api/cases/create", { name: name, client: client, scope: scope, fields: fields }, function (j) {
      if (j.ok) { caseMsg = "Case opened — it lives at cases/" + j.case.slug + "/ on the desk, with its own chat on the Chats tab."; casesState = null; caseDetailState = j.case; hydrateChatsFromServer(); }
      else caseMsg = j.error || "The case could not be opened.";
      render();
    });
  });
  // Build 2 (#199): the sensitive switch — the switch gate's
  // three-way contract: the flip posts to the bridge, the
  // detail re-reads the STORED value, and the re-render shows
  // what the bridge holds. A refusal lands as a message on
  // this same card and the checkbox re-renders from the
  // stored state — never a silent snap-back.
  var sensToggle = document.getElementById("cf-sensitive-toggle");
  if (sensToggle && caseDetailState) sensToggle.onchange = function () {
    var slug = caseDetailState.slug;
    var want = !!sensToggle.checked;
    casePost("/api/cases/update", { case: slug, fields: { sensitive: want ? "yes" : "no" } }, function (j) {
      if (j.ok && j.case) {
        caseDetailState = j.case; casesState = null;
        caseEditMsg = j.case.sensitive === want
          ? (want ? "Sensitive is on — the bridge stored it; the DHD list now redacts this case and Sync badges it." : "Sensitive is off — the bridge stored it.")
          : "The bridge stored a different value than the flip asked for — showing what it holds.";
      } else {
        caseEditMsg = "The sensitive change could not be saved: " + (j.error || "the bridge didn't answer") + " — the switch shows the stored state.";
      }
      render();
    });
  };
  bind("cf-edit-toggle", function () { caseEditOpen = !caseEditOpen; caseEditMsg = ""; render(); });
  bind("cf-edit-save", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    var fields = {
      summary: (document.getElementById("cf-e-summary") || {}).value || "",
      type: (document.getElementById("cf-e-type") || {}).value || "investigation",
      priority: (document.getElementById("cf-e-priority") || {}).value || "normal",
      status: (document.getElementById("cf-e-status") || {}).value || "open",
      tags: (document.getElementById("cf-e-tags") || {}).value || "",
      owner: (document.getElementById("cf-e-owner") || {}).value || "",
      related: (document.getElementById("cf-e-related") || {}).value || "",
      outcome: (document.getElementById("cf-e-outcome") || {}).value || "",
    };
    casePost("/api/cases/update", { case: slug, fields: fields }, function (j) {
      if (j.ok && j.case) { caseDetailState = j.case; casesState = null; caseEditOpen = false; caseEditMsg = "Saved — the case shows what the bridge stored."; }
      else caseEditMsg = "The case could not be saved: " + (j.error || "the bridge didn't answer");
      render();
    });
  });
  // The finding delete door (v0.5.9e, #280): arm, keep,
  // fire — the fire posts to the bridge's case door, which
  // routes element findings to the global delete.
  mainEl.querySelectorAll("[data-cf-delfinding]").forEach(function (b) { b.onclick = function () { cfDelArm = b.getAttribute("data-cf-delfinding"); render(); }; });
  mainEl.querySelectorAll("[data-cf-delfinding-no]").forEach(function (b) { b.onclick = function () { cfDelArm = ""; render(); }; });
  mainEl.querySelectorAll("[data-cf-delfinding-ok]").forEach(function (b) { b.onclick = function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    var r = document.getElementById("cf-del-reason");
    cfDelArm = "";
    casePost("/api/cases/delete-finding", { case: slug, file: b.getAttribute("data-cf-delfinding-ok"), reason: r ? r.value.trim() : "" }, function (j) {
      if (j.ok && j.case) { caseDetailState = j.case; caseMsg = "Deleted — the case's custody record carries the line."; }
      else caseMsg = j.error || "The finding could not be deleted.";
      render();
    });
  }; });
  // Build 2 (#199): one-tap review + register adds.
  mainEl.querySelectorAll("[data-cf-review]").forEach(function (b) { b.onclick = function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    casePost("/api/cases/review", { case: slug, register: b.getAttribute("data-cf-review"), key: b.getAttribute("data-cf-key"), action: b.getAttribute("data-cf-action") }, function (j) {
      if (j.ok && j.case) { caseDetailState = j.case; caseMsg = "Review recorded."; }
      else caseMsg = j.error || "The review could not be recorded.";
      render();
    });
  }; });
  bind("cf-ent-add", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    casePost("/api/cases/register", { case: slug, register: "entities", heading: (document.getElementById("cf-ent-name") || {}).value || "", fields: { type: (document.getElementById("cf-ent-type") || {}).value || "other", role: (document.getElementById("cf-ent-role") || {}).value || "" }, body: "" }, function (j) {
      if (j.ok && j.case) { caseDetailState = j.case; caseMsg = "Entity added — confirmed, as your own filing."; }
      else caseMsg = j.error || "The entity could not be added.";
      render();
    });
  });
  bind("cf-obs-add", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    casePost("/api/cases/register", { case: slug, register: "observables", heading: (document.getElementById("cf-obs-value") || {}).value || "", fields: { kind: (document.getElementById("cf-obs-kind") || {}).value || "other" }, body: (document.getElementById("cf-obs-ctx") || {}).value || "" }, function (j) {
      if (j.ok && j.case) { caseDetailState = j.case; caseMsg = "Observable added — it now feeds the Wire's case matching."; }
      else caseMsg = j.error || "The observable could not be added.";
      render();
    });
  });
  bind("cf-task-add", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    casePost("/api/cases/register", { case: slug, register: "tasks", heading: (document.getElementById("cf-task-text") || {}).value || "", fields: {}, body: "" }, function (j) {
      if (j.ok && j.case) { caseDetailState = j.case; caseMsg = "Task added."; }
      else caseMsg = j.error || "The task could not be added.";
      render();
    });
  });
  bind("cf-back", function () { caseDetailState = null; casesState = null; caseReportState = null; caseDeleteArm = ""; caseListDeleteArm = ""; render(); });
  mainEl.querySelectorAll("[data-case-open]").forEach(function (b) { b.onclick = function () { caseReportState = null; caseDeleteArm = ""; caseListDeleteArm = ""; refreshCaseDetail(b.getAttribute("data-case-open")); }; });
  mainEl.querySelectorAll("[data-case-room]").forEach(function (b) { b.onclick = function () { var parts = (b.getAttribute("data-case-room") || "").split("|"); fcFed = parts[0]; fcRoomId = parts[1] || ""; goView("FediChat"); refreshFedichat(false); }; });
  bind("cf-setopen", function () {
    if (!caseDetailState) return;
    var slug = caseOpenSlug === caseDetailState.slug ? "" : caseDetailState.slug;
    caseOpenSlug = slug;
    try { localStorage.setItem("navi.openCase", slug); } catch (e) {}
    casePost("/api/cases/open", { case: slug }, function () { caseMsg = slug ? "The open case is now " + caseDetailState.name + " — Navi files to it from chat." : "No case is open now — chat filings will say so."; if (slug) hydrateChatsFromServer(); render(); });
  });
  bind("cf-chat", function () {
    if (!caseDetailState) return;
    jumpToCaseChat(caseDetailState.slug, function (j) {
      caseMsg = j.error || "The case chat could not be opened.";
      render();
    });
  });
  bind("cf-del", function () { if (caseDetailState) { caseDeleteArm = caseDetailState.slug; render(); } });
  bind("cf-del-no", function () { caseDeleteArm = ""; render(); });
  bind("cf-del-yes", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug, name = caseDetailState.name;
    casePost("/api/cases/delete", { case: slug }, function (j) {
      caseDeleteArm = "";
      if (j.ok) afterCaseDeleted(slug, name);
      else caseMsg = j.error || "The case could not be deleted.";
      render();
    });
  });
  // The cases LIST's delete (Build 3, #177): same endpoint, same
  // cleanup — the confirm lives in the card itself, naming the
  // case with the counts the list already carries.
  mainEl.querySelectorAll("[data-case-del]").forEach(function (b) { b.onclick = function () { caseListDeleteArm = b.getAttribute("data-case-del"); render(); }; });
  mainEl.querySelectorAll("[data-case-del-no]").forEach(function (b) { b.onclick = function () { caseListDeleteArm = ""; render(); }; });
  mainEl.querySelectorAll("[data-case-del-yes]").forEach(function (b) { b.onclick = function () {
    var slug = b.getAttribute("data-case-del-yes"), name = b.getAttribute("data-case-name") || slug;
    casePost("/api/cases/delete", { case: slug }, function (j) {
      caseListDeleteArm = "";
      if (j.ok) afterCaseDeleted(slug, name);
      else caseMsg = j.error || "The case could not be deleted.";
      render();
    });
  }; });
  bind("cf-f-add", function () {
    if (!caseDetailState) return;
    var title = (document.getElementById("cf-f-title") || {}).value || "";
    var body = (document.getElementById("cf-f-body") || {}).value || "";
    var sev = (document.getElementById("cf-f-sev") || {}).value || "info";
    var internal = !!((document.getElementById("cf-f-internal") || {}).checked);
    casePost("/api/cases/file", { case: caseDetailState.slug, kind: "finding", title: title, body: body, severity: sev, internal: internal }, function (j) {
      caseMsg = j.ok ? "Finding filed at " + j.filed.path + "." : (j.error || "The finding could not be filed.");
      refreshCaseDetail(caseDetailState.slug); render();
    });
  });
  bind("cf-file-exec", function () {
    if (!caseDetailState || !lastChatExec) return;
    var title = "Chat output — " + String(lastChatExec.command || "chip run").slice(0, 60);
    var body = "```\n$ " + (lastChatExec.command || "") + "\n" + (lastChatExec.output || "") + "\n```";
    casePost("/api/cases/file", { case: caseDetailState.slug, kind: "finding", title: title, body: body, severity: "info", internal: false }, function (j) {
      caseMsg = j.ok ? "The chat output is filed as a finding at " + j.filed.path + "." : (j.error || "It could not be filed.");
      refreshCaseDetail(caseDetailState.slug); render();
    });
  });
  bind("cf-t-add", function () {
    if (!caseDetailState) return;
    var title = (document.getElementById("cf-t-title") || {}).value || "";
    var body = (document.getElementById("cf-t-body") || {}).value || "";
    casePost("/api/cases/file", { case: caseDetailState.slug, kind: "timeline", title: title, body: body }, function (j) {
      caseMsg = j.ok ? "Timeline entry added." : (j.error || "The entry could not be added.");
      refreshCaseDetail(caseDetailState.slug); render();
    });
  });
  bind("cf-report", function () {
    if (!caseDetailState) return;
    var slug = caseDetailState.slug;
    casePost("/api/cases/report", { case: slug }, function (j) {
      if (j.ok) { caseReportState = { slug: slug, text: j.report, withheld: j.withheld || 0 }; caseMsg = ""; }
      else caseMsg = j.error || "The report could not be composed.";
      render();
    });
  });
  bind("cf-report-dl", function () {
    if (!caseReportState) return;
    var blob = new Blob([caseReportState.text], { type: "text/markdown" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "report.md"; a.click();
    setTimeout(function () { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 4000);
  });
  var drop = document.getElementById("cf-drop");
  var fileInput = document.getElementById("cf-files");
  if (drop && fileInput) {
    drop.onclick = function () { fileInput.click(); };
    drop.ondragover = function (ev) { ev.preventDefault(); if (!caseDragOver) { caseDragOver = true; render(); } };
    drop.ondragleave = function () { caseDragOver = false; render(); };
    drop.ondrop = function (ev) { ev.preventDefault(); caseDragOver = false; caseEvidenceFiles(ev.dataTransfer ? ev.dataTransfer.files : null); };
    fileInput.onchange = function () { caseEvidenceFiles(fileInput.files); };
  }
}
function caseEvidenceFiles(files) {
  if (!caseDetailState || !files || !files.length) { render(); return; }
  var slug = caseDetailState.slug;
  var list = Array.prototype.slice.call(files);
  var done = 0;
  list.forEach(function (f) {
    var reader = new FileReader();
    reader.onload = function () {
      var url = String(reader.result || "");
      var b64 = url.indexOf(",") !== -1 ? url.slice(url.indexOf(",") + 1) : "";
      casePost("/api/cases/evidence", { case: slug, name: f.name, dataBase64: b64 }, function (j) {
        done++;
        if (done === list.length) { caseMsg = "Evidence filed: " + list.map(function (x) { return x.name; }).join(", ") + "."; refreshCaseDetail(slug); render(); }
      });
    };
    reader.onerror = function () { done++; if (done === list.length) render(); };
    reader.readAsDataURL(f);
  });
}
