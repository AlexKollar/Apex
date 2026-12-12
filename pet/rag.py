"""rag — the account's library: packs of documents Navi holds
for this account. A pack is a named set of documents in the
account's rag/packs/; the library is per-account by layout, and
chat's system prompt names the packs she holds for the account,
so she knows her own shelves.
"""

import os
import threading
import time
import uuid

from . import store


class Rag:
    def __init__(self, account):
        self.account = account
        self._lock = threading.RLock()

    def _dir(self):
        return self.account.dir("rag", "packs")

    def _path(self, pack_id):
        if not pack_id or "/" in pack_id or ".." in pack_id:
            return None
        return os.path.join(self._dir(), pack_id + ".json")

    def list(self):
        out = []
        d = self._dir()
        if os.path.isdir(d):
            for name in sorted(os.listdir(d)):
                if not name.endswith(".json"):
                    continue
                pack = store.read_json(os.path.join(d, name), None)
                if not isinstance(pack, dict):
                    continue
                docs = pack.get("docs") or []
                out.append({"id": pack["id"], "name": pack.get("name") or "",
                            "docs": len(docs),
                            "chars": sum(len(str(x.get("text") or ""))
                                         for x in docs),
                            "updated": pack.get("updated")})
        return out

    def get(self, pack_id):
        path = self._path(pack_id)
        if not path:
            return None
        pack = store.read_json(path, None)
        return pack if isinstance(pack, dict) else None

    def add_pack(self, name, text, title=""):
        with self._lock:
            pack = {"id": uuid.uuid4().hex[:16],
                    "name": str(name or "Pack")[:120],
                    "created": time.time(), "updated": time.time(),
                    "docs": [{"title": str(title or "Document")[:160],
                              "text": str(text or ""), "at": time.time()}]}
            store.write_json(self._path(pack["id"]), pack)
            self.account.log_event("rag pack added: %s" % pack["name"])
            return pack

    def add_doc(self, pack_id, text, title=""):
        with self._lock:
            pack = self.get(pack_id)
            if pack is None:
                return None
            pack.setdefault("docs", []).append(
                {"title": str(title or "Document")[:160],
                 "text": str(text or ""), "at": time.time()})
            pack["updated"] = time.time()
            store.write_json(self._path(pack_id), pack)
            return pack

    def delete(self, pack_id):
        path = self._path(pack_id)
        if path and os.path.isfile(path):
            os.unlink(path)
            return True
        return False

    def pack_names(self):
        return [p["name"] for p in self.list()]
