#!/usr/bin/env python3
# Apex — standalone shell (Python, v0.10.4e).
#
# A single window on the dashboard the local bridge serves at
# http://localhost:8675, in the house's own language now: the
# Tauri/Rust shell is retired, and with it the cargo toolchain
# the installer used to fetch, the ACL gate that made the
# dashboard a "remote origin" in its own house (v0.9.5e), and
# the compiled binary whose stamp the launcher had to verify
# (#233). There is no binary: start.sh verifies the stamp over
# these sources and runs this file with python3.
#
# The bridge and the llamafile are untouched: start.sh starts
# them check-first before this shell is launched. The window is
# titled "Apex" and carries the app icon. Closing it quits the
# app. There is no tray icon and no login autostart — she runs
# when the operator launches her, and not before. Single
# instance comes from Gtk.Application: a second launch hands
# activation to the running instance, which raises her window.
#
# The page's shell contract is the one the Tauri shell served,
# unchanged on the wire: the dashboard tests docsInShell()
# (window.__TAURI__.core.invoke) and invokes open_docs_window,
# close_docs_window and docs_window_open. Here the injected
# bridge_shim.js stands that surface up over WebKit's script
# message handler — no ACL, no remote-origin refusal: the only
# page this webview ever loads is the operator's own local
# dashboard, and the command set is the same narrow five the
# Rust shell kept (fixed addresses, digits-only issue numbers,
# http(s)-only external opens), plus the two PTT acts below.
# A refused invoke rejects with the shell's own words, and the
# page names them on the card (the v0.9.5e doctrine).
#
# New windows the page asks for on its own (window.open,
# target=_blank): the webview's "create" signal is the floor,
# as on_new_window was — an http(s) address is handed to the
# operator's browser and the in-shell window is denied (the
# browser IS the window); every other scheme is denied
# outright. Deliberate flows do NOT ride this floor: they go
# through the bridge's open act, which confirms and names its
# failures.
#
# Microphone, two halves. (1) The webview's permission
# requests are answered "allow" and media capture is switched
# on in its settings — the layer wry left unanswered, without
# which getUserMedia silently failed in the old shell.
# (2) Push-to-talk capture itself does NOT ride the webview
# (WebKitGTK's MediaRecorder handed the page zero-byte
# recordings, v0.9.5e) nor the bridge's recorder (the stop
# wedge, #512): the shell owns it. shell_ptt_start spawns
# ptt_recorder.py — a short-lived helper that records the OS
# default source — and shell_ptt_stop stops it BY FLAG FILE
# (a signal, never a blocking call against its own capture),
# under a watchdog, then hands the WAV to the bridge's
# /api/voice/stt, the transcription road Firefox proved. The
# recording is transient: a temp file that dies at the stop.
#
# Before the window is created, main() waits (up to ~60s) for
# the bridge to answer /api/status as Apex, so a cold start
# lands on the dashboard rather than a connection-error page.
#
# Backends: GTK + WebKitGTK through PyGObject — WebKit 6.0
# (GTK 4) where the seat carries the newer stack, WebKit2 4.1
# (GTK 3) where that is the seat's stack (it is the WebKit the
# Tauri shell linked). The 6.0 GIR namespace is "WebKit" —
# gir1.2-webkit-6.0 ships WebKit-6.0.typelib; through
# v0.10.0e this shell required a "WebKitGtk" namespace that
# does not exist, so the GTK 4 backend could never load
# anywhere, and its fallback poisoned itself on mixed seats
# (#518, fixed in v0.10.1e: the loader probes the typelib
# catalogue WITHOUT pinning a Gtk version, then requires
# the chosen pair exactly once). The differences between
# the backends are confined to the few calls marked below.

import base64
import importlib
import json
import os
import subprocess
import sys
import threading
import time
import urllib.request

BRIDGE_ADDR = "127.0.0.1:8675"
DASHBOARD_URL = "http://localhost:8675"
DOCS_URL = "http://localhost:8675/#popdocs"
SHELL_DIR = os.path.dirname(os.path.abspath(__file__))
INSTALL_DIR = os.path.dirname(SHELL_DIR)
APP_ID = "org.saintssec.navi-apex"
PTT_MAX_SECONDS = 120
PTT_STOP_WATCHDOG = 20.0


# ----------------------------------------------------------------
# Decisions (pure — the bench drives these directly)
# ----------------------------------------------------------------

def new_window_goes_to_browser(url):
    # The new-window floor's one decision: only http(s) belongs
    # in the operator's browser. Everything else (file:, data:,
    # blob:, javascript:, the shell's own schemes) is denied.
    return isinstance(url, str) and (
        url.startswith("https://") or url.startswith("http://"))


def github_window_target(page):
    # The GitHub windows' fixed map — the shell alone decides
    # which address a page name means. Returns (label, url,
    # title) or raises ValueError with the refusal's words.
    if isinstance(page, str) and page.startswith("issue:"):
        num = page[len("issue:"):]
        if not num or not all(c.isdigit() for c in num):
            raise ValueError("bad issue number: %s" % page)
        return ("issue-%s" % num,
                "https://github.com/AlexKollar/Apex/issues/%s" % num,
                "Apex — Issue #%s" % num)
    if page == "roadmap":
        return ("roadmap",
                "https://github.com/users/AlexKollar/projects/9",
                "Apex — Roadmap")
    if page == "discussions":
        return ("discussions",
                "https://github.com/AlexKollar/Apex/discussions",
                "Apex — Discussions")
    raise ValueError("unknown GitHub page: %s" % page)


def open_in_os_browser(url):
    # The address rides as a single argv element, never a shell
    # string. Callers gate the scheme before this is reached.
    if sys.platform.startswith("linux"):
        cmd = ["xdg-open", url]
    elif sys.platform == "darwin":
        cmd = ["open", url]
    else:
        cmd = ["rundll32", "url.dll,FileProtocolHandler", url]
    subprocess.Popen(cmd, stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL)
    return True


def bridge_answers():
    try:
        req = urllib.request.Request(
            "http://%s/api/status" % BRIDGE_ADDR, method="GET")
        with urllib.request.urlopen(req, timeout=1.0) as r:
            body = r.read(16384).decode("utf-8", "replace")
        return '"app": "Navi: Apex"' in body
    except Exception:
        return False


def wait_for_bridge(seconds=60.0):
    deadline = time.time() + seconds
    while time.time() < deadline:
        if bridge_answers():
            return True
        time.sleep(0.5)
    return False


# ----------------------------------------------------------------
# Push-to-talk — the shell holds the mic (see the header)
# ----------------------------------------------------------------

class ShellPtt:
    """One recording at a time. start() spawns the recorder
    helper; stop() flags it down, watchdogs the finalize,
    uploads the WAV to the bridge's /api/voice/stt and answers
    in that road's shape ({ok, text} / {ok, error}, plus
    seconds/bytes/capped). Every refusal is named."""

    def __init__(self, shell_dir=SHELL_DIR, install_dir=INSTALL_DIR,
                 popen=None, poster=None, tmpdir=None):
        self.shell_dir = shell_dir
        self.install_dir = install_dir
        self._popen = popen or subprocess.Popen
        self._poster = poster or self._post_stt
        self._tmpdir = tmpdir
        self.proc = None
        self.wav_path = None
        self.flag_path = None
        self.err_path = None
        self.started_at = 0.0
        self.capped = False
        self._resolution = None

    # -- seams -------------------------------------------------
    def _recorder_python(self):
        path, _condition = self.recorder_resolution()
        return path

    def recorder_resolution(self):
        # v0.10.5e (#512): the recorder runs under the voice
        # venv's Python — whichever tree's venv this seat
        # actually has. Candidates in order: the shell's own
        # tree (the zip install's venv stands beside it),
        # then the per-user tree (${XDG_DATA_HOME:-
        # ~/.local/share}/navi-apex) — the .deb's tree at
        # /opt/navi-apex carries no venv, and a seat that
        # ever ran the zip install holds a healthy one in
        # the per-user tree. v0.10.4e looked ONLY beside
        # itself and fell back to the system Python, which
        # does not carry sounddevice — the banner then
        # prescribed reinstalling the healthy venv it had
        # never consulted. Each candidate is PROBED BY
        # EXECUTION (import sounddevice) before it is
        # trusted — the #229 doctrine. Returns
        # (python, condition), the condition naming what
        # was found, so a failure message can name it too:
        #   "venv"         a venv Python that imports it
        #   "venv-broken"  a venv Python stands there, the
        #                  probe failed — the venv is the
        #                  broken part
        #   "none"         no venv in either tree
        if self._resolution is not None:
            return self._resolution
        own = os.path.join(self.install_dir, "voice", "venv",
                           "bin", "python")
        candidates = [own]
        data_home = os.environ.get("XDG_DATA_HOME") or os.path.join(
            os.path.expanduser("~"), ".local", "share")
        user_tree = os.path.join(data_home, "navi-apex", "voice",
                                 "venv", "bin", "python")
        if os.path.abspath(user_tree) != os.path.abspath(own):
            candidates.append(user_tree)
        first_existing = None
        for cand in candidates:
            if os.path.isfile(cand) and os.access(cand, os.X_OK):
                if first_existing is None:
                    first_existing = cand
                if self._python_has_sounddevice(cand):
                    self._resolution = (cand, "venv")
                    return self._resolution
        if first_existing is not None:
            self._resolution = (first_existing, "venv-broken")
        else:
            self._resolution = (sys.executable, "none")
        return self._resolution

    def _python_has_sounddevice(self, path):
        try:
            r = subprocess.run(
                [path, "-c", "import sounddevice"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, timeout=10)
            return r.returncode == 0
        except Exception:
            return False

    def _recorder_import_error(self, detail):
        # The recorder's Python could not import sounddevice
        # (its exit 6). The remedy names the condition the
        # resolution actually found — never a prescription
        # for a different seat's problem (v0.10.5e, #512).
        path, condition = self.recorder_resolution()
        tail = detail or "the import failed"
        if condition == "venv-broken":
            return ("the shell could not open a microphone: her "
                    "voice venv stands at %s, but its Python "
                    "cannot import sounddevice — the venv "
                    "itself is the broken part. Repair or "
                    "reinstall her voice (Settings -> Voice, "
                    "or re-run the installer and say yes at "
                    "the voice step). (%s)" % (path, tail))
        if condition == "none":
            return ("the shell could not open a microphone: no "
                    "voice venv stands on this seat — neither "
                    "beside the app nor in the per-user tree — "
                    "so the recorder ran under the system "
                    "Python (%s), which does not carry "
                    "sounddevice. Install her voice (Settings "
                    "-> Voice, or re-run the installer and say "
                    "yes at the voice step) and the recorder "
                    "will run under the venv's Python. (%s)"
                    % (path, tail))
        return ("the shell could not open a microphone: the "
                "recorder's Python (%s) passed the sounddevice "
                "probe but could not import it when recording "
                "started. (%s)" % (path, tail))

    def _post_stt(self, wav_bytes):
        data = json.dumps(
            {"audio_b64": base64.b64encode(wav_bytes).decode("ascii")}
        ).encode("utf-8")
        req = urllib.request.Request(
            "http://%s/api/voice/stt" % BRIDGE_ADDR, data=data,
            headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=180) as r:
            return json.loads(r.read().decode("utf-8", "replace"))

    def _tmp(self, name):
        import tempfile
        d = self._tmpdir or tempfile.mkdtemp(prefix="apex-ptt-")
        self._tmpdir = d
        return os.path.join(d, name)

    def _cleanup(self):
        for p in (self.wav_path, self.flag_path, self.err_path):
            if p:
                try:
                    os.unlink(p)
                except Exception:
                    pass
        self.wav_path = self.flag_path = self.err_path = None

    def _helper_error(self):
        try:
            with open(self.err_path, "rb") as f:
                tail = f.read().decode("utf-8", "replace").strip()
            if tail:
                return tail.splitlines()[-1].strip()
        except Exception:
            pass
        return ""

    # -- the acts ----------------------------------------------
    def start(self):
        if self.proc is not None:
            return {"ok": False,
                    "error": "the shell is already recording — "
                             "stop that one first."}
        self._cleanup()
        self.wav_path = self._tmp("clip.wav")
        self.flag_path = self._tmp("stop.flag")
        self.err_path = self._tmp("recorder.err")
        err = open(self.err_path, "wb")
        try:
            self.proc = self._popen(
                [self._recorder_python(),
                 os.path.join(self.shell_dir, "ptt_recorder.py"),
                 "--out", self.wav_path,
                 "--stop-flag", self.flag_path,
                 "--max-seconds", str(PTT_MAX_SECONDS)],
                stdout=subprocess.DEVNULL, stderr=err)
        except Exception as e:
            err.close()
            self.proc = None
            return {"ok": False,
                    "error": "the shell could not start its "
                             "recorder: %s" % e}
        err.close()
        # A helper that cannot open the device dies at once;
        # give it a breath and read the verdict before the
        # page dresses the button as a live recording.
        deadline = time.time() + 0.6
        while time.time() < deadline:
            if self.proc.poll() is not None:
                break
            time.sleep(0.05)
        if self.proc.poll() is not None:
            code = self.proc.returncode
            self.proc = None
            detail = self._helper_error()
            if code == 6:
                # The recorder's Python lacks sounddevice:
                # the remedy is composed from the resolution
                # state, naming the detected condition
                # (v0.10.5e, #512).
                return {"ok": False,
                        "error": self._recorder_import_error(detail)}
            if code == 5:
                detail = detail or "the recorder found no input device"
            return {"ok": False,
                    "error": "the shell could not open a "
                             "microphone: %s" % (detail or
                                                  ("recorder exited %s" % code))}
        self.started_at = time.time()
        self.capped = False
        return {"ok": True, "recording": True}

    def stop(self):
        if self.proc is None and self.wav_path is None:
            return {"ok": False,
                    "error": "the shell is not recording — "
                             "there is nothing to stop."}
        proc, self.proc = self.proc, None
        capped = self.capped
        if proc is not None and proc.poll() is None:
            # Stop is a SIGNAL — a flag file the helper polls —
            # never a blocking call against its own capture.
            try:
                with open(self.flag_path, "w") as f:
                    f.write("stop")
            except Exception:
                pass
            deadline = time.time() + PTT_STOP_WATCHDOG
            while proc.poll() is None and time.time() < deadline:
                time.sleep(0.1)
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except Exception:
                    proc.kill()
        elif proc is not None:
            capped = capped or proc.returncode == 4
        seconds = round(time.time() - self.started_at, 2) \
            if self.started_at else 0.0
        wav = b""
        try:
            with open(self.wav_path, "rb") as f:
                wav = f.read()
        except Exception:
            wav = b""
        detail = self._helper_error()
        self._cleanup()
        self.started_at = 0.0
        if len(wav) <= 44:
            return {"ok": False,
                    "error": "the shell's recorder captured no "
                             "audio — the recording was empty."
                             + (" (%s)" % detail if detail else "")}
        try:
            j = self._poster(wav)
        except Exception as e:
            return {"ok": False,
                    "error": "the bridge didn't answer the "
                             "transcription: %s" % e}
        if not isinstance(j, dict):
            return {"ok": False,
                    "error": "the bridge answered the "
                             "transcription with something "
                             "unreadable."}
        out = dict(j)
        out.setdefault("seconds", seconds)
        out["bytes"] = len(wav)
        if capped:
            out["capped"] = True
        return out


# ----------------------------------------------------------------
# The backend (PyGObject) — loaded lazily so the decisions and
# the PTT machine above import (and bench) without a display.
# ----------------------------------------------------------------

class BackendUnavailable(Exception):
    pass


# The two backend pairs, in the shell's preference order:
# the newer stack where the seat carries it, the stack the
# Tauri shell linked where it does not. Each entry is
# (label, (Gtk namespace, version), (WebKit namespace,
# version), gtk4 flag). The 6.0 WebKit namespace is
# "WebKit" — gir1.2-webkit-6.0 ships WebKit-6.0.typelib.
# (Through v0.10.0e the loader required a "WebKitGtk"
# namespace that does not exist, so the GTK 4 backend
# could never load on any seat — #518.)
BACKEND_PAIRS = (
    ("GTK 4 / WebKit 6.0", ("Gtk", "4.0"), ("WebKit", "6.0"), True),
    ("GTK 3 / WebKit2 4.1", ("Gtk", "3.0"), ("WebKit2", "4.1"), False),
)

# The remedy the refusals name: python3-gi plus ONE
# complete pair. Installing a pair the installer names is
# a cure that cures — the v0.10.0e refusal prescribed the
# pairs while the loader's own bug made them unusable.
BACKEND_REMEDY = (
    "the runtime set is python3-gi plus one complete "
    "introspection pair (gir1.2-gtk-4.0 + gir1.2-webkit-6.0, "
    "or gir1.2-gtk-3.0 + gir1.2-webkit2-4.1); re-run the "
    "installer to install it")


def _typelib_versions(gi):
    # Which versions of the three namespaces the seat's GI
    # repository carries, read from the catalogue WITHOUT
    # requiring any of THEM: looking never pins a namespace
    # the choice needs, so the probe cannot poison the
    # choice that follows it. (GIRepository's own version
    # is required below — it is the reader, not a choice,
    # and pinning it touches nothing the pairs need.)
    # (The v0.10.0e loader required Gtk 4.0 first; when the
    # next require failed, the fallback's own Gtk 3.0
    # require died on the pin — "Namespace Gtk already
    # requires version 4.0" — and that mask is what the
    # refusal reported. #518.) Returns {} when the
    # catalogue itself is unreadable; the loader then
    # probes each pair in an isolated subprocess, where a
    # pin harms nothing.
    # GIRepository is versioned and imported through the
    # same machinery as every other namespace (v0.10.2e,
    # #523): the bare attribute access that stood here made
    # PyGObject print its PyGIWarning on the field seat —
    # "GIRepository was imported without specifying a
    # version first. Use gi.require_version('GIRepository',
    # '2.0') before import" — and the warning's own cure is
    # the one applied: require the version first, then the
    # submodule import. A seat whose catalogue carries only
    # GIRepository 1.0 refuses the 2.0 require; the import
    # below still works there (the namespace rides with
    # PyGObject itself), so the refusal is tolerated,
    # never fatal to the enumeration.
    try:
        gi.require_version("GIRepository", "2.0")
    except Exception:
        pass
    try:
        gir = importlib.import_module(
            "gi.repository.GIRepository")
        repo = gir.Repository.get_default()
    except Exception:
        return {}
    versions = {}
    for ns in ("Gtk", "WebKit", "WebKit2"):
        try:
            versions[ns] = list(repo.enumerate_versions(ns))
        except Exception:
            versions[ns] = []
    return versions


def _pair_complete(versions, pair):
    _label, (gns, gver), (wns, wver), _f = pair
    return (gver in versions.get(gns, [])
            and wver in versions.get(wns, []))


def _seat_report(versions):
    # The refusal's evidence: for each pair, complete, or
    # the exact typelibs this seat lacks — so the words
    # name the seat's real gaps, not a generic guess.
    parts = []
    for pair in BACKEND_PAIRS:
        label, (gns, gver), (wns, wver), _f = pair
        missing = ["%s %s" % (ns, ver)
                   for ns, ver in ((gns, gver), (wns, wver))
                   if ver not in versions.get(ns, [])]
        parts.append("%s: %s" % (
            label, "complete" if not missing
            else "missing " + ", ".join(missing)))
    return "; ".join(parts)


def _subprocess_probe(pair):
    # One pair, tried in a FRESH interpreter: require the
    # pair and import it there, where a namespace pin is
    # that process's own business and dies with it. The
    # fallback for seats whose GI catalogue cannot be
    # enumerated (older libgirepository), so the loader
    # never has to pin Gtk in THIS process to find out
    # whether a pair would load.
    _label, (gns, gver), (wns, wver), _f = pair
    code = (
        "import gi\n"
        "gi.require_version(%r, %r)\n"
        "gi.require_version(%r, %r)\n"
        "from gi.repository import Gtk, GLib, Gio\n"
        "import importlib\n"
        "importlib.import_module('gi.repository.%s')\n"
        % (gns, gver, wns, wver, wns))
    try:
        p = subprocess.run(
            [sys.executable, "-c", code],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=30)
        return p.returncode == 0
    except Exception:
        return False


def injected_frames_enum(webkit_ns):
    # The frames enum the UserScript constructor wants,
    # resolved by CAPABILITY, never by version guessing:
    # WebKitGTK renamed UserScriptInjectedFrames to
    # UserContentInjectedFrames — the 6.0 API was born
    # with the new name, and the 4.1 API took it too
    # (the 2.46 GIRs carry ONLY the new name on both
    # backends; older 4.1 typelibs carry only the old).
    # v0.10.2e read the old name unconditionally and
    # died on a 6.0 seat at first view construction
    # (#527). Try the current name first, then the
    # legacy one; a namespace carrying neither is a
    # backend this shell cannot drive — say so.
    for name in ("UserContentInjectedFrames",
                 "UserScriptInjectedFrames"):
        found = getattr(webkit_ns, name, None)
        if found is not None:
            return found
    raise AttributeError(
        "the WebKit namespace carries neither "
        "UserContentInjectedFrames nor "
        "UserScriptInjectedFrames — this shell cannot "
        "place her shim in the page")


def load_backend(gi=None, probe=None):
    # Choose the seat's backend WITHOUT poisoning the
    # choice: enumerate the typelib catalogue first (no
    # require_version, no pin), pick the first complete
    # pair in preference order, then require that pair
    # exactly once and import it. `gi` and `probe` are
    # injectable so the bench can drive the decisions with
    # a fake gi that models a seat's catalogue.
    if gi is None:
        try:
            import gi as _gi
            gi = _gi
        except Exception as e:
            raise BackendUnavailable(
                "PyGObject itself is not importable (%s) — "
                "neither backend pair can load; %s"
                % (e, BACKEND_REMEDY))
    versions = _typelib_versions(gi)
    chosen = None
    if versions:
        for pair in BACKEND_PAIRS:
            if _pair_complete(versions, pair):
                chosen = pair
                break
        if chosen is None:
            raise BackendUnavailable(
                "no complete GTK/WebKit backend on this "
                "seat (%s); %s"
                % (_seat_report(versions), BACKEND_REMEDY))
    else:
        probe = probe or _subprocess_probe
        for pair in BACKEND_PAIRS:
            if probe(pair):
                chosen = pair
                break
        if chosen is None:
            raise BackendUnavailable(
                "no GTK/WebKit backend pair loads on this "
                "seat (the typelib catalogue was unreadable "
                "and each pair was tried in its own "
                "interpreter); %s" % BACKEND_REMEDY)
    label, (gns, gver), (wns, wver), gtk4 = chosen
    try:
        gi.require_version(gns, gver)
        gi.require_version(wns, wver)
        # Each namespace is loaded by IMPORTING its
        # submodule (v0.10.2e, #523): importing the
        # gi.repository package does not load its
        # submodules, and a bare getattr on the package
        # does not resolve them on real PyGObject — the
        # v0.10.1e loader chose correctly (this very code
        # path) and then died on the getattr, "module
        # 'gi.repository' has no attribute 'Gtk'", on the
        # first seat that carried the pair it chose. The
        # submodule import is the road that loads them.
        Gtk = importlib.import_module("gi.repository.Gtk")
        WebKit = importlib.import_module(
            "gi.repository." + wns)
        GLib = importlib.import_module("gi.repository.GLib")
        Gio = importlib.import_module("gi.repository.Gio")
    except Exception as e:
        # The chosen pair — and the REAL failure, not a
        # fallback's mask: this is the only require this
        # process makes, so nothing here was pinned by an
        # earlier attempt.
        raise BackendUnavailable(
            "the %s backend was chosen for this seat but "
            "failed to load: %s; %s"
            % (label, e, BACKEND_REMEDY))
    return {"Gtk": Gtk, "WebKit": WebKit, "GLib": GLib,
            "Gio": Gio, "gtk4": gtk4}


SHIM_PATH = os.path.join(SHELL_DIR, "bridge_shim.js")


def load_shim():
    with open(SHIM_PATH, "r", encoding="utf-8") as f:
        return f.read()


class ApexShell:
    def __init__(self, be):
        self.be = be
        self.Gtk = be["Gtk"]
        self.WebKit = be["WebKit"]
        self.GLib = be["GLib"]
        self.app = self.Gtk.Application(application_id=APP_ID)
        self.app.connect("activate", self._on_activate)
        self.main_win = None
        self.docs_win = None
        self.gh_wins = {}
        self.ptt = ShellPtt()
        self.shim = load_shim()

    # -- webview plumbing ---------------------------------------
    def _run_js(self, view, script):
        # The two backends name this differently (audited
        # against the real 6.0 API for v0.10.1e): WebKit 6.0
        # replaced run_javascript with evaluate_javascript,
        # whose full signature is (script, length, world,
        # source-uri, cancellable, callback, user-data);
        # WebKit2 4.1 keeps run_javascript(script,
        # cancellable, callback). Branch on the backend the
        # loader chose — never guess across the two.
        if self.be["gtk4"]:
            for args in ((script, -1, None, None, None, None, None),
                         (script, -1, None, None, None, None)):
                try:
                    view.evaluate_javascript(*args)
                    return
                except Exception:
                    continue
            return
        try:
            view.run_javascript(script, None, None)
        except Exception:
            pass

    def _resolve(self, view, call_id, ok, value):
        payload = json.dumps(value) if not isinstance(value, str) \
            else json.dumps(value)
        self._run_js(view, "window.__apexShellResolve(%d, %s, %s);"
                     % (call_id, "true" if ok else "false", payload))

    def _make_view(self, url):
        WebKit = self.WebKit
        ucm = WebKit.UserContentManager()
        script = WebKit.UserScript(
            self.shim,
            injected_frames_enum(WebKit).TOP_FRAME,
            WebKit.UserScriptInjectionTime.START, None, None)
        ucm.add_script(script)
        ucm.register_script_message_handler("apexShell")
        view = WebKit.WebView(user_content_manager=ucm)
        settings = view.get_settings()
        for prop in ("enable-media-stream", "enable-webrtc"):
            try:
                settings.set_property(prop, True)
            except Exception:
                pass
        view.connect("permission-request", self._on_permission)
        view.connect("create", self._on_create)
        ucm.connect("script-message-received::apexShell",
                    lambda mgr, result, v=view:
                    self._on_message(v, result))
        try:
            # Downloads: 6.0 moved the download-started
            # signal off the web context onto the network
            # session (WebKit.NetworkSession, reached from
            # the view); 4.1 keeps it on the context.
            # Connect to whichever object the backend
            # actually offers — connecting the signal on
            # the 6.0 context raises, it does not degrade.
            if hasattr(view, "get_network_session"):
                view.get_network_session().connect(
                    "download-started", self._on_download)
            else:
                view.get_context().connect(
                    "download-started", self._on_download)
        except Exception:
            pass
        view.load_uri(url)
        return view

    def _on_permission(self, view, request):
        # The only page this webview ever loads is the
        # operator's own local dashboard, so its media
        # requests are allowed — the answer wry never gave.
        try:
            request.allow()
        except Exception:
            pass
        return True

    def _on_create(self, view, nav_action):
        # The new-window floor: http(s) goes to the operator's
        # browser and the in-shell window is denied; anything
        # else is denied outright.
        try:
            uri = nav_action.get_request().get_uri()
        except Exception:
            uri = None
        if uri and new_window_goes_to_browser(uri):
            try:
                open_in_os_browser(uri)
            except Exception:
                pass
        return None

    def _on_download(self, ctx, download):
        # A download the webview itself starts (one the page
        # did not route to the bridge): land it in Downloads
        # under its suggested name, and name a failure in the
        # page rather than letting it die quietly.
        home_dl = os.path.join(os.path.expanduser("~"), "Downloads")
        try:
            os.makedirs(home_dl, exist_ok=True)
        except Exception:
            home_dl = os.path.expanduser("~")

        def decide(dl, suggested):
            name = os.path.basename(suggested or "apex-download")
            dl.set_destination("file://" +
                               os.path.join(home_dl, name))
            return True

        def failed(dl, error):
            views = [self.main_win, self.docs_win]
            for w in views:
                if w is None:
                    continue
                try:
                    self._run_js(
                        w.get_child() if self.be["gtk4"] else
                        w.get_children()[0],
                        "if (window.naviToast) naviToast(%s);"
                        % json.dumps(
                            "That download could not be saved: %s"
                            % error))
                except Exception:
                    pass

        try:
            download.connect("decide-destination", decide)
        except Exception:
            pass
        try:
            download.connect("failed", failed)
        except Exception:
            pass

    # -- the invoke door -----------------------------------------
    def _on_message(self, view, result):
        try:
            # The script-message-received signal hands the
            # handler a different shape per backend (audited
            # for v0.10.1e): WebKit2 4.1 wraps the value in a
            # JavascriptResult (get_js_value()); WebKit 6.0
            # passes the JSC value itself, which has no
            # get_js_value(). Take either shape.
            value = result.get_js_value() \
                if hasattr(result, "get_js_value") else result
            raw = value.to_string()
            msg = json.loads(raw)
            call_id = int(msg["id"])
            cmd = str(msg["cmd"])
            args = msg.get("args") or {}
        except Exception:
            return
        self._dispatch(view, call_id, cmd, args)

    def _dispatch(self, view, call_id, cmd, args):
        # The command set is closed — the same narrow five the
        # Tauri shell kept, plus the shell's two PTT acts. An
        # unknown command is refused BY NAME.
        try:
            if cmd == "open_docs_window":
                self._open_docs()
                self._resolve(view, call_id, True, None)
            elif cmd == "close_docs_window":
                self._close_docs()
                self._resolve(view, call_id, True, None)
            elif cmd == "docs_window_open":
                self._resolve(view, call_id, True,
                              self.docs_win is not None)
            elif cmd == "open_github_window":
                label, url, title = github_window_target(
                    args.get("page", ""))
                self._open_github(label, url, title)
                self._resolve(view, call_id, True, None)
            elif cmd == "open_external_url":
                url = str(args.get("url", ""))
                if not new_window_goes_to_browser(url):
                    raise ValueError(
                        "only http(s) links open externally")
                open_in_os_browser(url)
                self._resolve(view, call_id, True, None)
            elif cmd == "shell_ptt_start":
                self._resolve(view, call_id, True, self.ptt.start())
            elif cmd == "shell_ptt_stop":
                # The finalize can wait on the watchdog and the
                # transcription; resolve from a worker thread so
                # the window never freezes behind it.
                def work():
                    j = self.ptt.stop()
                    self.GLib.idle_add(
                        lambda: (self._resolve(view, call_id, True, j),
                                 False)[1])
                threading.Thread(target=work, daemon=True).start()
            else:
                self._resolve(view, call_id, False,
                              "unknown shell command: %s" % cmd)
        except Exception as e:
            self._resolve(view, call_id, False, str(e))

    # -- windows ---------------------------------------------------
    def _window(self, title, w, h, min_w=560, min_h=480):
        Gtk = self.Gtk
        win = Gtk.Window(title=title)
        win.set_default_size(w, h)
        try:
            win.set_size_request(min_w, min_h)
        except Exception:
            pass
        return win

    def _add(self, win, child):
        if self.be["gtk4"]:
            win.set_child(child)
        else:
            win.add(child)

    def _present(self, win):
        try:
            win.present()
        except Exception:
            pass
        try:
            win.show_all()
        except Exception:
            pass

    def _open_docs(self):
        if self.docs_win is not None:
            self._present(self.docs_win)
            return
        win = self._window("Apex — Documentation", 900, 1020)
        view = self._make_view(DOCS_URL)
        self._add(win, view)
        win.connect("destroy", lambda *a: setattr(
            self, "docs_win", None))
        self.docs_win = win
        self._present(win)

    def _close_docs(self):
        if self.docs_win is not None:
            try:
                self.docs_win.destroy()
            except Exception:
                pass
            self.docs_win = None

    def _open_github(self, label, url, title):
        if label in self.gh_wins and self.gh_wins[label] is not None:
            self._present(self.gh_wins[label])
            return
        win = self._window(title, 1080, 900)
        view = self._make_view(url)
        self._add(win, view)
        win.connect("destroy", lambda *a: self.gh_wins.__setitem__(
            label, None))
        self.gh_wins[label] = win
        self._present(win)

    # -- app -------------------------------------------------------
    def _on_activate(self, app):
        if self.main_win is not None:
            self._present(self.main_win)
            return
        Gtk = self.Gtk
        win = Gtk.ApplicationWindow(application=app, title="Apex")
        win.set_default_size(1280, 860)
        try:
            win.set_size_request(880, 580)
        except Exception:
            pass
        icon = os.path.join(SHELL_DIR, "icons", "icon.png")
        if os.path.isfile(icon):
            try:
                win.set_icon_from_file(icon)
            except Exception:
                pass
        view = self._make_view(DASHBOARD_URL)
        self._add(win, view)
        win.connect("destroy", lambda *a: setattr(
            self, "main_win", None))
        self.main_win = win
        self._present(win)

    def run(self, argv):
        return self.app.run(argv)


def main(argv=None):
    argv = list(sys.argv if argv is None else argv)
    if "--verify" in argv:
        # The installer's probe: the backend imports and the
        # shim reads — her window can open on this seat.
        try:
            be = load_backend()
        except BackendUnavailable as e:
            print("apex-shell verify: her window cannot open "
                  "on this seat: %s" % e)
            return 3
        try:
            load_shim()
        except Exception as e:
            print("apex-shell verify: bridge_shim.js unreadable: %s"
                  % e)
            return 3
        print("apex-shell verify: OK (backend: %s)"
              % ("GTK 4 / WebKit 6.0" if be["gtk4"]
                 else "GTK 3 / WebKit2 4.1"))
        return 0
    wait_for_bridge()
    try:
        be = load_backend()
    except BackendUnavailable as e:
        sys.stderr.write(
            "Apex: her window cannot open — %s. The "
            "dashboard is in your browser meanwhile: "
            "http://localhost:8675\n" % e)
        return 3
    shell = ApexShell(be)
    return shell.run(argv)


if __name__ == "__main__":
    sys.exit(main())
