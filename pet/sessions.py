"""sessions — the PET session store.

The door's gateway session store, promoted (design §1.2): the raw
token rides the cookie alone; the file keeps its sha256, the
account it opens, its device record and its expiry. Sessions are
bound to account keys, listed per account (Profile's device list),
and revocable per device. The store starts clean — door sessions
never carried (design §7.3).
"""

import hashlib
import secrets
import threading
import time

from . import store

COOKIE = "pet_session"
TTL = 30 * 24 * 3600


class SessionStore:
    def __init__(self, cfg, registry):
        self.cfg = cfg
        self.registry = registry
        self._lock = threading.RLock()

    def _load(self):
        data = store.read_json(self.cfg.sessions_path(), {})
        return data if isinstance(data, dict) else {}

    def _save(self, data):
        store.write_json(self.cfg.sessions_path(), data, mode=0o600)

    def mint(self, account, user_agent=""):
        token = "pet-" + secrets.token_hex(24)
        digest = hashlib.sha256(token.encode()).hexdigest()
        now = time.time()
        with self._lock:
            sessions = self._load()
            for dead in [k for k, v in sessions.items()
                         if not isinstance(v, dict)
                         or float(v.get("expires") or 0) <= now]:
                sessions.pop(dead, None)
            sessions[digest] = {
                "accountKey": account.key,
                "sub": account.sub,
                "created": now,
                "lastSeen": now,
                "expires": now + TTL,
                "device": str(user_agent or "")[:120],
            }
            self._save(sessions)
        account.log_event("session minted")
        return token

    def resolve(self, cookie_header):
        """(account, record, why) — the account a cookie opens."""
        token = ""
        for part in str(cookie_header or "").split(";"):
            part = part.strip()
            if part.startswith(COOKIE + "="):
                token = part.split("=", 1)[1].strip()
        if not token:
            return None, None, "no PET session cookie"
        digest = hashlib.sha256(token.encode()).hexdigest()
        rec = self._load().get(digest)
        if not isinstance(rec, dict):
            return None, None, "PET session not recognized"
        if float(rec.get("expires") or 0) <= time.time():
            return None, None, "PET session expired"
        account = self.registry.get(str(rec.get("accountKey") or ""))
        if account is None:
            return None, None, "PET session's account is gone"
        return account, rec, ""

    def destroy(self, cookie_header):
        token = ""
        for part in str(cookie_header or "").split(";"):
            part = part.strip()
            if part.startswith(COOKIE + "="):
                token = part.split("=", 1)[1].strip()
        if not token:
            return
        digest = hashlib.sha256(token.encode()).hexdigest()
        with self._lock:
            sessions = self._load()
            if digest in sessions:
                sessions.pop(digest, None)
                self._save(sessions)

    def list_for(self, account, current_cookie=""):
        current = ""
        for part in str(current_cookie or "").split(";"):
            part = part.strip()
            if part.startswith(COOKIE + "="):
                current = hashlib.sha256(
                    part.split("=", 1)[1].strip().encode()).hexdigest()
        out = []
        for digest, rec in self._load().items():
            if not isinstance(rec, dict):
                continue
            if rec.get("accountKey") != account.key:
                continue
            if float(rec.get("expires") or 0) <= time.time():
                continue
            out.append({"id": digest[:16],
                        "created": rec.get("created"),
                        "lastSeen": rec.get("lastSeen"),
                        "device": rec.get("device") or "",
                        "current": digest == current})
        out.sort(key=lambda d: d.get("created") or 0)
        return out

    def revoke(self, account, device_id):
        with self._lock:
            sessions = self._load()
            gone = False
            for digest in list(sessions.keys()):
                rec = sessions[digest]
                if isinstance(rec, dict) \
                        and rec.get("accountKey") == account.key \
                        and digest.startswith(str(device_id)):
                    sessions.pop(digest, None)
                    gone = True
            if gone:
                self._save(sessions)
            return gone

    @staticmethod
    def cookie_header(token):
        return (COOKIE + "=" + token
                + "; Path=/; HttpOnly; SameSite=Lax; Secure")

    @staticmethod
    def clear_header():
        return (COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Secure"
                + "; Max-Age=0")
