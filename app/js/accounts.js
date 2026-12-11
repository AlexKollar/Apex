"use strict";
// accounts.js: GitHub and the Row Account: sign-in, issues and pulse, backup and
// import; also the toast and the external-link opener.

// GitHub view state (build .35): the last /api/github answer in live
// mode; in mock mode a simulated copy kept in localStorage, labeled
// simulated wherever it acts. Sign-in is optional and feature-scoped
// (Device Flow) — it gates nothing but the GitHub-backed actions.
var NAVI_REPO_URL = "https://github.com/AlexKollar/Apex";
// Alex's project board — the GitHub section's Roadmap tab. A user
// project (not a repo page), so it lives outside NAVI_REPO_URL.
var NAVI_ROADMAP_URL = "https://github.com/users/AlexKollar/projects/9";
var GH_ITEMS = [
  { id: "soul", label: "Soul document", blurb: "Who she is — her persona.", core: true },
  { id: "memory", label: "Memory document", blurb: "What she carries between sessions.", core: true },
  { id: "settings", label: "Settings & config", blurb: "Operator name, theme, installed commands, voice choice and voice settings.", core: true },
  { id: "chips", label: "Installed chips", blurb: "The full chips — restored working, not just named." },
  { id: "rag", label: "RAG packs", blurb: "Their documents, built indexes, and which packs are active." },
  { id: "workflows", label: "Workflows", blurb: "Her saved chains of chips." },
  { id: "vault", label: "The Vault", blurb: "The shared desk of notes — hers and yours, as plain markdown files." },
  { id: "mesh-cards", label: "Mesh pairing cards", blurb: "The pairing-card pictures — hers, minted fresh, and one for every paired machine. Her node keypair never rides." },
  { id: "chats", label: "Chats", blurb: "Your conversations with her — they live on the server now, and ride along so another machine picks up mid-thread. A restore converges them: newest wins per thread, and a diverged thread is kept whole, never merged away." }
];
// Soul, Memory, and Settings & config are ticked automatically
// (build .36): every backup carries them, so any item list —
// stored, loaded, or about to be saved — is folded through this.
var GH_CORE_ITEMS = ["soul", "memory", "settings"];
function ghWithCore(items) {
  return GH_ITEMS.map(function (i) { return i.id; }).filter(function (id) { return GH_CORE_ITEMS.indexOf(id) !== -1 || items.indexOf(id) !== -1; });
}
// The mock backup's manifest file count, in the live layout: the
// manifest itself, one file per document essential, settings as
// settings.json + voice.json + dashboard.json, chips and packs as
// their installed.json records, workflows as workflows.json. The
// live bridge counts the real files it writes; both feed the same
// githubState record the Settings page manages.
function ghMockBackupFileCount(items) {
  var count = 0; // the manifest is the index, never counted as content
  items.forEach(function (id) {
    if (id === "soul" || id === "memory") count += 1;
    else if (id === "settings") count += 3;
    else if (id === "chips" || id === "rag" || id === "workflows") count += 1;
  });
  return count;
}
var githubState = null;      // status payload (live) or simulated state (mock)
var githubLoadError = "";    // v0.9.3e: the state load's NAMED terminal failure (live) — painted on the card with a Retry act, never a simulated record dressed as the live answer
var githubFetching = false;
// The GitHub section's own tabs and live data: Overview (the
// project pulse) and Issues (the live open-issues list).
var githubTab = "overview";
var githubPulse = null;
var githubPulseFetching = false;
var githubPulseFailedAt = 0;
var githubIssuesFailedAt = 0;
var githubPulseError = "";
var githubPulseFetchedAt = null;
var githubIssues = null;
var githubIssuesFetching = false;
var githubIssuesError = "";
var githubIssuesFetchedAt = null;
// Settings' topic tabs: every setting lives under exactly one.
var settingsTab = "operator";
function settingsTabValid() { if (["operator", "persona", "appearance", "voice", "github", "system", "engine"].indexOf(settingsTab) < 0) settingsTab = "operator"; }
var githubMsg = "";          // last action's outcome line, shown on the view
var githubError = false;     // whether that line is an error
// House GitLab state (v0.11.6e, Chapter 103): the /api/gitlab
// answer in live mode — the second backup road, alongside
// GitHub, the operator's choice. Same state discipline as
// the GitHub twin: bounded fetch, a latched NAMED terminal
// failure, and the shape guard — a 200 answer is installed
// as state only when it carries backupItems as an array.
var gitlabState = null;      // status payload (live) or simulated state (mock)
var gitlabLoadError = "";    // the state load's NAMED terminal failure (live)
var gitlabFetching = false;
var glAwaiting = false;      // a grant browser round-trip is in flight
var glPollTimer = null;
var githubDevice = null;     // {userCode, verificationUri} while a device sign-in runs
var githubPollTimer = null;
var githubPreview = null;    // last import preview {ok, changes, backedUpAt}
var githubApplied = null;    // last import apply answer
function ghSetMsg(text, isError) { githubMsg = text || ""; githubError = !!isError; }

// Row Account state (v0.9.2e): the /api/rowaccount payload in
// live mode, a simulated record in mock. The card renders from
// this alone — flip (the operator's act), the bridge's stored
// link, and the reload view are one truth, read fresh.
var rowState = null;         // status payload (live) or simulated state (mock)
var rowFetching = false;
var rowLoadError = "";       // v0.9.3e: the state load's NAMED terminal failure (live) — painted on the card with a Retry act; simulated state is never substituted for a live answer that did not come
var rowMsg = "";             // last action's outcome line, shown on the card
var rowError = false;
var rowPollTimer = null;
var rowAwaiting = false;     // a browser sign-in round-trip is in flight
function raSetMsg(text, isError) { rowMsg = text || ""; rowError = !!isError; }
function mockRowLoad() {
  var d = { ok: true, issuer: "https://git.nocturnerow.com", clientId: "", clientIdConfigured: false, redirectUri: "http://127.0.0.1:8675/api/rowaccount/callback", linked: false, link: null, pending: null };
  try { var raw = localStorage.getItem("navi.rowaccount"); if (raw) { var p = JSON.parse(raw); for (var k in d) if (p[k] !== undefined) d[k] = p[k]; } } catch (e) {}
  return d;
}
function mockRowSave() { try { localStorage.setItem("navi.rowaccount", JSON.stringify(rowState)); } catch (e) {} }
// v0.9.3e: the bounded state fetch — one pattern for every
// card-state load in this page (the Row Account card's latch
// is the lesson: a fire-once fetch with no bound and no
// render on settle can hold a "Loading…" forever). A state
// call that has not answered inside the bound is a dead
// road, not a slow answer; the abort makes it reject into
// the caller's failure path. Retries are bounded, on the
// bootStatusKick shape; past the bound the load rests at a
// NAMED failure with a manual Retry — the loading state
// always terminates.
var STATE_FETCH_TIMEOUT_MS = 10000;
var STATE_FETCH_RETRY_DELAYS = [400, 1200];
function fetchJsonBounded(url, opts) {
  var ctl = (typeof AbortController !== "undefined") ? new AbortController() : null;
  var timer = null;
  var o = {};
  if (opts) for (var k in opts) o[k] = opts[k];
  if (ctl) { o.signal = ctl.signal; timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, STATE_FETCH_TIMEOUT_MS); }
  return fetch(url, o).then(function (r) { return r.json(); }).then(function (j) { if (timer) clearTimeout(timer); return j; }, function (e) { if (timer) clearTimeout(timer); throw e; });
}
function fetchRow(thenRender) {
  if (CONFIG.backend !== "live") { if (!rowState) rowState = mockRowLoad(); if (thenRender) render(); return; }
  if (rowFetching) return;
  rowFetching = true;
  rowLoadError = "";
  var settle = function () { if (thenRender || (view === "Settings" && settingsTab === "github")) render(); };
  var attempt = 0;
  var run = function () {
    fetchJsonBounded("/api/rowaccount").then(function (j) {
      rowState = j; rowFetching = false; rowLoadError = "";
      if (rowAwaiting && j && j.pending) { rowAwaiting = false; raStopPolling(); raSetMsg("The passport office confirmed " + (j.pending.name || ("@" + j.pending.username)) + " — the bind is yours to make, below.", false); }
      settle();
    }).catch(function () {
      if (attempt < STATE_FETCH_RETRY_DELAYS.length) { var d = STATE_FETCH_RETRY_DELAYS[attempt]; attempt++; setTimeout(run, d); return; }
      rowFetching = false;
      // The terminal failure is NAMED and painted — never the
      // simulated record dressed as the live answer (the
      // pre-0.9.3 catch did exactly that).
      if (!rowState) rowLoadError = "The bridge did not answer the Row Account state call — it was asked " + (attempt + 1) + " times and stayed silent. A bridge from before v0.9.2e has no Row Account endpoints; on a current bridge this means the bridge is not answering on this seat.";
      settle();
    });
  };
  run();
}
function raRetry() { rowLoadError = ""; fetchRow(true); }
function raStopPolling() { if (rowPollTimer) { clearInterval(rowPollTimer); rowPollTimer = null; } }
function raPost(path, body, cb) {
  // v0.9.3e: bounded like every state call — an act the
  // bridge never answers resolves as cb(null) (each caller
  // names that failure on its own surface) instead of
  // holding the card's message hostage forever. Acts are
  // never auto-retried: a POST is the operator's press, not
  // a poll.
  fetchJsonBounded(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(function (j) { cb(j); })
    .catch(function () { cb(null); });
}
function raSignInStart() {
  raSetMsg("", false);
  if (CONFIG.backend !== "live") {
    if (!rowState.clientIdConfigured) { raSetMsg("No Row Account OAuth client id is configured yet — sign-in can't start until one is set (see the setup steps on the card).", true); render(); return; }
    rowState.pending = { username: "row.operator", name: "Row Operator (simulated)", email: "", conflict: false, alreadyLinked: !!rowState.linked };
    mockRowSave();
    raSetMsg("Simulated: the passport office confirmed a Row Operator. The live bridge runs the real OIDC round-trip in your browser.", false);
    render(); return;
  }
  raPost("/api/rowaccount/signin/start", {}, function (j) {
    if (j && j.ok && j.authorizeUrl) {
      // v0.9.3e: the hop to the passport office is a breakout,
      // and a breakout is the bridge's act (bridgeOpen) — the
      // card claims "your browser is at the passport office"
      // only when the bridge confirms the open, and names the
      // failure here, on this card, when it cannot. (Before
      // this build the hop rode window.open from an async
      // callback — on the operator's seat it simply never
      // opened, and the card said nothing true about it.)
      openExternal(j.authorizeUrl, {
        onOk: function () {
          rowAwaiting = true;
          raStopPolling();
          rowPollTimer = setInterval(function () { fetchRow(true); }, 2000);
          setTimeout(function () { if (rowAwaiting) { rowAwaiting = false; raStopPolling(); } }, 180000);
          raSetMsg("Your browser is at the passport office — sign in there, then come back to this card. The link itself is made here, by your press, never by the round-trip.", false);
          render();
        },
        onFail: function (why) {
          raSetMsg("The sign-in page could not be opened in your browser — " + why + ". Nothing was linked and no round-trip is waiting. The address is: " + j.authorizeUrl, true);
          render();
        }
      });
    } else { raSetMsg((j && j.error) || "The Row Account sign-in could not start.", true); render(); }
  });
}
function raLink() {
  if (CONFIG.backend !== "live") {
    if (!rowState.pending) { raSetMsg("Nothing is waiting to be linked.", true); render(); return; }
    if (rowState.linked && !rowState.pending.alreadyLinked) { raSetMsg("This seat is already linked to a different Row Account — unlink first. Apex never merges identities silently.", true); render(); return; }
    rowState.link = { username: rowState.pending.username, name: rowState.pending.name, email: rowState.pending.email, linkedAt: new Date().toISOString(), subTail: "sim0" };
    rowState.linked = true; rowState.pending = null; mockRowSave();
    raSetMsg("Linked — this seat now wears that Row Account as a badge (simulated state — mock mode).", false); render(); return;
  }
  raPost("/api/rowaccount/link", {}, function (j) {
    if (j && j.ok) { rowState = j; raSetMsg("Linked — this seat now wears that Row Account as a badge. Your local sign-in is unchanged and unchallenged.", false); }
    else raSetMsg((j && j.error) || "The link was refused.", true);
    render();
  });
}
function raUnlink() {
  raStopPolling(); rowAwaiting = false;
  if (CONFIG.backend !== "live") { rowState.linked = false; rowState.link = null; mockRowSave(); raSetMsg("Unlinked — the badge is off this seat. The Row Account itself is untouched.", false); render(); return; }
  raPost("/api/rowaccount/unlink", {}, function (j) { if (j && j.ok) rowState = j; raSetMsg("Unlinked — the badge is off this seat. The Row Account itself is untouched.", false); render(); });
}
function raCancel() {
  raStopPolling(); rowAwaiting = false;
  if (CONFIG.backend !== "live") { rowState.pending = null; mockRowSave(); raSetMsg("", false); render(); return; }
  raPost("/api/rowaccount/cancel", {}, function (j) { if (j && j.ok) rowState = j; raSetMsg("", false); render(); });
}
function raSaveConfig() {
  var issEl = document.getElementById("ra-issuer");
  var cidEl = document.getElementById("ra-client-id");
  var patch = { issuer: issEl ? issEl.value.trim() : "", client_id: cidEl ? cidEl.value.trim() : "" };
  if (CONFIG.backend !== "live") {
    rowState.issuer = patch.issuer || rowState.issuer; rowState.clientId = patch.client_id; rowState.clientIdConfigured = !!patch.client_id; mockRowSave();
    raSetMsg("Row Account sign-in settings saved (simulated state — mock mode).", false); render(); return;
  }
  raPost("/api/rowaccount/settings", patch, function (j) {
    if (j && j.ok) { rowState = j; raSetMsg("Row Account sign-in settings saved.", false); render(); return; }
    if (j && j.mismatch) {
      // v0.10.5e (#538): the bridge refused to move the id
      // silently — the deliberate road is a named confirm
      // here, then the same save with force set.
      if (window.confirm((j.error || "That client id belongs to a different application.") + "\n\nSave it anyway?")) {
        var forced = { issuer: patch.issuer, client_id: patch.client_id, force: true };
        raPost("/api/rowaccount/settings", forced, function (j2) {
          if (j2 && j2.ok) { rowState = j2; raSetMsg("Row Account sign-in settings saved — with a client id that is not the Nocturne Row Apex app's. Sign-in stays named as misconfigured until the house app's id stands here.", true); }
          else raSetMsg((j2 && j2.error) || "The settings were refused.", true);
          render();
        });
        return;
      }
      raSetMsg(j.error || "The settings were refused.", true); render(); return;
    }
    raSetMsg((j && j.error) || "The settings were refused.", true);
    render();
  });
}
var badgeSyncBusy = false;   // a badge-sync pull is in flight (Build 13, #136)
function mockGithubLoad() {
  var d = { repoUrl: NAVI_REPO_URL, issuesUrl: NAVI_REPO_URL + "/issues", clientId: "Ov23lijV9Q5ERi6nIAgG", clientIdConfigured: true, signedIn: false, login: "", backupBackend: "github", backupRepo: "navi-backup", backupPrivate: true, backupItems: GH_ITEMS.map(function (i) { return i.id; }), intervalDays: 1, lastBackupAt: null, lastBackupFileCount: null, lastBackupResult: "", lastImportAt: null, lastImportResult: "", hasBackup: false };
  try { var raw = localStorage.getItem("navi.github"); if (raw) { var p = JSON.parse(raw); for (var k in d) if (p[k] !== undefined) d[k] = p[k]; } } catch (e) {}
  d.backupItems = ghWithCore(d.backupItems);
  return d;
}
function mockGithubSave() { try { localStorage.setItem("navi.github", JSON.stringify(githubState)); } catch (e) {} }
function fetchGithub(thenRender) {
  if (CONFIG.backend !== "live") { if (!githubState) githubState = mockGithubLoad(); if (thenRender) render(); return; }
  if (githubFetching) return;
  // The terminal failure rests until an explicit act asks
  // again: the status column refires this load with
  // thenRender=false on every status render, and without
  // this latch a dead bridge would be re-asked forever
  // behind the failure card. Explicit acts (sign-in, backup,
  // the card's Retry) all call with thenRender=true.
  if (githubLoadError && !thenRender) return;
  githubFetching = true;
  githubLoadError = "";
  // v0.9.3e: the Row Account card's twin gets the same cure —
  // bounded fetch, bounded retry, a render when the load
  // settles (this load is fired with thenRender=false from
  // the status column, which latched this card's first paint
  // the same way), and a NAMED terminal failure instead of
  // the simulated record the old catch substituted.
  var settle = function () { if (thenRender || view === "Settings" || view === "GitHub") render(); };
  var attempt = 0;
  var run = function () {
    fetchJsonBounded("/api/github").then(function (j) {
      // A 200 answer is not necessarily a state (field
      // defect, 2026-12-11): through the PeT door the
      // namespace answers this surface with its named
      // refusal ({ok: false, error: …}), and installing
      // that object as the state crashed the Settings
      // builder on gh.backupItems. A state carries its
      // shape — backupItems an array — or it is a named
      // load failure, painted on the card in the refusal's
      // own words. The seam is deliberate: the day a door
      // backup surface exists (the GitLab build), it
      // answers in this shape and the tab lights up
      // unchanged; nothing GitHub-shaped is presumed here.
      if (!j || !Array.isArray(j.backupItems)) {
        githubFetching = false;
        if (!githubState) githubLoadError = (j && j.error) || "The GitHub state answer carried no state shape — it was not installed as state.";
        settle();
        return;
      }
      githubState = j; githubFetching = false; githubLoadError = "";
      settle();
    }).catch(function () {
      if (attempt < STATE_FETCH_RETRY_DELAYS.length) { var d = STATE_FETCH_RETRY_DELAYS[attempt]; attempt++; setTimeout(run, d); return; }
      githubFetching = false;
      if (!githubState) githubLoadError = "The bridge did not answer the GitHub state call — it was asked " + (attempt + 1) + " times and stayed silent. A bridge from before build .35 has no GitHub endpoints; on a current bridge this means the bridge is not answering on this seat.";
      settle();
    });
  };
  run();
}
function ghRetryState() { githubLoadError = ""; fetchGithub(true); }
function mockGitlabLoad() {
  var d = { ok: true, backend: "gitlab", issuer: "https://git.nocturnerow.com", backupBackend: "github", linked: true, linkUsername: "row.operator", grant: { held: false, username: "", subTail: "", grantedAt: "", scope: "api" }, repoWebUrl: "", backupRepo: "navi-backup", backupPrivate: true, backupItems: GH_ITEMS.map(function (i) { return i.id; }), intervalDays: 1, lastBackupAt: null, lastBackupFileCount: null, lastBackupResult: "", lastImportAt: null, lastImportResult: "", hasBackup: false };
  try { var raw = localStorage.getItem("navi.gitlab"); if (raw) { var p = JSON.parse(raw); for (var k in d) if (p[k] !== undefined) d[k] = p[k]; } } catch (e) {}
  d.backupItems = ghWithCore(d.backupItems);
  return d;
}
function mockGitlabSave() { try { localStorage.setItem("navi.gitlab", JSON.stringify(gitlabState)); } catch (e) {} }
function fetchGitlab(thenRender) {
  if (CONFIG.backend !== "live") { if (!gitlabState) gitlabState = mockGitlabLoad(); if (thenRender) render(); return; }
  if (gitlabFetching) return;
  // The latch, same as the GitHub twin's: a terminal failure
  // rests until an explicit act asks again.
  if (gitlabLoadError && !thenRender) return;
  gitlabFetching = true;
  gitlabLoadError = "";
  var settle = function () { if (thenRender || view === "Settings" || view === "GitHub") render(); };
  var attempt = 0;
  var run = function () {
    fetchJsonBounded("/api/gitlab").then(function (j) {
      // The shape guard, the door seam's contract: a state
      // carries backupItems as an array or it is a named
      // load failure in the answer's own words — never
      // installed as state.
      if (!j || !Array.isArray(j.backupItems)) {
        gitlabFetching = false;
        if (!gitlabState) gitlabLoadError = (j && j.error) || "The GitLab state answer carried no state shape — it was not installed as state.";
        settle();
        return;
      }
      gitlabState = j; gitlabFetching = false; gitlabLoadError = "";
      if (glAwaiting && j.grant && j.grant.held) { glAwaiting = false; glStopPolling(); ghSetMsg("The backup grant is held for @" + (j.grant.username || "your Row account") + " — the house GitLab road is open.", false); }
      settle();
    }).catch(function () {
      if (attempt < STATE_FETCH_RETRY_DELAYS.length) { var d = STATE_FETCH_RETRY_DELAYS[attempt]; attempt++; setTimeout(run, d); return; }
      gitlabFetching = false;
      if (!gitlabState) gitlabLoadError = "The bridge did not answer the GitLab state call — it was asked " + (attempt + 1) + " times and stayed silent. A bridge from before v0.11.6e has no GitLab backup endpoints; on a current bridge this means the bridge is not answering on this seat.";
      settle();
    });
  };
  run();
}
function glRetryState() { gitlabLoadError = ""; fetchGitlab(true); }
function glStopPolling() { if (glPollTimer) { clearInterval(glPollTimer); glPollTimer = null; } }
// The backend choice (v0.11.6e): one backup configuration,
// two roads. The stored choice is read from whichever state
// stands — both payloads echo the same record — and the
// active road's state object is what the Backup and Import
// cards bind to.
function ghActiveBackend() {
  if (githubState && githubState.backupBackend) return githubState.backupBackend;
  if (gitlabState && gitlabState.backupBackend) return gitlabState.backupBackend;
  return "github";
}
function ghBackendState() {
  return ghActiveBackend() === "gitlab" ? gitlabState : githubState;
}
function ghBackendCanWrite() {
  var b = ghActiveBackend(), bs = ghBackendState();
  if (!bs) return false;
  if (b === "gitlab") return !!(bs.grant && bs.grant.held);
  return !!bs.signedIn;
}
function ghSetBackend(name) {
  // The switch gate's flip, on this build's own surface:
  // the press posts the choice to the TARGET road's
  // settings door (both doors write the one record), both
  // states are re-read, and the re-render shows the stored
  // truth. A refusal paints here and the selector stays
  // where the record stands — never a silent snap-back,
  // never a reason stranded elsewhere.
  if (name !== "github" && name !== "gitlab") return;
  if (ghActiveBackend() === name) { render(); return; }
  ghSetMsg("", false);
  if (CONFIG.backend !== "live") {
    if (githubState) { githubState.backupBackend = name; mockGithubSave(); }
    if (gitlabState) { gitlabState.backupBackend = name; mockGitlabSave(); }
    ghSetMsg("Backup backend: " + (name === "gitlab" ? "the house GitLab" : "GitHub") + " (simulated state — mock mode).", false);
    render(); return;
  }
  var path = name === "gitlab" ? "/api/gitlab/settings" : "/api/github/settings";
  ghPost(path, { backup_backend: name }, function (j) {
    if (j && j.ok !== false && j.backupBackend === name) {
      if (name === "gitlab") gitlabState = j; else githubState = j;
      ghSetMsg(name === "gitlab" ? "Backup backend: the house GitLab — backups now land in a repo under your Row account there." : "Backup backend: GitHub — backups now land in a repo under your GitHub account.", false);
      fetchGithub(false); fetchGitlab(false);
    } else {
      ghSetMsg((j && j.error) || "The backend choice was refused — the stored choice did not move.", true);
    }
    render();
  });
}
function glGrantStart() {
  ghSetMsg("", false);
  if (CONFIG.backend !== "live") {
    if (!gitlabState) gitlabState = mockGitlabLoad();
    if (!gitlabState.linked) { ghSetMsg("Link your Row Account first (simulated) — the grant binds to the account the link names.", true); render(); return; }
    gitlabState.grant = { held: true, username: "row.operator", subTail: "sim0", grantedAt: new Date().toISOString(), scope: "api" };
    gitlabState.repoWebUrl = gitlabState.issuer + "/row.operator/" + gitlabState.backupRepo;
    mockGitlabSave();
    ghSetMsg("Simulated: the passport office granted backup access for @row.operator. The live bridge runs the real OAuth round-trip in your browser.", false);
    render(); return;
  }
  fetchJsonBounded("/api/gitlab/grant/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (j) {
    if (!(j && j.ok && j.authorizeUrl)) { ghSetMsg((j && j.error) || "The backup grant could not start.", true); render(); return; }
    var beginWait = function () {
      glAwaiting = true;
      glStopPolling();
      glPollTimer = setInterval(function () { fetchGitlab(true); }, 2000);
      setTimeout(function () { if (glAwaiting) { glAwaiting = false; glStopPolling(); } }, 180000);
      ghSetMsg("Your browser is at the passport office — approve the backup grant there, then come back to this card. The grant binds only to the Row Account this seat is linked to.", false);
      render();
    };
    if (gitlabState && gitlabState.doorSpace) {
      // At the door the page IS the operator's browser —
      // the breakout is the page's own new tab, not the
      // mothership bridge's browser (which is not theirs).
      var w = null;
      try { w = window.open(j.authorizeUrl, "_blank"); } catch (e) {}
      if (w) beginWait();
      else { ghSetMsg("The grant page could not be opened in a new tab — the browser blocked it. The address is: " + j.authorizeUrl, true); render(); }
      return;
    }
    openExternal(j.authorizeUrl, {
      onOk: beginWait,
      onFail: function (why) {
        ghSetMsg("The grant page could not be opened in your browser — " + why + ". No grant is waiting. The address is: " + j.authorizeUrl, true);
        render();
      }
    });
  }).catch(function () { ghSetMsg("The bridge did not answer the grant start — is it running?", true); render(); });
}
function glGrantRevoke() {
  glStopPolling(); glAwaiting = false;
  if (CONFIG.backend !== "live") {
    if (gitlabState) { gitlabState.grant = { held: false, username: "", subTail: "", grantedAt: "", scope: "api" }; gitlabState.repoWebUrl = ""; mockGitlabSave(); }
    ghSetMsg("Grant revoked (simulated state — mock mode). The backups already written are untouched.", false); render(); return;
  }
  fetchJsonBounded("/api/gitlab/grant/revoke", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (j) {
    if (j && Array.isArray(j.backupItems)) gitlabState = j;
    ghSetMsg("Grant revoked — this seat's copy of the backup credential is deleted. The Row Account link and the backups already written are untouched.", false);
    render();
  }).catch(function () { ghSetMsg("The bridge did not answer the revoke — is it running?", true); render(); });
}
function naviToast(text) {
  // A click that cannot be carried out must say so — never a silent
  // nothing (build .49, issue #10). One small toast, bottom center,
  // spoken by aria-live, gone after a few seconds.
  var t = document.getElementById("navi-toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "navi-toast";
    t.setAttribute("role", "status");
    t.setAttribute("aria-live", "polite");
    t.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99;max-width:min(92vw,560px);background:#7f1d1d;color:#fecaca;border:1px solid var(--red);border-radius:6px;padding:9px 14px;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.5)";
    document.body.appendChild(t);
  }
  t.textContent = text;
  t.style.display = "block";
  if (t._naviTimer) clearTimeout(t._naviTimer);
  t._naviTimer = setTimeout(function () { t.style.display = "none"; }, 6000);
}
function breakoutUrl(url) {
  // v0.9.3e: the one test every breakout passes — an http(s)
  // address whose origin is not this page's own. Same-origin
  // (loopback/internal) navigation is NOT a breakout and
  // never leaves the app; anything else that opens, opens in
  // the system browser through the bridge (bridgeOpen).
  try {
    var u = new URL(String(url || ""), location.href);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.origin === location.origin) return null;
    return u.href;
  } catch (e) { return null; }
}
function bridgeOpen(url, opts) {
  // v0.9.3e (Alex's ruling, Live Test Three): anything that
  // opens or breaks out of Apex opens in the REAL browser,
  // and the open is the BRIDGE's act — the page asks the
  // bridge (POST /api/open) and the bridge opens the seat's
  // OS default browser. No webview discretion, no window.open
  // from an async callback for a popup blocker to eat — the
  // two ways the Row Account sign-in hop silently never
  // opened on the operator's seat. The outcome is always
  // reported: onOk when the bridge confirms the open; onFail
  // (or the standing warning toast) with the bridge's named
  // reason when it cannot.
  opts = opts || {};
  fetchJsonBounded("/api/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url }) }).then(function (j) {
    if (j && j.ok) { if (opts.onOk) opts.onOk(j); return; }
    bridgeOpenFail(url, (j && j.error) || "the bridge could not open it", opts);
  }).catch(function () { bridgeOpenFail(url, "the bridge did not answer the open request", opts); });
}
function bridgeOpenFail(url, why, opts) {
  if (opts && opts.onFail) { opts.onFail(why); return; }
  naviToast("That link could not be opened in your browser — " + why + ". The address is: " + url);
}
function openExternal(url, opts) {
  // The one door out of the app. In live mode every breakout
  // rides bridgeOpen; callers that own a surface pass
  // onOk/onFail and report there (the Row Account card is
  // the model), the rest land on the warning toast. In mock
  // mode there is no bridge to ask, so the browser's own
  // window is the stand-in — and a refused pop-up is still
  // announced, never silent.
  opts = opts || {};
  if (CONFIG.backend === "live") { bridgeOpen(url, opts); return; }
  var w = null;
  try { w = window.open(url, "_blank"); } catch (e) {}
  if (w) { if (opts.onOk) opts.onOk({ ok: true, simulated: true }); return; }
  if (opts.onFail) { opts.onFail("no browser window opened (mock mode — the live bridge makes this open through the seat's own browser)"); return; }
  naviToast("That link could not be opened — the browser blocked the new window. The address is: " + url);
}
// The GitHub section's Roadmap / Discussions tabs: their
// content lives on GitHub — an external destination — so
// (v0.9.3e) picking the tab is a breakout like any other and
// rides the one mechanism. The shell-webview windows these
// replace were the app shell's discretion; on the operator's
// seat that discretion is exactly what failed.
function openGithubPageWindow(page) {
  openExternal(page === "roadmap" ? NAVI_ROADMAP_URL : NAVI_REPO_URL + "/discussions");
}
// One issue's own page (issue #24): the same breakout — the
// issue's address on GitHub, opened in the browser through
// the bridge.
function openGithubIssueWindow(number, url) {
  openExternal(url);
}
function ghDashboardSlice() { return { operatorName: CONFIG.operatorName || "", theme: CONFIG.theme || "", layout: CONFIG.layout || "", motion: CONFIG.motion || "", uiScale: Number(CONFIG.uiScale) || 1, operatorPicture: CONFIG.operatorPicture || "", operatorBadge: CONFIG.operatorBadge || "" }; }
function ghPost(path, body, done) {
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(function (r) { return r.json(); })
    .then(function (j) { done(j); })
    .catch(function () { ghSetMsg("The bridge did not answer " + path + " — is it running?", true); render(); });
}
function ghMapIssue(i) {
  return {
    number: i.number || 0,
    title: String(i.title || ""),
    url: String(i.html_url || i.url || ""),
    state: String(i.state || "open"),
    labels: (i.labels || []).map(function (l) { return typeof l === "string" ? l : String(l.name || ""); }).filter(Boolean),
    author: String((i.user && i.user.login) || i.author || ""),
    updatedAt: String(i.updated_at || i.updatedAt || ""),
    comments: i.comments || 0,
  };
}
function fetchGithubIssues(thenRender) {
  if (githubIssuesFetching) return;
  githubIssuesFetching = true;
  var done = function (j) {
    githubIssuesFetching = false;
    if (j && j.ok) { githubIssues = j.issues; githubIssuesError = ""; githubIssuesFetchedAt = j.fetchedAt; }
    else { githubIssuesError = (j && j.error) || "GitHub issues fetch failed."; githubIssuesFailedAt = Date.now(); }
    if (thenRender) render();
  };
  if (CONFIG.backend === "live") {
    fetch("/api/github/issues").then(function (r) { return r.json(); }).then(done).catch(function () { done({ ok: false, error: "The bridge didn't answer." }); });
  } else {
    fetch("https://api.github.com/repos/AlexKollar/Apex/issues?state=open&per_page=100&sort=updated&direction=desc")
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
      .then(function (rows) { done({ ok: true, fetchedAt: new Date().toISOString(), issues: (rows || []).filter(function (i) { return !i.pull_request; }).map(ghMapIssue) }); })
      .catch(function (e) { done({ ok: false, error: "GitHub issues fetch failed: " + (e && e.message ? e.message : e) }); });
  }
}
function fetchGithubPulse(thenRender) {
  if (githubPulseFetching) return;
  githubPulseFetching = true;
  var done = function (j) {
    githubPulseFetching = false;
    if (j && j.ok && j.pulse) { githubPulse = j.pulse; githubPulseError = ""; githubPulseFetchedAt = j.fetchedAt; }
    else { githubPulseError = (j && j.error) || "GitHub pulse fetch failed."; githubPulseFailedAt = Date.now(); }
    if (thenRender) render();
  };
  if (CONFIG.backend === "live") {
    fetch("/api/github/pulse").then(function (r) { return r.json(); }).then(done).catch(function () { done({ ok: false, error: "The bridge didn't answer." }); });
  } else {
    var base = "https://api.github.com/repos/AlexKollar/Apex";
    var get = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); }); };
    Promise.all([get(base), get(base + "/commits?per_page=100").catch(function () { return []; }), get(base + "/releases/latest").catch(function () { return null; }), get(base + "/issues?state=open&per_page=8").catch(function () { return []; })])
      .then(function (parts) {
        var repo = parts[0], crows = parts[1], rel = parts[2], irows = parts[3];
        done({
          ok: true,
          fetchedAt: new Date().toISOString(),
          pulse: {
            description: repo.description || "",
            stars: repo.stargazers_count || 0,
            forks: repo.forks_count || 0,
            watchers: repo.subscribers_count || repo.watchers_count || 0,
            language: repo.language || "—",
            openIssuesCount: repo.open_issues_count || 0,
            pushedAt: repo.pushed_at || "",
            defaultBranch: repo.default_branch || "main",
            commitCount: crows.length < 100 ? crows.length : null,
            latestRelease: rel && rel.tag_name ? { tag: rel.tag_name, name: rel.name || "", url: rel.html_url || "", publishedAt: rel.published_at || "" } : null,
            commits: crows.slice(0, 5).map(function (c) { return { sha: String(c.sha || "").slice(0, 7), message: String((c.commit && c.commit.message) || "").split("\n")[0], author: String((c.commit && c.commit.author && c.commit.author.name) || ""), date: String((c.commit && c.commit.author && c.commit.author.date) || ""), url: c.html_url || "" }; }),
            issues: irows.filter(function (i) { return !i.pull_request; }).slice(0, 8).map(ghMapIssue),
          },
        });
      })
      .catch(function (e) { done({ ok: false, error: "GitHub pulse fetch failed: " + (e && e.message ? e.message : e) }); });
  }
}
function ghStopPolling() { if (githubPollTimer) { clearInterval(githubPollTimer); githubPollTimer = null; } }
function ghPollOnce() {
  ghPost("/api/github/signin/poll", {}, function (j) {
    if (j && j.status === "authorized") { ghStopPolling(); githubDevice = null; ghSetMsg("Signed in as @" + (j.login || "") + " — GitHub confirmed it.", false); githubState = null; fetchGithub(true); }
    else if (j && j.status === "pending") { if (j.slowDown) { ghStopPolling(); githubPollTimer = setInterval(ghPollOnce, 10000); } }
    else { ghStopPolling(); githubDevice = null; ghSetMsg((j && j.error) || "GitHub sign-in did not complete.", true); render(); }
  });
}
function ghSignInStart() {
  ghSetMsg("", false);
  if (CONFIG.backend !== "live") {
    if (!githubState.clientId) { ghSetMsg("No GitHub OAuth client id is configured yet — sign-in can't start until one is set (see the setup steps). Viewing issues needs no sign-in at all.", true); render(); return; }
    var alpha = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", raw = "";
    for (var i = 0; i < 8; i++) raw += alpha[Math.floor(Math.random() * alpha.length)];
    githubDevice = { userCode: raw.slice(0, 4) + "-" + raw.slice(4), verificationUri: "https://github.com/login/device" };
    render(); return;
  }
  ghPost("/api/github/signin/start", {}, function (j) {
    if (j && j.ok) { githubDevice = { userCode: j.userCode, verificationUri: j.verificationUri }; ghStopPolling(); githubPollTimer = setInterval(ghPollOnce, Math.max(5, j.interval || 5) * 1000); }
    else ghSetMsg((j && j.error) || "GitHub did not start a sign-in.", true);
    render();
  });
}
function ghSignInCompleteMock() {
  githubState.signedIn = true; githubState.login = "operator-sim"; mockGithubSave();
  githubDevice = null; ghSetMsg("Signed in as @operator-sim (simulated — mock mode has no real GitHub behind it).", false); render();
}
function ghSignOut() {
  ghStopPolling(); githubDevice = null; githubPreview = null; githubApplied = null;
  if (CONFIG.backend !== "live") { githubState.signedIn = false; githubState.login = ""; mockGithubSave(); ghSetMsg("Signed out. Navi herself never needed the sign-in.", false); render(); return; }
  ghPost("/api/github/signout", {}, function () { githubState = null; ghSetMsg("Signed out — the token file is deleted. Navi herself never needed the sign-in.", false); fetchGithub(true); });
}
function ghBucketLine(label, b) {
  if (!b) return "<p class='mono' style='color:var(--dim);font-size:11px'>" + label + " — no GitHub response has reported limits yet</p>";
  var rs = "";
  if (b.reset) { var d = new Date(b.reset * 1000); rs = " · resets " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  return "<p class='mono' style='color:var(--dim);font-size:11px'>" + label + " — " + (b.remaining === null || b.remaining === undefined ? "?" : b.remaining) + " of " + b.limit + " left" + rs + "</p>";
}
function ghSaveBackupSettings() {
  var repoEl = document.getElementById("gh-repo");
  var visEl = document.getElementById("gh-vis");
  var intEl = document.getElementById("gh-interval");
  var items = [];
  GH_ITEMS.forEach(function (it) { var c = document.getElementById("gh-item-" + it.id); if (c && c.checked) items.push(it.id); });
  items = ghWithCore(items);
  var patch = { backup_repo: repoEl ? repoEl.value.trim() : "navi-backup", backup_private: visEl ? visEl.value === "private" : true, backup_items: items, backup_interval_days: intEl ? parseInt(intEl.value, 10) : 1 };
  var backend = ghActiveBackend();
  if (CONFIG.backend !== "live") {
    // One configuration, two roads: the shared facts land
    // on both simulated states, whichever road is active.
    [githubState, gitlabState].forEach(function (st) {
      if (!st) return;
      st.backupRepo = patch.backup_repo || "navi-backup"; st.backupPrivate = patch.backup_private; st.backupItems = items; st.intervalDays = patch.backup_interval_days;
    });
    mockGithubSave(); if (gitlabState) mockGitlabSave();
    ghSetMsg("Backup settings saved (simulated state — mock mode).", false); render(); return;
  }
  // The save goes to the ACTIVE road's settings door; both
  // doors write the one shared record.
  var path = backend === "gitlab" ? "/api/gitlab/settings" : "/api/github/settings";
  ghPost(path, patch, function (j) {
    if (j && j.ok !== false && j.backupRepo !== undefined) {
      if (backend === "gitlab") gitlabState = j; else githubState = j;
      if (j.backupBackend) { if (githubState) githubState.backupBackend = j.backupBackend; if (gitlabState) gitlabState.backupBackend = j.backupBackend; }
      ghSetMsg("Backup settings saved.", false);
    } else ghSetMsg((j && j.error) || "The settings were refused.", true);
    render();
  });
}
function ghMockSnapKey() { return ghActiveBackend() === "gitlab" ? "navi.gitlab.snapshot" : "navi.github.snapshot"; }
function ghRefreshActiveState() {
  // After a run, the active road's state is re-read — the
  // card's last-run lines are the bridge's stored record,
  // never the page's guess.
  if (ghActiveBackend() === "gitlab") { gitlabState = null; fetchGitlab(true); }
  else { githubState = null; fetchGithub(true); }
}
function ghBackupNow() {
  ghSetMsg("Backing up…", false); githubApplied = null;
  var backend = ghActiveBackend();
  var bs = ghBackendState();
  if (CONFIG.backend !== "live") {
    if (!bs) { ghSetMsg("The backup state has not loaded yet.", true); render(); return; }
    if (backend === "gitlab") {
      if (!(bs.grant && bs.grant.held)) { ghSetMsg("Backups on the house GitLab road need the backup grant first — Navi herself doesn't, but writing to your Row account does.", true); render(); return; }
    } else if (!bs.signedIn) { ghSetMsg("Backups need a GitHub sign-in first — Navi herself doesn't, but writing to GitHub does.", true); render(); return; }
    if (!bs.backupItems.length) { ghSetMsg("Nothing is ticked — a backup with no essentials in it would restore an empty Navi.", true); render(); return; }
    var snap = { takenAt: new Date().toISOString(), items: bs.backupItems.slice(), soul: CONFIG.soul || "", memory: CONFIG.memory || "", operatorName: CONFIG.operatorName || "", theme: CONFIG.theme || "", layout: CONFIG.layout || "", motion: CONFIG.motion || "", uiScale: Number(CONFIG.uiScale) || 1 };
    try { localStorage.setItem(ghMockSnapKey(), JSON.stringify(snap)); } catch (e) {}
    bs.hasBackup = true; bs.lastBackupAt = snap.takenAt;
    bs.lastBackupFileCount = ghMockBackupFileCount(snap.items);
    bs.lastBackupResult = backend === "gitlab"
      ? snap.items.length + " essentials written to " + bs.issuer + "/" + (bs.grant.username || "row.operator") + "/" + bs.backupRepo + (bs.backupPrivate ? " (private)" : " (PUBLIC)") + " — simulated in mock mode"
      : snap.items.length + " essentials written to " + bs.login + "/" + bs.backupRepo + (bs.backupPrivate ? " (private)" : " (PUBLIC)") + " — simulated in mock mode";
    if (backend === "gitlab") mockGitlabSave(); else mockGithubSave();
    ghSetMsg(bs.lastBackupResult + ".", false); render(); return;
  }
  render();
  ghPost(backend === "gitlab" ? "/api/gitlab/backup" : "/api/github/backup", { dashboard: ghDashboardSlice() }, function (j) {
    if (j && j.ok) ghSetMsg("Backup done — " + j.result + ".", false); else ghSetMsg((j && j.error) || "The backup failed.", true);
    ghRefreshActiveState();
  });
}
function ghImportPreview() {
  ghSetMsg("Reading the backup…", false); githubApplied = null;
  if (CONFIG.backend !== "live") {
    var snap = null;
    try { snap = JSON.parse(localStorage.getItem(ghMockSnapKey()) || "null"); } catch (e) {}
    if (!snap) { githubPreview = { ok: false, error: "No backup is on record yet — run a backup first, then import has something to restore.", changes: [] }; ghSetMsg("", false); render(); return; }
    var changes = [];
    var labelOf = {}; GH_ITEMS.forEach(function (i) { labelOf[i.id] = i.label; });
    snap.items.forEach(function (id) {
      if (id === "soul") changes.push({ item: id, label: labelOf[id], detail: (CONFIG.soul || "") === snap.soul ? "Already matches the backup — nothing to change." : "Would replace the current Soul (" + (CONFIG.soul || "").length + " characters) with the backup's (" + snap.soul.length + " characters).", willChange: (CONFIG.soul || "") !== snap.soul });
      else if (id === "memory") changes.push({ item: id, label: labelOf[id], detail: (CONFIG.memory || "") === snap.memory ? "Already matches the backup — nothing to change." : "Would replace the current Memory (" + (CONFIG.memory || "").length + " characters) with the backup's (" + snap.memory.length + " characters).", willChange: (CONFIG.memory || "") !== snap.memory });
      else if (id === "settings") { var d = []; if ((CONFIG.operatorName || "") !== snap.operatorName) d.push("operator name → " + (snap.operatorName || "Operator")); if ((CONFIG.theme || "") !== snap.theme) d.push("theme"); if ((CONFIG.layout || "") !== (snap.layout || "")) d.push("layout"); if ((CONFIG.motion || "") !== (snap.motion || "")) d.push("motion"); if ((Number(CONFIG.uiScale) || 1) !== (Number(snap.uiScale) || 1)) d.push("UI scale"); changes.push({ item: id, label: labelOf[id], detail: d.length ? "Would restore: " + d.join(" · ") + "." : "Already matches the backup — nothing to change.", willChange: !!d.length }); }
      else changes.push({ item: id, label: labelOf[id], detail: "Simulated in mock mode — the live bridge and the bench in the Apex space restore this essential in full.", willChange: false });
    });
    githubPreview = { ok: true, changes: changes, backedUpAt: snap.takenAt }; ghSetMsg("", false); render(); return;
  }
  render();
  ghPost(ghActiveBackend() === "gitlab" ? "/api/gitlab/import/preview" : "/api/github/import/preview", { dashboard: ghDashboardSlice() }, function (j) { githubPreview = j; ghSetMsg("", false); render(); });
}
function ghImportApply() {
  ghSetMsg("Importing…", false);
  if (CONFIG.backend !== "live") {
    var snap = null;
    try { snap = JSON.parse(localStorage.getItem(ghMockSnapKey()) || "null"); } catch (e) {}
    if (!snap) { ghSetMsg("No backup is on record yet.", true); render(); return; }
    if (snap.items.indexOf("soul") !== -1) CONFIG.soul = snap.soul;
    if (snap.items.indexOf("memory") !== -1) CONFIG.memory = snap.memory;
    if (snap.items.indexOf("settings") !== -1) { CONFIG.operatorName = snap.operatorName; if (["dark", "light", "contrast", "nord", "terminal", "glass", "nocturne", "abyss", "casefile", "bloodmoon", "phosphor", "lcars", "pet"].indexOf(snap.theme) !== -1) CONFIG.theme = snap.theme; if (snap.layout === "lcars" || snap.layout === "standard" || snap.layout === "pet") CONFIG.layout = snap.layout; if (snap.motion === "potato" || snap.motion === "full") CONFIG.motion = snap.motion; if ([1, 1.1, 1.25, 1.5].indexOf(Number(snap.uiScale)) !== -1) CONFIG.uiScale = Number(snap.uiScale); }
    saveCfg(); applyTheme(); applyMotion(); applyLayout(); applyUiScale(); refreshSeedGreeting();
    var mbs = ghBackendState();
    if (mbs) {
      mbs.lastImportAt = new Date().toISOString();
      mbs.lastImportResult = "Imported the (simulated) backup from " + String(snap.takenAt).slice(0, 10) + " — documents and dashboard settings restored.";
      if (ghActiveBackend() === "gitlab") mockGitlabSave(); else mockGithubSave();
      githubApplied = { ok: true, result: mbs.lastImportResult };
      ghSetMsg(mbs.lastImportResult, false);
    }
    render(); return;
  }
  render();
  ghPost(ghActiveBackend() === "gitlab" ? "/api/gitlab/import/apply" : "/api/github/import/apply", {}, function (j) {
    if (j && j.ok) {
      githubApplied = j;
      if (j.dashboard) {
        if (typeof j.dashboard.operatorName === "string") CONFIG.operatorName = j.dashboard.operatorName;
        if (["dark", "light", "contrast", "nord", "terminal", "glass", "nocturne", "abyss", "casefile", "bloodmoon", "phosphor", "lcars", "pet"].indexOf(j.dashboard.theme) !== -1) CONFIG.theme = j.dashboard.theme;
        if (j.dashboard.layout === "lcars" || j.dashboard.layout === "standard" || j.dashboard.layout === "pet") CONFIG.layout = j.dashboard.layout;
        if (j.dashboard.motion === "potato" || j.dashboard.motion === "full") CONFIG.motion = j.dashboard.motion;
        if ([1, 1.1, 1.25, 1.5].indexOf(Number(j.dashboard.uiScale)) !== -1) CONFIG.uiScale = Number(j.dashboard.uiScale);
        if (typeof j.dashboard.operatorPicture === "string" && /^data:image\//.test(j.dashboard.operatorPicture) && j.dashboard.operatorPicture.length <= 420000) CONFIG.operatorPicture = j.dashboard.operatorPicture;
        if (typeof j.dashboard.operatorBadge === "string" && /^data:image\//.test(j.dashboard.operatorBadge) && j.dashboard.operatorBadge.length <= 420000) CONFIG.operatorBadge = j.dashboard.operatorBadge;
        saveCfg(); applyTheme(); applyMotion(); applyLayout(); applyUiScale(); refreshSeedGreeting();
      }
      // Her persona may have been restored under us — re-read it.
      fetch("/api/persona").then(function (r) { return r.json(); }).then(function (p) { if (p.soul) CONFIG.soul = p.soul; if (p.memory) CONFIG.memory = p.memory; }).catch(function () {});
      ghSetMsg(j.result, false);
    } else ghSetMsg((j && j.error) || "The import failed.", true);
    ghRefreshActiveState();
  });
}
