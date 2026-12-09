#!/usr/bin/env python3
"""Bench for v0.10.6e — the voice lifecycle chapter: the
field shapes of the v0.10.5e field test, reproduced.

  X  (#547) one voice-resolution truth across trees. The
     resolver probes every install tree by EXECUTION (a
     fixture venv Python answers the probe protocol:
     working / broken / absent), and every verdict the
     surfaces speak is composed from it. Shapes: the
     working install in the SIBLING tree only (the .deb
     skeleton hiding it), both trees standing, a broken
     venv, a recorded install failure (#552's state
     file), a plain absence, and Alex's seat's own shape
     — the hand-made symlink, which must keep working.
  Y  (#553) the spoken-reply session gate: two
     multi-sentence replies, back to back, no toggles —
     EVERY line synthesized and played IN FULL, in order,
     on streams the speech worker opens, writes to
     completion, and closes; a toggle cycle between lines
     changes nothing; a dead device is a NAMED verdict,
     never silence.
  Z  (#554) the call greeting: composed fresh by the
     model on every call (a fake llamafile answers with a
     different line per ask — two calls, two greetings),
     riding the Mesh borrow when the seat's engine lives
     there, and refusing in plain words when no road can
     compose (no source chosen / a silent lender).
  U  (#543) the updater on package-managed ground: the
     stage home resolves by execution probe — never to
     ground this process cannot write (the /opt death) —
     and a full apply on a package-managed seat closes as
     a HANDOFF naming the apt act, with the package staged
     and verified and no helper spawned.

Fidelity: integration bench against the REAL bridge.py in
isolated ROOTs, house style. Living seams are faked at
module level (sounddevice/soundfile for playback, the
model HTTP endpoint for generation, latest_release /
github_download for the feed); everything else — the
resolver, the worker, the greeting composition, the
apply — is the bridge's own code.

Usage: python3 tests/voice_lifecycle_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import hashlib, importlib.util, io, json, os, shutil, subprocess, sys, tempfile, threading, time, types, wave, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SRC = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(tmp, env=None):
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(SRC) != os.path.abspath(dst):
        shutil.copyfile(SRC, dst)
    old = dict(os.environ)
    if env:
        os.environ.update(env)
    try:
        spec = importlib.util.spec_from_file_location(
            "vlbench_%s" % abs(hash(tmp)), dst)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
    finally:
        os.environ.clear()
        os.environ.update(old)
    return mod

import numpy as np

# ---------------------------------------------------------------- X: #547
print("X: one voice-resolution truth across trees (#547)")

def probe_script(kind):
    if kind == "working":
        body = 'echo "PY 3.12"\necho "OK"\nexit 0\n'
    else:
        body = ('echo "PY 3.13"\n'
                'echo "ERR ModuleNotFoundError: No module named \'kokoro\'"\n'
                'exit 3\n')
    return "#!/bin/sh\n" + body

def plant_voice(tree, kind):
    """kind: empty | broken | working — the voice/ shape a tree carries."""
    vdir = os.path.join(tree, "voice")
    os.makedirs(vdir, exist_ok=True)
    with open(os.path.join(vdir, "README.md"), "w") as f:
        f.write("voice placeholder\n")
    if kind == "empty":
        return
    py = os.path.join(vdir, "venv", "bin", "python")
    os.makedirs(os.path.dirname(py), exist_ok=True)
    with open(py, "w") as f:
        f.write(probe_script(kind))
    os.chmod(py, 0o755)
    site = os.path.join(vdir, "venv", "lib", "python3.12", "site-packages")
    os.makedirs(site, exist_ok=True)

def plant_tree(base, kind):
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, "bridge.py"), "w") as f:
        f.write("# sibling tree marker\n")
    if kind is not None:
        plant_voice(base, kind)

def x_case(own_kind, sibling_kind, state=None, symlink=False):
    tmp = tempfile.mkdtemp(prefix="vlx-")
    home = os.path.join(tmp, "home")
    sibling = os.path.join(home, ".local", "share", "navi-apex")
    if sibling_kind is not None or symlink:
        plant_tree(sibling, sibling_kind or "working")
    if symlink:
        vdir = os.path.join(tmp, "voice")
        os.makedirs(vdir, exist_ok=True)
        os.symlink(os.path.join(sibling, "voice", "venv"),
                   os.path.join(vdir, "venv"))
    elif own_kind is not None:
        plant_voice(tmp, own_kind)
    if state is not None:
        with open(os.path.join(tmp, "voice", "voice-install-state.json"), "w") as f:
            json.dump(state, f)
    mod = load_bridge(tmp, env={"HOME": home})
    return mod, tmp, sibling

mod, tmp, sib = x_case("empty", "working")
chosen = mod.VOICE_INSTALL["chosen"] or {}
check("X1: the working install in the sibling tree is FOUND from the skeleton tree",
      chosen.get("tree") == sib and chosen.get("state") == "working",
      str(chosen.get("tree")))
check("X1b: its site-packages are the ones adopted",
      (mod.VOICE_VENV_SITE_PACKAGES or "").startswith(sib),
      str(mod.VOICE_VENV_SITE_PACKAGES))
sent = mod._voice_install_sentence()
check("X1c: the banner names the condition — an install in the other tree",
      "other install tree" in sent and sib in sent, sent[:110])

mod, tmp, sib = x_case("working", "broken")
chosen = mod.VOICE_INSTALL["chosen"] or {}
check("X2: both trees standing — this tree's own working install wins",
      chosen.get("tree") == tmp, str(chosen.get("tree")))

mod, tmp, sib = x_case("broken", None)
sent = mod._voice_install_sentence()
check("X3: a broken venv is named broken, with the probe's own reason",
      mod.VOICE_INSTALL["chosen"] is None and "is broken" in sent
      and "ModuleNotFoundError" in sent, sent[:130])

mod, tmp, sib = x_case("empty", None,
                       state={"status": "failed", "step": "pip",
                              "reason": "pip could not install kokoro"})
sent = mod._voice_install_sentence()
check("X4: a recorded install failure leads the banner — step and reason named (#552)",
      "failed at the pip step" in sent and "kokoro" in sent, sent[:130])

mod, tmp, sib = x_case("empty", None)
sent = mod._voice_install_sentence()
check("X5: a plain absence is a plain absence — and the remedy is the installer, never system-pip",
      "isn't installed on this seat yet" in sent and "pip install" not in sent,
      sent[:130])

mod, tmp, sib = x_case(None, None, symlink=True)
chosen = mod.VOICE_INSTALL["chosen"] or {}
check("X6: the hand-made symlink shape still resolves — the linked venv is this tree's working install",
      chosen.get("state") == "working" and chosen.get("tree") == tmp,
      str(chosen.get("tree")))

mod, tmp, sib = x_case("empty", "working")
st = mod.voice_status({})
check("X7: the status payload carries the same resolution (state + tree) the banner speaks",
      st["install"]["state"] == "working" and st["install"]["tree"] == sib,
      json.dumps(st["install"])[:130])

# ---------------------------------------------------------------- Y: #553
print("Y: the spoken-reply session gate (#553)")

ytmp = tempfile.mkdtemp(prefix="vly-")
ymod = load_bridge(ytmp)
ymod._engine_probes["kokoro:KPipeline"] = (True, None)

class FakeStream:
    def __init__(self, log, **kw):
        self.log = log
        self.kw = kw
        log.append(("open", id(self)))
    def start(self):
        self.log.append(("start", id(self)))
    def write(self, data):
        self.log.append(("write", id(self), len(data)))
    def stop(self):
        self.log.append(("stop", id(self)))
    def close(self):
        self.log.append(("close", id(self)))

class FakeSD:
    def __init__(self):
        self.log = []
    def OutputStream(self, **kw):
        return FakeStream(self.log, **kw)

class DeadSD:
    def OutputStream(self, **kw):
        raise RuntimeError("no default output device")

fake_sd = FakeSD()
sys.modules["sounddevice"] = fake_sd

fake_sf = types.ModuleType("soundfile")
def _sf_read(buf, dtype="float32"):
    buf.seek(0)
    with wave.open(buf, "rb") as wf:
        return (np.zeros((wf.getnframes(), 1), dtype=np.float32),
                wf.getframerate())
fake_sf.read = _sf_read
sys.modules["soundfile"] = fake_sf

def fake_synth(text, vc):
    n = 1000 + 37 * len(text)
    return ymod._samples_to_wav([0.05] * n, 24000)
ymod.synthesize_wav = fake_synth

VC = {"voice": {"enabled": True,
                "tts": {"engine": "kokoro", "voice": "ff_siwis",
                        "rate": 1.15, "pitch": 1.05}}}
LINE1 = "Bonjour, je suis là. Tout fonctionne. On continue?"
LINE2 = "Deuxième réponse. Elle aussi doit être dite en entier. Jusqu'au bout."

def drain(mod, timeout=20):
    done = threading.Event()
    def _join():
        mod._SPEECH_Q.join()
        done.set()
    threading.Thread(target=_join, daemon=True).start()
    return done.wait(timeout)

r1 = ymod.speak_reply(LINE1, VC)
r2 = ymod.speak_reply(LINE2, VC)
check("Y1: both replies accepted by the speech worker",
      r1.get("ok") is True and r2.get("ok") is True, str((r1, r2)))
check("Y2: the queue drains — every accepted line reaches the device",
      drain(ymod), "log=%s" % (fake_sd.log,))
writes = [e for e in fake_sd.log if e[0] == "write"]
want = [1000 + 37 * len(LINE1), 1000 + 37 * len(LINE2)]
check("Y3: each line played IN FULL — the write carries every frame of its synthesis",
      [w[2] for w in writes] == want, "writes=%s want=%s" % ([w[2] for w in writes], want))
opens = [e[1] for e in fake_sd.log if e[0] == "open"]
closes = [e[1] for e in fake_sd.log if e[0] == "close"]
seq = [e[0] for e in fake_sd.log]
check("Y4: one stream per line, opened and closed, serialized — line 1's stream closes before line 2's opens",
      len(opens) == 2 and opens == closes
      and seq == ["open", "start", "write", "stop", "close"] * 2,
      str(seq))

# The toggle cycle between lines changes nothing (the field's
# re-arm must be unnecessary in the fixed build).
ymod.save_voice_config({"enabled": False})
ymod.save_voice_config({"enabled": True})
cfg_now = ymod.load_config() if os.path.isfile(ymod.CONFIG_PATH) else VC
r3 = ymod.speak_reply(LINE1, VC)
drain(ymod)
writes = [e for e in fake_sd.log if e[0] == "write"]
check("Y5: after a Voice off/on cycle the next reply still speaks in full — no re-arm needed, none consumed",
      r3.get("ok") is True and len(writes) == 3 and writes[-1][2] == want[0],
      "writes=%d" % len(writes))

off = ymod.speak_reply(LINE1, {"voice": {"enabled": False}})
check("Y6: voice off refuses BY NAME at hand-off",
      off.get("ok") is False and "turned off" in (off.get("error") or ""),
      str(off))

sys.modules["sounddevice"] = DeadSD()
verdict = ymod._play_reply_now(LINE1, VC)
check("Y7: a dead device is a NAMED verdict (the fallback road is named too) — never a silent ok",
      verdict.get("ok") is False and "No audio player found" in (verdict.get("error") or ""),
      str(verdict))
sys.modules["sounddevice"] = fake_sd

# ---------------------------------------------------------------- Z: #554
print("Z: the call greeting is generated, every time (#554)")

class FakeModel:
    def __init__(self):
        self.count = 0
        self.systems = []
        outer = self
        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass
            def do_GET(self):
                body = json.dumps({"data": [{"id": "navi"}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            def do_POST(self):
                outer.count += 1
                n = int(self.headers.get("Content-Length") or 0)
                req = json.loads(self.rfile.read(n) or b"{}")
                for m in req.get("messages") or []:
                    if m.get("role") == "system":
                        outer.systems.append(m.get("content") or "")
                text = ("Bonjour Alex — composition numero %d, "
                        "fraiche du moment." % outer.count)
                body = json.dumps({"choices": [{"message": {
                    "role": "assistant", "content": text}}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = "http://127.0.0.1:%d/v1" % self.server.server_address[1]

ztmp = tempfile.mkdtemp(prefix="vlz-")
zmod = load_bridge(ztmp)
with open(os.path.join(ztmp, "navi.llamafile"), "w") as f:
    f.write("dummy engine binary\n")
fm = FakeModel()
zcfg = {"engine": {"source": "local"},
        "live": {"llamafile_endpoint": fm.url, "model_name": "navi"},
        "voice": {"enabled": True}}
g1 = zmod.call_greeting(zcfg, "Alex", "Vous parlions du build.")
g2 = zmod.call_greeting(zcfg, "Alex", "Vous parlions du build.")
check("Z1: two calls compose two DIFFERENT greetings — nothing canned, nothing replayed",
      g1.get("ok") is True and g2.get("ok") is True
      and g1.get("text") != g2.get("text"),
      "%s // %s" % (g1.get("text"), g2.get("text")))
check("Z2: the composition rode a real persona turn — the call scene + greeting instruction in the system message",
      any("answering a voice call" in s for s in fm.systems),
      (fm.systems[0][:80] if fm.systems else "no system captured"))
g3 = zmod.call_greeting({"engine": {"source": "none"},
                         "live": {"llamafile_endpoint": fm.url},
                         "voice": {"enabled": True}}, "Alex", "")
check("Z3: no engine source — the refusal is plain and names the state (Q7 honesty)",
      g3.get("ok") is False and "no engine source" in (g3.get("error") or ""),
      str(g3.get("error"))[:110])

borrowed = {}
def fake_borrow(messages, cfg, ms, route=None):
    borrowed["messages"] = messages
    return ("Salut Alex — c'est Navi, empruntée mais bien là.",
            {"servedBy": "mesh"})
real_resolve, real_ms = zmod.engine_resolve, zmod.mesh_settings
real_borrow, real_persona = zmod.mesh_try_borrow, zmod.persona_prompt
zmod.engine_resolve = lambda cfg=None: {"route": "mesh", "source": "mesh",
                                        "peer": {"nodeId": "n1"},
                                        "error": "", "payload": {}}
zmod.mesh_settings = lambda cfg=None: {"enabled": True,
                                       "borrow": {"enabled": True,
                                                  "peers": [{"nodeId": "n1"}]}}
zmod.mesh_try_borrow = fake_borrow
zmod.persona_prompt = lambda cfg, operator_name="", memory_mode="autonomous", account="operator", pulls=None: "SYS"
g4 = zmod.call_greeting(zcfg, "Alex", "")
check("Z4: a Mesh-sourced seat greets through the borrow — the lender's composition is the greeting",
      g4.get("ok") is True and "empruntée" in (g4.get("text") or ""),
      str(g4.get("text")))
zmod.mesh_try_borrow = lambda messages, cfg, ms, route=None: (None, {"servedBy": None})
g5 = zmod.call_greeting(zcfg, "Alex", "")
check("Z5: a silent lender — plain refusal, no silent local composition, no fake hello",
      g5.get("ok") is False and "didn't answer" in (g5.get("error") or ""),
      str(g5.get("error"))[:110])
zmod.engine_resolve, zmod.mesh_settings = real_resolve, real_ms
zmod.mesh_try_borrow, zmod.persona_prompt = real_borrow, real_persona

# ---------------------------------------------------------------- U: #543
print("U: the updater on package-managed ground (#543)")

utmp = tempfile.mkdtemp(prefix="vlu-")
umod = load_bridge(utmp)

xdg = os.path.join(utmp, "xdg-state")
os.environ["XDG_STATE_HOME"] = xdg
locked_parent = os.path.join(utmp, "locked")
locked_root = os.path.join(locked_parent, "navi-apex")
os.makedirs(locked_root)
# The sibling stage path is BLOCKED — a regular file stands
# where the stage dir would be created (the shape that
# survives any euid; a root-owned /opt denies the same act
# by permissions on the seat itself).
with open(os.path.join(locked_parent, ".apex-apply-stage"), "w") as f:
    f.write("not a directory\n")
real_root = umod.ROOT
try:
    umod.ROOT = locked_root
    home = umod._resolve_apply_stage_home()
finally:
    umod.ROOT = real_root
check("U1: beside a root-owned tree the stage home falls back to the operator's state home — no /opt death",
      home.startswith(xdg) and home.endswith(os.path.join("navi-apex", "apply-stage")),
      home)

umod.ROOT = utmp
home2 = umod._resolve_apply_stage_home()
umod.ROOT = real_root
check("U2: writable sibling ground is used as before (the zip road is unchanged)",
      home2 == os.path.join(os.path.dirname(os.path.abspath(utmp)), ".apex-apply-stage"),
      home2)

os.environ["NAVI_APEX_PACKAGE_MANAGED"] = "1"
pm1 = umod.package_managed_tree()
os.environ["NAVI_APEX_PACKAGE_MANAGED"] = "0"
pm0 = umod.package_managed_tree()
del os.environ["NAVI_APEX_PACKAGE_MANAGED"]
check("U3: the package-managed verdict answers its witnesses (the bench seam stands in for dpkg's)",
      pm1 is True and pm0 is False)

# A full apply against a fixture feed, on a package-managed
# seat: the package downloads, verifies (digest + build
# identity), stages — and the record closes as a handoff.
def fixture_zip():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("VERSION", "0.10.7 edge\n")
        z.writestr("install.sh", "#!/bin/sh\nexit 0\n")
        z.writestr("bridge.py",
                   'SHIPPED_VERSION = "0.10.7"\n'
                   'BRIDGE_BUILD = "2026-12-06.107"\n'
                   'SHIPPED_BUILD_SEQ = 107\n')
        z.writestr("app/index.html",
                   'var BRIDGE_BUILD = "2026-12-06.107";\n'
                   'var SHIPPED_BUILD_SEQ = 107;\n')
    return buf.getvalue()

pkg = fixture_zip()
digest = hashlib.sha256(pkg).hexdigest()
umod.latest_release = lambda channel: {
    "tag": "v0.10.7e", "buildSeq": 107,
    "asset": {"name": "apex-0.10.7e-linux.zip",
              "url": "fixture://pkg", "size": len(pkg),
              "digest": "sha256:" + digest}}
umod.github_download = lambda url: pkg
umod.PACKAGE_MANAGED = True
umod._run_update_apply({})
with open(umod.UPDATE_RESULT_PATH) as f:
    rec = json.load(f)
check("U4: the .deb seat's apply closes as a HANDOFF — apt named as the act, the command carried",
      rec.get("state") == "handoff" and rec.get("managedBy") == "deb"
      and "apt install navi-apex" in (rec.get("handoffCommand") or ""),
      json.dumps(rec)[:200])
staged_zip = os.path.join(umod.UPDATES_DIR, "v0.10.7e", "apex-0.10.7e-linux.zip")
check("U5: the package was really staged and verified on writable ground before the handoff",
      os.path.isfile(staged_zip) and os.path.getsize(staged_zip) == len(pkg),
      staged_zip)
umod.PACKAGE_MANAGED = False

print()
failed = [label for label, ok in RESULTS if not ok]
print("%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
if failed:
    print("FAILURES:")
    for label in failed:
        print("  - " + label)
    sys.exit(1)
