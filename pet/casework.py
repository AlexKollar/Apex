"""casework — the account's Case Files, whole.

The seat's casework suite (Case Files in the Casework group)
ported into PET's per-account store: the manifest, findings
with the lead/confirmed review law, the entities / observables
/ tasks registers, evidence files under a SHA-256 custody
register, the timeline, wire matches, the report export, the
open-case pointer, the bound case chat, the shelf, and the
draft swipe from a chat. Payload shapes follow the seat's
(case_detail_payload and kin) so the borrowed view logic and
the reader's file-to-a-case act keep their meanings; the
storage is PET's own JSON under the account's vault/ root —
the partition is the directory, as everywhere in this system.
"""

import hashlib
import os
import re
import threading
import time
import uuid

from . import store

SEVERITIES = ("critical", "high", "medium", "low", "info")
CASE_TYPES = ("incident", "investigation", "research", "hunt", "locate")
PRIORITIES = ("low", "normal", "high", "critical")
REGISTERS = ("entities", "observables", "tasks", "evidence")

_IP = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
_DOMAIN = re.compile(r"\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|gg|xyz|info|biz|"
                     r"top|site|online|club|live|tv|me|co|dev|app)\b", re.I)
_URL = re.compile(r"https?://[^\s<>'\")]+")
_HASH = re.compile(r"\b[a-fA-F0-9]{32,64}\b")
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.]+\b")
_WALLET = re.compile(r"\b(?:0x[a-fA-F0-9]{40}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b")


def _slug(name):
    s = re.sub(r"[^A-Za-z0-9]+", "-", str(name or "")).strip("-").lower()
    return s or "case"


def _stamp(ts=None):
    return time.strftime("%Y-%m-%d %H:%M",
                         time.localtime(ts or time.time()))


def _day(ts=None):
    return time.strftime("%Y-%m-%d", time.localtime(ts or time.time()))


class CaseWork:
    """One account's casebook. `vault` is the account's Vault;
    `chats` is a zero-arg callable returning the account's
    ChatStore (for the bound case chats), or None."""

    def __init__(self, vault, chats=None):
        self.vault = vault
        self.account = vault.account
        self._chats = chats
        self._lock = threading.RLock()

    # -- storage ---------------------------------------------------
    def _path(self):
        return self.account.dir("vault", "cases.json")

    def _open_path(self):
        return self.account.dir("vault", "casework-open.json")

    def _evidence_dir(self, slug):
        return self.account.dir("vault", "evidence", slug)

    def _load(self):
        data = store.read_json(self._path(), {"cases": []})
        if not isinstance(data, dict) or \
                not isinstance(data.get("cases"), list):
            return {"cases": []}
        for c in data["cases"]:
            self._normalize(c)
        return data

    def _save(self, data):
        store.write_json(self._path(), data)

    @staticmethod
    def _normalize(c):
        """Bring a record of any PET vintage to the full shape.
        Legacy records (the 1.0 store: id/title/notes/evidence
        filings) gain the seat's fields empty rather than losing
        what they carry."""
        c.setdefault("slug", c.get("id") or _slug(c.get("title")))
        c["id"] = c["slug"]
        c.setdefault("name", c.get("title") or "Untitled case")
        c["title"] = c["name"]
        for k, v in (("client", ""), ("scope", ""), ("summary", ""),
                     ("type", "investigation"), ("priority", "normal"),
                     ("owner", ""), ("outcome", ""), ("closed", "")):
            c.setdefault(k, v)
        c.setdefault("tags", [])
        c.setdefault("related", [])
        c.setdefault("sensitive", False)
        c.setdefault("status", "open")
        c.setdefault("opened", _day(c.get("created")))
        c.setdefault("findings", [])
        c.setdefault("entities", [])
        c.setdefault("observables", [])
        c.setdefault("tasks", [])
        c.setdefault("timeline", [])
        c.setdefault("custody", [])
        c.setdefault("shelf", [])
        c.setdefault("chatId", None)
        # Legacy evidence filings (the reader's file-to-a-case
        # items and the 1.0 store's evidence) stand as filed
        # exhibits, apart from uploaded evidence FILES.
        filed, files = [], []
        for e in c.get("evidence") or []:
            if isinstance(e, dict) and e.get("stored"):
                files.append(e)
            elif isinstance(e, dict):
                filed.append(e)
        c["evidence"] = files
        c.setdefault("filed", filed)
        return c

    def _find(self, data, slug):
        for c in data["cases"]:
            if c["slug"] == slug:
                return c
        return None

    def open_slug(self):
        data = store.read_json(self._open_path(), {})
        return str(data.get("open") or "") if isinstance(data, dict) else ""

    # -- payloads ----------------------------------------------------
    def _head(self, c):
        unverified = self._unverified(c)
        return {
            "slug": c["slug"], "id": c["slug"], "name": c["name"],
            "title": c["name"], "client": c.get("client") or "",
            "scope": c.get("scope") or "", "summary": c.get("summary") or "",
            "type": c.get("type") or "investigation",
            "priority": c.get("priority") or "normal",
            "status": c.get("status") or "open",
            "opened": c.get("opened") or "", "closed": c.get("closed") or "",
            "outcome": c.get("outcome") or "",
            "owner": c.get("owner") or "",
            "tags": list(c.get("tags") or []),
            "related": list(c.get("related") or []),
            "sensitive": bool(c.get("sensitive")),
            "findings": len(c.get("findings") or []),
            "evidence": len(c.get("evidence") or [])
                        + len(c.get("filed") or []),
            "timeline": len(c.get("timeline") or [])
                        + len(c.get("notes") or []),
            "entities": len(c.get("entities") or []),
            "observables": len(c.get("observables") or []),
            "tasksOpen": len([t for t in c.get("tasks") or []
                              if str((t.get("fields") or {}).get("done")
                                     or "").lower() != "yes"]),
            "unverified": unverified,
            "created": c.get("created"), "updated": c.get("updated"),
            "notes": len(c.get("notes") or []),
        }

    @staticmethod
    def _unverified(c):
        n = 0
        for f in c.get("findings") or []:
            if f.get("state") == "lead":
                n += 1
        for reg in ("entities", "observables"):
            for e in c.get(reg) or []:
                if (e.get("fields") or {}).get("state") == "lead":
                    n += 1
        return n

    def list_payload(self):
        data = self._load()
        out = [self._head(c) for c in data["cases"]]
        out.sort(key=lambda c: c.get("updated") or 0, reverse=True)
        return {"ok": True, "cases": out, "open": self.open_slug()}

    def detail_payload(self, slug, house=None):
        data = self._load()
        c = self._find(data, slug)
        if c is None:
            return None
        out = self._head(c)
        out.update({
            "findings": list(c.get("findings") or []),
            "entities": list(c.get("entities") or []),
            "observables": list(c.get("observables") or []),
            "tasks": list(c.get("tasks") or []),
            "evidence": list(c.get("evidence") or []),
            "filed": list(c.get("filed") or []),
            "timeline": list(c.get("timeline") or []),
            "notesLog": list(c.get("notes") or []),
            "custody": list(c.get("custody") or []),
            "shelf": list(c.get("shelf") or []),
            "chatId": c.get("chatId"),
            "isOpen": self.open_slug() == slug,
        })
        if house is not None:
            out["wireMatches"] = self.wire_matches(c, house)
        return out

    # -- create / update / delete ------------------------------------
    def create(self, name, client="", scope="", fields=None):
        name = str(name or "").strip()
        if not name:
            return None, "A case needs a name."
        fields = fields if isinstance(fields, dict) else {}
        with self._lock:
            data = self._load()
            base = _slug(name)
            slug, n = base, 2
            while self._find(data, slug) is not None:
                slug = "%s-%d" % (base, n)
                n += 1
            now = time.time()
            c = self._normalize({
                "slug": slug, "name": name[:160],
                "client": str(client or "")[:160],
                "scope": str(scope or "")[:300],
                "created": now, "updated": now})
            self._apply_fields(c, fields)
            data["cases"].append(c)
            self._save(data)
            self.account.log_event("case opened: %s" % c["name"])
            return self.detail_payload(slug), None

    @staticmethod
    def _split_list(v):
        if isinstance(v, list):
            return [str(x).strip() for x in v if str(x).strip()]
        return [p.strip() for p in str(v or "").split(",") if p.strip()]

    def _apply_fields(self, c, fields):
        if not isinstance(fields, dict):
            return
        for k in ("summary", "owner", "outcome"):
            if k in fields:
                c[k] = str(fields[k] or "")[:600]
        if "type" in fields and str(fields["type"]) in CASE_TYPES:
            c["type"] = str(fields["type"])
        if "priority" in fields and str(fields["priority"]) in PRIORITIES:
            c["priority"] = str(fields["priority"])
        if "status" in fields and str(fields["status"]) in ("open", "closed"):
            was = c.get("status")
            c["status"] = str(fields["status"])
            if c["status"] == "closed" and was != "closed":
                c["closed"] = _day()
            if c["status"] == "open":
                c["closed"] = ""
        if "tags" in fields:
            c["tags"] = self._split_list(fields["tags"])[:24]
        if "related" in fields:
            c["related"] = self._split_list(fields["related"])[:24]
        if "sensitive" in fields:
            v = fields["sensitive"]
            c["sensitive"] = v is True or str(v).lower() in ("yes", "true", "1")
        c["updated"] = time.time()

    def update(self, slug, fields):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            self._apply_fields(c, fields)
            self._save(data)
            return self.detail_payload(slug), None

    def delete(self, slug):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            chat_id = c.get("chatId")
            data["cases"] = [x for x in data["cases"] if x["slug"] != slug]
            self._save(data)
            # The evidence files go with the case.
            edir = self._evidence_dir(slug)
            if os.path.isdir(edir):
                for name in os.listdir(edir):
                    try:
                        os.unlink(os.path.join(edir, name))
                    except Exception:
                        pass
                try:
                    os.rmdir(edir)
                except Exception:
                    pass
            if self.open_slug() == slug:
                store.write_json(self._open_path(), {"open": ""})
            if chat_id and self._chats is not None:
                try:
                    self._chats().delete(chat_id)
                except Exception:
                    pass
            self.account.log_event("case deleted: %s" % c["name"])
            return {"slug": slug, "name": c["name"],
                    "chatRemoved": bool(chat_id)}, None

    def set_status_any(self, slug, status):
        """The PET 1.0 status door: the seat's law is open /
        closed, but the 1.0 store let the account spell its
        own status word; the word is kept as spoken."""
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None
            st = str(status or "open")[:40]
            if st in ("open", "closed"):
                self._apply_fields(c, {"status": st})
            else:
                c["status"] = st
                c["updated"] = time.time()
            self._save(data)
            return self.detail_payload(slug)

    def set_open(self, slug):
        with self._lock:
            data = self._load()
            if slug and self._find(data, slug) is None:
                return None, "No such case in this account."
            store.write_json(self._open_path(), {"open": slug or ""})
            chat = self.chat_ensure(slug) if slug else None
            return {"open": slug or "",
                    "chatId": chat["id"] if chat else None}, None

    # -- migration doors (pet/migrate_casework.py) -------------------
    def rename_slug(self, old, new):
        with self._lock:
            data = self._load()
            c = self._find(data, old)
            if c is None or self._find(data, new) is not None:
                return False
            c["slug"] = new
            c["id"] = new
            self._save(data)
            return True

    def import_meta(self, slug, meta):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return
            for k in ("status", "opened", "closed", "outcome"):
                if meta.get(k):
                    c[k] = str(meta[k])[:300]
            self._save(data)

    def import_finding(self, slug, f):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return
            state = f.get("state") or (
                "lead" if f.get("author") == "navi" else "confirmed")
            c.setdefault("findings", []).append({
                "file": str(f.get("file") or
                            uuid.uuid4().hex[:12] + ".md"),
                "title": str(f.get("title") or "Untitled finding"),
                "severity": f.get("severity") or "info",
                "internal": bool(f.get("internal")),
                "filed": str(f.get("filed") or ""),
                "author": f.get("author") or "operator",
                "state": state,
                "element": str(f.get("element") or ""),
                "dossierId": str(f.get("dossierId") or ""),
                "elements": list(f.get("elements") or []),
                "body": str(f.get("body") or "")})
            self._save(data)

    def import_timeline(self, slug, entry):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return
            c.setdefault("timeline", []).append({
                "title": str(entry.get("title") or "Entry"),
                "date": str(entry.get("date") or ""),
                "body": str(entry.get("body") or "")})
            self._save(data)

    def import_register(self, slug, register, entry):
        if register not in ("entities", "observables", "tasks"):
            return
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return
            c.setdefault(register, []).append({
                "key": str(entry.get("key") or
                           uuid.uuid4().hex[:12]),
                "heading": str(entry.get("heading") or ""),
                "fields": dict(entry.get("fields") or {}),
                "body": str(entry.get("body") or "")})
            self._save(data)

    # -- findings ------------------------------------------------------
    def file_entry(self, slug, kind, title, body, severity="info",
                   internal=False, author="operator", state=None,
                   element="", dossier_id="", elements=None):
        kind = str(kind or "finding").lower()
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            now = time.time()
            if kind == "timeline":
                entry = {"title": str(title or "Entry")[:200],
                         "date": _stamp(now), "body": str(body or "")}
                c.setdefault("timeline", []).append(entry)
                c["updated"] = now
                self._save(data)
                return {"filed": entry, "kind": "timeline"}, None
            if kind == "evidence":
                # A text exhibit: the text itself is the item,
                # its custody fields on its face (the seat's
                # #326 shape).
                text = str(body or "")
                ev = {"name": str(title or "Text exhibit")[:200],
                      "size": len(text.encode("utf-8")),
                      "sha256": store.sha256_hex(text),
                      "description": text[:4000],
                      "acquired": _stamp(now),
                      "custody": "Text exhibit — filed from chat.",
                      "registered": True, "exhibit": True}
                c.setdefault("filed", []).append({
                    "at": now, "title": ev["name"], "text": text[:4000],
                    "source": "chat", "url": "", "exhibit": True,
                    "sha256": ev["sha256"]})
                c["updated"] = now
                self._save(data)
                return {"filed": ev, "kind": "evidence"}, None
            sev = str(severity or "info").lower()
            if sev not in SEVERITIES:
                sev = "info"
            f = {"file": uuid.uuid4().hex[:12] + ".md",
                 "title": str(title or "Untitled finding")[:200],
                 "severity": sev, "internal": bool(internal),
                 "filed": _stamp(now),
                 "author": "navi" if author == "navi" else "operator",
                 "state": state if state in ("lead", "confirmed")
                          else ("lead" if author == "navi" else "confirmed"),
                 "element": str(element or ""),
                 "dossierId": str(dossier_id or ""),
                 "elements": [str(x) for x in (elements or [])],
                 "body": str(body or "")}
            c.setdefault("findings", []).append(f)
            c["updated"] = now
            self._save(data)
            return {"filed": f, "kind": "finding"}, None

    def delete_finding(self, slug, file, reason=""):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            gone = None
            keep = []
            for f in c.get("findings") or []:
                if f.get("file") == file and gone is None:
                    gone = f
                else:
                    keep.append(f)
            if gone is None:
                return None, "No such finding in this case."
            c["findings"] = keep
            line = "Finding deleted: %s (%s)%s" % (
                gone.get("title"), gone.get("file"),
                (" — " + str(reason)) if reason else "")
            c.setdefault("custody", []).append(
                {"at": _stamp(), "line": line})
            c.setdefault("timeline", []).append(
                {"title": "Finding deleted", "date": _stamp(),
                 "body": line})
            c["updated"] = time.time()
            self._save(data)
            return {"deleted": gone.get("title")}, None

    # -- registers (entities / observables / tasks) --------------------
    def register_add(self, slug, register, heading, fields=None,
                     body="", unverified=False, author="operator"):
        register = str(register or "").lower()
        if register not in ("entities", "observables", "tasks"):
            return None, "No such register."
        heading = str(heading or "").strip()
        if not heading:
            return None, "The entry needs a heading."
        fields = dict(fields) if isinstance(fields, dict) else {}
        if unverified or author == "navi":
            fields.setdefault("state", "lead")
            fields.setdefault("author", "navi")
        else:
            fields.setdefault("state", "confirmed")
            fields.setdefault("author", "operator")
        fields.setdefault("filed", _stamp())
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            entry = {"key": uuid.uuid4().hex[:12],
                     "heading": heading[:240],
                     "fields": {k: str(v)[:300] for k, v in fields.items()},
                     "body": str(body or "")[:4000]}
            c.setdefault(register, []).append(entry)
            c["updated"] = time.time()
            self._save(data)
            return self.detail_payload(slug), None

    def review(self, slug, register, key, action):
        register = str(register or "").lower()
        if register not in ("entities", "observables", "tasks", "findings"):
            return None, "No such register."
        action = str(action or "").lower()
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            if register == "findings":
                for f in c.get("findings") or []:
                    if f.get("file") == key:
                        if action == "promote":
                            f["state"] = "confirmed"
                        elif action == "strike":
                            c["findings"] = [
                                x for x in c["findings"] if x is not f]
                            c.setdefault("timeline", []).append({
                                "title": "Lead struck", "date": _stamp(),
                                "body": "Finding struck on review: %s"
                                        % f.get("title")})
                        else:
                            return None, "No such review action."
                        c["updated"] = time.time()
                        self._save(data)
                        return self.detail_payload(slug), None
                return None, "No such entry in this case."
            for e in c.get(register) or []:
                if e.get("key") == key:
                    f = e.setdefault("fields", {})
                    if action == "promote":
                        f["state"] = "confirmed"
                    elif action == "strike":
                        c[register] = [x for x in c[register] if x is not e]
                        c.setdefault("timeline", []).append({
                            "title": "Lead struck", "date": _stamp(),
                            "body": "%s struck on review: %s"
                                    % (register[:-1].title(),
                                       e.get("heading"))})
                    elif register == "tasks" and action == "approve":
                        f["state"] = "confirmed"
                    elif register == "tasks" and action == "dismiss":
                        c[register] = [x for x in c[register] if x is not e]
                        c.setdefault("timeline", []).append({
                            "title": "Task dismissed", "date": _stamp(),
                            "body": "Proposed task dismissed: %s"
                                    % e.get("heading")})
                    elif register == "tasks" and action in ("done", "reopen"):
                        f["done"] = "yes" if action == "done" else "no"
                    else:
                        return None, "No such review action."
                    c["updated"] = time.time()
                    self._save(data)
                    return self.detail_payload(slug), None
            return None, "No such entry in this case."

    # -- evidence files --------------------------------------------------
    def add_evidence_file(self, slug, filename, raw, description="",
                          acquired="", custody=""):
        filename = os.path.basename(str(filename or "evidence.bin"))
        if not filename:
            return None, "The evidence needs a file name."
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            edir = self._evidence_dir(slug)
            os.makedirs(edir, exist_ok=True)
            dest = os.path.join(edir, filename)
            n = 2
            while os.path.exists(dest):
                stem, ext = os.path.splitext(filename)
                dest = os.path.join(edir, "%s-%d%s" % (stem, n, ext))
                n += 1
            store.write_bytes(dest, raw or b"")
            ev = {"name": os.path.basename(dest),
                  "size": len(raw or b""),
                  "sha256": store.sha256_hex(raw or b""),
                  "description": str(description or "")[:2000],
                  "acquired": str(acquired or _stamp()),
                  "custody": str(custody or
                                 "Filed through PET by the account holder."),
                  "registered": True, "stored": True}
            c.setdefault("evidence", []).append(ev)
            c["updated"] = time.time()
            self._save(data)
            return ev, None

    def evidence_bytes(self, slug, name):
        name = os.path.basename(str(name or ""))
        path = os.path.join(self._evidence_dir(slug), name)
        if not os.path.isfile(path):
            return None
        return store.read_bytes(path)

    # -- filed items (the reader's door) ---------------------------------
    def file_item(self, slug, item):
        """The reader/Wire file-to-a-case act, unchanged in
        shape from PET 1.0: an item lands as a filed exhibit on
        the case. With no slug, a case is born from the item."""
        with self._lock:
            if not slug:
                case, err = self.create(
                    "Filed: " + str(item.get("title") or "item")[:120])
                if err:
                    return None, err
                slug = case["slug"]
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            c.setdefault("filed", []).append({
                "at": time.time(),
                "title": str(item.get("title") or "")[:200],
                "text": str(item.get("summary") or item.get("text")
                            or "")[:2000],
                "source": str(item.get("source") or ""),
                "url": str(item.get("url") or "")})
            c["updated"] = time.time()
            self._save(data)
            return self.detail_payload(slug), None

    # -- timeline / notes --------------------------------------------------
    def add_timeline(self, slug, title, body):
        return self.file_entry(slug, "timeline", title, body)

    def add_note(self, slug, text, kind="note"):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None
            c.setdefault("notes", []).append(
                {"at": time.time(), "text": str(text or ""),
                 "kind": str(kind or "note")})
            c["updated"] = time.time()
            self._save(data)
            return self.detail_payload(slug)

    # -- wire matches -------------------------------------------------------
    def case_terms(self, c):
        terms = []
        for e in c.get("observables") or []:
            if e.get("heading"):
                terms.append(e["heading"])
        for e in c.get("entities") or []:
            if e.get("heading"):
                terms.append(e["heading"])
        return [t for t in terms if len(t) >= 3][:40]

    def wire_matches(self, c, house):
        terms = self.case_terms(c)
        if not terms:
            return []
        out = []
        for tab in ("news", "cves"):
            try:
                payload = house.wire_tab(tab)
            except Exception:
                continue
            items = payload.get("items") if isinstance(payload, dict) else None
            for it in items or []:
                hay = (str(it.get("title") or "") + "\n"
                       + str(it.get("summary") or "")).lower()
                for t in terms:
                    if t.lower() in hay:
                        out.append({
                            "title": it.get("title") or "",
                            "kind": tab, "term": t,
                            "sourceLabel": it.get("sourceLabel")
                                           or it.get("source") or "",
                            "link": it.get("url") or "",
                            "kev": bool(it.get("kev"))})
                        break
                if len(out) >= 10:
                    return out
        return out

    # -- report --------------------------------------------------------------
    def report(self, slug):
        data = self._load()
        c = self._find(data, slug)
        if c is None:
            return None, 0, "No such case in this account."
        lines = ["# Case report — %s" % c["name"], ""]
        meta = []
        if c.get("client"):
            meta.append("Client: %s" % c["client"])
        if c.get("scope"):
            meta.append("Scope: %s" % c["scope"])
        meta.append("Status: %s" % c.get("status"))
        meta.append("Type: %s · Priority: %s"
                    % (c.get("type"), c.get("priority")))
        meta.append("Opened: %s" % c.get("opened"))
        if c.get("status") == "closed":
            meta.append("Closed: %s — outcome: %s"
                        % (c.get("closed"), c.get("outcome") or "—"))
        lines += meta + [""]
        if c.get("summary"):
            lines += ["## Summary", "", c["summary"], ""]
        withheld = 0
        lines += ["## Findings", ""]
        for f in c.get("findings") or []:
            if f.get("internal"):
                withheld += 1
                continue
            lines += ["### %s (%s%s)" % (
                f.get("title"), str(f.get("severity") or "info").upper(),
                ", lead — unverified" if f.get("state") == "lead" else ""),
                "", f.get("body") or "", ""]
        if withheld:
            lines += ["_%d internal note(s) withheld from this export._"
                      % withheld, ""]
        for reg, label in (("entities", "Entities"),
                           ("observables", "Observables")):
            if c.get(reg):
                lines += ["## %s" % label, ""]
                for e in c[reg]:
                    f = e.get("fields") or {}
                    lines.append("- **%s**%s%s" % (
                        e.get("heading"),
                        (" — " + f["role"]) if f.get("role") else "",
                        (" [%s]" % f["kind"]) if f.get("kind") else ""))
                    if e.get("body"):
                        lines.append("  %s" % e["body"])
                lines.append("")
        if c.get("tasks"):
            lines += ["## Tasks", ""]
            for e in c["tasks"]:
                f = e.get("fields") or {}
                box = "x" if str(f.get("done") or "").lower() == "yes" else " "
                lines.append("- [%s] %s" % (box, e.get("heading")))
            lines.append("")
        if c.get("evidence") or c.get("filed"):
            lines += ["## Evidence register", ""]
            for ev in c.get("evidence") or []:
                lines.append("- %s — %d bytes — SHA-256 %s"
                             % (ev.get("name"), ev.get("size") or 0,
                                ev.get("sha256") or "not registered"))
                if ev.get("description"):
                    lines.append("  %s" % ev["description"])
            for ev in c.get("filed") or []:
                lines.append("- %s (filed exhibit)%s"
                             % (ev.get("title"),
                                (" — " + ev["url"]) if ev.get("url") else ""))
            lines.append("")
        if c.get("timeline") or c.get("notes"):
            lines += ["## Timeline", ""]
            for e in c.get("timeline") or []:
                lines += ["### %s — %s" % (e.get("date"), e.get("title")),
                          "", e.get("body") or "", ""]
            for n in c.get("notes") or []:
                lines += ["### %s — note" % _stamp(n.get("at")),
                          "", n.get("text") or "", ""]
        return "\n".join(lines).strip() + "\n", withheld, None

    # -- case chat -------------------------------------------------------------
    def chat_ensure(self, slug):
        if self._chats is None:
            return None
        data = self._load()
        c = self._find(data, slug)
        if c is None:
            return None
        chats = self._chats()
        if c.get("chatId"):
            rec = chats.get(c["chatId"])
            if rec is not None:
                return rec
        rec = chats.create("Case: %s" % c["name"])
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is not None:
                c["chatId"] = rec["id"]
                self._save(data)
        return rec

    def chat_for(self, slug):
        if self._chats is None:
            return None
        data = self._load()
        c = self._find(data, slug)
        if c is None or not c.get("chatId"):
            return None
        return self._chats().get(c["chatId"])

    # -- shelf -------------------------------------------------------------------
    def shelf(self, slug):
        data = self._load()
        c = self._find(data, slug)
        return list(c.get("shelf") or []) if c else None

    def shelf_add(self, slug, card, by="operator"):
        card = card if isinstance(card, dict) else {}
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, None, "No such case in this account."
            ref = uuid.uuid4().hex[:12]
            note = {"ref": ref, "by": by, "at": _stamp(),
                    "title": str(card.get("title") or "")[:200],
                    "text": str(card.get("text") or "")[:4000],
                    "source": str(card.get("source") or "")[:200],
                    "url": str(card.get("url") or "")[:600]}
            c.setdefault("shelf", []).append(note)
            c["updated"] = time.time()
            self._save(data)
            return ref, note, None

    def shelf_remove(self, slug, ref):
        with self._lock:
            data = self._load()
            c = self._find(data, slug)
            if c is None:
                return None, "No such case in this account."
            before = len(c.get("shelf") or [])
            c["shelf"] = [s for s in c.get("shelf") or []
                          if s.get("ref") != ref]
            self._save(data)
            return len(c["shelf"]) != before, None

    # -- draft swipe ---------------------------------------------------------------
    def draft_from_chat(self, chat):
        """The deterministic swipe: the conversation's own
        observables (addresses, domains, hashes, wallets,
        emails) and a name from its shape, offered as
        unverified leads for the operator to confirm — the
        seat's Route B form, without inventing a model read."""
        if chat is None:
            return None, "No such chat in this account."
        turns = chat.get("turns") or []
        text = "\n".join(str(t.get("text") or "") for t in turns)
        observables, seen = [], set()

        def add(value, kind):
            v = value.strip().rstrip(".,;")
            if v and v.lower() not in seen:
                seen.add(v.lower())
                observables.append({"value": v, "kind": kind,
                                    "context": ""})

        for m in _URL.finditer(text):
            add(m.group(0), "url")
        for m in _IP.finditer(text):
            add(m.group(0), "ip")
        for m in _HASH.finditer(text):
            add(m.group(0), "hash")
        for m in _WALLET.finditer(text):
            add(m.group(0), "wallet")
        for m in _DOMAIN.finditer(text):
            if m.group(0) not in seen:
                add(m.group(0), "domain")
        entities, eseen = [], set()
        for m in _EMAIL.finditer(text):
            v = m.group(0)
            if v.lower() not in eseen:
                eseen.add(v.lower())
                entities.append({"name": v, "type": "account",
                                 "role": ""})
        name = str(chat.get("title") or "").strip()
        if not name or name in ("New chat", "Chat"):
            first = next((str(t.get("text") or "").strip()
                          for t in turns if t.get("role") == "user"), "")
            name = (first[:60] or "Case from chat")
        else:
            name = "Case: " + name[:54]
        return {"name": name, "client": "", "scope": "",
                "summary": "", "type": "investigation",
                "priority": "normal", "tags": "", "sensitive": False,
                "entities": entities[:12],
                "observables": observables[:24]}, None
