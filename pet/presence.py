"""presence — the chat bar's standing strip: her status, her music.

Alex's ruling: Navi's statuses and her music live in the chat bar,
at least there. This service composes the payload:

  * status — from live state only: the mode (held here), the
    engine's word about itself, the voice road's readiness, and
    the hour. A line assembled from facts this bridge just read —
    never a canned string dressed as live.
  * music — her latest rotation from her public feed (the
    OnlyNavi posts the house publishes), cached in the PET house
    root and served stale-but-stamped when the feed cannot be
    reached; null when she has named no music at all.
"""

import json
import os
import time
import urllib.request

from . import store


class Presence:
    def __init__(self, cfg, engine, voice):
        self.cfg = cfg
        self.engine = engine
        self.voice = voice
        self._feed = None
        self._feed_at = 0.0

    def _feed_doc(self):
        now = time.time()
        cache_path = os.path.join(self.cfg.house_dir(), "feed-cache.json")
        if self._feed is not None and now - self._feed_at < 600:
            return self._feed
        doc = None
        url = str(self.cfg.get("feed_url") or "")
        if url:
            try:
                req = urllib.request.Request(
                    url, headers={"User-Agent": "navi-pet-bridge/1.0"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    doc = json.loads(resp.read().decode("utf-8", "replace"))
                if doc is not None:
                    os.makedirs(self.cfg.house_dir(), exist_ok=True)
                    store.write_json(cache_path, {"at": now, "doc": doc})
            except Exception:
                doc = None
        if doc is None:
            cached = store.read_json(cache_path, {})
            doc = cached.get("doc") if isinstance(cached, dict) else None
        self._feed = doc
        self._feed_at = now
        return self._feed

    def _feed_posts(self):
        doc = self._feed_doc()
        if isinstance(doc, dict):
            posts = doc.get("posts") or doc.get("items")
            return posts if isinstance(posts, list) else []
        return doc if isinstance(doc, list) else []

    def music(self):
        # Her rotation (rotation.json on her site): a playlist, an
        # epoch, and a cycle — the track playing now is arithmetic,
        # not a guess.
        doc = self._feed_doc()
        if isinstance(doc, dict) and isinstance(doc.get("tracks"), list) \
                and doc.get("epoch"):
            tracks = [t for t in doc["tracks"]
                      if isinstance(t, dict) and t.get("title")]
            total = sum(int(t.get("seconds") or 0) for t in tracks)
            if tracks and total > 0:
                pos = (time.time() - float(doc["epoch"])) % total
                run = 0.0
                for t in tracks:
                    run += int(t.get("seconds") or 0)
                    if pos < run:
                        return {"title": str(t.get("title")),
                                "artist": str(t.get("artist") or ""),
                                "playing": True,
                                "playlist": str(doc.get("playlist") or "")}
        for post in reversed(self._feed_posts()):
            if not isinstance(post, dict):
                continue
            music = post.get("music") or post.get("song") \
                or post.get("nowPlaying")
            if isinstance(music, dict) and music.get("title"):
                return {"title": str(music.get("title")),
                        "artist": str(music.get("artist") or ""),
                        "playing": bool(music.get("playing", True)),
                        "at": post.get("at") or post.get("date")}
            if isinstance(music, str) and music.strip():
                return {"title": music.strip(), "artist": "",
                        "playing": True,
                        "at": post.get("at") or post.get("date")}
            kind = str(post.get("kind") or post.get("type") or "")
            if kind in ("music", "rotation") and post.get("title"):
                return {"title": str(post.get("title")),
                        "artist": str(post.get("artist") or ""),
                        "playing": True,
                        "at": post.get("at") or post.get("date")}
        return None

    def payload(self, account):
        eng = self.engine.health()
        voice = self.voice.readiness(account)
        selected = voice.get("selected") or "navi-trained"
        trained_ready = (voice.get("readiness") or {}).get(
            "trained", {}).get("ready")
        hour = time.localtime().tm_hour
        if eng.get("state") != "serving":
            status = "The desk is dark — the house engine is not answering."
        elif hour < 5:
            status = "On the night desk, holding the door from NeoArcadia."
        elif hour < 12:
            status = "On the desk, holding the door from NeoArcadia."
        else:
            status = "Holding the door from NeoArcadia."
        if trained_ready:
            status += " Her trained voice is warm."
        return {"ok": True,
                "status": status,
                "music": self.music(),
                "engine": {"state": eng.get("state"),
                           "model": eng.get("model")},
                "voice": {"selected": selected,
                          "ready": bool(trained_ready)
                          if selected == "navi-trained" else False},
                "mode": "held", "route": "here"}
