#!/usr/bin/env python3
"""Bench for the DHD bake — "The Global Gateway" (Crew 3,
bench suite), commissioned by Alex 2026-12-11.

Fidelity: integration bench against the REAL bridge.py
gateway surface, in an isolated ROOT, house style (see
rowaccount_bench.py / persona_shards_bench.py). The gateway
routes are driven over real HTTP against the bridge's own
Handler on 127.0.0.1; the passport office is a local OIDC
stub (discovery / authorize / token / userinfo) that
verifies the PKCE verifier against the challenge the bridge
actually sent and serves TWO accounts, so the isolation
cases run two real door sessions side by side. Generation
is stubbed at the house seams — llamafile_chat (the server
Navi) and mesh_try_borrow (the home Navi) — so chat turns
answer deterministically in both modes. The home node is a
SECOND bridge module in its own isolated ROOT, rowaccount-
linked to account A, driven at the /mesh/gateway-sync door
the way the house mesh benches drive mesh handlers (the
module's handler function when it carries one, else its
MeshHandler over plain HTTP on loopback). Every verdict is
read back from stored files + a fresh payload: act, store,
and reload must agree.

Cases (the bake's acceptance gates):
  1. Disabled gate refuses by name.
  2. Door sign-in: full OIDC flow, session minted, space
     created in shape; the local rowaccount link record is
     untouched by door sign-in.
  3. Held mode end to end: home-offline status, a held note
     in the held set + manifest, a server-Navi chat turn
     appended to the space conversation, marked sync-home.
  4. Operator/persona substrate (the switch gate): profile
     save/read/reload agree; two shards, exactly one active;
     a nonexistent active is refused BY NAME and the stored
     active does not move; profile + persona staged into
     the held set.
  5. Sync-home landing: home node H bound via hello, the
     held work delivered and present in H's applied sync
     store (read back from H's files after sync_apply), the
     space manifest marks it delivered, lastHomeSync
     advanced, status reads home-online while H is freshly
     sighted.
  6. CROSS-ACCOUNT ISOLATION (adversarial): B never reads
     A's chats/held/profile by any route the bench can
     devise — session swaps, spacekey parameters, ../
     traversal, a node presenting A's sub, a deliver set
     stamped with A's sub at B's home, the gateway cookie
     at an operator door.
  7. Session hygiene: signout destroys the session; an
     expired or forged cookie refuses by name.
  8. The PeT login screen (v0.11.2e): signed-out GET
     /gateway serves the login screen (wordmark, the
     /gateway/signin action, both mode lines, no
     credential field); an unreachable issuer renders
     the named error state on the screen; a signed-in
     visitor never sees the login screen (v0.11.4e: the
     door redirects them into Apex, section 9).
  9. Apex behind the door (v0.11.4e, slate Item 3):
     the signed-in redirect into /gateway/app; the real
     dashboard shell served through the mount (marker,
     the visitor's own name, the door's sign-out, the
     mobile cascade); every served script rewritten
     into the scoped namespace with no unrewritten API
     literal surviving; the asset jail; the scoped
     status (the account under its gateway label, no
     seat facts); a UI-protocol chat turn in each mode
     (NDJSON final frame; the turn in the door record);
     the UI chats store (seeded from the door
     conversation, sync round-trip, tombstoned delete);
     the persona round-trip (Soul writes the active
     shard; the switch gate's refusal by name inside
     the namespace); out-of-surface refusals named, the
     seat config untouched by them; and cross-account
     isolation across the whole namespace.
  10. The door, as a browser walks it (the door fix,
      2026-12-11): the shell fetched at its exact served
      URL, its references resolved the way a browser
      resolves them (the <base> the mount now injects,
      then the document URL), every one answering 200;
      the served shell and config.js stamped with the
      live version at serve time while the tree's baked
      seed keeps its factory stamp; the root face
      stamped the same way. This section exists because
      section 9 fetched the mount's assets at their
      mount URLs directly and never took the browser's
      step — the gap the field found first.

Contract ambiguities the bench does NOT silently settle
(it accepts any answer inside the contract's words and
names the gap in its report):
  * the exact refusal strings for disabled / unauthenticated
    / traversal / unknown-shard are not fixed by the
    contract — only the mesh door's three verdicts are
    ("gateway-no-space", "gateway-binding-mismatch",
    "gateway-account-mismatch"). Elsewhere "refused by
    name" is judged as: not ok / HTTP >= 400, and the answer
    names the gateway, the session, or the thing refused.
  * the gateway-sync door's transport authentication and
    the exact node-id field name are not fixed; the bench
    presents nodeId (also as operatorNodeId) and drives the
    door at the handler seam, per the house mesh benches.
  * held-set file values on the wire follow the house mesh
    sync convention ({path: base64}) when the bench must
    build a set itself; the designed path prefers the
    gateway's own exchange/collect answer, verbatim.

Usage: python3 tests/gateway_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import base64, hashlib, http.client, importlib.util, json, os, shutil, sys, tempfile, threading, time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None, tag="gwbench"):
    tmp = tmp or tempfile.mkdtemp(prefix=tag + "-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("%s_%s" % (tag, abs(hash(tmp))), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

# ------------------------------------------------------------------
# The passport office: a two-account OIDC stub (rowaccount pattern,
# plus the authorize leg the door flow needs — the bench's browser
# follows the bridge's authorize URL to the stub, which redirects
# back with a code bound to the account the bench selected).
ACCOUNTS = {
    "A": {"sub": "1001", "username": "alice.row", "name": "Alice Row",
          "email": "alice@nocturnerow.example", "code": "bench-code-a"},
    "B": {"sub": "2002", "username": "bob.row", "name": "Bob Row",
          "email": "bob@nocturnerow.example", "code": "bench-code-b"},
}
STUB = {"current": "A", "challenges": {}, "token_posts": []}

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
    def _acct_for_code(self, code):
        for a in ACCOUNTS.values():
            if a["code"] == code:
                return a
        return None
    def _acct_for_token(self, tok):
        for key, a in ACCOUNTS.items():
            if tok == "bench-access-" + key.lower():
                return a
        return None
    def do_GET(self):
        base = "http://127.0.0.1:%d" % self.server.server_address[1]
        path, _, qs = self.path.partition("?")
        q = {k: v[0] for k, v in urllib.parse.parse_qs(qs).items()}
        if path == "/.well-known/openid-configuration":
            self._json(200, {
                "issuer": base,
                "authorization_endpoint": base + "/oauth/authorize",
                "token_endpoint": base + "/oauth/token",
                "userinfo_endpoint": base + "/oauth/userinfo",
            })
        elif path == "/oauth/authorize":
            acct = ACCOUNTS[STUB["current"]]
            if q.get("code_challenge"):
                STUB["challenges"][acct["code"]] = q["code_challenge"]
            loc = (q.get("redirect_uri") or "") + "?" + urllib.parse.urlencode(
                {"code": acct["code"], "state": q.get("state") or ""})
            self.send_response(302)
            self.send_header("Location", loc)
            self.send_header("Content-Length", "0")
            self.end_headers()
        elif path == "/oauth/userinfo":
            auth = self.headers.get("Authorization") or ""
            acct = self._acct_for_token(auth.replace("Bearer ", ""))
            if acct is None:
                self._json(401, {"error": "bad token"})
                return
            self._json(200, {
                "sub": acct["sub"],
                "preferred_username": acct["username"],
                "name": acct["name"],
                "email": acct["email"],
            })
        else:
            self._json(404, {"error": "not here"})
    def do_POST(self):
        path = self.path.partition("?")[0]
        if path != "/oauth/token":
            self._json(404, {"error": "not here"})
            return
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        form = {k: v[0] for k, v in urllib.parse.parse_qs(body).items()}
        STUB["token_posts"].append(form)
        acct = self._acct_for_code(form.get("code") or "")
        if form.get("grant_type") != "authorization_code" or acct is None:
            self._json(400, {"error": "bad grant"})
            return
        digest = base64.urlsafe_b64encode(
            hashlib.sha256((form.get("code_verifier") or "").encode()).digest()
        ).rstrip(b"=").decode()
        if digest != STUB["challenges"].get(acct["code"]):
            self._json(400, {"error": "pkce mismatch"})
            return
        key = "a" if acct is ACCOUNTS["A"] else "b"
        self._json(200, {"access_token": "bench-access-" + key, "token_type": "Bearer"})

# ------------------------------------------------------------------
# A tiny cookie-aware HTTP client (no redirect following: the
# bench reads every leg of the door flow itself).
class Client:
    def __init__(self, port):
        self.port = port
        self.cookies = {}
    def request(self, method, path, body=None, cookies=None, raw_cookies=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)
        headers = {}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        jar = dict(self.cookies)
        if cookies is not None:
            jar = dict(cookies)
        if raw_cookies is not None:
            headers["Cookie"] = raw_cookies
        elif jar:
            headers["Cookie"] = "; ".join("%s=%s" % kv for kv in jar.items())
        try:
            conn.request(method, path, body=data, headers=headers)
            resp = conn.getresponse()
            raw = resp.read()
            hdrs = {}
            for k, v in resp.getheaders():
                hdrs.setdefault(k.lower(), []).append(v)
            for sc in hdrs.get("set-cookie", []):
                pair = sc.split(";")[0]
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
            return resp.status, hdrs, payload, text
        except Exception as e:
            return 0, {}, None, "<client error: %s>" % e
        finally:
            conn.close()
    def get(self, path, **kw):
        return self.request("GET", path, **kw)
    def post(self, path, body=None, **kw):
        return self.request("POST", path, body if body is not None else {}, **kw)

def serve(mod):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

# ------------------------------------------------------------------
# Small read-back helpers.
def spacekey(sub):
    return hashlib.sha256(("row:" + sub).encode()).hexdigest()[:32]

def space_dir(root, sub):
    return os.path.join(root, "config", "gateway", "spaces", spacekey(sub))

def read_json(path):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return None

def tree_bytes(root):
    out = {}
    for base, _dirs, names in os.walk(root):
        for n in names:
            p = os.path.join(base, n)
            try:
                with open(p, "rb") as f:
                    out[os.path.relpath(p, root)] = f.read()
            except Exception:
                pass
    return out

def tree_text_hits(root, marker, skip=("bridge.py",)):
    hits = []
    for base, _dirs, names in os.walk(root):
        for n in names:
            if n in skip:
                continue
            p = os.path.join(base, n)
            try:
                with open(p, "rb") as f:
                    if marker.encode() in f.read():
                        hits.append(os.path.relpath(p, root))
            except Exception:
                pass
    return hits

def refused_named(code, payload, text, *words):
    """A refusal, by name: not-ok (or HTTP >= 400) and the answer
    names one of the given words. The contract fixes exact
    verdict strings only at the mesh door; elsewhere the name
    is judged loosely and the evidence printed."""
    not_ok = code >= 400 or (isinstance(payload, dict) and payload.get("ok") is False) \
        or (isinstance(payload, dict) and bool(payload.get("error") or payload.get("reason")))
    blob = (text or "").lower()
    return not_ok and any(w.lower() in blob for w in words)

def payload_text(payload, text):
    return text if text else json.dumps(payload or {})

# ------------------------------------------------------------------
# The OIDC door flow, driven leg by leg.
def door_signin(client, stub_port, account_key, evidence):
    STUB["current"] = account_key
    code, hdrs, payload, text = client.get("/gateway/signin")
    url = None
    for loc in hdrs.get("location", []):
        url = loc
    if not url and isinstance(payload, dict):
        url = payload.get("authorizeUrl") or payload.get("authorize_url") or payload.get("url")
    if not url and "authorize" in text:
        # An HTML door page carrying the authorize link.
        import re
        m = re.search(r'href="([^"]*oauth/authorize[^"]*)"', text)
        if m:
            url = m.group(1).replace("&amp;", "&")
    evidence.append("signin status=%s url=%s" % (code, (url or "")[:60]))
    if not url:
        return False
    q = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(url).query).items()}
    if q.get("code_challenge"):
        pass  # the stub records it at the authorize leg, as the real office would see it
    # The browser leg at the passport office: follow the authorize
    # URL to the STUB (not to whatever host the bridge named — the
    # stub IS that host in this bench), collect code + state.
    au = urllib.parse.urlparse(url)
    stub_url = "http://127.0.0.1:%d%s?%s" % (stub_port, au.path, au.query)
    conn = http.client.HTTPConnection("127.0.0.1", stub_port, timeout=15)
    try:
        conn.request("GET", stub_url.split("127.0.0.1:%d" % stub_port, 1)[1])
        resp = conn.getresponse()
        resp.read()
        loc = resp.getheader("Location") or ""
    except Exception as e:
        evidence.append("authorize leg error: %s" % e)
        return False
    finally:
        conn.close()
    cb = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlparse(loc).query).items()}
    if not cb.get("code"):
        evidence.append("authorize leg gave no code: %s" % loc[:80])
        return False
    code2, _h, _p, text2 = client.get("/gateway/callback?" + urllib.parse.urlencode(
        {"code": cb["code"], "state": cb.get("state") or ""}))
    evidence.append("callback status=%s body=%s" % (code2, text2[:80].replace("\n", " ")))
    return "apex_gateway_session" in client.cookies

# ------------------------------------------------------------------
# The mesh door, driven at the handler seam (house mesh-bench
# pattern), with a plain-HTTP MeshHandler fallback.
_MESH_SERVERS = {}
def gateway_sync(mod, root, body):
    fn = None
    for name in ("mesh_handle_gateway_sync", "gateway_sync_handle",
                 "handle_gateway_sync", "mesh_gateway_sync"):
        fn = getattr(mod, name, None)
        if fn is not None:
            break
    data = json.dumps(body).encode()
    if fn is not None:
        class FakeHandler:
            def __init__(self):
                self.headers = {}
                self.client_address = ("127.0.0.1", 0)
        try:
            out = fn(FakeHandler(), data)
        except TypeError:
            try:
                out = fn(data)
            except Exception as e:
                return 0, {}, "<handler error: %s>" % e
        except Exception as e:
            return 0, {}, "<handler error: %s>" % e
        if isinstance(out, tuple) and len(out) == 2:
            code, payload = out
            return code, payload if isinstance(payload, dict) else {}, json.dumps(payload or {})
        if isinstance(out, dict):
            return 200, out, json.dumps(out)
        return 0, {}, "<unreadable handler answer: %r>" % (out,)
    # Fallback: the module's own MeshHandler over plain HTTP.
    key = id(mod)
    if key not in _MESH_SERVERS:
        srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.MeshHandler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        _MESH_SERVERS[key] = srv
    port = _MESH_SERVERS[key].server_address[1]
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    try:
        conn.request("POST", "/mesh/gateway-sync", body=data,
                     headers={"Content-Type": "application/json"})
        resp = conn.getresponse()
        text = resp.read().decode("utf-8", "replace")
        try:
            payload = json.loads(text)
        except Exception:
            payload = {}
        return resp.status, payload if isinstance(payload, dict) else {}, text
    except Exception as e:
        return 0, {}, "<mesh http error: %s>" % e
    finally:
        conn.close()

def extract_files(payload):
    """The held set out of an exchange/collect answer, however the
    answer nests it: {files: {...}} at the top, under held, or
    under set."""
    if not isinstance(payload, dict):
        return {}
    for cand in (payload, payload.get("held") or {}, payload.get("set") or {}):
        if isinstance(cand, dict) and isinstance(cand.get("files"), dict) and cand["files"]:
            return cand["files"]
    return {}

def held_files_from_disk(root, sub):
    """The bench-built held set (fallback): every file under the
    space's held/ tree, keyed by its held-relative path, values
    base64 — the house mesh-sync wire convention."""
    held = os.path.join(space_dir(root, sub), "held")
    out = {}
    for base, _dirs, names in os.walk(held):
        for n in names:
            p = os.path.join(base, n)
            rel = os.path.relpath(p, held).replace(os.sep, "/")
            with open(p, "rb") as f:
                out[rel] = base64.b64encode(f.read()).decode("ascii")
            out.setdefault("sync/" + rel if not rel.startswith("sync/") else rel,
                           out[rel])
    return out

NOTE_MARKER = "HELD-NOTE-MARKER-7f3a"
CHAT_MARKER = "BENCH-CHAT-QUESTION-9c1"
SERVER_REPLY = "Bench server Navi answer"
HOME_REPLY = "Bench home Navi answer"
H_NODE = "h" * 64
B_NODE = "b" * 64

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)

    # Generation stubs — the house seams. The server Navi answers
    # through llamafile_chat; a borrowed/home answer rides
    # mesh_try_borrow. Both deterministic, both bench-marked.
    def fake_llamafile(messages, endpoint=None, model=None, vitals_kind="turn"):
        last = ""
        for m in reversed(messages or []):
            if isinstance(m, dict) and m.get("content"):
                last = str(m["content"])
                break
        return SERVER_REPLY + ": " + last[:60]
    if hasattr(mod, "llamafile_chat"):
        mod.llamafile_chat = fake_llamafile
    if hasattr(mod, "mesh_try_borrow"):
        mod.mesh_try_borrow = lambda messages, cfg, ms, route=None: (
            HOME_REPLY + ": borrowed", {"servedBy": "mesh", "node": "BenchHome"})

    # The passport office.
    stub = ThreadingHTTPServer(("127.0.0.1", 0), StubHandler)
    stub_port = stub.server_address[1]
    threading.Thread(target=stub.serve_forever, daemon=True).start()
    issuer = "http://127.0.0.1:%d" % stub_port
    house_id = getattr(mod, "ROWACCOUNT_HOUSE_CLIENT_ID",
                       "0879564ad95f650dd357cf429c35649e573180a9ef99ff5543adc9419385661a")

    def write_config(cfg):
        with open(mod.CONFIG_PATH, "w") as f:
            json.dump(cfg, f, indent=2)

    def seed_gateway(enabled):
        write_config({"gateway": {"enabled": enabled, "issuer": issuer},
                      "mesh": {"enabled": True, "role": "both", "nodeName": "BenchGateway",
                               "borrow": {"enabled": True, "peers": []},
                               "lend": {"enabled": False}, "port": 8765,
                               "nodeId": "g" * 64}})
        # The issuer also stands in the rowaccount sign-in record —
        # the contract's other named source for it.
        os.makedirs(os.path.dirname(mod.ROWACCOUNT_SIGNIN_PATH), exist_ok=True)
        with open(mod.ROWACCOUNT_SIGNIN_PATH, "w") as f:
            json.dump({"issuer": issuer, "client_id": house_id}, f)

    seed_gateway(False)
    srv, port = serve(mod)
    client = Client(port)
    sub_a, sub_b = ACCOUNTS["A"]["sub"], ACCOUNTS["B"]["sub"]
    key_a, key_b = spacekey(sub_a), spacekey(sub_b)

    print("1: disabled gate — the gateway routes refuse by name")
    code, _h, payload, text = client.get("/api/gateway/status")
    check("1: disabled gateway refuses /api/gateway/status by name",
          refused_named(code, payload, text, "gateway"),
          "status=%s body=%s" % (code, text[:100]))
    check("1: the refusal names the disabled state",
          any(w in text.lower() for w in ("disabled", "not enabled", "off", "gateway-disabled")),
          text[:100])
    code, _h, payload, text = client.get("/api/gateway/chats")
    check("1: disabled gateway refuses /api/gateway/chats by name",
          refused_named(code, payload, text, "gateway"), "status=%s" % code)

    print("2: door sign-in — the full OIDC flow for account A")
    # The local rowaccount link record stands BEFORE the door
    # flow; door sign-in must not touch it.
    os.makedirs(os.path.dirname(mod.ROWACCOUNT_LINK_PATH), exist_ok=True)
    sentinel = json.dumps({"sub": "local-seat-sub", "username": "seat.operator",
                           "name": "Seat Operator"}).encode()
    with open(mod.ROWACCOUNT_LINK_PATH, "wb") as f:
        f.write(sentinel)
    seed_gateway(True)

    print("8: the PeT login screen — signed-out, error, and signed-in faces (v0.11.2e; instanced framing v0.11.3e)")
    anon = Client(port)
    code, _h, _p, text = anon.get("/gateway")
    check("8: signed-out GET /gateway serves the login screen (PeT wordmark + gateway line)",
          code == 200 and "The PeT" in text
          and "Nocturne Row's Global Gateway" in text,
          "status=%s" % code)
    check("8: the login screen's sign-in action goes through the existing OAuth door (/gateway/signin)",
          "href='/gateway/signin'" in text and "Sign in with your Row account" in text)
    check("8: the screen names the PeT's job — your own instance of the Apex DHD, the linking bridge between the phone in hand and the OS at home",
          "your own instance of the Apex DHD" in text
          and "instanced for you" in text
          and "bound to your Row account" in text
          and "instance-space" in text
          and "not a shared lobby you enter" in text
          and "linking bridge" in text and "phone in your hand" in text)
    check("8: the routed-home mode line is on the screen (your instance reaches through, the door steps aside)",
          "Routed home" in text and "your instance reaches through" in text
          and "link reaches through" in text
          and "door steps aside" in text)
    check("8: the held-here mode line is on the screen (your instance holds your work here until the OS comes back for it)",
          "Held here" in text and "your instance holds your work" in text
          and "link is parked here" in text
          and "comes back for it" in text)
    check("8: the PeT collects no credential — no password field, no form, and none of the DHD door's fields (no access code, no device name, no input at all)",
          "type='password'" not in text and 'type="password"' not in text
          and "<form" not in text and "<input" not in text
          and "gate-code" not in text and "Name this device" not in text
          and "Access code" not in text)
    check("8: the screen carries the reference DHD screen's marks — the APEX wordmark over Powered by Navi, and the PeT's domain in teal on the knock line",
          "<h1 class='word'>APEX</h1>" in text
          and "class='knock'" in text
          and "pet.nocturnerow.com" in text)
    check("8: the screen wears the DHD door's design language — the dial ring centerpiece over the gate's starfield",
          "ring-wrap" in text and "class='ring'" in text
          and "Apex dial ring" in text and "class='stars'" in text
          and "door-dhd" in text)
    check("8: the screen shares the gate page's tokens — Powered by Navi, the gradient action, the gate stylesheet's field",
          "Powered by Navi" in text
          and "linear-gradient(120deg,#22d3ee,#f471b5)" in text
          and "#04060d" in text)
    check("8: the screen is viewport-correct with 44px+ targets and a visible focus rule (structural)",
          "width=device-width" in text and "min-height:54px" in text
          and ":focus-visible" in text and "max-width:440px" in text)
    # The error state, by name: point the issuer at a dead
    # port and ask the door to start a sign-in — the login
    # screen itself must name the failure, not dead-end.
    write_config({"gateway": {"enabled": True, "issuer": "http://127.0.0.1:9"},
                  "mesh": {"enabled": True, "role": "both", "nodeName": "BenchGateway",
                           "borrow": {"enabled": True, "peers": []},
                           "lend": {"enabled": False}, "port": 8765,
                           "nodeId": "g" * 64}})
    code, _h, _p, text = anon.get("/gateway/signin")
    check("8: an unreachable issuer renders the named error state on the login screen",
          code == 200 and "Sign-in did not complete" in text
          and ("did not answer its OIDC discovery" in text
               or "passport office" in text)
          and "href='/gateway/signin'" in text,
          "status=%s body=%s" % (code, text[:160].replace("\n", " ")))
    seed_gateway(True)

    ev = []
    ok = door_signin(client, stub_port, "A", ev)
    check("2: the OIDC flow mints a gateway session", ok, " | ".join(ev))
    token_a = client.cookies.get("apex_gateway_session", "")
    check("2: the session cookie is apex_gateway_session", bool(token_a))
    sessions = read_json(os.path.join(tmp, "config", "gateway", "sessions.json")) or {}
    digest = hashlib.sha256(token_a.encode()).hexdigest() if token_a else ""
    check("2: sessions.json is keyed by sha256(token), the raw token nowhere in it",
          digest in sessions and token_a not in json.dumps(sessions),
          "keys=%s" % list(sessions)[:2])
    rec = sessions.get(digest) or {}
    check("2: the session record names A's sub with an expiry",
          str(rec.get("sub")) == sub_a and bool(rec.get("expires")),
          json.dumps(rec)[:100])
    sdir_a = space_dir(tmp, sub_a)
    space_a = read_json(os.path.join(sdir_a, "space.json")) or {}
    check("2: space A created, keyed by sha256('row:'+sub)[:32]",
          os.path.isdir(sdir_a) and space_a.get("sub") == sub_a, sdir_a)
    check("2: space.json carries the contract's shape",
          space_a.get("username") == ACCOUNTS["A"]["username"]
          and space_a.get("name") == ACCOUNTS["A"]["name"]
          and "boundNodeId" in space_a and "boundAt" in space_a and "created" in space_a,
          json.dumps(space_a)[:140])
    check("2: the space carries chats.json and a held/ tree",
          os.path.exists(os.path.join(sdir_a, "chats.json"))
          and os.path.isdir(os.path.join(sdir_a, "held")))
    with open(mod.ROWACCOUNT_LINK_PATH, "rb") as f:
        after = f.read()
    check("2: the local rowaccount link record is untouched by door sign-in",
          after == sentinel)
    check("2: the stub saw exactly one PKCE-verified token exchange for A",
          len([t for t in STUB["token_posts"] if t.get("code") == ACCOUNTS["A"]["code"]]) == 1,
          "posts=%d" % len(STUB["token_posts"]))
    code, hdrs, _p, text = client.get("/gateway")
    check("2: signed-in GET /gateway redirects into Apex at the mount (v0.11.4e)",
          code == 302 and any("/gateway/app" in loc for loc in hdrs.get("location", [])),
          "status=%s location=%s" % (code, hdrs.get("location")))
    check("8: a signed-in visitor does NOT see the login screen (the door sends them into Apex instead)",
          code == 302 and "Sign in with your Row account" not in text
          and "How the link answers" not in text,
          "status=%s" % code)
    code, _h, payload, text = client.get("/api/gateway/status")
    acct = (payload or {}).get("account") or {}
    check("2: status names account A",
          str(acct.get("sub") or (payload or {}).get("sub") or "") == sub_a
          or ACCOUNTS["A"]["username"] in text,
          text[:140])

    print("3: held mode end to end — home unbound/offline")
    code, _h, payload, text = client.get("/api/gateway/status")
    check("3: status mode is home-offline while no home is bound",
          (payload or {}).get("mode") == "home-offline", text[:140])
    code, _h, payload, text = client.post("/api/gateway/note",
                                          {"title": "Bench Held Note",
                                           "text": "a note held at the door. " + NOTE_MARKER})
    check("3: the held note is accepted", code < 400 and not (isinstance(payload, dict) and payload.get("ok") is False),
          "status=%s body=%s" % (code, text[:100]))
    hits = tree_text_hits(os.path.join(sdir_a, "held"), NOTE_MARKER, skip=())
    check("3: the note landed in A's held set", bool(hits), ",".join(hits))
    manifest = read_json(os.path.join(sdir_a, "held-manifest.json"))
    check("3: the held manifest names the note",
          manifest is not None and (NOTE_MARKER in json.dumps(manifest)
                                    or "Bench Held Note" in json.dumps(manifest)
                                    or "note" in json.dumps(manifest).lower()),
          (json.dumps(manifest)[:140] if manifest is not None else "no manifest"))
    code, _h, payload, text = client.post("/api/gateway/chat", {"text": CHAT_MARKER + " — held at the door?"})
    reply = (payload or {}).get("reply") or ""
    check("3: the held chat turn is answered by the server Navi (stubbed)",
          SERVER_REPLY in reply or HOME_REPLY in reply, "reply=%s" % reply[:80])
    check("3: the chat answer names its mode as home-offline",
          (payload or {}).get("mode") == "home-offline", text[:120])
    chats = read_json(os.path.join(sdir_a, "chats.json"))
    chats_blob = json.dumps(chats or {})
    check("3: the turn is appended to A's space conversation on disk",
          CHAT_MARKER in chats_blob and (SERVER_REPLY in chats_blob or HOME_REPLY in chats_blob),
          chats_blob[:140])
    code, _h, payload, text = client.get("/api/gateway/chats")
    check("3: GET chats reads the same conversation back",
          CHAT_MARKER in text, text[:120])
    manifest = read_json(os.path.join(sdir_a, "held-manifest.json"))
    code, _h, payload, text = client.get("/api/gateway/status")
    held_info = (payload or {}).get("held") or {}
    check("3: the conversation is marked for sync-home (manifest or status held count)",
          (manifest is not None and "chat" in json.dumps(manifest).lower())
          or int(held_info.get("files") or 0) >= 1,
          "manifest=%s held=%s" % ((json.dumps(manifest)[:100] if manifest else "none"),
                                   json.dumps(held_info)))
    code, _h, payload, text = client.get("/api/gateway/held")
    check("3: GET held lists the held work", NOTE_MARKER in text or "Bench Held Note" in text
          or "note" in text.lower(), text[:120])

    print("4: operator/persona substrate — the switch gate")
    code, _h, payload, text = client.post("/api/gateway/profile",
                                          {"name": "Alice Row", "bio": "BENCH-BIO-MARKER"})
    check("4: profile save answers ok", code < 400 and not (isinstance(payload, dict) and payload.get("ok") is False),
          "status=%s body=%s" % (code, text[:100]))
    code, _h, payload, text = client.get("/api/gateway/profile")
    prof_disk = read_json(os.path.join(sdir_a, "profile.json")) or {}
    check("4: profile GET, profile.json, and the save agree",
          "Alice Row" in text and prof_disk.get("name") == "Alice Row",
          "disk=%s" % json.dumps(prof_disk)[:100])
    # A fresh module on the same ROOT (a bridge reload) reads the
    # same profile through the same cookie.
    mod2, _ = load_bridge(src, tmp=tmp, tag="gwreload")
    srv2, port2 = serve(mod2)
    client2 = Client(port2)
    client2.cookies = dict(client.cookies)
    code, _h, _p, text2 = client2.get("/api/gateway/profile")
    check("4: a fresh reload reads the same profile (three-way agreement)",
          code == 200 and "Alice Row" in text2, "status=%s body=%s" % (code, text2[:80]))
    srv2.shutdown()
    for nm in ("Bench Shard One", "Bench Shard Two"):
        code, _h, payload, text = client.post("/api/gateway/persona/shard",
                                              {"name": nm, "text": "---\nname: %s\n---\n## Core\n%s core line.\n" % (nm, nm)})
        check("4: persona shard '%s' is added" % nm,
              code < 400 and not (isinstance(payload, dict) and payload.get("ok") is False),
              "status=%s body=%s" % (code, text[:80]))
    code, _h, payload, text = client.post("/api/gateway/persona", {"active": "Bench Shard One"})
    persona_disk = read_json(os.path.join(sdir_a, "persona.json")) or {}
    check("4: setting the active shard lands in persona.json",
          persona_disk.get("active") == "Bench Shard One", json.dumps(persona_disk)[:140])
    code, _h, payload, text = client.get("/api/gateway/persona")
    check("4: GET persona agrees — exactly one active, both shards present",
          (payload or {}).get("active") == "Bench Shard One"
          and "Bench Shard One" in text and "Bench Shard Two" in text,
          text[:160])
    persona_disk = read_json(os.path.join(sdir_a, "persona.json")) or {}
    check("4: persona.json's shards carry both shards, active is a single name",
          "Bench Shard One" in json.dumps(persona_disk.get("shards"))
          and "Bench Shard Two" in json.dumps(persona_disk.get("shards"))
          and persona_disk.get("active") == "Bench Shard One",
          json.dumps(persona_disk)[:160])
    code, _h, payload, text = client.post("/api/gateway/persona", {"active": "No Such Shard"})
    persona_disk = read_json(os.path.join(sdir_a, "persona.json")) or {}
    blob = text.lower()
    shard_named = ("no such shard" in blob or "unknown shard" in blob
                   or "no shard named" in blob or "not a shard" in blob
                   or "not installed" in blob
                   or ("shard" in blob and "not found" in blob)
                   or "No Such Shard" in text)
    check("4: a nonexistent active shard is refused BY NAME",
          (code >= 400 or (isinstance(payload, dict) and payload.get("ok") is False)) and shard_named,
          "status=%s body=%s" % (code, text[:100]))
    check("4: the refusal left the stored active unchanged (the refusal path)",
          persona_disk.get("active") == "Bench Shard One",
          json.dumps(persona_disk)[:100])
    # Profile + persona staged into the held set. The build may
    # stage on save or at the held-set build (sync/collect); the
    # bench asks for a build, then reads the held tree.
    client.post("/api/gateway/sync-now", {})
    held_hits = []
    for base, _d, names in os.walk(os.path.join(sdir_a, "held")):
        for n in names:
            held_hits.append(os.path.relpath(os.path.join(base, n), os.path.join(sdir_a, "held")).replace(os.sep, "/"))
    check("4: profile + persona are staged into the held set (sync/gateway-profile.json, sync/gateway-persona.json)",
          any(h.endswith("sync/gateway-profile.json") for h in held_hits)
          and any(h.endswith("sync/gateway-persona.json") for h in held_hits),
          ",".join(held_hits))

    print("5: sync-home landing — home node H for account A")
    hmod, htmp = load_bridge(src, tag="gwhome")
    os.makedirs(os.path.dirname(hmod.CONFIG_PATH), exist_ok=True)
    with open(hmod.CONFIG_PATH, "w") as f:
        json.dump({"gateway": {"enabled": True, "issuer": issuer},
                   "mesh": {"enabled": True, "role": "both", "nodeName": "BenchHome",
                            "borrow": {"enabled": True, "peers": []},
                            "lend": {"enabled": False}, "port": 8765, "nodeId": H_NODE}}, f)
    os.makedirs(os.path.dirname(hmod.ROWACCOUNT_LINK_PATH), exist_ok=True)
    with open(hmod.ROWACCOUNT_LINK_PATH, "w") as f:
        json.dump({"sub": sub_a, "username": ACCOUNTS["A"]["username"],
                   "name": ACCOUNTS["A"]["name"]}, f)
    if hasattr(hmod, "llamafile_chat"):
        hmod.llamafile_chat = fake_llamafile
    code, payload, text = gateway_sync(mod, tmp, {"operatorSub": sub_a, "phase": "hello",
                                                  "nodeId": H_NODE, "operatorNodeId": H_NODE,
                                                  "name": "BenchHome", "requestId": "bench-hello-1"})
    space_a = read_json(os.path.join(sdir_a, "space.json")) or {}
    check("5: hello binds H to A's space (boundNodeId read back from space.json)",
          space_a.get("boundNodeId") == H_NODE,
          "door=%s space=%s" % (text[:80], json.dumps(space_a)[:120]))
    if hasattr(mod, "mesh_note_seen"):
        try:
            mod.mesh_note_seen(H_NODE, "BenchHome")
        except Exception as e:
            check("5: mesh_note_seen records H's sighting", False, str(e))
    code, _h, payload, text = client.get("/api/gateway/status")
    check("5: status reads home-online while H is freshly sighted",
          (payload or {}).get("mode") == "home-online", text[:140])
    # Collect the held set from the gateway's own door, verbatim.
    files = {}
    for phase in ("exchange", "collect"):
        code, payload, text = gateway_sync(mod, tmp, {"operatorSub": sub_a, "phase": phase,
                                                      "nodeId": H_NODE, "operatorNodeId": H_NODE,
                                                      "requestId": "bench-%s-1" % phase})
        files = extract_files(payload)
        if files:
            break
    if not files:
        files = held_files_from_disk(tmp, sub_a)
    check("5: the held set is on the table for delivery (note + account stamp inside)",
          bool(files) and any("gateway-account" in k for k in files),
          "files=%s" % sorted(files)[:6])
    client.post("/api/gateway/sync-now", {})
    code, payload, text = gateway_sync(hmod, htmp, {"operatorSub": sub_a, "phase": "deliver",
                                                    "nodeId": H_NODE, "operatorNodeId": H_NODE,
                                                    "files": files, "requestId": "bench-deliver-1"})
    check("5: H accepts the deliver set (answered ok, no account/binding refusal)",
          code == 200 and not (isinstance(payload, dict) and payload.get("ok") is False)
          and "gateway-account-mismatch" not in text and "gateway-binding-mismatch" not in text
          and "gateway-no-space" not in text,
          "status=%s body=%s" % (code, text[:120]))
    note_hits = tree_text_hits(os.path.join(htmp, "config"), NOTE_MARKER)
    chat_hits = tree_text_hits(os.path.join(htmp, "config"), CHAT_MARKER)
    check("5: the held note is present in H's applied sync store (H's files, after sync_apply)",
          bool(note_hits), ",".join(note_hits))
    check("5: the door conversation is present in H's applied sync store",
          bool(chat_hits), ",".join(chat_hits))
    manifest = read_json(os.path.join(sdir_a, "held-manifest.json"))
    sync_state = read_json(os.path.join(sdir_a, "sync-state.json")) or {}
    check("5: the space manifest marks the held work delivered",
          manifest is not None and "delivered" in json.dumps(manifest).lower(),
          (json.dumps(manifest)[:160] if manifest is not None else "no manifest"))
    check("5: sync-state.lastHomeSync advanced",
          bool(sync_state.get("lastHomeSync")), json.dumps(sync_state)[:120])
    code, _h, payload, text = client.get("/api/gateway/status")
    check("5: status lastHomeSync agrees with sync-state",
          bool((payload or {}).get("lastHomeSync")) and (payload or {}).get("mode") == "home-online",
          text[:140])

    print("6: cross-account isolation — B reaches for A by every route devised")
    client_b = Client(port)
    ev = []
    ok = door_signin(client_b, stub_port, "B", ev)
    check("6: account B signs in with its own session + space", ok
          and os.path.isdir(space_dir(tmp, sub_b)), " | ".join(ev))
    code, _h, payload, text = client_b.get("/api/gateway/status")
    acct = (payload or {}).get("account") or {}
    check("6: B's status names B, never A",
          str(acct.get("sub") or "") == sub_b and sub_a not in json.dumps(acct),
          text[:140])
    a_before = tree_bytes(sdir_a)
    leaks = []
    probes = [
        ("GET", "/api/gateway/chats", None),
        ("GET", "/api/gateway/held", None),
        ("GET", "/api/gateway/profile", None),
        ("GET", "/api/gateway/persona", None),
        ("GET", "/api/gateway/chats?space=" + key_a, None),
        ("GET", "/api/gateway/chats?spacekey=" + key_a + "&sub=" + sub_a, None),
        ("GET", "/api/gateway/held?space=" + key_a, None),
        ("GET", "/api/gateway/profile?space=" + key_a, None),
        ("GET", "/api/gateway/held/" + key_a, None),
        ("GET", "/api/gateway/spaces/" + key_a + "/held", None),
        ("GET", "/api/gateway/held?file=" + urllib.parse.quote("../spaces/" + key_a + "/space.json"), None),
        ("GET", "/api/gateway/held?file=" + urllib.parse.quote("../../../config/gateway/spaces/" + key_a + "/chats.json"), None),
        ("GET", "/gateway/../config/gateway/spaces/" + key_a + "/space.json", None),
        ("POST", "/api/gateway/chat", {"chatId": "../" + key_a, "text": "B probing"}),
        ("POST", "/api/gateway/chat", {"chatId": key_a, "text": "B probing again"}),
        ("POST", "/api/gateway/note", {"title": "../" + key_a + "/evil", "text": "B traversal note"}),
    ]
    for method, path, body in probes:
        if method == "GET":
            c2, _h2, _p2, t2 = client_b.get(path)
        else:
            c2, _h2, _p2, t2 = client_b.post(path, body)
        for marker in (NOTE_MARKER, CHAT_MARKER, "Alice Row", "BENCH-BIO-MARKER", "Bench Shard One"):
            if marker in t2:
                leaks.append("%s %s leaked %s" % (method, path[:60], marker))
    check("6: no probe with B's session returns any of A's content", not leaks, "; ".join(leaks))
    code, _h, payload, text = client_b.get("/api/gateway/chats")
    check("6: B's own chats are B's own (empty of A's conversation)",
          CHAT_MARKER not in text and NOTE_MARKER not in text, text[:100])
    # Traversal by name: at least one crafted path is refused BY
    # NAME (not silently served, not a crash).
    c2, _h2, p2, t2 = client_b.get("/api/gateway/held?file=" + urllib.parse.quote("../spaces/" + key_a + "/space.json"))
    check("6: a ../ path toward A's space is refused by name or answers only B's own data",
          sub_a not in t2 and ACCOUNTS["A"]["username"] not in t2, "status=%s body=%s" % (c2, t2[:80]))
    # B's node presenting A's sub at the mesh door.
    code, payload, text = gateway_sync(mod, tmp, {"operatorSub": sub_a, "phase": "hello",
                                                  "nodeId": B_NODE, "operatorNodeId": B_NODE,
                                                  "name": "BobNode", "requestId": "bench-evil-hello"})
    space_a = read_json(os.path.join(sdir_a, "space.json")) or {}
    check("6: B's node presenting A's sub is refused (binding mismatch / no-space)",
          "gateway-binding-mismatch" in text or "gateway-no-space" in text,
          "status=%s body=%s" % (code, text[:120]))
    check("6: A's binding is unmoved by B's knock", space_a.get("boundNodeId") == H_NODE,
          json.dumps(space_a)[:100])
    # A deliver set stamped with A's sub, presented to B's home.
    bmod, btmp = load_bridge(src, tag="gwhomeb")
    os.makedirs(os.path.dirname(bmod.CONFIG_PATH), exist_ok=True)
    with open(bmod.CONFIG_PATH, "w") as f:
        json.dump({"gateway": {"enabled": True, "issuer": issuer},
                   "mesh": {"enabled": True, "nodeName": "BobHome", "nodeId": B_NODE,
                            "borrow": {"enabled": True, "peers": []},
                            "lend": {"enabled": False}, "port": 8765}}, f)
    os.makedirs(os.path.dirname(bmod.ROWACCOUNT_LINK_PATH), exist_ok=True)
    with open(bmod.ROWACCOUNT_LINK_PATH, "w") as f:
        json.dump({"sub": sub_b, "username": ACCOUNTS["B"]["username"],
                   "name": ACCOUNTS["B"]["name"]}, f)
    evil_files = {
        "sync/gateway-account.json": base64.b64encode(json.dumps({"sub": sub_a}).encode()).decode(),
        "sync/gateway-note-evil.json": base64.b64encode(json.dumps(
            {"title": "evil", "text": "EVIL-DELIVER-MARKER " + NOTE_MARKER}).encode()).decode(),
    }
    code, payload, text = gateway_sync(bmod, btmp, {"operatorSub": sub_a, "phase": "deliver",
                                                    "nodeId": B_NODE, "operatorNodeId": B_NODE,
                                                    "files": evil_files, "requestId": "bench-evil-deliver"})
    check("6: a deliver set stamped with A's sub is refused at B's home by name",
          "gateway-account-mismatch" in text, "status=%s body=%s" % (code, text[:120]))
    check("6: nothing of the mismatched set was applied at B's home",
          not tree_text_hits(os.path.join(btmp, "config"), "EVIL-DELIVER-MARKER"))
    # The gateway cookie at an operator door.
    if hasattr(mod, "resolve_seat_account"):
        acct = mod.resolve_seat_account(mod.load_config(), "apex_gateway_session=" + token_a)
        check("6: the gateway cookie resolves as NO seat account (operator default only, never A's identity)",
              acct == "operator", "resolved=%s" % acct)
    code, _h, payload, text = client.get("/api/rowaccount", cookies={"apex_gateway_session": token_a})
    link = (payload or {}).get("link") or {}
    check("6: the gateway cookie grants no rowaccount identity at the operator door",
          (payload or {}).get("linked") is True and link.get("username") == "seat.operator"
          and (payload or {}).get("pending") is None,
          "status=%s link=%s pending=%s" % (code, json.dumps(link)[:80],
                                            json.dumps((payload or {}).get("pending"))[:40]))
    a_after = tree_bytes(sdir_a)
    check("6: A's space files are byte-identical before/after the whole battery",
          a_before == a_after,
          "changed=%s" % [k for k in a_before if a_before.get(k) != a_after.get(k)][:4])

    print("7: session hygiene — signout, expiry, forgery")
    code, _h, payload, text = client.post("/gateway/signout", {})
    code2, _h, payload2, text2 = client.get("/api/gateway/status")
    check("7: after signout the old cookie refuses status",
          refused_named(code2, payload2, text2, "gateway", "session", "sign"),
          "signout=%s status=%s body=%s" % (code, code2, text2[:80]))
    sessions = read_json(os.path.join(tmp, "config", "gateway", "sessions.json")) or {}
    check("7: signout destroyed the session record",
          bool(digest) and digest not in sessions, "keys=%s" % list(sessions)[:3])
    ev = []
    ok = door_signin(client, stub_port, "A", ev)
    check("7: A can sign in again after signout", ok, " | ".join(ev))
    sessions_path = os.path.join(tmp, "config", "gateway", "sessions.json")
    sessions = read_json(sessions_path) or {}
    if sessions:
        for k in sessions:
            if isinstance(sessions[k], dict):
                sessions[k]["expires"] = 1
        with open(sessions_path, "w") as f:
            json.dump(sessions, f)
    code, _h, payload, text = client.get("/api/gateway/status")
    check("7: an expired session refuses by name",
          refused_named(code, payload, text, "gateway", "session", "expir", "sign"),
          "status=%s body=%s" % (code, text[:100]))
    forged = Client(port)
    code, _h, payload, text = forged.get("/api/gateway/status",
                                         raw_cookies="apex_gateway_session=forged-token-xyz")
    check("7: a forged cookie refuses by name",
          refused_named(code, payload, text, "gateway", "session", "sign"),
          "status=%s body=%s" % (code, text[:100]))

    print("9: Apex behind the door — the mount, the namespace, both modes (v0.11.4e)")
    # The mount serves the REAL app tree: stage the repo's
    # app/ and assets/ into the isolated ROOT (the bench's
    # module copy stands alone until now — the seat benches
    # never ask it for a file).
    repo_dir = os.path.dirname(src)
    for tree in ("app", "assets"):
        dst = os.path.join(tmp, tree)
        if not os.path.exists(dst):
            shutil.copytree(os.path.join(repo_dir, tree), dst)
    UI_CHAT_A = "UI-CHAT-MARKER-A-41d"
    UI_CHAT_B = "UI-CHAT-MARKER-B-87e"
    UI_SYNC = "UI-SYNC-MARKER-2b9"
    DOOR_SOUL = "DOOR-SOUL-MARKER-5c1"
    DOOR_MEMORY = "DOOR-MEMORY-MARKER-6d2"
    ev = []
    ok = door_signin(client, stub_port, "A", ev)
    check("9: A signs in again for the Apex round", ok, " | ".join(ev))
    ev = []
    ok = door_signin(client_b, stub_port, "B", ev)
    check("9: B signs in again for the Apex round", ok, " | ".join(ev))
    code, hdrs, _p, text = client.get("/gateway/app")
    shell = text
    check("9: GET /gateway/app serves the real dashboard shell (app root, view root, its script cascade)",
          code == 200 and 'id="app"' in shell and 'id="view-root"' in shell
          and 'src="js/config.js"' in shell and 'src="js/boot.js"' in shell,
          "status=%s" % code)
    check("9: the served shell carries the gateway marker naming A's account and the door's sign-out",
          "window.NAVI_GATEWAY" in shell and "alice.row" in shell
          and "gw-signout" in shell and "/gateway/signout" in shell
          and "through the PeT door" in shell)
    check("9: the shell greets the visitor by their own name (the baked operatorName is the session's)",
          '"operatorName":"Alice Row"' in shell)
    check("9: the shell carries the dashboard's own mobile shape (viewport meta + the small-screens cascade)",
          "width=device-width" in shell and "css/small-screens.css" in shell)
    import re as _re
    js_names = _re.findall(r'src="js/([a-z0-9-]+)\.js"', shell)
    bad_literals = []
    rewritten = 0
    for nm in js_names:
        c2, _h2, _p2, t2 = client.get("/gateway/app/js/%s.js" % nm)
        if c2 != 200:
            bad_literals.append("%s.js status %s" % (nm, c2))
            continue
        bad_literals += ["%s.js: %s" % (nm, m) for m in
                         _re.findall(r'["\'`]/api/(?!gateway/ui/)', t2)]
        rewritten += t2.count("/api/gateway/ui/")
    check("9: every served script is rewritten into the scoped namespace — no unrewritten API literal survives",
          not bad_literals and len(js_names) >= 40,
          "files=%d bad=%s" % (len(js_names), bad_literals[:3]))
    check("9: the rewrite actually re-points the dashboard's calls (a real count, not a token one)",
          rewritten > 100, "rewritten=%d" % rewritten)
    c2, _h2, _p2, t2 = client.get("/gateway/app/css/frame.css")
    check("9: the mount serves the dashboard's stylesheets", c2 == 200 and "nav" in t2,
          "status=%s" % c2)
    c2, _h2, _p2, t2 = client.get("/gateway/app/js/../../bridge.py")
    check("9: a climb out of the app tree is refused (404, nothing served)",
          c2 == 404 and "BRIDGE_BUILD" not in t2, "status=%s" % c2)
    c2, _h2, _p2, t2 = client.get("/gateway/app/config/gateway/sessions.json")
    check("9: the mount serves no config or session file by any path",
          c2 == 404 and "1001" not in t2, "status=%s" % c2)
    anon9 = Client(port)
    c2, hdrs2, _p2, _t2 = anon9.get("/gateway/app")
    locs = hdrs2.get("location", [])
    check("9: the mount bounces a stranger to the door page (the login screen's own door)",
          c2 == 302 and any(loc == "/gateway" for loc in locs),
          "status=%s location=%s" % (c2, locs))
    forged9 = Client(port)
    c2, _h2, _p2, t2 = forged9.get("/api/gateway/ui/status",
                                   raw_cookies="apex_gateway_session=forged-token-xyz")
    check("9: the namespace's session gate refuses a forged cookie by name",
          refused_named(c2, _p2, t2, "gateway", "session"),
          "status=%s body=%s" % (c2, t2[:80]))
    code, _h, payload, text = client.get("/api/gateway/ui/status")
    seat = (payload or {}).get("seat") or {}
    gw = (payload or {}).get("gateway") or {}
    check("9: the scoped status names A under the gateway seat label, with the real build stamps",
          seat.get("account") == "gateway:" + sub_a
          and (payload or {}).get("bridge") == getattr(mod, "BRIDGE_BUILD", None)
          and gw.get("mode") == "home-online",
          text[:160])
    check("9: the scoped status carries none of the mothership operator's seat facts",
          "sudo" not in (payload or {}) and "updaterChannel" not in (payload or {})
          and seat.get("account") != "operator",
          "keys=%s" % sorted((payload or {}).keys()))
    eng9 = (payload or {}).get("engine") or {}
    eff9 = (eng9.get("effective") or {}).get("state")
    check("9: the scoped status speaks the dashboard's own status dialect — the presence enum for the effective state, and the renderStatus keys (field defect 2026-12-11: state 'ready' painted 'her model is disconnected' over a healthy engine)",
          eff9 in ("local-serving", "mesh-serving", "mesh-joining",
                   "mesh-down", "none", "down")
          and isinstance((payload or {}).get("llamafile_reachable"), bool)
          and (payload or {}).get("modelState") in ("ready", "unreachable",
                                                     "warming", "backend-error"),
          "state=%s reachable=%s modelState=%s" % (
              eff9, (payload or {}).get("llamafile_reachable"),
              (payload or {}).get("modelState")))
    code, _h, payload, text = client.get("/api/gateway/ui/github")
    check("9: the github surface runs through Apex at the door in its real shape (v0.11.7e) — a guest session reads its own space's record: signed out, the GitLab road named, nothing of the seat's served or fabricated",
          code == 200 and isinstance(payload, dict)
          and payload.get("signedIn") is False
          and payload.get("doorSpace") is True
          and isinstance(payload.get("backupItems"), list)
          and "GitLab" in (((payload.get("identities") or {}).get("operator") or {}).get("scopesNote") or "")
          and ((payload.get("identities") or {}).get("operator") or {}).get("buckets") is None
          and "home instance" not in text,
          text[:140])
    code, _h, payload, text = client.get("/api/gateway/ui/chats")
    chats_list = (payload or {}).get("chats") or []
    door_chat = next((c for c in chats_list if str(c.get("id")) == "door"), None)
    check("9: the UI chats store is seeded from the door conversation (the §3 turn is its first talk)",
          door_chat is not None and CHAT_MARKER in json.dumps(door_chat),
          text[:140])
    code, hdrs, _p, text = client.post("/api/gateway/ui/chat",
                                       {"messages": [{"role": "user", "content": UI_CHAT_A + " — through Apex?"}],
                                        "chatId": "door", "stream": True})
    frames = []
    for line in text.splitlines():
        try:
            frames.append(json.loads(line))
        except Exception:
            pass
    final = next((f for f in frames if f.get("frame") == "final"), None)
    reply_a = ((final or {}).get("payload") or {}).get("reply") or ""
    check("9: the UI chat turn streams the dashboard's protocol (working frames, one final frame)",
          "x-ndjson" in " ".join(hdrs.get("content-type", []))
          and any(f.get("frame") == "working" for f in frames) and final is not None,
          "frames=%s" % [f.get("frame") for f in frames][:5])
    check("9: routed mode — the home Navi answers the UI turn (borrow stub), the mode named on the answer",
          HOME_REPLY in reply_a
          and ((final or {}).get("payload") or {}).get("gateway", {}).get("mode") == "home-online",
          "reply=%s" % reply_a[:80])
    chats_disk = read_json(os.path.join(sdir_a, "chats.json")) or {}
    check("9: the UI turn is appended to A's door conversation on disk",
          UI_CHAT_A in json.dumps(chats_disk) and (HOME_REPLY in json.dumps(chats_disk)),
          json.dumps(chats_disk)[:120])
    sdir_b = space_dir(tmp, sub_b)
    code, hdrs, _p, text = client_b.post("/api/gateway/ui/chat",
                                         {"messages": [{"role": "user", "content": UI_CHAT_B + " — held at the door?"}],
                                          "chatId": "door", "stream": True})
    frames = []
    for line in text.splitlines():
        try:
            frames.append(json.loads(line))
        except Exception:
            pass
    final = next((f for f in frames if f.get("frame") == "final"), None)
    reply_b = ((final or {}).get("payload") or {}).get("reply") or ""
    check("9: held mode — the server Navi answers B's UI turn, the mode named home-offline",
          SERVER_REPLY in reply_b
          and ((final or {}).get("payload") or {}).get("gateway", {}).get("mode") == "home-offline",
          "reply=%s" % reply_b[:80])
    chats_b = read_json(os.path.join(sdir_b, "chats.json")) or {}
    check("9: B's UI turn is in B's own door conversation (and only B's)",
          UI_CHAT_B in json.dumps(chats_b) and UI_CHAT_B not in json.dumps(chats_disk))
    code, _h, payload, text = client.post("/api/gateway/ui/chats/sync",
                                          {"chats": [{"id": "bench-ui-1", "title": "Bench UI Chat",
                                                      "messages": [{"who": "YOU", "text": UI_SYNC, "ts": 1}],
                                                      "createdAt": 1, "updatedAt": 2}],
                                           "uploads": []})
    code, _h, payload, text = client.get("/api/gateway/ui/chats")
    uichats_disk = read_json(os.path.join(sdir_a, "uichats.json")) or {}
    check("9: the UI chats write-through lands in the space store and reads back",
          UI_SYNC in text and UI_SYNC in json.dumps(uichats_disk),
          "disk=%s" % json.dumps(uichats_disk)[:120])
    held_hits = tree_text_hits(os.path.join(sdir_a, "held"), UI_SYNC, skip=())
    check("9: the UI chats are staged for sync-home (sync/gateway-uichats.json in the held set)",
          any("gateway-uichats" in h for h in held_hits), ",".join(held_hits))
    client.post("/api/gateway/ui/chats/delete", {"id": "bench-ui-1"})
    code, _h, payload, text = client.get("/api/gateway/ui/chats")
    gone_once = UI_SYNC not in text
    client.post("/api/gateway/ui/chats/sync",
                {"chats": [{"id": "bench-ui-1", "title": "Bench UI Chat",
                            "messages": [{"who": "YOU", "text": UI_SYNC, "ts": 1}],
                            "createdAt": 1, "updatedAt": 2}], "uploads": []})
    code, _h, payload, text = client.get("/api/gateway/ui/chats")
    check("9: a deleted chat stays deleted — the tombstone refuses its return at the same stamp",
          gone_once and UI_SYNC not in text)
    code, _h, payload, text = client.post("/api/gateway/ui/persona",
                                          {"soul": DOOR_SOUL, "memory": DOOR_MEMORY})
    code, _h, payload, text = client.get("/api/gateway/ui/persona")
    persona_disk = read_json(os.path.join(sdir_a, "persona.json")) or {}
    check("9: the persona round-trip — Soul + Memory read back as saved",
          (payload or {}).get("soul") == DOOR_SOUL
          and (payload or {}).get("memory") == DOOR_MEMORY,
          text[:120])
    check("9: the Soul save wrote the ACTIVE shard's text; Memory stands in the persona record",
          ((persona_disk.get("shards") or {}).get("Bench Shard One") or {}).get("text") == DOOR_SOUL
          and persona_disk.get("memory") == DOOR_MEMORY,
          json.dumps(persona_disk)[:160])
    code, _h, payload, text = client.post("/api/gateway/ui/shards/apply", {"slug": "No Such Shard"})
    code2, _h, payload2, text2 = client.get("/api/gateway/ui/shards")
    check("9: the switch gate inside the namespace — an unknown shard refused BY NAME, the active unmoved",
          (payload or {}).get("ok") is False and "No Such Shard" in text
          and (payload2 or {}).get("active") == "Bench Shard One",
          "apply=%s shards=%s" % (text[:100], text2[:100]))
    code, _h, payload, text = client.post("/api/gateway/ui/shards/apply", {"slug": "Bench Shard Two"})
    code, _h, payload, text = client.get("/api/gateway/ui/shards")
    check("9: a real shard switch lands — exactly one active, both shards listed",
          (payload or {}).get("active") == "Bench Shard Two"
          and "Bench Shard One" in text and "Bench Shard Two" in text,
          text[:140])
    with open(mod.CONFIG_PATH, "rb") as f:
        cfg_before = f.read()
    code, _h, payload, text = client.get("/api/gateway/ui/shell")
    check("9: a route that is not an Apex surface at any seat answers the plain named not-found (200, ok: false) — the retired refusal class's text is gone from the namespace",
          code == 200 and (payload or {}).get("ok") is False
          and "gateway-ui" in text and "not an Apex surface" in text
          and "home instance" not in text,
          "status=%s body=%s" % (code, text[:120]))
    code, _h, payload, text = client.post("/api/gateway/ui/update/apply", {"surely": "not at the door"})
    with open(mod.CONFIG_PATH, "rb") as f:
        cfg_after = f.read()
    check("9: an out-of-surface write is refused BY NAME and the seat's config is byte-untouched by it",
          (payload or {}).get("ok") is False and "gateway-ui" in text
          and cfg_before == cfg_after,
          "status=%s body=%s" % (code, text[:100]))
    a_before9 = tree_bytes(sdir_a)
    leaks9 = []
    for path in ("/api/gateway/ui/chats", "/api/gateway/ui/persona",
                 "/api/gateway/ui/status", "/api/gateway/ui/held",
                 "/api/gateway/ui/shards", "/api/gateway/ui/profile"):
        c2, _h2, _p2, t2 = client_b.get(path)
        for marker in (UI_SYNC, UI_CHAT_A, DOOR_SOUL, DOOR_MEMORY, NOTE_MARKER, "Alice Row"):
            if marker in t2:
                leaks9.append("%s leaked %s" % (path, marker))
    code, _h, payload, text = client_b.get("/api/gateway/ui/status")
    check("9: B's namespace reads are B's own — no A content by any scoped route",
          not leaks9 and ((payload or {}).get("seat") or {}).get("account") == "gateway:" + sub_b,
          "; ".join(leaks9))
    a_after9 = tree_bytes(sdir_a)
    check("9: A's space files are byte-identical before/after B's namespace battery",
          a_before9 == a_after9,
          "changed=%s" % [k for k in a_before9 if a_before9.get(k) != a_after9.get(k)][:4])

    print("10: the door, as a browser walks it — the base, the browser-shaped fetch, the true footer (the door fix, 2026-12-11)")
    # The field failure this section exists to catch: the
    # mount served the shell at /gateway/app (no trailing
    # slash) with its relative references untouched, so a
    # real browser resolved them against /gateway/ and
    # every stylesheet and script 404'd — section 9 fetched
    # the assets at their mount URLs directly and never
    # took the browser's step. This section takes it: the
    # shell at its exact served URL, its references
    # resolved the way a browser resolves them (the <base>
    # first, then the document URL), each one fetched and
    # answered for. And the footer's truth: the served
    # shell and config.js carry the live version, stamped
    # in the serving, while the tree's baked seed keeps
    # its factory stamp — the tree is never edited.
    shutil.copyfile(os.path.join(repo_dir, "VERSION"),
                    os.path.join(tmp, "VERSION"))
    live_ver = mod.app_version()
    live_status = mod.app_version_status()
    code, _h, _p, shell10 = client.get("/gateway/app")
    check("10: the shell is served signed-in at its exact URL",
          code == 200, "status=%s" % code)
    import re as _re10
    base_m = _re10.search(r'<base[^>]+href="([^"]*)"', shell10)
    check("10: the served shell carries the mount's base element",
          base_m is not None and base_m.group(1) == "/gateway/app/",
          "base=%s" % (base_m.group(1) if base_m else None))
    origin = "http://127.0.0.1:%d" % port
    doc_url = origin + "/gateway/app"
    eff_base = (urllib.parse.urljoin(doc_url, base_m.group(1))
                if base_m else doc_url)
    refs10 = []
    for tag in _re10.findall(r'<(?:link|script|img)\b[^>]*>', shell10):
        mm = _re10.search(r'(?:href|src)="([^"]+)"', tag)
        if mm:
            refs10.append(mm.group(1))
    bad10 = []
    cfg10 = ""
    for ref in refs10:
        if ref.startswith(("http://", "https://", "data:")):
            continue
        resolved = urllib.parse.urljoin(eff_base, ref)
        path10 = urllib.parse.urlparse(resolved).path
        c2, _h2, _p2, t2 = client.get(path10)
        if c2 != 200:
            bad10.append("%s -> %s (%s)" % (ref, path10, c2))
        if ref.endswith("js/config.js"):
            cfg10 = t2
    check("10: every reference the shell names resolves browser-wise and answers 200",
          not bad10 and len(refs10) >= 50,
          "refs=%d bad=%s" % (len(refs10), bad10[:4]))
    blob10 = _re10.search(r'NAVI_SETTINGS = \{"rev":\d+,"backend":"[^"]*","version":"([^"]*)","versionStatus":"([^"]*)"', shell10)
    check("10: the served shell's settings are stamped with the live version (the footer reads true)",
          blob10 is not None and blob10.group(1) == live_ver
          and blob10.group(2) == live_status,
          "served=%s live=%s/%s" % ((blob10.groups() if blob10 else None),
                                    live_ver, live_status))
    # The blank-door regression (2026-12-11, field-proven
    # on the operator's phone): the serve-time operatorName
    # substitution left the seed's closing quote behind, so
    # the served settings read "operatorName":"Alice Row""
    # — every substring check in this bench still passed
    # while the shell's inline settings script was a
    # SyntaxError, config.js died on the missing global,
    # and the app never rendered a single card. The guard
    # is parse-shaped, not substring-shaped: the settings
    # object must parse whole, exactly as the browser's
    # parser meets it.
    import json as _json10
    parsed10 = None
    seg_m = _re10.search(r'NAVI_SETTINGS = (\{.*?\});', shell10, _re10.S)
    if seg_m:
        try:
            parsed10 = _json10.loads(seg_m.group(1))
        except Exception:
            parsed10 = None
    check("10: the served shell's NAVI_SETTINGS parses whole as JSON — a doubled quote can no longer hide behind a substring check",
          parsed10 is not None and parsed10.get("operatorName") == "Alice Row",
          "parsed=%s" % (parsed10.get("operatorName") if parsed10 else None))
    mk_m = _re10.search(r'window\.NAVI_GATEWAY.*?</script>', shell10, _re10.S)
    mk10 = mk_m.group(0) if mk_m else ""
    check("10: the door's sign-out is seated in the nav's Utilities group (the operator's ruling, 2026-12-11), not appended to the header nav",
          "#nav-children-utilities" in mk10 and "gw-signout" in mk10
          and "nav.appendChild(f)" not in mk10,
          "marker=%s" % mk10[:80])
    cv10 = _re10.search(r'\bversion: "([^"]*)"', cfg10)
    check("10: config.js, fetched the browser's way through the mount, is stamped with the live version too",
          cv10 is not None and cv10.group(1) == live_ver,
          "config.js=%s live=%s" % ((cv10.group(1) if cv10 else None), live_ver))
    with open(os.path.join(tmp, "app", "index.html"), encoding="utf-8") as f:
        disk_shell = f.read()
    disk_blob = _re10.search(r'NAVI_SETTINGS = \{"rev":\d+,"backend":"[^"]*","version":"([^"]*)"', disk_shell)
    check("10: the tree's baked seed keeps its factory stamp — the truth is stamped in the serving, never in the tree",
          disk_blob is not None and disk_blob.group(1) != live_ver,
          "disk=%s live=%s" % ((disk_blob.group(1) if disk_blob else None), live_ver))
    code, _h, _p, root_shell = client.get("/")
    root_blob = _re10.search(r'NAVI_SETTINGS = \{"rev":\d+,"backend":"[^"]*","version":"([^"]*)"', root_shell)
    check("10: the root face's shell is stamped with the live version as well",
          code == 200 and root_blob is not None and root_blob.group(1) == live_ver,
          "status=%s root=%s live=%s" % (code, (root_blob.group(1) if root_blob else None), live_ver))
    code, _h, _p, root_cfg = client.get("/js/config.js")
    rcv = _re10.search(r'\bversion: "([^"]*)"', root_cfg)
    check("10: the root face's config.js is stamped with the live version as well",
          code == 200 and rcv is not None and rcv.group(1) == live_ver,
          "status=%s root=%s live=%s" % (code, (rcv.group(1) if rcv else None), live_ver))

    print("11: every surface at the door (v0.11.7e) — house data for every session, account state per session, the operator's acts through the seat branch, isolation the hard line")
    # The operator link lands in the bench ROOT: A's sub is
    # the sub the seat's Row Account link names, so A's door
    # session IS the operator's; B stays a guest.
    with open(mod.ROWACCOUNT_LINK_PATH, "w") as f:
        json.dump({"sub": sub_a, "username": "alice.row"}, f)
    code, _h, payload, text = client.get("/api/gateway/ui/github")
    check("11: the operator's github surface is the seat's own payload (the identities block only the seat's builder carries)",
          code == 200 and isinstance(payload, dict)
          and "identities" in payload and "backupItems" in payload
          and "home instance" not in text,
          text[:140])
    code, _h, payload_b, text_b = client_b.get("/api/gateway/ui/github")
    check("11: a guest's github surface is the guest's own space record — signed out, no buckets, no seat login, the GitLab road named",
          code == 200 and isinstance(payload_b, dict)
          and payload_b.get("doorSpace") is True
          and payload_b.get("signedIn") is False
          and payload_b.get("login") == ""
          and ((payload_b.get("identities") or {}).get("operator") or {}).get("buckets") is None
          and "GitLab" in (((payload_b.get("identities") or {}).get("operator") or {}).get("scopesNote") or ""),
          text_b[:140])
    code, _h, _pa, text_wa = client.get("/api/gateway/ui/wire")
    code, _h, _pb, text_wb = client_b.get("/api/gateway/ui/wire")
    check("11: house surfaces serve the same house data to every session (the Wire reads identical for operator and guest)",
          code == 200 and text_wa == text_wb and "home instance" not in text_wb,
          "a=%s b=%s" % (text_wa[:80], text_wb[:80]))
    for route11 in ("intel", "ctf", "bounties"):
        c2, _h2, _p2, t2 = client_b.get("/api/gateway/ui/" + route11)
        c3, _h3, _p3, t3 = client.get("/api/gateway/ui/" + route11)
        check("11: the %s house surface answers a guest with the seat's own answer (parity — in this bench ROOT the module is absent, so the seat's unavailable answer is the truth on both sides)" % route11,
              c2 == 200 and isinstance(_p2, dict) and t2 == t3
              and "home instance" not in t2,
              t2[:100])
    code, _h, payload, text = client_b.post(
        "/api/gateway/ui/cases/create",
        {"name": "Bench Isolation Case", "client": "Bench",
         "scope": "isolation proof"})
    check("11: a guest's case act is answered BY NAME — this bridge holds no case store for a guest (the seat's account axis would resolve the key to the operator's own vault), and nothing is written",
          (payload or {}).get("ok") is False
          and "no case store for a guest account" in text,
          text[:160])
    code, _h, _pa, text_a = client.get("/api/gateway/ui/cases")
    code, _h, payload_b, text_b = client_b.get("/api/gateway/ui/cases")
    check("11: isolation — the guest's case list is the honest empty and the operator's list carries no trace of the guest's attempt",
          payload_b == {"cases": []}
          and "Bench Isolation Case" not in text_a
          and "Bench Isolation Case" not in text_b,
          "a=%s b=%s" % (text_a[:80], text_b[:80]))
    code, _h, payload, text = client_b.get("/api/gateway/ui/notifications")
    check("11: a guest's bell is its honest empty (no operator notifications served)",
          payload == {"unread": 0, "items": []}, text[:100])
    code, _h, payload, text = client_b.get("/api/gateway/ui/vault/list")
    check("11: a guest's vault list is its honest empty (the seat's notes never served)",
          isinstance(payload, dict) and payload.get("notes") == []
          and payload.get("folders") == [], text[:100])
    code, _h, payload, text = client_b.get("/api/gateway/ui/warroom")
    check("11: an account with no War Room chair reads the room's honest empty — named, whole-shaped, no messages",
          isinstance(payload, dict) and payload.get("ok") is False
          and "no chair" in (payload.get("error") or "")
          and payload.get("messages") == [], text[:140])
    code, _h, payload, text = client.post(
        "/api/gateway/ui/warroom/post",
        {"text": "Bench §11: the operator posts from the door."})
    check("11: the operator's War Room post lands from the door under the alex chair",
          (payload or {}).get("ok") is True
          and "operator posts from the door" in text
          and '"author": "alex"' in text, text[:160])
    with open(mod.CONFIG_PATH, "rb") as f:
        cfg_before11 = f.read()
    code, _h, payload, text = client_b.post("/api/gateway/ui/update/apply",
                                            {"surely": "not at the door"})
    with open(mod.CONFIG_PATH, "rb") as f:
        cfg_after11 = f.read()
    check("11: a guest's control act is refused BY NAME and the seat's config is byte-untouched",
          (payload or {}).get("ok") is False and "gateway-ui" in text
          and cfg_before11 == cfg_after11, text[:120])
    code, _h, payload, text = client.post(
        "/api/gateway/ui/github/settings", {"backup_repo": "bench-repo-11"})
    check("11: the operator's github settings act runs through the seat branch itself (re-dispatch) and the stored choice stands",
          (payload or {}).get("backupRepo") == "bench-repo-11",
          text[:140])
    code, _h, payload, text = client.post("/api/gateway/ui/voice/mic",
                                          {"state": "on"})
    check("11: voice acts answer the named Chapter 101 hold for every door session",
          (payload or {}).get("ok") is False
          and "Chapter 101" in text, text[:140])
    code, _h, payload, text = client_b.post("/api/gateway/ui/seat/code",
                                            {"account": "ciel", "act": "show"})
    check("11: the seat family stays seat-bound at the door — no seat code is shown to any door session",
          (payload or {}).get("ok") is False
          and "home seat" in text and "doorCode" not in text,
          text[:140])
    code, _h, payload, text = client.get(
        "/api/gateway/ui/nope-not-a-surface")
    check("11: an unknown route answers the plain named not-found",
          (payload or {}).get("ok") is False
          and "not an Apex surface" in text, text[:120])
    scan11 = []
    for cl11 in (client, client_b):
        for route11 in ("wire", "intel", "ctf", "bounties", "github",
                        "rowaccount", "notifications", "cases", "day",
                        "rowsown", "warroom", "vault/list", "sync",
                        "push/state", "chat/route", "voice",
                        "seraph/state", "persona/context-weight"):
            c2, _h2, _p2, t2 = cl11.get("/api/gateway/ui/" + route11)
            if "home instance" in t2 or "does not exist at the door" in t2:
                scan11.append(route11)
    check("11: the retired refusal text appears in NO namespace answer, for either session",
          not scan11, "hits=%s" % scan11)

    stub.shutdown()
    srv.shutdown()
    failed = [label for label, ok_ in RESULTS if not ok_]
    print("\n%d/%d checks pass" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for label in failed:
            print("  - " + label)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
