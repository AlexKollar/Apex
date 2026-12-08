"use strict";
// github.js: GitHub: sign-in, backup, issues and pulse.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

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
function settingsTabValid() { if (["operator", "persona", "appearance", "voice", "github", "system"].indexOf(settingsTab) < 0) settingsTab = "operator"; }
var githubMsg = "";          // last action's outcome line, shown on the view
var githubError = false;     // whether that line is an error
var githubDevice = null;     // {userCode, verificationUri} while a device sign-in runs
var githubPollTimer = null;
var githubPreview = null;    // last import preview {ok, changes, backedUpAt}
var githubApplied = null;    // last import apply answer
function ghSetMsg(text, isError) { githubMsg = text || ""; githubError = !!isError; }
var badgeSyncBusy = false;   // a badge-sync pull is in flight (Build 13, #136)
function mockGithubLoad() {
  var d = { repoUrl: NAVI_REPO_URL, issuesUrl: NAVI_REPO_URL + "/issues", clientId: "Ov23lijV9Q5ERi6nIAgG", clientIdConfigured: true, signedIn: false, login: "", backupRepo: "navi-backup", backupPrivate: true, backupItems: GH_ITEMS.map(function (i) { return i.id; }), intervalDays: 1, lastBackupAt: null, lastBackupFileCount: null, lastBackupResult: "", lastImportAt: null, lastImportResult: "", hasBackup: false };
  try { var raw = localStorage.getItem("navi.github"); if (raw) { var p = JSON.parse(raw); for (var k in d) if (p[k] !== undefined) d[k] = p[k]; } } catch (e) {}
  d.backupItems = ghWithCore(d.backupItems);
  return d;
}
function mockGithubSave() { try { localStorage.setItem("navi.github", JSON.stringify(githubState)); } catch (e) {} }
function fetchGithub(thenRender) {
  if (CONFIG.backend !== "live") { if (!githubState) githubState = mockGithubLoad(); if (thenRender) render(); return; }
  if (githubFetching) return;
  githubFetching = true;
  fetch("/api/github").then(function (r) { return r.json(); }).then(function (j) { githubState = j; githubFetching = false; if (thenRender) render(); }).catch(function () { githubFetching = false; if (!githubState) { githubState = mockGithubLoad(); githubState.liveError = "The bridge did not answer /api/github — a bridge from before build .35 has no GitHub endpoints. Relaunch after reinstalling."; } if (thenRender) render(); });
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
    t.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99;max-width:min(92vw,560px);background:#7f1d1d;color:#fecaca;border:1px solid #f87171;border-radius:6px;padding:9px 14px;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.5)";
    document.body.appendChild(t);
  }
  t.textContent = text;
  t.style.display = "block";
  if (t._naviTimer) clearTimeout(t._naviTimer);
  t._naviTimer = setTimeout(function () { t.style.display = "none"; }, 6000);
}
function openExternal(url) {
  // Inside the standalone shell, the webview must not navigate away:
  // the shell opens the link in the real browser instead (its
  // open_external_url command takes any http(s) address) — and if
  // that invoke fails, the failure is announced, never silent.
  // Anywhere else, a new window; a refused pop-up is announced too.
  if (docsInShell()) {
    docsTauriInvoke("open_external_url", { url: url }).catch(function (err) {
      var w = null;
      try { w = window.open(url, "_blank"); } catch (e) {}
      if (!w) naviToast("That link could not be opened — the shell refused it (" + (err && err.message ? err.message : "no answer from the shell") + ") and no browser window opened. The address is: " + url + " Stand-in until this is fixed: open the Apex Web UI (http://localhost:8675) in your browser — links work there.");
    });
  } else {
    var w2 = null;
    try { w2 = window.open(url, "_blank"); } catch (e) {}
    if (!w2) naviToast("That link could not be opened — the browser blocked the new window. The address is: " + url);
  }
}
// The GitHub section's webview tabs (Roadmap, Discussions): inside
// the standalone shell the page gets its own native webview window
// (the shell's open_github_window — a top-level load, which GitHub
// serves). Outside the shell there is no window to give it and
// GitHub refuses to be framed into a page, so this is a no-op and
// the tab itself explains that and links out instead.
function openGithubPageWindow(page) {
  if (!docsInShell()) return;
  docsTauriInvoke("open_github_window", { page: page }).catch(function () {
    // Issue #10's standing rule: in the desktop app, a link
    // that fails to open ends at the one warning toast — the
    // target address plus the Web UI stand-in — and
    // openExternal is that toast. (One toast total: this
    // replaces the plainer "shell did not answer" note.)
    openExternal(page === "roadmap" ? NAVI_ROADMAP_URL : NAVI_REPO_URL + "/discussions");
  });
}
// One issue's own webview window (issue #24): clicking an issue in
// the GitHub section opens its log the same way Roadmap and
// Discussions open — a native window of the app, not the
// open_external_url route. The dashboard passes only the issue
// number; the shell validates it (digits only) and builds the
// address itself. If the shell refuses even that, fall back to
// openExternal, whose refusal toast tells the truth about it.
function openGithubIssueWindow(number, url) {
  docsTauriInvoke("open_github_window", { page: "issue:" + number }).catch(function () { openExternal(url); });
}
function ghDashboardSlice() { return { operatorName: CONFIG.operatorName || "", theme: CONFIG.theme || "", motion: CONFIG.motion || "", uiScale: Number(CONFIG.uiScale) || 1, operatorPicture: CONFIG.operatorPicture || "", operatorBadge: CONFIG.operatorBadge || "" }; }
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
  if (!b) return "<p class='mono note-sm'>" + label + " — no GitHub response has reported limits yet</p>";
  var rs = "";
  if (b.reset) { var d = new Date(b.reset * 1000); rs = " · resets " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  return "<p class='mono note-sm'>" + label + " — " + (b.remaining === null || b.remaining === undefined ? "?" : b.remaining) + " of " + b.limit + " left" + rs + "</p>";
}
function ghSaveBackupSettings() {
  var repoEl = document.getElementById("gh-repo");
  var visEl = document.getElementById("gh-vis");
  var intEl = document.getElementById("gh-interval");
  var items = [];
  GH_ITEMS.forEach(function (it) { var c = document.getElementById("gh-item-" + it.id); if (c && c.checked) items.push(it.id); });
  items = ghWithCore(items);
  var patch = { backup_repo: repoEl ? repoEl.value.trim() : "navi-backup", backup_private: visEl ? visEl.value === "private" : true, backup_items: items, backup_interval_days: intEl ? parseInt(intEl.value, 10) : 1 };
  if (CONFIG.backend !== "live") { githubState.backupRepo = patch.backup_repo || "navi-backup"; githubState.backupPrivate = patch.backup_private; githubState.backupItems = items; githubState.intervalDays = patch.backup_interval_days; mockGithubSave(); ghSetMsg("Backup settings saved (simulated state — mock mode).", false); render(); return; }
  ghPost("/api/github/settings", patch, function (j) { if (j && j.ok !== false && j.backupRepo !== undefined) { githubState = j; ghSetMsg("Backup settings saved.", false); } else ghSetMsg((j && j.error) || "The settings were refused.", true); render(); });
}
function ghBackupNow() {
  ghSetMsg("Backing up…", false); githubApplied = null;
  if (CONFIG.backend !== "live") {
    if (!githubState.signedIn) { ghSetMsg("Backups need a GitHub sign-in first — Navi herself doesn't, but writing to GitHub does.", true); render(); return; }
    if (!githubState.backupItems.length) { ghSetMsg("Nothing is ticked — a backup with no essentials in it would restore an empty Navi.", true); render(); return; }
    var snap = { takenAt: new Date().toISOString(), items: githubState.backupItems.slice(), soul: CONFIG.soul || "", memory: CONFIG.memory || "", operatorName: CONFIG.operatorName || "", theme: CONFIG.theme || "", motion: CONFIG.motion || "", uiScale: Number(CONFIG.uiScale) || 1 };
    try { localStorage.setItem("navi.github.snapshot", JSON.stringify(snap)); } catch (e) {}
    githubState.hasBackup = true; githubState.lastBackupAt = snap.takenAt;
    githubState.lastBackupFileCount = ghMockBackupFileCount(snap.items);
    githubState.lastBackupResult = snap.items.length + " essentials written to " + githubState.login + "/" + githubState.backupRepo + (githubState.backupPrivate ? " (private)" : " (PUBLIC)") + " — simulated in mock mode";
    mockGithubSave(); ghSetMsg(githubState.lastBackupResult + ".", false); render(); return;
  }
  render();
  ghPost("/api/github/backup", { dashboard: ghDashboardSlice() }, function (j) {
    if (j && j.ok) ghSetMsg("Backup done — " + j.result + ".", false); else ghSetMsg((j && j.error) || "The backup failed.", true);
    githubState = null; fetchGithub(true);
  });
}
function ghImportPreview() {
  ghSetMsg("Reading the backup…", false); githubApplied = null;
  if (CONFIG.backend !== "live") {
    var snap = null;
    try { snap = JSON.parse(localStorage.getItem("navi.github.snapshot") || "null"); } catch (e) {}
    if (!snap) { githubPreview = { ok: false, error: "No backup is on record yet — run a backup first, then import has something to restore.", changes: [] }; ghSetMsg("", false); render(); return; }
    var changes = [];
    var labelOf = {}; GH_ITEMS.forEach(function (i) { labelOf[i.id] = i.label; });
    snap.items.forEach(function (id) {
      if (id === "soul") changes.push({ item: id, label: labelOf[id], detail: (CONFIG.soul || "") === snap.soul ? "Already matches the backup — nothing to change." : "Would replace the current Soul (" + (CONFIG.soul || "").length + " characters) with the backup's (" + snap.soul.length + " characters).", willChange: (CONFIG.soul || "") !== snap.soul });
      else if (id === "memory") changes.push({ item: id, label: labelOf[id], detail: (CONFIG.memory || "") === snap.memory ? "Already matches the backup — nothing to change." : "Would replace the current Memory (" + (CONFIG.memory || "").length + " characters) with the backup's (" + snap.memory.length + " characters).", willChange: (CONFIG.memory || "") !== snap.memory });
      else if (id === "settings") { var d = []; if ((CONFIG.operatorName || "") !== snap.operatorName) d.push("operator name → " + (snap.operatorName || "Operator")); if ((CONFIG.theme || "") !== snap.theme) d.push("theme"); if ((CONFIG.motion || "") !== (snap.motion || "")) d.push("motion"); if ((Number(CONFIG.uiScale) || 1) !== (Number(snap.uiScale) || 1)) d.push("UI scale"); changes.push({ item: id, label: labelOf[id], detail: d.length ? "Would restore: " + d.join(" · ") + "." : "Already matches the backup — nothing to change.", willChange: !!d.length }); }
      else changes.push({ item: id, label: labelOf[id], detail: "Simulated in mock mode — the live bridge and the bench in the Apex space restore this essential in full.", willChange: false });
    });
    githubPreview = { ok: true, changes: changes, backedUpAt: snap.takenAt }; ghSetMsg("", false); render(); return;
  }
  render();
  ghPost("/api/github/import/preview", { dashboard: ghDashboardSlice() }, function (j) { githubPreview = j; ghSetMsg("", false); render(); });
}
function ghImportApply() {
  ghSetMsg("Importing…", false);
  if (CONFIG.backend !== "live") {
    var snap = null;
    try { snap = JSON.parse(localStorage.getItem("navi.github.snapshot") || "null"); } catch (e) {}
    if (!snap) { ghSetMsg("No backup is on record yet.", true); render(); return; }
    if (snap.items.indexOf("soul") !== -1) CONFIG.soul = snap.soul;
    if (snap.items.indexOf("memory") !== -1) CONFIG.memory = snap.memory;
    if (snap.items.indexOf("settings") !== -1) { CONFIG.operatorName = snap.operatorName; if (["dark", "light", "contrast", "nord", "terminal", "glass", "nocturne", "abyss", "casefile", "bloodmoon", "phosphor"].indexOf(snap.theme) !== -1) CONFIG.theme = snap.theme; if (snap.motion === "potato" || snap.motion === "full") CONFIG.motion = snap.motion; if ([1, 1.1, 1.25, 1.5].indexOf(Number(snap.uiScale)) !== -1) CONFIG.uiScale = Number(snap.uiScale); }
    saveCfg(); applyTheme(); applyMotion(); applyUiScale(); refreshSeedGreeting();
    githubState.lastImportAt = new Date().toISOString();
    githubState.lastImportResult = "Imported the (simulated) backup from " + String(snap.takenAt).slice(0, 10) + " — documents and dashboard settings restored.";
    mockGithubSave();
    githubApplied = { ok: true, result: githubState.lastImportResult };
    ghSetMsg(githubState.lastImportResult, false); render(); return;
  }
  render();
  ghPost("/api/github/import/apply", {}, function (j) {
    if (j && j.ok) {
      githubApplied = j;
      if (j.dashboard) {
        if (typeof j.dashboard.operatorName === "string") CONFIG.operatorName = j.dashboard.operatorName;
        if (["dark", "light", "contrast", "nord", "terminal", "glass", "nocturne", "abyss", "casefile", "bloodmoon", "phosphor"].indexOf(j.dashboard.theme) !== -1) CONFIG.theme = j.dashboard.theme;
        if (j.dashboard.motion === "potato" || j.dashboard.motion === "full") CONFIG.motion = j.dashboard.motion;
        if ([1, 1.1, 1.25, 1.5].indexOf(Number(j.dashboard.uiScale)) !== -1) CONFIG.uiScale = Number(j.dashboard.uiScale);
        if (typeof j.dashboard.operatorPicture === "string" && /^data:image\//.test(j.dashboard.operatorPicture) && j.dashboard.operatorPicture.length <= 420000) CONFIG.operatorPicture = j.dashboard.operatorPicture;
        if (typeof j.dashboard.operatorBadge === "string" && /^data:image\//.test(j.dashboard.operatorBadge) && j.dashboard.operatorBadge.length <= 420000) CONFIG.operatorBadge = j.dashboard.operatorBadge;
        saveCfg(); applyTheme(); applyMotion(); applyUiScale(); refreshSeedGreeting();
      }
      // Her persona may have been restored under us — re-read it.
      fetch("/api/persona").then(function (r) { return r.json(); }).then(function (p) { if (p.soul) CONFIG.soul = p.soul; if (p.memory) CONFIG.memory = p.memory; }).catch(function () {});
      ghSetMsg(j.result, false);
    } else ghSetMsg((j && j.error) || "The import failed.", true);
    githubState = null; fetchGithub(true);
  });
}
var naviThinking = false;    // typing indicator while a reply is in flight
var chatFocusWanted = false; // a chat send asked for the composer to take focus back
var studioDraft = null;      // {file|null, name, description, code, output, files, active, folds, snapshot} in the editor
