#!/usr/bin/env python3
"""Bench for Chapter 0.9 Build B — Mesh by default + the Founding Grant.

Fidelity: integration bench against the REAL bridge.py functions,
in isolated ROOTs, house style (see federation_evaporation_bench.py).
Three bridge instances run in-process — a bench-minted GATEWAY
("Neo-Arcadia"), a second LENDER, and a FRESH SEAT — each with real
Ed25519 identities minted by the bridge's own mesh_ensure_identity.
The fresh seat is seeded with the SHIPPED seed-config beside the
bridge under test, byte-for-byte (v0.9.1e — never an empty dict;
see founding_chain_bench.py for the same chain over REAL
transport). The only stubbed leg is TRANSPORT: each module's _mesh_request is
replaced with an in-process dispatcher that signs with the CALLER
module's real key (mesh_signed_headers) and delivers to the target
module's real door handlers (mesh_handle_status / mesh_handle_borrow
/ mesh_handle_roster), so authentication, roster verification, the
grant judges, caps, preemption and the audit all run as shipped.
The lenders' model leg (mesh_lender_generate) is stubbed to a fixed
answer — the bench judges the grant, not a model.

Scenarios (the Build B gate, §6.2):
  S1  fresh install joins and borrows with NO operator act
  S2  per-member untrust beats the grant; others unaffected
  S3  revocation lands next-turn and named
  S4  a forged/unsigned roster is refused by name
  S5  trust does not bleed to a second fedinet
  S6  lending stays OFF by default on a fresh seat
  S7  expulsion removes borrow rights at the next revision;
      a pairwise pairing outside the fedinet survives it
  S8  thermal pause refuses new borrows with a named reason
  S9  concurrency cap (adopted default 1) refuses by name
  S10 owner preemption displaces a borrowed session, by name
  S11 stale roster degrades the grant to pairing-only, with the
      Federation-page sentence present in state
  S12 every default-grant act appears in the audit log
  S13 the grant carries no sync/account material (containment)

Usage: python3 tests/founding_grant_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import base64
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

RESULTS = []


def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label +
          (("  | " + evidence) if evidence else ""))


def load_bridge(src, tag):
    tmp = tempfile.mkdtemp(prefix="grantbench-%s-" % tag)
    dst = os.path.join(tmp, "bridge.py")
    shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location(
        "grantbench_%s" % tag, dst)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod, tmp


def seed(mod, cfg):
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump(cfg, f, indent=2)


def mesh_seed(name, lend_on=False):
    return {"mesh": {"enabled": True, "role": "both", "nodeName": name,
                     "borrow": {"enabled": True, "graceMs": 2000,
                                "peers": []},
                     "lend": {"enabled": lend_on, "maxSharePercent": 25,
                              "maxGenerationsPerHour": 20,
                              "perPeerPerHour": 10, "idleOnly": False,
                              "idleAfterSeconds": 60},
                     "port": 8765, "nodeId": ""},
            "operator_name": "Bench"}


class FakeHandler:
    def __init__(self, headers):
        self.headers = headers
        self.client_address = ("", 0)


def wire(mod, routes):
    """Replace mod's transport with an in-process dispatcher to
    the target modules' real door handlers, signed with mod's
    own key — the network leg, and only the network leg, stubbed."""
    def fake_request(peer, method, path, body, request_id, timeout):
        target = routes.get(str(peer.get("nodeId") or ""))
        if target is None:
            raise Exception("unreachable (bench transport)")
        headers = mod.mesh_signed_headers(request_id, body)
        handler = FakeHandler(headers)
        if path == "/mesh/status":
            code, payload = target.mesh_handle_status(handler, body)
        elif path == "/mesh/borrow":
            code, payload = target.mesh_handle_borrow(handler, body)
        elif path == "/mesh/roster":
            code, payload = target.mesh_handle_roster(handler, body)
        else:
            raise Exception("no bench route for " + path)
        if code == "drop":
            raise mod._MeshDropped()
        return code, json.dumps(payload).encode()
    mod._mesh_request = fake_request


def make_node(mod, tmp, name, addr):
    """A fabricated node's pairing card with a real Ed25519
    keypair behind it (mirrors federation_evaporation_bench)."""
    d = os.path.join(tmp, "nodes", name)
    os.makedirs(d, exist_ok=True)
    key, pub = os.path.join(d, "key.pem"), os.path.join(d, "pub.pem")
    subprocess.run(["openssl", "genpkey", "-algorithm", "ED25519",
                    "-out", key], check=True, capture_output=True)
    subprocess.run(["openssl", "pkey", "-in", key, "-pubout",
                    "-out", pub], check=True, capture_output=True)
    with open(pub) as f:
        pub_pem = f.read()
    der = mod._mesh_pub_der(pub_pem)
    nid = hashlib.sha256(der).hexdigest()
    return {"meshCard": 1, "name": name, "nodeId": nid,
            "publicKeyPem": pub_pem,
            "certFingerprint": hashlib.sha256(der).hexdigest(),
            "addresses": [addr], "port": 8765,
            "publicEndpoint": "", "capabilities": {}}


def knock_write(mod, fid, card):
    """The roster door's join write, mirrored from
    mesh_handle_roster (used to place a fabricated node's knock
    in the gateway's pending list for the admit act)."""
    cfg = mod.load_config()
    feds = mod.federation_settings(cfg)
    idx, fed = mod._fed_find(feds, fid)
    fed = dict(fed)
    pending = [p for p in (fed.get("pendingJoins") or [])
               if str(p.get("nodeId") or "") != card["nodeId"]]
    pending.append({"nodeId": card["nodeId"], "card": card,
                    "ts": int(time.time())})
    fed["pendingJoins"] = pending[-32:]
    feds[idx] = fed
    mod._federation_save(cfg, feds)


def fed_of(mod, name=None):
    cfg = mod.load_config()
    feds = mod.federation_settings(cfg)
    if name:
        _i, fed = mod._fed_find(
            feds, next((f["id"] for f in feds if f["name"] == name), ""))
        return cfg, fed
    return cfg, feds[0] if feds else None


def peer_rec(mod, nid):
    cfg = mod.load_config()
    ms = mod.mesh_settings(cfg)
    return next((p for p in ms["borrow"]["peers"]
                 if str(p.get("nodeId") or "") == nid), None)


def audit_actions(mod):
    return [r.get("action") for r in mod.federation_audit_read()]


MSGS = [{"role": "user", "content": "Bench turn — answer plainly."}]


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)

    # --- The gateway: bench-minted, founding Rockport Mesh ----
    gw, gw_tmp = load_bridge(src, "gw")
    gseed = mesh_seed("Neo-Arcadia", lend_on=True)
    gseed["mesh"]["publicEndpoint"] = "bench.invalid:8765"
    seed(gw, gseed)
    ok, err = gw.mesh_ensure_identity(gw.load_config())
    check("setup: gateway identity minted", ok, err)
    okc, errc = gw.mesh_ensure_cert()
    check("setup: gateway Mesh certificate minted", okc, errc)
    res = gw.federation_act({"act": "found", "name": "Rockport Mesh",
                             "confirm": "found Rockport Mesh"})
    check("setup: Rockport Mesh founded", res.get("ok") is True,
          str(res.get("error") or res.get("sentence") or ""))
    _c, gfed = fed_of(gw, "Rockport Mesh")
    gfid = gfed["id"]
    gw_id = gfed["gatewayNodeId"]
    # The founding gateway's own ticks (the ceremony steps, done
    # here by the bench acting as the gateway's operator): deep
    # trust, lend-to-new, and the auto-admit standing instruction.
    res = gw.federation_act({"act": "trust", "fedinetId": gfid,
                             "on": True, "confirm": "trust Rockport Mesh"})
    check("setup: gateway deep trust ON", res.get("ok") is True,
          str(res.get("error") or ""))
    res = gw.federation_act({"act": "tick", "fedinetId": gfid, "on": True})
    check("setup: gateway lend-to-new tick ON", res.get("ok") is True)
    res = gw.federation_act({"act": "auto-admit", "fedinetId": gfid,
                             "on": True})
    check("setup: gateway auto-admit standing instruction ON",
          res.get("ok") is True, str(res.get("error") or ""))
    gw.mesh_lender_generate = lambda m, e, mo: (
        "Answer from Neo-Arcadia (bench lender).",
        {"prompt_tokens": 11, "completion_tokens": 7}, None)
    card_png = gw.build_gateway_card_png(gw.load_config(), gfed)
    card_payload, perr = gw.parse_gateway_card_png(card_png)
    check("setup: gateway card minted and parses", card_payload is not None,
          perr)

    # --- The second lender ------------------------------------
    l2, l2_tmp = load_bridge(src, "l2")
    seed(l2, mesh_seed("LenderTwo", lend_on=True))
    ok, err = l2.mesh_ensure_identity(l2.load_config())
    check("setup: lender identity minted", ok, err)
    l2_id = l2.mesh_node_id()
    l2.mesh_lender_generate = lambda m, e, mo: (
        "Answer from LenderTwo (bench lender).",
        {"prompt_tokens": 9, "completion_tokens": 5}, None)
    fed2, ierr = l2._fed_import_gateway_payload(
        l2.load_config(), card_payload, trust_default=True)
    check("setup: lender imported the gateway card", fed2 is not None, ierr)
    # The lender's own posture toward the roster: it lends, and
    # its new-member tick stands ON — its operator's opt-in to
    # lend to members who join after it (Span ruling 2: lending
    # is always the lender's own act, never the grant's).
    res = l2.federation_act({"act": "tick", "fedinetId": fed2["id"],
                             "on": True})
    check("setup: lender's lend-to-new tick ON", res.get("ok") is True)
    # Mark it as the founding fedinet on the lender too, so the
    # real first-run join drives its knock (its operator's trust
    # was granted by the import above, exactly as a member's
    # would be by their own act).
    cfg = l2.load_config()
    feds = l2.federation_settings(cfg)
    _i, lf = l2._fed_find(feds, fed2["id"])
    lf = dict(lf)
    lf["foundingGrant"] = True
    feds[_i] = lf
    l2._federation_save(cfg, feds)

    # --- The fresh seat: seeded with the SHIPPED seed-config --
    # v0.9.1e gate repair: v0.9.0e's bench seeded this seat with
    # an EMPTY config {} — the one shape in which the founding
    # pass's Mesh guard can fire — while every real install
    # carries the package's seed-config, whose mesh block
    # pre-answered "enabled": false and silently disabled
    # Mesh-by-default in the field (proof §6.3(5)). The seat now
    # receives the seed-config that ships beside the bridge
    # under test, byte-for-byte, exactly as an install lays it
    # down. Never seed a "fresh seat" from a dict literal again.
    seat, seat_tmp = load_bridge(src, "seat")
    seed_cfg_src = os.path.join(os.path.dirname(src), "config",
                                "navi.config.json")
    with open(seed_cfg_src, "rb") as f:
        seed_cfg_bytes = f.read()
    os.makedirs(os.path.dirname(seat.CONFIG_PATH), exist_ok=True)
    with open(seat.CONFIG_PATH, "wb") as f:
        f.write(seed_cfg_bytes)
    os.makedirs(os.path.join(seat_tmp, "docker"), exist_ok=True)
    with open(os.path.join(seat_tmp, "docker", "gateway-card.png"),
              "wb") as f:
        f.write(card_png)

    # Transport: seat <-> gateway/lender, lender -> gateway,
    # gateway -> seat (for S6).
    wire(seat, {gw_id: gw, l2_id: l2})
    wire(l2, {gw_id: gw})
    wire(gw, {})

    # --- S1: fresh install joins and borrows, no operator act -
    print("S1: the Founding Grant lands at first run; first turn borrows")
    name = seat.federation_founding_first_run()
    check("S1: founding first run imported the baked-in card",
          name == "Rockport Mesh", name)
    _c, sfed = fed_of(seat, "Rockport Mesh")
    check("S1: trust-by-default ON at first run (the grant)",
          sfed["trustByDefault"] is True and sfed["foundingGrant"] is True)
    check("S1: Mesh enabled by default at first run",
          seat.mesh_settings(seat.load_config())["enabled"] is True)
    joined = seat.federation_founding_join()
    check("S1: first-run join landed with no knock ceremony",
          joined == ["Rockport Mesh"], str(joined))
    seat_id = seat.mesh_node_id()
    _c, gfed_now = fed_of(gw, "Rockport Mesh")
    check("S1: the gateway's signed roster carries the seat",
          seat._fed_member(gfed_now, seat_id) is not None)
    gw_rec = peer_rec(seat, gw_id)
    check("S1: the gateway was auto-paired on the seat",
          gw_rec is not None and gw_rec.get("autoPaired") is True
          and gw_rec.get("viaFedinet") == sfed["id"])
    check("S1: engine source stands on Mesh (no stored choice existed)",
          seat.engine_settings(seat.load_config())["source"] == "mesh")
    peers = seat.engine_lending_peers(seat.load_config())
    check("S1: the founding lender satisfies engine_lending_peers",
          [p["nodeId"] for p in peers] == [gw_id],
          str([p["name"] for p in peers]))
    reply, payload = seat.mesh_try_borrow(
        MSGS, seat.load_config(), seat.mesh_settings(seat.load_config()))
    check("S1: first turn answered via the roster lender",
          reply == "Answer from Neo-Arcadia (bench lender).", str(reply))
    check("S1: the receipt names the lending seat",
          payload.get("servedBy") == "mesh"
          and payload.get("node") == "Neo-Arcadia", str(payload))
    st = seat.engine_state_payload()
    check("S1: chip reads 'Mesh · Neo-Arcadia · up'",
          st["chipText"] == "Mesh · Neo-Arcadia · up", st["chipText"])
    check("S1: last borrowed turn's latency is on the payload",
          (st.get("lastBorrow") or {}).get("peerName") == "Neo-Arcadia"
          and isinstance((st.get("lastBorrow") or {}).get("wallMs"), int),
          str(st.get("lastBorrow")))

    # The second lender joins; the seat syncs and auto-pairs it.
    joined2 = l2.federation_founding_join()
    check("S1b: second lender joined via the standing instruction",
          joined2 == ["Rockport Mesh"], str(joined2))
    _c, sfed = fed_of(seat, "Rockport Mesh")
    sentence = seat._fed_roster_sync(seat.load_config(), sfed)
    l2_rec = peer_rec(seat, l2_id)
    check("S1b: roster sync auto-paired the second lender",
          l2_rec is not None and l2_rec.get("autoPaired") is True, sentence)
    peers = seat.engine_lending_peers(seat.load_config())
    check("S1b: both roster lenders are lending peers",
          {p["nodeId"] for p in peers} == {gw_id, l2_id})

    # --- S2: per-member untrust beats the grant ---------------
    print("S2: untrust the gateway; the other lender is unaffected")
    _c, sfed = fed_of(seat, "Rockport Mesh")
    res = seat.federation_act({"act": "untrust", "fedinetId": sfed["id"],
                               "nodeId": gw_id, "on": True})
    check("S2: untrust act answers ok", res.get("ok") is True,
          str(res.get("error") or ""))
    peers = seat.engine_lending_peers(seat.load_config())
    check("S2: the untrusted member's borrow path is closed",
          [p["nodeId"] for p in peers] == [l2_id])
    ok_b, why_b = seat.federation_borrow_ok(seat.load_config(), gw_rec)
    check("S2: the refusal names itself (untrusted)",
          ok_b is False and why_b == "untrusted", why_b)
    reply, payload = seat.mesh_try_borrow(
        MSGS, seat.load_config(), seat.mesh_settings(seat.load_config()))
    check("S2: borrows still land — from the other lender",
          reply == "Answer from LenderTwo (bench lender)."
          and payload.get("node") == "LenderTwo", str(payload))
    res = seat.federation_act({"act": "untrust", "fedinetId": sfed["id"],
                               "nodeId": gw_id, "on": False})
    check("S2: re-trust restores the member", res.get("ok") is True)

    # --- S3: revocation lands next-turn and named -------------
    print("S3: revoke the grant; the next turn refuses by name")
    res = seat.federation_act({"act": "trust", "fedinetId": sfed["id"],
                               "on": False})
    check("S3: revocation act answers ok (never gated)",
          res.get("ok") is True, str(res.get("error") or ""))
    check("S3: no lending peers remain under a revoked grant",
          seat.engine_lending_peers(seat.load_config()) == [])
    res_r = seat.engine_resolve()
    check("S3: resolution refuses by name, no hang",
          res_r["route"] == "unavailable"
          and res_r["error"] == seat.ENGINE_REFUSAL_MESH,
          str(res_r.get("error")))
    ok_b, why_b = seat.federation_borrow_ok(seat.load_config(), gw_rec)
    check("S3: the borrow judge names it (trust-off)",
          ok_b is False and why_b == "trust-off", why_b)
    check("S3: pairings survive revocation (pairing-only world)",
          peer_rec(seat, gw_id) is not None)
    res = seat.federation_act({"act": "trust", "fedinetId": sfed["id"],
                               "on": True, "confirm": "trust Rockport Mesh"})
    check("S3: re-granting is the crown act and lands",
          res.get("ok") is True
          and len(seat.engine_lending_peers(seat.load_config())) == 2,
          str(res.get("error") or ""))

    # --- S4: forged / unsigned roster refused by name ---------
    print("S4: a roster signed by the wrong key is refused by name")
    _c, sfed = fed_of(seat, "Rockport Mesh")
    forged = json.loads(json.dumps(sfed["roster"]))
    forged["version"] = seat._fed_roster_version(sfed) + 5
    forged["sig"] = l2.mesh_sign(l2._fed_canonical(forged))
    feds = seat.federation_settings(seat.load_config())
    _i, cur = seat._fed_find(feds, sfed["id"])
    _f, err_w = seat._fed_accept_roster(seat.load_config(), feds, cur, forged)
    check("S4: wrong-key roster refused as roster-unverified",
          err_w == "roster-unverified", err_w)
    unsigned = json.loads(json.dumps(sfed["roster"]))
    unsigned["version"] = seat._fed_roster_version(sfed) + 5
    unsigned["sig"] = ""
    _f, err_u = seat._fed_accept_roster(seat.load_config(), feds, cur, unsigned)
    check("S4: unsigned roster refused as roster-unverified",
          err_u == "roster-unverified", err_u)
    _c, sfed_after = fed_of(seat, "Rockport Mesh")
    check("S4: the stored roster stands untouched",
          seat._fed_roster_version(sfed_after)
          == seat._fed_roster_version(sfed))

    # --- S5: no bleed to a second fedinet ---------------------
    print("S5: a second fedinet founded alongside gets nothing")
    res = gw.federation_act({"act": "found", "name": "Bench Other",
                             "confirm": "found Bench Other"})
    check("S5: second fedinet founded on the gateway",
          res.get("ok") is True, str(res.get("error") or ""))
    _c, ofed_gw = fed_of(gw, "Bench Other")
    other_png = gw.build_gateway_card_png(gw.load_config(), ofed_gw)
    res = seat.federation_act(
        {"act": "import",
         "cardPngB64": base64.b64encode(other_png).decode("ascii")})
    check("S5: seat imported the second fedinet's card (no trust)",
          res.get("ok") is True, str(res.get("error") or ""))
    _c, ofed = fed_of(seat, "Bench Other")
    x = make_node(seat, seat_tmp, "OtherOnly", "192.0.2.44")
    knock_write(gw, ofed_gw["id"], x)
    res = gw.federation_act({"act": "admit", "fedinetId": ofed_gw["id"],
                             "nodeId": x["nodeId"]})
    check("S5: the other fedinet's member was admitted there",
          res.get("ok") is True, str(res.get("error") or ""))
    # The seat comes to HOLD the second roster the gossip way —
    # the gateway's signed roster, offered and verified through
    # the real accept path (the same credential any offered
    # roster needs). Holding the roster is all the bleed test
    # needs: the question is what the founding grant does with
    # a second fedinet's members, and the answer must be
    # nothing. (The seat does not JOIN the second fedinet here:
    # joining is its operator's own act, and the gateway's
    # admit would re-stamp the seat's existing gateway record
    # with the second fedinet's mark — a single-stamp wart in
    # the shipped admit path, noted, not this bench's gate.)
    _c, ofed_gw_now = fed_of(gw, "Bench Other")
    feds = seat.federation_settings(seat.load_config())
    _i, ofed_cur = seat._fed_find(feds, ofed_gw_now["id"])
    _f, aerr = seat._fed_accept_roster(
        seat.load_config(), feds, ofed_cur, ofed_gw_now["roster"])
    check("S5: the seat accepted the second roster on its signature",
          aerr == "", aerr)
    seat.federation_apply(seat.load_config())
    _c, ofed_now = fed_of(seat, "Bench Other")
    check("S5: the second roster names its member",
          seat._fed_member(ofed_now, x["nodeId"]) is not None)
    check("S5: its member was NOT auto-paired by the founding grant",
          peer_rec(seat, x["nodeId"]) is None)
    fake_rec = {"nodeId": x["nodeId"], "viaFedinet": ofed_now["id"],
                "autoPaired": True, "canBorrow": True}
    ok_b, why_b = seat.federation_borrow_ok(seat.load_config(), fake_rec)
    check("S5: the borrow judge gives the second fedinet nothing",
          ok_b is False and why_b == "trust-off", why_b)
    peers = seat.engine_lending_peers(seat.load_config())
    check("S5: lending peers are still only the founding roster's",
          {p["nodeId"] for p in peers} == {gw_id, l2_id})

    # --- S6: lending stays OFF by default on the fresh seat ---
    print("S6: the fresh seat lends nothing until its operator opts in")
    wire(gw, {seat_id: seat})
    reply, payload = gw.mesh_try_borrow(
        MSGS, gw.load_config(), gw.mesh_settings(gw.load_config()))
    check("S6: a roster member cannot borrow the fresh seat's engine",
          reply is None and payload.get("reason") == "lending-off",
          str(payload))
    check("S6: the seat's lend switch is OFF in its own settings",
          seat.mesh_settings(seat.load_config())["lend"]["enabled"] is False)

    # --- S7: expulsion + pairwise survival --------------------
    print("S7: expulsion at the next revision; pairwise survives")
    x2 = make_node(seat, seat_tmp, "PairwisePal", "192.0.2.45")
    peer2, perr = seat.mesh_parse_card(json.dumps(x2))
    check("S7: fabricated pairwise card parses", peer2 is not None, perr)
    seat.mesh_add_peer(seat.load_config(), peer2)
    knock_write(gw, gfid, x2)
    res = gw.federation_act({"act": "admit", "fedinetId": gfid,
                             "nodeId": x2["nodeId"]})
    check("S7: the pairwise pal was admitted to the roster too",
          res.get("ok") is True, str(res.get("error") or ""))
    _c, sfed = fed_of(seat, "Rockport Mesh")
    seat._fed_roster_sync(seat.load_config(), sfed)
    rec = peer_rec(seat, x2["nodeId"])
    check("S7: the hand-made record gained only the federation mark",
          rec is not None and rec.get("viaFedinet") == sfed["id"]
          and rec.get("autoPaired") is False, str(rec))
    res = gw.federation_act({"act": "expel", "fedinetId": gfid,
                             "nodeId": x2["nodeId"]})
    check("S7: expel answers ok", res.get("ok") is True)
    res = gw.federation_act({"act": "expel", "fedinetId": gfid,
                             "nodeId": l2_id})
    check("S7: expelling the auto-paired lender answers ok",
          res.get("ok") is True)
    _c, sfed = fed_of(seat, "Rockport Mesh")
    seat._fed_roster_sync(seat.load_config(), sfed)
    seat.federation_apply(seat.load_config())
    rec = peer_rec(seat, x2["nodeId"])
    check("S7: the pairwise pairing SURVIVES the expulsion",
          rec is not None and rec.get("viaFedinet") == "", str(rec))
    check("S7: the expelled auto-paired lender's record is swept",
          peer_rec(seat, l2_id) is None)
    peers = seat.engine_lending_peers(seat.load_config())
    check("S7: borrow rights track the new roster exactly",
          {p["nodeId"] for p in peers} == {gw_id, x2["nodeId"]},
          str([p["name"] for p in peers]))
    ok_b, why_b = seat.federation_borrow_ok(
        seat.load_config(),
        {"nodeId": l2_id, "viaFedinet": sfed["id"], "autoPaired": True})
    check("S7: the expelled member is refused by name (not-on-roster)",
          ok_b is False and why_b == "not-on-roster", why_b)

    # --- S8: thermal pause ------------------------------------
    print("S8: a throttled lender refuses by name")
    cfg = gw.load_config()
    block = dict(cfg.get("mesh") or {})
    lend = dict(block.get("lend") or {})
    lend["thermalPaused"] = True
    block["lend"] = lend
    cfg["mesh"] = block
    gw.save_config(cfg)
    code, status = gw.mesh_handle_status(FakeHandler({}), b"")
    # (status handler needs a paired asker; use the seat-signed one)
    rid = "benchthermal"
    body = json.dumps({"requestId": rid, "messages": MSGS}).encode()
    headers = seat.mesh_signed_headers(rid, body)
    code, payload = gw.mesh_handle_borrow(FakeHandler(headers), body)
    check("S8: the borrow door refuses with reason thermal-pause",
          payload.get("reason") == "thermal-pause", str(payload))
    check("S8: the refusal carries the named sentence",
          "thermal" in str(payload.get("detail") or "").lower(),
          str(payload.get("detail")))
    headers = seat.mesh_signed_headers("", b"")
    code, status = gw.mesh_handle_status(FakeHandler(headers), b"")
    check("S8: the status door reports the pause (lending off, named)",
          status.get("thermalPaused") is True
          and status.get("lending") is False, str(status))
    reply, payload = seat.mesh_try_borrow(
        MSGS, seat.load_config(), seat.mesh_settings(seat.load_config()))
    check("S8: the borrower's path names the thermal pause",
          reply is None and payload.get("reason") == "thermal-pause",
          str(payload))
    cfg = gw.load_config()
    block = dict(cfg.get("mesh") or {})
    lend = dict(block.get("lend") or {})
    lend["thermalPaused"] = False
    block["lend"] = lend
    cfg["mesh"] = block
    gw.save_config(cfg)

    # --- S9: concurrency cap ----------------------------------
    print("S9: the concurrency cap (default 1) refuses by name")
    check("S9: the adopted default cap is 1",
          gw.mesh_settings(gw.load_config())["lend"]
          ["maxConcurrentBorrows"] == 1)
    gw.MESH_STATE["borrowed_active"] = 1
    rid = "benchconc"
    body = json.dumps({"requestId": rid, "messages": MSGS}).encode()
    headers = seat.mesh_signed_headers(rid, body)
    code, payload = gw.mesh_handle_borrow(FakeHandler(headers), body)
    check("S9: a second concurrent borrow is refused, not queued",
          payload.get("reason") == "concurrency-cap", str(payload))
    check("S9: the refusal names the cap",
          "concurrency cap is 1" in str(payload.get("detail") or "")
          and "refused, not queued" in str(payload.get("detail") or ""),
          str(payload.get("detail")))
    gw.MESH_STATE["borrowed_active"] = 0

    # --- S10: owner preemption --------------------------------
    print("S10: the owner's own turn displaces a borrowed session")
    class FakeConn:
        def __init__(self):
            self.closed = False
        def close(self):
            self.closed = True
    def preempting_generate(messages, endpoint, model):
        conn = FakeConn()
        with gw.MESH_LOCK:
            gw.MESH_STATE["borrowed_conn"] = conn
        gw.mesh_preempt_borrowed()
        raise RuntimeError("generation aborted by preemption")
    real_generate = gw.mesh_lender_generate
    gw.mesh_lender_generate = preempting_generate
    rid = "benchpreempt"
    body = json.dumps({"requestId": rid, "messages": MSGS}).encode()
    headers = seat.mesh_signed_headers(rid, body)
    code, payload = gw.mesh_handle_borrow(FakeHandler(headers), body)
    gw.mesh_lender_generate = real_generate
    check("S10: the displaced borrow is answered 'preempted', by name",
          payload.get("reason") == "preempted", str(payload))
    lent = [r for r in gw.mesh_ledger_read()
            if r.get("direction") == "lent"
            and r.get("outcome") == "preempted"]
    check("S10: the ledger records the preemption", len(lent) >= 1)
    check("S10: the concurrency slot was released",
          gw.MESH_STATE["borrowed_active"] == 0)

    # --- S11: stale roster degradation ------------------------
    print("S11: a stale roster degrades the grant to pairing-only")
    cfg = seat.load_config()
    feds = seat.federation_settings(cfg)
    _i, sfed = seat._fed_find(feds, gfid)
    sfed = dict(sfed)
    sfed["rosterSyncedAt"] = int(time.time()) - (
        seat.FED_ROSTER_FRESH_SECONDS + 3600)
    feds[_i] = sfed
    seat._federation_save(cfg, feds)
    ok_b, why_b = seat.federation_borrow_ok(seat.load_config(), gw_rec)
    check("S11: the borrow judge names it (roster-stale)",
          ok_b is False and why_b == "roster-stale", why_b)
    stale_peers = seat.engine_lending_peers(seat.load_config())
    check("S11: no GRANT lending peers while the roster is stale "
          "(the pairwise pal's own life is untouched)",
          gw_id not in [p["nodeId"] for p in stale_peers]
          and [p["nodeId"] for p in stale_peers] != [],
          str([p["name"] for p in stale_peers]))
    check("S11: the pairing itself holds (pairing-only, not gone)",
          peer_rec(seat, gw_id) is not None)
    payload = seat.federation_payload(seat.load_config())
    entry = next((f for f in payload["fedinets"] if f["id"] == gfid), {})
    check("S11: the Federation-page sentence is present in state",
          "pairing-only" in str(entry.get("staleSentence") or ""),
          str(entry.get("staleSentence")))
    cfg = seat.load_config()
    feds = seat.federation_settings(cfg)
    _i, sfed = seat._fed_find(feds, gfid)
    sfed = dict(sfed)
    sfed["rosterSyncedAt"] = int(time.time())
    feds[_i] = sfed
    seat._federation_save(cfg, feds)
    check("S11: a fresh sync restores the grant",
          seat.federation_borrow_ok(seat.load_config(), gw_rec)
          == (True, "founding-grant"))

    # --- S12: the audit log holds every grant act -------------
    print("S12: audit completeness, both sides of the road")
    seat_actions = audit_actions(seat)
    for want in ("founding-grant", "auto-join", "auto-pair",
                 "auto-borrow", "untrust", "trust"):
        check("S12: seat audit holds '%s'" % want, want in seat_actions,
              str(seat_actions))
    gw_actions = audit_actions(gw)
    for want in ("auto-admit", "auto-borrow"):
        check("S12: gateway audit holds '%s'" % want, want in gw_actions,
              str(gw_actions))

    # --- S13: containment — no sync side-channel --------------
    print("S13: the grant carried no sync or account material")
    cfg = seat.load_config()
    sync_block = cfg.get("sync")
    check("S13: no sync account stands on the seat from the grant",
          not (isinstance(sync_block, dict)
               and (sync_block.get("account") or sync_block.get("token"))),
          str(type(sync_block)))
    check("S13: the federation slice carries no key material",
          "private" not in json.dumps(cfg.get("federation") or {}).lower()
          or "privateKey" not in json.dumps(cfg.get("federation") or {}))

    failed = [l for l, ok_ in RESULTS if not ok_]
    print("\n%d checks, %d passed, %d failed"
          % (len(RESULTS), len(RESULTS) - len(failed), len(failed)))
    if failed:
        print("failed checks:")
        for label in failed:
            print("  - " + label)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
