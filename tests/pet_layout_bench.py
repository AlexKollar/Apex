#!/usr/bin/env python3
"""Bench for v0.11.5e — "Jack In": the PET theme + layout
(#642, Roadmap Chapter 102).

Fidelity: three levels, house style.

  A. Source guards — the build's static facts, read from the
     tree: the palette block with the full token set, the
     layout sheet (device grid, screen, deck, slot, the phone
     block) linked last in the shell, the layout's one script
     in the shell's list with NO api literal in it anywhere
     (the gateway mount's serve-time rewrite can only miss
     what exists), both Appearance pickers offering the new
     values, and every whitelist that carries theme/layout
     facts — seat sync, backup restore, the GitHub dashboard
     apply, and the bridge's own backup parse — having learned
     "pet", so a synced or restored config keeps the choice
     instead of silently dropping it.

  B. The switch contract — the real dashboard scripts driven
     in the page harness (tests/pet_page_harness.js, the
     page_send_harness road): for BOTH selectors, the flip,
     the stored config and the rendered body attribute must
     agree (the three-way contract of the 2026-11-13 switch
     gate), at boot from a saved config (the reload leg),
     under adversarial flips (double-flip, a three-layout
     round-robin, a half-filled form and a scroll position
     standing through a flip in each direction), with the two
     axes proven independent, and an unknown stored layout
     degrading to standard honestly — plus the branding
     amendment: under the pet theme the header wordmark
     names the device (PET, Version 1.0) at flip time and
     at boot from a saved config, and leaving the theme
     restores the Apex branding exactly.

  C. Serving — the real bridge in an isolated ROOT (the
     gateway_bench pattern) serves the shell carrying the new
     link and script tag, and serves both new files whole,
     byte-identical to disk. The gateway mount's own serving
     is benched by gateway_bench (its rewrite sweep covers
     every served script, pet.js included); the mount reads
     from this same app tree — guarded at A.9 — and pet.js
     carries no literal for the rewrite to miss — guarded at
     A.4. Together those are the mount verdict.

Usage: python3 tests/pet_layout_bench.py [repo root]
Exit 0 = all pass; 1 = a failure (named).
"""
import http.client, importlib.util, json, os, shutil, subprocess, sys, tempfile, threading
from http.server import ThreadingHTTPServer

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + str(evidence)[:110]) if evidence else ""))

REPO = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(REPO, "app")

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

# ------------------------------------------------------------------
# A. Source guards
def part_a():
    print("A. source guards")
    themes = read(os.path.join(APP, "css", "themes.css"))
    pet_block = ""
    i = themes.find('body[data-theme="pet"] {')
    if i != -1:
        pet_block = themes[i:themes.find("}", i)]
    tokens = ["--bg", "--panel", "--panel2", "--line", "--text", "--dim", "--cy", "--accent",
              "--blue", "--am", "--red", "--green", "--ver-alpha", "--ver-beta", "--ver-stable",
              "--syn-cmd", "--syn-bad", "--syn-flag", "--syn-str", "--syn-path", "--syn-kw",
              "--syn-num", "--syn-op", "--exec-bg"]
    missing = [t for t in tokens if (t + ":") not in pet_block]
    check("A.1 the pet palette block carries the full token set", i != -1 and not missing,
          "missing: %s" % ",".join(missing) if missing else "24 tokens")

    shell = read(os.path.join(APP, "index.html"))
    pet_css = read(os.path.join(APP, "css", "pet.css"))
    check("A.2 the layout sheet is linked last in the shell's cascade",
          shell.find('href="css/pet.css"') > shell.find('href="css/features.css"') > -1)
    areas = all(a in pet_css for a in ['"chrome chrome chrome"', '"deck screen slot"', "grid-area:chrome", "grid-area:deck", "grid-area:screen", "grid-area:slot"])
    check("A.3 the device grid rearranges the frame (chrome/deck/screen/slot areas)", areas)
    check("A.4 the layout sheet carries the screen, the deck, the slot and the phone dress",
          all(s in pet_css for s in ["PERSONAL TERMINAL", "#presence-bar", ".brief-card", "aside::before", "@media (max-width:800px)", "#pet-chrome { display:none; }"]))
    pet_js = read(os.path.join(APP, "js", "pet.js"))
    check("A.5 pet.js makes no api calls — no api literal exists in it for the mount's rewrite to miss",
          "/api/" not in pet_js and "fetch(" not in pet_js)
    check("A.6 the shell loads pet.js after render.js, and pet.js injects the chrome strip",
          shell.find('src="js/pet.js"') > shell.find('src="js/render.js"') > -1 and 'pet-chrome' in pet_js and 'insertBefore' in pet_js)

    render_js = read(os.path.join(APP, "js", "render.js"))
    check("A.7 both Appearance pickers offer the new values",
          "<option value='pet'" in render_js and render_js.count("value='pet'") >= 2 and "PET — the handheld layout" in render_js and "PET — Battle Network" in render_js)
    config_js = read(os.path.join(APP, "js", "config.js"))
    check("A.8 the layout axis is the three-value set, unknown reads standard",
          'LAYOUTS = ["standard", "lcars", "pet"]' in config_js and "function layoutOf" in config_js and "dataset.layout = layoutOf(CONFIG.layout)" in config_js)

    sync_js = read(os.path.join(APP, "js", "sync.js"))
    accounts_js = read(os.path.join(APP, "js", "accounts.js"))
    bridge = read(os.path.join(REPO, "bridge.py"))
    wl = ['"lcars", "pet"]' in sync_js, 'd.layout === "pet"' in sync_js or '"pet")' in sync_js,
          accounts_js.count('"pet"]') >= 2, accounts_js.count('"pet")') >= 2,
          '("standard", "lcars", "pet")' in bridge]
    check("A.9 every whitelist learned pet (sync theme+layout, backup restore, dashboard apply, the bridge's backup parse)",
          all(wl), "sites: %s" % wl)
    check("A.10 the gateway mount serves from this same app tree",
          'os.path.join(ROOT, "app", m.group(1)' in bridge and "def gateway_ui_asset" in bridge)
    docs = read(os.path.join(APP, "js", "docs-pages.js"))
    check("A.11 the in-app docs name the build (theme, layout, #642)",
          docs.count("#642") >= 2 and "holding one" in docs or "you are holding one" in docs)
    check("A.12 the branding amendment stands in pet.js (PET / Version 1.0, theme-scoped, originals restored)",
          all(s in pet_js for s in ['"Version 1.0"', '"PET | Version 1.0"', "petBrandOrig", 'dataset.theme === "pet"']))

# ------------------------------------------------------------------
# B. The switch contract, in the page harness
def run_harness(scenario, seed=None):
    env = dict(os.environ)
    if seed is not None:
        env["PET_SEED"] = json.dumps(seed)
    out = subprocess.run(["node", os.path.join(REPO, "tests", "pet_page_harness.js"),
                          os.path.join(APP, "index.html"), scenario],
                         capture_output=True, text=True, env=env, timeout=120)
    try:
        return json.loads(out.stdout.strip().splitlines()[-1])
    except Exception:
        return {"scenario": scenario, "fatal": "harness produced no verdict: %s" % (out.stdout[-200:] + out.stderr[-200:]), "results": []}

def part_b():
    print("B. the switch contract (page harness, the real dashboard scripts)")
    pet_seed = {"navi.config": json.dumps({"rev": 99, "theme": "pet", "layout": "pet", "operatorName": "Bench Op"})}
    bogus_seed = {"navi.config": json.dumps({"rev": 99, "layout": "bogus"})}
    for scenario, seed in [("boot", None), ("boot-pet", pet_seed), ("boot-unknown", bogus_seed), ("flip", None), ("field", None), ("brand", None), ("boot-pet-brand", pet_seed)]:
        verdict = run_harness(scenario, seed)
        if verdict.get("fatal"):
            check("B harness %s ran" % scenario, False, verdict["fatal"][:110])
            continue
        for r in verdict["results"]:
            check("B %s" % r["label"], r["pass"], r.get("evidence", ""))

# ------------------------------------------------------------------
# C. Serving, the real bridge in an isolated ROOT
def part_c():
    print("C. serving (isolated ROOT, the real bridge)")
    tmp = tempfile.mkdtemp(prefix="petbench-")
    try:
        shutil.copyfile(os.path.join(REPO, "bridge.py"), os.path.join(tmp, "bridge.py"))
        for tree in ("app", "assets"):
            shutil.copytree(os.path.join(REPO, tree), os.path.join(tmp, tree))
        spec = importlib.util.spec_from_file_location("petbench_bridge", os.path.join(tmp, "bridge.py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        port = srv.server_address[1]
        def get(path):
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            try:
                conn.request("GET", path, headers={"Sec-Fetch-Site": "same-origin", "Referer": "http://127.0.0.1:%d/" % port})
                resp = conn.getresponse()
                return resp.status, resp.read()
            finally:
                conn.close()
        status, shell = get("/")
        shell_text = shell.decode("utf-8", "replace")
        check("C.1 the bridge serves the shell carrying the pet link and script tag",
              status == 200 and 'href="css/pet.css"' in shell_text and 'src="js/pet.js"' in shell_text, "status %s" % status)
        for rel in ("css/pet.css", "js/pet.js"):
            status, body = get("/" + rel)
            disk = read(os.path.join(APP, rel)).encode()
            check("C.2 the bridge serves %s whole, byte-identical to disk" % rel,
                  status == 200 and body == disk, "status %s, %d bytes" % (status, len(body)))
        srv.shutdown()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

def main():
    print("pet_layout_bench — repo: %s" % REPO)
    part_a(); part_b(); part_c()
    failed = [l for l, ok in RESULTS if not ok]
    print("pet_layout_bench: %d/%d" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILED: %s" % "; ".join(failed))
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
