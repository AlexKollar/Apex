"""chats — the account's conversations with Navi.

One store per account (chats/chats.json), the UI chat shape the
door proved (a list of chats, each a list of turns). A send runs
the Composer over the account's own persona, calls the engine,
works the remember markers, and persists the turn before it
answers — act, store, and reload agree.
"""

import threading
import time
import uuid

from . import store


class ChatStore:
    def __init__(self, account, composer):
        self.account = account
        self.composer = composer
        self._lock = threading.RLock()

    def _path(self):
        return self.account.dir("chats", "chats.json")

    def _load(self):
        data = store.read_json(self._path(), {"chats": []})
        if not isinstance(data, dict) or not isinstance(data.get("chats"), list):
            return {"chats": []}
        return data

    def _save(self, data):
        store.write_json(self._path(), data)

    def list(self):
        out = []
        for c in self._load()["chats"]:
            out.append({"id": c["id"], "title": c.get("title") or "Chat",
                        "created": c.get("created"), "updated": c.get("updated"),
                        "turns": len(c.get("turns") or [])})
        out.sort(key=lambda c: c.get("updated") or 0, reverse=True)
        return out

    def create(self, title=None):
        with self._lock:
            data = self._load()
            chat = {"id": uuid.uuid4().hex[:16],
                    "title": str(title or "New chat")[:120],
                    "created": time.time(), "updated": time.time(),
                    "turns": []}
            data["chats"].append(chat)
            self._save(data)
            return chat

    def get(self, chat_id):
        for c in self._load()["chats"]:
            if c["id"] == chat_id:
                return c
        return None

    def rename(self, chat_id, title):
        with self._lock:
            data = self._load()
            for c in data["chats"]:
                if c["id"] == chat_id:
                    c["title"] = str(title or c.get("title") or "Chat")[:120]
                    c["updated"] = time.time()
                    self._save(data)
                    return c
            return None

    def clear(self, chat_id):
        with self._lock:
            data = self._load()
            for c in data["chats"]:
                if c["id"] == chat_id:
                    c["turns"] = []
                    c["updated"] = time.time()
                    self._save(data)
                    return c
            return None

    def delete(self, chat_id):
        with self._lock:
            data = self._load()
            before = len(data["chats"])
            data["chats"] = [c for c in data["chats"] if c["id"] != chat_id]
            if len(data["chats"]) != before:
                self._save(data)
                return True
            return False

    def send(self, chat_id, text):
        """One turn. Returns (reply, via, remembered) — via names
        the road honestly: 'server' for the house engine, or
        'unavailable: …' when the engine could not answer (the
        turn is still recorded, with the failure named in it)."""
        text = str(text or "").strip()
        if not text:
            return "", "empty", []
        with self._lock:
            data = self._load()
            chat = None
            for c in data["chats"]:
                if c["id"] == chat_id:
                    chat = c
                    break
            if chat is None:
                return "", "no such chat", []
            chat["turns"].append({"role": "user", "text": text,
                                  "at": time.time(), "mode": "held"})
            history = [{"role": "system",
                        "content": self.composer.system_prompt(self.account)}]
            for t in chat["turns"][-12:]:
                history.append({
                    "role": "assistant" if t.get("role") == "navi" else "user",
                    "content": str(t.get("text") or "")})
            reply, via = "", "server"
            try:
                reply = self.composer.engine.chat(history)
            except Exception as e:
                via = "unavailable: %s" % str(e)[:140]
            reply, remembered = self.composer.extract_remember(
                self.account, reply)
            if not reply and via == "server":
                reply = "(Navi had nothing to say to that — the engine " \
                        "answered empty.)"
            chat["turns"].append({"role": "navi", "text": reply,
                                  "at": time.time(), "mode": "held",
                                  "via": via})
            chat["updated"] = time.time()
            if chat.get("title") in ("New chat", "Chat") and \
                    len(chat["turns"]) == 2:
                chat["title"] = text[:48] + ("…" if len(text) > 48 else "")
            self._save(data)
            self.account.log_event("chat turn in %s" % chat_id)
            return reply, via, remembered
