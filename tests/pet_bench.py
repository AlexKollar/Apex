#!/usr/bin/env python3
"""pet_bench — the PET system's own bench (design §9).

Scratch config root, stub engine / voice serve / mothership /
GitLab / GitHub. Proves, in order:

  1. no-gate account creation + byte-level isolation between
     accounts (one account's writes never touch another's tree)
  2. MEMORY OUT OF THE GATE: a [[remember: …]] fact lands in the
     account's Memory, survives a session boundary (new session,
     new composer), and is USED — the next turn's system prompt
     carries it and the greeting knows the account by its own name
  3. the theme switch gate: a refused flip names itself and the
     stored theme does not move; flip + stored + re-read agree
  4. persona shard activation refused by name, stored unmoved
  5. backup round-trip on BOTH roads against stub servers —
     byte-equal restore; a tampered manifest refused by name;
     a GitLab owner mismatch refused before a byte moves
  6. outbox receipts: a replayed clientId returns the kept
     receipt and the write lands exactly once
  7. voice: the trained road speaks when the serve is up; when it
     is down the answer names the Kokoro fallback and carries no
     counterfeit audio
  8. house Wire tabs normalize the mothership's gateway payloads
  9. the retired refusal text appears in no answer anywhere
  10. the shell layout contract (field-fix rounds, 2026-12-11)
  11. chat commands (/clear, turns only), chat-manager delete,
      Wire item cards with clean CVE composition, the in-app
      reader over the seat's extraction doors (Workstreams A–C)
  12. the Nocturne Row view as Apex stands it: two tabs
      (Dispatches / Podcast), dispatches in the reader, Row's Own
      as its own view, the podcast's one-player law (Workstream D)
"""

import hashlib
import json
import os
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                ".."))
from pet import backups as backups_mod, store  # noqa: E402
from pet.config import PetConfig  # noqa: E402
from pet.httpd import Router, _outbox_appliers  # noqa: E402

PASS = []
FAIL = []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    print(("  ok  " if cond else " FAIL ") + name
          + ((" — " + str(detail)[:140]) if (detail and not cond) else ""))


RETIRED = "not available at the door"
ANSWERS = []


def note_answer(payload):
    ANSWERS.append(json.dumps(payload, default=str))


class FakeHandler:
    def __init__(self, cookie=""):
        self.headers = {"Cookie": cookie, "User-Agent": "pet-bench"}


def call(router, method, path, cookie="", body=None, query=None):
    status, payload = router.dispatch(
        FakeHandler(cookie), method, path, query or {}, body or {})
    if isinstance(payload, dict):
        note_answer(payload)
    return status, payload


# ------------------------------------------------------------------
# stub GitLab + GitHub (one server, path-routed)
# ------------------------------------------------------------------
class StubState:
    def __init__(self):
        self.gl_projects = {}      # id -> {"path":..., "files": {path: bytes}}
        self.gl_next = 500
        self.gh_repos = {}         # name -> {path: bytes}
        self.gh_user = {"login": "benchrow", "id": 4242}


STUB = StubState()


class StubHandler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, code, doc):
        data = json.dumps(doc).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    def do_GET(self):
        p = self.path
        if p.startswith("/gl/api/v4/user"):
            return self._json(200, {"id": 777, "username": "bobrow"})
        if p.startswith("/gl/api/v4/projects?"):
            search = urllib.parse.parse_qs(
                urllib.parse.urlparse(p).query).get("search", [""])[0]
            out = [{"id": pid, "path_with_namespace": pr["path"]}
                   for pid, pr in STUB.gl_projects.items()
                   if search in pr["path"]]
            return self._json(200, out)
        if "/repository/tree" in p:
            pid = int(p.split("/projects/")[1].split("/")[0])
            pr = STUB.gl_projects.get(pid)
            if not pr:
                return self._json(404, {"message": "404 Not found"})
            return self._json(200, [{"path": k, "type": "blob"}
                                    for k in sorted(pr["files"])])
        if p.startswith("/gl/api/v4/projects/") and "/repository/" not in p:
            return self._json(404, {"message": "404 Project Not Found"})
        if "/repository/files/" in p:
            pid = int(p.split("/projects/")[1].split("/")[0])
            pr = STUB.gl_projects.get(pid)
            enc = p.split("/repository/files/")[1].split("?")[0]
            if enc.endswith("/raw"):
                enc = enc[:-len("/raw")]
            path = urllib.parse.unquote(enc)
            if pr and path in pr["files"]:
                data = pr["files"][path]
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            return self._json(404, {"message": "404 Not found"})
        if p.startswith("/gh/user"):
            return self._json(200, STUB.gh_user)
        if p == "/gh/repos/benchrow/navi-backup":
            if "navi-backup" in STUB.gh_repos:
                return self._json(200, {"name": "navi-backup"})
            return self._json(404, {"message": "Not Found"})
        if p.startswith("/gh/repos/benchrow/navi-backup/git/trees/"):
            repo = STUB.gh_repos.get("navi-backup", {})
            return self._json(200, {"tree": [
                {"path": k, "type": "blob",
                 "sha": hashlib.sha1(v).hexdigest()}
                for k, v in sorted(repo.items())]})
        if p.startswith("/gh/repos/benchrow/navi-backup/git/blobs/"):
            import base64
            sha = p.rsplit("/", 1)[1]
            repo = STUB.gh_repos.get("navi-backup", {})
            for k, v in repo.items():
                if hashlib.sha1(v).hexdigest() == sha:
                    return self._json(200, {
                        "content": base64.b64encode(v).decode(),
                        "encoding": "base64"})
            return self._json(404, {"message": "Not Found"})
        if p.startswith("/gh/repos/benchrow/navi-backup/contents/"):
            repo = STUB.gh_repos.get("navi-backup", {})
            path = urllib.parse.unquote(
                p.split("/contents/")[1].split("?")[0])
            if path in repo:
                import base64
                return self._json(200, {
                    "content": base64.b64encode(repo[path]).decode(),
                    "sha": hashlib.sha1(repo[path]).hexdigest()})
            return self._json(404, {"message": "Not Found"})
        return self._json(404, {"message": "stub: no route " + p})

    def do_POST(self):
        p = self.path
        body = self._body()
        if "/repository/files/" in p:
            pid = int(p.split("/projects/")[1].split("/")[0])
            enc = p.split("/repository/files/")[1]
            path = urllib.parse.unquote(enc)
            doc = json.loads(body or b"{}")
            import base64
            STUB.gl_projects[pid]["files"][path] = base64.b64decode(
                doc["content"])
            return self._json(201, {"file_path": path})
        if p == "/gl/api/v4/projects":
            doc = json.loads(body or b"{}")
            pid = STUB.gl_next
            STUB.gl_next += 1
            STUB.gl_projects[pid] = {
                "path": "bobrow/" + doc.get("path", "navi-backup"),
                "files": {}}
            return self._json(201, {"id": pid})
        if p.startswith("/gh/user/repos"):
            STUB.gh_repos.setdefault("navi-backup", {})
            return self._json(201, {"name": "navi-backup"})
        if p.startswith("/gh/login/device/code"):
            return self._json(200, {
                "device_code": "bench-device", "user_code": "BCH-1",
                "verification_uri": "https://github.com/login/device",
                "interval": 0, "expires_in": 900})
        if p.startswith("/gh/login/oauth/access_token"):
            return self._json(200, {"access_token": "bench-gh-token",
                                    "token_type": "bearer", "scope": "repo"})
        return self._json(404, {"message": "stub: no route " + p})

    def do_PUT(self):
        p = self.path
        body = self._body()
        import base64
        if "/repository/files/" in p:
            pid = int(p.split("/projects/")[1].split("/")[0])
            enc = p.split("/repository/files/")[1]
            path = urllib.parse.unquote(enc)
            doc = json.loads(body or b"{}")
            STUB.gl_projects[pid]["files"][path] = base64.b64decode(
                doc["content"])
            return self._json(200, {"file_path": path})
        if "/contents/" in p:
            path = urllib.parse.unquote(
                p.split("/contents/")[1].split("?")[0])
            doc = json.loads(body or b"{}")
            STUB.gh_repos.setdefault("navi-backup", {})[path] = \
                base64.b64decode(doc["content"])
            return self._json(201, {"content": {"path": path}})
        return self._json(404, {"message": "stub: no route " + p})


def main():
    import urllib.parse  # noqa: F401  (StubHandler uses it)
    stub = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
    threading.Thread(target=stub.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % stub.server_address[1]

    root = tempfile.mkdtemp(prefix="pet-bench-")
    cfg = PetConfig(root, values={
        "port": 0,
        "issuer": base + "/gl",
        "github_client_id": "bench-client-id",
        "feed_url": "",
        "mothership_url": base + "/mothership",
    })
    router = Router(cfg)
    ctx = router.ctx
    # the house-service cookie file (House reads it per call)
    store.write_bytes(cfg.get("house_cookie_file"),
                      b"apex_gateway_session=bench-house")

    # -- engine + voice stubs --------------------------------------
    seen_prompts = []

    def fake_chat(messages, account=None):
        seen_prompts.append(messages[0]["content"])
        last = messages[-1]["content"] if messages else ""
        if "remember:" in last.lower():
            # The model's side of the contract: asked to remember,
            # she marks the fact in her reply (the Soul instructs
            # the marker; the bridge's machinery is what's benched).
            fact = last.split(":", 1)[-1].strip()
            return "Filed — I'll keep that. [[remember: %s]]" % fact
        if "callsign" in last.lower():
            for line in messages[0]["content"].splitlines():
                if "callsign" in line.lower():
                    return "Your callsign is on your Memory: " \
                        + line.split(":", 1)[-1].strip().rstrip(".") + "."
            return "Nothing on file."
        return "Copy that."

    ctx.engine.chat = fake_chat
    ctx.engine.health = lambda: {"state": "serving", "model": "navi",
                                 "detail": "bench stub"}
    ctx.voice._f5_up = True
    ctx.voice._f5_at = time.time() + 3600

    # mothership + voice-serve stubs ride a urlopen shim: house
    # payloads and the f5 render are answered in-process; the
    # github.com hosts are redirected to the local stub server.
    import email.message
    wire_doc = {"items": [
        {"kind": "news", "title": "Bench breach", "link": "https://x",
         "source": "wire", "published": 1797000000, "excerpt": "bench"},
        {"kind": "cve", "cveId": "CVE-2026-1", "title": "CVE-2026-1 — bench",
         "link": "https://nvd", "published": 1797000100,
         "excerpt": "bench cve"}]}
    WAV = b"RIFF" + b"\x24\x00\x00\x00" + b"WAVEfmt bench-audio"

    class Resp:
        def __init__(self, payload, ctype="application/json"):
            self._payload = payload
            self.headers = email.message.Message()
            self.headers["Content-Type"] = ctype

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return self._payload

    real_urlopen = urllib.request.urlopen
    F5_DOWN = {"down": False}

    # -- house fixtures (Workstreams B/C/D round) ------------------
    # The shim answers per gateway route from HOUSE_DOCS; a callable
    # doc receives the raw route+query and answers for itself (the
    # article doors key off the target URL they are asked to read).
    def _qs(rest):
        return urllib.parse.parse_qs(
            urllib.parse.urlparse("http://bench/" + rest).query)

    def _wire_article_fixture(rest):
        target = (_qs(rest).get("url") or [""])[0]
        if "fixture-ok" in target:
            return {"ok": True, "title": "Fixture Article",
                    "paragraphs": ["First fixture paragraph, with "
                                   "enough words to read as a body.",
                                   "Second fixture paragraph."],
                    "textChars": 90,
                    "item": {"title": "Fixture Article",
                             "source": "Fixture Wire",
                             "published": "2026-12-10",
                             "link": target}}
        return {"ok": False, "reason": "paywall",
                "sentence": "That page sits behind a paywall, so the "
                            "reader cannot extract it.",
                "item": {"title": "Locked Fixture",
                         "source": "Fixture Wire", "link": target}}

    def _row_article_fixture(rest):
        target = (_qs(rest).get("url") or [""])[0]
        if "bench-dispatch" in target:
            return {"ok": True, "title": "All the Bench",
                    "paragraphs": ["Bench dispatch paragraph one.",
                                   "Bench dispatch paragraph two."],
                    "textChars": 55,
                    "item": {"title": "All the Bench",
                             "source": "Nocturne Row",
                             "published": "2026-12-05",
                             "date": "2026-12-05", "link": target}}
        return {"ok": False, "reason": "not-a-row-item",
                "sentence": "That link is not a Dispatch the Row is "
                            "carrying, so the reader will not fetch it."}

    HOUSE_DOCS = {
        "wire": wire_doc,
        "wire/article": _wire_article_fixture,
        "row/article": _row_article_fixture,
        "row/dispatches": {"ok": True, "source": "live", "items": [
            {"title": "All the Bench", "date": "2026-12-05",
             "dek": "A bench dispatch.",
             "url": "https://nocturnerow.com/notes/bench-dispatch/"}]},
        "row/podcast": {"ok": True, "source": "live",
                        "show": {"name": "From The Night Shift",
                                 "tagline": "Bench tagline."},
                        "episodes": [
                            {"n": 8, "slug": "ep8",
                             "title": "Bench Eight",
                             "date": "2026-12-08", "duration": "12:34",
                             "summary": "The eighth bench episode.",
                             "topics": ["bench", "wire"],
                             "audio": "https://nocturnerow.com/media/"
                                      "audio/ep8.mp3",
                             "log": "Transcript of eight."},
                            {"n": 7, "slug": "ep7",
                             "title": "Bench Seven",
                             "date": "2026-12-01", "duration": "9:10",
                             "summary": "The seventh bench episode.",
                             "topics": [],
                             "audio": "https://nocturnerow.com/media/"
                                      "audio/ep7.mp3",
                             "log": ""}]},
        "rowsown": {"ok": True, "enabled": True,
                    "feed": {"posts": [
                        {"key": "benchpost1", "type": "text",
                         "when": "2026-12-10",
                         "text": "A bench musing.\n\nSecond paragraph "
                                 "of the musing."}]}},
    }

    def shim(req, timeout=None):
        url = req.full_url if hasattr(req, "full_url") else str(req)
        if "/api/gateway/ui/" in url:
            rest = url.split("/api/gateway/ui/", 1)[1]
            rname = rest.split("?", 1)[0].strip("/")
            doc = HOUSE_DOCS.get(rname, {})
            if callable(doc):
                doc = doc(rest)
            return Resp(json.dumps(doc).encode())
        if ":8679" in url and F5_DOWN["down"]:
            raise urllib.error.URLError("connection refused (bench: "
                                        "the serve is down)")
        if ":8679" in url and url.endswith("/render"):
            return Resp(WAV, "audio/wav")
        if ":8679" in url and url.endswith("/health"):
            return Resp(json.dumps(
                {"ok": True, "model_loaded": True}).encode())
        if url.startswith("https://api.github.com"):
            return real_urlopen(urllib.request.Request(
                base + "/gh" + url[len("https://api.github.com"):],
                data=req.data, method=req.get_method(),
                headers=dict(req.header_items())), timeout=timeout)
        if url.startswith("https://github.com"):
            return real_urlopen(urllib.request.Request(
                base + "/gh" + url[len("https://github.com"):],
                data=req.data, method=req.get_method(),
                headers=dict(req.header_items())), timeout=timeout)
        return real_urlopen(req, timeout=timeout)

    urllib.request.urlopen = shim

    # == 1. accounts: no gate, isolation ============================
    print("== accounts & isolation")
    a = ctx.registry.ensure({"sub": "2", "name": "Alex Kollar",
                             "username": "alex", "email": ""})
    b = ctx.registry.ensure({"sub": "777001", "name": "Bob Row",
                             "username": "bobrow", "email": ""})
    check("no-gate creation: two accounts stand", a is not None and b is not None)
    check("space keys differ", a.key != b.key)
    tok_a = ctx.sessions.mint(a, "bench-a")
    tok_b = ctx.sessions.mint(b, "bench-b")
    ck_a = "pet_session=" + tok_a
    ck_b = "pet_session=" + tok_b
    _, case_a = call(router, "POST", "/api/cases", ck_a,
                     {"title": "A's private case", "summary": "alpha"})
    _, cases_b = call(router, "GET", "/api/cases", ck_b)
    check("B sees none of A's cases",
          cases_b.get("cases") == [], cases_b)
    a_tree_before = {}
    for dirpath, _dirs, files in os.walk(a.dir()):
        for f in files:
            p = os.path.join(dirpath, f)
            a_tree_before[p] = store.read_bytes(p)
    call(router, "POST", "/api/vault/notes", ck_b,
         {"title": "B note", "text": "bravo"})
    call(router, "POST", "/api/cases", ck_b, {"title": "B case"})
    drift = [p for p, data in a_tree_before.items()
             if store.read_bytes(p) != data]
    check("B's writes leave A's tree byte-identical", not drift, drift)
    _, sess_b = call(router, "GET", "/api/session", ck_b)
    check("B's session names B", (sess_b.get("account") or {}).get("name")
          == "Bob Row", sess_b)

    # == 2. memory out of the gate ==================================
    print("== memory across sessions")
    _, chat = call(router, "POST", "/api/chats", ck_a, {"title": "desk"})
    chat_id = chat["chat"]["id"]
    _, sent = call(router, "POST", "/api/chats/%s/send" % chat_id, ck_a,
                   {"text": "Please remember: my callsign is Foxglove."})
    check("the remember marker is receipted", bool(sent.get("remembered")),
          sent)
    memory_text = a.persona().get("memory") or ""
    check("the fact is in A's stored Memory", "Foxglove" in memory_text,
          memory_text[:120])
    # session boundary: destroy A's session, mint a fresh one
    ctx.sessions.destroy(ck_a)
    tok_a2 = ctx.sessions.mint(a, "bench-a-second-session")
    ck_a2 = "pet_session=" + tok_a2
    seen_prompts.clear()
    _, asked = call(router, "POST", "/api/chats/%s/send" % chat_id, ck_a2,
                    {"text": "What is my callsign?"})
    check("a new session's prompt carries the remembered fact",
          any("Foxglove" in p for p in seen_prompts))
    check("Navi answers from Memory across the boundary",
          "Foxglove" in (asked.get("reply") or ""), asked)
    _, home_a = call(router, "GET", "/api/home", ck_a2)
    check("the greeting knows A by name",
          "Alex" in ((home_a.get("greeting") or {}).get("line") or ""),
          home_a.get("greeting"))
    _, home_b = call(router, "GET", "/api/home", ck_b)
    check("the greeting knows B by B's own name",
          "Bob" in ((home_b.get("greeting") or {}).get("line") or "")
          and "Alex" not in ((home_b.get("greeting") or {}).get("line") or ""),
          home_b.get("greeting"))

    # == 3. theme switch gate =======================================
    print("== switch gate: theme")
    st, bad = call(router, "POST", "/api/settings", ck_a2,
                   {"section": "appearance", "values": {"theme": "dracula"}})
    check("a non-PET theme is refused by name",
          st == 400 and "did not change" in (bad.get("reason") or ""), bad)
    _, got = call(router, "GET", "/api/settings", ck_a2)
    check("the stored theme did not move on refusal",
          (got.get("appearance") or {}).get("theme") == "nocturne-row", got)
    st, good = call(router, "POST", "/api/settings", ck_a2,
                    {"section": "appearance", "values": {"theme": "lcars"}})
    _, got2 = call(router, "GET", "/api/settings", ck_a2)
    check("flip + stored + re-read agree (lcars)",
          st == 200 and (got2.get("appearance") or {}).get("theme")
          == "lcars", got2)

    # == 4. persona shard gate ======================================
    print("== switch gate: persona shard")
    st, bad = call(router, "POST", "/api/persona/shards/active", ck_a2,
                   {"slug": "ghost"})
    per = a.persona()
    check("activating a missing shard is refused by name, unmoved",
          st == 400 and per["active"] is None, bad)
    call(router, "POST", "/api/persona/shards", ck_a2,
         {"name": "Night Desk", "text": "Terse. Dry."})
    st, on = call(router, "POST", "/api/persona/shards/active", ck_a2,
                  {"slug": "night-desk"})
    check("a real shard activates", st == 200 and on.get("active")
          == "night-desk", on)

    # == 5. backups on both roads ===================================
    print("== backups: gitlab road")
    # The stub GitLab's token names user id 777. A's sub is "2":
    # the road must refuse by name before a byte moves.
    a.save_grant("gitlab", {"access_token": "bench-gl", "refresh_token": "r",
                            "expires_at": time.time() + 3600,
                            "owner_sub": "2", "owner_name": "alex"})
    res, why = ctx.backups.run(a)
    check("gitlab road refuses when the token's user is not the account",
          res is None and "not to this account" in (why or ""), why)
    # The grant-callback binding: a grant started for B's key can
    # never land on A's standing session.
    status, payload = router.auth._grant_callback(
        FakeHandler(ck_a2),
        {"accountKey": b.key,
         "grant": {"access_token": "x", "owner_sub": "2"}})
    page = payload[0].decode() if isinstance(payload, tuple) else ""
    check("a grant bound to another account is refused at the callback",
          "different" in page
          and (a.load_grant("gitlab") or {}).get("access_token")
          == "bench-gl", page[:120])

    # C's sub matches the stub token's user id: the road runs.
    c = ctx.registry.ensure({"sub": "777", "name": "Carol Row",
                             "username": "carol", "email": ""})
    c.save_grant("gitlab", {"access_token": "bench-gl", "refresh_token": "r",
                            "expires_at": time.time() + 3600,
                            "owner_sub": "777", "owner_name": "carol"})
    tok_c = ctx.sessions.mint(c, "bench-c")
    ck_c = "pet_session=" + tok_c
    call(router, "POST", "/api/vault/notes", ck_c,
         {"title": "Carol's note", "text": "carry me"})
    res, why = ctx.backups.run(c)
    check("gitlab backup runs", res is not None, why)
    check("gitlab backup pushed files", (res or {}).get("files", 0) > 3, res)
    # wipe C's vault, restore, byte-compare against the collected set
    collected, _mf = backups_mod.collect(c)
    before = {p: data for p, data in collected.items()
              if p != "navi-backup.json"}
    for rel in list(before):
        if rel.startswith("vault/"):
            os.remove(c.dir(*rel.split("/")))
    files, why = ctx.backups.fetch(c)
    restored, why2 = backups_mod.apply(c, files)
    check("gitlab restore lands", restored is not None, why2)
    after, _mf2 = backups_mod.collect(c)
    same = all(after.get(rel) == data for rel, data in before.items())
    check("restored files are byte-equal", same,
          [rel for rel, data in before.items() if after.get(rel) != data])
    # tampered manifest refused by name
    files2, _ = ctx.backups.fetch(c)
    doc = json.loads(files2["navi-backup.json"].decode())
    first = sorted(doc["files"])[0]
    doc["files"][first]["sha256"] = "0" * 64
    files2["navi-backup.json"] = json.dumps(doc).encode()
    restored, why = backups_mod.apply(c, files2)
    check("a tampered manifest is refused by name",
          restored is None and "hash does not match" in (why or ""), why)

    print("== backups: github road")
    res, why = ctx.backups.github.device_start()
    check("github device flow starts", res is not None, why)
    res, why = ctx.backups.github.device_poll(c, "bench-device")
    check("github device flow connects", bool(res and res.get("connected")),
          why)
    settings = c.settings()
    settings.setdefault("backup", {})["backend"] = "github"
    c.save_settings(settings)
    res, why = ctx.backups.run(c)
    check("github backup runs", res is not None and res.get("files", 0) > 3,
          why or res)
    files, why = ctx.backups.fetch(c)
    check("github fetch returns the copy", files is not None
          and "navi-backup.json" in (files or {}), why)

    # == 6. outbox receipts =========================================
    print("== outbox")
    appliers = _outbox_appliers(ctx)
    write = {"clientId": "bench-write-1", "kind": "vault-note",
             "payload": {"title": "Queued once", "text": "land once"}}
    r1 = ctx.sync.submit(b, [write], appliers)
    r2 = ctx.sync.submit(b, [write], appliers)
    notes, _f = ctx.vault(b).list_notes("Queued once")
    check("a replayed clientId returns the kept receipt",
          r1 and r2 and r1[0] == r2[0] and r2[0].get("ok") is True
          and r1[0].get("clientId") == "bench-write-1", (r1, r2))
    check("the write landed exactly once", len(notes) == 1, notes)
    # the shell's own kind for a queued chat send lands once too
    _, bchat = call(router, "POST", "/api/chats", ck_b, {"title": "q"})
    bid = bchat["chat"]["id"]
    send_write = {"clientId": "bench-write-2", "kind": "chat-send",
                  "payload": {"chatId": bid, "text": "queued hello"}}
    ctx.sync.submit(b, [send_write], appliers)
    ctx.sync.submit(b, [send_write], appliers)
    landed = ctx.chats(b).get(bid)
    user_turns = [t for t in landed["turns"]
                  if t.get("text") == "queued hello"]
    check("a replayed chat-send lands exactly once",
          len(user_turns) == 1, landed["turns"])

    # == 7. voice ====================================================
    print("== voice")
    wav, named = ctx.voice.speak(b, "Bench line.")
    check("the trained road answers with audio",
          wav is not None and wav[:4] == b"RIFF", named)
    # the serve goes down at the transport: the fallback names itself
    F5_DOWN["down"] = True
    wav, named = ctx.voice.speak(b, "Bench line.")
    check("a down serve yields the NAMED Kokoro fallback, no audio",
          wav is None and named.get("fallback") == "kokoro"
          and named.get("named") is True, named)
    F5_DOWN["down"] = False

    # == 8. house wire ==============================================
    print("== house wire")
    tab = ctx.house.wire_tab("news")
    check("the Wire tab normalizes the mothership payload",
          tab is not None and tab["items"]
          and tab["items"][0]["title"] == "Bench breach", tab)
    ctab = ctx.house.wire_tab("cves")
    check("the CVE tab takes only the feed's CVE kind, id carried",
          ctab is not None and len(ctab["items"]) == 1
          and ctab["items"][0].get("id") == "CVE-2026-1"
          and "UTC" in str(ctab["items"][0].get("at")), ctab)

    # == 9. retired text ============================================
    print("== retired text")
    joined = "\n".join(ANSWERS)
    check("the retired refusal text appears in no answer",
          RETIRED not in joined)

    # == 10. shell layout contract (field-fix round, 2026-12-11) ====
    # Alex's phone rulings, asserted against the shipped app files:
    # a real phone chat screen (strip up top, stream scrolls,
    # composer docked), Enter sends, inputs >=16px (no iOS zoom),
    # no horizontal overflow, the tab bar on the viewport's bottom
    # edge, human renderings only, actions inside their cards, and
    # no openChat/showView cycle (the shipped recursion that kept
    # every chat from opening).
    print("== shell layout contract")
    import re
    app = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                       "..", "pet", "app")

    def read_app(rel):
        with open(os.path.join(app, rel), encoding="utf-8") as f:
            return f.read()

    html = read_app("index.html")
    css = read_app(os.path.join("css", "pet.css"))
    chat_js = read_app(os.path.join("js", "chat.js"))
    views_js = read_app(os.path.join("js", "views.js"))
    sw_js = read_app("sw.js")
    chat_sec = html.split('id="view-chat"', 1)[1].split("</section>", 1)[0]
    check("presence strip lives inside the chat view, above the turns",
          "presence-strip" in chat_sec
          and chat_sec.index("presence-strip") < chat_sec.index('id="turns"'))
    check("the strip exists nowhere outside the chat view",
          html.count('id="presence-strip"') == 1)
    check("composer markup follows the turns (docked last in the view)",
          chat_sec.index('id="turns"') < chat_sec.index('class="composer"'))
    check("the chat view is a flex column; the stream scrolls inside it",
          "#view-chat.on{display:flex" in css.replace(" ", "")
          and re.search(r"#turns\{[^}]*overflow-y:auto", css) is not None)
    check("the shell fills the viewport height (100dvh flex column)",
          "height:100dvh" in css.replace(" ", "")
          and "#app{display:flex" in css.replace(" ", ""))
    base_css = css.split("@media", 1)[0]
    tabs_rule = re.search(r"nav\.tabs\{([^}]*)\}", base_css)
    check("the tab bar is in-flow on mobile and spends no safe-area "
          "inset (labels ride to the edge — Angler's construction)",
          tabs_rule is not None and "position:fixed" not in tabs_rule.group(1)
          and "env(safe-area-inset-bottom)" not in tabs_rule.group(1)
          and "padding-bottom" not in tabs_rule.group(1))
    strip_rule = re.search(r"\.presence-strip\{([^}]*)\}", css)
    check("the presence strip is not fixed-positioned anywhere",
          strip_rule is not None and "position:fixed" not in strip_rule.group(1))
    check("the strip's spans can shrink and ellipsize (no right overflow)",
          "#presence-music{" in css and "min-width:0" in css
          and "text-overflow:ellipsis" in css)
    check("horizontal overflow is clipped at the shell root",
          "overflow-x:clip" in css or "overflow-x:hidden" in css)
    input_rule = re.search(r"input,select,textarea\{([^}]*)\}", css)
    check("every input renders at >=16px (iOS never focus-zooms)",
          input_rule is not None and "font-size:16px" in input_rule.group(1))
    check("Enter-to-send is wired (Shift+Enter keeps the newline)",
          "keydown" in chat_js and "'Enter'" in chat_js
          and "shiftKey" in chat_js and "PET.sendChat()" in chat_js)
    check("the composer asks mobile keyboards for a Send return key",
          'enterkeyhint="send"' in html)
    check("turns scroll inside their container, not the window",
          "window.scrollTo(0, document.body.scrollHeight)" not in chat_js
          and "scrollTurns" in chat_js)
    check("openChat can no longer re-enter itself through the view",
          "PET.openChat(PET.chatId)" not in views_js
          and "PET.loadTurns" in chat_js and "PET.loadTurns" in views_js)
    check("the backups card renders words, never the raw items array",
          "JSON.stringify(r.items)" not in views_js
          and "Backs up: " in views_js
          and '<pre id="backup-items">' not in html)
    check("the voice readiness object is never dumped as text",
          "textContent=v.readiness" not in views_js.replace(" ", ""))
    check("device rows never print the internal session id",
          "(dv.id)" not in views_js)
    backups_sec = html.split('id="view-backups"', 1)[1]
    check("Run backup sits inside the backup status card",
          backups_sec.index('id="backup-run"')
          < backups_sec.index("<h3>GitHub</h3>"))
    sync_sec = html.split('id="view-sync"', 1)[1].split("</section>", 1)[0]
    check("Sync now sits inside the sync card",
          'id="sync-body"' in sync_sec and 'id="sync-run"' in sync_sec)
    check("the service worker rolls the shell cache forward",
          "pet-shell-v8" in sw_js)
    # == 10b. chat peer header + composer trim (Alex, 2026-12-11) ====
    # The Hold-to-talk button leaves the composer (the call surface
    # keeps its own), and the strip becomes a social-chat header:
    # her portrait, an honest live dot, her name, her proper status,
    # her music — same data, social form.
    print("== chat peer header")
    shell_js = read_app(os.path.join("js", "shell.js"))
    check("the composer carries no hold-to-talk button",
          'id="ptt-btn"' not in html and "ptt-btn" not in chat_js)
    check("the call surface keeps its own hold-to-talk",
          'id="call-ptt"' in html and "call-ptt" in chat_js)
    check("the chat header shows her portrait with a status dot",
          'id="presence-avatar"' in chat_sec
          and "icons/navi-portrait.jpg" in chat_sec
          and 'id="presence-dot"' in chat_sec)
    check("her portrait ships in the app tree",
          os.path.exists(os.path.join(app, "icons", "navi-portrait.jpg")))
    check("the portrait rides the service worker shell cache",
          "icons/navi-portrait.jpg" in sw_js)
    check("her name heads the header; her music stays inside it",
          ">Navi<" in chat_sec and 'id="presence-music"' in chat_sec
          and chat_sec.index('id="presence-music"')
          < chat_sec.index('id="turns"'))
    check("the header status is her live status text",
          "presence-line" in shell_js and "p.status" in shell_js)
    check("the dot derives from the engine state she just reported",
          "presence-dot" in shell_js
          and "state==='serving'" in shell_js.replace(" ", ""))

    # == 10c. composer height + tab bar hug (Alex, 2026-12-11) =====
    # Two more phone rulings. (1) The composer is one bar of one
    # height: the shipped textarea stood 66px (the default two
    # rows + padding) against Send's 44px pill, bottom-aligned.
    # (2) The tab bar hugs its content: measured live, the shipped
    # bar was 78px for 41px of label content — the generic button
    # rule's 10px vertical padding, "Case Work" wrapping to two
    # lines at 78px-wide buttons and flex stretch making every
    # button that tall, content pinned to the top so ~25px of
    # slack pooled UNDER each label, min-height:var(--tab-h)
    # flooring it further, and the phone's safe-area inset
    # stacked beneath it all.
    # The hug round kept layer (5) as "the true inset"; Alex then
    # ruled it goes too — Match Angler (2026-12-11): Angler's
    # .mbbar is fixed at bottom:0 with NO safe-area handling
    # anywhere, its labels ~7px off the viewport's bottom edge,
    # the bar's background running to the edge behind them. The
    # nav now spends no inset: the decomposition below is border
    # + tallest button with NO inset layer, and the row-setting
    # label's distance to the edge is asserted at ≈7px (every
    # label's distance must decompose to its own button's slack
    # plus the nav's zero padding). (The harness's
    # env() resolves to 0, so the source-term guard in §10 is
    # what bars the inset; the rendered checks bar every other
    # layer and pin the resulting geometry.)
    print("== composer height + tab bar hug")
    composer_tag = re.search(r'<textarea id="composer-text"[^>]*>', html)
    check("the composer textarea starts at one line (rows=1)",
          composer_tag is not None
          and 'rows="1"' in composer_tag.group(0))
    composer_rule = re.search(r"\.composer\{([^}]*)\}", css)
    check("the composer stretches its children to one shared height",
          composer_rule is not None
          and "align-items:stretch" in composer_rule.group(1))
    check("the textarea grows with wrapped text and refits on send",
          "fitComposer" in chat_js and "scrollHeight" in chat_js
          and "addEventListener('input', PET.fitComposer)" in chat_js)
    tabs_btn_rule = re.search(r"nav\.tabs button\{([^}]*)\}", css)
    check("tab buttons hug: content centered, no --tab-h floor",
          tabs_btn_rule is not None
          and "justify-content:center" in tabs_btn_rule.group(1)
          and "var(--tab-h)" not in tabs_btn_rule.group(1))

    # == 10d. the share card (Alex, 2026-12-11) ===================
    # A PET link shared into Discord/Messenger/iMessage must unfurl
    # as a proper card: the shell carries the Open Graph / Twitter
    # meta with the card's ABSOLUTE public URL (scrapers fetch
    # anonymously and resolve nothing relative), and the card asset
    # itself ships in the app tree at the house size, 1200x630.
    # The tagline is Alex's, verbatim, in the title and description:
    # "Rowhouse in your pocket. Powered by Navi."
    print("== share card")
    check("the shell carries the Open Graph card meta",
          'property="og:title"' in html
          and 'property="og:description"' in html
          and 'property="og:image" content='
          '"https://pet.nocturnerow.com/share-pet.png"' in html
          and 'property="og:image:width" content="1200"' in html
          and 'property="og:image:height" content="630"' in html)
    check("the shell carries the Twitter large-image card meta",
          'name="twitter:card" content="summary_large_image"' in html
          and 'name="twitter:image" content='
          '"https://pet.nocturnerow.com/share-pet.png"' in html)
    check("the tagline rides the share meta verbatim",
          "Rowhouse in your pocket. Powered by Navi." in html)
    _card_path = os.path.join(app, "share-pet.png")
    _card_size = None
    if os.path.exists(_card_path):
        try:
            from PIL import Image as _PILImage
            with _PILImage.open(_card_path) as _im:
                _card_size = _im.size
        except Exception:
            _card_size = None
    check("the share card ships in the app tree at 1200x630",
          _card_size == (1200, 630), _card_size)
    # rendered: the real bridge on an ephemeral port, headless
    # Chromium at phone width — measured heights, not sources.
    try:
        from playwright.sync_api import sync_playwright
        from pet.httpd import serve as pet_serve
        from pet.sessions import COOKIE as pet_cookie_name
        srv = pet_serve(cfg)
        rport = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        tok_r = ctx.sessions.mint(a, "bench-render")
        measure_js = """() => {
          const R = el => el.getBoundingClientRect();
          const nav = document.querySelector('nav.tabs');
          const ncs = getComputedStyle(nav);
          const btns = [...nav.querySelectorAll('button')].map(b => {
            const cs = getComputedStyle(b);
            const range = document.createRange();
            range.selectNodeContents(b);
            const rr = range.getBoundingClientRect();
            const br = R(b);
            return { h: br.height, contentH: rr.height,
              deadAbove: rr.top - br.top, deadBelow: br.bottom - rr.bottom,
              edge: window.innerHeight - rr.bottom,
              padTop: parseFloat(cs.paddingTop),
              padBottom: parseFloat(cs.paddingBottom) };
          });
          const ta = document.getElementById('composer-text');
          const sb = document.getElementById('send-btn');
          return { ta: R(ta).height, sb: R(sb).height,
            navH: R(nav).height,
            navBorderTop: parseFloat(ncs.borderTopWidth),
            navPadBottom: parseFloat(ncs.paddingBottom),
            buttons: btns };
        }"""
        long_text = ("This is a long bench message that wraps across "
                     "several lines of the composer so the textarea "
                     "has every reason to grow if anything grows.")
        import glob
        cache = os.path.expanduser("~/.cache/ms-playwright")
        full_chrome = sorted(glob.glob(
            os.path.join(cache, "chromium-*/chrome-linux*/chrome")))
        shell_chrome = sorted(glob.glob(os.path.join(
            cache, "chromium_headless_shell-*/"
            "chrome-headless-shell-linux*/chrome-headless-shell")))
        found = full_chrome or shell_chrome
        launch_kw = ({"executable_path": found[-1]} if found else {})
        with sync_playwright() as pw:
            brw = pw.chromium.launch(**launch_kw)
            cx = brw.new_context(viewport={"width": 390, "height": 844})
            cx.add_cookies([{"name": pet_cookie_name, "value": tok_r,
                             "url": "http://127.0.0.1:%d/" % rport}])
            pg = cx.new_page()
            pg.goto("http://127.0.0.1:%d/" % rport, wait_until="load")
            pg.wait_for_function(
                "document.getElementById('app') && "
                "document.getElementById('app').style.display !== 'none'",
                timeout=20000)
            pg.evaluate("PET.showView('chat')")
            pg.evaluate("PET.openChat(%s)" % json.dumps(chat_id))
            pg.wait_for_selector("#composer-text", state="visible",
                                 timeout=20000)
            pg.wait_for_timeout(400)
            rest = pg.evaluate(measure_js)
            pg.fill("#composer-text", long_text)
            pg.wait_for_timeout(300)
            grown = pg.evaluate(measure_js)
            brw.close()
        srv.shutdown()
        check("rendered: composer and Send are one height at rest",
              abs(rest["ta"] - rest["sb"]) <= 1 and rest["ta"] <= 48,
              rest)
        check("rendered: the grown composer and Send stay one height",
              abs(grown["ta"] - grown["sb"]) <= 1
              and grown["ta"] > rest["ta"], grown)
        btns = rest["buttons"]
        check("rendered: no tab button pools its slack at the bottom",
              all(abs(b["deadAbove"] - b["deadBelow"]) <= 2
                  for b in btns), btns)
        # the hug is judged on the button with the most content
        # (under LCARS, §3's theme, "CASE WORK" wraps to two lines
        # and sets the row's height; its stretched siblings are
        # judged by the centering check above, not this one)
        fullest = max(btns, key=lambda b: b["contentH"])
        check("rendered: the fullest tab button hugs its own content",
              fullest["h"] - (fullest["contentH"] + fullest["padTop"]
                              + fullest["padBottom"]) <= 1.5, fullest)
        tallest = max(btns, key=lambda b: b["h"])
        check("rendered: the bar is border + tallest button, no inset layer",
              rest["navPadBottom"] == 0
              and rest["navH"] - (rest["navBorderTop"]
                                  + tallest["h"]) <= 1.5, rest)
        # the edge distance decomposes exactly: a label is as far
        # from the viewport's bottom edge as its own button's
        # bottom slack plus the nav's bottom padding — and the
        # padding is 0 (no inset layer). The row-setting (fullest)
        # label pins the Angler number itself; stretched siblings
        # of a wrapped label are centered, as the hug round judged
        # them, and are covered by the decomposition identity.
        check("rendered: labels ride to the edge (≈ Angler's ~7px)",
              rest["navPadBottom"] == 0
              and all(abs(b["edge"] - b["deadBelow"]) <= 1.5
                      for b in btns)
              and 4 <= fullest["edge"] <= 9, btns)
    except Exception as exc:  # a measurement that never ran is a fail
        check("rendered shell measurement ran (headless Chromium)",
              False, repr(exc))

    # == 11. chat commands, Wire cards, the reader (A/B/C) ========
    # Alex's round of 2026-12-11 evening: /clear + chat-manager
    # delete (A), Wire items as cards within cards with the CVE
    # text composed clean at the bridge (B), and an in-app reader
    # riding the seat's own extraction doors (C).
    print("== chat commands + wire cards + reader")
    # -- A: clear at the API level — turns only, memory intact ---
    _, before = call(router, "GET", "/api/chats/%s" % chat_id, ck_a2)
    check("the clear target chat starts with turns",
          len((before.get("chat") or {}).get("turns") or []) >= 2,
          before)
    st, _cleared = call(router, "POST",
                        "/api/chats/%s/clear" % chat_id, ck_a2, {})
    _, after = call(router, "GET", "/api/chats/%s" % chat_id, ck_a2)
    check("clear empties the turns and keeps the chat standing",
          st == 200 and after.get("chat") is not None
          and (after["chat"].get("turns") or []) == [], after)
    check("clear leaves the account Memory untouched",
          "Foxglove" in (a.persona().get("memory") or ""))
    _, resent = call(router, "POST", "/api/chats/%s/send" % chat_id,
                     ck_a2, {"text": "What is my callsign?"})
    check("the cleared chat is usable at once",
          "Foxglove" in (resent.get("reply") or ""), resent)
    # -- A: delete removes the chat from store AND backups -------
    aset = a.settings()
    aset.setdefault("backup", {})["items"] = [
        "chats", "soul", "memory", "settings", "vault", "rag"]
    a.save_settings(aset)
    _, dchat = call(router, "POST", "/api/chats", ck_a2,
                    {"title": "DeleteMeBench"})
    did = dchat["chat"]["id"]
    call(router, "POST", "/api/chats/%s/send" % did, ck_a2,
         {"text": "deletional bench text"})
    blob_before, _m1 = backups_mod.collect(a)
    check("the doomed chat rides a backup before deletion",
          any(b"deletional bench text" in v
              for v in blob_before.values()), list(blob_before))
    st, _del = call(router, "POST", "/api/chats/%s/delete" % did,
                    ck_a2, {})
    st2, _gone = call(router, "GET", "/api/chats/%s" % did, ck_a2)
    blob_after, _m2 = backups_mod.collect(a)
    check("a confirmed delete removes the chat from the store",
          st == 200 and st2 == 404, (st, st2))
    check("a deleted chat leaves the backup surfaces too",
          not any(b"deletional bench text" in v
                  for v in blob_after.values()))
    # -- B: CVE composition — the id once, the real description --
    long_summary = ("A bench news summary long enough to give the "
                    "rendered Wire something to scroll: the desk "
                    "confirms the bench wire carried the item, the "
                    "card composed it clean, and the reader stands "
                    "behind its Open button for the full text.")
    nvd_doc = {"items": [
        {"kind": "news", "title": "Bench breach %d" % i,
         "link": "https://fixture-ok.example/story",
         "source": "fixture", "sourceLabel": "Fixture Wire",
         "published": 1797000000 + i, "excerpt": long_summary}
        for i in range(5)] + [
        {"kind": "cve", "cveId": "CVE-2026-150514",
         "title": "CVE-2026-150514 — newly published or revised in NVD",
         "link": "https://nvd.nist.gov/vuln/detail/CVE-2026-150514",
         "source": "nvd", "sourceLabel": "NVD",
         "published": 1797000100,
         "excerpt": "A real bench description of the flaw."}]}
    HOUSE_DOCS["wire"] = nvd_doc
    ctx.house._cache.clear()
    ctx.house._cache_at.clear()
    st, cves = call(router, "GET", "/api/wire", ck_a2,
                    query={"tab": ["cves"]})
    cve = (cves.get("items") or [{}])[0]
    check("the CVE headline is the id, exactly once",
          cve.get("title") == "CVE-2026-150514"
          and str(cve.get("title", "")).count("CVE-2026-150514") == 1,
          cve)
    check("the CVE summary is the real description, not boilerplate",
          cve.get("summary") == "A real bench description of the flaw."
          and "newly published" not in str(cve.get("title", "")), cve)
    check("the CVE source is the payload's label, not its feed id",
          cve.get("source") == "NVD", cve)
    st, news = call(router, "GET", "/api/wire", ck_a2,
                    query={"tab": ["news"]})
    n0 = (news.get("items") or [{}])[0]
    check("a news item composes title + summary, source labeled",
          n0.get("title") == "Bench breach 0"
          and n0.get("summary") == long_summary
          and n0.get("source") == "Fixture Wire", n0)
    # -- C: the reader road ---------------------------------------
    st, art = call(router, "GET", "/api/wire/article", ck_a2,
                   query={"url": ["https://fixture-ok.example/story"]})
    check("the reader route returns extracted paragraphs",
          st == 200 and art.get("ok") is True
          and len(art.get("paragraphs") or []) == 2
          and art.get("source") == "Fixture Wire", art)
    st, locked = call(router, "GET", "/api/wire/article", ck_a2,
                      query={"url": ["https://fixture-locked.example/x"]})
    check("the reader's failure path names itself",
          st == 200 and locked.get("ok") is False
          and "paywall" in (locked.get("sentence") or ""), locked)
    st, nourl = call(router, "GET", "/api/wire/article", ck_a2,
                     query={})
    check("the reader refuses a missing address by name",
          st == 400 and "address" in (nourl.get("sentence") or ""),
          nourl)
    # -- A/B/C: the shipped sources carry the machinery -----------
    check("/clear is intercepted in the composer, never posted",
          "text==='/clear'" in chat_js.replace(" ", "")
          and "askClearChat" in chat_js
          and 'id="clear-confirm"' in html
          and "Persona Studio" in html)
    check("chat-manager rows carry delete buttons + inline confirm",
          "chatrow" in chat_js and "/delete'" in chat_js
          and "Delete" in chat_js)
    check("Wire items render as item cards with a reader Open button",
          "itemcard" in views_js and "openReader" in views_js
          and "Open source" not in views_js
          and "severity" not in views_js)
    check("the reader is a full-screen sheet in the shell",
          'id="sheet-reader"' in html and 'id="reader-body"' in html
          and "Open the full article" in views_js
          and "Open the full record" in views_js)

    # == 12. Nocturne Row: two tabs + the podcast (D) ==============
    print("== nocturne row tabs + podcast")
    row_sec = html.split('id="view-row"', 1)[1].split("</section>", 1)[0]
    check("the Row view carries Apex's two tabs",
          'data-rowtab="dispatches"' in row_sec
          and 'data-rowtab="podcast"' in row_sec
          and 'role="tablist"' in row_sec)
    check("Row's Own stands as its own view, as in Apex",
          'id="view-rowsown"' in html and 'data-goto="rowsown"' in html)
    st, rowdoc = call(router, "GET", "/api/row", ck_a2)
    d0 = (rowdoc.get("dispatches") or [{}])[0]
    check("a dispatch carries the URL its reader door vouches for",
          d0.get("url")
          == "https://nocturnerow.com/notes/bench-dispatch/"
          and d0.get("title") == "All the Bench", d0)
    o0 = (rowdoc.get("own") or [{}])[0]
    check("Row's Own posts ride the feed's posts, text and all",
          o0.get("key") == "benchpost1"
          and "Second paragraph" in (o0.get("text") or ""), o0)
    st, dart = call(router, "GET", "/api/row/article", ck_a2,
                    query={"url": ["https://nocturnerow.com/notes/"
                                   "bench-dispatch/"]})
    check("a dispatch opens in the reader with real body text",
          st == 200 and dart.get("ok") is True
          and "Bench dispatch paragraph one." in (dart.get("text")
                                                  or ""), dart)
    st, pod = call(router, "GET", "/api/row/podcast", ck_a2)
    eps = pod.get("episodes") or []
    check("the podcast tab lists the seat feed's episodes",
          st == 200 and pod.get("ok") is True
          and (pod.get("show") or {}).get("name")
          == "From The Night Shift"
          and len(eps) == 2 and eps[0].get("n") == 8, pod)
    check("an episode carries a playable stream URL",
          (eps[0].get("audio") or "").endswith("ep8.mp3")
          and (eps[0].get("audio") or "").startswith("https://"),
          eps[:1])
    check("the podcast player is one element, one state (seat law)",
          "PET._podAudio" in views_js and "podPlayEp" in views_js
          and "podStep" in views_js and "POD_KEY" in views_js)
    check("a dispatch tap opens the reader, not the bare sheet",
          "kind:'dispatch'" in views_js.replace(" ", "")
          and "sheet-article" not in html
          and "openArticle" not in views_js)

    # rendered A–D: the real bridge on an ephemeral port, headless
    # Chromium at phone width — item cards in the DOM, the CVE id
    # once on its card, the reader opening over a scrolled Wire
    # and the scroll surviving its close, the /clear confirm flow
    # end to end, delete buttons in the chat manager, the Row's
    # two tabs, a dispatch read in the reader, the podcast's
    # player seating an episode.
    try:
        from playwright.sync_api import sync_playwright
        from pet.httpd import serve as pet_serve2
        from pet.sessions import COOKIE as pet_cookie_name2
        _old_srv = locals().get("srv")
        if _old_srv is not None:
            try:
                _old_srv.server_close()
            except Exception:
                pass
        srv2 = pet_serve2(cfg)
        rport2 = srv2.server_address[1]
        threading.Thread(target=srv2.serve_forever, daemon=True).start()
        tok_r2 = ctx.sessions.mint(a, "bench-render-2")
        import glob
        cache2 = os.path.expanduser("~/.cache/ms-playwright")
        full2 = sorted(glob.glob(os.path.join(
            cache2, "chromium-*/chrome-linux*/chrome")))
        shell2 = sorted(glob.glob(os.path.join(
            cache2, "chromium_headless_shell-*/"
            "chrome-headless-shell-linux*/chrome-headless-shell")))
        found2 = full2 or shell2
        launch2 = ({"executable_path": found2[-1]} if found2 else {})
        with sync_playwright() as pw:
            brw = pw.chromium.launch(**launch2)
            cx = brw.new_context(viewport={"width": 390, "height": 844})
            cx.add_cookies([{"name": pet_cookie_name2, "value": tok_r2,
                             "url": "http://127.0.0.1:%d/" % rport2}])
            pg = cx.new_page()
            pg.goto("http://127.0.0.1:%d/" % rport2, wait_until="load")
            pg.wait_for_function(
                "document.getElementById('app') && "
                "document.getElementById('app').style.display !== 'none'",
                timeout=20000)
            pg.wait_for_selector("#home-cves .itemcard", timeout=20000)
            home_probe = pg.evaluate("""() => {
              const cve = document.querySelector('#home-cves .itemcard');
              const news = document.querySelector('#home-news .itemcard');
              return {
                idCount: cve ? cve.textContent.split(
                  'CVE-2026-150514').length - 1 : -1,
                newsBtn: !!(news && news.querySelector(
                  '.itemactions button')),
                cveBtn: !!(cve && cve.querySelector(
                  '.itemactions button')) };
            }""")
            check("rendered: Home items are cards with Open buttons",
                  home_probe["newsBtn"] and home_probe["cveBtn"],
                  home_probe)
            check("rendered: the CVE id appears exactly once on its card",
                  home_probe["idCount"] == 1, home_probe)
            pg.evaluate("PET.showView('wire')")
            pg.wait_for_selector("#wire-list .itemcard", timeout=20000)
            pg.evaluate("document.getElementById('main').scrollTop = 200")
            kept0 = pg.evaluate(
                "document.getElementById('main').scrollTop")
            pg.click("#wire-list .itemcard .itemactions button")
            pg.wait_for_selector("#sheet-reader.on", timeout=20000)
            pg.wait_for_function(
                "document.getElementById('reader-body')"
                ".textContent.includes('First fixture paragraph')",
                timeout=20000)
            check("rendered: the reader opens in-app with the body",
                  True)
            pg.click("#reader-close-top")
            pg.wait_for_function(
                "!document.getElementById('sheet-reader')"
                ".classList.contains('on')", timeout=20000)
            kept1 = pg.evaluate(
                "document.getElementById('main').scrollTop")
            check("rendered: closing the reader keeps the Wire scroll",
                  kept0 > 0 and abs(kept1 - kept0) <= 2, (kept0, kept1))
            pg.evaluate("PET.openChat(%s)" % json.dumps(chat_id))
            pg.wait_for_selector("#composer-text", state="visible",
                                 timeout=20000)
            pg.wait_for_function(
                "document.querySelectorAll('#turns .msg').length >= 2",
                timeout=20000)
            turns0 = pg.evaluate(
                "document.querySelectorAll('#turns .msg').length")
            pg.fill("#composer-text", "/clear")
            pg.click("#send-btn")
            pg.wait_for_selector("#clear-confirm", state="visible",
                                 timeout=20000)
            pg.click("#clear-no")
            turns1 = pg.evaluate(
                "document.querySelectorAll('#turns .msg').length")
            check("rendered: /clear asks first — Keep leaves the turns",
                  turns1 == turns0 and turns0 >= 2, (turns0, turns1))
            pg.fill("#composer-text", "/clear")
            pg.click("#send-btn")
            pg.wait_for_selector("#clear-confirm", state="visible",
                                 timeout=20000)
            pg.click("#clear-yes")
            pg.wait_for_function(
                "document.querySelectorAll('#turns .msg').length === 0",
                timeout=20000)
            check("rendered: a confirmed /clear empties the chat", True)
            pg.evaluate("PET.loadChatList(); PET.openSheet('sheet-chats')")
            pg.wait_for_selector("#chat-list .chatrow button.danger",
                                 timeout=20000)
            check("rendered: every chat row carries a delete button",
                  True)
            pg.evaluate("PET.closeSheets()")
            pg.evaluate("PET.showView('row')")
            pg.wait_for_selector("#row-dispatches .rowitem",
                                 timeout=20000)
            tabs = pg.evaluate(
                "document.querySelectorAll('#row-seg [data-rowtab]')"
                ".length")
            check("rendered: the Row view shows its two tabs",
                  tabs == 2, tabs)
            pg.click("#row-dispatches .rowitem")
            pg.wait_for_function(
                "document.getElementById('reader-body')"
                ".textContent.includes('Bench dispatch paragraph one.')",
                timeout=20000)
            check("rendered: a dispatch opens in the reader, text and all",
                  True)
            pg.click("#reader-close-top")
            pg.click("#row-seg [data-rowtab='podcast']")
            pg.wait_for_selector("#row-podcast .pod-ep", timeout=20000)
            pod_probe = pg.evaluate("""() => ({
              eps: PET.pod.episodes.length,
              audio: (PET.pod.episodes[0] || {}).audio || '',
              btn: !!document.querySelector(
                '#row-podcast .pod-ep button') })""")
            check("rendered: the podcast tab lists episodes with Play",
                  pod_probe["eps"] == 2 and pod_probe["btn"]
                  and pod_probe["audio"].endswith("ep8.mp3"), pod_probe)
            pg.click("#row-podcast .pod-ep button")
            pg.wait_for_function(
                "!!(PET.pod.ep && PET.pod.ep.audio)", timeout=20000)
            pstate = pg.evaluate(
                "({ n: String(PET.pod.ep.n), "
                "src: PET.podAudio().src })")
            check("rendered: Play seats the episode on the one player",
                  pstate["n"] == "8"
                  and pstate["src"].endswith("ep8.mp3"), pstate)
            pg.evaluate("PET.showView('rowsown')")
            pg.wait_for_selector("#rowsown-list .rowitem",
                                 timeout=20000)
            check("rendered: Row's Own posts stand in their own view",
                  True)
            brw.close()
        srv2.shutdown()
    except Exception as exc:  # a measurement that never ran is a fail
        check("rendered A–D measurement ran (headless Chromium)",
              False, repr(exc))

    urllib.request.urlopen = real_urlopen
    stub.shutdown()
    print("\n%d passed, %d failed" % (len(PASS), len(FAIL)))
    if FAIL:
        print("FAILED:", *FAIL, sep="\n  - ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
