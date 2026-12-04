#!/usr/bin/env python3
"""Bench for Chapter 0.9 Build A — engine decoupling core.

Fidelity: integration bench against the REAL bridge.py engine
functions (engine_state_payload / engine_set_source /
engine_download_sync / engine_resolve), in an isolated ROOT,
house style (see federation_evaporation_bench.py). No HTTP, no
live process, no network: the download leg is a file:// fixture
whose sha256 is pinned through the seat's own engine manifest
override — the same manifest door the bridge reads in the field.
Every verdict is read back from a FRESH load_config() — flip,
store, and reload must agree (the switch gate).

Usage: python3 tests/engine_decoupling_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import hashlib, importlib.util, json, os, shutil, sys, tempfile

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="engbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("engbench_%s" % abs(hash(tmp)) , dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

def seed(mod, cfg):
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f: json.dump(cfg, f, indent=2)

def fresh_source(mod):
    return mod.engine_settings(mod.load_config())["source"]

def add_peer(mod, name="Lender", nid="a" * 64):
    cfg = mod.load_config()
    cfg["mesh"] = {"enabled": True, "role": "both", "nodeName": "Bench",
                   "borrow": {"enabled": True, "graceMs": 2000,
                              "peers": [{"name": name, "nodeId": nid, "addresses": ["192.0.2.10"], "port": 8765, "canBorrow": True}]},
                   "lend": {"enabled": False}, "port": 8765, "nodeId": "b" * 64}
    mod.save_config(cfg)
    return nid

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src); repo = os.path.dirname(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    seed(mod, {"mesh": {"enabled": False, "borrow": {"enabled": True, "peers": []}}})

    print("S1: clean install shape — zero engine bytes, honest empty state")
    p = mod.engine_state_payload()
    check("S1: no engine present", p["present"] is False)
    check("S1: source is none", p["source"] == "none" and fresh_source(mod) == "none")
    check("S1: empty state is a stated fact (no fake greeting)", p["emptyState"] is True and "isn't running on this seat yet" in p["emptyText"])
    check("S1: resolve route is none", mod.engine_resolve()["route"] == "none")
    check("S1: chip reads None in plain words", p["chipText"].startswith("None"))
    man = open(os.path.join(repo, "MANIFEST.txt")).read()
    check("S1: package MANIFEST carries no navi.llamafile payload", "\nnavi.llamafile\t" not in man and not man.startswith("navi.llamafile\t"))
    inst = open(os.path.join(repo, "install.sh")).read()
    check("S1: installer no longer downloads an engine", "Downloading the Navi llamafile" not in inst and 'fetch_llamafile_verified "$STAGE_DIR' not in inst)
    check("S1: installer states zero-engine + adoption", "ZERO ENGINE BYTES" in inst and "adopted" in inst)

    print("S2: Mesh selected with no lender — in-place refusal, state unchanged")
    r = mod.engine_set_source("mesh")
    check("S2: refused", r["ok"] is False and r.get("refused") is True)
    check("S2: refusal is Span's sentence verbatim", r["error"] == mod.ENGINE_REFUSAL_MESH, r["error"])
    check("S2: state unchanged after refusal + reload", fresh_source(mod) == "none" and mod.engine_state_payload()["source"] == "none")

    print("S3: Local with no engine — inline download offer, no flip")
    r = mod.engine_set_source("local")
    check("S3: refused with download offered inline", r["ok"] is False and r.get("offerDownload") is True)
    check("S3: source did not flip", fresh_source(mod) == "none")

    print("S4: download state machine — digest-verified ready, NO silent flip")
    fake = b"FAKE-ENGINE-BYTES-" + b"x" * 4096
    fpath = os.path.join(tmp, "fixture.llamafile")
    with open(fpath, "wb") as f: f.write(fake)
    sha = hashlib.sha256(fake).hexdigest()
    cfg = mod.load_config(); cfg["engine"] = {"manifest": {"version": "bench-engine-1", "sha256": sha, "size": len(fake), "sources": [{"id": "fixture", "label": "fixture", "url": "file://" + fpath}]}}
    mod.save_config(cfg)
    offer = mod.engine_state_payload()
    check("S4: offer size/version read from manifest", offer["offerSize"] == len(fake) and offer["offerVersion"] == "bench-engine-1")
    check("S4: state named not_downloaded before", offer["download"]["state"] == "not_downloaded")
    r = mod.engine_download_sync("fixture")
    check("S4: verified download lands ready", r["ok"] is True and mod.engine_state_payload()["download"]["state"] == "ready")
    check("S4: engine present, version + size on disk", mod.engine_state_payload()["present"] and mod.engine_state_payload()["sizeOnDisk"] == len(fake))
    check("S4: completed download did NOT flip source", fresh_source(mod) == "none")

    print("S5: corrupt download — digest mismatch is a named error, never ready")
    os.remove(os.path.join(tmp, "navi.llamafile"))
    cfg = mod.load_config(); cfg["engine"]["manifest"]["sha256"] = "0" * 64; mod.save_config(cfg)
    r = mod.engine_download_sync("fixture")
    st = mod.engine_state_payload()
    check("S5: mismatch refused", r["ok"] is False and "digest mismatch" in r["error"])
    check("S5: state is failed (named), not ready", st["download"]["state"] == "failed" and st["present"] is False)
    cfg = mod.load_config(); cfg["engine"]["manifest"]["sha256"] = sha; mod.save_config(cfg)
    r = mod.engine_download_sync("fixture")
    check("S5: re-download after corruption succeeds", r["ok"] is True and mod.engine_state_payload()["present"])

    print("S6: flip to Local once present + verified — three-way agreement")
    r = mod.engine_set_source("local")
    check("S6: flip accepted", r["ok"] is True)
    check("S6: UI answer, store, reload agree", r["engine"]["source"] == "local" and fresh_source(mod) == "local" and mod.engine_state_payload()["chipText"] == "Local · up")
    check("S6: resolve routes local", mod.engine_resolve()["route"] == "local")

    print("S7: adversarial flips — mid-turn flip, double-flip, peer dark, local-first")
    route_at_turn_start = mod.engine_resolve()["route"]
    mod.engine_set_source("none"); mod.engine_set_source("local")  # double-flip fast
    check("S7: turn-start resolution was local; double-flip lands coherent", route_at_turn_start == "local" and fresh_source(mod) == "local")
    nid = add_peer(mod)
    r = mod.engine_set_source("mesh", nid)
    check("S7: Mesh flip with introduced lender accepted", r["ok"] is True and fresh_source(mod) == "mesh")
    res = mod.engine_resolve()
    check("S7: peer dark — source stays Mesh (no silent change)", res["route"] == "mesh" and fresh_source(mod) == "mesh" and "Mesh · Lender" in mod.engine_state_payload()["chipText"])
    mod.engine_set_source("local")
    check("S7: both available, Local chosen — resolution prefers local-first", mod.engine_resolve()["route"] == "local")

    print("S8: flip with a download half-finished — named state, no flip")
    os.remove(os.path.join(tmp, "navi.llamafile"))
    with open(os.path.join(tmp, "navi.llamafile.partial"), "wb") as f: f.write(fake[:100])
    mod._engine_dl_update(state="downloading", bytesDone=100, total=len(fake), error="")
    r = mod.engine_set_source("local")
    st = mod.engine_state_payload()
    check("S8: Local flip refused while engine not present (no new flip lands)", r["ok"] is False and r.get("offerDownload") is True and mod.engine_state_payload()["present"] is False)
    check("S8: resolve names the unavailable local source, never routes", mod.engine_resolve()["route"] == "unavailable")
    check("S8: half-finished download is a named state", st["download"]["state"] == "downloading" and st["download"]["bytesDone"] == 100)
    # restore a ready engine for later scenarios
    cfg = mod.load_config(); cfg["engine"]["manifest"]["sha256"] = sha; mod.save_config(cfg)
    mod.engine_download_sync("fixture"); mod.engine_set_source("local")

    print("S9: engine state survives a bridge restart (same ROOT, fresh module)")
    before = mod.engine_state_payload()
    mod2, _ = load_bridge(os.path.join(tmp, "bridge.py"), tmp=tmp)
    after = mod2.engine_state_payload()
    check("S9: source identical after restart", after["source"] == before["source"] == "local")
    check("S9: download state identical after restart", after["download"]["state"] == before["download"]["state"] == "ready" and after["present"] is True)

    print("S10: existing engine adopted in place on upgrade")
    mod3, tmp3 = load_bridge(src)
    with open(os.path.join(tmp3, "navi.llamafile"), "wb") as f: f.write(fake)
    seed(mod3, {"mesh": {"enabled": False, "borrow": {"enabled": True, "peers": []}}})
    p3 = mod3.engine_state_payload()
    check("S10: pre-existing engine adopted (source local, present)", p3["present"] is True and p3["source"] == "local")
    check("S10: adoption is named", p3["version"] == "adopted-in-place")

    print("S11: updater/installer never deletes an engine (code-proof)")
    check("S11: installer carries the engine across (carry/adopt lines stand)", "navi.llamafile carried" in inst or "carried/adopted in place" in inst)
    check("S11: no installer path downloads-into-stage or aborts on engine", "the model download failed" not in inst)

    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d checks, %d passed, %d failed" % (len(RESULTS), len(RESULTS) - len(failed), len(failed)))
    for l in failed: print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
