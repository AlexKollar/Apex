"use strict";
// settings-accounts.js: Account and voice settings: the Row Account card, GitHub settings
// and her voice.

function rowAccountCardHtml() {
  // Settings -> GitHub & Backup -> Row Account (v0.9.2e): the
  // house GitLab identity as a sign-in + identity-link option
  // alongside GitHub — never instead of it, never a gate on
  // anything. The card renders from rowState alone; the bind
  // is an explicit press here, and a conflicting identity is
  // refused by name, here and at the bridge.
  if (CONFIG.backend === "live" && rowState === null && !rowFetching && !rowLoadError) fetchRow(false);
  var ra = rowState;
  var h = "<div class='card'><h3>Row Account — the Row's One Login key</h3>";
  if (!ra && rowLoadError) { return h + "<p style='color:var(--red)'>" + esc(rowLoadError) + "</p><button class='ghost' id='ra-retry'>Retry</button></div>"; }
  if (!ra) { return h + "<p style='color:var(--dim)'>Loading Row Account state…</p></div>"; }
  if (ra.liveError) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + esc(ra.liveError) + "</div>";
  h += "<p style='color:var(--dim)'>Your <b>Row Account</b> — the identity held at the house GitLab, the One Login key — offered here as a sign-in and identity link <b>alongside GitHub, never instead of it</b>. Linking is a badge on this seat, not a new lock on its door: <b>your local operator sign-in stays sovereign</b> — this seat opens for you with no network, no house, no passport office — Mesh pairing stays key-based and untouched, and backup keeps the stored machine credential it already holds. The flow is OAuth + PKCE in your own browser: the token is spent once, on the passport office saying who you are, and discarded; what this seat keeps is the link itself, keyed by your GitLab <span class='mono'>sub</span>. The bind is <b>your explicit press</b> on this card — the round-trip alone links nothing, and a seat already linked to one Row Account refuses another by name rather than merging silently.</p>";
  if (rowMsg) h += "<p style='color:" + (rowError ? "var(--red)" : "var(--green)") + "'>" + esc(rowMsg) + "</p>";
  if (ra.clientIdMismatch) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>This seat's Row Account is configured for a <b>different application</b>: client id <span class='mono'>" + esc(String(ra.clientId || "").slice(0, 8)) + "…</span> — expected the <b>Nocturne Row Apex</b> app (<span class='mono'>" + esc(String(ra.expectedClientId || "").slice(0, 8)) + "…</span>). The passport office would refuse this sign-in (the redirect URI is registered to the other app), so it is named here, before any browser opens. Your local sign-in is unaffected. The fix is this card's sign-in settings: set the client id to the Nocturne Row Apex app's.</div>";
  if (ra.linked && ra.link) {
    h += "<p class='mono' style='font-size:13px;color:var(--green)'>Linked to " + (ra.link.username ? "@" + esc(ra.link.username) : "a Row Account") + (ra.link.name ? " — " + esc(ra.link.name) : "") + " · sub …" + esc(ra.link.subTail || "") + (ra.link.linkedAt ? " · linked " + esc(ghWhen(ra.link.linkedAt) || ra.link.linkedAt) : "") + (CONFIG.backend !== "live" ? " <span style='color:var(--dim);font-size:11px'>(simulated link — mock mode)</span>" : "") + "</p>";
    if (ra.pending && !ra.pending.alreadyLinked) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>The passport office just confirmed a <b>different</b> Row Account (" + (ra.pending.username ? "@" + esc(ra.pending.username) : esc(ra.pending.name || "")) + "). This seat's link stands as it is — Apex never merges or replaces identities silently. Unlink the standing account first if you mean to replace it.</div>";
    h += "<button class='ghost' id='ra-unlink'>Unlink from this seat</button> <span style='color:var(--dim);font-size:12px'>removes the badge from this seat only; the Row Account itself is untouched</span>";
  } else if (ra.pending) {
    var who = (ra.pending.name || "") + (ra.pending.username ? " (@" + ra.pending.username + ")" : "") + (ra.pending.email ? " · " + ra.pending.email : "");
    h += "<p style='color:var(--dim)'>The passport office confirms: <b style='color:var(--text)'>" + esc(who.trim()) + "</b>. Linking is an act, and it is yours:</p>";
    h += "<button class='act' id='ra-link'>Link this Row Account to this seat</button> <button class='ghost' id='ra-cancel'>Not me — cancel</button>";
  } else if (!ra.clientIdConfigured) {
    h += "<div class='card' style='border-color:var(--am);color:var(--am)'>Row Account sign-in isn't set up on this seat yet — no OAuth client id is configured, so the flow can't start. One-time setup, at the passport office itself:</div>";
    h += "<ol style='color:var(--dim);margin:6px 0 6px 18px'><li>At <span class='mono'>" + esc(ra.issuer) + "</span>, register an OAuth application (GitLab: your avatar → <b>Settings → Applications</b>).</li><li>Redirect URI, exactly: <span class='mono'>" + esc(ra.redirectUri) + "</span></li><li>Scopes: <span class='mono'>openid profile email</span>. <b>Confidential: unchecked</b> — this is a public PKCE client; no secret exists or is stored.</li><li>Save, then enter the application id below. It is a public identifier, not a secret.</li></ol>";
    h += "<label>Passport office (GitLab issuer)<br><input class='mono' id='ra-issuer' type='text' value='" + esc(ra.issuer) + "' aria-label='Row Account GitLab issuer'></label>";
    h += "<label>OAuth application (client) id<br><input class='mono' id='ra-client-id' type='text' value='" + esc(ra.clientId || "") + "' placeholder='e.g. 9f2c…' aria-label='Row Account OAuth client id'></label>";
    h += "<div style='margin-top:8px'><button class='ghost' id='ra-save-config'>Save Row Account settings</button></div>";
  } else {
    h += "<button class='act' id='ra-signin'>Sign in with your Row Account</button> <span class='mono' style='color:var(--dim);font-size:11px'>opens " + esc(ra.issuer) + " in your browser · client id: " + esc(ra.clientId) + "</span>";
    h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>Changed the registered app? <button class='ghost' id='ra-edit-config'>Edit the sign-in settings</button></p>";
    if (rowState._raEdit) {
      h += "<label>Passport office (GitLab issuer)<br><input class='mono' id='ra-issuer' type='text' value='" + esc(ra.issuer) + "' aria-label='Row Account GitLab issuer'></label>";
      h += "<label>OAuth application (client) id<br><input class='mono' id='ra-client-id' type='text' value='" + esc(ra.clientId || "") + "' aria-label='Row Account OAuth client id'></label>";
      h += "<div style='margin-top:8px'><button class='ghost' id='ra-save-config'>Save Row Account settings</button></div>";
    }
  }
  h += "</div>";
  return h;
}

function gitlabGrantCardHtml() {
  // The House GitLab grant card (v0.11.6e, Chapter 103):
  // the second backup road's credential, as its own act.
  // The grant is an OAuth round-trip asking the passport
  // office for the api scope; its token set lives only in
  // the runtime's protected store — on a seat, beside the
  // GitHub sign-in's own file; at the door, inside the
  // visitor's own instance-space — and binds only to the
  // Row Account the seat's link names (at the door: the
  // account the session wears). The card renders from
  // gitlabState alone.
  var gl = gitlabState;
  var h = "<div class='card'><h3>House GitLab — the backup grant</h3>";
  if (!gl && gitlabLoadError) { return h + "<p style='color:var(--red)'>" + esc(gitlabLoadError) + "</p><button class='ghost' id='gl-retry-state'>Retry</button></div>"; }
  if (!gl) { return h + "<p style='color:var(--dim)'>Loading GitLab state…</p></div>"; }
  h += "<p style='color:var(--dim)'>Backups have a second road now: the <b>house GitLab</b> — the Row's own house, the same one that holds your Row Account. Where the GitHub road writes to a repo under your GitHub account, this road writes to a repo under <b>your Row account</b> at <span class='mono'>" + esc(gl.issuer) + "</span>, and restores from it whole. The road needs a <b>backup grant</b>: one OAuth round-trip in your browser asking the passport office for the <span class='mono'>api</span> scope — the identity sign-in's token is spent once and discarded by design, so backups hold their own credential, kept only in the runtime's protected store on this machine, <b>never</b> in the config file, never in a backup, never shown. The grant binds only to the Row Account " + (gl.doorSpace ? "this door session wears" : "the link above names") + " — a token issued to anyone else is refused by name and nothing is stored.</p>";
  if (gl.grant && gl.grant.held) {
    h += "<p class='mono' style='font-size:13px;color:var(--green)'>Grant held for " + (gl.grant.username ? "@" + esc(gl.grant.username) : "your Row account") + " · sub …" + esc(gl.grant.subTail || "") + (gl.grant.grantedAt ? " · granted " + esc(ghWhen(gl.grant.grantedAt) || gl.grant.grantedAt) : "") + (CONFIG.backend !== "live" ? " <span style='color:var(--dim);font-size:11px'>(simulated grant — mock mode)</span>" : "") + "</p>";
    if (gl.repoWebUrl) h += "<p style='color:var(--dim);font-size:12px'>Backup repo: <span class='mono'>" + esc(gl.repoWebUrl) + "</span></p>";
    h += "<button class='ghost' id='gl-grant-revoke'>Revoke the grant</button> <span style='color:var(--dim);font-size:12px'>deletes this machine's copy of the credential; the Row Account, its link, and the backups already written are untouched</span>";
  } else if (!gl.doorSpace && !gl.linked) {
    h += "<div class='card' style='border-color:var(--am);color:var(--am)'>No Row Account is linked to this seat yet — the grant binds to the account the link names, so link yours on the Row Account card above first, then grant here.</div>";
  } else {
    h += "<button class='act' id='gl-grant-start'>Grant backup access at the house GitLab</button> <span class='mono' style='color:var(--dim);font-size:11px'>opens " + esc(gl.issuer) + " in your browser · scope: api</span>";
    if (glAwaiting) h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>Waiting for the passport office — approve the grant in your browser, then this card picks it up on its own.</p>";
    h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>If the passport office refuses the <span class='mono'>api</span> scope, the refusal is named on the page it returns you to: the house app's registration would need widening — a mothership-side change, never something this page works around.</p>";
  }
  h += "</div>";
  return h;
}

function githubSettingsHtml() {
  // Settings -> GitHub & Backup: sign-in and the whole backup/import
  // block live here now (moved from the GitHub view, which is the
  // project pulse). Same ids, same wiring - one home.
  // v0.11.6e: the tab serves two backup roads now. The GitHub
  // cards render when the GitHub state stands; where it cannot
  // (behind the PeT door, whose namespace refuses the github
  // surface by name), the refusal paints compactly and the tab
  // continues — the grant card and the Backup/Import cards bind
  // to the ACTIVE backend's state, so the door's own GitLab
  // road lights the tab up in the real shape.
  var gh = githubState;
  var gl = gitlabState;
  var h = "";
  if (CONFIG.backend === "live" && gl === null && !gitlabFetching && !gitlabLoadError) fetchGitlab(false);
  if (!gh && !gl && !githubLoadError && !gitlabLoadError) { return "<div class='card'>Loading GitHub state…</div>"; }
  if (!gh && !gl) {
    var eh = "<div class='card'><h3>GitHub &amp; Backup</h3>";
    if (githubLoadError) eh += "<p style='color:var(--red)'>" + esc(githubLoadError) + "</p><button class='ghost' id='gh-retry-state'>Retry</button>";
    if (gitlabLoadError) eh += "<p style='color:var(--red)'>" + esc(gitlabLoadError) + "</p><button class='ghost' id='gl-retry-state'>Retry</button>";
    return eh + "</div>";
  }
  if (gh) {
  if (gh.liveError) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + esc(gh.liveError) + "</div>";
  // Sign-in card.
  h += "<div class='card'><h3>Sign-in — optional, always</h3><p style='color:var(--dim)'>Navi <b>never</b> requires a GitHub sign-in: she runs, chats, works offline, and uses her chips and packs with no account at all. Sign-in exists only for the GitHub-backed actions — publishing, backup, and import. It uses GitHub's <b>Device Flow</b>: GitHub gives you a short code, you enter it in your own browser, and GitHub tells the app you're in. No password ever passes through the app, and no client secret is embedded in it." + (CONFIG.backend === "live" ? " The token is kept only on this machine (config/github-auth.json, readable only by you) — never in the backup, never logged." : " In mock mode the flow is simulated; the live bridge runs it against GitHub for real.") + "</p><p style='color:var(--dim)'><b>What signing in turns on:</b></p><ul style='color:var(--dim);margin:4px 0 4px 18px'><li><b>Publish to GitHub</b> for your RAG packs and chips — Navi does the whole chain for you — repo, navi-rag / navi-chips topic, files, tag, and the published release with the picture attached.</li><li><b>Automatic backups</b> to a repo under your own account, on the schedule you pick below.</li><li><b>Taking part</b> in the GitHub section's live issues, roadmap, and discussions — looking never needed an account; joining in does.</li></ul><p style='color:var(--dim)'>And the standing truth: none of it is required. <b>Export for GitHub</b> — packaging your packs and chips as a repo-ready ZIP — is always available, signed in or not. Sign-in only adds the upload route; it never gates exporting or publishing by hand.</p>";
  if (gh.signedIn) {
    h += "<p class='mono' style='font-size:13px;color:var(--green)'>Signed in as @" + esc(gh.login) + (CONFIG.backend !== "live" ? " <span style='color:var(--dim);font-size:11px'>(simulated account — mock mode has no real GitHub behind it)</span>" : "") + "</p><button class='ghost' id='gh-signout'>Sign out</button>";
  } else if (githubDevice) {
    h += "<p style='color:var(--dim)'>Enter this code at <a href='https://github.com/login/device' target='_blank' rel='noreferrer'>github.com/login/device</a>, then " + (CONFIG.backend === "live" ? "wait here — this page checks with GitHub on its own and signs you in when GitHub confirms." : "finish here:") + "</p>";
    h += "<p class='mono' style='font-size:22px;font-weight:700;letter-spacing:.3em;color:var(--cy);border:1px solid var(--cy);display:inline-block;padding:6px 14px;border-radius:6px'>" + esc(githubDevice.userCode) + "</p><br>";
    if (CONFIG.backend !== "live") h += "<button class='act' id='gh-complete'>I've entered the code — finish sign-in</button> ";
    h += "<button class='ghost' id='gh-cancel'>Cancel</button>";
    if (CONFIG.backend !== "live") h += "<p style='color:var(--dim);font-size:12px'>Simulated: the button stands in for GitHub's answer. The live bridge polls GitHub itself until it confirms, the code expires, or you cancel.</p>";
  } else if (!gh.clientIdConfigured) {
    h += "<div class='card' style='border-color:var(--am);color:var(--am)'>No GitHub OAuth client id is configured, so sign-in can't start. Apex ships with the project's client id in <span class='mono'>config/github-signin.json</span> — if that file is missing or its client_id is blank, set one there (an OAuth App with Device Flow enabled; the client id is a public identifier, not a secret). The GitHub section's pulse and Issues tabs work regardless.</div>";
  } else {
    h += "<button class='act' id='gh-signin'>Sign in with GitHub</button> <span class='mono' style='color:var(--dim);font-size:11px'>one sign-in for the whole product — no tokens to create or paste · client id: " + esc(gh.clientId) + "</span>";
  }
  h += "</div>";
  h += rowAccountCardHtml();
  // Identities card (Build 2, #173; Build 6, #173 phase 3):
  // ONE credential now — the operator's own GitHub sign-in.
  // Build 2 split the app's reads onto a separate Runtime PAT
  // the operator had to create and paste; Build 6 retired it:
  // sign in once, with your account, and the reads ride the same
  // token as backup and import. Release Automation still holds
  // no credential in Apex, by design. Failures anywhere GitHub
  // is read keep their names: auth, rate (with its reset), or
  // abuse (with its wait) — never a bare HTTP 403.
  var ids = gh.identities || null;
  var idOp = ids ? ids.operator : { signedIn: gh.signedIn, login: gh.login, scopesNote: "Acts as you — the only GitHub credential Apex holds. Used by backup and import, and by the app's own reads (Updater, NUR, the GitHub section).", buckets: { core: null, search: null } };
  var idAu = ids ? ids.automation : { note: "Releases are published from the operator's signed-in browser session and the local git remote. Apex holds no release credential — by design." };
  h += "<div class='card'><h3>Identities — who Apex speaks to GitHub as</h3><p style='color:var(--dim)'>One credential, honestly labelled. Earlier builds split Apex's speech three ways — and asked you to create and paste a separate token for the app's own reads. That token is retired: <b>your sign-in above is the only GitHub credential Apex holds</b>, and everything rides it. Signed out, the app's reads go unauthenticated and share the small public allowance (60 requests an hour per network address, 10 a minute for search) — and their failures say so, in words.</p>";
  h += "<p style='margin-top:10px'><b>1 · Operator</b> — your sign-in. <span style='color:var(--dim)'>" + esc(idOp.scopesNote || "") + "</span></p><p class='mono' style='font-size:12px;color:" + (idOp.signedIn ? "var(--green)" : "var(--dim)") + "'>" + (idOp.signedIn ? "Signed in as @" + esc(idOp.login) : "Not signed in — GitHub-backed actions will ask you to sign in; everything local works regardless") + "</p>";
  if (idOp.signedIn) {
    var bk = idOp.buckets || { core: null, search: null };
    h += ghBucketLine("CORE", bk.core);
    h += ghBucketLine("SEARCH", bk.search);
  }
  h += "<p style='margin-top:10px'><b>2 · Release Automation</b> — <span style='color:var(--dim)'>" + esc(idAu.note || "") + "</span></p>";
  h += "<p style='color:var(--dim);font-size:12px'>And failures have names: <b>auth</b> (the credential itself is refused), <b>rate</b> (a bucket is spent — the message carries its reset time), <b>abuse</b> (GitHub's secondary safeguard — the message carries the wait it asked for, and Apex stops rather than retrying). Wherever GitHub results are shown — the Updater, the NUR, this section — the name is what you will read.</p></div>";
  } else {
    // Behind the door the GitHub state cannot stand — the
    // namespace refuses that surface by name — so the refusal
    // paints compactly here, and the tab's working surface is
    // the GitLab road below. Nothing GitHub-shaped is
    // fabricated to fill the space.
    h += "<div class='card'><h3>GitHub — the home instance's own surface</h3><p style='color:var(--red)'>" + esc(githubLoadError || "The GitHub state did not load.") + "</p><button class='ghost' id='gh-retry-state'>Retry</button></div>";
  }
  h += gitlabGrantCardHtml();
  // Backup card — bound to the ACTIVE backend's state
  // (v0.11.6e): the configuration is one (repo, visibility,
  // checklist, interval); the backend choice says which
  // road carries it, and each road's own last-run record is
  // what its lines read.
  var backend = ghActiveBackend();
  var bs = ghBackendState();
  if (!bs) {
    h += "<div class='card'><h3>Backup — the ready-to-fly essentials</h3>" + (backend === "gitlab" && gitlabLoadError ? "<p style='color:var(--red)'>" + esc(gitlabLoadError) + "</p><button class='ghost' id='gl-retry-state'>Retry</button>" : "<p style='color:var(--dim)'>Loading the " + (backend === "gitlab" ? "house GitLab" : "GitHub") + " backup state…</p>") + "</div>";
  } else {
  var canWrite = ghBackendCanWrite();
  var itemSet = bs.doorSpace ? GH_ITEMS.filter(function (it) { return ["soul", "memory", "settings", "chats"].indexOf(it.id) !== -1; }) : GH_ITEMS;
  var unticked = itemSet.filter(function (it) { return bs.backupItems.indexOf(it.id) === -1; });
  h += "<div class='card'><h3>Backup — the ready-to-fly essentials</h3><p style='color:var(--dim)'>A backup carries <b>only what a fresh Navi needs to be fully herself</b>: fresh install + import = ready to fly. Chats ride on their own tick now — they live on the server (Build 12), and a restore <i>converges</i> them instead of overwriting: newest wins per thread, and a thread both machines moved on is kept whole as a dated sibling. Deliberately never backed up: call logs, caches and logs, the hardware profile (a new machine gets profiled fresh at its own install), and her voice model files (they reinstall — her voice <i>settings</i> are in the backup). Backups run while Navi is running: the bridge checks on launch and while she's up whether one is due, on your interval, and runs it on the backend you choose when that road can write. Nothing backs up while the machine is off.</p>";
  h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:10px'>BACKUP BACKEND — WHERE THE COPIES LIVE</p>";
  h += "<div style='display:flex;gap:8px;flex-wrap:wrap;margin-top:4px'><button class='" + (backend === "github" ? "act" : "ghost") + "' id='gh-backend-github' aria-pressed='" + (backend === "github" ? "true" : "false") + "'>GitHub</button><button class='" + (backend === "gitlab" ? "act" : "ghost") + "' id='gh-backend-gitlab' aria-pressed='" + (backend === "gitlab" ? "true" : "false") + "'>House GitLab</button></div>";
  h += "<p style='color:var(--dim);font-size:12px;margin-top:6px'>" + (backend === "gitlab" ? "Backups land in a repo under <b>your Row account</b> at the house GitLab — on our own system, behind the backup grant above. The checklist, the repo name, and the rhythm below are the same configuration the GitHub road uses; only the road differs." : "Backups land in a repo under <b>your GitHub account</b>, behind the sign-in above. The checklist, the repo name, and the rhythm below are the same configuration the house GitLab road uses; only the road differs.") + "</p>";
  h += "<label>Backup repository (under your " + (backend === "gitlab" ? "Row account" : "account") + ")<br><input class='mono' id='gh-repo' type='text' value='" + esc(bs.backupRepo) + "' aria-label='Backup repository name'></label>";
  h += "<label>Visibility<br><select id='gh-vis' aria-label='Backup repository visibility'><option value='private'" + (bs.backupPrivate ? " selected" : "") + ">Private — only you can see it (recommended)</option><option value='public'" + (!bs.backupPrivate ? " selected" : "") + ">Public — anyone can read it</option></select></label>";
  h += "<div id='gh-pubwarn'></div>";
  h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:10px'>THE ESSENTIALS CHECKLIST</p>";
  h += "<p style='color:var(--dim);font-size:12px'>Soul, Memory, and Settings &amp; config are ticked automatically — every backup carries them. The rest are your choice.</p>";
  itemSet.forEach(function (it) {
    if (it.core) {
      h += "<label style='display:block;margin:4px 0'><input type='checkbox' id='gh-item-" + it.id + "' checked disabled> <b>" + esc(it.label) + "</b> <span style='color:var(--dim)'>— " + esc(it.blurb) + "</span> <span class='mono' style='color:var(--dim);font-size:11px'>ALWAYS BACKED UP</span></label>";
    } else {
      h += "<label style='display:block;margin:4px 0'><input type='checkbox' id='gh-item-" + it.id + "'" + (bs.backupItems.indexOf(it.id) !== -1 ? " checked" : "") + "> <b>" + esc(it.label) + "</b> <span style='color:var(--dim)'>— " + esc(it.blurb) + "</span></label>";
    }
  });
  if (bs.doorSpace) h += "<p style='color:var(--dim);font-size:12px'>Behind the door, the checklist is the essentials your space itself holds — its Soul and Memory, its settings, its chats — written under <span class='mono'>door/</span> in the same backup repo, with its own manifest. The seat's fuller set (chips, packs, the Vault…) lives at home and backs up from there.</p>";
  if (unticked.length) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>Unticked: " + unticked.map(function (u) { return esc(u.label); }).join(", ") + ". You can back up without them — but an import from that backup will <b>not</b> be fully ready-to-fly: the unticked essentials stay behind.</div>";
  h += "<label>Back up automatically<br><select id='gh-interval' aria-label='Automatic backup interval'><option value='1'" + (bs.intervalDays === 1 ? " selected" : "") + ">Every day</option><option value='3'" + (bs.intervalDays === 3 ? " selected" : "") + ">Every 3 days</option><option value='5'" + (bs.intervalDays === 5 ? " selected" : "") + ">Every 5 days</option><option value='7'" + (bs.intervalDays === 7 ? " selected" : "") + ">Every 7 days</option></select></label>";
  h += "<div style='margin-top:8px'><button class='ghost' id='gh-settings-save'>Save backup settings</button> <button class='act' id='gh-backup'" + (canWrite ? "" : " disabled title='" + (backend === "gitlab" ? "Grant backup access above first" : "Sign in above first") + "'") + ">Back up now</button></div>";
  if (!canWrite) h += "<p style='color:var(--dim);font-size:12px'>" + (backend === "gitlab" ? "Back up now needs the backup grant — writing to your Row account at the house GitLab is one of the actions that does. The grant card is above." : "Back up now needs a sign-in — writing to GitHub is one of the actions that does.") + "</p>";
  h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:8px'>LAST BACKUP · " + (bs.lastBackupAt ? ghWhen(bs.lastBackupAt) + " — " + esc(bs.lastBackupResult || "") : "never yet") + "</p></div>";
  }
  // The sync override's setting (v0.6.2e, #303): the switch
  // renders from the bridge's stored choice alone; a press
  // asks the bridge to store the new value and the re-render
  // reads the answer — flip, stored state and reload are one
  // truth, and a refusal stands on this card, switch unmoved.
  if (CONFIG.backend === "live" && syncChoiceState === null && !syncChoiceFetching) fetchSyncChoice();
  var scOn = syncChoiceState !== false;
  h += "<div class='card'><h3>The Sync button — Send or Receive</h3><p style='color:var(--dim)'>The <b>Sync</b> control in Utilities, with this on, offers a choice when you press it: <b>Send a sync</b> (publish this seat now, pull nothing) or <b>Receive a sync</b> (pull the converged set now, publish nothing) — a manual override, so a sync happens when you say, not when the cadence gets to it. Turn it off and a press runs the full round at once, as it always did. The automatic rounds — app start, DHD sessions, Mesh contact, push-on-write — never consult this setting.</p>";
  h += "<div style='display:flex;align-items:center;gap:8px;margin-top:8px'><button class='switch' id='gh-sync-choice' role='switch' aria-checked='" + (scOn ? "true" : "false") + "' aria-label='Sync button offers Send or Receive'><span class='knob'></span></button><span><b>" + (scOn ? "On — a press offers Send / Receive" : "Off — a press runs the full round") + "</b></span></div>";
  if (syncChoiceMsg) h += "<p style='color:var(--am);font-size:12px;margin-top:6px'>" + esc(syncChoiceMsg) + "</p>";
  h += "</div>";
  // Import card — the active backend's road, the active
  // backend's last-import record (v0.11.6e).
  if (bs) {
  h += "<div class='card'><h3>Import — bring a Navi back</h3><p style='color:var(--dim)'>Import pulls the backup down from the " + (backend === "gitlab" ? "house GitLab" : "GitHub") + " and shows you, essential by essential, what would change — <b>nothing is overwritten until you confirm</b>. Restored packs come back with their indexes and active states; restored chips come back whole and runnable. What's not in the backup (call logs, the old machine's hardware profile, voice models) simply starts fresh, the way a new install should.</p>";
  h += "<button class='ghost' id='gh-preview'" + (canWrite ? "" : " disabled title='" + (backend === "gitlab" ? "Grant backup access above first" : "Sign in above first") + "'") + ">Preview what would change</button>";
  if (githubPreview && githubPreview.ok && !githubApplied) h += " <button class='act' id='gh-apply'>Confirm import — overwrite as shown</button>";
  if (githubPreview && !githubPreview.ok && githubPreview.error) h += "<p style='color:var(--red)'>" + esc(githubPreview.error) + "</p>";
  var changes = githubApplied && githubApplied.ok ? null : (githubPreview && githubPreview.ok ? githubPreview.changes : null);
  if (changes) {
    h += "<div style='margin-top:8px'>" + changes.map(function (c) {
      return "<div class='card'><b>" + esc(c.label) + "</b> <span class='mono' style='font-size:11px;color:" + (c.willChange ? "var(--am)" : "var(--dim)") + "'>" + (c.willChange ? "WOULD CHANGE" : "NO CHANGE") + "</span><br><span style='color:var(--dim)'>" + esc(c.detail) + "</span></div>";
    }).join("") + "</div>";
  }
  if (githubApplied && githubApplied.ok) h += "<p style='color:var(--green)'>" + esc(githubApplied.result || "Import complete.") + "</p>";
  h += "<p class='mono' style='color:var(--dim);font-size:11px;margin-top:8px'>LAST IMPORT · " + (bs.lastImportAt ? ghWhen(bs.lastImportAt) + " — " + esc(bs.lastImportResult || "") : "never yet") + "</p></div>";
  }
  // Account sync card (Build 12, #136; Build 13, #136/#150):
  // truthful per-state labels, the bootstrap path in writing,
  // the same real file slot the Operator room has (one shared
  // intake, one badge state), and a sync that goes to Chat at
  // press time under a timeout instead of spinning here. The
  // Operator Badge's
  // functional home is here, with the account machinery — slotting
  // it pulls the latest backup into a preview on a live operation
  // card in Chat, and nothing lands until the operator confirms
  // there. The badge authenticates nothing; the sign-in is the key.
  // v0.11.6e: the badge pull rides the GitHub sign-in, so the
  // card renders only where the GitHub state stands — behind
  // the door it does not, and the card is absent rather than
  // dressed in a shape the door cannot honor.
  if (gh) {
  h += "<div class='card'><h3>Account sync — slot your Operator Badge</h3><p style='color:var(--dim)'>Your <b>Operator Badge</b> is a pointer, never a key: slotting it tells Navi <i>whose</i> backup to pull, and the GitHub sign-in above remains the only thing that can unlock it. Slotting the badge pulls the latest backup and lays its per-item preview on a <b>live operation card in Chat</b> — pressing the button takes you to Chat at once, where the card runs: Navi speaks before it and after it, nothing is generated while it runs, and <b>nothing lands until you confirm on the card</b>. A pull that does not answer within 45 seconds says so in plain words — this card never spins forever. Chats converge rather than overwrite, and her node keypair and Mesh certificate never ride a backup, so they can never ride a sync.</p>";
  var syncBtnDis = (!gh.signedIn || badgeSyncBusy) ? " disabled" + (!gh.signedIn ? " title='Sign in above first'" : "") : "";
  var syncBtnLabel = badgeSyncBusy ? "Pulling the latest backup…" : (CONFIG.operatorBadge ? "Slot the badge — pull the latest backup" : "Pull the latest backup — no badge slotted");
  if (CONFIG.operatorBadge) {
    h += "<div style='display:flex;gap:14px;align-items:center;flex-wrap:wrap'><img src='" + esc(CONFIG.operatorBadge) + "' alt='Your Operator Badge' style='width:88px;border-radius:8px'><div><button class='act' id='gh-badge-sync' style='min-height:44px'" + syncBtnDis + ">" + syncBtnLabel + "</button>" + (gh.signedIn ? "" : "<p style='color:var(--dim);font-size:12px'>Signed out, slotting the badge stops at the sign-in step and fetches nothing — sign in above first.</p>") + "</div></div>";
  } else {
    h += "<p style='color:var(--dim)'>No badge slotted on this machine yet. Two ways in: <b>mint one here</b> — in Settings → Operator — then <b>Back up now</b> above, and the badge rides that backup to your other machines; or <b>slot a badge picture</b> minted on another machine — right here, or in Settings → Operator; the badge file alone is enough, and you can also pull a backup that already carries one. The sync itself needs only the sign-in; the badge is how you point it.</p><button class='act' id='gh-badge-sync' style='min-height:44px'" + syncBtnDis + ">" + syncBtnLabel + "</button>";
  }
  h += "<div class='row' style='margin-top:8px'><button class='ghost' id='gh-badge-slot'>Slot a badge from a file…</button><input id='gh-badge-file' type='file' accept='image/png' style='display:none' aria-label='Choose an operator badge picture'></div>";
  h += "</div>";
  }
  if (githubMsg) h += "<p style='font-size:13px;color:" + (githubError ? "var(--red)" : "var(--green)") + "'>" + esc(githubMsg) + "</p>";
  return h;
}

// The Voice home (Build 6, #113): the Voice VIEW is retired
// and everything it held lives on this one Settings tab, in
// this order — the call panel, the pipeline strip, her voice
// settings card, the engines-not-installed guidance, the
// desktop-app microphone known-issue card (moved VERBATIM,
// per-session mic line and all), the mock-mode notice, and
// the past-calls list. The sections below are the view's own
// markup, moved whole; the call object is global, so a call
// started here (or from Chat) survives tab switches and shows
// live whenever this tab renders.
function voiceHomeHtml() {
  var h = "";
    if (CONFIG.backend === "live" && !voiceState && !voiceFetching) refreshVoice(true);
    if (CONFIG.backend === "live" && voiceCalls === null) refreshVoiceCalls();
    // Warm her engines as the Voice view opens, so pressing Call
    // doesn't pay the model load inside the pickup.
    warmVoice();
    var vc = voiceState ? voiceState.config : { stt_model: "small.en", tts_engine: "kokoro", tts_voice: "ff_siwis", rate: 1.15, pitch: 1.05 };
    var vEnabled = voiceState ? voiceState.enabled : true;
    var sttOk = CONFIG.backend !== "live" || (voiceState && voiceState.stt.available);
    var ttsOk = CONFIG.backend !== "live" || (voiceState && voiceState.tts.available);
    h += "<p style='color:var(--dim)'>She hears you and answers out loud — the whole loop on this machine, nothing sent anywhere. You speak; <b>faster-whisper</b> turns it into text; her model answers with her persona, CLI access, and chips intact; <b>" + (vc.tts_engine === "piper" ? "Piper" : vc.tts_engine === "navi" ? "Navi, in her trained voice" : "Kokoro") + "</b> speaks it back, sentence by sentence as it arrives.</p>";
    if (voiceMsg) h += "<div class='card' style='border-color:var(--am);color:var(--am)'>" + esc(voiceMsg) + "</div>";
    // The call panel.
    h += "<div class='card'>";
    if (!call) {
      var callBlocked = CONFIG.backend === "live" && voiceState && (!vEnabled || !sttOk || !ttsOk);
      h += "<div style='display:flex;gap:16px;align-items:center;flex-wrap:wrap'><button class='callbtn' id='call-start' " + (callBlocked ? "disabled" : "") + " aria-label='Call Navi'><span style='display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;height:100%'>" + phoneSvg(26) + "<span style='font-size:12px'>Call</span></span></button><div style='flex:1;min-width:220px'><b>Call Navi</b><br><span style='color:var(--dim)'>She picks up and greets you; then it's a real conversation — talk, she answers out loud, and she can run commands and chips while you talk. Ended calls are recorded in <span class='mono'>voice/calls.json</span> and filed into the active chat. Push-to-talk is also sitting beside the chat composer for one-off spoken messages — and the Call button beside it starts this same call right in the chat window.</span>" +
        (callBlocked ? "<br><span style='color:var(--am)'>" + (!vEnabled ? "Voice is turned off - switch it on in Settings → Voice." : "Her speech engines aren't installed yet — see the note above.") + "</span>" : "") +
        (engineCliTruth() ? "<br><span style='color:var(--dim)'>Note: no model can answer right now, so on the call she'll answer like command-line mode — running what you say as commands and reading the output back.</span>" : "") + "</div></div>";
      h += "<div style='margin-top:10px'><button class='ghost' id='voice-test' " + (CONFIG.backend === "live" && voiceState && !ttsOk ? "disabled" : "") + ">Hear her voice</button> <span style='color:var(--dim);font-size:12px'>One line, synthesized locally, so you can check the voice before calling.</span></div>";
    } else {
      h += "<div style='display:flex;gap:14px;align-items:center;flex-wrap:wrap'><span class='wave " + (callState === "speaking" ? "speaking" : callState === "listening" ? "" : "idle") + "' aria-hidden='true'><i></i><i></i><i></i><i></i><i></i></span><div><b class='mono' id='call-clock' style='font-size:18px'>" + fmtCallTime(callSeconds) + "</b><br><span style='color:var(--dim);font-size:12px'>" + (callState === "thinking" ? "Navi is thinking…" : callState === "speaking" ? "Navi is speaking…" : "Listening — push to talk, or type below") + "</span></div><button class='callbtn end' id='call-end' style='width:60px;height:60px;margin-left:auto' aria-label='End the call'>End</button></div>";
      h += "<div style='margin-top:10px;max-height:300px;overflow-y:auto' aria-label='Call transcript'>" + call.turns.map(function (t) {
        return callTurnHtml(t);
      }).join("") + "</div>";
      h += "<div style='margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center'><button class='ptt' id='call-ptt' data-ptt='call' aria-label='Push to talk: click to start talking, click again to send'>Push to talk</button><span style='color:var(--dim);font-size:12px'>or type what you'd say:</span></div>";
      h += "<div class='row' style='margin-top:8px'><input class='grow' id='call-type' type='text' placeholder='Show me the contents of /home/name/' aria-label='Type what you would say on the call'><button class='act' id='call-say'>Speak</button></div>";
    }
    h += "</div>";
    // The pipeline, with each stage's real state.
    var pipe = [["Microphone", "your voice, in the room", true], ["faster-whisper · " + vc.stt_model, "speech → text, CPU int8", !!sttOk], ["Navi · llamafile", "her model answers", llama.status === "running"], [vc.tts_engine === "piper" ? "Piper" : vc.tts_engine === "navi" ? "Navi - F5 trained voice" : "Kokoro-82M", "text → her voice", !!ttsOk], ["Speaker", "her voice, in the room", true]];
    h += "<div style='display:flex;flex-wrap:wrap;gap:6px;align-items:stretch;margin-bottom:12px'>" + pipe.map(function (n, i) {
      return (i ? "<span style='align-self:center;color:var(--dim)'>→</span>" : "") + "<div class='card' style='margin:0;padding:8px 10px;border-color:" + (n[2] ? "#34d399" : "var(--red)") + "'><span class='dot' style='background:" + (n[2] ? "#34d399" : "var(--red)") + "'></span><b style='font-size:12px'>" + esc(n[0]) + "</b><br><span style='color:var(--dim);font-size:11px'>" + esc(n[1]) + "</span></div>";
    }).join("") + "</div>";
    // v0.4.1e (#229): the device verdicts, in the open — the
    // strip above says the engines are installed; this says
    // which hardware speech actually runs on, proven by
    // execution at warmup, and a fallen-back stage names its
    // reason in the operator's words (never a raw CUDA error).
    if (CONFIG.backend === "live" && voiceState && voiceState.tts && voiceState.tts.device) {
      var tdev = voiceState.tts.device;
      if (tdev.state === "fallen-back") h += "<div class='card' style='border-color:var(--am)'><b>Speech is on the CPU — the graphics card cannot be used.</b><br><span style='color:var(--dim)'>" + esc(tdev.detail || "") + "</span></div>";
      else if (tdev.state === "executing") h += "<p style='color:var(--dim);font-size:12px'>Speech device: <b style='color:var(--text)'>" + esc(tdev.name || "graphics card") + "</b>" + (tdev.capability ? " (compute capability " + esc(tdev.capability) + ")" : "") + " — executing, proven by a real operation at warmup.</p>";
      else if (tdev.detail) h += "<p style='color:var(--dim);font-size:12px'>Speech device: " + esc(tdev.detail) + "</p>";
    }
  h += voiceSettingsHtml();
    if (CONFIG.backend === "live" && voiceState && (!sttOk || !ttsOk)) {
      h += "<div class='card' style='border-color:var(--am)'><b>" + (voiceState.install && voiceState.install.record && voiceState.install.record.status === "failed" ? "Her voice install didn't finish." : "Her voice isn't installed yet.") + "</b><br><span style='color:var(--dim)'>" + esc((!sttOk && voiceState.stt.detail) || "") + ((!sttOk && !ttsOk) ? "<br>" : "") + esc((!ttsOk && voiceState.tts.detail) || "") + "</span><br><span style='color:var(--dim)'>The speech engines are optional on purpose — the bridge stays dependency-free until you want her voice. The installer offers them at the voice step — an isolated venv, built on a supported Python (3.12) and verified by speaking before it calls itself done; her voice is never installed into the system Python. Models download once, on first use, into voice/models/ — and that folder survives updates and reinstalls like her chips and her Soul/Memory.</span></div>";
      if (voiceState.python) h += "<p style='color:var(--dim);font-size:12px'>Diagnostics — bridge Python: <span class='mono'>" + esc(voiceState.python) + "</span> · installer's voice venv: " + (voiceState.venv ? "<span class='mono'>" + esc(voiceState.venv) + "</span> (adopted — its engines are on this bridge's module path)" : "not found in either install tree") + " · if you picked voice at install, its log is <span class='mono'>voice/voice-install.log</span> and names any step that failed.</p>";
    }
    // Known issue (field report, 2026-11-07): the microphone in the
    // desktop window. Noted here at the operator's request — the
    // note stays until the fix lands, and it never claims it has.
    h += "<div class='card' style='border-color:var(--am)'><b>Known issue — microphone access in the desktop app.</b><br><span style='color:var(--dim)'>Field report from the operator's Framework 13 (Pop!_OS), 2026-11-07: in the standalone window, Navi cannot hear him — push-to-talk and calls get no working microphone — even though her shell is built to grant the dashboard's mic requests and the OS prompt is allowed. <b>Typing works regardless:</b> the call panel takes typed lines ('type what you'd say'), Chat takes typed messages, and she still answers out loud — a whole call can be had by keyboard. The fix ships in <b>v0.4.1e</b>: her shell now switches WebKit's media-capture settings on explicitly — the layer below permission, where the field evidence pointed (a mic request granted, and the stream delivering nothing). The change is compile-verified; this note stays on the Voice page until the field confirms she hears you in the window, and it will say so plainly if the bench disagrees. The same entry lives in the wiki's Troubleshooting page. <b>New in v0.3.0e — Build 6:</b> this window reports its mic reading to the bridge on every push-to-talk attempt — the reading below also lands in the bridge's log (start.log, beside the app). That record is what aimed the v0.4.1e fix: the window's own reading said the request was granted, which is how the break was known to sit below permission, in the capture settings the fix now turns on.</span><br><span style='color:var(--dim);font-size:12px'>This window's own mic, this session: " + (micState === "ok" ? "a mic request was granted — if she still can't hear you in the desktop app, that is the known issue above." : micState === "refused" ? "the last mic request was refused or failed — the known issue, live in this window." : micState === "unavailable" ? "this window exposes no recording API at all — typing is the way in here." : "not tested yet — press Push to talk on a call and this line reports what happened.") + "</span></div>";
    if (CONFIG.backend !== "live") {
      h += "<div class='card' style='border-color:var(--am);color:var(--am)'>Mock mode: this call is simulated — her lines are spoken by your browser's built-in voice and answered by the mock brain. Switch the backend to Live in Settings for the real local engines (faster-whisper + Kokoro).</div>";
    }
    // Past calls.
    if (CONFIG.backend === "live") {
      h += "<h3 style='margin-top:16px'>Past calls</h3>";
      if (voiceCalls === null) h += "<p style='color:var(--dim)'>Loading the call log…</p>";
      else if (!voiceCalls.length) h += "<p style='color:var(--dim)'>No calls yet — the log (voice/calls.json) starts with your first one.</p>";
      else h += voiceCalls.slice().reverse().map(function (c) {
        var n = (c.turns || []).length;
        return "<div class='card'><b>" + esc(String(c.started_at || "").slice(0, 16).replace("T", " ")) + "</b> <span style='color:var(--dim)'>" + n + " turns" + (c.ended_at ? "" : " · (in progress)") + "</span></div>";
      }).join("");
    }
  return h;
}
function voiceSettingsHtml() {
  // Settings -> Voice: the voice settings card — since Build 6
  // (#113) it shares its tab with the call panel itself, which
  // moved in from the retired Voice view. Same v-* ids, same
  // wiring — one home for everything voice.
  var vc = voiceState ? voiceState.config : { stt_model: "small.en", tts_engine: "kokoro", tts_voice: "ff_siwis", rate: 1.15, pitch: 1.05 };
  var vEnabled = voiceState ? voiceState.enabled : true;
  var h = "";
  h += "<div class='card'><h3>Voice settings</h3>";
  if (CONFIG.backend !== "live") {
    h += "<p style='color:var(--dim)'>Settings save through the live bridge — in mock mode they're shown as the bench holds them. Switch to Live in Settings to change them for real.</p>";
  }
  h += "<div style='display:flex;align-items:center;gap:8px'><button class='switch' id='v-enabled' role='switch' aria-checked='" + (vEnabled ? "true" : "false") + "' aria-label='Voice enabled'><span class='knob'></span></button><span>Voice enabled — she can hear and be called</span></div>";
  h += "<div class='row' style='margin-top:10px'><label class='grow'>She hears with · faster-whisper model<br><select id='v-stt' aria-label='Speech to text model'><option value='tiny.en'" + (vc.stt_model === "tiny.en" ? " selected" : "") + ">tiny.en — fastest, rough edges (~75 MB)</option><option value='base.en'" + (vc.stt_model === "base.en" ? " selected" : "") + ">base.en — quick and decent (~150 MB)</option><option value='small.en'" + (vc.stt_model === "small.en" ? " selected" : "") + ">small.en — the sweet spot on CPU (~500 MB)</option></select></label>";
  h += "<label class='grow'>She speaks with · engine<br><select id='v-engine' aria-label='Text to speech engine'><option value='kokoro'" + (vc.tts_engine === "kokoro" ? " selected" : "") + ">Kokoro-82M — natural, CPU-friendly</option><option value='piper'" + (vc.tts_engine === "piper" ? " selected" : "") + ">Piper — lighter fallback</option><option value='navi'" + (vc.tts_engine === "navi" ? " selected" : "") + ">Navi — her trained voice (F5 serve)</option></select></label></div>";
  // The voice list is auto-generated: in live mode the bridge
  // enumerates the voices this machine's TTS installation
  // actually has (Kokoro's installed .pt voices, or the catalog
  // the installed package pulls from) and the picker is built
  // from that — never a hardcoded list. The built-in lists below
  // are only the mock backend's simulated installation.
  var vlist;
  if (CONFIG.backend === "live" && voiceState && voiceState.voices && voiceState.voices.length) {
    vlist = voiceState.voices.map(function (v) { return [v.id, v.label]; });
    if (!vlist.some(function (o) { return o[0] === vc.tts_voice; })) vlist.unshift([vc.tts_voice, vc.tts_voice + " (saved)"]);
  } else {
    vlist = vc.tts_engine === "piper" ? PIPER_VOICES : KOKORO_VOICES;
  }
  h += "<div class='row' style='margin-top:8px'><label class='grow'>Her voice<br><select id='v-voice' aria-label='Her voice'>" + vlist.map(function (o) { return "<option value='" + o[0] + "'" + (vc.tts_voice === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label></div>";
  if (CONFIG.backend === "live" && voiceState && voiceState.voices_source) {
    h += "<p style='color:var(--dim);font-size:12px;margin-top:4px'>" + (voiceState.voices_source === "installed" ? "This list is enumerated from the voices installed on this machine — it shows exactly what her " + (vc.tts_engine === "piper" ? "Piper" : "Kokoro") + " has." : voiceState.voices_source === "catalog" ? "This list is enumerated from the voice catalog the installed " + (vc.tts_engine === "piper" ? "Piper" : "Kokoro") + " pulls from — a voice downloads the first time she speaks with it." : "The full voice list appears once the speech engine is installed — for now only her saved voice is known.") + " Default: Siwis (French female).</p>";
  }
  h += "<div class='row' style='margin-top:8px'><label class='grow'>Speed · <span id='v-rate-v'>" + Number(vc.rate).toFixed(2) + "×</span><br><input id='v-rate' type='range' min='0.5' max='2' step='0.05' value='" + vc.rate + "' aria-label='Speaking speed' style='width:100%'></label>";
  h += "<label class='grow'>Pitch · <span id='v-pitch-v'>" + Number(vc.pitch).toFixed(2) + "×</span><br><input id='v-pitch' type='range' min='0.5' max='2' step='0.05' value='" + vc.pitch + "' aria-label='Voice pitch' style='width:100%'></label></div>";
  h += "<label style='display:flex;gap:8px;align-items:center;margin-top:10px'><input type='checkbox' id='v-speakreplies' " + (CONFIG.speakReplies ? "checked" : "") + " style='width:auto'> Speak typed-chat replies aloud on this machine too (the bridge plays them; on a call she speaks in this panel instead)</label>";
  h += "<p style='color:var(--dim);font-size:12px'>Settings live in config/navi.config.json's voice section. Speech models download once into voice/models/ and are never removed by updates or reinstalls.</p></div>";
  return h;
}
