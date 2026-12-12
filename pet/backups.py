"""backups — per-account backup grants, both roads.

The v0.11.6e machinery, promoted to what it always wanted to be
(design §4.4): each account holds its OWN grants — a GitLab grant
against its own namespace (the house road: OAuth + PKCE on the
house app, `api` scope, owner-verified, tokens only in the
account's 0600 grant file) and a GitHub credential of its own
(device flow; the token likewise owner-only, never in a payload).

One payload, both roads: the account's ready-to-fly essentials
under the navi-backup/1 manifest discipline — the manifest is the
index, carries a sha256 per file, and a restore validates against
it before it touches a byte: a tampered manifest is refused BY
NAME. Preview names the drift; apply restores. The backend flip
(GitHub ⇄ GitLab) is a crown toggle under the switch gate — the
settings route validates the road by name and the stored choice
does not move on a refusal (the caller enforces; see httpd).
"""

import base64
import json
import os
import time
import urllib.parse
import urllib.request

from . import store

FORMAT = "navi-backup/1"
REPO = "navi-backup"

# The payload's path allowlist — a restore accepts only these
# shapes, and refuses anything else by name (the seat's
# known-paths discipline, 27534).
ALLOWED_PREFIXES = ("soul.md", "memory.md", "operator-memory.md",
                    "persona.json", "settings.json", "voice.json",
                    "chats/", "vault/", "rag-packs/")


def _allowed(path):
    if path == "navi-backup.json":
        return True
    return any(path == p or path.startswith(p) for p in ALLOWED_PREFIXES)


class BackupError(Exception):
    pass


# ----------------------------------------------------------------
# payload

def collect(account):
    """The account's essentials as {path: bytes} + the manifest."""
    settings = account.settings()
    items = (settings.get("backup") or {}).get("items") or []
    per = account.persona()
    files = {}
    if "soul" in items:
        files["soul.md"] = (per.get("soul") or "").encode()
    if "memory" in items:
        files["memory.md"] = (per.get("memory") or "").encode()
        files["operator-memory.md"] = (per.get("operatorMemory") or "").encode()
        files["persona.json"] = json.dumps(
            {"shards": per.get("shards") or {},
             "active": per.get("active")}, indent=2).encode()
    if "settings" in items:
        clean = {k: v for k, v in settings.items() if k != "backup"}
        files["settings.json"] = json.dumps(clean, indent=2).encode()
        files["voice.json"] = json.dumps(
            settings.get("voice") or {}, indent=2).encode()
    if "chats" in items:
        chats = store.read_json(account.dir("chats", "chats.json"),
                                {"chats": []})
        files["chats/chats.json"] = json.dumps(chats, indent=2).encode()
    if "vault" in items:
        vdir = account.dir("vault")
        for base, _dirs, names in os.walk(vdir):
            for name in sorted(names):
                fpath = os.path.join(base, name)
                rel = os.path.relpath(fpath, vdir).replace(os.sep, "/")
                data = store.read_bytes(fpath)
                if data is not None:
                    files["vault/" + rel] = data
    if "rag" in items:
        rdir = account.dir("rag", "packs")
        if os.path.isdir(rdir):
            for name in sorted(os.listdir(rdir)):
                data = store.read_bytes(os.path.join(rdir, name))
                if data is not None:
                    files["rag-packs/" + name] = data
    manifest = {
        "format": FORMAT,
        "app": "PET",
        "origin": "pet",
        "backedUpAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "items": items,
        "fileCount": len(files),
        "files": {p: {"sha256": store.sha256_hex(b), "size": len(b)}
                  for p, b in sorted(files.items())},
    }
    out = {"navi-backup.json": json.dumps(manifest, indent=2).encode()}
    out.update(files)
    return out, manifest


def validate_manifest(files):
    """(manifest, why) — the restore gate. The manifest must be
    present, of the format, and every file it names must be
    present and hash-true; every file present must be named and
    on the allowlist. Anything else is refused by name."""
    raw = files.get("navi-backup.json")
    if raw is None:
        return None, "the repo holds no navi-backup.json manifest"
    try:
        manifest = json.loads(raw.decode("utf-8", "replace"))
    except Exception:
        return None, "the manifest is not readable JSON"
    if not isinstance(manifest, dict) or manifest.get("format") != FORMAT:
        return None, "the manifest is not a navi-backup/1 backup"
    named = manifest.get("files")
    if not isinstance(named, dict):
        return None, "the manifest names no files"
    for path in files:
        if path == "navi-backup.json":
            continue
        if not _allowed(path):
            return None, "the backup carries a path PET will not restore: " + path
        if path not in named:
            return None, "the backup carries a file its manifest does not name: " + path
    for path, meta in named.items():
        if not _allowed(path):
            return None, "the manifest names a path PET will not restore: " + path
        data = files.get(path)
        if data is None:
            return None, "the manifest names a file the backup does not hold: " + path
        if not isinstance(meta, dict) \
                or meta.get("sha256") != store.sha256_hex(data):
            return None, "the manifest's hash does not match the file: " + path
    return manifest, ""


def preview(account, files):
    """Drift, per file: new / changed / same — writes nothing."""
    manifest, why = validate_manifest(files)
    if manifest is None:
        return None, why
    current, _ = collect(account)
    drift = []
    for path in sorted(manifest["files"]):
        if path not in current:
            state = "new"
        elif store.sha256_hex(current[path]) != manifest["files"][path]["sha256"]:
            state = "changed"
        else:
            state = "same"
        drift.append({"path": path, "state": state})
    return drift, ""


def apply(account, files):
    """Restore a validated backup into the account's root.
    Chats converge newest-wins per chat (the seat's discipline);
    everything else restores byte-for-byte."""
    manifest, why = validate_manifest(files)
    if manifest is None:
        return None, why
    restored = []
    per = account.persona()
    dirty_persona = False
    for path in sorted(manifest["files"]):
        data = files[path]
        if path == "soul.md":
            per["soul"] = data.decode("utf-8", "replace")
            dirty_persona = True
        elif path == "memory.md":
            per["memory"] = data.decode("utf-8", "replace")
            dirty_persona = True
        elif path == "operator-memory.md":
            per["operatorMemory"] = data.decode("utf-8", "replace")
            dirty_persona = True
        elif path == "persona.json":
            try:
                doc = json.loads(data.decode("utf-8", "replace"))
                if isinstance(doc, dict):
                    per["shards"] = doc.get("shards") or {}
                    per["active"] = doc.get("active")
                    dirty_persona = True
            except Exception:
                return None, "the backup's persona.json is not readable"
        elif path == "settings.json":
            try:
                doc = json.loads(data.decode("utf-8", "replace"))
            except Exception:
                return None, "the backup's settings.json is not readable"
            if isinstance(doc, dict):
                cur = account.settings()
                for k, v in doc.items():
                    if k != "backup":
                        cur[k] = v
                account.save_settings(cur)
        elif path == "voice.json":
            try:
                doc = json.loads(data.decode("utf-8", "replace"))
            except Exception:
                doc = None
            if isinstance(doc, dict):
                cur = account.settings()
                cur["voice"] = doc
                account.save_settings(cur)
        elif path == "chats/chats.json":
            try:
                incoming = json.loads(data.decode("utf-8", "replace"))
            except Exception:
                return None, "the backup's chats are not readable"
            current = store.read_json(account.dir("chats", "chats.json"),
                                      {"chats": []})
            by_id = {c["id"]: c for c in current.get("chats") or []}
            for c in (incoming.get("chats") or []):
                old = by_id.get(c.get("id"))
                if old is None or (c.get("updated") or 0) >= (old.get("updated") or 0):
                    by_id[c["id"]] = c
            store.write_json(account.dir("chats", "chats.json"),
                             {"chats": list(by_id.values())})
        elif path.startswith("vault/"):
            rel = path[len("vault/"):]
            store.write_bytes(account.dir("vault", *rel.split("/")), data)
        elif path.startswith("rag-packs/"):
            rel = path[len("rag-packs/"):]
            store.write_bytes(account.dir("rag", "packs", rel), data)
        restored.append(path)
    if dirty_persona:
        account.save_persona(per)
    account.log_event("backup import applied (%d files)" % len(restored))
    return restored, ""


# ----------------------------------------------------------------
# roads

def _api(method, url, token=None, body=None, timeout=30, raw=False):
    data = None
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers,
                                 method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = resp.read()
            return resp.status, (payload if raw else
                                 json.loads(payload.decode("utf-8", "replace")
                                            or "{}"))
    except urllib.error.HTTPError as e:
        payload = e.read()
        if raw:
            return e.code, payload
        try:
            return e.code, json.loads(payload.decode("utf-8", "replace")
                                      or "{}")
        except Exception:
            return e.code, {}


class GitLabRoad:
    name = "gitlab"

    def __init__(self, cfg, oidc):
        self.cfg = cfg
        self.oidc = oidc

    def base(self):
        return str(self.cfg.get("issuer") or "").rstrip("/") + "/api/v4"

    def token(self, account, force_refresh=False):
        grant = account.load_grant("gitlab")
        if not grant:
            return None, "no GitLab backup grant — connect the road first"
        if force_refresh or float(grant.get("expires_at") or 0) < time.time() + 60:
            renewed, why = self.oidc.refresh_grant(account, grant)
            if renewed is None:
                return None, "the grant could not be renewed: " + why
            account.save_grant("gitlab", renewed)
            grant = renewed
        return grant.get("access_token"), ""

    def whoami(self, token):
        status, doc = _api("GET", self.base() + "/user", token=token)
        if status != 200 or not isinstance(doc, dict):
            return None
        return doc

    def ensure_project(self, account, token):
        grant = account.load_grant("gitlab") or {}
        if grant.get("project_id"):
            return grant["project_id"], ""
        me = self.whoami(token)
        if not me:
            return None, "the house GitLab would not name the grant's owner"
        if str(me.get("id")) != str(account.sub):
            return None, ("the grant belongs to %s, not to this account — "
                          "refused by name" % (me.get("username") or "another account"))
        username = me.get("username") or account.username
        repo = (account.settings().get("backup") or {}).get("repo") or REPO
        enc = urllib.parse.quote("%s/%s" % (username, repo), safe="")
        status, doc = _api("GET", self.base() + "/projects/" + enc, token=token)
        if status == 200 and isinstance(doc, dict) and doc.get("id"):
            pid = doc["id"]
        else:
            status, doc = _api("POST", self.base() + "/projects", token=token,
                               body={"name": repo, "path": repo,
                                     "visibility": "private"})
            if status not in (200, 201) or not isinstance(doc, dict) \
                    or not doc.get("id"):
                return None, "the house GitLab refused the backup project"
            pid = doc["id"]
        grant["project_id"] = pid
        account.save_grant("gitlab", grant)
        return pid, ""

    def push(self, account, files):
        token, why = self.token(account)
        if not token:
            return None, why
        pid, why = self.ensure_project(account, token)
        if not pid:
            return None, why
        for path, data in sorted(files.items()):
            enc = urllib.parse.quote(path, safe="")
            url = "%s/projects/%s/repository/files/%s" % (self.base(), pid, enc)
            body = {"branch": "main", "content": base64.b64encode(data).decode(),
                    "encoding": "base64",
                    "commit_message": "PET backup %s" % path}
            status, _doc = _api("POST", url, token=token, body=body)
            if status == 400:  # exists -> update
                status, _doc = _api("PUT", url, token=token, body=body)
            if status not in (200, 201):
                if status == 401:
                    token, why = self.token(account, force_refresh=True)
                    if not token:
                        return None, why
                    status, _doc = _api("PUT", url, token=token, body=body)
                    if status in (200, 201):
                        continue
                return None, "the house GitLab refused the file: " + path
        return {"repo": REPO, "files": len(files)}, ""

    def fetch(self, account):
        token, why = self.token(account)
        if not token:
            return None, why
        pid, why = self.ensure_project(account, token)
        if not pid:
            return None, why
        files = {}
        page = 1
        while True:
            url = ("%s/projects/%s/repository/tree?recursive=true"
                   "&per_page=100&page=%d" % (self.base(), pid, page))
            status, doc = _api("GET", url, token=token)
            if status != 200 or not isinstance(doc, list):
                return None, "the backup repo's tree could not be read"
            for entry in doc:
                if entry.get("type") != "blob":
                    continue
                path = entry["path"]
                if not _allowed(path):
                    continue
                enc = urllib.parse.quote(path, safe="")
                furl = ("%s/projects/%s/repository/files/%s/raw?ref=main"
                        % (self.base(), pid, enc))
                fstatus, raw = _api("GET", furl, token=token, raw=True)
                if fstatus != 200:
                    return None, "the backup file could not be read: " + path
                files[path] = raw
            if len(doc) < 100:
                break
            page += 1
        return files, ""


class GitHubRoad:
    name = "github"

    def __init__(self, cfg):
        self.cfg = cfg

    def client_id(self):
        return str(self.cfg.get("github_client_id") or "")

    def device_start(self):
        cid = self.client_id()
        if not cid:
            return None, ("no GitHub OAuth app is configured for PET — "
                          "the road cannot start")
        status, doc = _api("POST", "https://github.com/login/device/code",
                           body={"client_id": cid, "scope": "repo"})
        if status != 200 or not isinstance(doc, dict) \
                or not doc.get("device_code"):
            return None, "GitHub refused the device flow"
        return {"deviceCode": doc["device_code"],
                "userCode": doc.get("user_code"),
                "verificationUrl": doc.get("verification_uri")
                or "https://github.com/login/device",
                "interval": doc.get("interval") or 5,
                "expiresAt": time.time() + float(doc.get("expires_in") or 900)}, ""

    def device_poll(self, account, device_code):
        cid = self.client_id()
        status, doc = _api(
            "POST", "https://github.com/login/oauth/access_token",
            body={"client_id": cid, "device_code": device_code,
                  "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
        if isinstance(doc, dict) and doc.get("access_token"):
            account.save_grant("github", {
                "access_token": doc["access_token"],
                "scope": doc.get("scope") or "repo", "at": time.time()})
            return {"connected": True}, ""
        error = (doc or {}).get("error") if isinstance(doc, dict) else ""
        if error == "authorization_pending":
            return {"connected": False, "pending": True}, ""
        if error == "slow_down":
            return {"connected": False, "pending": True, "slowDown": True}, ""
        return None, "GitHub refused the sign-in: %s" % (error or status)

    def token(self, account):
        grant = account.load_grant("github")
        if not grant or not grant.get("access_token"):
            return None, "no GitHub credential — connect the road first"
        return grant["access_token"], ""

    def ensure_repo(self, account, token):
        status, me = _api("GET", "https://api.github.com/user", token=token)
        if status != 200 or not isinstance(me, dict) or not me.get("login"):
            return None, "", "GitHub would not name the credential's owner"
        login = me["login"]
        repo = (account.settings().get("backup") or {}).get("repo") or REPO
        status, doc = _api("GET", "https://api.github.com/repos/%s/%s"
                           % (login, repo), token=token)
        if status == 200:
            return login, repo, ""
        status, doc = _api("POST", "https://api.github.com/user/repos",
                           token=token,
                           body={"name": repo, "private": True,
                                 "description": "Navi backup (PET)"})
        if status not in (200, 201):
            return None, "", "GitHub refused the backup repo"
        return login, repo, ""

    def push(self, account, files):
        token, why = self.token(account)
        if not token:
            return None, why
        login, repo, why = self.ensure_repo(account, token)
        if not login:
            return None, why
        for path, data in sorted(files.items()):
            url = "https://api.github.com/repos/%s/%s/contents/%s" % (
                login, repo, urllib.parse.quote(path, safe="/"))
            body = {"message": "PET backup %s" % path,
                    "content": base64.b64encode(data).decode()}
            status, doc = _api("GET", url + "?ref=main", token=token)
            if status == 200 and isinstance(doc, dict) and doc.get("sha"):
                body["sha"] = doc["sha"]
            status, _doc = _api("PUT", url, token=token, body=body)
            if status not in (200, 201):
                return None, "GitHub refused the file: " + path
        return {"repo": "%s/%s" % (login, repo), "files": len(files)}, ""

    def fetch(self, account):
        token, why = self.token(account)
        if not token:
            return None, why
        login, repo, why = self.ensure_repo(account, token)
        if not login:
            return None, why
        files = {}
        url = ("https://api.github.com/repos/%s/%s/git/trees/main?recursive=1"
               % (login, repo))
        status, doc = _api("GET", url, token=token)
        if status != 200 or not isinstance(doc, dict):
            return None, "the backup repo's tree could not be read"
        for entry in doc.get("tree") or []:
            if entry.get("type") != "blob":
                continue
            path = entry["path"]
            if not _allowed(path):
                continue
            burl = "https://api.github.com/repos/%s/%s/git/blobs/%s" % (
                login, repo, entry["sha"])
            bstatus, blob = _api("GET", burl, token=token)
            if bstatus != 200 or not isinstance(blob, dict):
                return None, "the backup file could not be read: " + path
            try:
                files[path] = base64.b64decode(blob.get("content") or "")
            except Exception:
                return None, "the backup file was not readable base64: " + path
        return files, ""


class BackupService:
    def __init__(self, cfg, oidc):
        self.cfg = cfg
        self.gitlab = GitLabRoad(cfg, oidc)
        self.github = GitHubRoad(cfg)
        self.roads = {"gitlab": self.gitlab, "github": self.github}

    def state(self, account):
        settings = account.settings()
        block = settings.get("backup") or {}
        records = store.read_json(account.dir("backups", "state.json"), {})
        gl = account.load_grant("gitlab")
        gh = account.load_grant("github")
        return {
            "backend": block.get("backend") or "gitlab",
            "items": block.get("items") or [],
            "repo": block.get("repo") or REPO,
            "github": {"connected": bool(gh),
                       "last": records.get("github")},
            "gitlab": {"grant": bool(gl),
                       "owner": (gl or {}).get("owner_sub") == account.sub
                       if gl else False,
                       "last": records.get("gitlab")},
        }

    def _record(self, account, road, kind, detail):
        records = store.read_json(account.dir("backups", "state.json"), {})
        if not isinstance(records, dict):
            records = {}
        records[road] = {"kind": kind, "at": time.time(), "detail": detail}
        store.write_json(account.dir("backups", "state.json"), records)

    def run(self, account):
        backend = (account.settings().get("backup") or {}).get("backend") \
            or "gitlab"
        road = self.roads.get(backend)
        if road is None:
            return None, "unknown backup road: %s" % backend
        files, _manifest = collect(account)
        result, why = road.push(account, files)
        if result is None:
            return None, why
        self._record(account, backend, "backup", result)
        account.log_event("backup run on %s (%d files)"
                          % (backend, result.get("files", 0)))
        return {"road": backend, **result}, ""

    def fetch(self, account):
        backend = (account.settings().get("backup") or {}).get("backend") \
            or "gitlab"
        road = self.roads.get(backend)
        if road is None:
            return None, "unknown backup road: %s" % backend
        return road.fetch(account)
