#!/usr/bin/env python3
"""Bench for v0.11.6e — backups through the house GitLab,
alongside GitHub (Chapter 103, "The Copies Come Home";
Alex's ruling 2026-12-11: "Build it — GitLab alongside
GitHub, operator's choice").

Fidelity: integration bench against the REAL bridge.py —
the grant flows, the GitLab API v4 transport, the run/fetch
pair, the shared preview/apply, the settings routes, and
the gateway namespace — in an isolated ROOT, house style
(see rowaccount_bench.py / gateway_bench.py). The house
GitLab is a local stub on 127.0.0.1 (OIDC discovery / token
/ userinfo + API v4 user / projects / repository files /
tree / raw) that verifies the PKCE verifier against the
challenge the bridge actually sent and keeps the backup
repo in memory. No real GitLab, no house traffic.

Doctrine under test:
  * the grant binds only to the Row Account the link names
    (a different owner is refused by name, nothing stored);
    a scope refusal is named, never worked around;
  * the token set lives only in the protected store (0600)
    — never in the config file, a backup payload, a status
    answer, or the link record;
  * the backend choice is a switch-gate surface: flip,
    stored state, and a fresh read agree; a refused flip
    leaves the stored choice unmoved;
  * write -> restore brings it back WHOLE: the fetched set
    is byte-equal to what was written, and the apply
    restores Soul / Memory / the Vault note byte-for-byte,
    with the import record landing in the GitLab block
    (the GitHub block's record untouched);
  * the tombstone leg judges on this road as on GitHub's;
  * the door seam: the namespace serves the space's GitLab
    state in the real shape (backupItems an array), the
    door backup rides door/ in the same repo, each road's
    fetch is blind to the other's prefix, and a second
    account's space sees none of it;
  * the GitHub road's behavior is unchanged (its payload
    gains only the backupBackend echo).

Usage: python3 tests/gitlab_backups_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import base64, hashlib, http.client, importlib.util, json, os, shutil, stat, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.parse

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="glbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("glbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

# ------------------------------------------------------------------
# The house GitLab stub: OIDC + API v4, one in-memory repo set.
ACCOUNTS = {
    "a": {"sub": "4242", "id": 4242, "username": "row.operator",
          "name": "Row Operator", "email": "row@nocturnerow.example"},
    "b": {"sub": "7777", "id": 7777, "username": "other.op",
          "name": "Other Operator", "email": "other@nocturnerow.example"},
}
STUB = {"challenges": {},      # code -> PKCE challenge the bridge sent
        "tokens": {},          # access token -> account key
        "refresh": {},         # refresh token -> account key
        "token_posts": [],
        "projects": {},        # id -> project dict (files: {path: bytes})
        "next_id": 100,
        "token_seq": 0,
        "scope_refusal": False}

def _issue(acct_key, kind):
    STUB["token_seq"] += 1
    n = STUB["token_seq"]
    access = "%s-access-%d" % (kind, n)
    refresh = "%s-refresh-%d" % (kind, n)
    STUB["tokens"][access] = acct_key
    STUB["refresh"][refresh] = acct_key
    return {"access_token": access, "refresh_token": refresh,
            "expires_in": 7200, "scope": "api" if kind == "gl" else "openid",
            "token_type": "Bearer"}

class StubHandler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def _json(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def _raw(self, code, data):
        self.send_response(code)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def _acct(self):
        auth = self.headers.get("Authorization") or ""
        if auth.startswith("Bearer "):
            key = STUB["tokens"].get(auth[len("Bearer "):])
            if key:
                return ACCOUNTS[key]
        return None
    def do_GET(self):
        base = "http://127.0.0.1:%d" % self.server.server_address[1]
        u = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(u.path)
        qs = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        if path == "/.well-known/openid-configuration":
            self._json(200, {"issuer": base,
                             "authorization_endpoint": base + "/oauth/authorize",
                             "token_endpoint": base + "/oauth/token",
                             "userinfo_endpoint": base + "/oauth/userinfo"})
        elif path == "/oauth/userinfo":
            acct = self._acct()
            if not acct:
                self._json(401, {"error": "bad token"}); return
            self._json(200, {"sub": acct["sub"],
                             "preferred_username": acct["username"],
                             "name": acct["name"], "email": acct["email"]})
        elif path == "/api/v4/user":
            acct = self._acct()
            if not acct:
                self._json(401, {"message": "401 Unauthorized"}); return
            self._json(200, {"id": acct["id"], "username": acct["username"],
                             "name": acct["name"]})
        elif path.startswith("/api/v4/projects/"):
            rest = path[len("/api/v4/projects/"):]
            acct = self._acct()
            if not acct:
                self._json(401, {"message": "401 Unauthorized"}); return
            if "/repository/" in rest:
                pid_s, tail = rest.split("/repository/", 1)
                proj = self._project(pid_s)
                if not proj:
                    self._json(404, {"message": "404 Project Not Found"}); return
                if tail.startswith("tree"):
                    paths = sorted(proj["files"])
                    per = int(qs.get("per_page") or 100)
                    page = int(qs.get("page") or 1)
                    chunk = paths[(page - 1) * per: page * per]
                    self._json(200, [{"id": hashlib.sha1(p.encode()).hexdigest(),
                                      "name": p.rsplit("/", 1)[-1],
                                      "type": "blob", "path": p,
                                      "mode": "100644"} for p in chunk])
                    return
                if tail.startswith("files/"):
                    fpath = tail[len("files/"):]
                    if fpath.endswith("/raw"):
                        fpath = fpath[:-len("/raw")]
                        if fpath in proj["files"]:
                            self._raw(200, proj["files"][fpath])
                        else:
                            self._json(404, {"message": "404 File Not Found"})
                        return
                    if fpath in proj["files"]:
                        data = proj["files"][fpath]
                        self._json(200, {"file_name": fpath.rsplit("/", 1)[-1],
                                         "file_path": fpath, "size": len(data),
                                         "encoding": "base64",
                                         "content": base64.b64encode(data).decode(),
                                         "blob_id": hashlib.sha1(fpath.encode()).hexdigest(),
                                         "last_commit_id": "bench"})
                    else:
                        self._json(404, {"message": "404 File Not Found"})
                    return
                self._json(404, {"message": "not here"}); return
            proj = self._project(rest)
            if proj:
                self._json(200, self._pub(proj))
            else:
                self._json(404, {"message": "404 Project Not Found"})
        else:
            self._json(404, {"error": "not here"})
    def _project(self, ref):
        if ref.isdigit():
            return STUB["projects"].get(int(ref))
        for proj in STUB["projects"].values():
            if proj["path_with_namespace"] == ref:
                return proj
        return None
    def _pub(self, proj):
        return {"id": proj["id"], "name": proj["path"],
                "path": proj["path"],
                "path_with_namespace": proj["path_with_namespace"],
                "default_branch": "main", "visibility": proj["visibility"],
                "web_url": "http://127.0.0.1/" + proj["path_with_namespace"]}
    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(u.path)
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if path == "/oauth/token":
            form = {k: v[0] for k, v in urllib.parse.parse_qs(raw.decode()).items()}
            STUB["token_posts"].append(form)
            if form.get("grant_type") == "refresh_token":
                key = STUB["refresh"].get(form.get("refresh_token") or "")
                if key is None:
                    self._json(400, {"error": "invalid_grant"}); return
                self._json(200, _issue(key, "gl")); return
            code = form.get("code") or ""
            acct_key = {"seat-code": "a", "grant-code-seat": "a",
                        "door-code-a": "a", "door-code-b": "b",
                        "grant-code-a": "a", "grant-code-b": "b"}.get(code)
            if form.get("grant_type") != "authorization_code" or acct_key is None:
                self._json(400, {"error": "bad grant"}); return
            digest = base64.urlsafe_b64encode(
                hashlib.sha256((form.get("code_verifier") or "").encode()).digest()
            ).rstrip(b"=").decode()
            if digest != STUB["challenges"].get(code):
                self._json(400, {"error": "pkce mismatch"}); return
            if STUB["scope_refusal"] and code.startswith("grant-"):
                self._json(400, {"error": "invalid_scope",
                                 "error_description": "The requested scope is invalid: api"})
                return
            kind = "gl" if code.startswith("grant-") else "bench"
            self._json(200, _issue(acct_key, kind)); return
        # API v4 writes.
        acct = self._acct()
        if not acct:
            self._json(401, {"message": "401 Unauthorized"}); return
        try:
            body = json.loads(raw.decode() or "{}")
        except Exception:
            body = {}
        if path == "/api/v4/projects":
            pid = STUB["next_id"]; STUB["next_id"] += 1
            proj = {"id": pid, "path": body.get("path") or body.get("name") or "",
                    "path_with_namespace": acct["username"] + "/" + (body.get("path") or ""),
                    "visibility": body.get("visibility") or "private",
                    "files": {}}
            if body.get("initialize_with_readme"):
                proj["files"]["README.md"] = b"# navi-backup\n"
            STUB["projects"][pid] = proj
            self._json(201, self._pub(proj)); return
        if path.startswith("/api/v4/projects/") and "/repository/files/" in path:
            pid_s, fpath = path[len("/api/v4/projects/"):].split("/repository/files/", 1)
            proj = self._project(pid_s)
            if not proj:
                self._json(404, {"message": "404 Project Not Found"}); return
            if fpath in proj["files"]:
                self._json(400, {"message": "A file with this name already exists"}); return
            proj["files"][fpath] = base64.b64decode(body.get("content") or "")
            self._json(201, {"file_path": fpath, "branch": body.get("branch")}); return
        self._json(404, {"message": "not here"})
    def _file_write(self, method):
        u = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(u.path)
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        acct = self._acct()
        if not acct:
            self._json(401, {"message": "401 Unauthorized"}); return
        try:
            body = json.loads(raw.decode() or "{}")
        except Exception:
            body = {}
        pid_s, fpath = path[len("/api/v4/projects/"):].split("/repository/files/", 1)
        proj = self._project(pid_s)
        if not proj:
            self._json(404, {"message": "404 Project Not Found"}); return
        if method == "PUT":
            if fpath not in proj["files"]:
                self._json(404, {"message": "404 File Not Found"}); return
            proj["files"][fpath] = base64.b64decode(body.get("content") or "")
            self._json(200, {"file_path": fpath, "branch": body.get("branch")}); return
        if fpath in proj["files"]:
            del proj["files"][fpath]
            self._json(200, {"file_path": fpath}); return
        self._json(404, {"message": "404 File Not Found"})
    def do_PUT(self):
        self._file_write("PUT")
    def do_DELETE(self):
        self._file_write("DELETE")

class Client:
    def __init__(self, port):
        self.port = port
        self.cookies = {}
    def request(self, method, path, body=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)
        headers = {}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if self.cookies:
            headers["Cookie"] = "; ".join("%s=%s" % kv for kv in self.cookies.items())
        try:
            conn.request(method, path, body=data, headers=headers)
            resp = conn.getresponse()
            raw = resp.read()
            hdrs = {}
            for k, v in resp.getheaders():
                hdrs.setdefault(k.lower(), []).append(v)
                if k.lower() == "set-cookie":
                    pair = v.split(";")[0]
                    if "=" in pair:
                        name, val = pair.split("=", 1)
                        if val:
                            self.cookies[name.strip()] = val.strip()
                        else:
                            self.cookies.pop(name.strip(), None)
            text = raw.decode("utf-8", "replace")
            try:
                payload = json.loads(text)
            except Exception:
                payload = None
            return resp.status, payload, text, hdrs
        finally:
            conn.close()
    def get(self, path):
        st, j, t, _h = self.request("GET", path)
        return st, j, t
    def get_full(self, path):
        return self.request("GET", path)
    def post(self, path, body=None):
        st, j, t, _h = self.request("POST", path, body if body is not None else {})
        return st, j, t

def serve(handler):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

def parse_authorize(url, code):
    q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(url).query).items()}
    STUB["challenges"][code] = q.get("code_challenge")
    return q

SOUL = "# Soul\nBench soul — she is Navi, of the night desk.\n"
MEM = "# Memory\nBench memory — the operator tests the copies.\n"
VAULT_NOTE = "bench vault note — the copies come home.\n"
CHIP_BYTES = b"\x89PNG\r\n\x1a\nbench-chip-bytes"

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    stub_srv, stub_port = serve(StubHandler)
    issuer = "http://127.0.0.1:%d" % stub_port
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.ROWACCOUNT_SIGNIN_PATH, "w") as f:
        json.dump({"issuer": issuer, "client_id": mod.ROWACCOUNT_HOUSE_CLIENT_ID}, f)
    cfg0 = {"voice": {"tts_voice": "ff_siwis"},
            "benchMark": "original",
            "gateway": {"enabled": True},
            "github": {"backup_items": ["soul", "memory", "settings", "chips", "vault"],
                       "backup_repo": "navi-backup", "backup_private": True,
                       "backup_interval_days": 1}}
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump(cfg0, f, indent=2)
    cfg = mod.load_config()

    print("== §1 the grant: bind, refusal, hygiene ==")
    r = mod.gitlab_grant_start()
    check("grant start refuses with no Row Account link, by name",
          not r.get("ok") and "Link your Row Account" in (r.get("error") or ""),
          r.get("error", "")[:80])
    # The link itself, driven the shipped way.
    start = mod.rowaccount_signin_start()
    check("row account sign-in starts against the stub office", start.get("ok"), str(start)[:80])
    q = parse_authorize(start["authorizeUrl"], "seat-code")
    page = mod.rowaccount_handle_callback({"state": q["state"], "code": "seat-code"})
    check("sign-in callback produces the pending identity page",
          "Signed in at the Row GitLab" in page)
    linked = mod.rowaccount_link_confirm()
    check("link confirm binds sub 4242", linked.get("ok") and linked.get("linked")
          and linked["link"]["username"] == "row.operator", str(linked)[:120])
    link_text = open(mod.ROWACCOUNT_LINK_PATH).read()
    check("the link record holds no token", "access" not in link_text and "bench-access" not in link_text)

    r = mod.gitlab_grant_start()
    check("grant start answers an authorize URL once linked", r.get("ok") and "authorizeUrl" in r)
    q = parse_authorize(r["authorizeUrl"], "grant-code-seat")
    check("the grant asks for the api scope on the registered redirect URI",
          q.get("scope") == "api" and q.get("redirect_uri") == mod.rowaccount_redirect_uri(),
          q.get("scope", "") + " @ " + q.get("redirect_uri", ""))
    # Wrong owner: the stub issues account B's token for this code.
    STUB["challenges"]["grant-code-seat"] = q["code_challenge"]
    real_issue = None
    # Drive a grant whose token belongs to B by remapping the code.
    STUB["challenges"]["grant-code-b"] = q["code_challenge"]
    # (grant-code-b maps to account b in the stub's token table;
    # reuse the same state so the flow is the seat's own.)
    page = mod.gitlab_grant_handle_callback({"state": q["state"], "code": "grant-code-b"})
    check("a token owned by another account is refused by name",
          "refused" in page and "different Row account" in page or "not the Row Account" in page,
          page[:160].replace("\n", " "))
    check("nothing was stored for the wrong owner", mod.gitlab_auth() is None)
    # Happy path.
    r = mod.gitlab_grant_start()
    q = parse_authorize(r["authorizeUrl"], "grant-code-seat")
    page = mod.gitlab_grant_handle_callback({"state": q["state"], "code": "grant-code-seat"})
    check("the grant binds when the owner is the linked account", "grant held" in page, page[:120].replace("\n", " "))
    auth = mod.gitlab_auth()
    check("the grant is held, as the linked account",
          auth and auth["username"] == "row.operator" and auth["sub"] == "4242")
    mode = stat.S_IMODE(os.stat(mod.GITLAB_AUTH_PATH).st_mode)
    check("the grant file is 0600", mode == 0o600, oct(mode))
    token = auth["access_token"]
    payload = mod.gitlab_status_payload(mod.load_config())
    check("status payload: grant held, shape stands (backupItems an array)",
          payload["grant"]["held"] and isinstance(payload["backupItems"], list)
          and payload["backupBackend"] == "github")
    check("the token appears in no status answer", token not in json.dumps(payload))
    check("the token is not in the config file", token not in open(mod.CONFIG_PATH).read())
    # Scope refusal at authorize (error param) and at the token leg.
    r = mod.gitlab_grant_start()
    q = parse_authorize(r["authorizeUrl"], "grant-code-seat")
    page = mod.gitlab_grant_handle_callback({"state": q["state"], "error": "invalid_scope"})
    check("an authorize-side scope refusal is named, api scope and all",
          "api scope" in page and "did not complete" in page)
    r = mod.gitlab_grant_start()
    q = parse_authorize(r["authorizeUrl"], "grant-code-seat")
    STUB["scope_refusal"] = True
    page = mod.gitlab_grant_handle_callback({"state": q["state"], "code": "grant-code-seat"})
    STUB["scope_refusal"] = False
    check("a token-side scope refusal is named too", "api scope" in page)
    check("the standing grant survived both refusals", mod.gitlab_auth() is not None)

    print("== §2 the choice: the switch gate at the record and the route ==")
    check("default backend reads github (every earlier config)",
          mod.github_settings(mod.load_config())["backup_backend"] == "github")
    mod.save_github_settings({"backup_backend": "gitlab"})
    fresh = mod.load_config()
    check("flip -> stored -> fresh load agree (gitlab)",
          mod.github_settings(fresh)["backup_backend"] == "gitlab"
          and mod.gitlab_status_payload(fresh)["backupBackend"] == "gitlab"
          and mod.github_status_payload(fresh)["backupBackend"] == "gitlab")
    mod.save_github_settings({"backup_backend": "github"})
    check("flip back -> stored -> fresh load agree (github)",
          mod.github_settings(mod.load_config())["backup_backend"] == "github")
    # Route level, on the real Handler.
    bridge_srv, bridge_port = serve(mod.Handler)
    web = Client(bridge_port)
    st, j, _t = web.post("/api/gitlab/settings", {"backup_backend": "gitlab"})
    check("route: gitlab settings door flips the choice",
          st == 200 and j and j.get("backupBackend") == "gitlab", str(j)[:100])
    st, j, _t = web.get("/api/github")
    check("route: the GitHub answer echoes the stored choice", j and j.get("backupBackend") == "gitlab")
    st, j, _t = web.post("/api/gitlab/settings", {"backup_backend": "gitlabx"})
    check("route: a non-road backend is refused by name",
          j and j.get("ok") is False and "did not move" in (j.get("error") or ""), str(j)[:120])
    st, j, _t = web.get("/api/gitlab")
    check("route: the stored choice did not move under the refusal",
          j and j.get("backupBackend") == "gitlab")
    st, j, _t = web.post("/api/github/settings", {"backup_backend": "github"})
    check("route: the GitHub settings door flips it back",
          j and j.get("backupBackend") == "github")
    web.post("/api/gitlab/settings", {"backup_backend": "gitlab"})
    web.post("/api/github/settings", {"backup_backend": "github"})
    st, j, _t = web.get("/api/github")
    check("route: a fast double-flip settles on the last press",
          j and j.get("backupBackend") == "github")

    print("== §3 write -> restore, byte for byte ==")
    with open(mod.SOUL_PATH, "w") as f:
        f.write(SOUL)
    with open(mod.MEMORY_PATH, "w") as f:
        f.write(MEM)
    os.makedirs(mod.CHIPS_DIR, exist_ok=True)
    with open(mod.CHIP_INSTALLS_PATH, "w") as f:
        json.dump([{"name": "BenchChip", "local_file": "benchchip.png"}], f)
    with open(os.path.join(mod.CHIPS_DIR, "benchchip.png"), "wb") as f:
        f.write(CHIP_BYTES)
    os.makedirs(mod.VAULT_DIR, exist_ok=True)
    with open(os.path.join(mod.VAULT_DIR, "note.md"), "w") as f:
        f.write(VAULT_NOTE)
    cfg = mod.load_config()
    collected, manifest = mod.github_collect_backup(cfg, {"operatorName": "Bench Op", "theme": "dark"})
    check("collect holds the seeded essentials",
          collected["soul.md"] == SOUL.encode() and collected["vault/note.md"] == VAULT_NOTE.encode()
          and collected["chips/benchchip.png"] == CHIP_BYTES)
    r = mod.gitlab_run_backup(cfg, {"operatorName": "Bench Op", "theme": "dark"})
    check("the GitLab backup runs", r.get("ok"), str(r)[:160])
    proj = STUB["projects"][STUB["next_id"] - 1]
    repo_files = proj["files"]
    check("the repo holds every collected file, byte-equal",
          all(repo_files.get(p) == b for p, b in collected.items()),
          "%d files" % len(repo_files))
    man = json.loads(repo_files["navi-backup.json"].decode())
    check("the repo manifest validates as navi-backup/1",
          man.get("format") == "navi-backup/1" and man.get("fileCount") == manifest["fileCount"])
    check("the grant token rides no backup file",
          all(token.encode() not in b for b in repo_files.values()))
    rec = mod.gitlab_settings(mod.load_config())
    check("the run record landed in the GitLab block",
          rec["last_backup_at"] and "essentials written to" in rec["last_backup_result"]
          and "row.operator/navi-backup" in rec["last_backup_result"], rec["last_backup_result"][:110])
    check("the GitHub block's backup record is untouched by the GitLab run",
          mod.github_settings(mod.load_config())["last_backup_at"] is None)
    # Mutate the seat, then restore.
    with open(mod.SOUL_PATH, "w") as f:
        f.write("MUTATED SOUL\n")
    with open(mod.MEMORY_PATH, "w") as f:
        f.write("MUTATED MEMORY\n")
    os.remove(os.path.join(mod.VAULT_DIR, "note.md"))
    fetched, err = mod.gitlab_fetch_backup(mod.load_config())
    check("fetch answers the backup, no error", err is None and fetched is not None, str(err))
    check("the fetched set is byte-equal to what was written",
          all(fetched["files"].get(p) == b for p, b in collected.items()))
    changes, _items = mod.github_import_changes(mod.load_config(), fetched, {"operatorName": "Bench Op", "theme": "dark"})
    by_item = {c["item"]: c for c in changes}
    check("preview names the drift (soul + memory would change)",
          by_item["soul"]["willChange"] and by_item["memory"]["willChange"])
    applied = mod.github_apply_import(mod.load_config(), fetched, record=mod.save_gitlab_settings)
    check("apply reports the restore", applied.get("ok") and "Imported the backup" in applied.get("result", ""),
          applied.get("result", "")[:110])
    check("Soul restored byte-for-byte", open(mod.SOUL_PATH, "rb").read() == SOUL.encode())
    check("Memory restored byte-for-byte", open(mod.MEMORY_PATH, "rb").read() == MEM.encode())
    check("the Vault note restored byte-for-byte",
          open(os.path.join(mod.VAULT_DIR, "note.md"), "rb").read() == VAULT_NOTE.encode())
    grec = mod.gitlab_settings(mod.load_config())
    check("the import record landed in the GitLab block",
          grec["last_import_at"] and "Imported the backup" in grec["last_import_result"])
    check("the GitHub block's import record is untouched (the record= seam)",
          mod.github_settings(mod.load_config())["last_import_at"] is None)
    # Tampered manifest.
    good_manifest = repo_files["navi-backup.json"]
    repo_files["navi-backup.json"] = b'{"format": "navi-backup/2"}'
    fetched2, err2 = mod.gitlab_fetch_backup(mod.load_config())
    check("a tampered manifest is refused by name",
          fetched2 is None and err2 and "navi-backup/1" in err2, str(err2))
    repo_files["navi-backup.json"] = good_manifest

    print("== §4 the tombstone leg, on this road ==")
    state = mod._sync_state_load()
    state["tombstones"] = {"vault": {"note.md": 1899999999}}
    with open(mod.SYNC_STATE_PATH, "w") as f:
        json.dump(state, f)
    r = mod.gitlab_run_backup(mod.load_config(), None)
    check("the rerun runs", r.get("ok"), str(r)[:120])
    check("the tombstoned vault path left the repo in the same run",
          "vault/note.md" not in proj["files"] and proj["files"].get("soul.md") == SOUL.encode())
    check("the result names the removal", "tombstoned" in r.get("result", ""), r.get("result", "")[:140])

    print("== §5 the scheduler's truth table ==")
    mod.save_gitlab_settings({"last_backup_at": None})
    check("due: grant held, never ran -> due", mod.gitlab_backup_due(mod.load_config()) is True)
    mod.save_gitlab_settings({"last_backup_at": mod._now_iso()})
    check("due: ran just now -> not due", mod.gitlab_backup_due(mod.load_config()) is False)
    mod.save_gitlab_settings({"last_backup_at": "2020-01-01T00:00:00"})
    check("due: ran long ago -> due", mod.gitlab_backup_due(mod.load_config()) is True)
    saved_auth = open(mod.GITLAB_AUTH_PATH).read()
    os.remove(mod.GITLAB_AUTH_PATH)
    check("due: no grant -> never due", mod.gitlab_backup_due(mod.load_config()) is False)
    with open(mod.GITLAB_AUTH_PATH, "w") as f:
        f.write(saved_auth)
    os.chmod(mod.GITLAB_AUTH_PATH, 0o600)

    print("== §6 renewal: one refresh, one retry, no loop ==")
    stale = {"access_token": "gl-access-stale", "refresh_token": "gl-refresh-seed",
             "expires_at": 1, "username": "row.operator", "sub": "4242",
             "grantedAt": "2026-12-11T00:00:00"}
    STUB["refresh"]["gl-refresh-seed"] = "a"
    with open(mod.GITLAB_AUTH_PATH, "w") as f:
        json.dump(stale, f)
    os.chmod(mod.GITLAB_AUTH_PATH, 0o600)
    before = len([p for p in STUB["token_posts"] if p.get("grant_type") == "refresh_token"])
    st, user = mod.gitlab_api("GET", "/user")
    after = len([p for p in STUB["token_posts"] if p.get("grant_type") == "refresh_token"])
    check("an expired grant is renewed and the call lands",
          st == 200 and user.get("username") == "row.operator", "%s %s" % (st, str(user)[:60]))
    check("exactly one renewal was attempted", after - before == 1, "%d -> %d" % (before, after))
    check("the stored grant now holds the fresh token",
          mod.gitlab_auth()["access_token"] != "gl-access-stale")
    dead = dict(stale)
    dead["refresh_token"] = "gl-refresh-dead"
    with open(mod.GITLAB_AUTH_PATH, "w") as f:
        json.dump(dead, f)
    before = len([p for p in STUB["token_posts"] if p.get("grant_type") == "refresh_token"])
    st, _resp = mod.gitlab_api("GET", "/user")
    after = len([p for p in STUB["token_posts"] if p.get("grant_type") == "refresh_token"])
    check("a dead refresh is a refusal, not a loop (401, one attempt)",
          st == 401 and after - before == 1, "HTTP %s, attempts %d" % (st, after - before))
    # Restore the good grant for the door sections.
    r = mod.gitlab_grant_start()
    q = parse_authorize(r["authorizeUrl"], "grant-code-seat")
    mod.gitlab_grant_handle_callback({"state": q["state"], "code": "grant-code-seat"})
    check("grant re-held for the door sections", mod.gitlab_auth() is not None)

    print("== §7 the door seam ==")
    check("gitlab stands in the namespace's surface set",
          "gitlab" in mod.GATEWAY_UI_SURFACES)
    # Door sign-in for account A, the real flow over HTTP.
    def door_signin(client, code):
        st, _j, _t, hdrs = client.get_full("/gateway/signin")
        url = (hdrs.get("location") or [""])[0]
        q = parse_authorize(url, code)
        return client.get("/gateway/callback?code=%s&state=%s" % (code, q["state"]))
    ca = Client(bridge_port)
    st, _j, _t = door_signin(ca, "door-code-a")
    check("door sign-in mints a session (302)", st == 302, "HTTP %s" % st)
    st, j, _t = ca.get("/api/gateway/ui/gitlab")
    check("the namespace serves the space's GitLab state in the real shape",
          st == 200 and j and isinstance(j.get("backupItems"), list)
          and j.get("doorSpace") is True and j.get("grant", {}).get("held") is False,
          str(j)[:140])
    st, j, _t = ca.get("/api/gateway/ui/github")
    check("the github surface at the door runs through Apex in its real shape (v0.11.7e) — this bench's door account is the seat-linked operator, so the seat's own payload serves; no refusal text",
          st == 200 and j and j.get("ok") is True
          and isinstance(j.get("backupItems"), list)
          and "identities" in j
          and "home instance" not in str(j),
          str(j)[:120])
    st, j, _t = ca.post("/api/gateway/ui/gitlab/backup", {})
    check("a door backup with no grant is refused by name",
          j and j.get("ok") is False and "grant" in (j.get("error") or ""), str(j)[:120])
    st, j, _t = ca.post("/api/gateway/ui/gitlab/grant/start", {})
    check("the door grant starts", j and j.get("ok") and j.get("authorizeUrl"), str(j)[:100])
    q = parse_authorize(j["authorizeUrl"], "grant-code-a")
    st, _j, text = ca.get("/gateway/callback?code=grant-code-a&state=%s" % q["state"])
    check("the door grant callback holds the grant (and mints no session)",
          "Backup grant held" in text, text[:120].replace("\n", " "))
    st, j, _t = ca.get("/api/gateway/ui/gitlab")
    check("the space payload now shows the grant held, as account A",
          j and j["grant"]["held"] and j["grant"]["username"] == "row.operator")
    # Seed the space's persona, then back the space up.
    sub_a = ACCOUNTS["a"]["sub"]
    mod.gateway_space_ensure({"sub": sub_a, "username": "row.operator", "name": "", "email": ""})
    mod.gateway_ui_persona_save(sub_a, soul="Door soul — A.", memory="Door memory — A.")
    st, j, _t = ca.post("/api/gateway/ui/gitlab/backup", {})
    check("the door backup runs", j and j.get("ok"), str(j)[:140])
    door_paths = sorted(p for p in proj["files"] if p.startswith("door/"))
    check("the door payload rides door/ in the same repo, manifest first among them",
          "door/navi-backup.json" in door_paths and "door/soul.md" in door_paths
          and proj["files"]["door/soul.md"] == "Door soul — A.".encode(), ", ".join(door_paths))
    dman = json.loads(proj["files"]["door/navi-backup.json"].decode())
    check("the door manifest is navi-backup/1 with its origin named",
          dman.get("format") == "navi-backup/1" and dman.get("origin") == "gateway-space")
    # The seat fetch is blind to door/, the door fetch blind to the seat's set.
    fetched3, err3 = mod.gitlab_fetch_backup(mod.load_config())
    check("the seat fetch ignores every door/ file",
          err3 is None and fetched3 and not any(p.startswith("door/") for p in fetched3["files"]))
    dfetched, derr = mod.gateway_gitlab_fetch_backup(sub_a)
    check("the door fetch reads only door/ files",
          derr is None and dfetched and all(p.startswith("door/") for p in dfetched["files"]))
    # Mutate the space, preview, restore.
    mod.gateway_ui_persona_save(sub_a, soul="MUTATED DOOR SOUL", memory="MUTATED DOOR MEMORY")
    st, j, _t = ca.post("/api/gateway/ui/gitlab/import/preview", {})
    dchanges = {c["item"]: c for c in (j or {}).get("changes") or []}
    check("the door preview names the drift",
          j and j.get("ok") and dchanges.get("soul", {}).get("willChange"), str(j)[:140])
    st, j, _t = ca.post("/api/gateway/ui/gitlab/import/apply", {})
    per = mod.gateway_ui_persona_load(sub_a)
    check("the door restore brings the space back whole",
          j and j.get("ok") and per["soul"] == "Door soul — A." and per["memory"] == "Door memory — A.",
          str(j)[:120])
    # Account B: a different space, none of A's road.
    cb = Client(bridge_port)
    st, _j, _t = door_signin(cb, "door-code-b")
    check("door sign-in for account B (302)", st == 302, "HTTP %s" % st)
    st, j, _t = cb.get("/api/gateway/ui/gitlab")
    check("B's space shows no grant (A's grant is not B's)",
          j and j.get("grant", {}).get("held") is False)
    st, j, _t = cb.post("/api/gateway/ui/gitlab/backup", {})
    check("B's backup is refused by name (no grant in B's space)",
          j and j.get("ok") is False and "grant" in (j.get("error") or ""))
    sub_b = ACCOUNTS["b"]["sub"]
    check("B's space holds no auth file and no backup record",
          mod.gateway_gitlab_auth(sub_b) is None
          and mod.gateway_backup_load(sub_b)["last_backup_at"] is None)
    st, j, _t = cb.post("/api/gateway/ui/gitlab/import/preview", {})
    check("B's import is refused by name (nothing of A's is readable)",
          j and j.get("ok") is False)

    print("== §8 frontend source guards ==")
    root = os.path.dirname(src)
    sa = open(os.path.join(root, "app", "js", "settings-accounts.js")).read()
    ac = open(os.path.join(root, "app", "js", "accounts.js")).read()
    wi = open(os.path.join(root, "app", "js", "wire.js")).read()
    rn = open(os.path.join(root, "app", "js", "render.js")).read()
    for el in ("gh-backend-github", "gh-backend-gitlab", "gl-grant-start",
               "gl-grant-revoke", "gl-retry-state"):
        check("settings builder carries #%s and wire.js binds it" % el,
              el in sa and ('"%s"' % el) in wi)
    check("actions route by the active backend",
          '"/api/gitlab/backup"' in ac and '"/api/gitlab/import/preview"' in ac
          and '"/api/gitlab/import/apply"' in ac and "ghActiveBackend" in ac)
    check("the GitLab state load carries the shape guard",
          "Array.isArray(j.backupItems)" in ac.split("fetchGitlab")[1].split("function glRetryState")[0])
    check("render kicks the GitLab load under the latch", "fetchGitlab(true)" in rn)
    check("the grant card and backend selector render from gitlabState",
          "gitlabGrantCardHtml" in sa and "ghBackendState" in sa)

    print()
    failed = [l for l, ok in RESULTS if not ok]
    print("gitlab_backups_bench: %d/%d" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILED:")
        for l in failed:
            print("  - " + l)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
