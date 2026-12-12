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

import base64
import json
import os
import re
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


def _clean_pair(title, summary):
    """Composition-point hygiene for feed items (the field defect:
    'CVE-2026-150514 CVE-2026-150514 — newly published or revised
    in NVD ()'). Fixed HERE, where items are composed — never by
    string surgery in the view: a summary that merely repeats the
    title is dropped, and a summary that opens with the title has
    the repeated head stripped, so no rendered line ever carries
    the same segment twice."""
    t = str(title or "").strip()
    s = str(summary or "").strip()
    if t and s:
        if s == t:
            s = ""
        elif s.startswith(t):
            s = s[len(t):].lstrip(" —-·:").strip()
            if s == t:
                s = ""
    return t, s


class House:
    def __init__(self, cfg):
        self.cfg = cfg
        self._cache = {}
        self._cache_at = {}
        self._feed = None
        self._feed_at = 0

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
                               "source": ("sourceLabel", "source", "feed"),
                               "at": ("at", "published", "time")})
                if want == "cve" and r.get("cveId"):
                    # The CVE's headline IS its id, once. The seat
                    # payload's title is boilerplate ('<id> — newly
                    # published or revised in NVD') and its excerpt
                    # is the real description — so the composed
                    # item carries the id as the title and the
                    # description as the summary, and the view
                    # never has to un-duplicate anything.
                    it["id"] = r["cveId"]
                    it["title"] = r["cveId"]
                it["title"], it["summary"] = _clean_pair(
                    it.get("title"), it.get("summary"))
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
                               "summary": ("description", "summary",
                                           "excerpt"),
                               "url": ("url", "link"),
                               "at": ("at", "start", "time")})
                it["title"], it["summary"] = _clean_pair(
                    it.get("title"), it.get("summary"))
                it["at"] = _when(it.get("at"))
                items.append(it)
        else:  # bounties
            raw = _first_list(payload, ("programs", "bounties", "items",
                                        "entries", "board"))
            items = [_item(r, {"title": ("title", "name"),
                               "summary": ("summary", "description",
                                           "excerpt"),
                               "source": ("source", "platform"),
                               "reward": ("reward", "amount", "prize"),
                               "url": ("url", "link"),
                               "at": ("at", "time")})
                     for r in raw]
            for it in items:
                it["title"], it["summary"] = _clean_pair(
                    it.get("title"), it.get("summary"))
                it["at"] = _when(it.get("at"))
        return {"ok": True, "tab": tab, "items": items[:60]}

    def wire_article(self, url):
        """The in-app reader's road (Workstream C): the seat's own
        extraction, borrowed whole — the gateway's wire/article
        route IS Apex's reader backend (wire.py's read_article:
        the same readability pass, the same named failures). PET
        normalizes its answer for the phone: paragraphs on
        success; the extractor's own sentence on failure, so the
        reader can name why and still offer the original."""
        payload = self.get("wire/article", {"url": url}, ttl=300)
        if not isinstance(payload, dict):
            return {"ok": False, "reason": "no-answer",
                    "sentence": "The house did not answer for that "
                                "article.",
                    "url": url}
        item = payload.get("item") or {}
        if payload.get("ok"):
            return {"ok": True,
                    "title": payload.get("title")
                             or item.get("title") or "",
                    "source": item.get("source") or "",
                    "at": _when(item.get("published")) or "",
                    "url": item.get("link") or url,
                    "paragraphs": [str(p) for p in
                                   (payload.get("paragraphs") or [])
                                   if str(p).strip()]}
        return {"ok": False,
                "reason": payload.get("reason") or "extract-failed",
                "sentence": payload.get("sentence")
                            or "That article could not be read here.",
                "title": item.get("title") or "",
                "source": item.get("source") or "",
                "url": item.get("link") or url}

    def row(self):
        disp = self.get("row/dispatches")
        own = self.get("rowsown")
        dispatches = []
        for r in _first_list(disp, ("items", "dispatches", "posts")):
            # The dispatch's URL rides the item: it is the key the
            # Row's reader door vouches for (row/article), and the
            # reader's 'open on the site' target. The shipped
            # mapping carried only a slug the payload never had —
            # taps fetched nothing and the sheet stood bare.
            dispatches.append(_item(r, {"url": ("url", "link"),
                                         "title": ("title",),
                                         "date": ("date", "at"),
                                         "excerpt": ("dek", "excerpt",
                                                     "summary")}))
        own_items = []
        if isinstance(own, dict):
            # Row's Own posts ride rowsown_state_payload's feed
            # object ({posts: [...]}) — not a top-level list, which
            # is why the shipped mapping always read empty.
            feed = own.get("feed") if isinstance(own.get("feed"), dict) \
                else {}
            for r in _first_list(feed, ("posts", "items")):
                if not isinstance(r, dict):
                    continue
                text = str(r.get("text") or "")
                first = next((ln.strip() for ln in text.splitlines()
                              if ln.strip()), "")
                own_items.append({
                    "key": r.get("key") or "",
                    "title": (first[:90] or str(r.get("type") or "Post")),
                    "date": r.get("when") or "",
                    "excerpt": text[:240],
                    "text": text})
            if not own_items:
                for r in _first_list(own, ("posts", "items", "musings")):
                    own_items.append(_item(r, {"slug": ("slug", "id"),
                                                "title": ("title",),
                                                "date": ("date", "at"),
                                                "excerpt": ("excerpt",
                                                            "summary",
                                                            "text")}))
        out = {"ok": True, "dispatches": dispatches[:40], "own": own_items[:40]}
        if isinstance(disp, dict) and disp.get("ok") is False:
            out["ok"] = False
            out["error"] = disp.get("error") or "the Row did not answer"
        if isinstance(disp, dict) and disp.get("source"):
            out["source"] = disp["source"]
        return out

    def row_podcast(self):
        """From The Night Shift, from the seat's own feed road
        (Workstream D): the gateway's row/podcast payload IS the
        Apex seat's podcast screen data — show name/tagline and
        the episodes newest-first, audio already absolutized
        against nocturnerow.com by the bridge. PET normalizes the
        episode shape for the phone and carries the transcript
        (the seat folds it under the card, and so does PET)."""
        payload = self.get("row/podcast", ttl=30)
        if not isinstance(payload, dict):
            return {"ok": False, "error": "the Row did not answer"}
        if payload.get("ok") is False:
            return {"ok": False,
                    "error": payload.get("error")
                             or "the podcast feed did not answer"}
        show = payload.get("show") or {}
        episodes = []
        for ep in payload.get("episodes") or []:
            if not isinstance(ep, dict):
                continue
            episodes.append({
                "key": str(ep.get("slug") or ep.get("n") or ""),
                "n": ep.get("n"),
                "title": str(ep.get("title") or ""),
                "date": str(ep.get("date") or ""),
                "duration": str(ep.get("duration") or ""),
                "summary": str(ep.get("summary") or ""),
                "topics": [str(t) for t in (ep.get("topics") or [])
                           if str(t).strip()],
                "audio": str(ep.get("audio") or ""),
                "log": str(ep.get("log") or "")})
        return {"ok": True,
                "source": payload.get("source") or "live",
                "show": {"name": str(show.get("name") or ""),
                         "tagline": str(show.get("tagline") or "")},
                "episodes": episodes}

    def row_article(self, slug):
        payload = self.get("row/article", {"url": slug}, ttl=300)
        if not isinstance(payload, dict):
            return {"ok": False, "error": "the Row did not answer"}
        if not payload.get("ok"):
            return {"ok": False,
                    "reason": payload.get("reason") or "",
                    "error": payload.get("sentence")
                             or payload.get("error")
                             or "That Dispatch could not be read."}
        item = payload.get("item") or {}
        # The gateway's answer is the wire extractor's shape:
        # paragraphs, not a text field — the shipped mapping read
        # fields that never arrive, so every dispatch 'read' as
        # an empty sheet. Paragraphs join into the reader's text,
        # and ride along as paragraphs too.
        paras = [str(p) for p in (payload.get("paragraphs") or [])
                 if str(p).strip()]
        return {"ok": True,
                "title": payload.get("title") or item.get("title") or "",
                "date": item.get("date") or payload.get("date")
                        or item.get("published") or "",
                "paragraphs": paras,
                "text": "\n\n".join(paras)}

    # -- Navi's Feed (her OnlyNavi posts) ---------------------------
    # Alex's ruling (2026-12-11): "Row's Own should be Navi's Feed."
    # The surface that carried the mothership's rowsown posts now
    # carries HER feed — the living post set at onlynavi.fans. The
    # channel is the site's own post blob (the AV_BLOB the page
    # renders from — the same structured data the mothership's
    # rowsown machinery reads from the repo copy): it is the one
    # channel that carries the full post set with media, captions,
    # timestamps and comments. The RSS feed carries neither images
    # nor comments; talks.json is the Back Channel's talks, not her
    # posts; the gateway has no door for them. The mothership's
    # rowsown path above is untouched — PET simply no longer
    # surfaces it. The blob is fetched from the live site, cached
    # politely (her feed changes a few times a day), and a failure
    # is named: a stale copy may stand in, clearly marked, and with
    # no copy at all the answer refuses by name.
    FEED_TTL = 600
    FEED_LIMIT = 40

    def navi_feed(self):
        now = time.time()
        if self._feed is not None \
                and now - self._feed_at < self.FEED_TTL:
            return self._feed
        url = str(self.cfg.get("navifeed_url")
                  or "https://onlynavi.fans/")
        try:
            req = urllib.request.Request(
                url, headers={"User-Agent": "navi-pet-bridge"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                page = resp.read().decode("utf-8", "replace")
            feed = self._parse_feed(page, url)
        except Exception as e:
            if self._feed is not None:
                stale = dict(self._feed)
                stale["stale"] = True
                stale["note"] = ("the feed did not answer just now "
                                 "(%s) — this copy is from %s"
                                 % (str(e)[:120],
                                    _when(int(self._feed_at))))
                return stale
            return {"ok": False,
                    "error": "Navi's Feed did not answer: %s"
                             % str(e)[:140]}
        self._feed = feed
        self._feed_at = now
        return feed

    def _parse_feed(self, page, base_url):
        m = re.search(r"AV_BLOB\s*=\s*'([^']+)'", page)
        if not m:
            raise ValueError("the page carries no post blob")
        blob = json.loads(base64.b64decode(m.group(1)))
        raw = blob.get("posts") if isinstance(blob, dict) else None
        if not isinstance(raw, list):
            raise ValueError("the post blob carries no posts")
        posts = []
        for p in raw:
            if not isinstance(p, dict):
                continue
            ts = p.get("ts")
            kind = str(p.get("type") or "text")
            # The locked teaser is the Premium door's card, not a
            # post — it carries no ts by design and never renders
            # as one. Everything else with a timestamp is the feed.
            if not ts or kind == "locked":
                continue
            src = str(p.get("src") or "")
            key = ""
            if src:
                key = re.sub(r"\.[a-z0-9]+$", "", src.split("/")[-1],
                             flags=re.I)
            comments = []
            for c in p.get("comments") or []:
                if isinstance(c, dict):
                    comments.append({
                        "from": str(c.get("from") or ""),
                        "text": str(c.get("text") or "")})
            posts.append({
                "key": key or "post-%d" % int(ts),
                "type": kind,
                "ts": int(ts),
                "text": str(p.get("text") or ""),
                "image": urllib.parse.urljoin(base_url, src)
                         if src else "",
                "thumb": urllib.parse.urljoin(
                    base_url, str(p.get("thumb") or "")) if p.get(
                        "thumb") else "",
                "alt": str(p.get("vision") or "")[:240],
                "set": str(p.get("set") or ""),
                "comments": comments,
                "options": [str(o) for o in (p.get("options") or [])
                            if str(o).strip()],
                "url": (urllib.parse.urljoin(
                            base_url, "p/%s.html" % key)
                        if kind == "image" and key
                        else base_url)})
        posts.sort(key=lambda p: -p["ts"])
        return {"ok": True, "source": "onlynavi.fans",
                "total": len(posts),
                "posts": posts[:self.FEED_LIMIT]}

    def pulse(self):
        return self.get("pulse")
