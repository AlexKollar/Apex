"""voice — Chapter 101, folded in: her trained voice as a service.

The trained voice (Row's Own / navi-trained) is rendered by the
house navi-f5-serve; this bridge CALLS it — POST /render, wav
back. The fallback doctrine is unchanged and structural here: any
failure on the trained road answers with the fallback NAMED
(Kokoro), the reason attached, and no counterfeit audio — the app
speaks the name, it never silently substitutes. Kokoro's own serve
on the PET host is not stood up yet (the seat speaks Kokoro from
its in-process stack, which this bridge does not share), so a
Kokoro selection is answered by name too, honestly, until a
kokoro serve stands beside the f5 serve.

Speech-to-text: the host's whisper path is the seat's in-process
faster-whisper; PET's composer rides the browser's recognition
where it exists, and this endpoint names the gap where it does
not. Nothing here pretends a road exists that does not.
"""

import json
import time
import urllib.request

from . import store

VOICES = [
    {"id": "navi-trained", "name": "Navi — trained (Row's Own)"},
    {"id": "kokoro", "name": "Kokoro"},
    {"id": "piper", "name": "Piper"},
]


class VoiceService:
    def __init__(self, cfg):
        self.cfg = cfg
        self._health = None
        self._health_at = 0.0

    def f5_url(self):
        return str(self.cfg.get("f5_url") or "http://127.0.0.1:8679").rstrip("/")

    def health(self):
        now = time.time()
        if self._health is not None and now - self._health_at < 5:
            return self._health
        data = {"ok": False, "model_loaded": False}
        try:
            req = urllib.request.Request(self.f5_url() + "/health")
            with urllib.request.urlopen(req, timeout=3) as resp:
                parsed = json.loads(resp.read().decode("utf-8", "replace"))
            if isinstance(parsed, dict):
                data = parsed
        except Exception:
            pass
        self._health = data
        self._health_at = now
        return data

    def readiness(self, account):
        settings = account.settings()
        selected = (settings.get("voice") or {}).get("selected") \
            or "navi-trained"
        health = self.health()
        trained_ready = bool(health.get("ok") and health.get("model_loaded"))
        return {
            "voices": VOICES,
            "selected": selected,
            "readiness": {
                "trained": {"ready": trained_ready,
                            "via": "navi-f5-serve (house)"},
                "kokoro": {"ready": False,
                           "via": "no kokoro serve on the PET host yet"},
                "piper": {"ready": False,
                          "via": "no piper serve on the PET host yet"},
            },
        }

    def speak(self, account, text):
        """(wav_bytes, None) or (None, named_answer)."""
        text = str(text or "").strip()
        if not text:
            return None, {"ok": False,
                          "reason": "nothing to say — the line was empty"}
        settings = account.settings()
        voice = (settings.get("voice") or {})
        selected = voice.get("selected") or "navi-trained"
        rate = float(voice.get("rate") or 1.0)
        if selected != "navi-trained":
            return None, {
                "ok": False, "voice": selected, "named": True,
                "reason": ("%s has no serve on the PET host yet — the "
                           "trained voice is the road that stands here"
                           % selected.capitalize())}
        body = json.dumps({"text": text, "rate": rate}).encode()
        req = urllib.request.Request(
            self.f5_url() + "/render", data=body,
            headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                ctype = resp.headers.get_content_type()
                raw = resp.read()
        except urllib.error.HTTPError as e:
            detail = ""
            try:
                detail = str(json.loads(
                    e.read().decode("utf-8", "replace")).get("error") or "")
            except Exception:
                pass
            return None, self._fallback(
                "the trained-voice serve refused the line"
                + (": " + detail if detail else ""))
        except Exception as e:
            return None, self._fallback(
                "the trained-voice serve did not answer: %s" % str(e)[:120])
        if ctype != "audio/wav" or not raw:
            return None, self._fallback(
                "the trained-voice serve returned no audio")
        return raw, None

    @staticmethod
    def _fallback(reason):
        # The doctrine, verbatim in shape: the fallback is Kokoro,
        # it is NAMED, and the reason rides with it. PET holds no
        # Kokoro serve yet, so the answer names the fallback and
        # the gap instead of faking the audio.
        return {"ok": False, "fallback": "kokoro", "named": True,
                "reason": reason,
                "note": "Kokoro is the named fallback; the PET host "
                        "has no Kokoro serve yet, so this line is "
                        "delivered as text with the fallback named, "
                        "never as substituted audio."}

    def stt(self, account, audio_b64):
        return {"ok": False, "browserFallback": True,
                "reason": "the host whisper serve is not stood up "
                          "for PET yet — the composer rides the "
                          "browser's own hearing where it exists"}
