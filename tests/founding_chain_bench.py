#!/usr/bin/env python3
"""Bench for v0.9.1e — the founding chain over REAL transport.

Why this bench exists: v0.9.0e's founding bench stubbed transport
(wire(...) dispatched in-process) and seeded its "fresh seat" with
an empty config — removing, by construction, both preconditions
that failed in the field (proof §6.3(5)): the shipped seed-config
and a first start whose knock does not land. This bench removes
neither:

  * The seat is seeded with the seed-config that ships beside
    the bridge under test — byte-for-byte, as an install lays
    it down (run it against the extracted release zip for the
    shipped-artifact gate).
  * Transport is the real request path: the seat's own
    _mesh_request dials the gateway instance's real TLS Mesh
    door (mesh_start_listener) over loopback. Nothing about
    signing, dialing, fingerprint pinning or the roster door
    is stubbed.
  * The gateway stands in the production posture (autoAdmit ON,
    trust-by-default ON, lend-to-new ON, lending armed).
  * The model leg is a bench double BY NECESSITY and is labeled
    as such wherever it appears: a fake OpenAI-shaped HTTP
    service stands at the gateway's llamafile endpoint. The
    borrow protocol, admission, caps and fusion all run as
    shipped; the words come from the double.

Scenarios:
  G1  the chain lands whole: import, join, roster, source on
      Mesh, probe, borrowed answer — and the PRESENTED state
      (chip, summary, pending) agrees at every step.
  G2  the field failure, replayed: gateway dark at the seat's
      first start. The join does not land; the seat presents
      the named pending state (never a bare None, never CLI
      mode); the gateway returns; the retry driver lands the
      join INSIDE the session — no bridge restart — and a
      borrowed answer follows.
  G3  the switch gate on the Engine source selector: refused
      flips carry a distinct refusal + a remedy action, a
      double-flip changes nothing twice, a landed flip clears
      the refusal, and the stored state survives a bridge
      restart (module reloaded on the same tree).
  G4  the seed guard: the shipped seed-config carries no mesh
      "enabled" key, and the founding pass enables the Mesh on
      a seat seeded from it.
  G5  the gateway is never stale against its own signature:
      with the gateway's rosterSyncedAt aged past the freshness
      window, its own borrow judge still admits; a MEMBER's
      stale roster still degrades, as designed.

Usage: python3 tests/founding_chain_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import http.server
import importlib.util
import json
import os
import shutil
import socket
import sys
import tempfile
import threading
import time

RESULTS = []


def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label +
          (("  | " + evidence) if evidence else ""))


def load_bridge_copy(src, tag):
    tmp = tempfile.mkdtemp(prefix="chainbench-%s-" % tag)
    dst = os.path.join(tmp, "bridge.py")
    shutil.copyfile(src, dst)
    return load_bridge_at(tmp, tag), tmp


def load_bridge_at(tree, tag):
    spec = importlib.util.spec_from_file_location(
        "chainbench_%s" % tag, os.path.join(tree, "bridge.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


class FakeEngine(http.server.BaseHTTPRequestHandler):
    # The labeled model-leg double: an OpenAI-shaped HTTP
    # service. The gateway bridge cannot tell it from a
    # llamafile; the borrow machinery around it is unmodified.
    def log_message(self, *a):
        pass

    def do_GET(self):
        body = json.dumps({"data": [{"id": "navi"}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(n)
        body = json.dumps({
            "choices": [{"message": {"role": "assistant",
                                     "content": "Borrowed answer, by radio."}}],
            "usage": {"prompt_tokens": 5, "completion_tokens": 5},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def write_config(mod, cfg):
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump(cfg, f, indent=2)


def make_gateway(src, port, engine_port):
    gw, gw_tmp = load_bridge_copy(src, "gw")
    write_config(gw, {
        "mesh": {"enabled": True, "role": "both", "nodeName": "Neo-Arcadia",
                 "borrow": {"enabled": True, "graceMs": 2000, "peers": []},
                 "lend": {"enabled": True, "maxSharePercent": 75,
                          "maxGenerationsPerHour": 200,
                          "perPeerPerHour": 200, "idleOnly": False,
                          "idleAfterSeconds": 60, "maxConcurrentBorrows": 1},
                 "port": port, "listenPorts": [port], "nodeId": "",
                 "ledger": True, "ledgerInBackup": False,
                 "publicEndpoint": "127.0.0.1:%d" % port},
        "live": {"llamafile_endpoint": "http://127.0.0.1:%d/v1" % engine_port},
        "operator_name": "Bench",
    })
    cfg = gw.load_config()
    ok, err = gw.mesh_ensure_identity(cfg)
    assert ok, err
    ok, err = gw.mesh_ensure_cert()
    assert ok, err
    r = gw.federation_act({"act": "found", "name": "Rockport Mesh",
                           "confirm": gw._fed_confirm_found("Rockport Mesh")})
    assert r.get("ok"), r
    fed_id = gw.federation_settings(gw.load_config())[0]["id"]
    for act in ({"act": "auto-admit", "fedinetId": fed_id, "on": True},
                {"act": "tick", "fedinetId": fed_id, "on": True},
                {"act": "trust", "fedinetId": fed_id, "on": True,
                 "confirm": gw._fed_confirm_trust("Rockport Mesh")}):
        r = gw.federation_act(act)
        assert r.get("ok"), (act, r)
    r = gw.federation_act({"act": "gateway-card", "fedinetId": fed_id})
    assert r.get("ok"), r
    import base64
    return gw, gw_tmp, base64.b64decode(r["cardPngB64"]), fed_id


def make_seat(src, tag, seed_bytes, card_png):
    seat, seat_tmp = load_bridge_copy(src, tag)
    os.makedirs(os.path.dirname(seat.CONFIG_PATH), exist_ok=True)
    with open(seat.CONFIG_PATH, "wb") as f:
        f.write(seed_bytes)
    os.makedirs(os.path.join(seat_tmp, "docker"), exist_ok=True)
    with open(os.path.join(seat_tmp, "docker", "gateway-card.png"),
              "wb") as f:
        f.write(card_png)
    return seat, seat_tmp


def wait_joined(seat, timeout=40):
    deadline = time.time() + timeout
    while time.time() < deadline:
        st = seat.federation_founding_join_status()
        if st and all(s["joined"] for s in st):
            return st
        time.sleep(0.25)
    return seat.federation_founding_join_status()


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    seed_path = os.path.join(os.path.dirname(src), "config",
                             "navi.config.json")
    with open(seed_path, "rb") as f:
        seed_bytes = f.read()
    seed_cfg = json.loads(seed_bytes.decode("utf-8"))

    gw_port = free_port()
    engine_port = free_port()
    engine = http.server.HTTPServer(("127.0.0.1", engine_port), FakeEngine)
    threading.Thread(target=engine.serve_forever, daemon=True).start()

    gw, _gw_tmp, card_png, _gfid = make_gateway(src, gw_port, engine_port)

    # --- G4: the seed guard ----------------------------------
    print("G4: the shipped seed-config and the founding guard")
    check("G4: seed-config's mesh block carries no 'enabled' key",
          "enabled" not in (seed_cfg.get("mesh") or {}),
          "the absence is the factory state the founding pass reads")

    # --- G1: the chain lands whole ---------------------------
    print("G1: fresh seat, gateway up — the whole chain, presented")
    gw.mesh_start_listener()
    time.sleep(0.3)
    seat, seat_tmp = make_seat(src, "seat", seed_bytes, card_png)
    landed = seat.federation_founding_first_run()
    check("G1: founding first run imported the card",
          landed == "Rockport Mesh", landed)
    check("G4: Mesh enabled by default at first run (from the shipped seed)",
          seat.mesh_settings(seat.load_config())["enabled"] is True)
    seat.federation_founding_join_kick()
    st = wait_joined(seat)
    check("G1: the founding join landed (driver, real transport)",
          bool(st) and all(s["joined"] for s in st), str(st))
    scfg = seat.load_config()
    check("G1: roster synced (rosterSyncedAt set)",
          (seat.federation_settings(scfg)[0].get("rosterSyncedAt") or 0) > 0)
    peers = seat.engine_lending_peers(scfg)
    check("G1: the gateway stands in engine_lending_peers",
          any(p["name"] == "Neo-Arcadia" for p in peers),
          str([p["name"] for p in peers]))
    check("G1: engine source stands on Mesh",
          seat.engine_settings(scfg)["source"] == "mesh")
    payload = seat.engine_state_payload(scfg)
    check("G1: presented chip names the Mesh, not a bare None",
          payload["chipText"].startswith("Mesh · "), payload["chipText"])
    check("G1: no pending state once landed", payload["pending"] is None)
    gw_peer = [p for p in peers if p["name"] == "Neo-Arcadia"][0]
    status, perr = seat.mesh_probe_peer(gw_peer, force=True)
    check("G1: the seat's probe authenticates at the gateway",
          status is not None and status.get("lending") is True,
          perr or "lending=True")
    check("G1: the status-poll summary reads the lender up",
          seat.engine_summary_payload(scfg)["lenderUp"] is True)
    reply, bp = seat.mesh_try_borrow(
        [{"role": "user", "content": "Are you there?"}],
        scfg, seat.mesh_settings(scfg))
    check("G1: a chat turn returns a BORROWED answer (model leg: bench double)",
          reply == "Borrowed answer, by radio." and
          isinstance(bp, dict) and bp.get("servedBy") == "mesh",
          repr(reply))

    # --- G5: the gateway's own freshness ----------------------
    print("G5: the gateway is never stale against its own signature")
    gcfg = gw.load_config()
    gfeds = gw.federation_settings(gcfg)
    _gi, gfed = gw._fed_find(gfeds, gfeds[0]["id"])
    gfed = dict(gfed)
    gfed["rosterSyncedAt"] = int(time.time()) - 100 * 3600
    gfeds[_gi] = gfed
    gw._federation_save(gcfg, gfeds)
    seat_rec = [p for p in gw.mesh_settings(gw.load_config())["borrow"]["peers"]
                if p["nodeId"] == seat.mesh_node_id()][0]
    ok5, why5 = gw.federation_borrow_ok(gw.load_config(), seat_rec)
    check("G5: gateway aged 100h still admits a federation borrow",
          ok5 is True, why5)
    sfeds = seat.federation_settings(seat.load_config())
    _si, sfed = seat._fed_find(sfeds, sfeds[0]["id"])
    sfed = dict(sfed)
    sfed["rosterSyncedAt"] = int(time.time()) - 100 * 3600
    sfeds[_si] = sfed
    seat._federation_save(seat.load_config(), sfeds)
    ok5b, why5b = seat.federation_borrow_ok(seat.load_config(), gw_peer)
    check("G5: a MEMBER's stale roster still degrades to pairing-only",
          ok5b is False and why5b == "roster-stale", why5b)
    # restore the seat's freshness for the restart checks below
    seat._fed_roster_sync(seat.load_config(),
                          seat.federation_settings(seat.load_config())[0])

    # --- G3 (first half): landed flips + restart survival -----
    print("G3: the switch gate — landed flips and restart survival")
    r = seat.engine_set_source("none")
    check("G3: a deliberate flip to None lands (the operator's word)",
          r.get("ok") is True and
          seat.engine_settings(seat.load_config())["source"] == "none")
    check("G3: a stored choice ends the pending state (no arrangement overrides it)",
          seat.engine_pending_state(seat.load_config()) is None)
    r = seat.engine_set_source("mesh")
    check("G3: the flip back to Mesh lands while a lender stands",
          r.get("ok") is True and
          seat.engine_settings(seat.load_config())["source"] == "mesh")
    seat2mod = load_bridge_at(seat_tmp, "seat-restarted")
    check("G3: engine source survives a bridge restart on the same tree",
          seat2mod.engine_settings(seat2mod.load_config())["source"] == "mesh")
    check("G3: lending peers survive the restart (config truth, not memory)",
          any(p["name"] == "Neo-Arcadia"
              for p in seat2mod.engine_lending_peers(seat2mod.load_config())))

    # --- G2: the field failure, replayed -----------------------
    print("G2: gateway dark at first start — the seat heals in-session")
    gw.mesh_stop_listener()
    time.sleep(0.3)
    dark, _dt = make_seat(src, "dark", seed_bytes, card_png)
    landed2 = dark.federation_founding_first_run()
    check("G2: the dark seat still imports the grant",
          landed2 == "Rockport Mesh", landed2)
    dark.federation_founding_join_kick()
    time.sleep(2.0)  # the driver's first attempts go into the dark
    st2 = dark.federation_founding_join_status()
    check("G2: the join stands unlanded while the road is dark",
          bool(st2) and not st2[0]["joined"], str(st2))
    check("G2: its state is named road-dark, in the join's own words",
          st2[0]["state"] == "road-dark", st2[0]["detail"][:80])
    dpay = dark.engine_state_payload(dark.load_config())
    check("G2: the Engine card presents the pending join, not a bare None",
          dpay["pending"] is not None and
          dpay["pending"]["state"] == "road-dark" and
          dpay["chipText"].startswith("Mesh · "), dpay["chipText"])
    check("G2: the chat gate's pending branch stands (no shell mode for a grant seat)",
          dark.engine_pending_state(dark.load_config()) is not None)
    check("G2: attempts are being counted (the driver is working)",
          st2[0]["attempts"] >= 1, str(st2[0]["attempts"]))

    # G3 (second half): adversarial flips on the dark seat
    print("G3: the switch gate — adversarial flips on the dark seat")
    r1 = dark.engine_set_source("mesh")
    check("G3: Mesh flip with no lender is refused, by name",
          r1.get("refused") is True and
          r1.get("error") == dark.ENGINE_REFUSAL_MESH, str(r1.get("error")))
    check("G3: the refusal carries its remedy as an action (retry the founding join)",
          (r1.get("remedy") or {}).get("kind") == "retry-join" and
          (r1.get("remedy") or {}).get("fedinetId"), str(r1.get("remedy")))
    check("G3: the refusal is timestamped as an event (distinct from standing state)",
          isinstance(r1.get("refusedAt"), int) and r1["refusedAt"] > 0)
    r2 = dark.engine_set_source("mesh")  # the double-flip, fast
    check("G3: a second immediate flip is refused the same way; nothing moved",
          r2.get("refused") is True and
          dark.engine_settings(dark.load_config())["source"] == "none")
    r3 = dark.engine_set_source("local")
    check("G3: Local flip with no binary is refused with the download remedy",
          r3.get("refused") is True and
          (r3.get("remedy") or {}).get("kind") == "download",
          str(r3.get("remedy")))
    r4 = dark.engine_set_source("bogus")
    check("G3: an unknown source is refused without the refusal costume",
          r4.get("ok") is False and not r4.get("refused"))

    gw.mesh_start_listener()
    time.sleep(0.3)
    dark.federation_founding_join_kick()  # the reachability kick
    st2 = wait_joined(dark)
    check("G2: the join lands once the gateway returns — same session, no restart",
          bool(st2) and all(s["joined"] for s in st2), str(st2))
    check("G2: it took more than one attempt (the retry driver did the work)",
          st2[0]["attempts"] >= 2, str(st2[0]["attempts"]))
    dcfg = dark.load_config()
    check("G2: the engine source stands on Mesh after the heal",
          dark.engine_settings(dcfg)["source"] == "mesh")
    check("G2: the pending state clears once landed",
          dark.engine_state_payload(dcfg)["pending"] is None)
    reply2, bp2 = dark.mesh_try_borrow(
        [{"role": "user", "content": "Are you there?"}],
        dcfg, dark.mesh_settings(dcfg))
    check("G2: the healed seat borrows (model leg: bench double)",
          reply2 == "Borrowed answer, by radio." and
          isinstance(bp2, dict) and bp2.get("servedBy") == "mesh",
          repr(reply2))

    gw.mesh_stop_listener()
    engine.shutdown()
    failed = [label for label, ok in RESULTS if not ok]
    print("\n%d checks, %d passed, %d failed" %
          (len(RESULTS), len(RESULTS) - len(failed), len(failed)))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
