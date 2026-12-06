#!/usr/bin/env python3
"""Bench for v0.10.0e Item 1 — the Python shell (shell/
apex_shell.py + shell/bridge_shim.js + shell/ptt_recorder.py),
which replaces the Tauri shell this bench's predecessor
(shell_acl_bench.py) benched through v0.9.6e.

The shell is Python, so the bench drives the REAL module —
no extraction, no harness crate:

  P. The pure decisions, imported directly:
     new_window_goes_to_browser over the scheme table;
     github_window_target over the fixed map (roadmap,
     discussions, digits-only issues) with refusals named.

  D. The invoke door: ApexShell._dispatch driven on an
     instance whose window acts are recorders — the docs
     round trip, the GitHub target refusal by name, the
     external-open scheme refusal, an unknown command
     refused BY NAME, and the two PTT acts riding the
     shell's own ptt object.

  S. ShellPtt — the shell holds the mic: driven with a fake
     recorder process and a fake transcription poster. The
     happy path (stop is a flag file; the WAV the helper
     wrote is what the poster receives; the transcript
     answers in /api/voice/stt's shape), the double-start
     refusal, the stop-with-none refusal, the device-open
     refusal carrying the helper's own last words, the
     empty-capture refusal, the 120-second cap flag, and
     the transcription door not answering — named.

  J. bridge_shim.js under Node: the invoke/resolve/reject
     contract the page rides — a resolve lands the value,
     a reject carries the shell's string verbatim, and
     __APEX_SHELL__ advertises the Python shell + its mic.

  T. The stamp contract: start.sh's and install.sh's
     shell_sources_hash file lists are identical and cover
     the three Python sources; the hash computes over the
     candidate sources, and one flipped byte changes it.
     T6 (v0.10.2e, #522) pins the three implementations
     of the one hash — install.sh's, start.sh's, and the
     apply helper's — to the same digest over one
     fixture tree, judged by the helper's own
     _shell_window_state.

  U. (v0.10.2e, #522) The updater-applied install, run
     WHOLE: a package whose shell is stubbed (a seat
     whose runtime loads) is installed over an existing
     seat by the REAL install.sh invoked exactly as the
     apply path invokes it — --startup boot (which
     implies the headless determination), a detached
     environment, --no-relaunch the one bench seam (the
     apply path relaunches a bridge it stopped; the
     stamp is written long before that step) — and the
     seat must come out stamped by the install run
     itself, never by a hand-written stamp, after which
     start.sh run whole must LAUNCH the shell, not
     refuse its own tree as STALE. Through v0.10.1e
     this shape failed exactly as the field seat did:
     the headless determination skipped the
     verify-and-stamp, no stamp landed, and start.sh
     spoke the STALE refusal (build evidence).

  B. (v0.10.1e, #518; v0.10.2e, #523) load_backend's
     decision, driven with a fake gi that models a
     seat's typelib catalogue, real gi's pinning, AND
     real PyGObject import semantics — a namespace is
     not an attribute of gi.repository until its
     submodule is imported, and the submodule import is
     what loads it: (a) no Gtk 4.0 typelib → the GTK 3
     pair; (b) Gtk 4.0 + the WebKit 6.0 typelib → the
     GTK 4 pair via the "WebKit" namespace (never
     "WebKitGtk"); (c) Gtk 4.0 present, WebKit 6.0
     absent — Alex's seat — → the GTK 3 pair with no
     pin ever placed on Gtk 4.0; (d) neither pair
     complete → BackendUnavailable naming the seat's
     real gaps; (e) a chosen pair that still fails to
     load → the refusal carries the REAL first failure;
     (f) (#523) the chosen pair arrives by submodule
     import — the v0.10.1e loader, which chose and then
     getattr'd, benches RED against this fake with the
     field seat's own words.

  R. (v0.10.1e, #518) start.sh's window step, run whole
     against a fake seat (a stub shell whose --verify
     verdict the bench controls, a stub bridge already
     answering — adopted, as on the field seat): a verify
     refusal lands the shell's own words on the terminal
     and the browser fallback is attempted, with no
     launch; a verify OK launches the shell.

HONEST LEVEL: this sandbox has no PyGObject (import gi
fails) and no display, so the GTK window itself is not
opened here — load_backend's failure is itself asserted
as the named BackendUnavailable the installer's --verify
probe reports. What is proven: every decision the shell
makes, the whole invoke door, the PTT state machine at
its seams, the shim's contract, the stamp contract, the
backend choice on the #518 seats, the launcher's
speaking window step, and the updater-applied install
stamping the tree it installs. The live window — opens on
Wayland, pop-out clicked, a real microphone
transcribed — is Alex's field proof on the pulled
build, named as owed in the release kit, never claimed
here.

Usage: python3 tests/pyshell_bench.py [tree dir]
Exit 0 = all pass; 1 = a failure (named).
"""
import hashlib, importlib.util, json, os, re, shutil, subprocess, sys, tempfile, time

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_shell(tree):
    path = os.path.join(tree, "shell", "apex_shell.py")
    spec = importlib.util.spec_from_file_location("apex_shell_bench", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

def main():
    tree = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    tree = os.path.abspath(tree)
    scratch = tempfile.mkdtemp(prefix="pyshellbench-")
    print("tree: %s\nscratch: %s" % (tree, scratch))
    mod = load_shell(tree)

    print("P: the pure decisions — the shipped functions, imported")
    yes = ["http://localhost:8675/#popdocs", "https://github.com/AlexKollar/Apex", "https://example.com/a?b=c#d"]
    no = ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,<b>x</b>", "blob:http://localhost:8675/9f2c", "about:blank", "tauri://localhost/", "mailto:someone@example.com", "", None]
    check("P1: http/https go to the browser; every other scheme is denied",
          all(mod.new_window_goes_to_browser(u) for u in yes) and not any(mod.new_window_goes_to_browser(u) for u in no))
    check("P2: the GitHub map — roadmap", mod.github_window_target("roadmap") == ("roadmap", "https://github.com/users/AlexKollar/projects/9", "Apex — Roadmap"))
    check("P3: the GitHub map — discussions", mod.github_window_target("discussions") == ("discussions", "https://github.com/AlexKollar/Apex/discussions", "Apex — Discussions"))
    check("P4: the GitHub map — a digits-only issue", mod.github_window_target("issue:514") == ("issue-514", "https://github.com/AlexKollar/Apex/issues/514", "Apex — Issue #514"))
    try:
        mod.github_window_target("issue:12x"); r = ""
    except ValueError as e:
        r = str(e)
    check("P5: a non-digit issue number is refused BY NAME", r == "bad issue number: issue:12x", r)
    try:
        mod.github_window_target("wiki"); r = ""
    except ValueError as e:
        r = str(e)
    check("P6: an unknown GitHub page is refused BY NAME", r == "unknown GitHub page: wiki", r)
    try:
        import gi  # noqa: F401
        gi_here = True
    except Exception:
        gi_here = False
    if not gi_here:
        try:
            mod.load_backend(); be = "loaded?!"
        except mod.BackendUnavailable as e:
            be = "BackendUnavailable: %s" % str(e)[:60]
        check("P7: with no PyGObject on the seat, the backend failure is NAMED (the --verify probe's verdict)", be.startswith("BackendUnavailable"), be)
    else:
        check("P7: (seat carries PyGObject — backend load not benchable as a failure here)", True, "skipped by environment")

    print("B: load_backend — the decision, driven with a fake gi (the #518 seats; the fake models real import semantics, #523)")
    import types as _types

    # The fake gi models REAL PyGObject import semantics
    # (v0.10.2e, #523 — the lesson the v0.10.1e bench's
    # fake missed): GIRepository is the repository
    # machinery itself and rides loaded with the gi
    # package, but the typelib namespaces (Gtk, the
    # WebKit pair, GLib, Gio) are NOT attributes of the
    # gi.repository package until their submodule is
    # imported — a bare getattr raises AttributeError
    # ("module 'gi.repository' has no attribute 'Gtk'",
    # the field seat's verbatim failure), and
    # importlib.import_module("gi.repository.<ns>") is
    # the road that loads one (setting it on the package,
    # as a real import does). The v0.10.1e fake resolved
    # getattr happily, so its B section passed a loader
    # whose load step no real seat could execute; this
    # fake benches that loader RED, below and in the
    # build evidence.
    FAKE_SUBMODULES = ("Gtk", "WebKit", "WebKit2", "GLib", "Gio")

    def make_fake_gi(catalogue, fail_require=()):
        # catalogue: {namespace: [versions]} — the seat's
        # typelib catalogue, as GIRepository enumerates it.
        # The fake models real gi's pinning exactly:
        # require_version raises for an absent version and
        # for a version contradicting an earlier pin.
        calls = {"require": [], "imported": []}
        loaded = {}
        repo_mod = _types.ModuleType("gi.repository")

        class _Repo:
            def enumerate_versions(self, ns):
                return list(catalogue.get(ns, []))

        class _GIRepository:
            class Repository:
                @staticmethod
                def get_default():
                    return _Repo()

        gir_mod = _types.ModuleType("gi.repository.GIRepository")
        gir_mod.Repository = _GIRepository.Repository
        gir_mod.__bench_ns__ = "GIRepository"
        loaded["GIRepository"] = gir_mod
        repo_mod.GIRepository = _GIRepository
        pins = {}

        def load_submodule(ns):
            m = loaded.get(ns)
            if m is None:
                m = _types.ModuleType("gi.repository." + ns)
                m.__bench_ns__ = ns
                loaded[ns] = m
                sys.modules["gi.repository." + ns] = m
                setattr(repo_mod, ns, m)
            calls["imported"].append(ns)
            return m

        def repo_getattr(name):
            if name in FAKE_SUBMODULES:
                if name in loaded:
                    return loaded[name]
                raise AttributeError(
                    "module 'gi.repository' has no attribute %r" % name)
            raise AttributeError(name)

        repo_mod.__getattr__ = repo_getattr
        gi_mod = _types.ModuleType("gi")
        gi_mod.repository = repo_mod

        def require_version(ns, ver):
            calls["require"].append((ns, ver))
            if (ns, ver) in fail_require:
                raise RuntimeError("bench: the %s %s typelib is corrupt" % (ns, ver))
            if ns in pins and pins[ns] != ver:
                raise ValueError("Namespace %s already requires version %s" % (ns, pins[ns]))
            if ver not in catalogue.get(ns, []):
                raise ValueError("Namespace %s not available for version %s" % (ns, ver))
            pins[ns] = ver

        gi_mod.require_version = require_version
        return gi_mod, repo_mod, calls, load_submodule

    def with_fake_gi(catalogue, fn, fail_require=()):
        gi_mod, repo_mod, calls, load_sub = make_fake_gi(catalogue, fail_require)
        saved = {k: sys.modules.get(k) for k in ("gi", "gi.repository")}
        sys.modules["gi"] = gi_mod
        sys.modules["gi.repository"] = repo_mod
        real_import_module = importlib.import_module

        def fake_import_module(name, package=None):
            # The bench's import machinery for the fake
            # package only. gi.repository.<ns> loads the
            # submodule; a typelib namespace the seat's
            # catalogue does not carry cannot be imported.
            # GIRepository, GLib and Gio ride with
            # PyGObject itself — import gi working at all
            # means they are present.
            if package is None and name == "gi.repository":
                return repo_mod
            if package is None and name.startswith("gi.repository."):
                ns = name[len("gi.repository."):]
                if ns == "GIRepository" or ns in ("GLib", "Gio"):
                    return load_sub(ns)
                if ns in FAKE_SUBMODULES and ns in catalogue:
                    return load_sub(ns)
                raise ImportError(
                    "cannot import name %r from 'gi.repository' "
                    "(bench: the seat carries no such typelib)" % ns)
            return real_import_module(name, package)

        importlib.import_module = fake_import_module
        try:
            return fn(gi_mod), calls
        finally:
            importlib.import_module = real_import_module
            for k, v in saved.items():
                if v is None:
                    sys.modules.pop(k, None)
                else:
                    sys.modules[k] = v
            for key in [k for k in sys.modules
                        if k.startswith("gi.repository.")]:
                sys.modules.pop(key, None)

    be, calls = with_fake_gi({"Gtk": ["3.0"], "WebKit2": ["4.1"], "GIRepository": ["2.0"]},
                             lambda g: mod.load_backend(gi=g))
    check("B1 (a): no Gtk 4.0 typelib on the seat → the GTK 3 pair is chosen",
          be["gtk4"] is False and calls["require"] == [("GIRepository", "2.0"), ("Gtk", "3.0"), ("WebKit2", "4.1")], str(calls["require"]))
    be, calls = with_fake_gi({"Gtk": ["4.0", "3.0"], "WebKit": ["6.0"], "WebKit2": ["4.1"], "GIRepository": ["2.0"]},
                             lambda g: mod.load_backend(gi=g))
    check("B2 (b): Gtk 4.0 + the WebKit 6.0 typelib → the GTK 4 pair, required via the WebKit namespace",
          be["gtk4"] is True and calls["require"] == [("GIRepository", "2.0"), ("Gtk", "4.0"), ("WebKit", "6.0")]
          and "WebKit" in calls["imported"] and "WebKitGtk" not in calls["imported"], str(calls))
    be, calls = with_fake_gi({"Gtk": ["4.0", "3.0"], "WebKit2": ["4.1"], "GIRepository": ["2.0"]},
                             lambda g: mod.load_backend(gi=g))
    check("B3 (c): Gtk 4.0 present, WebKit 6.0 absent (Alex's seat) → the GTK 3 pair, no pin ever placed on Gtk 4.0",
          be["gtk4"] is False and ("Gtk", "4.0") not in calls["require"]
          and calls["require"] == [("GIRepository", "2.0"), ("Gtk", "3.0"), ("WebKit2", "4.1")], str(calls["require"]))

    def _both_incomplete(g):
        try:
            mod.load_backend(gi=g)
            return ""
        except mod.BackendUnavailable as e:
            return str(e)

    msg, calls = with_fake_gi({"Gtk": ["4.0"], "GIRepository": ["2.0"]}, _both_incomplete)
    check("B4 (d): neither pair complete → BackendUnavailable naming the seat's real gaps, no pin mask",
          "missing WebKit 6.0" in msg and "missing Gtk 3.0, WebKit2 4.1" in msg
          and "already requires" not in msg, msg[:150])

    def _chosen_fails(g):
        try:
            mod.load_backend(gi=g)
            return ""
        except mod.BackendUnavailable as e:
            return str(e)

    msg, calls = with_fake_gi({"Gtk": ["4.0"], "WebKit": ["6.0"], "GIRepository": ["2.0"]}, _chosen_fails,
                              fail_require=(("WebKit", "6.0"),))
    check("B5 (e): the chosen pair fails to load → the refusal carries the REAL first failure",
          "GTK 4 / WebKit 6.0" in msg and "bench: the WebKit 6.0 typelib is corrupt" in msg, msg[:150])

    be, calls = with_fake_gi({"Gtk": ["4.0", "3.0"], "WebKit": ["6.0"], "WebKit2": ["4.1"], "GIRepository": ["2.0"]},
                             lambda g: mod.load_backend(gi=g))
    check("B6 (#523): the chosen pair is loaded by SUBMODULE IMPORT — the namespaces arrive via import_module, never a bare getattr",
          be["gtk4"] is True and "Gtk" in calls["imported"] and "WebKit" in calls["imported"]
          and getattr(be["Gtk"], "__bench_ns__", "") == "Gtk"
          and getattr(be["WebKit"], "__bench_ns__", "") == "WebKit", str(calls["imported"]))

    print("D: the invoke door — _dispatch over recorder windows")
    shell = object.__new__(mod.ApexShell)
    shell.be = {"gtk4": False}
    resolved = []
    shell._resolve = lambda view, cid, ok, value: resolved.append((cid, ok, value))
    class FakeGLib:
        @staticmethod
        def idle_add(fn):
            fn(); return 0
    shell.GLib = FakeGLib
    shell.docs_win = None
    opened = {"docs": 0, "gh": []}
    def open_docs():
        opened["docs"] += 1
        shell.docs_win = object()
    def close_docs():
        shell.docs_win = None
    shell._open_docs = open_docs
    shell._close_docs = close_docs
    shell._open_github = lambda label, url, title: opened["gh"].append((label, url, title))
    browser = []
    real_browser = mod.open_in_os_browser
    mod.open_in_os_browser = lambda url: browser.append(url) or True
    class FakePtt:
        def start(self): return {"ok": True, "recording": True}
        def stop(self): return {"ok": True, "text": "bench transcript", "seconds": 1.0, "bytes": 100}
    shell.ptt = FakePtt()
    try:
        shell._dispatch(None, 1, "open_docs_window", {})
        check("D1: open_docs_window resolves ok and opens", resolved[-1] == (1, True, None) and opened["docs"] == 1, str(resolved[-1]))
        shell._dispatch(None, 2, "docs_window_open", {})
        check("D2: docs_window_open answers True while open", resolved[-1] == (2, True, True), str(resolved[-1]))
        shell._dispatch(None, 3, "close_docs_window", {})
        shell._dispatch(None, 4, "docs_window_open", {})
        check("D3: after docking, docs_window_open answers False", resolved[-1] == (4, True, False), str(resolved[-1]))
        shell._dispatch(None, 5, "open_github_window", {"page": "roadmap"})
        check("D4: the roadmap window opens at the shell's fixed address", resolved[-1] == (5, True, None) and opened["gh"] == [("roadmap", "https://github.com/users/AlexKollar/projects/9", "Apex — Roadmap")], str(opened["gh"]))
        shell._dispatch(None, 6, "open_github_window", {"page": "issue:abc"})
        check("D5: a bad issue page is refused BY NAME over the door", resolved[-1][1] is False and resolved[-1][2] == "bad issue number: issue:abc", str(resolved[-1]))
        shell._dispatch(None, 7, "open_external_url", {"url": "file:///etc/passwd"})
        check("D6: a file: external open is refused BY NAME", resolved[-1][1] is False and "only http(s)" in str(resolved[-1][2]), str(resolved[-1]))
        shell._dispatch(None, 8, "open_external_url", {"url": "https://example.com/x"})
        check("D7: an https external open goes to the OS browser", resolved[-1] == (8, True, None) and browser == ["https://example.com/x"], str(browser))
        shell._dispatch(None, 9, "shell_ptt_start", {})
        check("D8: shell_ptt_start resolves with the ptt verdict", resolved[-1] == (9, True, {"ok": True, "recording": True}), str(resolved[-1]))
        shell._dispatch(None, 10, "shell_ptt_stop", {})
        deadline = time.time() + 5
        while time.time() < deadline and not any(r[0] == 10 for r in resolved):
            time.sleep(0.05)
        stop_hit = [r for r in resolved if r[0] == 10]
        check("D9: shell_ptt_stop resolves from its worker with the transcript", bool(stop_hit) and stop_hit[0][1] is True and stop_hit[0][2].get("text") == "bench transcript", str(stop_hit))
        shell._dispatch(None, 11, "defenestrate", {})
        check("D10: an unknown command is refused BY NAME", resolved[-1] == (11, False, "unknown shell command: defenestrate"), str(resolved[-1]))

        class FakeView:
            def __init__(self): self.calls = []
            def evaluate_javascript(self, *a): self.calls.append(("eval", a))
            def run_javascript(self, *a): self.calls.append(("run", a))

        shell.be = {"gtk4": True}
        fv = FakeView()
        shell._run_js(fv, "1+1")
        check("D11: on the GTK 4 backend, _run_js speaks evaluate_javascript (the WebKit 6.0 name)",
              fv.calls and fv.calls[0][0] == "eval" and fv.calls[0][1][0] == "1+1", str(fv.calls))
        shell.be = {"gtk4": False}
        fv2 = FakeView()
        shell._run_js(fv2, "2+2")
        check("D12: on the GTK 3 backend, _run_js speaks run_javascript (the WebKit2 4.1 name)",
              fv2.calls == [("run", ("2+2", None, None))], str(fv2.calls))

        class BareValue:
            # The WebKit 6.0 script-message shape: the JSC
            # value itself, no get_js_value() wrapper.
            def to_string(self): return '{"id": 42, "cmd": "docs_window_open", "args": {}}'

        before = len(resolved)
        shell._on_message(None, BareValue())
        check("D13: a bare JSC value (the WebKit 6.0 message shape) is read directly",
              any(r[0] == 42 and r[1] is True for r in resolved[before:]), str(resolved[before:]))
    finally:
        mod.open_in_os_browser = real_browser

    print("S: ShellPtt — the shell holds the mic (fake process, fake poster)")
    class FakeProc:
        def __init__(self, mode, wav_path, flag_path):
            self.mode = mode; self.returncode = None; self.released = False
            self.wav_path = wav_path; self.flag_path = flag_path
            if mode == "happy":
                with open(wav_path, "wb") as f: f.write(b"RIFF" + b"\x01" * 400)
            elif mode == "empty":
                with open(wav_path, "wb") as f: f.write(b"\x00" * 44)
            elif mode == "capped":
                with open(wav_path, "wb") as f: f.write(b"RIFF" + b"\x02" * 300)
        def poll(self):
            if self.returncode is not None: return self.returncode
            if self.mode == "capped" and self.released:
                self.returncode = 4; return 4
            if os.path.exists(self.flag_path):
                self.returncode = 0; return 0
            return None
        def terminate(self): self.returncode = -15
        def kill(self): self.returncode = -9
        def wait(self, timeout=None): return self.returncode

    def make_ptt(mode, poster):
        procs = []
        def popen(argv, stdout=None, stderr=None):
            out = argv[argv.index("--out") + 1]
            flag = argv[argv.index("--stop-flag") + 1]
            if mode == "device":
                p = FakeProc("happy", out, flag)
                p.returncode = 3
                if stderr is not None:
                    stderr.write(b"the microphone could not be opened: no input device (bench)\n")
                    stderr.flush()
                procs.append(p); return p
            p = FakeProc(mode, out, flag)
            procs.append(p); return p
        ptt = mod.ShellPtt(shell_dir=os.path.join(tree, "shell"),
                           install_dir=tree, popen=popen, poster=poster,
                           tmpdir=tempfile.mkdtemp(prefix="ptt-bench-"))
        return ptt, procs

    posted = []
    ptt, procs = make_ptt("happy", lambda wav: posted.append(wav) or {"ok": True, "text": "the shell heard me"})
    r = ptt.start()
    check("S1: start answers recording", r.get("ok") is True and r.get("recording") is True, str(r))
    r2 = ptt.start()
    check("S2: a second start is refused BY NAME", r2.get("ok") is False and "already recording" in r2.get("error", ""), str(r2))
    wav_path = ptt.wav_path
    r3 = ptt.stop()
    check("S3: stop delivers the transcript in the stt shape", r3.get("ok") is True and r3.get("text") == "the shell heard me", str(r3))
    check("S4: the poster received exactly the recorded WAV", len(posted) == 1 and posted[0][:4] == b"RIFF" and r3.get("bytes") == len(posted[0]), "bytes=%s" % r3.get("bytes"))
    check("S5: the recording is transient — its files are gone after the stop", wav_path is not None and not os.path.exists(wav_path))

    ptt, _ = make_ptt("happy", lambda wav: {"ok": True, "text": "x"})
    r = ptt.stop()
    check("S6: a stop with nothing recording is refused BY NAME", r.get("ok") is False and "not recording" in r.get("error", ""), str(r))

    ptt, _ = make_ptt("device", lambda wav: {"ok": True, "text": "x"})
    r = ptt.start()
    check("S7: a device that will not open refuses the START, with the helper's own words",
          r.get("ok") is False and "could not open a microphone" in r.get("error", "") and "no input device (bench)" in r.get("error", ""), str(r))

    ptt, _ = make_ptt("empty", lambda wav: {"ok": True, "text": "x"})
    ptt.start(); r = ptt.stop()
    check("S8: an empty capture is refused BY NAME at the stop", r.get("ok") is False and "captured no audio" in r.get("error", ""), str(r))

    ptt, procs = make_ptt("capped", lambda wav: {"ok": True, "text": "capped words"})
    ptt.start(); procs[0].released = True; r = ptt.stop()
    check("S9: a self-capped recording transcribes what it has, flagged capped", r.get("ok") is True and r.get("capped") is True and r.get("text") == "capped words", str(r))

    def bad_poster(wav): raise RuntimeError("connection refused (bench)")
    ptt, _ = make_ptt("happy", bad_poster)
    ptt.start(); r = ptt.stop()
    check("S10: a transcription door that does not answer is named", r.get("ok") is False and "didn't answer the transcription" in r.get("error", ""), str(r))

    print("J: bridge_shim.js — the invoke contract under Node")
    shim = open(os.path.join(tree, "shell", "bridge_shim.js"), encoding="utf-8").read()
    driver = r"""
const vm = require("vm");
const sent = [];
const sandbox = { console };
sandbox.window = sandbox;
sandbox.webkit = { messageHandlers: { apexShell: { postMessage: (m) => sent.push(JSON.parse(m)) } } };
vm.createContext(sandbox);
vm.runInContext(SHIM_SRC, sandbox);
const out = {};
out.flags = sandbox.__APEX_SHELL__;
const p1 = sandbox.__TAURI__.core.invoke("open_docs_window", {});
out.msg = sent[0];
sandbox.__apexShellResolve(sent[0].id, true, null);
out.resolved = awaitOrNull(p1);
const p2 = sandbox.__TAURI__.core.invoke("shell_ptt_start", {});
out.msg2 = sent[1];
sandbox.__apexShellResolve(sent[1].id, false, "the shell could not open a microphone: bench words");
out.rejected = awaitOrNull(p2);
function awaitOrNull(p) { return p.then(v => ({ ok: true, v }), e => ({ ok: false, e: String(e) })); }
Promise.all([out.resolved, out.rejected]).then(([a, b]) => {
  out.resolved = a; out.rejected = b;
  console.log(JSON.stringify(out));
});
"""
    driver = driver.replace("SHIM_SRC", json.dumps(shim))
    jpath = os.path.join(scratch, "shim_driver.js")
    with open(jpath, "w") as f:
        f.write(driver)
    p = subprocess.run(["node", jpath], capture_output=True, text=True, timeout=60)
    try:
        j = json.loads(p.stdout.strip().splitlines()[-1])
    except Exception:
        j = {}
    check("J1: the shim advertises the Python shell and its mic", j.get("flags") == {"python": True, "ptt": True, "shell": "0.10.2"}, json.dumps(j.get("flags")))
    check("J2: an invoke posts {id, cmd, args} to the shell's handler", (j.get("msg") or {}).get("cmd") == "open_docs_window" and isinstance((j.get("msg") or {}).get("id"), int), json.dumps(j.get("msg")))
    check("J3: a resolve lands the value on the promise", (j.get("resolved") or {}).get("ok") is True, json.dumps(j.get("resolved")))
    check("J4: a reject carries the shell's STRING verbatim (the page names strings)", (j.get("rejected") or {}).get("ok") is False and (j.get("rejected") or {}).get("e") == "the shell could not open a microphone: bench words", json.dumps(j.get("rejected")))

    print("T: the stamp contract — the Python sources are inside the verified hash")
    def files_list(script):
        txt = open(os.path.join(tree, script)).read()
        m = re.search(r'local files="([^"]+)"', txt)
        return m.group(1).split() if m else None
    start_files = files_list("start.sh")
    inst_files = files_list("install.sh")
    check("T1: start.sh and install.sh hash the same shell file list",
          start_files is not None and start_files == inst_files, "%s vs %s" % (start_files, inst_files))
    check("T2: the list covers the three Python shell sources",
          start_files is not None and all(f in start_files for f in ("apex_shell.py", "bridge_shim.js", "ptt_recorder.py")), str(start_files))
    check("T3: no Rust shell file remains in the list", start_files is not None and not any(f in start_files for f in ("Cargo.toml", "build.rs", "src/main.rs", "tauri.conf.json")), str(start_files))
    def shell_hash(shell_dir, files):
        lines = ""
        for rel in files:
            full = os.path.join(shell_dir, rel)
            if not os.path.isfile(full):
                return ""
            lines += "%s  %s\n" % (hashlib.sha256(open(full, "rb").read()).hexdigest(), rel)
        return hashlib.sha256(lines.encode()).hexdigest()
    shell_dir = os.path.join(tree, "shell")
    files = list(start_files or [])
    if os.path.isfile(os.path.join(shell_dir, "icons", "icon.png")) and "icons/icon.png" not in files:
        files.append("icons/icon.png")
    h1 = shell_hash(shell_dir, files)
    check("T4: the stamp hash computes over the candidate shell sources", bool(h1), h1[:16])
    copy_dir = os.path.join(scratch, "shell-copy")
    shutil.copytree(shell_dir, copy_dir)
    cpath = os.path.join(copy_dir, "apex_shell.py")
    raw = open(cpath, "rb").read().replace(b"PTT_MAX_SECONDS = 120", b"PTT_MAX_SECONDS = 121", 1)
    open(cpath, "wb").write(raw)
    h2 = shell_hash(copy_dir, files)
    check("T5: one byte changed in apex_shell.py changes the stamp (the contract bites)", bool(h2) and h2 != h1, "%s vs %s" % (h1[:12], h2[:12]))

    # T6 (#522): the one hash has THREE implementations —
    # install.sh's shell_sources_hash, start.sh's, and the
    # apply helper's Python replication inside
    # _shell_window_state. Pin all three to the same digest
    # over one fixture tree, so the implementations cannot
    # drift apart unnoticed: the two bash functions are
    # extracted from the shipped files BY NAME and run, and
    # the helper is imported and asked to judge a fixture
    # seat stamped with the installer's digest.
    fix = os.path.join(scratch, "hash-fixture")
    fix_shell = os.path.join(fix, "shell")
    os.makedirs(os.path.join(fix_shell, "icons"))
    for name, body in (("apex_shell.py", "fixture shell\n"),
                       ("bridge_shim.js", "fixture shim\n"),
                       ("ptt_recorder.py", "fixture recorder\n"),
                       ("README.md", "fixture readme\n"),
                       (os.path.join("icons", "icon.png"), "fixture icon\n")):
        with open(os.path.join(fix_shell, name), "w") as f:
            f.write(body)
    with open(os.path.join(fix, "start.sh"), "w") as f:
        f.write("#!/bin/sh\n# fixture seat marker for the helper's state check\n")

    def _extract_fn(path, fname):
        src = open(path, encoding="utf-8").read()
        m = re.search(r"^%s\(\) \{.*?^\}" % re.escape(fname), src, re.M | re.S)
        return m.group(0) if m else ""

    digests = {}
    for who, script in (("install.sh", "install.sh"), ("start.sh", "start.sh")):
        fn_src = _extract_fn(os.path.join(tree, script), "shell_sources_hash")
        if not fn_src:
            digests[who] = ""
            continue
        fn_file = os.path.join(scratch, "hashfn-%s.sh" % who)
        with open(fn_file, "w") as f:
            f.write(fn_src + "\n")
        if who == "install.sh":
            cmd = 'source "%s"; shell_sources_hash "%s"' % (fn_file, fix_shell)
            cwd = scratch
        else:
            # start.sh's copy hardcodes dir="shell" relative
            # to the working directory — run it from the
            # fixture seat, as the launcher itself runs.
            cmd = 'source "%s"; shell_sources_hash' % fn_file
            cwd = fix
        p = subprocess.run(["bash", "-c", cmd], cwd=cwd,
                           capture_output=True, text=True, timeout=30)
        digests[who] = p.stdout.strip()
    check("T6 (a): install.sh's and start.sh's shell_sources_hash agree on one fixture tree (one contract, two copies)",
          bool(digests.get("install.sh")) and digests.get("install.sh") == digests.get("start.sh"),
          "%s vs %s" % (digests.get("install.sh", "")[:12], digests.get("start.sh", "")[:12]))
    helper_state = ""
    try:
        hspec = importlib.util.spec_from_file_location(
            "apex_apply_helper_bench", os.path.join(tree, "apply-helper.py"))
        hmod = importlib.util.module_from_spec(hspec)
        hspec.loader.exec_module(hmod)
        with open(os.path.join(fix, "navi-apex-shell.stamp"), "w") as f:
            f.write(digests.get("install.sh", "") + "\n")
        _state, _detail = hmod._shell_window_state(fix)
        helper_state = _state
    except Exception as e:
        helper_state = "error: %s" % e
    check("T6 (b): the apply helper's _shell_window_state reads a fixture stamped by the installer's hash as ok — the third implementation agrees",
          helper_state == "ok", helper_state)

    print("R: start.sh — the shell step always speaks (the #518 skip path, run whole)")
    seat = os.path.join(scratch, "startsh-seat")
    seat_shell = os.path.join(seat, "shell")
    os.makedirs(seat_shell)
    shutil.copy(os.path.join(tree, "start.sh"), os.path.join(seat, "start.sh"))
    stub_shell = (
        "#!/usr/bin/env python3\n"
        "import os, sys\n"
        "HERE = os.path.dirname(os.path.abspath(__file__))\n"
        "MODE = os.environ.get('APEX_SHELL_STUB_MODE', 'ok')\n"
        "if '--verify' in sys.argv:\n"
        "    if MODE == 'refuse':\n"
        "        print('apex-shell verify: her window cannot open on this seat: bench refusal words')\n"
        "        sys.exit(3)\n"
        "    print('apex-shell verify: OK (backend: bench)')\n"
        "    sys.exit(0)\n"
        "with open(os.path.join(HERE, 'launch.marker'), 'w') as f:\n"
        "    f.write('launched')\n"
        "sys.exit(0)\n")
    with open(os.path.join(seat_shell, "apex_shell.py"), "w") as f:
        f.write(stub_shell)
    for dummy in ("bridge_shim.js", "ptt_recorder.py", "README.md"):
        with open(os.path.join(seat_shell, dummy), "w") as f:
            f.write("bench stub\n")
    # The stamp, computed exactly as start.sh's
    # shell_sources_hash computes it.
    p = subprocess.run(
        ["bash", "-c",
         'files="apex_shell.py bridge_shim.js ptt_recorder.py"; '
         'if [ -f shell/icons/icon.png ]; then files="$files icons/icon.png"; fi; '
         'files="$files README.md"; '
         '(cd shell && sha256sum $files | sha256sum)'],
        cwd=seat, capture_output=True, text=True, timeout=30)
    stamp = p.stdout.split()[0] if p.returncode == 0 and p.stdout.split() else ""
    with open(os.path.join(seat, "navi-apex-shell.stamp"), "w") as f:
        f.write(stamp + "\n")
    # Stub openers: every opener fails but the last-resort
    # browser binary, which records the attempt — the
    # fallback becomes observable without opening anything.
    stubbin = os.path.join(scratch, "startsh-bin")
    os.makedirs(stubbin)
    for opener in ("xdg-open", "gio", "sensible-browser", "open"):
        with open(os.path.join(stubbin, opener), "w") as f:
            f.write("#!/bin/sh\nexit 1\n")
        os.chmod(os.path.join(stubbin, opener), 0o755)
    with open(os.path.join(stubbin, "firefox"), "w") as f:
        f.write('#!/bin/sh\necho "$@" >> "%s"\nexit 0\n' % os.path.join(seat, "browser.marker"))
    os.chmod(os.path.join(stubbin, "firefox"), 0o755)
    # A stub bridge already answering on 8675 — adopted by
    # start.sh, never doubled: the field seat's exact shape.
    bridge_stub = os.path.join(scratch, "startsh-bridge.py")
    with open(bridge_stub, "w") as f:
        f.write(
            "import json\n"
            "from http.server import BaseHTTPRequestHandler, HTTPServer\n"
            "class H(BaseHTTPRequestHandler):\n"
            "    def do_GET(self):\n"
            "        body = json.dumps({'app': 'Navi: Apex', 'bridge': '2026-11-09.91'}).encode()\n"
            "        self.send_response(200)\n"
            "        self.send_header('Content-Length', str(len(body)))\n"
            "        self.end_headers()\n"
            "        self.wfile.write(body)\n"
            "    def log_message(self, *a):\n"
            "        pass\n"
            "HTTPServer(('127.0.0.1', 8675), H).serve_forever()\n")
    bridge_proc = subprocess.Popen([sys.executable, bridge_stub],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        ready = False
        for _ in range(50):
            try:
                import urllib.request as _u
                with _u.urlopen("http://localhost:8675/api/status", timeout=2) as r:
                    if '"app": "Navi: Apex"' in r.read().decode():
                        ready = True
                        break
            except Exception:
                time.sleep(0.2)
        check("R0: the stub bridge answers on 8675 (the adopted-bridge seat is stood up)", ready)

        def run_start(mode):
            for marker in ("launch.marker", "browser.marker"):
                mp = os.path.join(seat_shell if marker == "launch.marker" else seat, marker)
                if os.path.exists(mp):
                    os.remove(mp)
            env = dict(os.environ)
            env["APEX_SHELL_STUB_MODE"] = mode
            env["PATH"] = stubbin + os.pathsep + env.get("PATH", "")
            pr = subprocess.run(["bash", "start.sh"], cwd=seat, env=env,
                                capture_output=True, text=True, timeout=120)
            return pr.stdout + pr.stderr

        if ready:
            out = run_start("refuse")
            check("R1: with the bridge adopted (the field shape), the window step is still reached",
                  "already answering on port 8675" in out or "already answering on port $BRIDGE_PORT" in out or "adopting it" in out, out[-200:])
            check("R2: a verify refusal lands the shell's OWN words on the terminal — no silent exit",
                  "bench refusal words" in out, out[-200:])
            check("R3: a refused shell is not launched", not os.path.exists(os.path.join(seat_shell, "launch.marker")))
            check("R4: the browser fallback is attempted after the spoken refusal",
                  os.path.exists(os.path.join(seat, "browser.marker")))
            out = run_start("ok")
            check("R5: a verify OK launches the shell, with no refusal spoken",
                  os.path.exists(os.path.join(seat_shell, "launch.marker")) and "bench refusal words" not in out, out[-200:])
    finally:
        bridge_proc.terminate()
        try:
            bridge_proc.wait(timeout=10)
        except Exception:
            bridge_proc.kill()

    print("U: the updater-applied install — install.sh run whole as the apply path runs it (#522)")
    # The field failure, restated as a bench: Alex's seat
    # took every build by in-app pull (0.9.6e → 0.10.0e →
    # 0.10.1e), each applied by the RUNNING build's apply
    # machinery running install.sh under the headless
    # determination — and through v0.10.1e that
    # determination skipped the verify-and-stamp whole, so
    # the pull's own tree stood unstamped and the next
    # start.sh refused it as STALE. This section runs the
    # REAL install.sh the way the helper runs it and then
    # start.sh whole. Bench seams, named: the package's
    # shell is a stub whose --verify passes (a seat whose
    # runtime loads — the sandbox has no PyGObject, the
    # same honest limit as the rest of this bench); a stub
    # apt-get stands in the PATH (the sandbox has no
    # package mirrors; the dependency step is not what is
    # on trial); --no-relaunch replaces the apply path's
    # bridge relaunch (the stamp is written in the window
    # step, long before relaunch is considered).
    uroot = os.path.join(scratch, "updater-seat")
    upkg = os.path.join(uroot, "pkg")
    useat = os.path.join(uroot, "seat")
    uhome = os.path.join(uroot, "home")
    ulegacy = os.path.join(uroot, "legacy")
    ustubbin = os.path.join(uroot, "stubbin")
    for d in (upkg, uhome, ulegacy, ustubbin):
        os.makedirs(d)
    shutil.copytree(tree, upkg, dirs_exist_ok=True)
    u_stub_shell = (
        "#!/usr/bin/env python3\n"
        "# Bench stub for the installed shell (pyshell bench,\n"
        "# section U): stands in for the real shell on a seat\n"
        "# whose runtime loads. --verify prints the probe's OK\n"
        "# and exits 0 — the contract the real shell's probe\n"
        "# keeps when its runtime loads and the shim reads; a\n"
        "# launch records itself in launch.marker and exits.\n"
        "import os, sys\n"
        "if '--verify' in sys.argv[1:]:\n"
        "    print('apex shell: runtime verified (bench stub)')\n"
        "    sys.exit(0)\n"
        "_here = os.path.dirname(os.path.abspath(__file__))\n"
        "with open(os.path.join(_here, 'launch.marker'), 'w') as fh:\n"
        "    fh.write('launched\\n')\n"
        "print('apex shell (bench stub): window open')\n")
    with open(os.path.join(upkg, "shell", "apex_shell.py"), "w") as f:
        f.write(u_stub_shell)
    # The stubbed file is a package payload file: its
    # MANIFEST.txt sha256 is regenerated, as a package
    # built around the stub would carry it (the installer's
    # own self-check verifies payload bytes against it).
    import hashlib as _hl
    _stub_hash = _hl.sha256(u_stub_shell.encode()).hexdigest()
    _mpath = os.path.join(upkg, "MANIFEST.txt")
    _mlines = []
    for _ln in open(_mpath, encoding="utf-8").read().splitlines():
        if _ln.startswith("shell/apex_shell.py\t"):
            _parts = _ln.split("\t")
            _parts[2] = _stub_hash
            _ln = "\t".join(_parts)
        _mlines.append(_ln)
    with open(_mpath, "w", encoding="utf-8") as f:
        f.write("\n".join(_mlines) + "\n")
    with open(os.path.join(ustubbin, "apt-get"), "w") as f:
        f.write("#!/bin/sh\n# bench stub: no package mirrors in the sandbox\nexit 0\n")
    os.chmod(os.path.join(ustubbin, "apt-get"), 0o755)
    # The old seat: an existing install, the pull's target —
    # the tree's own bridge, launcher, shell and config,
    # pre-pull.
    os.makedirs(os.path.join(useat, "shell"))
    os.makedirs(os.path.join(useat, "config"))
    for rel in ("bridge.py", "start.sh"):
        shutil.copy(os.path.join(tree, rel), os.path.join(useat, rel))
    for rel in ("apex_shell.py", "bridge_shim.js"):
        shutil.copy(os.path.join(tree, "shell", rel), os.path.join(useat, "shell", rel))
    shutil.copy(os.path.join(tree, "config", "navi.config.json"),
                os.path.join(useat, "config", "navi.config.json"))
    # The install, invoked exactly as the apply path
    # invokes it: the helper's argv shape (install.sh
    # --startup <mode> --voice <yes|no> --dir <root>) with
    # the boot mode that implies the headless
    # determination, a detached environment (no DISPLAY,
    # no WAYLAND_DISPLAY, no XDG_SESSION_TYPE — the
    # helper's own detached shape), and --no-relaunch as
    # the one named bench seam.
    uenv = {k: v for k, v in os.environ.items()
            if k not in ("DISPLAY", "WAYLAND_DISPLAY", "XDG_SESSION_TYPE")}
    uenv["HOME"] = uhome
    uenv["APEX_LEGACY_HOME"] = ulegacy
    uenv["PATH"] = ustubbin + os.pathsep + uenv.get("PATH", "")
    ipr = subprocess.run(
        ["bash", os.path.join(upkg, "install.sh"),
         "--startup", "boot", "--voice", "no",
         "--dir", useat, "--no-relaunch"],
        env=uenv, capture_output=True, text=True, timeout=900)
    iout = ipr.stdout + ipr.stderr
    check("U1: the updater-applied install completes (install.sh as the apply path runs it)",
          ipr.returncode == 0, "exit %d; tail: %s" % (ipr.returncode, iout[-200:]))
    check("U2: the run really carried the headless determination (the apply path's shape — boot mode, detached env)",
          "headless: yes" in iout, iout[:300])
    ustamp_path = os.path.join(useat, "navi-apex-shell.stamp")
    ustamp = ""
    if os.path.exists(ustamp_path):
        ustamp = open(ustamp_path).read().strip()
    # The stamp judged by the LAUNCHER's own arithmetic:
    # start.sh's shell_sources_hash, extracted from the
    # installed start.sh and run in the installed seat.
    fn_src = ""
    m = re.search(r"^shell_sources_hash\(\) \{.*?^\}",
                  open(os.path.join(useat, "start.sh"), encoding="utf-8").read(), re.M | re.S)
    if m:
        fn_src = m.group(0)
    fn_file = os.path.join(uroot, "launcher-hash.sh")
    with open(fn_file, "w") as f:
        f.write(fn_src + "\n")
    hp = subprocess.run(["bash", "-c", 'source "%s"; shell_sources_hash' % fn_file],
                        cwd=useat, capture_output=True, text=True, timeout=30)
    udigest = hp.stdout.strip()
    check("U3: the install run itself stamped the seat — the stamp beside start.sh equals the launcher's own hash of the installed shell sources",
          bool(ustamp) and ustamp == udigest, "stamp %s vs digest %s" % (ustamp[:12], udigest[:12]))
    # start.sh whole, against the seat the pull left: a
    # stub bridge answering with the installed bridge's own
    # stamp (adopted, as on the field seat), stub openers
    # recording any browser fallback.
    ubridge_stamp = ""
    m = re.search(r'^BRIDGE_BUILD = "([^"]+)"',
                  open(os.path.join(useat, "bridge.py"), encoding="utf-8").read(), re.M)
    if m:
        ubridge_stamp = m.group(1)
    ubridge = os.path.join(uroot, "stub-bridge.py")
    with open(ubridge, "w") as f:
        f.write(
            "import json, sys\n"
            "from http.server import BaseHTTPRequestHandler, HTTPServer\n"
            "STAMP = sys.argv[1]\n"
            "class H(BaseHTTPRequestHandler):\n"
            "    def do_GET(self):\n"
            "        body = json.dumps({'app': 'Navi: Apex', 'bridge_build': STAMP}).encode()\n"
            "        self.send_response(200)\n"
            "        self.send_header('Content-Length', str(len(body)))\n"
            "        self.end_headers()\n"
            "        self.wfile.write(body)\n"
            "    def log_message(self, *a):\n"
            "        pass\n"
            "HTTPServer(('127.0.0.1', 8675), H).serve_forever()\n")
    uopeners = os.path.join(uroot, "openers")
    os.makedirs(uopeners)
    for opener in ("xdg-open", "sensible-browser", "firefox"):
        with open(os.path.join(uopeners, opener), "w") as f:
            f.write('#!/bin/sh\necho "%s $@" >> "%s"\nexit 0\n'
                    % (opener, os.path.join(uroot, "openers.log")))
        os.chmod(os.path.join(uopeners, opener), 0o755)
    ubproc = subprocess.Popen([sys.executable, ubridge, ubridge_stamp],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        uready = False
        for _ in range(50):
            try:
                import urllib.request as _u2
                with _u2.urlopen("http://localhost:8675/api/status", timeout=2) as r:
                    if '"app": "Navi: Apex"' in r.read().decode():
                        uready = True
                        break
            except Exception:
                time.sleep(0.2)
        senv = dict(os.environ)
        senv["PATH"] = uopeners + os.pathsep + senv.get("PATH", "")
        spr = subprocess.run(["bash", "start.sh"], cwd=useat, env=senv,
                             capture_output=True, text=True, timeout=180)
        sout = spr.stdout + spr.stderr
        check("U4: start.sh on the updater-installed seat LAUNCHES the shell — the marker lands, no STALE refusal, no browser fallback",
              uready and os.path.exists(os.path.join(useat, "shell", "launch.marker"))
              and "STALE" not in sout
              and not os.path.exists(os.path.join(uroot, "openers.log")),
              sout[-200:])
    finally:
        ubproc.terminate()
        try:
            ubproc.wait(timeout=10)
        except Exception:
            ubproc.kill()

    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for l in failed:
            print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
