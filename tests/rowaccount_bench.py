#!/usr/bin/env python3
"""Bench for v0.9.2e — the Row Account (house GitLab OIDC)
sign-in + identity link, per Alex's ruling 2026-12-04 23:35
and the One Login scope paper's §5.

Fidelity: integration bench against the REAL bridge.py
rowaccount functions (rowaccount_signin_start /
rowaccount_handle_callback / rowaccount_link_confirm /
rowaccount_unlink / rowaccount_status_payload /
rowaccount_save_signin), in an isolated ROOT, house style
(see persona_shards_bench.py). The passport office is a
local OIDC stub on 127.0.0.1 (discovery / token / userinfo)
that verifies the PKCE verifier against the challenge the
bridge actually sent — no real GitLab, no house traffic.
Every verdict is read back from the stored files and a
fresh status payload: act, store, and reload must agree.

Doctrine under test (§5 + the amendment's three lines):
  * the GitLab sub is the key; the bind is an explicit act
    (the callback alone links NOTHING);
  * no silent merges — a seat linked to one sub refuses a
    different sub by name until unlinked;
  * local sign-in sovereignty is untouched — every refusal
    path names that the local sign-in is unaffected, and
    nothing here gates any other bridge function;
  * the access token is spent once and never stored — the
    link record holds sub + profile snapshot only;
  * the link record never rides a backup.

Usage: python3 tests/rowaccount_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import base64, hashlib, importlib.util, json, os, shutil, subprocess, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.parse

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="rowbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("rowbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

STUB = {"challenge": None, "sub": "4242", "username": "row.operator",
        "token_posts": []}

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
    def do_GET(self):
        base = "http://127.0.0.1:%d" % self.server.server_address[1]
        if self.path == "/.well-known/openid-configuration":
            self._json(200, {
                "issuer": base,
                "authorization_endpoint": base + "/oauth/authorize",
                "token_endpoint": base + "/oauth/token",
                "userinfo_endpoint": base + "/oauth/userinfo",
            })
        elif self.path == "/oauth/userinfo":
            if self.headers.get("Authorization") != "Bearer bench-access":
                self._json(401, {"error": "bad token"})
                return
            self._json(200, {
                "sub": STUB["sub"],
                "preferred_username": STUB["username"],
                "name": "Row Operator",
                "email": "row@nocturnerow.example",
            })
        else:
            self._json(404, {"error": "not here"})
    def do_POST(self):
        if self.path != "/oauth/token":
            self._json(404, {"error": "not here"})
            return
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        form = {k: v[0] for k, v in urllib.parse.parse_qs(body).items()}
        STUB["token_posts"].append(form)
        if form.get("grant_type") != "authorization_code" or form.get("code") != "bench-code":
            self._json(400, {"error": "bad grant"})
            return
        digest = base64.urlsafe_b64encode(
            hashlib.sha256((form.get("code_verifier") or "").encode()).digest()
        ).rstrip(b"=").decode()
        if digest != STUB["challenge"]:
            self._json(400, {"error": "pkce mismatch"})
            return
        self._json(200, {"access_token": "bench-access", "token_type": "Bearer"})

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump({}, f)

    server = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    issuer = "http://127.0.0.1:%d" % port

    # 1. Unconfigured: sign-in refuses by name, local sign-in
    # named as unaffected.
    r = mod.rowaccount_signin_start()
    check("unconfigured start refuses by name", not r["ok"] and "client id" in r["error"], r.get("error", "")[:60])

    # 2. Settings: a non-URL issuer is refused; a good save
    # reads back identically (flip / store / reload).
    r = mod.rowaccount_save_signin({"issuer": "not a url", "client_id": "x"})
    check("bad issuer refused by name", not r["ok"] and "issuer" in r["error"])
    # v0.10.5e (#538): the flow sections configure the
    # HOUSE app's id — under the misconfiguration doctrine
    # it is the only id sign-in will start under, and the
    # stub stands in for the house passport office.
    bench_app = getattr(mod, "ROWACCOUNT_HOUSE_CLIENT_ID",
                        "0879564ad95f650dd357cf429c35649e573180a9ef99ff5543adc9419385661a")
    r = mod.rowaccount_save_signin({"issuer": issuer, "client_id": bench_app})
    check("settings save ok", r["ok"] and r["clientIdConfigured"] and r["issuer"] == issuer)
    again = mod.rowaccount_signin_config()
    check("settings read back from store", again["issuer"] == issuer and again["client_id"] == bench_app)

    # 3. Discovery failure (dead issuer) refuses by name.
    mod.rowaccount_save_signin({"issuer": "http://127.0.0.1:1", "client_id": bench_app})
    r = mod.rowaccount_signin_start()
    check("dark passport office refuses by name", not r["ok"] and "local sign-in is unaffected" in r["error"], r.get("error", "")[:60])
    mod.rowaccount_save_signin({"issuer": issuer, "client_id": bench_app})

    # 4. The full flow against the stub.
    r = mod.rowaccount_signin_start()
    check("start returns an authorize URL", r["ok"] and r["authorizeUrl"].startswith(issuer + "/oauth/authorize?"))
    q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(r["authorizeUrl"]).query).items()}
    check("authorize URL carries PKCE S256 + state + the seed redirect",
          q.get("code_challenge_method") == "S256" and bool(q.get("code_challenge"))
          and bool(q.get("state")) and q.get("redirect_uri") == mod.rowaccount_redirect_uri()
          and q.get("scope") == "openid profile email")
    STUB["challenge"] = q["code_challenge"]

    # 4a. A callback with the wrong state links nothing and
    # leaves no pending identity.
    page = mod.rowaccount_handle_callback({"state": "forged", "code": "bench-code"})
    check("state mismatch refused", "did not complete" in page)
    check("state mismatch leaves no pending identity", mod.rowaccount_status_payload()["pending"] is None)

    # 4b. The true callback: token exchange (PKCE verified at
    # the stub), userinfo read, PENDING identity only — the
    # link file must NOT exist yet. The bind is an act.
    page = mod.rowaccount_handle_callback({"state": q["state"], "code": "bench-code"})
    check("callback confirms the identity by name", "Row Operator" in page and "Link this Row Account" in page)
    check("token endpoint saw exactly one exchange", len(STUB["token_posts"]) == 1)
    payload = mod.rowaccount_status_payload()
    check("pending identity stands on the card", payload["pending"] and payload["pending"]["username"] == "row.operator")
    check("callback alone links NOTHING (explicit-act doctrine)",
          not payload["linked"] and not os.path.exists(mod.ROWACCOUNT_LINK_PATH))

    # 5. The explicit bind.
    r = mod.rowaccount_link_confirm()
    check("link confirm ok", r["ok"] and r["linked"] and r["link"]["username"] == "row.operator")
    check("link record is owner-only", (os.stat(mod.ROWACCOUNT_LINK_PATH).st_mode & 0o777) == 0o600)
    rec = json.load(open(mod.ROWACCOUNT_LINK_PATH))
    check("link is keyed by the GitLab sub", rec.get("sub") == "4242")
    check("no token material in the link record",
          not any("token" in k or "verifier" in k for k in rec), ",".join(sorted(rec)))
    fresh = mod.rowaccount_link()
    check("reload reads the same link (three-way agreement)", fresh and fresh["sub"] == "4242")

    # 6. No silent merge: a second identity (sub 9999) is
    # refused by name; the standing link is unmoved.
    STUB["sub"] = "9999"; STUB["username"] = "other.operator"
    r = mod.rowaccount_signin_start()
    q2 = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(r["authorizeUrl"]).query).items()}
    STUB["challenge"] = q2["code_challenge"]
    mod.rowaccount_handle_callback({"state": q2["state"], "code": "bench-code"})
    payload = mod.rowaccount_status_payload()
    check("second identity shows as a conflict", payload["pending"] and payload["pending"]["conflict"])
    r = mod.rowaccount_link_confirm()
    check("conflicting bind refused by name", not r["ok"] and "never merges" in r["error"], r.get("error", "")[:60])
    check("standing link unmoved by the refusal", mod.rowaccount_link()["sub"] == "4242")

    # 7. Unlink, then the second identity may bind.
    r = mod.rowaccount_unlink()
    check("unlink clears the seat", r["ok"] and not r["linked"] and not os.path.exists(mod.ROWACCOUNT_LINK_PATH))
    r = mod.rowaccount_link_confirm()
    check("after unlink the waiting identity binds", r["ok"] and r["linked"] and mod.rowaccount_link()["sub"] == "9999")

    # 8. The link record never rides a backup: the backup's
    # named-file gather never names it.
    src_text = open(src).read()
    block = src_text.split("# Row Account — the house GitLab identity")[1].split("def github_issues_payload")[0]
    outside = src_text.replace(block, "")
    check("backup gather never names the link record", "rowaccount-link" not in outside)

    # 9. v0.9.3e: the CARD itself, driven in the page harness.
    # The 0.9.2 bench above drove only the bridge functions —
    # and the defect that shipped was in the card's first
    # paint (fire-once fetch, no render on settle, no bound,
    # simulated state substituted on failure). These scenarios
    # drive the real page: a delayed answer must paint with no
    # navigation; a hung endpoint must reach the named failure
    # inside the bound; a rejected load must rest at the named
    # failure and recover on Retry; a settle that lands after
    # the operator navigated away must not corrupt the view;
    # rapid remounts must not wedge the latch.
    print("9: page harness — the Row Account card's first paint")
    harness = os.path.join(os.path.dirname(os.path.abspath(__file__)), "page_send_harness.js")
    page_html = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "index.html")
    for sc in ["rowcard-delayed", "rowcard-hung", "rowcard-reject",
               "rowcard-navigate", "rowcard-double-mount"]:
        try:
            out = subprocess.run(["node", harness, page_html, sc],
                                 capture_output=True, text=True, timeout=120)
            d = json.loads(out.stdout.strip().splitlines()[-1])
        except Exception as e:
            check("page/%s: harness ran" % sc, False, str(e))
            continue
        if "fatal" in d:
            check("page/%s: harness ran" % sc, False, d["fatal"][:200])
            continue
        for r in d["results"]:
            check("page/%s: %s" % (sc, r["label"]), r["pass"], r.get("evidence", ""))

    # 10. v0.10.5e (#538): a misconfiguration is named at
    # home. The house app's id is the expected default; a
    # different id is named by the payload, refused at
    # sign-in start BEFORE any passport-office traffic,
    # and cannot be saved silently.
    print("10: the misconfiguration named at home (#538)")
    house = getattr(mod, "ROWACCOUNT_HOUSE_CLIENT_ID", "")
    check("the bridge carries the house app's expected client id",
          house == "0879564ad95f650dd357cf429c35649e573180a9ef99ff5543adc9419385661a", house[:12])
    r = mod.rowaccount_save_signin({"client_id": house})
    check("saving the house id is clean (no force needed)",
          r["ok"] and r["clientId"] == house and r.get("clientIdMismatch") is False)
    r = mod.rowaccount_save_signin({"client_id": "bench-other-app"})
    check("a save toward a different app refuses BY NAME without force",
          not r["ok"] and r.get("mismatch") is True and "different application" in r["error"],
          r.get("error", "")[:80])
    check("the refused save left the stored id standing",
          mod.rowaccount_signin_config()["client_id"] == house)
    r = mod.rowaccount_save_signin({"client_id": "bench-other-app", "force": True})
    check("the deliberate save (force) lands — and the payload names the mismatch",
          r["ok"] and r["clientId"] == "bench-other-app" and r.get("clientIdMismatch") is True
          and r.get("expectedClientId") == house)
    calls = []
    real_http = mod._rowaccount_http
    def counting_http(*a, **k):
        calls.append(a)
        return real_http(*a, **k)
    mod._rowaccount_http = counting_http
    try:
        r = mod.rowaccount_signin_start()
    finally:
        mod._rowaccount_http = real_http
    check("sign-in under a mismatch refuses BEFORE any passport-office traffic",
          not r["ok"] and r.get("mismatch") is True and "different application" in r["error"]
          and calls == [], "calls=%d" % len(calls))
    r = mod.rowaccount_save_signin({"client_id": house})
    check("restoring the house id clears the mismatch",
          r["ok"] and r.get("clientIdMismatch") is False)
    check("an empty id is unconfigured, not a mismatch",
          getattr(mod, "rowaccount_client_id_mismatch", lambda c: None)("") is False)

    server.shutdown()
    failed = [label for label, ok in RESULTS if not ok]
    print("\n%d/%d checks pass" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES: " + "; ".join(failed))
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
