#!/usr/bin/env python3
"""Bench for Chapter 0.9.2 — Live Test Two's patch: the send
path, the route reconciliation, and the roster refresh.

Fidelity: integration bench against the REAL bridge.py in an
isolated ROOT, house style. Three bridge mechanisms are driven
for real:

  A. chat_route_answer governance — with the engine source
     Local/None, the effective route the pill renders is
     Local and names its governor, while the stored route
     stands untouched (face / store / reload three-way).
  B. _chat_route_body's borrow pre-step — driven through a
     fake Handler with mesh_try_borrow stubbed at the module
     seam (the network leg, and only the network leg): with
     source Local the pre-step NEVER fires and the turn
     resolves on-seat to a named engine state; with source
     Mesh the same stored federation route borrows as before.
  C. _fed_roster_refresh_members — the health loop's slow
     cadence: joined member rosters re-sync (a current roster
     costs one ask and only the sync stamp moves); gateway
     records and never-joined records are untouched. The
     transport seam (_fed_roster_ask) is stubbed; the sync
     logic is the bridge's own.

And the page half: the REAL dashboard (app/index.html and app/js) driven in the Node
harness (tests/page_send_harness.js) across the diagnosis's
required cases — its verdicts fold in below, prefixed "page/".

Usage: python3 tests/send_path_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import importlib.util, json, os, re, shutil, subprocess, sys, tempfile, time

def read_page(repo):
    """The dashboard's whole source as one text: app/index.html with
    each stylesheet and script it links (app/css, app/js) put back in
    its place, in the order the page loads them."""
    app = os.path.join(repo, "app")
    with open(os.path.join(app, "index.html"), encoding="utf-8") as f:
        html = f.read()

    def inline(m):
        with open(os.path.join(app, m.group(2)), encoding="utf-8") as f:
            text = f.read()
        if m.group(1) == "link":
            return "<style>\n" + text + "</style>"
        return "<script>\n" + text + "</script>"

    html = re.sub(r'<(link) rel="stylesheet" href="(css/[a-z0-9-]+\.css)">', inline, html)
    return re.sub(r'<(script) src="(js/[a-z0-9-]+\.js)"></script>', inline, html)

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="sendbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("sendbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

OWN = "c" * 64
GW = "a" * 64
LENDER = "b" * 64
NOW = int(time.time())

def fixture_cfg(source):
    return {
        "mesh": {"enabled": True, "role": "both", "nodeName": "BenchSeat",
                 "nodeId": OWN, "port": 8765,
                 "borrow": {"enabled": True, "graceMs": 2000, "peers": [
                     {"name": "Gateway", "nodeId": GW, "addresses": ["192.0.2.1"], "port": 8765, "canBorrow": True},
                     {"name": "Lender", "nodeId": LENDER, "addresses": ["192.0.2.2"], "port": 8765, "canBorrow": True}]},
                 "lend": {"enabled": False}},
        "federation": {"fedinets": [
            {"id": "fed_bench1", "name": "Bench Net", "role": "member",
             "gatewayNodeId": GW, "gatewayName": "Gateway",
             "roster": {"version": 12, "members": [
                 {"nodeId": GW, "name": "Gateway", "n": 1},
                 {"nodeId": LENDER, "name": "Lender", "n": 2},
                 {"nodeId": OWN, "name": "BenchSeat", "n": 3}]},
             "rosterSyncedAt": NOW, "memberSince": {OWN: NOW}},
            {"id": "fed_gw", "name": "Home Net", "role": "gateway",
             "gatewayNodeId": GW, "gatewayName": "Gateway",
             "roster": {"version": 3, "members": [{"nodeId": OWN, "name": "BenchSeat", "n": 1}]},
             "rosterSyncedAt": 1000, "memberSince": {OWN: 1000}},
            {"id": "fed_new", "name": "New Net", "role": "member",
             "gatewayNodeId": GW, "gatewayName": "Gateway"},
        ]},
        "engine": {"source": source},
    }

def seed(mod, cfg):
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump(cfg, f, indent=2)

def set_source(mod, source):
    cfg = mod.load_config()
    raw = dict(cfg.get("engine") or {})
    raw["source"] = source
    cfg["engine"] = raw
    mod.save_config(cfg)
    return mod.load_config()

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src); repo = os.path.dirname(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    seed(mod, fixture_cfg("local"))
    cfg = mod.load_config()

    print("A: route governance — the pill shows the road the send will take")
    avail = mod.chat_route_availability(cfg)
    check("A0: fixture sanity — the fedinet is available", any(f["id"] == "fed_bench1" for f in avail["fedinets"]), json.dumps(avail))
    ans, err = mod.chat_route_set(cfg, "c1", {"mode": "federation", "fedinetId": "fed_bench1", "name": "Bench Net"})
    check("A1: the federation flip is stored", err is None and ans and ans["route"] and ans["route"]["mode"] == "federation", str(err))
    cfg = mod.load_config()
    a = mod.chat_route_answer(cfg, "c1")
    check("A2: source=Local — effective face is Local", a["effective"]["mode"] == "local", json.dumps(a["effective"]))
    check("A3: source=Local — the governor is named", a["engineGoverned"] == "local", str(a["engineGoverned"]))
    check("A4: source=Local — the stored route stands untouched", a["route"] and a["route"]["mode"] == "federation" and mod.chat_route_get("c1")["mode"] == "federation")
    check("A5: source=Local — the governed face is not dressed as automatic", a["automatic"] is False)
    cfg = set_source(mod, "mesh")
    a = mod.chat_route_answer(cfg, "c1")
    check("A6: source=Mesh — the stored federation face rules again", a["effective"]["mode"] == "federation" and a["engineGoverned"] is None, json.dumps(a["effective"]))
    cfg = set_source(mod, "none")
    a = mod.chat_route_answer(cfg, "c1")
    check("A7: source=None — effective Local, governed by 'none'", a["effective"]["mode"] == "local" and a["engineGoverned"] == "none")
    cfg = set_source(mod, "local")
    a = mod.chat_route_answer(cfg, "c2-never-routed")
    check("A8: unrouted chat under Local — precedence is governed too", a["effective"]["mode"] == "local" and a["engineGoverned"] == "local" and a["automatic"] is False, json.dumps(a["effective"]))

    print("B: the borrow pre-step — Local means local")
    borrow_calls = []
    real_borrow = mod.mesh_try_borrow
    def borrow_spy(messages, cfg_, ms, route=None):
        borrow_calls.append(route)
        return "Borrowed answer (bench)", {"servedBy": "mesh", "node": "Lender"}
    mod.mesh_try_borrow = borrow_spy

    class FakeHandler(mod.Handler):
        def __init__(self):
            self.headers = {}
            self.sent = []
        def _send(self, code, payload, ctype="application/json"):
            self.sent.append((code, payload))

    def drive_turn(cfg_):
        h = FakeHandler()
        h._chat_route_body(cfg_, {"messages": [{"role": "user", "content": "hello there"}],
                                  "chatId": "c1", "mode": "navi", "stream": False,
                                  "operator_name": "", "speak": False})
        return h.sent

    cfg = mod.load_config()  # source=local, stored route federation (the field's exact shape)
    sent = drive_turn(cfg)
    payload = sent[-1][1] if sent else {}
    check("B1: source=Local — the borrow pre-step NEVER fires", borrow_calls == [], "calls=%s" % borrow_calls)
    check("B2: source=Local — the turn resolves to a named engine state",
          payload.get("mode") in ("engine-unavailable", "engine-empty") or bool(payload.get("modelState")),
          "mode=%s" % payload.get("mode"))
    check("B2b: source=Local — NOTHING was executed (no exec block, no command-line mode)",
          payload.get("exec") is None and payload.get("mode") != "command-line",
          "mode=%s exec=%s" % (payload.get("mode"), payload.get("exec")))
    check("B3: source=Local — no borrowed reply dresses the turn", "Borrowed answer" not in str(payload.get("reply") or ""))
    cfg = set_source(mod, "mesh")
    borrow_calls.clear()
    sent = drive_turn(cfg)
    payload = sent[-1][1] if sent else {}
    check("B4: source=Mesh (control) — the pre-step fires for the stored federation route", len(borrow_calls) == 1, "calls=%s" % borrow_calls)
    check("B5: source=Mesh (control) — the borrowed reply answers", "Borrowed answer" in str(payload.get("reply") or ""), str(payload.get("reply"))[:60])
    mod.mesh_try_borrow = real_borrow
    cfg = set_source(mod, "local")

    print("B': the command-line gate — CLI lines only, never a question")
    h = FakeHandler()
    h._chat_route_body(cfg, {"messages": [{"role": "user", "content": "ls"}],
                             "chatId": "c1", "mode": "cli", "stream": False,
                             "operator_name": "", "speak": False})
    payload = h.sent[-1][1] if h.sent else {}
    check("B6: a CLI-routed line with the model down still runs as a command (the gate's own road)",
          payload.get("mode") == "command-line" and payload.get("exec") and payload["exec"].get("command") == "ls",
          "mode=%s" % payload.get("mode"))
    h = FakeHandler()
    h._chat_route_body(cfg, {"messages": [{"role": "user", "content": "what is in this folder, in your own words?"}],
                             "chatId": "c1", "mode": "navi", "stream": False,
                             "operator_name": "", "speak": False})
    payload = h.sent[-1][1] if h.sent else {}
    check("B7: a Navi-routed question with the model down is NEVER executed",
          payload.get("exec") is None and payload.get("mode") != "command-line",
          "mode=%s exec=%s" % (payload.get("mode"), payload.get("exec")))

    print("C: member roster refresh — the stale-roster heal")
    mod._fed_roster_ask = lambda peer, payload: ({"ok": True, "roster": None}, "")
    mod._fed_roster_ask_via_relay = lambda cfg_, fed, gw, payload: (None, "")
    before = {f["id"]: f for f in mod.federation_settings(mod.load_config())}
    check("C0: fixture — member roster stands at v12, synced long ago",
          mod._fed_roster_version(before["fed_bench1"]) == 12 and before["fed_bench1"]["rosterSyncedAt"] == NOW)
    # Age the member stamp so the refresh's move is visible.
    cfg = mod.load_config()
    for f in cfg["federation"]["fedinets"]:
        if f["id"] == "fed_bench1":
            f["rosterSyncedAt"] = 1000
    mod.save_config(cfg)
    mod._fed_roster_refresh_members()
    after = {f["id"]: f for f in mod.federation_settings(mod.load_config())}
    check("C1: the joined member's sync stamp advanced", after["fed_bench1"]["rosterSyncedAt"] > 1000, "stamp=%s" % after["fed_bench1"]["rosterSyncedAt"])
    check("C2: a current roster stays at its version (only the stamp moves)", mod._fed_roster_version(after["fed_bench1"]) == 12)
    check("C3: the gateway-role record is untouched", after["fed_gw"]["rosterSyncedAt"] == 1000)
    check("C4: the never-joined member is untouched", not after["fed_new"].get("rosterSyncedAt"))
    check("C5: the cadence is 15 minutes and the health loop drives it",
          mod._FED_ROSTER_REFRESH_EVERY == 900 and "_fed_roster_refresh_members" in open(os.path.join(repo, "bridge.py")).read().split("def mesh_health_loop")[1].split("def mesh_ensure_health_thread")[0])

    print("D: construction check — the one-shot shell call carries its catch")
    page = read_page(repo)
    seg = page.split("function sendChat(text) {", 1)[1].split("function wire() {", 1)[0]
    i = seg.find("liveShell(cmd).then")
    check("D1: sendChat's liveShell call is followed by a .catch (the functional shell-failure proof is the session road — page harness 'shell-session-fail')",
          i != -1 and ".catch(" in seg[i:i + 1600])

    print("W: the warning palette (v0.10.5e) — Row tones, no raw yellow in the warning family")
    page_lines = page.splitlines()
    root_line = next((l for l in page_lines if l.strip().startswith(":root")), "")
    check("W1: the default theme's warning amber is the Row palette's amber #FFB454",
          "--am:#FFB454" in root_line, root_line[:100])
    check("W2: the default theme's danger is the Row palette's danger #E05C6B",
          "--red:#E05C6B" in root_line)
    body = "\n".join(page_lines[40:])
    bad = [t for t in ("#f5b544", "#f87171", "#fca5a5", "color:yellow", "#ffff00") if t in body]
    check("W3: no off-palette warning hex survives anywhere past the theme definitions",
          not bad, "found=%s" % bad)
    check("W4: the voice-message banner (the sounddevice banner's surface) speaks var(--am)",
          "style='border-color:var(--am);color:var(--am)'>\" + esc(voiceMsg)" in page)
    check("W5: the page's voice fallbacks carry the shipped defaults (Siwis, 1.15 / 1.05)",
          page.count('tts_voice: "ff_siwis", rate: 1.15, pitch: 1.05') == 3,
          "count=%d" % page.count('tts_voice: "ff_siwis", rate: 1.15, pitch: 1.05'))

    print("G: the voice lifecycle chapter's page contracts (v0.10.6e — #547/#543/#553/#554)")
    check("G1: no surface prescribes a system-pip voice install — the doctrine's forbidden road is gone from the page (#547)",
          "python3 -m pip install" not in page)
    check("G2: the live call greeting is FETCHED from the bridge's composer, never canned (#554)",
          "/api/voice/call/greeting" in page
          and page.count("Good to hear you. What's on your mind?") == 1,
          "canned count=%d (the one survivor is mock mode's labeled stand-in)"
          % page.count("Good to hear you. What's on your mind?"))
    check("G3: the package-managed seat's card offers the apt act (#543)",
          "function updaterHandoffHtml()" in page
          and "This seat updates through apt." in page
          and 'j.state === "handoff"' in page)
    check("G4: a spoken refusal is rendered under the reply (#553)",
          "function spokenErrorHtml(m)" in page and "Not spoken aloud" in page)
    check("G5: the per-sentence playback promise always settles — the duration watchdog rides playWavB64 (#553)",
          "audio.onloadedmetadata" in page and "watchdog = setTimeout(settle" in page)

    print("E: page harness — the real page, the diagnosis's cases")
    harness = os.path.join(repo, "tests", "page_send_harness.js")
    scenarios = ["mesh-send", "local-stopped", "local-running", "shell-session-fail",
                 "stream-stall", "stream-error", "send-navigate", "double-send",
                 "render-fault", "cold-delayed", "cold-late", "pill-governed",
                 "flicker-poll", "flicker-entrance", "flicker-scroll",
                 "flicker-guardian", "studio-nav",
                 "docs-acl-fail", "docs-acl-toast", "docs-invoke-ok",
                 "vault-export-shell", "vault-export-shell-fail",
                 "vault-export-browser",
                 "ptt-shell", "ptt-shell-fail", "ptt-browser",
                 "ptt-empty", "ptt-pyshell", "ptt-pyshell-fail",
                 "presented-mesh", "presented-joining",
                 "presented-meshdown", "presented-none",
                 "presented-localdown"]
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
