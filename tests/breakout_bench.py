#!/usr/bin/env python3
"""Bench for the bridge's breakout act — v0.9.3e Item 2
(every breakout opens the real browser, through the bridge)
as rebuilt by v0.9.4e Item 2 (the sensing-first chain).

Fidelity: integration bench against the REAL bridge.py in an
isolated ROOT, house style. Three levels of seam:

  A-E. browser_open() itself, with the OS chain stubbed at
  the module seam (_browser_open_os — the mesh_try_borrow
  pattern: the OS leg, and only the OS leg, is stood in for):
  a valid address reaches the chain verbatim; a refusal is
  the answer's named error (with its attempts carried); a
  raising chain still answers a named failure; non-http(s)
  / malformed / missing addresses are refused by name
  BEFORE the OS is touched; the Handler routes POST
  /api/open to browser_open(self._body()).

  G. the chain itself (_browser_open_os), with its inner
  seams stood in for (_browser_sense_default, _browser_launch,
  webbrowser, shutil.which):
    G1 a registered-default seat opens via the SENSED
       browser, explicitly — xdg-open is never invoked;
    G2 the no-default seat (Alex's field case, Live Test
       Three): xdg-open exits 3 and the chain falls through
       to webbrowser — binary detection is not reached;
    G3 webbrowser raising falls through to the detected
       firefox binary, the address as ONE argv element;
    G4 everything failing answers the named failure LISTING
       the attempts (and no doubled period rides it);
    G5 the happy path is exactly one launch.

  H. the sensing step itself (_browser_sense_default),
  with subprocess/shutil stood in for at the module
  namespace: a registered firefox.desktop resolves to its
  binary; a dotted id resolves by its last segment; no
  registration anywhere is a clean (None, "").

And the page half: the REAL app/index.html driven in the
Node harness (tests/page_send_harness.js) — the Row Account
sign-in start produces a bridge browser-open act carrying
the authorize URL (and claims the browser only on the
bridge's confirmation; a refused open lands as the named
failure ON THE CARD, with no round-trip left waiting); a
representative external link routes through the same act
(and a refused one is announced on the toast with the
bridge's reason and the address); the breakout test itself
classifies loopback/internal addresses as NOT breakouts,
and plain navigation never fires the act.

Usage: python3 tests/breakout_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import importlib.util, json, os, shutil, subprocess, sys, tempfile, types

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="breakoutbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("breakoutbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

URL = "https://git.nocturnerow.com/oauth/authorize?client_id=x&state=y"

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src); repo = os.path.dirname(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)

    print("A-D: browser_open — the bridge's breakout act")
    seam_calls = []
    real_chain = mod._browser_open_os
    def seam_ok(url):
        seam_calls.append(url)
        return True, "", ["bench chain: opened"]
    mod._browser_open_os = seam_ok
    r = mod.browser_open({"url": URL})
    check("A1: a valid https address opens", r.get("ok") is True, json.dumps(r))
    check("A2: the seam received the address verbatim",
          seam_calls == [URL], str(seam_calls))
    r = mod.browser_open({"url": "http://example.com/a?b=c"})
    check("A3: a valid http address opens too", r.get("ok") is True and seam_calls[-1] == "http://example.com/a?b=c")

    def seam_refuse(url):
        seam_calls.append(url)
        return False, "no browser could be opened on this seat — tried: bench refusal", ["xdg-open: exit 3", "webbrowser: no browser answered"]
    mod._browser_open_os = seam_refuse
    r = mod.browser_open({"url": "https://example.com/"})
    check("B1: the seam's refusal is the answer", r.get("ok") is False, json.dumps(r))
    check("B2: the refusal is NAMED, in the seam's own words",
          "no browser could be opened on this seat — tried: bench refusal" in (r.get("error") or ""), r.get("error", ""))
    check("B3: the attempts ride the failure answer",
          r.get("attempts") == ["xdg-open: exit 3", "webbrowser: no browser answered"], json.dumps(r.get("attempts")))

    def seam_boom(url):
        raise RuntimeError("the chain exploded (bench)")
    mod._browser_open_os = seam_boom
    r = mod.browser_open({"url": "https://example.com/"})
    check("C1: a seam that raises still answers", isinstance(r, dict) and r.get("ok") is False, json.dumps(r))
    check("C2: the raised failure is named, not swallowed",
          "the chain exploded (bench)" in (r.get("error") or ""), r.get("error", ""))

    mod._browser_open_os = seam_ok
    seam_calls.clear()
    for label, payload in [
        ("file scheme", {"url": "file:///etc/passwd"}),
        ("javascript scheme", {"url": "javascript:alert(1)"}),
        ("no scheme", {"url": "example.com/page"}),
        ("empty address", {"url": "  "}),
        ("missing address", {}),
        ("non-string address", {"url": 42}),
        ("non-dict payload", None),
    ]:
        r = mod.browser_open(payload)
        check("D: %s refused by name" % label, r.get("ok") is False and bool(r.get("error")), json.dumps(r)[:110])
    check("D: no refused address ever reached the OS seam", seam_calls == [], str(seam_calls))
    # A shell-shaped string that still parses as an https URL
    # DOES reach the seam — as one address argument, never a
    # shell string (the seam's contract is a single argv
    # element). That is the property that keeps a crafted
    # address from becoming a command.
    r = mod.browser_open({"url": "https://example.com/; rm -rf /"})
    check("D: the shell-shaped https string reached the seam as ONE address argument (argv, never a shell)",
          r.get("ok") is True and seam_calls == ["https://example.com/; rm -rf /"], str(seam_calls))
    mod._browser_open_os = real_chain

    print("E: construction — the route is wired")
    text = open(src).read()
    seg = text.split('elif self.path == "/api/open":', 1)
    check("E1: POST /api/open dispatches to browser_open(self._body())",
          len(seg) == 2 and "browser_open(self._body())" in seg[1][:300])

    print("G: the chain — sense first, then fall through")
    real_sense, real_launch = mod._browser_sense_default, mod._browser_launch
    real_webbrowser, real_which = mod.webbrowser, mod.shutil.which
    launches = []
    def launch_stub(argv, env=None):
        # v0.9.5e: the chain passes its composed launch
        # environment (env_import_bench covers its contents);
        # this bench records that an env dict rode the launch.
        launches.append(list(argv))
        launch_stub.envs.append(env)
        return launch_stub.behavior.get(argv[0], (False, "exit 1"))
    launch_stub.envs = []
    launch_stub.behavior = {}
    wb = {"mode": "ok"}
    def wb_open(url, new=0):
        if wb["mode"] == "raise":
            raise RuntimeError("webbrowser exploded (bench)")
        return wb["mode"] == "ok"
    mod._browser_launch = launch_stub
    mod.webbrowser = types.SimpleNamespace(open=wb_open)
    mod.shutil.which = lambda name: None

    # G1: a registered default opens via the sensed browser.
    launches.clear(); wb["mode"] = "ok"
    mod._browser_sense_default = lambda env: ("/usr/bin/firefox", "the seat's registered default (firefox.desktop)")
    launch_stub.behavior = {"/usr/bin/firefox": (True, "")}
    ok, err, attempts = mod._browser_open_os(URL)
    check("G1: the sensed default opens the address", ok is True and err == "", str(attempts))
    check("G1: exactly one launch, the sensed browser, address as one argv element",
          launches == [["/usr/bin/firefox", URL]], str(launches))
    check("G1: xdg-open was never invoked", all(a[0] != "xdg-open" for a in launches), str(launches))

    # G2: no default registered — xdg-open exit 3 falls
    # through to webbrowser (the field case, one road
    # further than v0.9.3e ever got).
    launches.clear(); wb["mode"] = "ok"
    mod._browser_sense_default = lambda env: (None, "")
    launch_stub.behavior = {"xdg-open": (False, "exit 3")}
    ok, err, attempts = mod._browser_open_os(URL)
    check("G2: xdg-open exit 3 falls through and webbrowser opens", ok is True, str(attempts))
    check("G2: the attempts record the fall-through in order",
          attempts[0].startswith("xdg-open: exit 3") and attempts[-1] == "webbrowser: opened", str(attempts))
    check("G2: binary detection was not reached", launches == [["xdg-open", URL]], str(launches))

    # G3: webbrowser raises — the detected firefox binary
    # carries the address, as one argv element.
    launches.clear(); wb["mode"] = "raise"
    launch_stub.behavior = {"xdg-open": (False, "exit 3"), "/usr/bin/firefox": (True, "")}
    mod.shutil.which = lambda name: "/usr/bin/firefox" if name == "firefox" else None
    ok, err, attempts = mod._browser_open_os(URL)
    check("G3: the chain reaches the detected firefox binary", ok is True, str(attempts))
    check("G3: the binary launch carries the address as ONE argv element",
          launches[-1] == ["/usr/bin/firefox", URL] and len(launches[-1]) == 2, str(launches))

    # G4: everything fails — the named failure lists the
    # attempts, and carries no doubled period.
    launches.clear(); wb["mode"] = "fail"
    launch_stub.behavior = {"xdg-open": (False, "exit 3"), "/usr/bin/firefox": (False, "exit 1")}
    r = mod.browser_open({"url": URL})
    err = r.get("error") or ""
    check("G4: total failure is a refusal", r.get("ok") is False, json.dumps(r)[:160])
    check("G4: the failure names what was tried",
          "tried:" in err and "xdg-open" in err and "webbrowser" in err and "firefox" in err, err)
    check("G4: the attempts ride the answer", isinstance(r.get("attempts"), list) and len(r["attempts"]) >= 3, json.dumps(r.get("attempts")))
    check("G4: no doubled period rides the failure string",
          ".." not in err, err[-60:])

    # G5: the plain happy path — exactly one launch.
    launches.clear(); wb["mode"] = "ok"
    mod.shutil.which = lambda name: None
    launch_stub.behavior = {"xdg-open": (True, "")}
    ok, err, attempts = mod._browser_open_os(URL)
    check("G5: the happy path is exactly one open", ok is True and launches == [["xdg-open", URL]], str(launches) + " " + str(attempts))
    check("G6: every launch carried the composed launch environment (v0.9.5e)",
          len(launch_stub.envs) > 0 and all(isinstance(e, dict) for e in launch_stub.envs),
          str(launch_stub.envs)[:120])
    mod._browser_sense_default, mod._browser_launch = real_sense, real_launch
    mod.webbrowser, mod.shutil.which = real_webbrowser, real_which

    print("H: the sensing step — the seat's own association layer")
    real_subprocess, real_shutil = mod.subprocess, mod.shutil
    class FakeRun:
        def __init__(self, rc, out=""):
            self.returncode, self.stdout = rc, out
    def sense_with(run_map, which_map, env=None):
        def fake_run(argv, **kw):
            v = run_map.get(tuple(argv))
            if v is None:
                return FakeRun(1)
            if isinstance(v, Exception):
                raise v
            return FakeRun(0, v)
        mod.subprocess = types.SimpleNamespace(run=fake_run, Popen=None, DEVNULL=None)
        mod.shutil = types.SimpleNamespace(which=lambda n: which_map.get(n))
        try:
            return mod._browser_sense_default(env or {"kind": "linux", "desktop": "bench"})
        finally:
            mod.subprocess, mod.shutil = real_subprocess, real_shutil
    b, how = sense_with({("xdg-settings", "get", "default-web-browser"): "firefox.desktop\n"},
                        {"firefox": "/usr/bin/firefox"})
    check("H1: a registered firefox.desktop senses to its binary",
          b == "/usr/bin/firefox" and "firefox.desktop" in how, "%s | %s" % (b, how))
    b, how = sense_with({("xdg-settings", "get", "default-web-browser"): "org.mozilla.firefox.desktop\n"},
                        {"firefox": "/usr/bin/firefox"})
    check("H2: a dotted id resolves by its last segment",
          b == "/usr/bin/firefox", "%s | %s" % (b, how))
    empty_cfg = tempfile.mkdtemp(prefix="breakoutbench-cfg-")
    old_cfg = os.environ.get("XDG_CONFIG_HOME")
    os.environ["XDG_CONFIG_HOME"] = empty_cfg
    try:
        b, how = sense_with({}, {})
    finally:
        if old_cfg is None:
            os.environ.pop("XDG_CONFIG_HOME", None)
        else:
            os.environ["XDG_CONFIG_HOME"] = old_cfg
    check("H3: no registration anywhere senses as a clean fall-through",
          b is None and how == "", "%s | %s" % (b, how))
    b, how = mod._browser_sense_default({"kind": "darwin", "desktop": ""})
    check("H4: a darwin seat's sensed default is the platform road itself",
          b == "webbrowser" and "platform" in how, "%s | %s" % (b, how))

    print("F: page harness — breakouts ride the act, internal navigation never does")
    harness = os.path.join(repo, "tests", "page_send_harness.js")
    scenarios = ["breakout-row", "breakout-row-fail", "breakout-link",
                 "breakout-link-fail", "breakout-internal"]
    for sc in scenarios:
        try:
            out = subprocess.run(["node", harness, os.path.join(repo, "app", "index.html"), sc],
                                 capture_output=True, text=True, timeout=120)
            d = json.loads(out.stdout.strip().splitlines()[-1])
        except Exception as e:
            check("page/%s: harness ran" % sc, False, str(e))
            continue
        if "fatal" in d:
            check("page/%s: harness ran" % sc, False, d["fatal"][:200])
            continue
        for r in d["results"]:
            check("page/%s: %s" % (sc, r["label"]), r["pass"], r.get("evidence", ""))

    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for l in failed:
            print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
