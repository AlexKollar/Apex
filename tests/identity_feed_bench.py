#!/usr/bin/env python3
"""Bench for Chapter 0.9 Build D — Identity & Feed defaults + migrations.

Fidelity: integration bench against the REAL bridge.py Build D
functions (identity_feed_migrate / feed_settings /
_feed_settings_save / context_weight_settings /
_context_weight_settings_save / active_soul_text /
persona_prompt / rowsown_persona_block / rowsown_act), in
isolated ROOTs, house style (see persona_shards_bench.py).
The migration gates of slate §4.3 are benches here, not
aspirations: Soul byte-identical, reload-identical Feed
state for ON and OFF fixtures, OFF stays off while the
register becomes the identity, idempotence, the new-install
first run, and the #428 line (feature-on is the seat's
property; awareness is the turn's).

Usage: python3 tests/identity_feed_bench.py [bridge.py path]
Exit 0 = all pass; 1 = a failure (named).
"""
import hashlib, importlib.util, json, os, re, shutil, sys, tempfile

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

def load_bridge(src, tmp):
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("idbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod

def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()

def seed(mod, cfg, soul=None, rowsown_soul=None):
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f:
        json.dump(cfg, f)
    if soul is not None:
        with open(mod.SOUL_PATH, "w") as f:
            f.write(soul)
    if rowsown_soul is not None:
        with open(mod.ROWSOWN_SOUL_PATH, "w") as f:
            f.write(rowsown_soul)
    return mod.load_config()

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src); repo = os.path.dirname(src)
    html = read_page(repo)
    shipped_soul = open(os.path.join(repo, "config", "soul.md"), encoding="utf-8").read()

    print("D1: the shipped default Soul is written as her (§4.1)")
    check("D1: shipped soul.md is first person, her register",
          "I'm Navi" in shipped_soul and "Jinx if Jinx were a French hacker" in shipped_soul
          and "English is my first language" in shipped_soul)
    check("D1: shipped soul.md carries no neutral second-person default",
          "You are Navi" not in shipped_soul and "## Who you are" not in shipped_soul)
    check("D1: model id stays navi in the shipped soul's world",
          "Apex" in shipped_soul)

    print("D2: ON operator — migration maps ON->on, Light->context weight, Soul untouched")
    tmp = tempfile.mkdtemp(prefix="idbench-on-")
    mod = load_bridge(src, tmp)
    SOUL = "# Soul\nOPERATORSOUL: my own hand, unchanged by any build.\n"
    ROSOUL = "# Soul (Row's Own)\nPAGESOUL: the old swapped-in document.\n"
    cfg = seed(mod, {"rowsOwn": {"enabled": True}, "rowsOwnLight": {"enabled": True}},
               soul=SOUL, rowsown_soul=ROSOUL)
    soul_before, ro_before = sha(mod.SOUL_PATH), sha(mod.ROWSOWN_SOUL_PATH)
    rep = mod.identity_feed_migrate(cfg)
    check("D2: migration reports ok and carries the mapping",
          rep["ok"] and len(rep["mapping"]) == 3, str([r["to"] for r in rep["mapping"]]))
    after = mod.load_config()
    check("D2: reload-identical Feed state — ON operator's feed is ON after upgrade",
          mod.feed_settings(after)["enabled"] is True)
    check("D2: Light lands as contextWeight.light=True",
          mod.context_weight_settings(after)["light"] is True)
    check("D2: retired rows are inert history — tombstoned live (no enabled to read), values under identityMigration.legacy",
          after["rowsOwn"] == {"retired": True, "migratedTo": "feed.enabled"}
          and after["rowsOwnLight"] == {"retired": True, "migratedTo": "contextWeight.light"}
          and after["identityMigration"]["legacy"]["rowsOwn"] == {"enabled": True}
          and after["identityMigration"]["legacy"]["rowsOwnLight"] == {"enabled": True})
    check("D2: Soul byte-identical through migration (both documents)",
          sha(mod.SOUL_PATH) == soul_before and sha(mod.ROWSOWN_SOUL_PATH) == ro_before)
    check("D2: the active soul is the operator's one Soul — no swap, the page soul is not read",
          mod.active_soul_text(after) == SOUL)
    check("D2: ON operator's assembly carries her identity register",
          "Jinx were a French hacker" in mod.persona_prompt(after, "", "autonomous", "operator"))
    cfg_bytes = open(mod.CONFIG_PATH, "rb").read()
    rep2 = mod.identity_feed_migrate(mod.load_config())
    check("D2: migration is idempotent — second run changes nothing",
          rep2["alreadyMigrated"] is True and open(mod.CONFIG_PATH, "rb").read() == cfg_bytes)

    print("D3: OFF operator — sync stays off, register becomes the identity (both halves, one fixture)")
    tmp = tempfile.mkdtemp(prefix="idbench-off-")
    mod = load_bridge(src, tmp)
    cfg = seed(mod, {"rowsOwn": {"enabled": False}, "rowsOwnLight": {"enabled": False}}, soul=SOUL)
    soul_before = sha(mod.SOUL_PATH)
    mod.identity_feed_migrate(cfg)
    after = mod.load_config()
    check("D3: OFF stays off — feed sync remains off after upgrade + reload",
          mod.feed_settings(after)["enabled"] is False)
    check("D3: context weight lands light=False", mod.context_weight_settings(after)["light"] is False)
    check("D3: the OFF operator's Soul is byte-identical", sha(mod.SOUL_PATH) == soul_before)
    prompt = mod.persona_prompt(after, "", "autonomous", "operator")
    check("D3: the OFF operator's Navi answers in her own register anyway (identity, adopted Q7a)",
          "Jinx were a French hacker" in prompt and "putain" in prompt)
    check("D3: feed off means the page block is empty even when a turn pulls it",
          mod.rowsown_persona_block(after) == "")

    print("D4: existing operator who never flipped the toggle — effective OFF is honored")
    tmp = tempfile.mkdtemp(prefix="idbench-absent-")
    mod = load_bridge(src, tmp)
    cfg = seed(mod, {"operator_name": "Bench"}, soul=SOUL)
    mod.identity_feed_migrate(cfg)
    after = mod.load_config()
    check("D4: absent rowsOwn row maps to Feed OFF (their effective pre-upgrade state)",
          mod.feed_settings(after)["enabled"] is False)

    print("D5: new install first run — Feed present and on, her register from turn one")
    tmp = tempfile.mkdtemp(prefix="idbench-fresh-")
    mod = load_bridge(src, tmp)
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    rep = mod.identity_feed_migrate({}, fresh_install=True)
    after = mod.load_config()
    check("D5: fresh install migrates to Feed ON by default (§5.1)",
          rep["ok"] and mod.feed_settings(after)["enabled"] is True)
    check("D5: fresh install carries full context weight by default",
          mod.context_weight_settings(after)["light"] is False)
    prompt = mod.persona_prompt(after, "", "autonomous", "operator")
    check("D5: first turn's assembly is the new identity text (no Soul file yet)",
          "Jinx were a French hacker" in prompt and "I am Navi" in prompt)
    check("D5: the status-rail Feed button is not gated on any mode in the UI",
          "id='status-tab-feed'" in html and 'rowsOwnOn() ? "<button type=\'button\' role=\'tab\' id=\'status-tab-feed\'' not in html)

    print("D6: the Feed switch is switch-gated (flip, store, reload agree)")
    stood = mod._feed_settings_save(mod.load_config(), False)
    check("D6: Feed flip to off stands on a fresh load",
          stood is not None and mod.feed_settings(mod.load_config())["enabled"] is False)
    stood = mod._feed_settings_save(mod.load_config(), True)
    check("D6: Feed flip back to on stands on a fresh load",
          stood is not None and mod.feed_settings(mod.load_config())["enabled"] is True)
    stood = mod._context_weight_settings_save(mod.load_config(), True)
    check("D6: context-weight flip stands on a fresh load, and the Light alias reads the same state",
          stood is not None and mod.context_weight_settings(mod.load_config())["light"] is True
          and mod.rowsown_light_settings(mod.load_config())["enabled"] is True)

    print("D7: the #428 line holds in code — default-on widens no standing context")
    store = {"version": 1, "fetchedAt": 1, "prevFetchedAt": 0, "lastAttemptAt": 0,
             "syncState": "ok", "syncError": "", "pageText": "",
             "blob": {"posts": [{"text": "FEEDMARK42 a post about the tide", "vision": "", "ts": 1}]},
             "likedKeys": [], "reactedKeys": {}, "musings": [], "pendingWriteups": []}
    with open(mod.ROWSOWN_STORE_PATH, "w") as f:
        json.dump(store, f)
    cfg = mod.load_config()
    check("D7: feed ON at the seat (property of the seat)", mod.feed_settings(cfg)["enabled"] is True)
    p_idle = mod.persona_prompt(cfg, "", "autonomous", "operator")
    p_none = mod.persona_prompt(cfg, "", "autonomous", "operator", pulls=set())
    check("D7: a turn that does not pull the feed carries ZERO feed content in its assembly",
          "FEEDMARK42" not in p_idle and "FEEDMARK42" not in p_none)
    p_pull = mod.persona_prompt(cfg, "", "autonomous", "operator", pulls={"page"})
    check("D7: a turn that pulls the feed carries it", "FEEDMARK42" in p_pull)
    p_after = mod.persona_prompt(cfg, "", "autonomous", "operator")
    check("D7: the pulled feed content is evicted when the reply lands (next assembly is clean)",
          "FEEDMARK42" not in p_after)

    print("D8: no Row's Own control remains")
    r = mod.rowsown_act("toggle", {"enabled": True}, mod.load_config())
    check("D8: the retired toggle's act door refuses BY NAME and flips nothing",
          r["ok"] is False and r.get("retired") is True
          and mod.feed_settings(mod.load_config())["enabled"] is True)
    check("D8: no live rowsown-toggle / rowslight-toggle control in the UI",
          'id="rowsown-toggle"' not in html and "rowsown-toggle" not in html
          and "rowslight-toggle" not in html and "feed-toggle" in html
          and "contextweight-toggle" in html)
    check("D8: no UI copy frames Row's Own as a mode/toggle (settings cards)",
          "Row's Own Mode</h3>" not in html and "this is her spicy mode" not in html)
    check("D8: blur-until-consent is untouched in the feed surface",
          "rowsRevealed" in html and "blur" in html)

    print()
    failed = [l for l, ok in RESULTS if not ok]
    print("%d checks, %d passed, %d failed" % (len(RESULTS), len(RESULTS) - len(failed), len(failed)))
    if failed:
        for l in failed:
            print("  FAILED: " + l)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
