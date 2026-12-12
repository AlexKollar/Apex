"""house — house data: one Wire, one Row, read by every account.

The Wire, the CVE center, the CTF and bounty boards and the Row's
public feeds are house data (design §4.3): one copy, refreshed by
the host's machinery, read identically by every account. That
machinery lives in the mothership bridge, so the PET bridge reads
it through the mothership's gateway namespace with a dedicated
house-service session (provisioned at install, following the
house's own bench-session pattern), over loopback only. Account
data NEVER rides this client — it is used solely for the house
routes (wire, intel, ctf, bounties, row, pulse), whose payloads
are identical for every session by the .115 house-parity doctrine.

What is per-account — watchlists, filed copies — lives in the
account's own root (accounts.py / vault.py), never here.
"""

import json
import os
import time
import urllib.parse
import urllib.request

from . import store

HOUSE_ROUTES = {
    "news": "wire",
    "cves": "wire",
    "ctfs": "ctf",
    "bounties": "bounties",
}


def _first_list(payload, keys):
    if isinstance(payload, list):
        return payload
    if not isinstance(payload, dict):
        return []
    for key in keys:
        val = payload.get(key)
        if isinstance(val, list):
            return val
    return []


def _when(value):
    """An epoch (or a string that already reads as a time) as a
    readable UTC stamp — the shell never shows a raw epoch."""
    if isinstance(value, (int, float)) and value > 1000000000:
        return time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(value))
    return value


def _item(raw, fields):
    out = {}
    if not isinstance(raw, dict):
        return {"title": str(raw)[:200]}
    for want, candidates in fields.items():
        for cand in candidates:
            if raw.get(cand) not in (None, ""):
                out[want] = raw[cand]
                break
    return out


class House:
    def __init__(self, cfg):
        self.cfg = cfg
        self._cache = {}
        self._cache_at = {}

    def _cookie(self):
        path = str(self.cfg.get("house_cookie_file") or "")
        if path and os.path.isfile(path):
            return store.read_text(path).strip()
        return ""

    def available(self):
        return bool(self._cookie())

    def get(self, route, query=None, ttl=30):
        """A gateway-UI GET against the mothership, or a named
        refusal dict when the house road is not provisioned or not
        answering. Cached briefly — house data is shared, so one
        fetch serves every account."""
        now = time.time()
        key = route + "?" + urllib.parse.urlencode(query or {})
        if ttl and key in self._cache and now - self._cache_at.get(key, 0) < ttl:
            return self._cache[key]
        cookie = self._cookie()
        if not cookie:
            return {"ok": False,
                    "error": "the house road is not provisioned on "
                             "this PET host yet"}
        url = (str(self.cfg.get("mothership_url") or "").rstrip("/")
               + "/api/gateway/ui/" + route)
        if query:
            url += "?" + urllib.parse.urlencode(query)
        req = urllib.request.Request(url, headers={"Cookie": cookie})
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                payload = json.loads(resp.read().decode("utf-8", "replace"))
        except Exception as e:
            return {"ok": False,
                    "error": "the house did not answer: %s" % str(e)[:140]}
        if ttl:
            self._cache[key] = payload
            self._cache_at[key] = now
        return payload

    # -- normalized tabs -------------------------------------------
    def wire_tab(self, tab):
        route = HOUSE_ROUTES.get(tab)
        if route is None:
            return None
        payload = self.get(route)
        if isinstance(payload, dict) and payload.get("ok") is False \
                and payload.get("error"):
            return {"ok": False, "tab": tab, "items": [],
                    "error": payload["error"]}
        if tab in ("news", "cves"):
            # The Wire is one mixed feed; the tabs are its kinds.
            raw = _first_list(payload, ("items",))
            want = "news" if tab == "news" else "cve"
            items = []
            for r in raw:
                if not isinstance(r, dict) or r.get("kind") != want:
                    continue
                it = _item(r, {"title": ("title", "headline"),
                               "summary": ("summary", "excerpt", "text"),
                               "url": ("url", "link"),
                               "source": ("source", "feed"),
                               "at": ("at", "published", "time")})
                if want == "cve" and r.get("cveId"):
                    it["id"] = r["cveId"]
                it["at"] = _when(it.get("at"))
                items.append(it)
        elif tab == "ctfs":
            raw = []
            if isinstance(payload, dict):
                raw = (payload.get("running") or []) \
                    + (payload.get("upcoming") or [])
            items = []
            for r in raw:
                it = _item(r, {"title": ("title", "name"),
                               "url": ("url", "link"),
                               "at": ("at", "start", "time")})
                it["at"] = _when(it.get("at"))
                items.append(it)
        else:  # bounties
            raw = _first_list(payload, ("programs", "bounties", "items",
                                        "entries", "board"))
            items = [_item(r, {"title": ("title", "name"),
                               "source": ("source", "platform"),
                               "reward": ("reward", "amount", "prize"),
                               "url": ("url", "link"),
                               "at": ("at", "time")})
                     for r in raw]
            for it in items:
                it["at"] = _when(it.get("at"))
        return {"ok": True, "tab": tab, "items": items[:60]}

    def row(self):
        disp = self.get("row/dispatches")
        own = self.get("rowsown")
        dispatches = []
        for r in _first_list(disp, ("dispatches", "items", "posts")):
            dispatches.append(_item(r, {"slug": ("slug", "id"),
                                         "title": ("title",),
                                         "date": ("date", "at"),
                                         "excerpt": ("excerpt", "summary")}))
        own_items = []
        if isinstance(own, dict):
            for r in _first_list(own, ("posts", "items", "musings", "feed")):
                own_items.append(_item(r, {"slug": ("slug", "id"),
                                            "title": ("title",),
                                            "date": ("date", "at"),
                                            "excerpt": ("excerpt", "summary",
                                                        "text")}))
        out = {"ok": True, "dispatches": dispatches[:40], "own": own_items[:40]}
        if isinstance(disp, dict) and disp.get("ok") is False:
            out["ok"] = False
            out["error"] = disp.get("error") or "the Row did not answer"
        return out

    def row_article(self, slug):
        payload = self.get("row/article", {"url": slug}, ttl=300)
        if not isinstance(payload, dict):
            return {"ok": False, "error": "the Row did not answer"}
        return {"ok": True,
                "title": payload.get("title") or "",
                "date": payload.get("date") or payload.get("at") or "",
                "text": payload.get("text") or payload.get("html")
                        or payload.get("body") or ""}

    def pulse(self):
        return self.get("pulse")
