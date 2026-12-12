"""vault — the account's own vault: notes, cases, dossier, day.

All of it lives under the account's vault/ root and nowhere else.
The seat's vault-backed stores were the ones the door could never
give a guest; here they are ordinary per-account stores, because
the account root is the partition.
"""

import os
import threading
import time
import uuid

from . import store


class Vault:
    def __init__(self, account):
        self.account = account
        self._lock = threading.RLock()

    # -- notes ------------------------------------------------------
    def _notes_dir(self):
        return self.account.dir("vault", "notes")

    def _note_path(self, note_id):
        if not note_id or "/" in note_id or "\\" in note_id or ".." in note_id:
            return None
        return os.path.join(self._notes_dir(), note_id + ".json")

    def list_notes(self, q="", folder=""):
        out, folders = [], set()
        ndir = self._notes_dir()
        if os.path.isdir(ndir):
            for name in sorted(os.listdir(ndir)):
                if not name.endswith(".json"):
                    continue
                note = store.read_json(os.path.join(ndir, name), None)
                if not isinstance(note, dict):
                    continue
                if note.get("folder"):
                    folders.add(note["folder"])
                if folder and note.get("folder") != folder:
                    continue
                if q:
                    hay = (str(note.get("title") or "") + "\n"
                           + str(note.get("text") or "")).lower()
                    if q.lower() not in hay:
                        continue
                out.append({"id": note["id"], "title": note.get("title") or "",
                            "folder": note.get("folder") or "",
                            "created": note.get("created"),
                            "updated": note.get("updated"),
                            "excerpt": str(note.get("text") or "")[:140]})
        out.sort(key=lambda n: n.get("updated") or 0, reverse=True)
        return out, sorted(folders)

    def get_note(self, note_id):
        path = self._note_path(note_id)
        if not path:
            return None
        note = store.read_json(path, None)
        return note if isinstance(note, dict) else None

    def create_note(self, title, text, folder=""):
        note = {"id": uuid.uuid4().hex[:16],
                "title": str(title or "Untitled")[:160],
                "text": str(text or ""),
                "folder": str(folder or "")[:80],
                "created": time.time(), "updated": time.time()}
        store.write_json(self._note_path(note["id"]), note)
        self.account.log_event("vault note created")
        return note

    def update_note(self, note_id, fields):
        with self._lock:
            note = self.get_note(note_id)
            if note is None:
                return None
            for k in ("title", "text", "folder"):
                if k in fields and isinstance(fields[k], str):
                    note[k] = fields[k][:160] if k == "title" else fields[k]
            note["updated"] = time.time()
            store.write_json(self._note_path(note_id), note)
            return note

    def delete_note(self, note_id):
        path = self._note_path(note_id)
        if path and os.path.isfile(path):
            os.unlink(path)
            return True
        return False

    # -- cases ------------------------------------------------------
    def _cases_path(self):
        return self.account.dir("vault", "cases.json")

    def _load_cases(self):
        data = store.read_json(self._cases_path(), {"cases": []})
        if not isinstance(data, dict) or not isinstance(data.get("cases"), list):
            return {"cases": []}
        return data

    def list_cases(self):
        out = []
        for c in self._load_cases()["cases"]:
            out.append({"id": c["id"], "title": c.get("title") or "",
                        "status": c.get("status") or "open",
                        "created": c.get("created"),
                        "updated": c.get("updated"),
                        "notes": len(c.get("notes") or [])})
        out.sort(key=lambda c: c.get("updated") or 0, reverse=True)
        return out

    def get_case(self, case_id):
        for c in self._load_cases()["cases"]:
            if c["id"] == case_id:
                return c
        return None

    def create_case(self, title, summary=""):
        with self._lock:
            data = self._load_cases()
            case = {"id": uuid.uuid4().hex[:16],
                    "title": str(title or "Untitled case")[:160],
                    "summary": str(summary or ""),
                    "status": "open",
                    "created": time.time(), "updated": time.time(),
                    "notes": [], "evidence": []}
            data["cases"].append(case)
            store.write_json(self._cases_path(), data)
            self.account.log_event("case opened: %s" % case["title"])
            return case

    def case_note(self, case_id, text, kind="note"):
        with self._lock:
            data = self._load_cases()
            for c in data["cases"]:
                if c["id"] == case_id:
                    c.setdefault("notes", []).append(
                        {"at": time.time(), "text": str(text or ""),
                         "kind": str(kind or "note")})
                    c["updated"] = time.time()
                    store.write_json(self._cases_path(), data)
                    return c
            return None

    def case_status(self, case_id, status):
        with self._lock:
            data = self._load_cases()
            for c in data["cases"]:
                if c["id"] == case_id:
                    c["status"] = str(status or "open")[:40]
                    c["updated"] = time.time()
                    store.write_json(self._cases_path(), data)
                    return c
            return None

    def case_file_evidence(self, case_id, item):
        with self._lock:
            data = self._load_cases()
            for c in data["cases"]:
                if c["id"] == case_id:
                    c.setdefault("evidence", []).append({
                        "at": time.time(),
                        "title": str(item.get("title") or "")[:200],
                        "text": str(item.get("summary")
                                    or item.get("text") or "")[:2000],
                        "source": str(item.get("source") or ""),
                        "url": str(item.get("url") or "")})
                    c["updated"] = time.time()
                    store.write_json(self._cases_path(), data)
                    return c
            return None

    def open_case_count(self):
        return len([c for c in self._load_cases()["cases"]
                    if (c.get("status") or "open") == "open"])

    # -- dossier ------------------------------------------------------
    def dossier(self):
        doc = store.read_json(self.account.dir("vault", "dossier.json"), None)
        if not isinstance(doc, dict):
            return {"fields": {}, "updated": None}
        return doc

    def save_dossier(self, fields):
        doc = {"fields": fields if isinstance(fields, dict) else {},
               "updated": time.time()}
        store.write_json(self.account.dir("vault", "dossier.json"), doc)
        self.account.log_event("dossier saved")
        return doc

    # -- daybook ------------------------------------------------------
    def day(self, when=None):
        day = time.strftime("%Y-%m-%d", when or time.localtime())
        data = store.read_json(
            self.account.dir("daybook", day + ".json"), None)
        if not isinstance(data, dict):
            return {"date": day, "entries": []}
        return data

    def day_add(self, text, kind="note"):
        today = self.day()
        today.setdefault("entries", []).append(
            {"at": time.time(), "text": str(text or ""),
             "kind": str(kind or "note")})
        store.write_json(
            self.account.dir("daybook", today["date"] + ".json"), today)
        return today
