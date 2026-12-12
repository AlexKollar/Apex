"""auth — the passport office: Row account sign-in and grants.

One registered OAuth app (the house app), one registered callback
(https://pet.nocturnerow.com/gateway/callback), two flows landing
on it, distinguished by the server-side flow record the state
parameter names:

  * sign-in — authorization code + PKCE S256, scopes
    `openid profile email`; mints a PET session.
  * the GitLab backup grant — a second round-trip asking for the
    `api` scope (design §4.4, the v0.11.6e machinery promoted);
    requires a standing PET session and binds the token set to
    that session's account only after the token's owner proves to
    be the same sub. Tokens live only in the account's 0600 grant
    file — never in settings, payloads, status or logs.

The flow holds no client secret: PKCE carries the proof, exactly
as the seat's rowaccount flow treats it.
"""

import base64
import hashlib
import json
import secrets
import threading
import time
import urllib.parse
import urllib.request

from . import store

SIGNIN_SCOPES = "openid profile email"
GRANT_SCOPES = "openid profile email api"


def _b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _http(method, url, form=None, headers=None, timeout=20):
    data = None
    hdrs = dict(headers or {})
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        hdrs.setdefault("Content-Type", "application/x-www-form-urlencoded")
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def _http_json(method, url, form=None, headers=None, timeout=20):
    status, raw = _http(method, url, form=form, headers=headers,
                        timeout=timeout)
    try:
        return status, json.loads(raw.decode("utf-8", "replace"))
    except Exception:
        return status, {}


class Oidc:
    def __init__(self, cfg):
        self.cfg = cfg
        self._discovery = None
        self._discovery_at = 0.0
        self._flows = {}
        self._lock = threading.RLock()

    # -- discovery -------------------------------------------------
    def discovery(self):
        now = time.time()
        if self._discovery and now - self._discovery_at < 3600:
            return self._discovery, ""
        issuer = str(self.cfg.get("issuer") or "").rstrip("/")
        url = issuer + "/.well-known/openid-configuration"
        status, doc = _http_json("GET", url, timeout=15)
        if status != 200 or not isinstance(doc, dict) \
                or not doc.get("authorization_endpoint") \
                or not doc.get("token_endpoint"):
            return None, ("the passport office at %s did not answer "
                          "its discovery document" % issuer)
        self._discovery = doc
        self._discovery_at = now
        return doc, ""

    # -- flow plumbing ----------------------------------------------
    def _start(self, kind, scopes, account_key=None):
        doc, err = self.discovery()
        if doc is None:
            return None, err
        state = secrets.token_urlsafe(24)
        nonce = secrets.token_urlsafe(16)
        verifier = secrets.token_urlsafe(48)
        challenge = _b64url(hashlib.sha256(verifier.encode()).digest())
        with self._lock:
            self._flows[state] = {"kind": kind, "verifier": verifier,
                                  "nonce": nonce, "at": time.time(),
                                  "accountKey": account_key}
        params = {
            "client_id": str(self.cfg.get("client_id") or ""),
            "redirect_uri": str(self.cfg.get("redirect_uri") or ""),
            "response_type": "code",
            "scope": scopes,
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        return (doc["authorization_endpoint"] + "?"
                + urllib.parse.urlencode(params)), ""

    def start_signin(self):
        return self._start("signin", SIGNIN_SCOPES)

    def start_grant(self, account):
        return self._start("gitlab-grant", GRANT_SCOPES,
                           account_key=account.key)

    def _exchange(self, flow, code):
        doc, err = self.discovery()
        if doc is None:
            return None, err
        form = {"grant_type": "authorization_code",
                "code": code,
                "redirect_uri": str(self.cfg.get("redirect_uri") or ""),
                "client_id": str(self.cfg.get("client_id") or ""),
                "code_verifier": flow["verifier"]}
        status, tok = _http_json("POST", doc["token_endpoint"], form=form)
        if status != 200 or not isinstance(tok, dict) \
                or not tok.get("access_token"):
            detail = ""
            if isinstance(tok, dict):
                detail = str(tok.get("error_description")
                             or tok.get("error") or "")
            return None, ("the passport office refused the code"
                          + (": " + detail if detail else ""))
        return tok, ""

    def _userinfo(self, doc, access_token):
        ep = doc.get("userinfo_endpoint")
        if not ep:
            return None, "the passport office names no userinfo endpoint"
        status, info = _http_json(
            "GET", ep, headers={"Authorization": "Bearer " + access_token})
        if status != 200 or not isinstance(info, dict) or not info.get("sub"):
            return None, "the passport office would not name the account"
        return info, ""

    def callback(self, query):
        """The browser leg. Returns (kind, payload) where kind is
        'signin' (payload = identity), 'grant' (payload = token set
        + identity), or 'error' (payload = named reason)."""
        state = (query.get("state") or [""])[0]
        code = (query.get("code") or [""])[0]
        error = (query.get("error") or [""])[0]
        with self._lock:
            flow = self._flows.pop(state, None)
        if error:
            return "error", "the passport office answered: " + error
        if flow is None:
            return "error", "this sign-in link is stale — start again"
        if time.time() - float(flow.get("at") or 0) > 600:
            return "error", "this sign-in link has expired — start again"
        if not code:
            return "error", "the passport office sent no code"
        tok, err = self._exchange(flow, code)
        if tok is None:
            return "error", err
        doc, err = self.discovery()
        if doc is None:
            return "error", err
        info, err = self._userinfo(doc, tok["access_token"])
        if info is None:
            return "error", err
        identity = {
            "sub": str(info.get("sub") or ""),
            "username": str(info.get("preferred_username")
                            or info.get("username") or ""),
            "name": str(info.get("name") or ""),
            "email": str(info.get("email") or ""),
        }
        if flow["kind"] == "signin":
            return "signin", identity
        grant = {
            "access_token": tok.get("access_token"),
            "refresh_token": tok.get("refresh_token"),
            "expires_at": time.time() + float(tok.get("expires_in") or 7200),
            "owner_sub": identity["sub"],
            "scope": tok.get("scope") or GRANT_SCOPES,
            "at": time.time(),
        }
        return "grant", {"grant": grant, "identity": identity,
                         "accountKey": flow.get("accountKey")}

    # -- grant upkeep -------------------------------------------------
    def refresh_grant(self, account, grant):
        """Renew a GitLab grant's access token. Returns the updated
        grant, or None with a named reason. Renewal discipline
        (v0.11.6e): pre-emptive inside the caller, exactly once on a
        401 there — never a loop."""
        if not grant or not grant.get("refresh_token"):
            return None, "the grant holds no refresh token"
        doc, err = self.discovery()
        if doc is None:
            return None, err
        form = {"grant_type": "refresh_token",
                "refresh_token": grant["refresh_token"],
                "client_id": str(self.cfg.get("client_id") or "")}
        status, tok = _http_json("POST", doc["token_endpoint"], form=form)
        if status != 200 or not isinstance(tok, dict) \
                or not tok.get("access_token"):
            return None, "the passport office refused the renewal"
        out = dict(grant)
        out["access_token"] = tok["access_token"]
        if tok.get("refresh_token"):
            out["refresh_token"] = tok["refresh_token"]
        out["expires_at"] = time.time() + float(tok.get("expires_in") or 7200)
        return out, ""
