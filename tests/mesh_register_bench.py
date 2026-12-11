#!/usr/bin/env python3
"""Bench for the DHD bake, Item 1 — the Mesh hidden register
(Crew 3, bench suite), commissioned by Alex 2026-12-11.

Fidelity: integration bench against the REAL bridge.py mesh
functions (mesh_status_payload / mesh_hidden_register /
mesh_note_seen / mesh_node_stale_seconds / mesh_settings /
mesh_probe_peer), in an isolated ROOT, house style (see
federation_evaporation_bench.py). No live process, no real
network: the probe transport (_mesh_request) is stubbed at
the module seam, the way the house benches stub the network
leg and only the network leg. Staleness is never waited out:
the period is shrunk through the contract's own config
override (cfg["mesh"]["nodeStaleSeconds"]) and the seen
file's stamps are time-travelled on disk. Every verdict is
read back from the stored files + a fresh payload: act,
store, and reload must agree.

Cases (the bake's acceptance gates):
  1. A fresh peer (sighting now) is present in
     mesh_status_payload and absent from the register.
  2. A stale peer (lastSeen older than the period) is
     absent from the payload, present in
     mesh_hidden_register with name + identity intact; the
     config peer record is byte-identical before/after.
  3. A never-seen peer newly added is visible (firstKnown
     seeded at computation); after time travel past the
     period it is hidden.
  4. Return: mesh_note_seen on a hidden node — the next
     payload includes it, the register no longer holds it,
     no restart (same module instance).
  5. Display-only: a hidden node remains in mesh_settings
     peers and mesh_probe_peer still probes it (the
     cadence's peer source is the config list, not the
     payload).
  6. The constant: MESH_NODE_STALE_SECONDS is 900;
     mesh_node_stale_seconds honors the config override and
     falls back cleanly on garbage values.

Contract note: the seen file's stamp units are not fixed by
the contract (epoch seconds are the house convention — the
probe cache and the sync stamps all ride time.time()). The
bench reads each stamp's magnitude and time-travels in the
stamp's own units, so it judges the mechanism, not the
unit choice.

Usage: python3 tests/mesh_register_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import importlib.util, json, os, shutil, sys, tempfile, time

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="regbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("regbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

P_FRESH = "a" * 64
P_STALE = "b" * 64
P_NEW = "c" * 64
PERIOD = 30  # seconds, via the config override — never waited out

def peer(nid, name):
    return {"name": name, "nodeId": nid, "addresses": ["192.0.2.10"],
            "port": 8765, "canBorrow": True}

def seed(mod, peers, stale_seconds=PERIOD):
    cfg = {"mesh": {"enabled": True, "role": "both", "nodeName": "BenchSeat",
                    "nodeId": "d" * 64, "port": 8765,
                    "nodeStaleSeconds": stale_seconds,
                    "borrow": {"enabled": True, "graceMs": 2000, "peers": peers},
                    "lend": {"enabled": False}}}
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump(cfg, f, indent=2)
    return cfg

def seen_path(mod):
    return os.path.join(mod.ROOT, "config", "mesh-seen.json")

def read_seen(mod):
    try:
        with open(seen_path(mod)) as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}

def payload_peer_ids(mod):
    try:
        payload = mod.mesh_status_payload(mod.load_config())
        return [str(p.get("nodeId") or "") for p in payload.get("peers") or []], payload
    except Exception as e:
        return None, {"error": str(e)}

def hidden_register(mod):
    fn = getattr(mod, "mesh_hidden_register", None)
    if fn is None:
        return None
    try:
        return fn(mod.load_config())
    except TypeError:
        try:
            return fn()
        except Exception as e:
            return {"<error>": str(e)}
    except Exception as e:
        return {"<error>": str(e)}

def note_seen(mod, nid, name=""):
    fn = getattr(mod, "mesh_note_seen", None)
    if fn is None:
        return "<missing>"
    try:
        fn(nid, name)
        return ""
    except TypeError:
        try:
            fn(nid)
            return ""
        except Exception as e:
            return str(e)
    except Exception as e:
        return str(e)

def time_travel(mod, nid, age_seconds):
    """Move a seen entry's stamps into the past by age_seconds,
    in whatever units the stamps themselves use (seconds, ms,
    or ISO text). Returns evidence about what was rewritten."""
    seen = read_seen(mod)
    entry = seen.get(nid)
    if not isinstance(entry, dict):
        return "no seen entry for %s" % nid[:8]
    for key in ("lastSeen", "firstKnown"):
        v = entry.get(key)
        if isinstance(v, (int, float)) and v:
            scale = 1000 if v > 1e12 else 1
            entry[key] = v - age_seconds * scale
        elif isinstance(v, str) and v:
            try:
                t = time.mktime(time.strptime(v[:19], "%Y-%m-%dT%H:%M:%S"))
                entry[key] = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(t - age_seconds))
            except Exception:
                entry[key] = v
    seen[nid] = entry
    with open(seen_path(mod), "w") as f:
        json.dump(seen, f, indent=2)
    return "lastSeen=%r" % (entry.get("lastSeen"),)

def config_peer_bytes(mod, nid):
    with open(mod.CONFIG_PATH) as f:
        cfg = json.load(f)
    for p in cfg.get("mesh", {}).get("borrow", {}).get("peers", []):
        if str(p.get("nodeId") or "") == nid:
            return json.dumps(p, sort_keys=True).encode()
    return b""

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    seed(mod, [peer(P_FRESH, "FreshPeer"), peer(P_STALE, "StalePeer")])

    print("6: the constant and its override (judged first — everything else rides it)")
    check("6: MESH_NODE_STALE_SECONDS exists and is 900",
          getattr(mod, "MESH_NODE_STALE_SECONDS", None) == 900,
          "value=%r" % getattr(mod, "MESH_NODE_STALE_SECONDS", None))
    fn = getattr(mod, "mesh_node_stale_seconds", None)
    check("6: mesh_node_stale_seconds exists", fn is not None)
    if fn is not None:
        def stale_of(cfg):
            try:
                return fn(cfg)
            except Exception as e:
                return "<error: %s>" % e
        check("6: the config override is honored",
              stale_of({"mesh": {"nodeStaleSeconds": PERIOD}}) == PERIOD,
              "got %r" % stale_of({"mesh": {"nodeStaleSeconds": PERIOD}}))
        check("6: an absent override falls back to the constant",
              stale_of({"mesh": {}}) == 900 and stale_of({}) == 900)
        for garbage in ("abc", -5, 0, None, {}, [], 30.5, True):
            got = stale_of({"mesh": {"nodeStaleSeconds": garbage}})
            check("6: garbage override %r falls back cleanly to 900" % (garbage,),
                  got == 900, "got %r" % (got,))

    print("1: a fresh peer — in the payload, out of the register")
    err = note_seen(mod, P_FRESH, "FreshPeer")
    check("1: mesh_note_seen records the fresh sighting", err == "", err)
    seen = read_seen(mod)
    entry = seen.get(P_FRESH) or {}
    check("1: the sighting is stored in mesh-seen.json with name + both stamps",
          bool(entry) and entry.get("name") == "FreshPeer"
          and bool(entry.get("lastSeen")) and bool(entry.get("firstKnown")),
          json.dumps(entry)[:120])
    ids, _payload = payload_peer_ids(mod)
    check("1: the fresh peer is present in mesh_status_payload",
          ids is not None and P_FRESH in ids, "ids=%s" % (ids,))
    reg = hidden_register(mod)
    check("1: the fresh peer is absent from mesh_hidden_register",
          reg is not None and P_FRESH not in reg,
          "register=%s" % (list(reg)[:4] if isinstance(reg, dict) else reg))

    print("2: a stale peer — out of the payload, in the register, config untouched")
    err = note_seen(mod, P_STALE, "StalePeer")
    check("2: the stale peer's sighting is recorded before time travel", err == "", err)
    before = config_peer_bytes(mod, P_STALE)
    ev = time_travel(mod, P_STALE, PERIOD + 3600)
    ids, _payload = payload_peer_ids(mod)
    check("2: the stale peer is absent from mesh_status_payload",
          ids is not None and P_STALE not in ids, "ids=%s (%s)" % (ids, ev))
    reg = hidden_register(mod)
    rent = (reg or {}).get(P_STALE) or {}
    check("2: the stale peer is present in mesh_hidden_register",
          bool(rent), "register keys=%s" % (list(reg)[:4] if isinstance(reg, dict) else reg))
    check("2: the register entry keeps name + identity intact",
          rent.get("name") == "StalePeer" and bool(rent.get("lastSeen"))
          and bool(rent.get("firstKnown")),
          json.dumps(rent)[:120])
    after = config_peer_bytes(mod, P_STALE)
    check("2: the config peer record is byte-identical before/after the mechanism",
          before == after and bool(before))
    ids, _payload = payload_peer_ids(mod)
    check("2: the fresh peer still shows beside the stale one's hiding",
          ids is not None and P_FRESH in ids and P_STALE not in ids, "ids=%s" % (ids,))

    print("3: a never-seen peer — visible on arrival, hidden after time travel")
    cfg = mod.load_config()
    cfg["mesh"]["borrow"]["peers"].append(peer(P_NEW, "NewPeer"))
    mod.save_config(cfg)
    check("3: the new peer has no seen entry before computation",
          P_NEW not in read_seen(mod))
    ids, _payload = payload_peer_ids(mod)
    check("3: the never-seen peer is visible in the payload",
          ids is not None and P_NEW in ids, "ids=%s" % (ids,))
    entry = read_seen(mod).get(P_NEW) or {}
    check("3: firstKnown is seeded at computation (the seen file now carries the new peer)",
          bool(entry.get("firstKnown")), json.dumps(entry)[:120])
    reg = hidden_register(mod)
    check("3: the never-seen peer is not yet in the register",
          reg is not None and P_NEW not in reg)
    time_travel(mod, P_NEW, PERIOD + 3600)
    ids, _payload = payload_peer_ids(mod)
    reg = hidden_register(mod)
    check("3: after time travel past the period the new peer is hidden",
          ids is not None and P_NEW not in ids and bool((reg or {}).get(P_NEW)),
          "ids=%s" % (ids,))

    print("4: return — a fresh sighting brings a hidden node back, same module, no restart")
    err = note_seen(mod, P_STALE, "StalePeer")
    check("4: mesh_note_seen on the hidden node answers clean", err == "", err)
    ids, _payload = payload_peer_ids(mod)
    reg = hidden_register(mod)
    check("4: the next payload includes the returned node",
          ids is not None and P_STALE in ids, "ids=%s" % (ids,))
    check("4: the register no longer holds the returned node",
          reg is not None and P_STALE not in reg)

    print("5: display-only — hidden nodes stay operational")
    time_travel(mod, P_STALE, PERIOD + 3600)
    ids, _payload = payload_peer_ids(mod)
    check("5: setup — the peer is hidden again", ids is not None and P_STALE not in ids)
    ms = mod.mesh_settings(mod.load_config())
    cfg_ids = [str(p.get("nodeId") or "") for p in ms["borrow"]["peers"]]
    check("5: the hidden node remains in mesh_settings peers (the config list)",
          P_STALE in cfg_ids, "cfg peers=%s" % (cfg_ids,))
    probed = []
    real_request = getattr(mod, "_mesh_request", None)
    check("5: the probe transport seam exists to stub", real_request is not None)
    if real_request is not None:
        def fake_request(peer_, method, path, body, request_id, timeout):
            probed.append(str(peer_.get("nodeId") or ""))
            return 200, json.dumps({"ok": True, "nodeId": peer_.get("nodeId") or "",
                                     "capabilities": {}}).encode()
        mod._mesh_request = fake_request
        try:
            rec = next((p for p in ms["borrow"]["peers"] if p["nodeId"] == P_STALE), None)
            status, err = mod.mesh_probe_peer(rec, force=True)
        finally:
            mod._mesh_request = real_request
        check("5: mesh_probe_peer still probes the hidden node (and it answers)",
              status is not None and P_STALE in probed,
              "probed=%s err=%s" % (probed, err))
    src_text = open(src).read()
    check("5: the health cadence's peer source is the config list, not the payload",
          "for peer in ms[\"borrow\"][\"peers\"]" in src_text
          or 'for peer in ms["borrow"]["peers"]' in src_text)

    failed = [label for label, ok_ in RESULTS if not ok_]
    print("\n%d/%d checks pass" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for label in failed:
            print("  - " + label)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
