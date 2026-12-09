#!/usr/bin/env python3
"""Bench for v0.9.5e Item 2 — the bridge's open-time
environment import.

The field case (Alex's terminal, 2026-12-05 02:59 EST,
pinned here as ground truth): the bridge is started at
boot by navi-bridge.service (linger), before any graphical
session exists, so its environ holds ONLY
XDG_RUNTIME_DIR=/run/user/1000; the navi-apex-shell
process's environ holds all four session variables
(DISPLAY=:0, WAYLAND_DISPLAY=wayland-1,
XDG_RUNTIME_DIR=/run/user/1000,
DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus);
`systemctl --user show-environment` holds
DBUS_SESSION_BUS_ADDRESS and WAYLAND_DISPLAY=wayland-1
but NO DISPLAY. Through v0.9.4e, _browser_launch passed no
env=, so every opener inherited the bridge's poverty and
exited 1 in chorus while Firefox stood running.

Fidelity: integration bench against the REAL bridge.py in
an isolated ROOT, house style. The composition
(_browser_session_env) is driven with its two living
sources stood in for at the module seams (subprocess.run
for the manager read; _browser_shell_donor_env for the
/proc read) — except J6, which reads a REAL /proc environ
from a live process wearing the shell's name. The launch
itself is driven through the real chain with
_browser_launch stood in for, recording the env it is
handed.

  J1 the field case, exactly: os.environ holds only
     XDG_RUNTIME_DIR; the manager names the bus and the
     Wayland display (NOT DISPLAY); the donor names all
     four. The composed launch env carries all four —
     DISPLAY from the donor, the manager's values winning
     where both speak.
  J2 the manager dark, the donor speaking: the donor's
     four carry the launch.
  J3 no source at all: the composed env names none of the
     display variables — the launch is exactly today's, and
     browser_open still answers through the chain (headless
     honesty: the named failure is the chain's own).
  J4 the bridge's own environment already rich: it stands —
     neither source overrides what the process itself holds
     for a variable the manager does not name... (the
     manager DOES override when it names one: it is the
     fresher, session-published record. J4 pins the gap
     rule: the donor never overrides anything present.)
  J5 end to end: the chain's launches receive the composed
     env, and the bridge's own os.environ is byte-identical
     after the open (the merge is launch-scoped).
  J6 the real donor: a live same-uid process named
     navi-apex-shell, started with the four variables, is
     found through /proc and read.
  J7 the webbrowser leg launches under the composed env
     (the in-process opener is lent the variables for its
     call only) and os.environ is restored after.

Usage: python3 tests/env_import_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import importlib.util, json, os, shutil, subprocess, sys, tempfile, types

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="envbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("envbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

VARS = ("DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR",
        "DBUS_SESSION_BUS_ADDRESS")
FIELD_MANAGER = ("DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus\n"
                 "WAYLAND_DISPLAY=wayland-1\n")
FIELD_DONOR = {"DISPLAY": ":0", "WAYLAND_DISPLAY": "wayland-donor",
               "XDG_RUNTIME_DIR": "/run/user/1000",
               "DBUS_SESSION_BUS_ADDRESS": "unix:path=/run/user/1000/bus"}
URL = "https://git.nocturnerow.com/oauth/authorize?client_id=x&state=y"


class EnvGuard:
    """Snapshot and restore the four variables in THIS
    process (the bench plays the bridge process)."""
    def __init__(self, mod):
        self.mod = mod
        self.saved = {k: os.environ.get(k) for k in VARS}
    def set(self, **kw):
        for k in VARS:
            if k in kw and kw[k] is not None:
                os.environ[k] = kw[k]
            else:
                os.environ.pop(k, None)
    def restore(self):
        for k, v in self.saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    guard = EnvGuard(mod)
    real_subprocess = mod.subprocess
    real_run = mod.subprocess.run
    real_donor = mod._browser_shell_donor_env

    class FakeRun:
        def __init__(self, rc, out=""):
            self.returncode, self.stdout = rc, out

    def manager_run(text=None, boom=False):
        def fake_run(argv, **kw):
            if argv and argv[0] == "systemctl":
                if boom:
                    raise RuntimeError("no user manager (bench)")
                return FakeRun(0, text or "")
            return real_run(argv, **kw)
        return fake_run

    try:
        print("J1: the field case — manager missing DISPLAY, donor supplying it")
        guard.set(XDG_RUNTIME_DIR="/run/user/1000")
        mod.subprocess = types.SimpleNamespace(
            run=manager_run(FIELD_MANAGER), Popen=subprocess.Popen,
            DEVNULL=subprocess.DEVNULL)
        mod._browser_shell_donor_env = lambda: dict(FIELD_DONOR)
        env = mod._browser_session_env()
        check("J1: the composed env carries all four",
              all(env.get(k) for k in VARS), json.dumps({k: env.get(k) for k in VARS}))
        check("J1: DISPLAY came from the donor (the manager never named it)",
              env.get("DISPLAY") == ":0", str(env.get("DISPLAY")))
        check("J1: the manager's Wayland display wins over the donor's",
              env.get("WAYLAND_DISPLAY") == "wayland-1", str(env.get("WAYLAND_DISPLAY")))
        check("J1: the bus came from the manager",
              env.get("DBUS_SESSION_BUS_ADDRESS") == "unix:path=/run/user/1000/bus")
        check("J1: XDG_RUNTIME_DIR stands from the bridge's own environment",
              env.get("XDG_RUNTIME_DIR") == "/run/user/1000")
        check("J1: the bridge's own os.environ was NOT mutated by composing",
              "DISPLAY" not in os.environ and "WAYLAND_DISPLAY" not in os.environ)

        print("J2: the manager dark — the donor carries the launch")
        guard.set()
        mod.subprocess = types.SimpleNamespace(
            run=manager_run(boom=True), Popen=subprocess.Popen, DEVNULL=subprocess.DEVNULL)
        env = mod._browser_session_env()
        check("J2: all four arrive from the donor",
              all(env.get(k) == FIELD_DONOR[k] for k in VARS), json.dumps({k: env.get(k) for k in VARS}))

        print("J3: no source at all — the launch is exactly today's")
        guard.set()
        mod._browser_shell_donor_env = lambda: {}
        env = mod._browser_session_env()
        check("J3: none of the display variables is invented",
              all(not env.get(k) for k in ("DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS")),
              json.dumps({k: env.get(k) for k in VARS}))
        check("J3: the rest of the environment rides untouched",
              env.get("PATH") == os.environ.get("PATH"))

        print("J4: a rich own environment — the donor never overrides")
        guard.set(DISPLAY=":self", WAYLAND_DISPLAY="wayland-self",
                  XDG_RUNTIME_DIR="/run/user/1000",
                  DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/1000/bus")
        mod.subprocess = types.SimpleNamespace(
            run=manager_run(""), Popen=subprocess.Popen, DEVNULL=subprocess.DEVNULL)
        mod._browser_shell_donor_env = lambda: {k: "donor-%s" % k for k in VARS}
        env = mod._browser_session_env()
        check("J4: every standing value survives (the donor fills gaps only)",
              env.get("DISPLAY") == ":self" and env.get("WAYLAND_DISPLAY") == "wayland-self",
              json.dumps({k: env.get(k) for k in VARS}))

        print("J5: end to end — the chain launches with the composed env")
        guard.set(XDG_RUNTIME_DIR="/run/user/1000")
        mod.subprocess = types.SimpleNamespace(
            run=manager_run(FIELD_MANAGER), Popen=subprocess.Popen, DEVNULL=subprocess.DEVNULL)
        mod._browser_shell_donor_env = lambda: dict(FIELD_DONOR)
        real_sense, real_launch = mod._browser_sense_default, mod._browser_launch
        real_wb, real_which = mod.webbrowser, mod.shutil.which
        seen = []
        def launch_rec(argv, env=None):
            seen.append((list(argv), env))
            return True, ""
        mod._browser_sense_default = lambda e: ("/usr/bin/firefox", "the seat's registered default (firefox.desktop)")
        mod._browser_launch = launch_rec
        before = dict(os.environ)
        r = mod.browser_open({"url": URL})
        check("J5: the open answers ok through the chain", r.get("ok") is True, json.dumps(r))
        check("J5: exactly one launch, carrying the composed env",
              len(seen) == 1 and seen[0][0] == ["/usr/bin/firefox", URL], str(seen)[:140])
        lenv = seen[0][1] if seen else {}
        check("J5: the launched env holds all four (DISPLAY via the donor)",
              all(lenv.get(k) for k in VARS) and lenv.get("DISPLAY") == ":0",
              json.dumps({k: lenv.get(k) for k in VARS}))
        check("J5: the bridge's own os.environ is byte-identical after the open",
              dict(os.environ) == before)
        mod._browser_sense_default, mod._browser_launch = real_sense, real_launch
        mod.webbrowser, mod.shutil.which = real_wb, real_which

        print("J6: the real donor — a live process wearing the shell's name")
        guard.restore()
        bindir = tempfile.mkdtemp(prefix="envbench-bin-")
        link = os.path.join(bindir, "navi-apex-shell")
        os.symlink("/bin/sleep", link)
        penv = dict(os.environ)
        penv.update({"DISPLAY": ":j6", "WAYLAND_DISPLAY": "wayland-j6",
                     "XDG_RUNTIME_DIR": "/run/user/1000",
                     "DBUS_SESSION_BUS_ADDRESS": "unix:path=/run/user/1000/bus"})
        proc = subprocess.Popen([link, "30"], env=penv)
        try:
            import time
            time.sleep(0.3)
            mod._browser_shell_donor_env = real_donor
            found = mod._browser_shell_donor_env()
            check("J6: /proc yields the donor's four variables",
                  found.get("DISPLAY") == ":j6" and found.get("WAYLAND_DISPLAY") == "wayland-j6"
                  and found.get("DBUS_SESSION_BUS_ADDRESS") == "unix:path=/run/user/1000/bus",
                  json.dumps(found))
        finally:
            proc.terminate()
            proc.wait(timeout=5)

        print("J7: the webbrowser leg is lent the composed env — and it is restored")
        guard.set(XDG_RUNTIME_DIR="/run/user/1000")
        mod.subprocess = types.SimpleNamespace(
            run=manager_run(FIELD_MANAGER), Popen=subprocess.Popen, DEVNULL=subprocess.DEVNULL)
        mod._browser_shell_donor_env = lambda: dict(FIELD_DONOR)
        real_sense, real_launch = mod._browser_sense_default, mod._browser_launch
        real_wb, real_which = mod.webbrowser, mod.shutil.which
        wb_seen = {}
        def wb_open(url, new=0):
            wb_seen["DISPLAY"] = os.environ.get("DISPLAY")
            wb_seen["WAYLAND_DISPLAY"] = os.environ.get("WAYLAND_DISPLAY")
            return True
        def launch_fail(argv, env=None):
            return False, "exit 3"
        mod._browser_sense_default = lambda e: (None, "")
        mod._browser_launch = launch_fail
        mod.webbrowser = types.SimpleNamespace(open=wb_open)
        mod.shutil.which = lambda name: None
        ok, err, attempts = mod._browser_open_os(URL)
        check("J7: the webbrowser leg opened the address", ok is True, str(attempts))
        check("J7: during the leg, the process env carried the composed DISPLAY",
              wb_seen.get("DISPLAY") == ":0" and wb_seen.get("WAYLAND_DISPLAY") == "wayland-1",
              json.dumps(wb_seen))
        check("J7: after the leg, os.environ is restored (DISPLAY gone again)",
              "DISPLAY" not in os.environ and "WAYLAND_DISPLAY" not in os.environ)
        mod._browser_sense_default, mod._browser_launch = real_sense, real_launch
        mod.webbrowser, mod.shutil.which = real_wb, real_which
    finally:
        guard.restore()
        mod.subprocess = real_subprocess
        mod._browser_shell_donor_env = real_donor

    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for l in failed:
            print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
