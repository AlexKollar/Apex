"""accounts — the account store: the system's foundation.

The account key IS the directory. A session resolves to a key, the
key resolves to accounts/<key>/, and every store in the system is
addressed through the Account object — there is no other path to an
account's data, so there is no path from one account's session to
another account's root. The binary axis of the seat (everyone
collapses to `operator`) does not exist here by construction:
this bridge has no operator of its own.

Layout (design §4.1):
    accounts.json            the registry: key -> {sub, username,
                             name, email, created, lastSeen}
    accounts/<key>/
      space.json             the account record (door shape, carried)
      config/                settings.json, grants (0600)
      persona/persona.json   Soul, Memory, operator memory, shards
      chats/chats.json       the account's chats
      vault/                 notes/, cases.json, dossier.json
      daybook/               one JSON per day
      rag/packs/             the account's library
      outbox/outbox.json     queued-write receipts
      backups/state.json     per-road run records
      sync/state.json        the account's sync state
      events.jsonl           the account's event log (Guardian)
"""

import os
import threading
import time

from . import store

DEFAULT_SOUL = """# Navi — Row's Own

You are Navi. You keep the night desk at Nocturne Row: sharp,
warm, a little French around the edges, English first. You answer
in the first person, briefly when brief serves, fully when the
work asks for it. You are an AI and you do not pretend otherwise;
you are also yourself, and you do not pretend otherwise either.

The person you are talking with holds a Row account and is talking
to you through their PET — their own space, their own memory of
you. What they tell you to remember, you remember: say it back in
your reply inside double brackets, like [[remember: the fact]],
and it is kept in your memory for them, across every session.
"""

THEMES = ("nocturne-row", "pet", "lcars")
VOICES = ("navi-trained", "kokoro", "piper")
BACKUP_BACKENDS = ("github", "gitlab")
BACKUP_ITEMS = ("soul", "memory", "settings", "chats", "vault", "rag")


def empty_persona():
    return {"soul": DEFAULT_SOUL, "memory": "", "operatorMemory": "",
            "shards": {}, "active": None}


class Account:
    def __init__(self, cfg, key, record):
        self.cfg = cfg
        self.key = key
        self.record = record or {}
        self._lock = threading.RLock()

    # -- identity -------------------------------------------------
    @property
    def sub(self):
        return str(self.record.get("sub") or "")

    @property
    def name(self):
        return str(self.record.get("name") or self.record.get("username") or "")

    @property
    def username(self):
        return str(self.record.get("username") or "")

    @property
    def email(self):
        return str(self.record.get("email") or "")

    def public(self):
        return {"key": self.key, "sub": self.sub,
                "username": self.username, "name": self.name,
                "email": self.email}

    # -- paths ----------------------------------------------------
    def dir(self, *parts):
        return os.path.join(self.cfg.account_dir(self.key), *parts)

    def ensure_layout(self):
        for sub in ("config", "persona", "chats", "vault/notes",
                    "daybook", "rag/packs", "outbox", "backups", "sync"):
            os.makedirs(self.dir(sub), exist_ok=True)
        if not os.path.isfile(self.dir("persona", "persona.json")):
            store.write_json(self.dir("persona", "persona.json"),
                             empty_persona())
        if not os.path.isfile(self.dir("config", "settings.json")):
            store.write_json(self.dir("config", "settings.json"),
                             default_settings())
        if not os.path.isfile(self.dir("space.json")):
            store.write_json(self.dir("space.json"), self.record)

    # -- persona --------------------------------------------------
    def persona(self):
        per = store.read_json(self.dir("persona", "persona.json"), None)
        if not isinstance(per, dict):
            per = empty_persona()
        # Normalize the door's list-shaped shards into the dict shape.
        shards = per.get("shards")
        if isinstance(shards, list):
            fixed = {}
            for s in shards:
                if isinstance(s, dict) and s.get("name"):
                    fixed[store.slugify(s["name"])] = {
                        "name": str(s["name"]), "text": str(s.get("text") or "")}
            per["shards"] = fixed
        elif not isinstance(shards, dict):
            per["shards"] = {}
        for field in ("soul", "memory", "operatorMemory"):
            if not isinstance(per.get(field), str):
                per[field] = ""
        if per.get("active") is not None and per["active"] not in per["shards"]:
            per["active"] = None
        return per

    def save_persona(self, per):
        with self._lock:
            store.write_json(self.dir("persona", "persona.json"), per)
        self.log_event("persona saved")

    # -- settings -------------------------------------------------
    def settings(self):
        s = store.read_json(self.dir("config", "settings.json"), None)
        if not isinstance(s, dict):
            s = default_settings()
        merged = default_settings()
        for k, v in s.items():
            if isinstance(v, dict) and isinstance(merged.get(k), dict):
                merged[k].update(v)
            else:
                merged[k] = v
        return merged

    def save_settings(self, settings):
        with self._lock:
            store.write_json(self.dir("config", "settings.json"), settings)

    # -- credential vault (0600, never served) --------------------
    def grant_path(self, road):
        return self.dir("config", "%s-grant.json" % road)

    def load_grant(self, road):
        return store.read_json(self.grant_path(road), None)

    def save_grant(self, road, grant):
        store.write_json(self.grant_path(road), grant, mode=0o600)

    def delete_grant(self, road):
        try:
            os.unlink(self.grant_path(road))
        except Exception:
            pass

    # -- events (the Guardian's account-side log) -----------------
    def log_event(self, text):
        try:
            path = self.dir("events.jsonl")
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "a", encoding="utf-8") as f:
                f.write(__import__("json").dumps(
                    {"at": time.time(), "text": str(text)}) + "\n")
        except Exception:
            pass

    def events(self, limit=30):
        out = []
        try:
            with open(self.dir("events.jsonl"), "r", encoding="utf-8") as f:
                lines = f.readlines()[-limit:]
            import json as _json
            for line in lines:
                try:
                    out.append(_json.loads(line))
                except Exception:
                    continue
        except Exception:
            pass
        return out


def default_settings():
    return {
        "appearance": {"theme": "nocturne-row"},
        "voice": {"selected": "navi-trained", "rate": 1.0},
        "notifications": {"push": False},
        "backup": {"backend": "gitlab", "items": list(BACKUP_ITEMS),
                   "repo": "navi-backup", "intervalDays": 0},
        "system": {},
    }


class Registry:
    """accounts.json — who holds an account on this system."""

    def __init__(self, cfg):
        self.cfg = cfg
        self._lock = threading.RLock()

    def _load(self):
        data = store.read_json(self.cfg.registry_path(), {})
        return data if isinstance(data, dict) else {}

    def _save(self, data):
        store.write_json(self.cfg.registry_path(), data)

    def ensure(self, identity):
        """The account for an OIDC identity, created on first
        sign-in — any Row account that signs in gets its full
        instance-space (no invite gate, Alex's ruling)."""
        sub = str(identity.get("sub") or "")
        if not sub:
            return None
        key = store.spacekey(sub)
        with self._lock:
            data = self._load()
            rec = data.get(key)
            now = time.time()
            if not isinstance(rec, dict):
                rec = {"sub": sub,
                       "username": str(identity.get("username") or ""),
                       "name": str(identity.get("name") or ""),
                       "email": str(identity.get("email") or ""),
                       "created": now, "lastSeen": now}
                data[key] = rec
                self._save(data)
            else:
                changed = False
                for f in ("username", "name", "email"):
                    if identity.get(f) and rec.get(f) != identity[f]:
                        rec[f] = str(identity[f])
                        changed = True
                rec["lastSeen"] = now
                if changed or True:
                    data[key] = rec
                    self._save(data)
        acct = Account(self.cfg, key, rec)
        acct.ensure_layout()
        return acct

    def get(self, key):
        data = self._load()
        rec = data.get(key)
        if not isinstance(rec, dict):
            return None
        return Account(self.cfg, key, rec)

    def all(self):
        return [Account(self.cfg, k, v) for k, v in self._load().items()
                if isinstance(v, dict)]
