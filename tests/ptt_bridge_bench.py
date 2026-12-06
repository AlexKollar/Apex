#!/usr/bin/env python3
"""Bench for v0.9.6e — the bridge holds the mic: the
bridge-side push-to-talk recorder's state machine.

The field conviction (2026-12-05, the operator's Rowhouse
seat): WebKitGTK's MediaRecorder handed the standalone
window a zero-byte recording from a live stream — the
window's mic report reached the bridge on every attempt
and no /api/voice/stt request ever followed, while Firefox
on the same seat transcribed fine. The fix moves capture
into the bridge for the shell road: /api/voice/ptt/start
opens the OS default source (sounddevice), /api/voice/ptt/
stop transcribes through the same path /api/voice/stt uses.

Fidelity: integration bench against the REAL bridge.py in
an isolated ROOT, house style. The two living seams are
stood in for at module level, per the design: sounddevice
(a fake PortAudio surface whose InputStream the bench feeds
sample blocks through the bridge's own callback) and
transcribe_audio's whisper half (a fake that records the
WAV it is handed and answers fixed words — the real
transcribe_audio is benched by the voice install's decode
probe and the field). Everything else — the state machine,
the WAV assembly, the named outcomes, the transience — is
the bridge's own code.

  R1 happy path: start opens the device; blocks arrive;
     stop transcribes them (a real WAV, the right length)
     and answers in the stt shape; the machine is idle
     again after.
  R2 double-start: the second start is refused BY NAME
     and the first recording still completes.
  R3 stop-without-start: refused BY NAME.
  R4 the cap: at PTT_REC_CAP_SECONDS the capture finalizes
     itself (capped), and the stop act transcribes what
     there is, flagged.
  R5 device-open failure: the start names it ("the bridge
     could not open a microphone: …") and the machine is
     left idle — a later good start still works.
  R6 empty recording: a stop with zero captured samples is
     a NAMED refusal, and the transcriber is never called.
  R7 transience: the whole round writes NO file into the
     install tree — the recording lives in memory and dies
     at the stop.
  R8 voice off: the start refuses with the stt road's own
     words.
  V  (v0.10.4e, owner rider, amended on the operator's
     own seat evidence) the shipped default voice: a
     fresh config resolves through voice_config to her
     French voice, ff_siwis; a config still carrying the
     OLD factory default (bf_isabella, unmarked) has
     made no active choice and MIGRATES to ff_siwis; a
     config holding any other voice — an operator's
     actual selection — is untouched; and a deliberate
     pick of even the old default (voice_chosen, the
     mark save_voice_config writes) stands.

Usage: python3 tests/ptt_bridge_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import importlib.util, io, json, os, shutil, sys, tempfile, time, types, wave

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="pttbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("pttbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

import numpy as np

RATE = 8000

class FakeStream:
    def __init__(self, samplerate=None, channels=None, dtype=None, callback=None):
        self.rate = samplerate; self.channels = channels
        self.callback = callback; self.started = False; self.closed = False
    def start(self): self.started = True
    def stop(self): pass
    def close(self): self.closed = True
    def push(self, seconds=0.1, amp=0.5):
        n = int(self.rate * seconds)
        block = np.full((n, 1), amp, dtype=np.float32)
        self.callback(block, n, None, None)

class FakeSD(types.SimpleNamespace):
    def __init__(self, fail=False):
        self.fail = fail; self.streams = []
        def InputStream(**kw):
            if self.fail:
                raise RuntimeError("no input device (bench)")
            s = FakeStream(**kw); self.streams.append(s); return s
        self.InputStream = InputStream
    def query_devices(self, kind=None):
        return {"default_samplerate": RATE, "max_input_channels": 1}

VC = {"enabled": True, "stt_model": "small.en", "tts_engine": "kokoro",
      "tts_voice": "bf_isabella", "rate": 1.0, "pitch": 1.0}
VC_OFF = dict(VC, enabled=False)

def tree_files(root):
    out = set()
    for base, _dirs, names in os.walk(root):
        for n in names:
            out.add(os.path.relpath(os.path.join(base, n), root))
    return out

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    before = tree_files(tmp)

    heard = []
    real_transcribe = mod.transcribe_audio
    def fake_transcribe(audio, vc):
        heard.append(audio)
        return "bridge heard the words"
    mod.transcribe_audio = fake_transcribe

    good_sd = FakeSD()
    sys.modules["sounddevice"] = good_sd

    print("R1: the happy path — start, capture, stop, transcript")
    r = mod.ptt_rec_start(VC)
    check("R1: start answers recording", r.get("ok") is True and r.get("recording") is True, json.dumps(r))
    stream = good_sd.streams[-1]
    check("R1: the device stream was opened and started", stream.started and not stream.closed)
    check("R1: the device rate was adopted", stream.rate == RATE, "rate=%s" % stream.rate)
    stream.push(0.3)
    r = mod.ptt_rec_stop(VC)
    check("R1: stop answers in the stt shape", r.get("ok") is True and r.get("text") == "bridge heard the words", json.dumps(r)[:120])
    check("R1: the captured length is reported honestly", abs(r.get("seconds", 0) - 0.3) < 0.02, "seconds=%s" % r.get("seconds"))
    check("R1: not flagged capped", r.get("capped") is False)
    wav = heard[-1] if heard else b""
    try:
        w = wave.open(io.BytesIO(wav), "rb")
        frames, rate = w.getnframes(), w.getframerate(); w.close()
    except Exception:
        frames, rate = -1, -1
    check("R1: the transcriber was handed a real WAV of the capture", frames == int(RATE * 0.3) and rate == RATE, "frames=%s rate=%s" % (frames, rate))
    check("R1: the reported byte count is the WAV's", r.get("bytes") == len(wav), "bytes=%s wav=%s" % (r.get("bytes"), len(wav)))
    check("R1: the machine is idle again", mod._PTT_REC["state"] == "idle")

    print("R2: double-start — refused by name, the first recording survives")
    r = mod.ptt_rec_start(VC)
    check("R2: first start ok", r.get("ok") is True)
    r2 = mod.ptt_rec_start(VC)
    check("R2: second start refused", r2.get("ok") is False, json.dumps(r2)[:120])
    check("R2: the refusal names the standing recording", "already running" in (r2.get("error") or ""), r2.get("error", ""))
    good_sd.streams[-1].push(0.1)
    r = mod.ptt_rec_stop(VC)
    check("R2: the first recording still completes", r.get("ok") is True and r.get("text") == "bridge heard the words")

    print("R3: stop with no recording — refused by name")
    r = mod.ptt_rec_stop(VC)
    check("R3: refused", r.get("ok") is False, json.dumps(r)[:120])
    check("R3: the refusal names the empty machine", "not capturing" in (r.get("error") or ""), r.get("error", ""))

    print("R4: the cap — an overlong recording finalizes itself, flagged")
    real_cap = mod.PTT_REC_CAP_SECONDS
    mod.PTT_REC_CAP_SECONDS = 0.25
    try:
        r = mod.ptt_rec_start(VC)
        check("R4: start ok", r.get("ok") is True)
        good_sd.streams[-1].push(0.2)
        time.sleep(0.5)
        check("R4: the cap finalized the capture", mod._PTT_REC["state"] == "ready" and mod._PTT_REC["capped"] is True,
              "state=%s capped=%s" % (mod._PTT_REC["state"], mod._PTT_REC["capped"]))
        r = mod.ptt_rec_stop(VC)
        check("R4: the stop act transcribes what there is", r.get("ok") is True and r.get("text") == "bridge heard the words", json.dumps(r)[:120])
        check("R4: the answer is flagged capped", r.get("capped") is True)
    finally:
        mod.PTT_REC_CAP_SECONDS = real_cap

    print("R5: device-open failure — named at the press, machine left idle")
    sys.modules["sounddevice"] = FakeSD(fail=True)
    r = mod.ptt_rec_start(VC)
    check("R5: refused", r.get("ok") is False, json.dumps(r)[:140])
    check("R5: the refusal names the microphone door", "could not open a microphone" in (r.get("error") or ""), r.get("error", ""))
    check("R5: the device reason rides it", "no input device (bench)" in (r.get("error") or ""), r.get("error", ""))
    check("R5: the machine is idle after the failure", mod._PTT_REC["state"] == "idle")
    sys.modules["sounddevice"] = good_sd
    r = mod.ptt_rec_start(VC)
    check("R5: a later good start still works", r.get("ok") is True)
    good_sd.streams[-1].push(0.1)
    mod.ptt_rec_stop(VC)

    print("R6: empty recording — named, and the transcriber never called")
    heard.clear()
    r = mod.ptt_rec_start(VC)
    check("R6: start ok", r.get("ok") is True)
    r = mod.ptt_rec_stop(VC)
    check("R6: refused", r.get("ok") is False, json.dumps(r)[:140])
    check("R6: the refusal names the empty capture", "came back empty" in (r.get("error") or ""), r.get("error", ""))
    check("R6: the transcriber was never called", heard == [], "calls=%d" % len(heard))
    check("R6: the machine is idle again", mod._PTT_REC["state"] == "idle")

    print("R8: voice off — the start refuses in the stt road's words")
    r = mod.ptt_rec_start(VC_OFF)
    check("R8: refused", r.get("ok") is False and "Voice is turned off" in (r.get("error") or ""), r.get("error", ""))

    print("V: the shipped default voice (v0.10.4e owner rider, amended)")
    fresh = mod.voice_config({})
    check("V1: a fresh config resolves her voice to the French id (ff_siwis)",
          fresh.get("tts_voice") == "ff_siwis", fresh.get("tts_voice", ""))
    legacy = mod.voice_config({"voice": {"tts": {"voice": "bf_isabella"}}})
    check("V2: a config still carrying the OLD factory default migrates to the French default",
          legacy.get("tts_voice") == "ff_siwis", legacy.get("tts_voice", ""))
    picked = mod.voice_config({"voice": {"tts": {"voice": "af_heart"}}})
    check("V3: a config holding a non-default voice — an actual selection — is untouched",
          picked.get("tts_voice") == "af_heart", picked.get("tts_voice", ""))
    gapped = mod.voice_config({"voice": {"tts": {"rate": 1.4}}})
    check("V4: the default fills only the gaps — a stored config with no voice gets ff_siwis, its own rate kept",
          gapped.get("tts_voice") == "ff_siwis" and abs(gapped.get("rate", 0) - 1.4) < 1e-9,
          "%s rate=%s" % (gapped.get("tts_voice", ""), gapped.get("rate")))
    deliberate = mod.voice_config({"voice": {"tts": {"voice": "bf_isabella", "voice_chosen": True}}})
    check("V5: a deliberate pick of even the old default (voice_chosen) stands",
          deliberate.get("tts_voice") == "bf_isabella", deliberate.get("tts_voice", ""))

    print("R7: transience — the whole round wrote nothing into the tree")
    after = tree_files(tmp)
    check("R7: no file appeared or vanished in the install tree", after == before,
          "added=%s removed=%s" % (sorted(after - before), sorted(before - after)))

    mod.transcribe_audio = real_transcribe
    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for l in failed:
            print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
