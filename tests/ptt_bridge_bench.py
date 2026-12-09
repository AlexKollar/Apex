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
  W  (v0.10.6e, #546) the same doctrine for her speed
     and pitch, through the same serving path: an
     UNMARKED stored 1.00/1.00 (the old factory
     defaults, any shape) resolves and persists as the
     shipped 1.15/1.05 (W1b/W1d/W11); a MARKED pair —
     rate_chosen/pitch_chosen, the marks save_voice_
     config now writes — stands even at 1.00 (W1c/W12).

Usage: python3 tests/ptt_bridge_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import contextlib, importlib.util, io, json, os, shutil, subprocess, sys, tempfile, threading, time, types, wave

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
    def __init__(self, samplerate=None, channels=None, dtype=None, callback=None, hang=False):
        self.rate = samplerate; self.channels = channels
        self.callback = callback; self.started = False; self.closed = False
        # v0.10.5e (#512): the hang mode the original
        # prescription named — stop()/close() block until
        # the bench releases them, the way a wedged
        # PortAudio stop blocks forever.
        self.hang = hang; self.release = threading.Event()
    def start(self): self.started = True
    def stop(self):
        if self.hang: self.release.wait(30)
    def close(self):
        if self.hang: self.release.wait(30)
        self.closed = True
    def push(self, seconds=0.1, amp=0.5):
        n = int(self.rate * seconds)
        block = np.full((n, 1), amp, dtype=np.float32)
        self.callback(block, n, None, None)

class FakeSD(types.SimpleNamespace):
    def __init__(self, fail=False, hang=False):
        self.fail = fail; self.hang = hang; self.streams = []
        def InputStream(**kw):
            if self.fail:
                raise RuntimeError("no input device (bench)")
            s = FakeStream(hang=self.hang, **kw); self.streams.append(s); return s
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

    print("W: the migration through the REAL serving path (v0.10.5e, #537) —")
    print("   fixture config files on disk, load_config(), voice_status()")
    cfg_dir = os.path.dirname(mod.CONFIG_PATH)
    os.makedirs(cfg_dir, exist_ok=True)

    def serve(fixture):
        with open(mod.CONFIG_PATH, "w") as f:
            json.dump(fixture, f)
        try:
            return mod.voice_status(mod.load_config())["config"]
        except Exception as e:
            # A shape the serving path cannot even READ is a
            # verdict, not a bench crash (on the 0.10.4
            # bridge a bare-string section raises inside
            # voice_config — the page's voice call dies).
            return {"tts_voice": "<unreadable: %s>" % e,
                    "rate": -1, "pitch": -1}

    c = serve({"voice": {"enabled": True,
                         "stt": {"engine": "faster-whisper", "model": "small.en"},
                         "tts": {"engine": "kokoro", "voice": "bf_isabella",
                                 "rate": 1.0, "pitch": 1.0}}})
    check("W1: the textbook nested shape (every build's own writer) migrates through the serving path",
          c["tts_voice"] == "ff_siwis", c["tts_voice"])
    check("W1b: its UNMARKED stored 1.00/1.00 migrate to the shipped 1.15/1.05 (v0.10.6e, #546 — the leg's old form asserted they stand; that was the defect)",
          c["rate"] == 1.15 and c["pitch"] == 1.05, "rate=%s pitch=%s" % (c["rate"], c["pitch"]))
    c = serve({"voice": {"enabled": True,
                         "tts": {"engine": "kokoro", "voice": "ff_siwis",
                                 "rate": 1.0, "rate_chosen": True,
                                 "pitch": 1.0, "pitch_chosen": True}}})
    check("W1c: a MARKED 1.00/1.00 stands — a deliberate pick of even the old defaults never migrates (#546)",
          c["rate"] == 1.0 and c["pitch"] == 1.0, "rate=%s pitch=%s" % (c["rate"], c["pitch"]))
    c = serve({"voice": {"rate": 1.0, "pitch": 1.0}})
    check("W1d: the flat shape's unmarked 1.00/1.00 migrate too — the migration reads every shape (#546)",
          c["rate"] == 1.15 and c["pitch"] == 1.05, "rate=%s pitch=%s" % (c["rate"], c["pitch"]))
    c = serve({"voice": {"enabled": True, "stt_model": "small.en",
                         "tts_engine": "kokoro", "tts_voice": "bf_isabella",
                         "rate": 1.2, "pitch": 0.9}})
    check("W2: the flat API shape (a voice.json restored verbatim, a hand plant) migrates too",
          c["tts_voice"] == "ff_siwis" and c["rate"] == 1.2 and c["pitch"] == 0.9,
          "%s rate=%s pitch=%s" % (c["tts_voice"], c["rate"], c["pitch"]))
    c = serve({"voice": "bf_isabella"})
    check("W3: a bare-string voice section migrates", c["tts_voice"] == "ff_siwis", c["tts_voice"])
    c = serve({"voice": {"tts": "bf_isabella"}})
    check("W4: a bare-string tts migrates", c["tts_voice"] == "ff_siwis", c["tts_voice"])
    c = serve({"voice": {"tts_voice": "bf_isabella", "voice_chosen": True}})
    check("W5: a flat shape's chosen mark is honored — the deliberate old default stands",
          c["tts_voice"] == "bf_isabella", c["tts_voice"])
    c = serve({"voice": {"tts": {"voice": "bf_isabella", "voice_chosen": True}}})
    check("W6: the nested chosen mark is honored through the serving path",
          c["tts_voice"] == "bf_isabella", c["tts_voice"])
    c = serve({"voice": {"tts": {"voice": "af_heart"}}})
    check("W7: a non-default voice is untouched through the serving path",
          c["tts_voice"] == "af_heart", c["tts_voice"])
    c = serve({})
    check("W8: a fresh config serves the shipped defaults — Siwis at Speed 1.15 / Pitch 1.05 (item 4)",
          c["tts_voice"] == "ff_siwis" and c["rate"] == 1.15 and c["pitch"] == 1.05,
          "%s rate=%s pitch=%s" % (c["tts_voice"], c["rate"], c["pitch"]))

    migrate = getattr(mod, "voice_migrate_on_startup", None)
    check("W9: the bridge carries the persisted startup migration", migrate is not None)
    if migrate is not None:
        with open(mod.CONFIG_PATH, "w") as f:
            json.dump({"voice": {"tts_voice": "bf_isabella", "rate": 1.2}}, f)
        moved = migrate(mod.load_config())
        with open(mod.CONFIG_PATH) as f:
            on_disk = json.load(f)
        check("W9b: the startup migration rewrites a flat-shape legacy default in the current nested shape",
              moved is True and on_disk["voice"]["tts"]["voice"] == "ff_siwis"
              and on_disk["voice"]["tts"]["rate"] == 1.2,
              json.dumps(on_disk.get("voice"))[:120])
        with open(mod.CONFIG_PATH, "w") as f:
            json.dump({"voice": {"tts": {"voice": "bf_isabella", "voice_chosen": True}}}, f)
        with open(mod.CONFIG_PATH, "rb") as f:
            bytes_before = f.read()
        moved = migrate(mod.load_config())
        with open(mod.CONFIG_PATH, "rb") as f:
            bytes_after = f.read()
        check("W10: the startup migration stands down for a chosen voice — the file is byte-alone",
              moved is False and bytes_after == bytes_before)
        with open(mod.CONFIG_PATH, "w") as f:
            json.dump({"voice": {"tts": {"voice": "af_heart",
                                         "rate": 1.0, "pitch": 1.0}}}, f)
        moved = migrate(mod.load_config())
        with open(mod.CONFIG_PATH) as f:
            on_disk = json.load(f)
        check("W11: the startup migration persists #546 — unmarked 1.00/1.00 land as 1.15/1.05 in the file, the chosen voice untouched",
              moved is True and on_disk["voice"]["tts"]["voice"] == "af_heart"
              and on_disk["voice"]["tts"]["rate"] == 1.15
              and on_disk["voice"]["tts"]["pitch"] == 1.05,
              json.dumps(on_disk.get("voice"))[:140])
        with open(mod.CONFIG_PATH, "w") as f:
            json.dump({"voice": {"tts": {"voice": "af_heart", "rate": 1.0,
                                         "rate_chosen": True, "pitch": 1.3}}}, f)
        with open(mod.CONFIG_PATH, "rb") as f:
            bytes_before = f.read()
        moved = migrate(mod.load_config())
        with open(mod.CONFIG_PATH, "rb") as f:
            bytes_after = f.read()
        check("W12: marked prosody stands down the startup migration — the file is byte-alone (#546)",
              moved is False and bytes_after == bytes_before)

    print("H: the hanging device (v0.10.5e, #512) — the stop answers anyway")
    hang_sd = FakeSD(hang=True)
    sys.modules["sounddevice"] = hang_sd
    real_wd = getattr(mod, "PTT_REC_CLOSE_WATCHDOG", None)
    if real_wd is not None:
        mod.PTT_REC_CLOSE_WATCHDOG = 1.0
    buf = io.StringIO()
    try:
        r = mod.ptt_rec_start(VC)
        check("H1: start ok against the hanging device", r.get("ok") is True)
        hang_sd.streams[-1].push(0.2)
        t0 = time.time()
        with contextlib.redirect_stdout(buf):
            r = mod.ptt_rec_stop(VC)
        dt = time.time() - t0
        check("H2: stop answers in bounded time despite the hang, transcript in hand",
              r.get("ok") is True and r.get("text") == "bridge heard the words" and dt < 4.0,
              "dt=%.2fs" % dt)
        check("H3: the abandoned close is logged, in words",
              "did not close within" in buf.getvalue(), buf.getvalue().strip().splitlines()[-1][:100] if buf.getvalue().strip() else "")
        check("H4: the machine is idle after the abandoned close", mod._PTT_REC["state"] == "idle")
        hang_sd.streams[-1].release.set()
    finally:
        if real_wd is not None:
            mod.PTT_REC_CLOSE_WATCHDOG = real_wd
        sys.modules["sounddevice"] = good_sd

    print("O: capture stats logged BEFORE transcription (v0.10.5e, #512)")
    def mark_transcribe(audio, vc):
        print("BENCH-TRANSCRIBE-MARK")
        return "bridge heard the words"
    mod.transcribe_audio = mark_transcribe
    buf = io.StringIO()
    r = mod.ptt_rec_start(VC)
    good_sd.streams[-1].push(0.2)
    with contextlib.redirect_stdout(buf):
        r = mod.ptt_rec_stop(VC)
    out = buf.getvalue()
    mod.transcribe_audio = fake_transcribe
    check("O1: the stop still answers with the transcript", r.get("ok") is True and r.get("text") == "bridge heard the words")
    check("O2: the capture-stats line precedes the transcription call in the log",
          -1 < out.find("captured,") < out.find("BENCH-TRANSCRIBE-MARK"),
          "stats@%d mark@%d" % (out.find("captured,"), out.find("BENCH-TRANSCRIBE-MARK")))

    print("T: the cross-tree takeover claim (v0.10.5e, #537)")
    claim = getattr(mod, "claim_takeover", None)
    check("T1: the bridge carries the cross-tree takeover claim", claim is not None)
    if claim is not None:
        old_tree = tempfile.mkdtemp(prefix="pttbench-oldtree-")
        fake_bridge = os.path.join(old_tree, "bridge.py")
        with open(fake_bridge, "w") as f:
            f.write("import time\ntime.sleep(60)\n")
        proc = subprocess.Popen([sys.executable, fake_bridge])
        own_pid_file = os.path.join(tmp, "claim-own.pid")
        real_pid_path = mod.PID_PATH
        mod.PID_PATH = own_pid_file
        try:
            time.sleep(0.2)
            claim(proc.pid)
            with open(os.path.join(old_tree, "bridge.pid")) as f:
                claimed = f.read().strip()
            check("T2: the claim lands in the INCUMBENT's tree pid file (the one its watchdog reads)",
                  claimed == str(os.getpid()), claimed)
            with open(own_pid_file) as f:
                own = f.read().strip()
            check("T3: the claim also lands in this tree's own pid file", own == str(os.getpid()), own)
            check("T4: the incumbent's tree is read off its own command line",
                  mod.incumbent_tree_dir(proc.pid) == old_tree,
                  str(mod.incumbent_tree_dir(proc.pid)))
        finally:
            mod.PID_PATH = real_pid_path
            proc.terminate()
            proc.wait(timeout=5)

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
