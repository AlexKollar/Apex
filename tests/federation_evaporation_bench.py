#!/usr/bin/env python3
"""Bench for #489 — federation admissions evaporating under a
sync round's stale config snapshot.

Fidelity: this is an integration bench against the REAL
bridge.py functions, not a mock of them. The repo's bridge.py
is copied into a throwaway directory (so its ROOT — and with
it the config file, the Mesh keys, the federation audit —
live and die in the temp dir), imported as a module, and the
scenarios drive the same calls the bridge itself makes:

  * the sync round's snapshot is a plain load_config() taken
    before the act, exactly as sync_round holds it;
  * the admit / expel / deny are federation_act itself, at the
    desk door (via_dhd=False), badge-free as the desk is;
  * the deck apply is _sync_apply_deck itself, fed a fetched
    set carrying one real pairing-card PNG (rendered by
    _mesh_card_png_render, parsed back by parse_mesh_card_png);
  * the knock is written with the same _federation_save the
    Mesh roster door's join branch performs;
  * every verdict is read back from a FRESH load_config() —
    the act, the stored state, and a fresh load must agree
    (the switch-gate three-way contract).

What it does NOT do: no HTTP, no live bridge process, no
network fetch — the round's network leg is represented by
the snapshot's age, which is the whole defect. A pass here
is a bench pass; the field proof is a real seat knocking
after the fix ships.

Usage: python3 tests/federation_evaporation_bench.py [bridge.py path]
Exit code 0 = every check passed; 1 = at least one failed
(on the unfixed code, S1/S2/S3/S4/S6 fail — that failure IS
the reproduction of the field defect).
"""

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


def load_bridge(src):
    tmp = tempfile.mkdtemp(prefix="fedbench-")
    dst = os.path.join(tmp, "bridge.py")
    shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("fedbench_bridge", dst)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod, tmp


def make_node(mod, tmp, name, addr):
    """A fabricated node's pairing card, with a real Ed25519
    keypair behind it (openssl, the same tool the bridge uses).
    The cert fingerprint is the pubkey DER hash — shape-valid;
    mesh_parse_card checks the shape, as it does in the field."""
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


def fed_of(mod):
    cfg = mod.load_config()
    feds = mod.federation_settings(cfg)
    return cfg, feds, feds[0]


def roster_ids(mod):
    _c, _f, fed = fed_of(mod)
    return [str(m.get("nodeId") or "")
            for m in mod._fed_roster_members(fed)]


def roster_version(mod):
    _c, _f, fed = fed_of(mod)
    return mod._fed_roster_version(fed)


def pending_ids(mod):
    _c, _f, fed = fed_of(mod)
    return [str(p.get("nodeId") or "")
            for p in (fed.get("pendingJoins") or [])]


def peer_rec(mod, nid):
    cfg = mod.load_config()
    ms = mod.mesh_settings(cfg)
    return next((p for p in ms["borrow"]["peers"]
                 if str(p.get("nodeId") or "") == nid), None)


def ensure_admitted(mod, fid, card):
    """Put the joiner on the roster through the real acts,
    whatever state earlier scenarios left behind (on the
    unfixed code S1's evaporation means S2 must re-admit
    before it can expel — the re-admit is part of the story,
    not a workaround)."""
    if card["nodeId"] in roster_ids(mod):
        return
    if card["nodeId"] not in pending_ids(mod):
        knock(mod, fid, card)
    mod.federation_act({"act": "admit", "fedinetId": fid,
                        "nodeId": card["nodeId"]})


def knock(mod, fid, card):
    """The Mesh roster door's join write, mirrored line for
    line from mesh_handle_roster's join branch: the knock is
    appended to the fedinet's pendingJoins and the slice is
    saved through _federation_save on a fresh load."""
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


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)
    with open(src, "rb") as f:
        src_sha = hashlib.sha256(f.read()).hexdigest()[:16]
    print("bridge under bench: %s (sha256 %s)" % (src, src_sha))
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)

    # --- Setup: a gateway with a minted identity -------------
    seed = {
        "mesh": {"enabled": True, "role": "both", "nodeName": "BenchGate",
                 "borrow": {"enabled": True, "graceMs": 2000, "peers": []},
                 "lend": {"enabled": False, "maxSharePercent": 25,
                          "maxGenerationsPerHour": 20,
                          "perPeerPerHour": 10, "idleOnly": True,
                          "idleAfterSeconds": 60},
                 "port": 8765, "nodeId": "", "ledger": True,
                 "ledgerInBackup": False},
        "operator_name": "Bench",
    }
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump(seed, f, indent=2)
    cfg = mod.load_config()
    ok, err = mod.mesh_ensure_identity(cfg)
    check("setup: gateway identity minted", ok, err)
    res = mod.federation_act({"act": "found", "name": "Bench Mesh",
                              "confirm": "found Bench Mesh"})
    check("setup: fedinet founded", res.get("ok") is True,
          str(res.get("error") or res.get("sentence") or ""))
    _c, _f, fed = fed_of(mod)
    fid = fed["id"]
    own_id = fed["gatewayNodeId"]

    # Three standing members, seated as peers and carried on
    # the roster — the field's v7 shape (gateway + members).
    members = [make_node(mod, tmp, "Member%s" % i, "192.0.2.%d" % (10 + i))
               for i in range(3)]
    for i, card in enumerate(members):
        peer, perr = mod.mesh_parse_card(json.dumps(card))
        check("setup: member card %d parses" % i, peer is not None, perr)
        mod.mesh_add_peer(mod.load_config(), peer)
    cfg = mod.load_config()
    feds = mod.federation_settings(cfg)
    idx, fed = mod._fed_find(feds, fid)
    fed = dict(fed)
    roster = dict(fed.get("roster") or {})
    entries = list(roster.get("members") or [])
    for i, card in enumerate(members):
        peer, _e = mod.mesh_parse_card(json.dumps(card))
        entries.append(mod._fed_member_entry(cfg, peer, i + 2,
                                             int(time.time())))
    roster["members"] = entries
    fed["roster"] = roster
    feds[idx] = fed
    mod._fed_gateway_publish(mod.load_config(),
                             mod.federation_settings(mod.load_config()),
                             fed)
    check("setup: roster carries gateway + 3 members",
          len(roster_ids(mod)) == 4 and own_id in roster_ids(mod),
          "version %d, members %s" % (roster_version(mod),
                                      [i[:8] for i in roster_ids(mod)]))

    joiner = make_node(mod, tmp, "rowhouse", "192.0.2.99")
    jid = joiner["nodeId"]
    knock(mod, fid, joiner)
    check("setup: joiner knock is pending", jid in pending_ids(mod))
    base_version = roster_version(mod)

    # --- S1: the field reproduction --------------------------
    # A sync round loads its snapshot; while the round is in
    # flight (fetch/apply), the operator admits the knock;
    # then the round's deck apply saves from its snapshot.
    print("S1: admit lands mid-round; the round's deck apply saves")
    stale = mod.load_config()
    res = mod.federation_act({"act": "admit", "fedinetId": fid,
                              "nodeId": jid})
    check("S1: admit act answers ok", res.get("ok") is True,
          str(res.get("error") or res.get("sentence") or ""))
    check("S1: admit persisted before the round saves",
          jid in roster_ids(mod)
          and roster_version(mod) == base_version + 1
          and jid not in pending_ids(mod)
          and (peer_rec(mod, jid) or {}).get("autoPaired") is True,
          "roster v%d" % roster_version(mod))
    deck_peer = make_node(mod, tmp, "DeckPeer", "192.0.2.77")
    png = mod._mesh_card_png_render(deck_peer, "pairing")
    fetched = {"files": {
        mod.SYNC_PREFIX + "deck-index.json":
            json.dumps({"cards/peer-deck.png":
                        {"sha": "0" * 64, "mtime": 1}}).encode(),
        mod.SYNC_PREFIX + "deck/cards/peer-deck.png": bytes(png),
    }}
    summary = {"cardsImported": 0, "deckFilesPulled": 0, "eyes": []}
    mod._sync_apply_deck(stale, fetched, summary)
    check("S1: the deck's pairing card still applied",
          peer_rec(mod, deck_peer["nodeId"]) is not None
          and summary["cardsImported"] >= 1,
          "cardsImported=%d" % summary["cardsImported"])
    check("S1: THE ADMIT SURVIVES the round's save",
          jid in roster_ids(mod)
          and roster_version(mod) == base_version + 1,
          "roster v%d members %s" % (roster_version(mod),
                                     [i[:8] for i in roster_ids(mod)]))
    check("S1: the consumed knock stays consumed",
          jid not in pending_ids(mod))
    check("S1: the admitted peer record survives",
          (peer_rec(mod, jid) or {}).get("autoPaired") is True)

    # --- S2: expel vs a late raw stale save ------------------
    print("S2: expel lands; a slow writer's stale snapshot saves after")
    ensure_admitted(mod, fid, joiner)
    check("S2: joiner on the roster before the expel",
          jid in roster_ids(mod))
    stale2 = mod.load_config()
    res = mod.federation_act({"act": "expel", "fedinetId": fid,
                              "nodeId": jid})
    check("S2: expel act answers ok", res.get("ok") is True,
          str(res.get("error") or res.get("sentence") or ""))
    check("S2: expel persisted", jid not in roster_ids(mod))
    mod.save_config(stale2)
    check("S2: THE EXPEL SURVIVES the stale save",
          jid not in roster_ids(mod),
          "roster v%d" % roster_version(mod))

    # --- S3: a knock landing mid-round is not erased ---------
    # A second joiner, so the scenario stands on its own
    # whatever the earlier ones left behind.
    print("S3: a knock lands; a stale snapshot saves after it")
    joiner2 = make_node(mod, tmp, "parrot", "192.0.2.98")
    j2id = joiner2["nodeId"]
    stale3 = mod.load_config()
    knock(mod, fid, joiner2)
    check("S3: knock persisted", j2id in pending_ids(mod))
    mod.save_config(stale3)
    check("S3: THE KNOCK SURVIVES the stale save",
          j2id in pending_ids(mod))

    # --- S4: a denied knock does not resurrect ---------------
    print("S4: deny lands; a stale snapshot (holding the knock) saves")
    if j2id not in pending_ids(mod):
        # On the unfixed code S3's stale save already erased
        # the knock; knock again so the deny has its knock and
        # the snapshot below genuinely holds it.
        knock(mod, fid, joiner2)
    check("S4: knock pending before the deny", j2id in pending_ids(mod))
    stale4 = mod.load_config()
    res = mod.federation_act({"act": "deny", "fedinetId": fid,
                              "nodeId": j2id})
    check("S4: deny act answers ok", res.get("ok") is True,
          str(res.get("error") or res.get("sentence") or ""))
    check("S4: deny persisted", j2id not in pending_ids(mod))
    mod.save_config(stale4)
    check("S4: THE DENY SURVIVES the stale save",
          j2id not in pending_ids(mod))

    # --- S5: the departure sweep, both ways ------------------
    print("S5: federation_apply keeps a member's record, sweeps a departed one")
    knock(mod, fid, joiner)
    res = mod.federation_act({"act": "admit", "fedinetId": fid,
                              "nodeId": jid})
    check("S5: re-admit answers ok", res.get("ok") is True,
          str(res.get("error") or res.get("sentence") or ""))
    mod.federation_apply(mod.load_config())
    check("S5: sweep keeps the admitted member's peer record",
          peer_rec(mod, jid) is not None)
    res = mod.federation_act({"act": "expel", "fedinetId": fid,
                              "nodeId": jid})
    check("S5: expel answers ok", res.get("ok") is True)
    mod.federation_apply(mod.load_config())
    check("S5: sweep removes the departed node's federation record",
          peer_rec(mod, jid) is None)

    # --- S6: novel writers still win; unrelated keys land ----
    print("S6: honest mutations and unrelated keys are not refused")
    stale6 = mod.load_config()
    cfg = mod.load_config()
    feds = mod.federation_settings(cfg)
    idx, fed = mod._fed_find(feds, fid)
    fed = dict(fed)
    flipped = not fed.get("lendToNew")
    fed["lendToNew"] = flipped
    feds[idx] = fed
    mod._federation_save(cfg, feds)
    q_card = make_node(mod, tmp, "FreshPeer", "192.0.2.55")
    q_peer, _e = mod.mesh_parse_card(json.dumps(q_card))
    mod.mesh_add_peer(mod.load_config(), q_peer)
    stale6["benchSetting"] = {"landed": True}
    mod.save_config(stale6)
    disk = mod.load_config()
    _c, _f, fed_now = fed_of(mod)
    check("S6: the stale writer's own unrelated key lands",
          disk.get("benchSetting") == {"landed": True})
    check("S6: the fresh federation mutation stands",
          fed_now.get("lendToNew") is flipped)
    check("S6: the fresh mesh mutation stands",
          peer_rec(mod, q_card["nodeId"]) is not None)

    # --- S7: one object, two saves — the re-stamp holds ------
    # A writer that loads once and saves twice through the
    # same dict (mesh_add_peer saves its cfg itself) must not
    # be judged stale against its OWN first save: save_config
    # re-stamps the saver's base to what it wrote.
    print("S7: load once, add two peers through the same config object")
    solo = mod.load_config()
    a_card = make_node(mod, tmp, "SoloA", "192.0.2.61")
    b_card = make_node(mod, tmp, "SoloB", "192.0.2.62")
    a_peer, _e = mod.mesh_parse_card(json.dumps(a_card))
    b_peer, _e = mod.mesh_parse_card(json.dumps(b_card))
    mod.mesh_add_peer(solo, a_peer)
    mod.mesh_add_peer(solo, b_peer)
    check("S7: both sequential adds through one object persist",
          peer_rec(mod, a_card["nodeId"]) is not None
          and peer_rec(mod, b_card["nodeId"]) is not None)

    failed = [label for label, ok_ in RESULTS if not ok_]
    print("\n%d checks, %d passed, %d failed"
          % (len(RESULTS), len(RESULTS) - len(failed), len(failed)))
    if failed:
        print("failed checks:")
        for label in failed:
            print("  - " + label)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
