"""httpd — the PET bridge's HTTP face: native /api/* routes only.

No gateway namespace, no serve-time rewriting, no redispatch
(design §6.3): this bridge serves its own sessions its own routes.
Route families are classes, one per concern, registered on the
Router; every account route resolves the session FIRST and the
account from the session — a route can name content inside the
session's account, it can never name another account.

The retired refusal text of the door era appears in no answer:
what a route cannot do, it refuses by name with the reason.
"""

import base64
import json
import os
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import VERSION, accounts as accounts_mod, backups as backups_mod, store
from . import dossier_engine
from .accounts import Registry
from .auth import Oidc
from .backups import BackupService
from .casework import CaseWork
from .chats import ChatStore
from .engine import Composer, Engine
from .house import House
from .presence import Presence
from .rag import Rag
from .sessions import SessionStore
from .sync import SyncService
from .vault import Vault
from .voice import VoiceService

APP_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app")
DOCS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs")

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".ico": "image/x-icon",
}


class Context:
    """Everything a route needs, built once per bridge."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.registry = Registry(cfg)
        self.sessions = SessionStore(cfg, self.registry)
        self.oidc = Oidc(cfg)
        self.engine = Engine(cfg)
        self.composer = Composer(cfg, self.engine)
        self.house = House(cfg)
        self.voice = VoiceService(cfg)
        self.presence = Presence(cfg, self.engine, self.voice)
        self.backups = BackupService(cfg, self.oidc)
        self.sync = SyncService(self.backups)
        self._dossier_lock = threading.Lock()

    def chats(self, account):
        return ChatStore(account, self.composer)

    def vault(self, account):
        return Vault(account)

    def casework(self, account):
        return CaseWork(self.vault(account),
                        chats=lambda: self.chats(account))

    def dossier_act(self, account, data):
        """One dossier act on the account's own store. The
        extracted engine keeps its context in module globals
        (the seat's shape), so the context switch and the act
        run under one PET lock — the engine's own DOSSIER_LOCK
        then serializes the act itself, as at the seat."""
        with self._dossier_lock:
            dossier_engine.use_account(
                account.dir("vault", "dossiers.json"),
                account.dir("vault", "files"),
                self.vault(account), self.casework(account))
            return dossier_engine.dossier_act(
                data or {}, False, account=account.key)

    def rag(self, account):
        return Rag(account)


class Route:
    """One route family. Handlers get (ctx, account, body, query)
    and return (status, payload) — payload a dict for JSON or
    (bytes, content_type) for binary."""

    def __init__(self, ctx):
        self.ctx = ctx

    def need_account(self, handler):
        account, _rec, why = self.ctx.sessions.resolve(
            handler.headers.get("Cookie", ""))
        if account is None:
            return None, (401, {"ok": False,
                                "reason": why or "no session — sign in "
                                          "with your Row account"})
        return account, None


class AuthRoutes(Route):
    def signin(self, handler, query):
        url, err = self.ctx.oidc.start_signin()
        if url is None:
            return 502, {"ok": False, "reason": err}
        return ("redirect", url)

    def callback(self, handler, query):
        kind, payload = self.ctx.oidc.callback(query)
        if kind == "error":
            return 200, _page("Sign-in did not land",
                              "The Row sign-in did not land: "
                              + _esc(payload)
                              + '. <a href="/gateway/signin">Try again</a>.')
        if kind == "grant":
            return self._grant_callback(handler, payload)
        account = self.ctx.registry.ensure(payload)
        token = self.ctx.sessions.mint(
            account, handler.headers.get("User-Agent", ""))
        return ("redirect-cookie", "/", token)

    def _grant_callback(self, handler, payload):
        account, err = self._session_account(handler)
        if account is None:
            return 200, _page("Grant did not land",
                              "The backup grant needs a standing PET "
                              "session — sign in first, then connect "
                              "the GitLab road again.")
        grant = payload["grant"]
        if payload.get("accountKey") != account.key:
            return 200, _page("Grant refused",
                              "The grant was started for a different "
                              "account than the one signed in — refused "
                              "by name; nothing was stored.")
        if str(grant.get("owner_sub")) != account.sub:
            return 200, _page(
                "Grant refused",
                "The grant's owner is not this account — refused by "
                "name; nothing was stored.")
        account.save_grant("gitlab", grant)
        account.log_event("GitLab backup grant connected")
        return ("redirect", "/#backups")

    def _session_account(self, handler):
        account, _rec, why = self.ctx.sessions.resolve(
            handler.headers.get("Cookie", ""))
        return account, why


class SessionRoutes(Route):
    def session(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, {"ok": True, "account": account.public(),
                     "mode": "held", "route": "here",
                     "version": VERSION}

    def signout(self, handler, body, query):
        self.ctx.sessions.destroy(handler.headers.get("Cookie", ""))
        return ("clear-cookie", 200, {"ok": True})

    def devices(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, {"ok": True, "devices": self.ctx.sessions.list_for(
            account, handler.headers.get("Cookie", ""))}

    def revoke(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        gone = self.ctx.sessions.revoke(account, str(body.get("id") or ""))
        if not gone:
            return 404, {"ok": False,
                         "reason": "no such device session on this account"}
        return 200, {"ok": True}


class HomeRoutes(Route):
    def home(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        vault = self.ctx.vault(account)
        day = vault.day()
        greeting = self.ctx.composer.greeting(
            account, day_entries=len(day.get("entries") or []),
            open_cases=vault.open_case_count())
        news = self.ctx.house.wire_tab("news")
        cves = self.ctx.house.wire_tab("cves")
        ctfs = self.ctx.house.wire_tab("ctfs")
        bounties = self.ctx.house.wire_tab("bounties")
        sync_state = self.ctx.sync.state(account)
        presence = self.ctx.presence.payload(account)
        return 200, {
            "ok": True,
            "greeting": greeting,
            "day": day,
            "presence": presence,
            "cards": {
                "news": (news or {}).get("items", [])[:5],
                "cves": (cves or {}).get("items", [])[:5],
                "ctfs": (ctfs or {}).get("items", [])[:5],
                "bounties": (bounties or {}).get("items", [])[:5],
                "openCases": vault.open_case_count(),
                "sync": sync_state,
                "connection": {"route": "here", "mode": "held",
                               "engine": presence["engine"]["state"]},
            },
            "notifications": [],
        }

    def presence(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, self.ctx.presence.payload(account)


class ChatRoutes(Route):
    def list(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, {"ok": True, "chats": self.ctx.chats(account).list()}

    def create(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        chat = self.ctx.chats(account).create(body.get("title"))
        return 200, {"ok": True, "chat": chat}

    def get(self, handler, body, query, chat_id):
        account, err = self.need_account(handler)
        if err:
            return err
        chat = self.ctx.chats(account).get(chat_id)
        if chat is None:
            return 404, {"ok": False, "reason": "no such chat in this account"}
        return 200, {"ok": True, "chat": chat}

    def send(self, handler, body, query, chat_id):
        account, err = self.need_account(handler)
        if err:
            return err
        reply, via, remembered = self.ctx.chats(account).send(
            chat_id, body.get("text"))
        if via == "no such chat":
            return 404, {"ok": False, "reason": "no such chat in this account"}
        if via == "empty":
            return 400, {"ok": False, "reason": "the message was empty"}
        return 200, {"ok": True, "reply": reply, "via": via,
                     "mode": "held", "remembered": remembered}

    def act(self, handler, body, query, chat_id, action):
        account, err = self.need_account(handler)
        if err:
            return err
        chats = self.ctx.chats(account)
        if action == "clear":
            chat = chats.clear(chat_id)
        elif action == "delete":
            if chats.delete(chat_id):
                return 200, {"ok": True}
            chat = None
        elif action == "rename":
            chat = chats.rename(chat_id, body.get("title"))
        else:
            return 404, {"ok": False, "reason": "unknown chat act: " + action}
        if chat is None:
            return 404, {"ok": False, "reason": "no such chat in this account"}
        return 200, {"ok": True, "chat": chat}


class PersonaRoutes(Route):
    def get(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        per = account.persona()
        return 200, {"ok": True, "soul": per["soul"],
                     "memory": per["memory"],
                     "operatorMemory": per["operatorMemory"],
                     "shards": [{"slug": slug, "name": s.get("name") or slug,
                                 "text": s.get("text") or ""}
                                for slug, s in sorted(
                                    (per["shards"] or {}).items())],
                     "active": per["active"]}

    def save(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        per = account.persona()
        for field in ("soul", "memory", "operatorMemory"):
            if isinstance(body.get(field), str):
                per[field] = body[field]
        account.save_persona(per)
        return 200, {"ok": True}

    def shard_save(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        name = str(body.get("name") or "").strip()
        if not name:
            return 400, {"ok": False, "reason": "a shard needs a name"}
        slug = store.slugify(str(body.get("slug") or name))
        per = account.persona()
        per["shards"][slug] = {"name": name,
                               "text": str(body.get("text") or "")}
        account.save_persona(per)
        return 200, {"ok": True, "slug": slug}

    def shard_delete(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        slug = str(body.get("slug") or "")
        per = account.persona()
        if slug not in per["shards"]:
            return 404, {"ok": False,
                         "reason": "no shard named %s in this account" % slug}
        del per["shards"][slug]
        if per["active"] == slug:
            per["active"] = None
        account.save_persona(per)
        return 200, {"ok": True}

    def shard_active(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        slug = body.get("slug")
        per = account.persona()
        if slug in (None, ""):
            per["active"] = None
            account.save_persona(per)
            return 200, {"ok": True, "active": None}
        if str(slug) not in per["shards"]:
            # The switch gate: a refused flip names itself and the
            # stored truth does not move.
            return 400, {"ok": False,
                         "reason": "no shard named %s in this account — "
                                   "the active shard did not change" % slug,
                         "active": per["active"]}
        per["active"] = str(slug)
        account.save_persona(per)
        return 200, {"ok": True, "active": per["active"]}


class RagRoutes(Route):
    def list(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, {"ok": True, "packs": self.ctx.rag(account).list()}

    def add(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        pack = self.ctx.rag(account).add_pack(
            body.get("name"), body.get("text"), body.get("title") or "")
        return 200, {"ok": True, "pack": pack}

    def delete(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        if self.ctx.rag(account).delete(str(body.get("id") or "")):
            return 200, {"ok": True}
        return 404, {"ok": False, "reason": "no such pack in this account"}


class HouseRoutes(Route):
    def wire(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        tab = (query.get("tab") or ["news"])[0]
        if tab == "watches":
            watches = self._watches(account)
            pulse = self.ctx.house.pulse()
            items = []
            if isinstance(pulse, dict):
                raw = pulse.get("watches") or pulse.get("items") or []
                if isinstance(raw, list):
                    items = raw[:60]
            return 200, {"ok": True, "tab": "watches", "items": items,
                         "watches": watches}
        payload = self.ctx.house.wire_tab(tab)
        if payload is None:
            return 404, {"ok": False, "reason": "no such Wire tab: " + tab}
        return 200, payload

    def _watches(self, account):
        data = store.read_json(account.dir("config", "watches.json"), [])
        return data if isinstance(data, list) else []

    def watch_set(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        term = str(body.get("term") or "").strip()
        if not term:
            return 400, {"ok": False, "reason": "a watch needs a term"}
        watches = self._watches(account)
        if body.get("on"):
            if term not in watches:
                watches.append(term)
        else:
            watches = [w for w in watches if w != term]
        store.write_json(account.dir("config", "watches.json"), watches)
        return 200, {"ok": True, "watches": watches}

    def wire_article(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        url = (query.get("url") or [""])[0].strip()
        if not url:
            return 400, {"ok": False, "reason": "missing-url",
                         "sentence": "The reader needs the article's "
                                     "address — none was given."}
        return 200, self.ctx.house.wire_article(url)

    def row(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, self.ctx.house.row()

    def row_podcast(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, self.ctx.house.row_podcast()

    def row_article(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        slug = (query.get("url") or query.get("slug") or [""])[0]
        return 200, self.ctx.house.row_article(slug)

    def feed(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, self.ctx.house.navi_feed()


class CaseRoutes(Route):
    """Case Files, whole: the seat's casework acts on the
    account's own casebook (pet/casework.py). Two generations
    of route shape stand side by side — the REST shapes PET
    1.0 shipped (/api/cases, /api/cases/<slug>/notes|status)
    and the seat's act shapes (/api/cases/create, /register,
    /review, ...) the borrowed view logic speaks. Both land
    on the same store."""

    def _cw(self, account):
        return self.ctx.casework(account)

    @staticmethod
    def _slug(body, query=None):
        if body and (body.get("case") or body.get("caseId")):
            return body.get("case") or body.get("caseId")
        if query:
            return (query.get("case") or [""])[0]
        return ""

    def list(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, self._cw(account).list_payload()

    def create(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        fields = body.get("fields")
        if not isinstance(fields, dict):
            fields = {}
            if body.get("summary"):
                fields["summary"] = body.get("summary")
        detail, why = self._cw(account).create(
            body.get("name") or body.get("title"),
            body.get("client") or "", body.get("scope") or "", fields)
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "case": detail}

    def get(self, handler, body, query, case_id):
        account, err = self.need_account(handler)
        if err:
            return err
        case = self._cw(account).detail_payload(
            case_id, house=self.ctx.house)
        if case is None:
            return 404, {"ok": False,
                         "reason": "no such case in this account"}
        return 200, {"ok": True, "case": case}

    def detail_q(self, handler, body, query):
        return self.get(handler, body, query, self._slug(body, query))

    def note(self, handler, body, query, case_id):
        account, err = self.need_account(handler)
        if err:
            return err
        case = self._cw(account).add_note(
            case_id, body.get("text"), body.get("kind") or "note")
        if case is None:
            return 404, {"ok": False,
                         "reason": "no such case in this account"}
        return 200, {"ok": True, "case": case}

    def status(self, handler, body, query, case_id):
        account, err = self.need_account(handler)
        if err:
            return err
        case = self._cw(account).set_status_any(
            case_id, body.get("status"))
        if case is None:
            return 404, {"ok": False,
                         "reason": "no such case in this account"}
        return 200, {"ok": True, "case": case}

    def file(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        cw = self._cw(account)
        if isinstance(body.get("item"), dict):
            # The reader's door (PET 1.0 shape, unchanged): a
            # Wire/Row item filed to a case, or to a case born
            # from it when none is named.
            item = dict(body.get("item") or {})
            if not item.get("title"):
                return 400, {"ok": False, "reason":
                             "nothing to file — the item names no title"}
            item["source"] = str(body.get("source")
                                 or item.get("source") or "")
            case, why = cw.file_item(
                body.get("caseId") or body.get("case") or "", item)
            if why:
                return 404, {"ok": False, "reason": why}
            return 200, {"ok": True, "case": case}
        # The seat's shape: a finding / timeline entry / text
        # exhibit filed by kind.
        filed, why = cw.file_entry(
            self._slug(body), body.get("kind") or "finding",
            body.get("title"), body.get("body"),
            body.get("severity") or "info",
            body.get("internal") is True,
            body.get("author") or "operator",
            body.get("state"))
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "filed": filed.get("filed"),
                     "kind": filed.get("kind")}

    def update(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        detail, why = self._cw(account).update(
            self._slug(body), body.get("fields") or {})
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "case": detail}

    def delete_finding(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        cw = self._cw(account)
        res, why = cw.delete_finding(
            self._slug(body), body.get("file") or "",
            body.get("reason") or "")
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "deleted": res,
                     "case": cw.detail_payload(self._slug(body))}

    def register(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        detail, why = self._cw(account).register_add(
            self._slug(body), body.get("register"),
            body.get("heading"), body.get("fields") or {},
            body.get("body") or "",
            unverified=body.get("unverified") is True,
            author=body.get("author") or "operator")
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "case": detail}

    def review(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        detail, why = self._cw(account).review(
            self._slug(body), body.get("register"),
            body.get("key") or "", body.get("action") or "")
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "case": detail}

    def evidence(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        try:
            raw = base64.b64decode(str(body.get("dataBase64") or ""),
                                   validate=True)
        except Exception:
            return 400, {"ok": False, "reason":
                         "the evidence body did not decode — "
                         "nothing was filed"}
        ev, why = self._cw(account).add_evidence_file(
            self._slug(body), body.get("name"), raw,
            body.get("description") or "", body.get("acquired") or "",
            body.get("custody") or "")
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "evidence": ev}

    def evidence_file(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        slug = (query.get("case") or [""])[0]
        name = (query.get("name") or [""])[0]
        data = self._cw(account).evidence_bytes(slug, name)
        if data is None:
            return 404, {"ok": False, "reason":
                         "no such evidence file in this account"}
        return 200, (data, "application/octet-stream")

    def report(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        text, withheld, why = self._cw(account).report(self._slug(body))
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "report": text, "withheld": withheld}

    def open_case(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        res, why = self._cw(account).set_open(self._slug(body))
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "open": res["open"],
                     "chatId": res["chatId"]}

    def chat(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        rec = self._cw(account).chat_ensure(self._slug(body))
        if rec is None:
            return 404, {"ok": False,
                         "reason": "no such case in this account"}
        return 200, {"ok": True, "chatId": rec["id"], "chat": rec}

    def draft(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        chats = self.ctx.chats(account)
        chat = chats.get(body.get("chatId") or "")
        draft, why = self._cw(account).draft_from_chat(chat)
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "draft": draft}

    def delete_case(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        res, why = self._cw(account).delete(self._slug(body))
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "deleted": res}

    def shelf(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        cw = self._cw(account)
        slug = self._slug(body)
        act = str(body.get("act") or "list")
        if act == "add":
            ref, note, why = cw.shelf_add(
                slug, body.get("card") or {},
                by=body.get("by") or "operator")
            if why:
                return 400, {"ok": False, "reason": why}
            return 200, {"ok": True, "ref": ref, "note": note,
                         "shelf": cw.shelf(slug)}
        if act == "remove":
            gone, why = cw.shelf_remove(slug, body.get("ref") or "")
            if why:
                return 400, {"ok": False, "reason": why}
            return 200, {"ok": True, "removed": gone,
                         "shelf": cw.shelf(slug)}
        shelf = cw.shelf(slug)
        if shelf is None:
            return 404, {"ok": False,
                         "reason": "no such case in this account"}
        chat = cw.chat_for(slug)
        return 200, {"ok": True, "shelf": shelf,
                     "chatId": chat["id"] if chat else None}

    def timeline(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        filed, why = self._cw(account).add_timeline(
            self._slug(body), body.get("title"), body.get("body"))
        if why:
            return 400, {"ok": False, "reason": why}
        return 200, {"ok": True, "filed": filed.get("filed")}


class VaultRoutes(Route):
    def list(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        q = (query.get("q") or [""])[0]
        folder = (query.get("folder") or [""])[0]
        notes, folders = self.ctx.vault(account).list_notes(q, folder)
        return 200, {"ok": True, "notes": notes, "folders": folders}

    def create(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        note = self.ctx.vault(account).create_note(
            body.get("title"), body.get("text"), body.get("folder") or "")
        return 200, {"ok": True, "note": note}

    def get(self, handler, body, query, note_id):
        account, err = self.need_account(handler)
        if err:
            return err
        note = self.ctx.vault(account).get_note(note_id)
        if note is None:
            return 404, {"ok": False, "reason": "no such note in this vault"}
        return 200, {"ok": True, "note": note}

    def update(self, handler, body, query, note_id):
        account, err = self.need_account(handler)
        if err:
            return err
        note = self.ctx.vault(account).update_note(note_id, body)
        if note is None:
            return 404, {"ok": False, "reason": "no such note in this vault"}
        return 200, {"ok": True, "note": note}

    def delete(self, handler, body, query, note_id):
        account, err = self.need_account(handler)
        if err:
            return err
        if self.ctx.vault(account).delete_note(note_id):
            return 200, {"ok": True}
        return 404, {"ok": False, "reason": "no such note in this vault"}

    def dossier_get(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        self._carry_legacy_dossier(account)
        out = self.ctx.dossier_act(account, {"action": "state"})
        return 200, out

    def dossier_save(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        if isinstance(body, dict) and "fields" in body \
                and "action" not in body:
            # The PET 1.0 fields door, kept honest: the fields
            # are preserved as a vault note, and the answer
            # says the Dossier is the kit now.
            vault = self.ctx.vault(account)
            doc = vault.save_dossier(body.get("fields") or {})
            self._carry_legacy_dossier(account, force=True)
            return 200, {"ok": True, "dossier": doc["fields"],
                         "updated": doc["updated"],
                         "note": "kept as a vault note — the "
                                 "Dossier is the investigation "
                                 "kit now"}
        out = self.ctx.dossier_act(account, body or {})
        return (200 if out.get("ok") else 200), out

    def _carry_legacy_dossier(self, account, force=False):
        """PET 1.0's dossier was a single fields document. Its
        contents are the account's data: on first sight of the
        kit they are carried into a vault note (folder
        'Dossiers'), never dropped."""
        vault = self.ctx.vault(account)
        doc = vault.dossier()
        fields = doc.get("fields") or {}
        if not fields:
            return
        notes, _f = vault.list_notes("PET 1.0 dossier fields",
                                     "Dossiers")
        if notes and not force:
            return
        import json as _json
        text = _json.dumps(fields, indent=2, ensure_ascii=False)
        if notes:
            vault.update_note(notes[0]["id"], {"text": text})
        else:
            vault.create_note("PET 1.0 dossier fields", text,
                              "Dossiers")

    def export(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        vault = self.ctx.vault(account)
        notes, folders = vault.list_notes()
        full = []
        for n in notes:
            doc = vault.get_note(n["id"])
            if doc is not None:
                full.append(doc)
        return 200, {"ok": True, "notes": full, "folders": folders}

    def raw(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        note_id = (query.get("note") or [""])[0]
        note = self.ctx.vault(account).get_note(note_id)
        if note is None:
            return 404, {"ok": False,
                         "reason": "no such note in this vault"}
        text = "# %s\n\n%s" % (note.get("title") or "",
                                note.get("text") or "")
        return 200, (text.encode("utf-8"),
                     "text/plain; charset=utf-8")

    def folder_delete(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        folder = str(body.get("folder") or "")
        if not folder:
            return 400, {"ok": False, "reason": "name the folder"}
        vault = self.ctx.vault(account)
        notes, _f = vault.list_notes("", folder)
        gone = 0
        for n in notes:
            if vault.delete_note(n["id"]):
                gone += 1
        return 200, {"ok": True, "deleted": gone, "folder": folder}


class SettingsRoutes(Route):
    def get(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        s = account.settings()
        return 200, {"ok": True,
                     "appearance": s.get("appearance") or {},
                     "voice": s.get("voice") or {},
                     "notifications": s.get("notifications") or {},
                     "system": s.get("system") or {}}

    def save(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        section = str(body.get("section") or "")
        values = body.get("values") or {}
        if not isinstance(values, dict):
            return 400, {"ok": False, "reason": "settings values must be a map"}
        settings = account.settings()
        if section == "appearance":
            theme = values.get("theme")
            if theme is not None and theme not in accounts_mod.THEMES:
                # The switch gate: refused by name, stored truth unmoved.
                return 400, {"ok": False,
                             "reason": "%s is not a PET theme — the picker "
                                       "holds Nocturne Row, PeT and LCARS; "
                                       "the stored theme did not change"
                                       % theme,
                             "theme": (settings.get("appearance") or {})
                             .get("theme")}
            settings.setdefault("appearance", {}).update(values)
        elif section == "voice":
            selected = values.get("selected")
            if selected is not None and selected not in accounts_mod.VOICES:
                return 400, {"ok": False,
                             "reason": "%s is not a voice PET holds — the "
                                       "stored voice did not change" % selected,
                             "selected": (settings.get("voice") or {})
                             .get("selected")}
            settings.setdefault("voice", {}).update(values)
        elif section in ("notifications", "system"):
            settings.setdefault(section, {}).update(values)
        else:
            return 400, {"ok": False,
                         "reason": "PET holds no %s settings" % section}
        account.save_settings(settings)
        return 200, {"ok": True, "settings": settings}


class VoiceRoutes(Route):
    def state(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, dict({"ok": True}, **self.ctx.voice.readiness(account))

    def settings(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        selected = body.get("selected")
        if selected not in accounts_mod.VOICES:
            settings = account.settings()
            return 400, {"ok": False,
                         "reason": "%s is not a voice PET holds — the "
                                   "stored voice did not change" % selected,
                         "selected": (settings.get("voice") or {})
                         .get("selected")}
        settings = account.settings()
        settings.setdefault("voice", {})["selected"] = selected
        if isinstance(body.get("rate"), (int, float)):
            settings["voice"]["rate"] = body["rate"]
        account.save_settings(settings)
        return 200, {"ok": True, "selected": selected}

    def speak(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        wav, named = self.ctx.voice.speak(account, body.get("text"))
        if wav is not None:
            return 200, (wav, "audio/wav")
        return 200, named

    def stt(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, self.ctx.voice.stt(account, body.get("audio_b64"))


class BackupRoutes(Route):
    def state(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, dict({"ok": True},
                         **self.ctx.backups.state(account))

    def settings(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        backend = body.get("backend")
        settings = account.settings()
        block = settings.setdefault("backup", {})
        if backend is not None:
            if backend not in accounts_mod.BACKUP_BACKENDS:
                return 400, {"ok": False,
                             "reason": "%s is not a backup road — PET "
                                       "holds GitHub and GitLab; the "
                                       "stored road did not change" % backend,
                             "backend": block.get("backend")}
            block["backend"] = backend
        if isinstance(body.get("items"), list):
            block["items"] = [i for i in body["items"]
                              if i in accounts_mod.BACKUP_ITEMS]
        if isinstance(body.get("repo"), str) and body["repo"]:
            block["repo"] = body["repo"][:80]
        account.save_settings(settings)
        return 200, {"ok": True, "backend": block.get("backend")}

    def run(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        result, why = self.ctx.backups.run(account)
        if result is None:
            return 200, {"ok": False, "reason": why}
        return 200, dict({"ok": True}, **result)

    def preview(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        files, why = self.ctx.backups.fetch(account)
        if files is None:
            return 200, {"ok": False, "reason": why}
        drift, why = backups_mod.preview(account, files)
        if drift is None:
            return 200, {"ok": False, "reason": why}
        return 200, {"ok": True, "drift": drift}

    def apply(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        files, why = self.ctx.backups.fetch(account)
        if files is None:
            return 200, {"ok": False, "reason": why}
        restored, why = backups_mod.apply(account, files)
        if restored is None:
            return 200, {"ok": False, "reason": why}
        return 200, {"ok": True, "restored": restored}

    def github_start(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        flow, why = self.ctx.backups.github.device_start()
        if flow is None:
            return 200, {"ok": False, "reason": why}
        pending = store.read_json(account.dir("config", "github-flow.json"), {})
        pending[flow["deviceCode"]] = flow
        store.write_json(account.dir("config", "github-flow.json"),
                         pending, mode=0o600)
        return 200, {"ok": True, "userCode": flow["userCode"],
                     "verificationUrl": flow["verificationUrl"],
                     "interval": flow["interval"]}

    def github_poll(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        pending = store.read_json(account.dir("config", "github-flow.json"), {})
        if not pending:
            return 200, {"ok": False,
                         "reason": "no GitHub sign-in is in flight"}
        device_code = next(iter(pending))
        result, why = self.ctx.backups.github.device_poll(account, device_code)
        if result is None:
            return 200, {"ok": False, "reason": why}
        if result.get("connected"):
            pending.pop(device_code, None)
            store.write_json(account.dir("config", "github-flow.json"),
                             pending, mode=0o600)
            account.log_event("GitHub road connected")
        return 200, dict({"ok": True}, **result)

    def github_signout(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        account.delete_grant("github")
        return 200, {"ok": True}

    def gitlab_grant_start(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        url, why = self.ctx.oidc.start_grant(account)
        if url is None:
            return 200, {"ok": False, "reason": why}
        return 200, {"ok": True, "authorizeUrl": url}

    def gitlab_grant_revoke(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        account.delete_grant("gitlab")
        account.log_event("GitLab backup grant revoked")
        return 200, {"ok": True}


class SyncRoutes(Route):
    def state(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, dict({"ok": True}, **self.ctx.sync.state(account))

    def run(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        result, why = self.ctx.sync.run(account)
        if result is None:
            return 200, {"ok": False, "reason": why}
        return 200, dict({"ok": True}, **result)

    def outbox(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        receipts = self.ctx.sync.submit(
            account, body.get("writes") or [], _outbox_appliers(self.ctx))
        return 200, {"ok": True, "receipts": receipts}


def _outbox_appliers(ctx):
    def chat_send(account, payload):
        chats = ctx.chats(account)
        chat_id = payload.get("chatId")
        if not chat_id:
            chat = chats.create(payload.get("title"))
            chat_id = chat["id"]
        reply, via, remembered = chats.send(chat_id, payload.get("text"))
        if via in ("no such chat", "empty"):
            raise ValueError("the queued chat write could not land: " + via)
        return {"chatId": chat_id, "reply": reply, "via": via,
                "remembered": remembered}

    def vault_note(account, payload):
        vault = ctx.vault(account)
        note_id = payload.get("id") or payload.get("noteId")
        if note_id:
            note = vault.update_note(note_id, payload)
            if note is None:
                raise ValueError("the queued vault edit names no note "
                                 "in this account")
            return {"noteId": note["id"], "edited": True}
        note = vault.create_note(
            payload.get("title"), payload.get("text"),
            payload.get("folder") or "")
        return {"noteId": note["id"]}

    def case_note(account, payload):
        case = ctx.casework(account).add_note(
            payload.get("caseId"), payload.get("text"),
            payload.get("kind") or "note")
        if case is None:
            raise ValueError("the queued case note names no case "
                             "in this account")
        return {"caseId": case["id"]}

    # The kinds are the shell's own words (pet/app/js) — one
    # contract, spelled the way the client spells it.
    return {"chat-send": chat_send, "vault-note": vault_note,
            "case-note": case_note}


class MetaRoutes(Route):
    def about(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        eng = self.ctx.engine.health()
        return 200, {"ok": True, "system": "PET", "version": VERSION,
                     "bridge": "navi-pet-bridge",
                     "engine": eng,
                     "account": account.public()}

    def docs(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        out = []
        if os.path.isdir(DOCS_DIR):
            for name in sorted(os.listdir(DOCS_DIR)):
                if name.endswith(".md"):
                    out.append({"name": name[:-3],
                                "title": name[:-3].replace("-", " ").title()})
        return 200, {"ok": True, "docs": out}

    def doc(self, handler, body, query, name):
        account, err = self.need_account(handler)
        if err:
            return err
        if "/" in name or ".." in name:
            return 404, {"ok": False, "reason": "no such document"}
        path = os.path.join(DOCS_DIR, name + ".md")
        if not os.path.isfile(path):
            return 404, {"ok": False, "reason": "no such document"}
        return 200, {"ok": True, "name": name,
                     "text": store.read_text(path)}

    def guardian(self, handler, body, query):
        account, err = self.need_account(handler)
        if err:
            return err
        return 200, {"ok": True, "state": "watching",
                     "events": account.events()}


def _esc(text):
    return (str(text or "").replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;"))


def _page(title, body_html):
    html = ("<!DOCTYPE html><html><head><meta charset='utf-8'>"
            "<meta name='viewport' content='width=device-width,"
            "initial-scale=1'><title>" + _esc(title) + " — PET</title>"
            "<style>body{font-family:system-ui;background:#0b0e13;"
            "color:#e9e2d0;display:flex;min-height:100dvh;align-items:"
            "center;justify-content:center;margin:0}main{max-width:"
            "32rem;padding:2rem}a{color:#35c4a8}</style></head><body>"
            "<main><h1>" + _esc(title) + "</h1><p>" + body_html
            + "</p></main></body></html>")
    return (html.encode(), "text/html; charset=utf-8")


class Router:
    def __init__(self, cfg):
        self.ctx = Context(cfg)
        ctx = self.ctx
        self.auth = AuthRoutes(ctx)
        self.sessions = SessionRoutes(ctx)
        self.home = HomeRoutes(ctx)
        self.chats = ChatRoutes(ctx)
        self.persona = PersonaRoutes(ctx)
        self.rag = RagRoutes(ctx)
        self.house = HouseRoutes(ctx)
        self.cases = CaseRoutes(ctx)
        self.vault = VaultRoutes(ctx)
        self.settings = SettingsRoutes(ctx)
        self.voice = VoiceRoutes(ctx)
        self.backups = BackupRoutes(ctx)
        self.sync = SyncRoutes(ctx)
        self.meta = MetaRoutes(ctx)

    def dispatch(self, handler, method, path, query, body):
        p = path
        # -- the passport office's legs (no session needed)
        if method == "GET" and p == "/gateway/signin":
            return self.auth.signin(handler, query)
        if method == "GET" and p == "/gateway/callback":
            return self.auth.callback(handler, query)
        if method == "GET" and p == "/api/session":
            return self.sessions.session(handler, body, query)
        if method == "POST" and p == "/api/signout":
            return self.sessions.signout(handler, body, query)
        # -- account routes
        table = [
            ("GET", "/api/devices", self.sessions.devices),
            ("POST", "/api/devices/revoke", self.sessions.revoke),
            ("GET", "/api/home", self.home.home),
            ("GET", "/api/presence", self.home.presence),
            ("GET", "/api/chats", self.chats.list),
            ("POST", "/api/chats", self.chats.create),
            ("GET", "/api/persona", self.persona.get),
            ("POST", "/api/persona", self.persona.save),
            ("POST", "/api/persona/shards", self.persona.shard_save),
            ("POST", "/api/persona/shards/delete", self.persona.shard_delete),
            ("POST", "/api/persona/shards/active", self.persona.shard_active),
            ("GET", "/api/rag", self.rag.list),
            ("POST", "/api/rag/packs", self.rag.add),
            ("POST", "/api/rag/packs/delete", self.rag.delete),
            ("GET", "/api/wire", self.house.wire),
            ("GET", "/api/wire/article", self.house.wire_article),
            ("POST", "/api/wire/watches", self.house.watch_set),
            ("GET", "/api/row", self.house.row),
            ("GET", "/api/row/podcast", self.house.row_podcast),
            ("GET", "/api/row/article", self.house.row_article),
            ("GET", "/api/feed", self.house.feed),
            ("GET", "/api/cases", self.cases.list),
            ("POST", "/api/cases", self.cases.create),
            ("POST", "/api/cases/file", self.cases.file),
            ("POST", "/api/cases/create", self.cases.create),
            ("GET", "/api/cases/detail", self.cases.detail_q),
            ("POST", "/api/cases/update", self.cases.update),
            ("POST", "/api/cases/delete-finding",
             self.cases.delete_finding),
            ("POST", "/api/cases/register", self.cases.register),
            ("POST", "/api/cases/review", self.cases.review),
            ("POST", "/api/cases/evidence", self.cases.evidence),
            ("GET", "/api/cases/evidence-file",
             self.cases.evidence_file),
            ("POST", "/api/cases/report", self.cases.report),
            ("POST", "/api/cases/open", self.cases.open_case),
            ("POST", "/api/cases/chat", self.cases.chat),
            ("POST", "/api/cases/draft", self.cases.draft),
            ("POST", "/api/cases/delete", self.cases.delete_case),
            ("POST", "/api/cases/shelf", self.cases.shelf),
            ("POST", "/api/cases/timeline", self.cases.timeline),
            ("GET", "/api/vault", self.vault.list),
            ("GET", "/api/vault/export", self.vault.export),
            ("GET", "/api/vault/raw", self.vault.raw),
            ("POST", "/api/vault/notes", self.vault.create),
            ("POST", "/api/vault/folder/delete",
             self.vault.folder_delete),
            ("GET", "/api/dossier", self.vault.dossier_get),
            ("POST", "/api/dossier", self.vault.dossier_save),
            ("GET", "/api/settings", self.settings.get),
            ("POST", "/api/settings", self.settings.save),
            ("GET", "/api/voice", self.voice.state),
            ("POST", "/api/voice/settings", self.voice.settings),
            ("POST", "/api/voice/speak", self.voice.speak),
            ("POST", "/api/voice/stt", self.voice.stt),
            ("GET", "/api/backups", self.backups.state),
            ("POST", "/api/backups/settings", self.backups.settings),
            ("POST", "/api/backups/run", self.backups.run),
            ("POST", "/api/backups/import/preview", self.backups.preview),
            ("POST", "/api/backups/import/apply", self.backups.apply),
            ("POST", "/api/backups/github/start", self.backups.github_start),
            ("POST", "/api/backups/github/poll", self.backups.github_poll),
            ("POST", "/api/backups/github/signout",
             self.backups.github_signout),
            ("GET", "/api/backups/gitlab/grant/start",
             self.backups.gitlab_grant_start),
            ("POST", "/api/backups/gitlab/grant/revoke",
             self.backups.gitlab_grant_revoke),
            ("GET", "/api/sync", self.sync.state),
            ("POST", "/api/sync/run", self.sync.run),
            ("POST", "/api/outbox", self.sync.outbox),
            ("GET", "/api/about", self.meta.about),
            ("GET", "/api/docs", self.meta.docs),
            ("GET", "/api/guardian", self.meta.guardian),
        ]
        for m, route_path, fn in table:
            if method == m and p == route_path:
                return fn(handler, body, query)
        # -- parameterized routes
        if method == "GET" and p.startswith("/api/chats/"):
            return self.chats.get(handler, body, query, p[len("/api/chats/"):])
        if method == "POST" and p.startswith("/api/chats/"):
            rest = p[len("/api/chats/"):]
            if "/" in rest:
                chat_id, action = rest.split("/", 1)
                if action == "send":
                    return self.chats.send(handler, body, query, chat_id)
                return self.chats.act(handler, body, query, chat_id, action)
        if method == "GET" and p.startswith("/api/cases/"):
            return self.cases.get(handler, body, query, p[len("/api/cases/"):])
        if method == "POST" and p.startswith("/api/cases/"):
            rest = p[len("/api/cases/"):]
            if "/" in rest:
                case_id, action = rest.split("/", 1)
                if action == "notes":
                    return self.cases.note(handler, body, query, case_id)
                if action == "status":
                    return self.cases.status(handler, body, query, case_id)
        if method == "GET" and p.startswith("/api/vault/notes/"):
            return self.vault.get(handler, body, query,
                                  p[len("/api/vault/notes/"):])
        if method == "POST" and p.startswith("/api/vault/notes/"):
            rest = p[len("/api/vault/notes/"):]
            if rest.endswith("/delete"):
                return self.vault.delete(handler, body, query,
                                         rest[:-len("/delete")])
            return self.vault.update(handler, body, query, rest)
        if method == "GET" and p.startswith("/api/docs/"):
            return self.meta.doc(handler, body, query, p[len("/api/docs/"):])
        if p.startswith("/api/"):
            return 404, {"ok": False,
                         "reason": "PET holds no such route: " + p}
        return None  # static


def make_handler(router):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            pass

        def _body(self):
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except Exception:
                length = 0
            if length <= 0:
                return {}
            raw = self.rfile.read(length)
            try:
                doc = json.loads(raw.decode("utf-8", "replace"))
                return doc if isinstance(doc, dict) else {}
            except Exception:
                return {}

        def _send(self, status, payload, extra_headers=None):
            if isinstance(payload, tuple) and len(payload) == 2 \
                    and isinstance(payload[0], (bytes, bytearray)):
                data, ctype = payload
                self.send_response(status)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                for k, v in (extra_headers or {}).items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(data)
                return
            data = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            for k, v in (extra_headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(data)

        def _redirect(self, location, cookie=None, clear=False):
            self.send_response(302)
            self.send_header("Location", location)
            if cookie:
                self.send_header("Set-Cookie",
                                 SessionStore.cookie_header(cookie))
            if clear:
                self.send_header("Set-Cookie", SessionStore.clear_header())
            self.send_header("Content-Length", "0")
            self.end_headers()

        def _handle(self, method):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            query = urllib.parse.parse_qs(parsed.query)
            body = self._body() if method in ("POST", "PUT") else {}
            try:
                result = router.dispatch(self, method, path, query, body)
            except Exception as e:
                self._send(500, {"ok": False,
                                 "reason": "the PET bridge hit a fault: "
                                           + str(e)[:160]})
                return
            if result is None:
                self._static(path)
                return
            if isinstance(result, tuple) and result and result[0] == "redirect":
                self._redirect(result[1])
                return
            if isinstance(result, tuple) and result \
                    and result[0] == "redirect-cookie":
                self._redirect(result[1], cookie=result[2])
                return
            if isinstance(result, tuple) and result \
                    and result[0] == "clear-cookie":
                self._send(result[1], result[2])
                # clear via a second header set below
                return
            status, payload = result
            self._send(status, payload)

        def _static(self, path):
            rel = path.lstrip("/")
            if rel == "":
                rel = "index.html"
            if ".." in rel.split("/"):
                self._send(404, {"ok": False, "reason": "no such file"})
                return
            full = os.path.join(APP_DIR, rel)
            if not os.path.isfile(full):
                # SPA posture: unknown non-API paths serve the shell.
                full = os.path.join(APP_DIR, "index.html")
                if not os.path.isfile(full):
                    self._send(404, {"ok": False,
                                     "reason": "the PET app is not "
                                               "installed here"})
                    return
                rel = "index.html"
            ext = os.path.splitext(full)[1].lower()
            data = store.read_bytes(full, b"")
            self._send(200, (data, CONTENT_TYPES.get(
                ext, "application/octet-stream")))

        def do_GET(self):
            self._handle("GET")

        def do_POST(self):
            self._handle("POST")

    return Handler


def serve(cfg):
    router = Router(cfg)
    server = ThreadingHTTPServer((cfg.host, cfg.port),
                                 make_handler(router))
    return server
