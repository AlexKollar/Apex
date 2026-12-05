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

HONEST LEVEL: this sandbox has no PyGObject (import gi
fails) and no display, so the GTK window itself is not
opened here — load_backend's failure is itself asserted
as the named BackendUnavailable the installer's --verify
probe reports. What is proven: every decision the shell
makes, the whole invoke door, the PTT state machine at
its seams, the shim's contract, and the stamp contract.
The live window — opens on Wayland, pop-out clicked,
a real microphone transcribed — is Alex's field proof on
the pulled build, named as owed in the release kit,
never claimed here.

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
    check("J1: the shim advertises the Python shell and its mic", j.get("flags") == {"python": True, "ptt": True, "shell": "0.10.0"}, json.dumps(j.get("flags")))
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

    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for l in failed:
            print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
