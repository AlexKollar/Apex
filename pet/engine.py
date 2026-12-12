"""engine — held mode's answer: the house engine, her memory.

The Composer is where a PET account's Navi is *hers for that
account*: the system prompt is built from the account's own Soul,
its active Persona Shard, her Memory of the account holder, and
the account holder's own memory notes — all from the account's
root, nothing from any other account, nothing from the seat.

Memory runs out of the gate (Alex's commission): when Navi marks
a fact in her reply with [[remember: …]], the marker is stripped
from the reply the account sees and the fact is appended to her
Memory in the account's root, dated — so it rides every later
session's prompt. The greeting composes from the same store: it
knows the account's name, and its brief carries what she actually
remembers, read back from the file — never invented.
"""

import json
import re
import time
import urllib.request

REMEMBER_RE = re.compile(r"\[\[remember:\s*(.*?)\]\]", re.IGNORECASE | re.DOTALL)


class Engine:
    def __init__(self, cfg):
        self.cfg = cfg

    def endpoint(self):
        return str(self.cfg.get("engine_endpoint")
                   or "http://127.0.0.1:8080/v1").rstrip("/")

    def model(self):
        return str(self.cfg.get("engine_model") or "navi")

    def health(self):
        try:
            req = urllib.request.Request(self.endpoint() + "/models")
            with urllib.request.urlopen(req, timeout=4) as resp:
                doc = json.loads(resp.read().decode("utf-8", "replace"))
            ids = [d.get("id") for d in (doc.get("data") or [])
                   if isinstance(d, dict)]
            return {"state": "serving", "model": self.model(),
                    "models": ids}
        except Exception as e:
            return {"state": "unreachable", "model": self.model(),
                    "error": str(e)[:140]}

    def chat(self, messages, timeout=180):
        body = json.dumps({"model": self.model(), "messages": messages,
                           "temperature": 0.7}).encode()
        req = urllib.request.Request(
            self.endpoint() + "/chat/completions", data=body,
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            doc = json.loads(resp.read().decode("utf-8", "replace"))
        choices = doc.get("choices") or []
        if not choices:
            return ""
        msg = (choices[0] or {}).get("message") or {}
        return str(msg.get("content") or "")


class Composer:
    def __init__(self, cfg, engine):
        self.cfg = cfg
        self.engine = engine

    def system_prompt(self, account):
        per = account.persona()
        parts = []
        soul = (per.get("soul") or "").strip()
        if soul:
            parts.append(soul)
        parts.append(
            "You are answering %s through their PET — their own "
            "space on Nocturne Row, held mode: the server Navi "
            "answers from NeoArcadia until their own instance "
            "takes the conversation home."
            % (account.name or "a Row account holder"))
        active = per.get("active")
        if active and active in (per.get("shards") or {}):
            shard = per["shards"][active]
            if shard.get("text"):
                parts.append("# Persona shard: %s\n%s"
                             % (shard.get("name") or active,
                                shard["text"]))
        memory = (per.get("memory") or "").strip()
        if memory:
            parts.append("# What you remember about them\n" + memory)
        opmem = (per.get("operatorMemory") or "").strip()
        if opmem:
            parts.append("# Their own notes about themselves\n" + opmem)
        return "\n\n".join(parts)

    def extract_remember(self, account, reply):
        """Split a reply into (clean reply, [facts]) and persist
        the facts to her Memory in the account's root."""
        facts = []

        def _take(m):
            fact = " ".join(str(m.group(1) or "").split()).strip()
            if fact:
                facts.append(fact)
            return ""

        clean = REMEMBER_RE.sub(_take, reply or "")
        clean = re.sub(r"\n{3,}", "\n\n", clean).strip()
        if facts:
            per = account.persona()
            stamp = time.strftime("%Y-%m-%d", time.localtime())
            lines = [(per.get("memory") or "").rstrip()]
            for fact in facts:
                lines.append("- (%s) %s" % (stamp, fact))
            per["memory"] = "\n".join([l for l in lines if l]) + "\n"
            account.save_persona(per)
            account.log_event("remembered %d fact(s)" % len(facts))
        return clean, facts

    def greeting(self, account, day_entries=0, open_cases=0):
        """The Home greeting: her name for them, and a brief built
        only from what is actually stored — the memory she holds,
        the day, the open work. Nothing dressed up."""
        name = account.name or account.username or "friend"
        first = name.split(" ")[0] if name else "friend"
        hour = time.localtime().tm_hour
        if hour < 5:
            daypart = "Up late"
        elif hour < 12:
            daypart = "Good morning"
        elif hour < 18:
            daypart = "Good afternoon"
        else:
            daypart = "Good evening"
        line = "%s, %s." % (daypart, first)
        per = account.persona()
        remembered = []
        for raw in (per.get("memory") or "").splitlines():
            raw = raw.strip()
            if raw.startswith("- "):
                remembered.append(raw[2:].strip())
        brief_bits = []
        if remembered:
            brief_bits.append("Last you told me: " + remembered[-1])
        if open_cases:
            brief_bits.append("%d case%s open on your desk."
                              % (open_cases, "s" if open_cases != 1 else ""))
        if day_entries:
            brief_bits.append("%d note%s in today's daybook."
                              % (day_entries,
                                 "s" if day_entries != 1 else ""))
        if not brief_bits:
            brief_bits.append(
                "Your space is new and quiet — tell me something "
                "worth remembering and I will keep it.")
        return {"name": name, "line": line,
                "brief": " ".join(brief_bits),
                "remembered": remembered[-3:]}
