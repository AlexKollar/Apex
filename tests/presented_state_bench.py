#!/usr/bin/env python3
"""Bench for v0.10.0e Item 2 — issue #514: the presented
state tells the truth.

The field shape (Alex's photo of the Rowhouse 1.1.9 live
boot): a typed turn answered "Rockport Mesh > Answered by
Neo-Arcadia" while the header read "Navi is not here — her
model is disconnected." and the red banner claimed
command-line mode. Root cause, found in this build: the
bridge's /api/status dict carried the key "engine" TWICE —
engine_summary_payload (v0.9.1e) was silently overwritten
by engine_compute_payload (v0.7.7e), whose only page
consumer retired in v0.7.12e. The page's presenceState
and CLI-mode judgment read source/pending/lenderUp from a
payload that never carried them.

This bench proves the fix at three levels:

  A. engine_effective_state — the bridge's ONE verdict on
     what a typed turn would meet — driven over all six
     states with the evidence each state is judged from:
     the state names, and the detail copy naming the
     actual state and the typing truth (a Mesh turn is a
     question, never a command; a local-down/none turn
     truly reaches the shell).

  B. engine_summary_payload — the summary the status poll
     carries — with the lending evidence faked at the
     bridge's own seams (the last-borrow record, the
     dropped-peer record, the probe cache): a proven
     borrow reads mesh-serving with lenderUp true; a
     dropped peer reads mesh-down; an unproven peer reads
     mesh-joining. The field's exact case — a Mesh seat
     whose local llamafile is DOWN — must never read as a
     local disconnection.

  C. The source-level regression guard: the status dict
     in bridge.py carries exactly one "engine" key and it
     is the summary payload; the compute payload rides
     "engineCompute"; the handler passes its liveness
     verdict into the summary.

The page half (presence bar, banners, the send gate
judging by the same verdict) is benched in the page
harness: scenarios presented-mesh / presented-joining /
presented-meshdown / presented-none / presented-localdown,
folded into send_path_bench.py.

Usage: python3 tests/presented_state_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import importlib.util, json, os, shutil, sys, tempfile

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp):
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("presentedbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod

GW = "a" * 64
LENDER = "b" * 64
OWN = "c" * 64

def p(**kw):
    base = {"source": "mesh", "present": False, "pending": None,
            "lendingPeers": [], "meshPeerNodeId": "", "chipText": "",
            "lastBorrow": None, "emptyText": ""}
    base.update(kw)
    return base

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    tmp = tempfile.mkdtemp(prefix="presentedbench-")
    mod = load_bridge(src, tmp)
    print("isolated ROOT: %s" % tmp)
    es = mod.engine_effective_state

    print("A: the verdict — all six states from their own evidence")
    r = es(p(source="local", present=True), local_alive=True)
    check("A1: local + alive — local-serving", r["state"] == "local-serving", json.dumps(r))
    r = es(p(source="local", present=True), local_alive=False)
    check("A2: local + installed + down — local-down", r["state"] == "local-down", json.dumps(r))
    check("A3: local-down copy names the state and the typing truth",
          "installed but not running" in r["detail"] and "runs as a shell command" in r["detail"], r["detail"][:90])
    r = es(p(source="local", present=False), local_alive=False)
    check("A4: local + not downloaded — local-down, its own copy",
          r["state"] == "local-down" and "isn't downloaded yet" in r["detail"], r["detail"][:90])
    r = es(p(source="mesh", lendingPeers=[{"name": "Neo-Arcadia", "nodeId": GW}]),
           lender_up=True, peer_name="Neo-Arcadia", peer_word="up", local_alive=False)
    check("A5: mesh + lender proven up (local llamafile DOWN) — mesh-serving, never a local disconnection",
          r["state"] == "mesh-serving" and r["name"] == "Neo-Arcadia", json.dumps(r))
    r = es(p(source="mesh", lendingPeers=[{"name": "Neo-Arcadia", "nodeId": GW}]),
           lender_up=False, peer_name="Neo-Arcadia", peer_word="down", local_alive=False)
    check("A6: mesh + lender dropped — mesh-down", r["state"] == "mesh-down" and r["name"] == "Neo-Arcadia", json.dumps(r))
    check("A7: mesh-down copy names the typing truth — a question, never a command",
          "isn't answering over the Mesh" in r["detail"] and "never run as a command" in r["detail"], r["detail"][:90])
    r = es(p(source="mesh", lendingPeers=[{"name": "Neo-Arcadia", "nodeId": GW}]),
           lender_up=False, peer_name="Neo-Arcadia", peer_word="selected", local_alive=False)
    check("A8: mesh + lender chosen, unproven — mesh-joining (never 'disconnected')",
          r["state"] == "mesh-joining" and "is being reached" in r["detail"], json.dumps(r))
    r = es(p(source="mesh", lendingPeers=[]), local_alive=False)
    check("A9: mesh + no lender in reach — mesh-down, its own copy",
          r["state"] == "mesh-down" and "no lender is in reach" in r["detail"], r["detail"][:90])
    r = es(p(source="none"), local_alive=False)
    check("A10: no source — none, copy names the choice and the typing truth",
          r["state"] == "none" and "No engine source is chosen" in r["detail"] and "runs as a shell command" in r["detail"], r["detail"][:90])
    r = es(p(source="none", pending={"fedinet": "Bench Net", "detail": "Joining Bench Net — hold on."}), local_alive=False)
    check("A11: a standing join in flight — mesh-joining with the join's own words",
          r["state"] == "mesh-joining" and r["name"] == "Bench Net" and r["detail"] == "Joining Bench Net — hold on.", json.dumps(r))

    print("B: the summary payload — the field's case, from the bridge's own evidence seams")
    cfg = {
        "mesh": {"enabled": True, "role": "both", "nodeName": "BenchSeat",
                 "nodeId": OWN, "port": 8765,
                 "borrow": {"enabled": True, "graceMs": 2000, "peers": [
                     {"name": "Neo-Arcadia", "nodeId": GW, "addresses": ["192.0.2.1"], "port": 8765, "canBorrow": True}]},
                 "lend": {"enabled": False}},
        "federation": {"fedinets": []},
        "engine": {"source": "mesh", "meshPeerNodeId": GW},
    }
    fixed_p = p(source="mesh", lendingPeers=[{"name": "Neo-Arcadia", "nodeId": GW}],
                meshPeerNodeId=GW, chipText="Mesh · Neo-Arcadia")
    real_state = mod.engine_state_payload
    mod.engine_state_payload = lambda cfg=None: dict(fixed_p)
    try:
        mod._ENGINE_LAST_BORROW.clear() if hasattr(mod._ENGINE_LAST_BORROW, "clear") else None
        mod.MESH_STATE["peer_dropped"].clear()
        mod.MESH_STATE["probe_cache"].clear()
        s = mod.engine_summary_payload(cfg, local_alive=False)
        check("B1: an unproven lender reads mesh-joining in the summary",
              s["effective"]["state"] == "mesh-joining" and s["lenderUp"] is False, json.dumps(s["effective"]))
        mod._ENGINE_LAST_BORROW["nodeId"] = GW
        s = mod.engine_summary_payload(cfg, local_alive=False)
        check("B2: THE FIELD'S CASE — a proven borrow with the local llamafile down reads mesh-serving",
              s["effective"]["state"] == "mesh-serving" and s["effective"]["name"] == "Neo-Arcadia" and s["lenderUp"] is True,
              json.dumps(s["effective"]))
        check("B3: the summary carries the fields the page judges by",
              s["source"] == "mesh" and "pending" in s and "lendingPeers" in s and "chipText" in s)
        mod._ENGINE_LAST_BORROW.clear() if hasattr(mod._ENGINE_LAST_BORROW, "clear") else mod._ENGINE_LAST_BORROW.update({"nodeId": ""})
        mod.MESH_STATE["peer_dropped"][GW] = 1234567890
        s = mod.engine_summary_payload(cfg, local_alive=False)
        check("B4: a dropped lender reads mesh-down in the summary",
              s["effective"]["state"] == "mesh-down" and s["lenderUp"] is False, json.dumps(s["effective"]))
        mod.MESH_STATE["peer_dropped"].clear()
        mod.MESH_STATE["probe_cache"][GW] = (1234567890, {"ok": True}, "", 0)
        s = mod.engine_summary_payload(cfg, local_alive=False)
        check("B5: a live probe-cache entry reads mesh-serving",
              s["effective"]["state"] == "mesh-serving" and s["lenderUp"] is True, json.dumps(s["effective"]))
    finally:
        mod.engine_state_payload = real_state

    print("C: the regression guard — one engine key, the summary under it")
    text = open(src, encoding="utf-8").read()
    check("C1: exactly one '\"engine\": engine_summary_payload' in the bridge",
          text.count('"engine": engine_summary_payload') == 1, "count=%d" % text.count('"engine": engine_summary_payload'))
    check("C2: the compute payload rides its own key, exactly once",
          text.count('"engineCompute": engine_compute_payload') == 1)
    check("C3: the compute payload NEVER rides the engine key again",
          text.count('"engine": engine_compute_payload') == 0)
    check("C4: the status handler passes its liveness verdict into the summary",
          '"engine": engine_summary_payload(cfg, alive)' in text)

    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for l in failed:
            print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
