"""sync — the account's sync: the outbox, and converge-over-backup.

Two halves, both per the sync decree (account-level, push-on-write,
one account's material never crosses to another):

  * The outbox: writes the app queued while offline land here with
    their client ids. Each is applied ONCE, in order, and its
    receipt is kept — a retried flush replays the receipt, never
    the write. Receipts are the proof; nothing pretends a queued
    write landed before it did.
  * Sync-now: converge over the account's chosen backup road —
    pull the repo's payload, preview the drift, apply what the
    repo holds that the account does not (newest truth wins per
    the manifest), then push the converged whole back. The repo is
    the account's sync home while held (design §4.5).
"""

import threading
import time

from . import backups as backups_mod
from . import store


class SyncService:
    def __init__(self, backups):
        self.backups = backups

    # -- state -------------------------------------------------------
    def state(self, account):
        st = store.read_json(account.dir("sync", "state.json"), {})
        if not isinstance(st, dict):
            st = {}
        outbox = self._outbox(account)
        pending = len([r for r in outbox.get("order", [])
                       if r not in outbox.get("receipts", {})])
        return {"state": st.get("state") or "idle",
                "last": st.get("last"),
                "lastResult": st.get("lastResult"),
                "outbox": pending,
                "home": "pet-host"}

    def _set_state(self, account, **fields):
        st = store.read_json(account.dir("sync", "state.json"), {})
        if not isinstance(st, dict):
            st = {}
        st.update(fields)
        store.write_json(account.dir("sync", "state.json"), st)

    # -- outbox --------------------------------------------------------
    def _outbox(self, account):
        data = store.read_json(account.dir("outbox", "outbox.json"),
                               {"order": [], "receipts": {}, "writes": {}})
        if not isinstance(data, dict):
            return {"order": [], "receipts": {}, "writes": {}}
        data.setdefault("order", [])
        data.setdefault("receipts", {})
        data.setdefault("writes", {})
        return data

    def _save_outbox(self, account, data):
        store.write_json(account.dir("outbox", "outbox.json"), data)

    def submit(self, account, writes, appliers):
        """Apply queued writes once each, in submission order.
        `appliers` maps kind -> fn(account, payload) -> result.
        A clientId already receipted returns its kept receipt."""
        outbox = self._outbox(account)
        receipts = []
        for w in writes or []:
            if not isinstance(w, dict):
                continue
            cid = str(w.get("clientId") or "")
            kind = str(w.get("kind") or "")
            if not cid:
                receipts.append({"clientId": "", "ok": False,
                                 "reason": "a queued write with no client id"})
                continue
            if cid in outbox["receipts"]:
                receipts.append(outbox["receipts"][cid])
                continue
            fn = appliers.get(kind)
            if fn is None:
                receipt = {"clientId": cid, "ok": False,
                           "reason": "PET does not take a %s write" % kind}
            else:
                try:
                    result = fn(account, w.get("payload") or {})
                    receipt = {"clientId": cid, "ok": True,
                               "result": result}
                except Exception as e:
                    receipt = {"clientId": cid, "ok": False,
                               "reason": str(e)[:160]}
            outbox["receipts"][cid] = receipt
            outbox["order"].append(cid)
            receipts.append(receipt)
        self._save_outbox(account, outbox)
        return receipts

    # -- sync-now --------------------------------------------------------
    def run(self, account):
        self._set_state(account, state="syncing")
        files, why = self.backups.fetch(account)
        pulled = 0
        if files is not None:
            drift, dwhy = backups_mod.preview(account, files)
            if drift is None:
                self._set_state(account, state="idle",
                                lastResult="pull refused: " + dwhy)
                return None, "the pull was refused: " + dwhy
            changed = [d for d in drift if d["state"] != "same"]
            if changed:
                _restored, awhy = backups_mod.apply(account, files)
                if _restored is None:
                    self._set_state(account, state="idle",
                                    lastResult="apply refused: " + awhy)
                    return None, "the apply was refused: " + awhy
                pulled = len(changed)
        result, why = self.backups.run(account)
        if result is None:
            self._set_state(account, state="idle",
                            last=time.time(),
                            lastResult="push failed: " + why)
            return None, why
        self._set_state(account, state="idle", last=time.time(),
                        lastResult="converged: %d pulled, pushed on %s"
                        % (pulled, result.get("road")))
        account.log_event("sync run: %d pulled" % pulled)
        return {"pulled": pulled, **result}, ""
