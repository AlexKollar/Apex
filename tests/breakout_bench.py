#!/usr/bin/env python3
"""Bench for v0.9.3e Item 2 — every breakout opens the real
browser, through the bridge (Alex's ruling, Live Test Three:
"anything that opens or breaks out of apex does open in the
browser").

Fidelity: integration bench against the REAL bridge.py in an
isolated ROOT, house style. The bridge half drives
browser_open() itself with the OS act stubbed at the module
seam (_browser_open_os — the mesh_try_borrow pattern: the OS
leg, and only the OS leg, is stood in for):

  A. a valid http(s) address reaches the seam verbatim and
     the answer is ok;
  B. the seam's refusal is the answer's named error;
  C. a seam that raises still answers a named failure;
  D. non-http(s) / malformed / missing addresses are refused
     by name BEFORE the OS is touched (no seam call) — a
     crafted address can never become a command;
  E. construction: the Handler routes POST /api/open to
     browser_open(self._body()).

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
import importlib.util, json, os, shutil, subprocess, sys, tempfile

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

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src); repo = os.path.dirname(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)

    print("A-D: browser_open — the bridge's breakout act")
    seam_calls = []
    real_seam = mod._browser_open_os
    def seam_ok(url):
        seam_calls.append(url)
        return True, ""
    mod._browser_open_os = seam_ok
    r = mod.browser_open({"url": "https://git.nocturnerow.com/oauth/authorize?client_id=x&state=y"})
    check("A1: a valid https address opens", r.get("ok") is True, json.dumps(r))
    check("A2: the seam received the address verbatim",
          seam_calls == ["https://git.nocturnerow.com/oauth/authorize?client_id=x&state=y"], str(seam_calls))
    r = mod.browser_open({"url": "http://example.com/a?b=c"})
    check("A3: a valid http address opens too", r.get("ok") is True and seam_calls[-1] == "http://example.com/a?b=c")

    def seam_refuse(url):
        seam_calls.append(url)
        return False, "no browser could be opened on this seat (bench refusal)"
    mod._browser_open_os = seam_refuse
    r = mod.browser_open({"url": "https://example.com/"})
    check("B1: the seam's refusal is the answer", r.get("ok") is False, json.dumps(r))
    check("B2: the refusal is NAMED, in the seam's own words",
          "no browser could be opened on this seat (bench refusal)" in (r.get("error") or ""), r.get("error", ""))

    def seam_boom(url):
        raise RuntimeError("xdg-open exploded (bench)")
    mod._browser_open_os = seam_boom
    r = mod.browser_open({"url": "https://example.com/"})
    check("C1: a seam that raises still answers", isinstance(r, dict) and r.get("ok") is False, json.dumps(r))
    check("C2: the raised failure is named, not swallowed",
          "xdg-open exploded (bench)" in (r.get("error") or ""), r.get("error", ""))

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

    print("E: construction — the route is wired")
    text = open(src).read()
    seg = text.split('elif self.path == "/api/open":', 1)
    check("E1: POST /api/open dispatches to browser_open(self._body())",
          len(seg) == 2 and "browser_open(self._body())" in seg[1][:300])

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
