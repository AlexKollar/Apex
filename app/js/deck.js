"use strict";
// deck.js: The deck and Persona Studio.

function deckSleeveChip(c) {
  var stem = String(c.file || "").replace(/.png$/i, "");
  var delName = c.sourceKey ? c.sourceKey : "local/" + stem;
  var state = c.unreadable ? "Couldn't be read — deletable, not runnable"
    : c.sourceKey ? "Installed from " + c.sourceKey
    : "Forged here / dropped in";
  if (c.locallyEdited) state += " · EDITED LOCALLY";
  return "<div class='sleeve'><img class='sleeve-img' src='/api/chips/file?name=" + encodeURIComponent(c.file) + "' alt='The cartridge picture for " + esc(c.name) + "'><div class='sleeve-name'>" + esc(c.name) + "</div><div class='sleeve-state'>Chip" + (c.glyph ? " · " + esc(c.glyph) + " face" : "") + (c.version ? " · v" + esc(c.version) : "") + "<br>" + esc(state) + "</div><div class='deck-actions'>"
    + (c.unreadable ? "" : "<button class='act' data-deckrun='" + esc(stem) + "' aria-label='Run chip " + esc(c.name) + " in chat'>Run</button>")
    + "<a class='ghost' href='/api/chips/file?name=" + encodeURIComponent(c.file) + "' download='" + esc(c.file) + "'>Download picture</a>"
    + (c.unreadable ? "" : "<button class='ghost' data-deckstudio='" + esc(c.file) + "' aria-label='Open chip " + esc(c.name) + " in Chip Studio'>Studio</button>")
    + "<button class='ghost' data-deckuninstall='" + esc(delName) + "' aria-label='Uninstall chip " + esc(c.name) + "'>Uninstall</button></div></div>";
}
function deckSleeveMesh(c) {
  var state = c.own ? "This machine's own card" : c.paired ? "Paired" : "Card on file — not paired";
  return "<div class='sleeve'><img class='sleeve-img' src='/api/deck/file?name=" + encodeURIComponent(c.file) + "' alt='The Mesh pairing card picture for " + esc(c.name) + "' style='width:112px;height:84px;image-rendering:auto'><div class='sleeve-name'>" + esc(c.name) + "</div><div class='sleeve-state'>Apex | Mesh card<br>" + esc(state) + "</div><div class='deck-actions'>"
    + "<a class='ghost' href='/api/deck/file?name=" + encodeURIComponent(c.file) + "' download='" + esc(c.file) + "'>Download picture</a>"
    + (c.paired && !c.own ? "<button class='ghost' data-deckunpair='" + esc(c.nodeId) + "' aria-label='Unpair " + esc(c.name) + "'>Unpair</button>" : "")
    + "</div></div>";
}
function deckSleeveRag(p) {
  return "<div class='sleeve'><img class='sleeve-img' src='/api/rag/cartridge.png?slug=" + encodeURIComponent(p.slug) + "' alt='The knowledge cartridge picture for " + esc(p.name) + "' onerror='this.style.display=\"none\"'><div class='sleeve-name'>" + esc(p.name) + "</div><div class='sleeve-state'>Knowledge pack · " + p.docCount + " documents<br>" + (p.active ? "Active — feeds her answers" : "Off") + "</div><div class='deck-actions'>"
    + "<button class='ghost' data-deckragtoggle='" + esc(p.fullName) + "' data-active='" + (p.active ? "1" : "") + "' aria-label='" + (p.active ? "Deactivate" : "Activate") + " pack " + esc(p.name) + "'>" + (p.active ? "Deactivate" : "Activate") + "</button>"
    + "<a class='ghost' href='/api/rag/cartridge.png?slug=" + encodeURIComponent(p.slug) + "' download='" + esc(p.slug) + "-cartridge.png'>Download picture</a>"
    + "<button class='ghost' data-deckragdelete='" + esc(p.fullName) + "' aria-label='Remove pack " + esc(p.name) + "'>Remove</button></div></div>";
}
/* ---------------- Persona Studio (Chapter 0.9 Build C) ----------------
   The authoring surface for Persona Shards, in the Navi
   section of the nav bar (slate section 3.5). The Deck holds
   and applies; the Studio makes and publishes. The editor is
   the system's own markdown editor — the same plain mono
   textarea the Soul surface uses (Settings -> Persona's
   #soul-doc) — reused as-is, no new editor component. Front
   matter rides as a form above the body; the card renders
   live beside the edit from the bridge's one renderer; the
   verification bar is pinned at the editor's foot, live while
   typing, named problems, no silent states; Apply and
   Publish refuse while the bar reads blocked. */
var psDraft = null;          // {text} — the draft being edited
var psVerify = null;         // last /api/shards/verify answer's verify object
var psMsg = "";
var psPreview = null;        // last preview answer
var psCatalog = null;        // last /api/shards/catalog answer
var psInspect = null;        // {repo, markdown, manifest} read-before-install
var psVerifyTimer = null;
function psFm(text) {
  var m = /^---\n([\s\S]*?)\n---/.exec(text || "");
  var f = {};
  if (m) m[1].split("\n").forEach(function (ln) { var kv = /^([A-Za-z_]+)\s*:\s*(.*)$/.exec(ln); if (kv) f[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, ""); });
  return f;
}
function psSyncFormToText() {
  if (!psDraft) return;
  var g = function (id) { var el = document.getElementById(id); return el ? el.value : ""; };
  var fm = "---\nname: " + g("ps-name") + "\ndescription: " + g("ps-desc") + "\nauthor: " + g("ps-author") + "\nversion: " + g("ps-ver") + "\ncolor: " + g("ps-color") + "\n---";
  var body = psDraft.text.replace(/^---\n[\s\S]*?\n---/, "").replace(/^\n+/, "");
  psDraft.text = fm + "\n\n" + body;
  var ta = document.getElementById("ps-doc"); if (ta) ta.value = psDraft.text;
}
function psPaintCard() {
  var img = document.getElementById("ps-card");
  if (!img || !psDraft) return;
  var f = psFm(psDraft.text);
  img.src = "/api/shards/card.svg?name=" + encodeURIComponent(f.name || "Unnamed shard") + "&description=" + encodeURIComponent(f.description || "") + "&version=" + encodeURIComponent(f.version || "") + "&color=" + encodeURIComponent(f.color || "");
}
function psPaintVerify() {
  var bar = document.getElementById("ps-verify");
  if (!bar) return;
  if (!psVerify) { bar.innerHTML = "<span style='color:var(--dim)'>Checking the shard's shape…</span>"; return; }
  var v = psVerify;
  var head = v.state === "clean" ? "<b style='color:#34d399'>✓ CLEAN — well-formed and applicable</b>"
    : v.state === "warnings" ? "<b style='color:var(--am)'>⚠ WARNINGS — applicable, with the following named</b>"
    : "<b style='color:var(--red)'>✗ BLOCKED — each problem named; Apply and Publish refuse while blocked</b>";
  var items = (v.problems || []).map(function (p) { return "<div style='color:var(--red)'>✗ " + esc(p.name) + (p.line ? " (line " + p.line + ")" : "") + " — " + esc(p.detail) + "</div>"; }).join("")
    + (v.warnings || []).map(function (p) { return "<div style='color:var(--am)'>⚠ " + esc(p.name) + " — " + esc(p.detail) + "</div>"; }).join("");
  bar.innerHTML = head + items;
  ["ps-install", "ps-publish"].forEach(function (id) { var b = document.getElementById(id); if (b) b.disabled = (v.state === "blocked"); });
}
function psRunVerify() {
  if (!psDraft) return;
  clearTimeout(psVerifyTimer);
  psVerifyTimer = setTimeout(function () {
    fetch("/api/shards/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: psDraft.text }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { psVerify = j.verify; psPaintVerify(); })
      .catch(function () {});
  }, 250);
}
function psSetDraft(text, msg) {
  psDraft = { text: text }; psMsg = msg || ""; psVerify = null; psPreview = null;
  if (view === "PersonaStudio") render();
}
function openShardInStudio(slug) {
  fetch("/api/shards/text?slug=" + encodeURIComponent(slug)).then(function (r) { return r.json(); }).then(function (j) {
    if (j.ok) { view = "PersonaStudio"; psSetDraft(j.markdown, "Opened from the Deck — edits install as a new copy when you press Install to Deck."); }
    else { deckMsg = j.error || "That shard could not be opened."; render(); }
  }).catch(function () { deckMsg = "The bridge did not answer."; render(); });
}
function personaStudioHtml() {
  var h = "<div style='display:flex;gap:10px;align-items:center'><img src='assets/persona-studio-icon.webp' alt='' style='width:40px;height:40px;border-radius:7px;flex:0 0 auto'><h3 style='margin:0'>Persona Studio</h3></div>";
  h += "<p style='color:var(--dim)'>Make a Persona Shard — one markdown file, markdown only. The Deck holds and applies; here you make and publish. A shard shapes register and framing within who Navi is: her identity and your Soul outrank it, always.</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>Persona Studio runs through the live bridge — switch the backend to Live in Settings.</div>"; return h; }
  h += "<div class='row'><button class='ghost' id='ps-new-blank'>New — blank scaffold</button><button class='ghost' id='ps-new-template'>New — from the guaranteed template</button><button class='ghost' id='ps-from-current'>Save current Navi as a shard</button></div>";
  if (psMsg) h += "<p>" + esc(psMsg) + "</p>";
  if (!psDraft) { h += "<div class='card' style='margin-top:10px'>Start from the template — a shard built on it is guaranteed to install, apply, and stand in her assembly — or open a shard from the ChipDeck.</div>"; }
  else {
    var f = psFm(psDraft.text);
    h += "<div style='display:flex;gap:14px;flex-wrap:wrap;margin-top:10px'><div class='card' style='flex:1 1 420px;min-width:300px'>"
      + "<div class='row'><label class='grow'>Name<br><input id='ps-name' value='" + esc(f.name || "").replace(/'/g, "&#39;") + "' aria-label='Shard name'></label><label>Version<br><input id='ps-ver' value='" + esc(f.version || "1.0.0").replace(/'/g, "&#39;") + "' style='width:90px' aria-label='Shard version'></label></div>"
      + "<div class='row' style='margin-top:6px'><label class='grow'>Description<br><input id='ps-desc' value='" + esc(f.description || "").replace(/'/g, "&#39;") + "' aria-label='Shard description'></label></div>"
      + "<div class='row' style='margin-top:6px'><label class='grow'>Author<br><input id='ps-author' value='" + esc(f.author || "").replace(/'/g, "&#39;") + "' aria-label='Shard author'></label>"
      + "<label>Color<br><select id='ps-color' aria-label='Shard color'>" + ["violet", "coral", "amber", "green", "blue", "cyan", "pink", "red", "gray"].map(function (c) { return "<option value='" + c + "'" + ((f.color || "violet") === c ? " selected" : "") + ">" + c + (c === "violet" ? " (default)" : "") + "</option>"; }).join("") + "</select></label></div>"
      + "<textarea id='ps-doc' rows='16' class='mono' style='font-size:12px;width:100%;box-sizing:border-box;margin-top:8px' aria-label='Shard markdown editor — the same editor as the Soul surface'>" + esc(psDraft.text) + "</textarea>"
      + "<div id='ps-verify' class='mono' style='font-size:11px;border-top:1px solid var(--line);margin-top:8px;padding-top:8px'></div>"
      + "<div class='row' style='margin-top:8px'><button class='act' id='ps-install'>Install to Deck</button><button class='ghost' id='ps-publish'>Publish to GitHub</button><label>Repo <input id='ps-repo' placeholder='navi-shard-…' style='width:150px' aria-label='Publish repo name'></label></div>"
      + "<div class='row' style='margin-top:8px'><input class='grow' id='ps-preview-msg' placeholder='Preview — ask her something, wearing the draft…' aria-label='Preview message'><button class='ghost' id='ps-preview-btn'>Preview turn</button></div>"
      + (psPreview ? "<div class='card' style='margin-top:8px'><span class='srcpill' style='border-color:var(--am);color:var(--am)'>PREVIEW — sandbox only, nothing stored</span><div style='margin-top:6px'>" + (psPreview.reply ? esc(psPreview.reply) : esc(psPreview.replyError || "The assembled preview persona stands ready; her engine did not answer.")) + "</div></div>" : "")
      + "</div>"
      + "<div class='card' style='flex:0 0 260px'><b style='font-size:12px;color:var(--dim)'>THE CARD, LIVE</b><br><img id='ps-card' alt='The shard card, rendered live from the manifest' style='width:240px;height:150px;margin-top:8px'></div></div>";
  }
  // Management — the navi-shards GitHub cycle (section 3.6)
  h += "<div class='card' style='margin-top:14px'><b>Management — GitHub · topic: navi-shards</b> <button class='ghost' id='ps-cat-refresh'>Search GitHub</button>";
  if (psInspect) h += "<div style='margin-top:8px'><b>" + esc(psInspect.repo) + "</b> — read it whole before installing:<pre class='mono' style='font-size:11px;white-space:pre-wrap;max-height:300px;overflow:auto'>" + esc(psInspect.markdown) + "</pre><button class='act' id='ps-inspect-install'>Install " + esc((psInspect.manifest || {}).name || "this shard") + "</button> <button class='ghost' id='ps-inspect-close'>Close</button></div>";
  if (psCatalog && psCatalog.error) h += "<p style='color:var(--red)'>" + esc(psCatalog.error) + "</p>";
  else if (psCatalog) h += (psCatalog.repos || []).length ? (psCatalog.repos || []).map(function (r) {
      return "<div class='row' style='margin-top:6px'><span class='grow'><b>" + esc(r.name) + "</b> <span style='color:var(--dim)'>" + esc(r.fullName) + (r.installed ? " · installed v" + esc(r.installedVersion || "") + (r.updateAvailable ? " · UPDATE AVAILABLE" : "") : "") + "</span></span><button class='ghost' data-ps-inspect='" + esc(r.fullName) + "'>Inspect</button>" + (r.installed ? (r.updateAvailable ? "<button class='ghost' data-ps-update='" + esc(r.fullName) + "'>Update</button>" : "") : "<button class='act' data-ps-install='" + esc(r.fullName) + "'>Install</button>") + "</div>";
    }).join("") : "<p style='color:var(--dim)'>No navi-shards repos found yet.</p>";
  else h += "<p style='color:var(--dim)'>Search GitHub for the navi-shards topic — inspect shows the card and the full markdown before any install.</p>";
  return h + "</div>";
}
function wirePersonaStudio(mainEl) {
  if (CONFIG.backend !== "live") return;
  if (psDraft && !psVerify) { psRunVerify(); psPaintCard(); }
  var post = function (path, body) { return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json(); }); };
  var nb = document.getElementById("ps-new-blank");
  if (nb) nb.onclick = function () { post("/api/shards/template", {}); fetch("/api/shards/template").then(function (r) { return r.json(); }).then(function (j) { psSetDraft(j.blank, "Blank scaffold — the verification bar names what the manifest still needs."); }); };
  var nt = document.getElementById("ps-new-template");
  if (nt) nt.onclick = function () { fetch("/api/shards/template").then(function (r) { return r.json(); }).then(function (j) { psSetDraft(j.template, "The guaranteed template — structurally certain to install, apply, and stand in the assembly; replace the placeholder prose with the persona."); }); };
  var fc = document.getElementById("ps-from-current");
  if (fc) fc.onclick = function () { post("/api/shards/save-current", {}).then(function (j) { if (j.ok) psSetDraft(j.text, "Your current Navi, as a draft shard — Soul itself is untouched; this is the migration offer, not an event."); else { psMsg = j.error || "That draft could not be made."; render(); } }); };
  ["ps-name", "ps-desc", "ps-author", "ps-ver", "ps-color"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.oninput = function () { psSyncFormToText(); psPaintCard(); psRunVerify(); };
  });
  var ta = document.getElementById("ps-doc");
  if (ta) ta.oninput = function () { psDraft.text = ta.value; psPaintCard(); psRunVerify(); };
  var inst = document.getElementById("ps-install");
  if (inst) inst.onclick = function () {
    if (psVerify && psVerify.state === "blocked") { psMsg = "Blocked — the bar names the problems; Apply and Install refuse while blocked."; render(); return; }
    var f = psFm(psDraft.text); var slug = (f.name || "shard").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "shard";
    var files = {}; files[slug + ".md"] = psDraft.text;
    post("/api/shards/install", { files: files, source: "local" }).then(function (j) { psMsg = j.ok ? "Installed to the Deck — application is a further deliberate act, there or here: the Deck's Apply, or the quick menu." : (j.error || "Install refused."); deckData = null; render(); });
  };
  var pub = document.getElementById("ps-publish");
  if (pub) pub.onclick = function () {
    if (psVerify && psVerify.state === "blocked") { psMsg = "Blocked — Publish refuses while the bar reads blocked."; render(); return; }
    var repo = (document.getElementById("ps-repo") || {}).value || "";
    post("/api/shards/publish", { text: psDraft.text, repo_name: repo }).then(function (j) { psMsg = j.ok ? "Published — the repo carries the navi-shards topic, the .md, and its rendered card." : (j.error || "Publish failed."); render(); });
  };
  var pv = document.getElementById("ps-preview-btn");
  if (pv) pv.onclick = function () {
    var msg = (document.getElementById("ps-preview-msg") || {}).value || "";
    post("/api/shards/preview", { text: psDraft.text, message: msg }).then(function (j) { psPreview = j; if (!j.ok) psMsg = j.error || "Preview refused."; render(); });
  };
  var cr = document.getElementById("ps-cat-refresh");
  if (cr) cr.onclick = function () { fetch("/api/shards/catalog").then(function (r) { return r.json(); }).then(function (j) { psCatalog = j; render(); }); };
  mainEl.querySelectorAll("[data-ps-inspect]").forEach(function (b) { b.onclick = function () { var full = b.getAttribute("data-ps-inspect"); fetch("/api/shards/inspect?repo=" + encodeURIComponent(full)).then(function (r) { return r.json(); }).then(function (j) { if (j.ok) { psInspect = { repo: full, markdown: j.markdown, manifest: j.manifest }; } else psMsg = j.error || "Inspect failed."; render(); }); }; });
  mainEl.querySelectorAll("[data-ps-install]").forEach(function (b) { b.onclick = function () { post("/api/shards/install", { full_name: b.getAttribute("data-ps-install") }).then(function (j) { psMsg = j.ok ? "Installed — find it in the ChipDeck's shard section." : (j.error || "Install refused."); deckData = null; render(); }); }; });
  mainEl.querySelectorAll("[data-ps-update]").forEach(function (b) { b.onclick = function () { post("/api/shards/install", { full_name: b.getAttribute("data-ps-update") }).then(function (j) { psMsg = j.ok ? "Updated to the repo's current version." : (j.error || "Update refused."); deckData = null; render(); }); }; });
  var ii = document.getElementById("ps-inspect-install");
  if (ii) ii.onclick = function () { if (psInspect) post("/api/shards/install", { full_name: psInspect.repo }).then(function (j) { psMsg = j.ok ? "Installed — find it in the ChipDeck's shard section." : (j.error || "Install refused."); psInspect = null; deckData = null; render(); }); };
  var ic = document.getElementById("ps-inspect-close");
  if (ic) ic.onclick = function () { psInspect = null; render(); };
}

function deckSleeveShard(s) {
  // Chapter 0.9 Build C (section 3.4): an installed shard's
  // sleeve — its card (rendered from the manifest by the
  // bridge), name, description, color accent, version, the
  // active mark, and provenance (author / source / update via
  // Management). A malformed shard's refusal stands ON ITS
  // OWN CARD, by name — never a silent no-op.
  var hex = s.colorHex || "#8B5CF6";
  var prov = "by " + esc(s.author || "unknown") + " · " + esc(s.source === "github" ? (s.sourceRef || "GitHub") : "local");
  return "<div class='sleeve' style='border:1px solid " + hex + "'>"
    + "<img class='sleeve-img' src='/api/shards/card.svg?slug=" + encodeURIComponent(s.slug) + "' alt='The persona shard card for " + esc(s.name) + "' style='width:160px;height:100px;image-rendering:auto'>"
    + "<div class='sleeve-name' style='color:" + hex + "'>" + esc(s.name) + (s.active ? " · ACTIVE" : "") + "</div>"
    + "<div class='sleeve-state'>Persona shard · v" + esc(s.version || "") + "<br>" + esc(s.description || "") + "<br>" + prov + "<br>sha256 " + esc(String(s.digest || "").slice(0, 12)) + "…</div>"
    + (s.refusal ? "<div class='sleeve-state' style='color:var(--red)'>" + esc(s.refusal) + "</div>" : "")
    + "<div class='deck-actions'>"
    + (s.active ? "<button class='ghost' data-deckshardclear='1' aria-label='Clear the active shard — back to no shard'>Clear</button>"
                : "<button class='act' data-deckshardapply='" + esc(s.slug) + "' aria-label='Apply shard " + esc(s.name) + "'>Apply</button>")
    + "<button class='ghost' data-deckshardstudio='" + esc(s.slug) + "' aria-label='Open shard " + esc(s.name) + " in Persona Studio'>Studio</button>"
    + "<button class='ghost' data-deckshardremove='" + esc(s.slug) + "' aria-label='Remove shard " + esc(s.name) + "'>Remove</button>"
    + "</div></div>";
}
function deckHtml() {
  var h = "<h3>ChipDeck</h3>";
  h += "<p style='color:var(--dim)'>The binder: everything on this machine that rides a picture — chips, Apex | Mesh pairing cards, knowledge cartridges — each sleeve holding the actual picture, its state, and its actions. What never rides a picture stays out: Soul, Memory, settings, the Vault, and keys live in backups, never in cartridges.</p>";
  h += "<div class='deck-drop' id='deck-drop'><b>Drop a picture to slot it in</b><br><span style='color:var(--dim);font-size:12px'>A chip, a knowledge cartridge, or a Mesh card — the data inside the picture says which. Or</span> <button class='ghost' id='deck-pick'>pick a picture…</button><input id='deck-file' type='file' accept='image/png' style='display:none' aria-label='Choose a picture to install'></div>";
  if (deckMsg) h += "<p>" + esc(deckMsg) + "</p>";
  if (CONFIG.backend !== "live") { h += "<div class='card'>ChipDeck reads the live bridge — switch the backend to Live in Settings.</div>"; return h; }
  if (!deckData) { h += "<p style='color:var(--dim)'>Opening the binder…</p>"; return h; }
  h += "<h3 style='margin-top:16px'>Chips · " + deckData.chips.length + "</h3>";
  h += deckData.chips.length ? "<div class='deck-grid'>" + deckData.chips.map(deckSleeveChip).join("") + "</div>" : "<p style='color:var(--dim)'>No chips yet — install one from Navi User Repo (NUR), forge one in Chip Studio, or drop its picture above.</p>";
  h += "<h3 style='margin-top:16px'>Apex | Mesh cards · " + deckData.meshCards.length + "</h3>";
  h += deckData.meshCards.length ? "<div class='deck-grid'>" + deckData.meshCards.map(deckSleeveMesh).join("") + "</div>" : "<p style='color:var(--dim)'>No pairing cards on file — cards land in config/mesh/cards/ when a backup restores them; your own card is on the Mesh page.</p>";
  var shards = deckData.shards || [];
  h += "<h3 style='margin-top:16px'>Persona shards · " + shards.length + "</h3>";
  h += shards.length ? "<div class='deck-grid'>" + shards.map(deckSleeveShard).join("") + "</div>" : "<p style='color:var(--dim)'>No shards yet — make one in Persona Studio (Navi section), or install one through Management under the navi-shards topic.</p>";
  h += "<h3 style='margin-top:16px'>Knowledge cartridges · " + deckData.ragPacks.length + "</h3>";
  h += deckData.ragPacks.length ? "<div class='deck-grid'>" + deckData.ragPacks.map(deckSleeveRag).join("") + "</div>" : "<p style='color:var(--dim)'>No knowledge packs yet — forge or install one on the RAG tab and its cartridge picture shows here.</p>";
  return h;
}
