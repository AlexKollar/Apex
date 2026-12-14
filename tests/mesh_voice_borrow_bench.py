#!/usr/bin/env python3
"""Bench for v0.11.8e — the Mesh voice borrow: a seat with no
trained voice of its own renders Navi's voice from a lending
peer's F5 serve, over the signed Mesh door.

Fidelity: integration bench against the REAL bridge.py
functions, in isolated ROOTs, house style (see
founding_grant_bench.py / voice_lifecycle_bench.py). Two
bridge instances run in-process — a LENDER and a BORROWER —
each with a real Ed25519 identity minted by its own
mesh_ensure_identity, paired with each other through the real
card path (mesh_card -> mesh_parse_card -> mesh_add_peer).
The only stubbed legs are TRANSPORT (each module's
_mesh_request replaced with an in-process dispatcher that
signs with the CALLER module's real key and delivers to the
target module's real door handlers — mesh_handle_status /
mesh_handle_voice_render) and the F5 SERVE itself: a real
http.server on 127.0.0.1:8679 answering /health with the
pinned model hash and /render with a known WAV. The borrower
module's NAVI_F5_PORT is pointed at a dead port so its own
serve can never answer — any audio it produces arrived over
the Mesh, or from the second stub it is given in section C.

Sections (the v0.11.8e gate):
  A  caps carry the offer — mesh_capabilities advertises
     voiceRender, the sanitizer lets it survive, and the
     probe refresh lands it in the borrower's stored record,
     where _navi_mesh_offer reads exactly the lender.
  B  the borrow — synthesize_wav on the borrower returns the
     lender stub's WAV, byte for byte.
  C  route order — local-first renders locally, mesh-first
     renders from the lender, on the same stored config road.
  D  lend off — the lender's caps stop offering; a stale
     stored offer dials, meets the door's not-lending refusal,
     and the borrower falls back to its local road in the same
     call; with no local road the refusal is named.
  E  dark lender — an unreachable lender raises
     VoiceUnavailable naming the reachability cause.
  F  switch gate — render_route persists through
     save_voice_config, a fresh load agrees, and an unrelated
     save does not reset it or drop fallback_voice.

Usage: python3 tests/mesh_voice_borrow_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import io
import importlib.util
import json
import os
import shutil
import struct
import sys
import tempfile
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

RESULTS = []


def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label +
          (("  | " + evidence) if evidence else ""))


def load_bridge(src, tag):
    tmp = tempfile.mkdtemp(prefix="voiceborrow-%s-" % tag)
    dst = os.path.join(tmp, "bridge.py")
    shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location(
        "voiceborrow_%s" % tag, dst)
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


def wire(mod, routes, state):
    """Replace mod's transport with an in-process dispatcher to
    the target modules' real door handlers, signed with mod's
    own key — the network leg, and only the network leg,
    stubbed. state carries the bench's levers: "dark" makes
    every dial raise (section E); "voice_render_calls" counts
    invocations of the lender's voice-render door."""
    def fake_request(peer, method, path, body, request_id, timeout):
        if state.get("dark"):
            raise Exception("unreachable (bench transport)")
        target = routes.get(str(peer.get("nodeId") or ""))
        if target is None:
            raise Exception("unreachable (bench transport)")
        headers = mod.mesh_signed_headers(request_id, body)
        handler = FakeHandler(headers)
        if path == "/mesh/status":
            code, payload = target.mesh_handle_status(handler, body)
        elif path == "/mesh/voice-render":
            state["voice_render_calls"] = \
                state.get("voice_render_calls", 0) + 1
            code, payload = target.mesh_handle_voice_render(
                handler, body)
        else:
            raise Exception("no bench route for " + path)
        if code == "drop":
            raise mod._MeshDropped()
        return code, json.dumps(payload).encode()
    mod._mesh_request = fake_request


def make_wav(value, frames, rate=8000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(b"".join(
            struct.pack("<h", value if i % 2 == 0 else -value)
            for i in range(frames)))
    return buf.getvalue()


LENDER_WAV = make_wav(1000, 400)
LOCAL_WAV = make_wav(3000, 640)


class F5Stub:
    """A real HTTP stand-in for navi-f5-serve: /health answers
    with the pinned model hash, /render answers one known WAV
    with an audio/wav content type (the bridge's local render
    road refuses anything else)."""
    def __init__(self, port, wav, sha):
        self.wav = wav
        self.sha = sha
        self.render_hits = 0
        outer = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, code, body, ctype):
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                if self.path == "/health":
                    body = json.dumps({
                        "ok": True, "model_loaded": True,
                        "model_sha256": outer.sha}).encode()
                    self._send(200, body, "application/json")
                else:
                    self._send(404, b"{}", "application/json")

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                if n:
                    self.rfile.read(n)
                if self.path == "/render":
                    outer.render_hits += 1
                    self._send(200, outer.wav, "audio/wav")
                else:
                    self._send(404, b"{}", "application/json")

        self.server = ThreadingHTTPServer(("127.0.0.1", port), H)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever,
                         daemon=True).start()


def plant_voice_files(mod):
    d = mod.navi_voice_model_dir()
    os.makedirs(d, exist_ok=True)
    for name in mod.NAVI_VOICE_FILES:
        with open(os.path.join(d, name), "wb") as f:
            f.write(b"")


def remove_voice_files(mod):
    d = mod.navi_voice_model_dir()
    for name in mod.NAVI_VOICE_FILES:
        try:
            os.unlink(os.path.join(d, name))
        except OSError:
            pass


def set_lend(mod, on):
    cfg = mod.load_config()
    block = dict(cfg.get("mesh") or {})
    lend = dict(block.get("lend") or {})
    lend["enabled"] = on
    block["lend"] = lend
    cfg["mesh"] = block
    mod.save_config(cfg)


def peer_rec(mod, nid):
    cfg = mod.load_config()
    ms = mod.mesh_settings(cfg)
    return next((p for p in ms["borrow"]["peers"]
                 if str(p.get("nodeId") or "") == nid), None)


def pair(mod, other):
    """Pair mod with other through the real card path. The card
    is minted by other's own mesh_card, then stripped of its
    capabilities — the pre-offer card shape — so the ONLY road
    the voiceRender offer can travel in this bench is the
    section-A probe refresh."""
    card = other.mesh_card(other.load_config())
    card["capabilities"] = {}
    if not card.get("addresses"):
        card["addresses"] = ["127.0.0.1"]
    peer, err = mod.mesh_parse_card(json.dumps(card))
    if peer is None:
        return err
    return mod.mesh_add_peer(mod.load_config(), peer)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src)

    # --- Setup: two seats, real identities, real pairing -----
    print("setup: lender + borrower, minted, paired, stub serve up")
    lender, lender_tmp = load_bridge(src, "lender")
    borrower, borrower_tmp = load_bridge(src, "borrower")
    seed(lender, mesh_seed("Lender", lend_on=True))
    seed(borrower, mesh_seed("Borrower", lend_on=False))
    ok, err = lender.mesh_ensure_identity(lender.load_config())
    check("setup: lender identity minted", ok, err)
    ok, err = borrower.mesh_ensure_identity(borrower.load_config())
    check("setup: borrower identity minted", ok, err)
    ok, err = lender.mesh_ensure_cert()
    check("setup: lender Mesh certificate minted", ok, err)
    ok, err = borrower.mesh_ensure_cert()
    check("setup: borrower Mesh certificate minted", ok, err)
    lender_id = lender.mesh_node_id()
    borrower_id = borrower.mesh_node_id()
    check("setup: distinct node ids", bool(lender_id and borrower_id)
          and lender_id != borrower_id)

    # The lender's trained voice is HOME (files present); the
    # borrower has none — that asymmetry is the whole bench.
    plant_voice_files(lender)
    check("setup: lender hears her voice at home",
          lender._navi_voice_any_home() is True)
    check("setup: borrower has no local voice",
          borrower._navi_voice_any_home() is False)

    # The F5 stub stands on the lender's real port. The borrower
    # module is pointed at a dead port so its own serve can
    # never answer: borrowed audio is the only audio it can get.
    pin = lender.NAVI_VOICE_FILES["navi-voice-1.0.0.pt"][0]
    stub = F5Stub(lender.NAVI_F5_PORT, LENDER_WAV, pin or "")
    borrower.NAVI_F5_PORT = 8791
    check("setup: lender's F5 serve reads healthy against the pin",
          bool(lender._f5_serve_health()))
    check("setup: borrower's own serve is dark (dead port)",
          borrower._f5_serve_health() is None)

    err = pair(borrower, lender)
    check("setup: borrower paired the lender (real card path)",
          err == "", err)
    err = pair(lender, borrower)
    check("setup: lender paired the borrower (the door's auth list)",
          err == "", err)
    lender_rec = peer_rec(borrower, lender_id)
    check("setup: borrower's lender record stands, canBorrow on",
          lender_rec is not None
          and lender_rec.get("canBorrow") is True)

    state = {"dark": False, "voice_render_calls": 0}
    wire(borrower, {lender_id: lender}, state)

    # The borrower's voice stands on the trained engine.
    borrower.save_voice_config({"tts_engine": "navi"})
    bcfg = borrower.load_config()
    vc = borrower.voice_config(bcfg)
    check("setup: borrower voice_config resolves the trained engine",
          vc["tts_engine"] == "navi" and vc["enabled"] is True,
          str(vc.get("tts_engine")))

    # --- A: caps carry the offer ------------------------------
    print("A: caps carry the offer")
    lcaps = lender.mesh_capabilities(lender.load_config())
    check("A1: lender's own capabilities advertise voiceRender "
          "(lend on, files home, serve healthy)",
          lcaps["caps"]["voiceRender"] is True,
          str(lcaps["caps"]))
    sanitized = borrower._mesh_caps_sanitize(lcaps)
    check("A2: the borrower's sanitizer lets voiceRender survive",
          sanitized is not None
          and sanitized["caps"]["voiceRender"] is True)
    check("A3: before the refresh, no offer stands on record "
          "(the pairing card carried no caps)",
          borrower._navi_mesh_offer(borrower.load_config()) == [])
    status, perr = borrower.mesh_probe_peer(lender_rec, force=True)
    check("A4: the status probe reaches the lender's real door",
          status is not None and status.get("ok") is True, perr)
    live = borrower._mesh_caps_sanitize(
        (status or {}).get("capabilities"))
    cfg = borrower.load_config()
    raw_peers = cfg["mesh"]["borrow"]["peers"]
    for p in raw_peers:
        if str(p.get("nodeId") or "") == lender_id:
            p["capabilities"] = live
    borrower.save_config(cfg)
    offers = borrower._navi_mesh_offer(borrower.load_config())
    check("A5: after the probe refresh, the offer names exactly "
          "the lender",
          [p["nodeId"] for p in offers] == [lender_id],
          str([p.get("name") for p in offers]))

    # --- B: the borrow ----------------------------------------
    print("B: the borrow")
    t0 = time.time()
    try:
        audio = borrower.synthesize_wav("A borrowed line.", vc)
        borrow_err = ""
    except Exception as e:
        audio, borrow_err = None, str(e)
    wall = time.time() - t0
    check("B1: the borrower synthesized the line", audio is not None,
          borrow_err)
    check("B2: the audio IS the lender stub's WAV, byte for byte",
          audio == LENDER_WAV,
          "%d bytes vs %d expected" % (len(audio or b""),
                                       len(LENDER_WAV)))
    print("  borrowed-render wall time: %.3fs" % wall)

    # --- C: route order ---------------------------------------
    print("C: route order")
    local_stub = F5Stub(0, LOCAL_WAV, pin or "")
    plant_voice_files(borrower)
    borrower.NAVI_F5_PORT = local_stub.port
    borrower.save_voice_config({"render_route": "local-first"})
    vc_local = borrower.voice_config(borrower.load_config())
    try:
        audio = borrower.synthesize_wav("A local line.", vc_local)
        route_err = ""
    except Exception as e:
        audio, route_err = None, str(e)
    check("C1: local-first renders on the borrower's own serve",
          audio == LOCAL_WAV, route_err)
    borrower.save_voice_config({"render_route": "mesh-first"})
    vc_mesh = borrower.voice_config(borrower.load_config())
    try:
        audio = borrower.synthesize_wav("A borrowed line.", vc_mesh)
        route_err = ""
    except Exception as e:
        audio, route_err = None, str(e)
    check("C2: mesh-first renders from the lender, same seat",
          audio == LENDER_WAV, route_err)
    vc = vc_mesh

    # --- D: lend off ------------------------------------------
    print("D: lend off — the stale offer meets the named refusal")
    set_lend(lender, False)
    lcaps = lender.mesh_capabilities(lender.load_config())
    check("D1: with lending off, the lender's caps stop offering",
          lcaps["caps"]["voiceRender"] is False,
          str(lcaps["caps"]))
    calls_before = state["voice_render_calls"]
    try:
        audio = borrower.synthesize_wav("A borrowed line.", vc)
        lend_err = ""
    except Exception as e:
        audio, lend_err = None, str(e)
    check("D2: the borrower fell back to its local road in the "
          "same call", audio == LOCAL_WAV, lend_err)
    check("D3: the lender door WAS dialed (the stale offer was "
          "believed until the door answered)",
          state["voice_render_calls"] > calls_before,
          "%d door calls" % (state["voice_render_calls"]
                             - calls_before))
    remove_voice_files(borrower)
    borrower.NAVI_F5_PORT = 8791
    try:
        audio = borrower.synthesize_wav("A borrowed line.", vc)
        lend_err, raised = "", None
    except borrower.VoiceUnavailable as e:
        audio, lend_err, raised = None, str(e), e
    except Exception as e:
        audio, lend_err, raised = None, str(e), None
    check("D4: no local road — VoiceUnavailable is raised",
          raised is not None, lend_err)
    check("D5: the refusal is named: not-lending",
          "not-lending" in lend_err, lend_err)

    # --- E: dark lender ---------------------------------------
    print("E: dark lender")
    set_lend(lender, True)
    state["dark"] = True
    try:
        audio = borrower.synthesize_wav("A borrowed line.", vc)
        dark_err, raised = "", None
    except borrower.VoiceUnavailable as e:
        audio, dark_err, raised = None, str(e), e
    except Exception as e:
        audio, dark_err, raised = None, str(e), None
    finally:
        state["dark"] = False
    check("E1: a dark lender yields no audio, only the named "
          "refusal", raised is not None and audio is None, dark_err)
    check("E2: the cause names reachability",
          "unreachable" in dark_err
          or "could not be reached" in dark_err
          or "could not be borrowed" in dark_err, dark_err)

    # --- F: switch gate (voice route) -------------------------
    print("F: switch gate — the render route persists")
    borrower.save_voice_config({"render_route": "local-first"})
    with open(borrower.CONFIG_PATH) as f:
        raw = json.load(f)
    check("F1: the written file carries tts.render_route",
          (raw.get("voice") or {}).get("tts", {}).get(
              "render_route") == "local-first",
          str((raw.get("voice") or {}).get("tts")))
    fresh = borrower.voice_config(borrower.load_config())
    check("F2: a fresh voice_config load agrees",
          fresh["render_route"] == "local-first",
          str(fresh["render_route"]))
    borrower.save_voice_config({"rate": 1.2})
    with open(borrower.CONFIG_PATH) as f:
        raw = json.load(f)
    tts = (raw.get("voice") or {}).get("tts", {})
    fresh = borrower.voice_config(borrower.load_config())
    check("F3: an unrelated save leaves the route standing",
          tts.get("render_route") == "local-first"
          and fresh["render_route"] == "local-first",
          str(tts.get("render_route")))
    check("F4: fallback_voice survives in the file and the load",
          bool(tts.get("fallback_voice"))
          and fresh.get("fallback_voice") == tts.get(
              "fallback_voice"),
          str(tts.get("fallback_voice")))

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
