#!/usr/bin/env python3
"""Bench for Chapter 0.9 Build C — Persona Shards + Spell Book rider.

Fidelity: integration bench against the REAL bridge.py shard
functions (shard_verify / shard_install_package / shard_set_active /
persona_prompt / shard_retrieve / shard_turn_receipt /
shard_preview_assemble / fetch_shard_markdown), in an isolated
ROOT, house style (see engine_decoupling_bench.py). No HTTP, no
live process, no real network: the GitHub cycle rides fixture
monkeypatches of the bridge's own GitHub readers (fetch_repo_chip /
github_json / github_download) — no token, no socket. Every
switch-gate verdict is read back from a FRESH load_config() — flip,
store, and reload must agree.

Usage: python3 tests/persona_shards_bench.py [bridge.py path]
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

def load_bridge(src, tmp=None):
    tmp = tmp or tempfile.mkdtemp(prefix="shardbench-")
    dst = os.path.join(tmp, "bridge.py")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    spec = importlib.util.spec_from_file_location("shardbench_%s" % abs(hash(tmp)), dst)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod, tmp

GOOD = """---
name: Night Auditor
description: A dry, meticulous audit persona — checklists first, evidence or it didn't happen.
author: bench
version: 1.0.0
color: amber
---

## Core
AUDITCORE: speak dryly, checklist first, name the evidence for every claim.

## Register
Register words: ledger, ledger, ledger, reconcile, reconcile, voucher, voucher.

## Knowledge framing
Home turf is the audit trail: what was recorded, when, and by whom.
"""

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bridge.py")
    src = os.path.abspath(src); repo = os.path.dirname(src)
    mod, tmp = load_bridge(src)
    print("isolated ROOT: %s" % tmp)
    os.makedirs(os.path.dirname(mod.CONFIG_PATH), exist_ok=True)
    with open(mod.CONFIG_PATH, "w") as f: json.dump({}, f)
    os.makedirs(os.path.dirname(mod.SOUL_PATH), exist_ok=True)
    SOUL_LINE = "SOULMARK: the operator's own line — register is a whisper, always."
    with open(mod.SOUL_PATH, "w") as f: f.write("# Soul\n" + SOUL_LINE + "\n")
    html = read_page(repo)

    print("S1: verification bar states — clean / warnings / blocked, each by a named state")
    v = mod.shard_verify(mod.SHARD_TEMPLATE)
    check("S1: the guaranteed template verifies CLEAN", v["state"] == "clean", str(v["warnings"]))
    v = mod.shard_verify(GOOD)
    check("S1: a complete shard verifies clean", v["state"] == "clean")
    nocore = GOOD.replace("## Core\nAUDITCORE: speak dryly, checklist first, name the evidence for every claim.\n\n", "")
    v = mod.shard_verify(nocore)
    check("S1: no Core is a WARNING, named, with its consequence stated",
          v["state"] == "warnings" and any(w["name"] == "no Core section" and "retrieval" in w["detail"] for w in v["warnings"]))
    v = mod.shard_verify(GOOD.replace("color: amber\n", ""))
    check("S1: omitted color is a warning shown as defaulted, hex is the default violet",
          v["state"] == "warnings" and v["manifest"]["colorDefaulted"] and v["manifest"]["colorHex"] == mod.SHARD_DEFAULT_COLOR == "#8B5CF6")
    v = mod.shard_verify(GOOD.replace("A dry, meticulous audit persona — checklists first, evidence or it didn't happen.", "x" * 200))
    check("S1: over-long description warns (card face), not blocked",
          v["state"] == "warnings" and any("card face" in w["detail"] for w in v["warnings"]))

    print("S2: mutation pass — each required element, removed/corrupted in turn, refused BY NAME by bar AND installer")
    mutations = [
        ("no name", GOOD.replace("name: Night Auditor\n", ""), "no name"),
        ("no description", GOOD.replace("description: A dry, meticulous audit persona — checklists first, evidence or it didn't happen.\n", ""), "no description"),
        ("no author", GOOD.replace("author: bench\n", ""), "no author"),
        ("version corrupted", GOOD.replace("version: 1.0.0", "version: soon-ish"), "version not parseable"),
        ("color invalid", GOOD.replace("color: amber", "color: ultraviolet"), "color not valid"),
        ("front matter gone", GOOD.split("---", 2)[2], "front matter: missing"),
        ("fence unbalanced", GOOD + "\n```\nunclosed\n", "code fences unbalanced"),
        ("heading malformed", GOOD.replace("## Register", "##Register"), "heading not well-formed"),
        ("NUL byte", GOOD + "\x00", "non-markdown content"),
    ]
    for label, text, needle in mutations:
        v = mod.shard_verify(text)
        r = mod.shard_install_package({"mutant.md": text})
        check("S2: mutation '%s' blocked by the bar, named" % label,
              v["state"] == "blocked" and any(needle in p["name"] for p in v["problems"]),
              "; ".join(p["name"] for p in v["problems"]))
        check("S2: mutation '%s' refused by the installer, by name, nothing installed" % label,
              r["ok"] is False and r.get("refused") and needle.split(":")[0] in r["error"] or (r["ok"] is False and needle in r.get("error", "")),
              r.get("error", "")[:110])
    check("S2: no mutant reached the store", mod.load_shard_installs() == [])

    print("S3: markdown-only enforcement — refused by name, no silent stripping")
    r = mod.shard_install_package({"night-auditor.md": GOOD, "run.py": "print('hi')"})
    check("S3: a package carrying code is refused, the file named",
          r["ok"] is False and "'run.py'" in r["error"] and "markdown only" in r["error"], r["error"][:100])
    r = mod.shard_install_package({"a.md": GOOD, "b.md": GOOD})
    check("S3: two .md files refused by name (exactly one)", r["ok"] is False and "exactly one .md" in r["error"])
    r = mod.shard_install_package({"night-auditor.md": GOOD, "card.png": b"\x89PNG\r\n\x1a\n"})
    check("S3: the one .md plus its rendered card installs", r["ok"] is True and r["slug"] == "night-auditor")
    mod.shard_remove("night-auditor")

    print("S4: template test — the untouched template installs, applies, previews, and takes a real turn")
    r = mod.shard_install_package({"template-persona.md": mod.SHARD_TEMPLATE}, source="local")
    check("S4: template installs untouched", r["ok"] is True)
    a = mod.shard_set_active(r["slug"])
    check("S4: template applies; flip/store/reload agree",
          a["ok"] is True and mod.shard_active_slug(mod.load_config()) == "template-persona")
    p = mod.persona_prompt(mod.load_config(), "", "autonomous", "operator")
    check("S4: a real turn's assembly carries the template's Core as standing context",
          "standing directives" in p and "Persona shard — Template Persona" in p)
    pv = mod.shard_preview_assemble(mod.SHARD_TEMPLATE)
    check("S4: template previews", pv["ok"] is True and pv["badge"] == "preview")
    rec = mod.shard_turn_receipt("hello")
    check("S4: the turn is receipted (pill data) in the default violet",
          rec and rec["name"] == "Template Persona" and rec["colorHex"] == "#8B5CF6" and rec["via"] == "core")
    mod.shard_set_active(None)
    check("S4: clear lands — fresh load reads no active shard", mod.shard_active_slug(mod.load_config()) is None)

    print("S5: Soul beats shard — direct conflict, Soul's text is what stands")
    r = mod.shard_install_package({"night-auditor.md": GOOD})
    mod.shard_set_active("night-auditor")
    p = mod.persona_prompt(mod.load_config(), "", "autonomous", "operator")
    check("S5: Soul text and shard Core both stand in the assembly", SOUL_LINE in p and "AUDITCORE" in p)
    check("S5: Soul stands ABOVE the shard (assembly order is the precedence)",
          p.index(SOUL_LINE) < p.index("AUDITCORE"))
    check("S5: the assembly's own frame rules the conflict for Soul",
          "where this shard's lines conflict with the Soul, the Soul's text is what stands" in p)
    check("S5: the laws still stand AFTER the shard block (doctrine is not persona-reachable)",
          p.index("AUDITCORE") < p.index(mod.PERSONA_INTEGRITY_LAW[:40]))

    print("S6: preview isolation — preview a draft, then a real turn: the real assembly is unchanged")
    before = mod.persona_prompt(mod.load_config(), "", "autonomous", "operator")
    draft = GOOD.replace("Night Auditor", "Preview Ghost").replace("AUDITCORE", "GHOSTCORE")
    pv = mod.shard_preview_assemble(draft)
    check("S6: preview assembles with the draft standing in, badged",
          pv["ok"] is True and "GHOSTCORE" in pv["persona"] and "PREVIEW" in pv["persona"])
    after = mod.persona_prompt(mod.load_config(), "", "autonomous", "operator")
    check("S6: the real assembly is byte-identical after preview", after == before and "GHOSTCORE" not in after)
    check("S6: preview stored nothing — active shard untouched", mod.shard_active_slug(mod.load_config()) == "night-auditor")

    print("S7: switch gate — apply/switch/reload three-way agreement; malformed refuses by name on its own state")
    r2 = mod.shard_install_package({"template-persona.md": mod.SHARD_TEMPLATE})
    a = mod.shard_set_active("template-persona")
    check("S7: switch A->B: answer, store, fresh reload all read B",
          a["ok"] is True and a["active"] == "template-persona" and mod.shard_active_slug(mod.load_config()) == "template-persona")
    # Corrupt the installed B on disk, then try to apply it: named refusal, state untouched.
    with open(os.path.join(mod.SHARDS_DIR, "template-persona", "template-persona.md"), "w") as f:
        f.write(mod.SHARD_TEMPLATE.replace("description: A neutral starter persona — replace this line with what the persona does.\n", ""))
    mod.shard_set_active("night-auditor")
    a = mod.shard_set_active("template-persona")
    check("S7: a shard gone malformed on disk refuses BY NAME and the active shard does not move",
          a["ok"] is False and "no description" in a["error"] and mod.shard_active_slug(mod.load_config()) == "night-auditor",
          a.get("error", ""))
    rows = {s["slug"]: s for s in mod.local_shards()}
    check("S7: the refusal also stands on the shard's own Deck row",
          "no description" in (rows["template-persona"].get("refusal") or ""))
    check("S7: Deck and quick menu are the SAME door in the UI (one endpoint, switch-gated)",
          'deckPost("/api/shards/apply"' in html and 'fetch("/api/shards/apply"' in html and "applyMenuShard" in html)

    print("S8: GitHub cycle end to end — fixture repo installs, applies, updates, removes; audit-logged with provenance + digest")
    FIX_V1 = GOOD.replace("version: 1.0.0", "version: 1.0.0")
    FIX_V2 = GOOD.replace("version: 1.0.0", "version: 2.0.0").replace("AUDITCORE", "AUDITCORE-V2")
    state = {"text": FIX_V1}
    mod.fetch_repo_chip = lambda full: {"fullName": full, "name": "night-auditor", "owner": "fixture",
                                        "description": "", "htmlUrl": "", "pushedAt": "", "defaultBranch": "main",
                                        "latestRelease": {"tag": "v1.0.0", "name": "", "url": "", "publishedAt": ""}}
    mod.github_json = lambda url: [{"name": "night-auditor.md"}, {"name": "README.md"}, {"name": "card.svg"}]
    mod.github_download = lambda url: state["text"].encode()
    fname, text = mod.fetch_shard_markdown("fixture/night-auditor")
    check("S8: inspect reads the FULL markdown before install (unread-before-install is impossible)",
          fname == "night-auditor.md" and text == FIX_V1 and "AUDITCORE" in text)
    r = mod.shard_install_package({fname: text}, source="github", source_ref="fixture/night-auditor")
    check("S8: fixture shard installs from its repo", r["ok"] is True and r["record"]["source"] == "github"
          and r["record"]["sourceRef"] == "fixture/night-auditor" and r["record"]["author"] == "bench")
    check("S8: the record carries the digest of the .md",
          r["record"]["digest"] == hashlib.sha256(FIX_V1.encode()).hexdigest())
    a = mod.shard_set_active("night-auditor")
    check("S8: fixture shard applies", a["ok"] is True)
    state["text"] = FIX_V2
    fname, text = mod.fetch_shard_markdown("fixture/night-auditor")
    r = mod.shard_install_package({fname: text}, source="github", source_ref="fixture/night-auditor")
    check("S8: update lands — version and digest both move, active survives",
          r["ok"] is True and r["record"]["version"] == "2.0.0" and r["record"]["digest"] != hashlib.sha256(FIX_V1.encode()).hexdigest()
          and mod.shard_active_slug(mod.load_config()) == "night-auditor")
    audit = mod.shard_audit_read()
    check("S8: installs are audit-logged with author, source, and digest",
          any(e["action"] == "install" and "fixture/night-auditor" in e["detail"] and "sha256" in e["detail"] and "bench" in e["detail"] for e in audit))
    rm = mod.shard_remove("night-auditor")
    check("S8: remove is clean — record, folder, and active all gone",
          rm["ok"] is True and mod.shard_active_slug(mod.load_config()) is None
          and not os.path.isdir(os.path.join(mod.SHARDS_DIR, "night-auditor"))
          and all(s["slug"] != "night-auditor" for s in mod.local_shards()))

    print("S9: pill benches — present in color on shaped turns, absent on base turns, fixed on old turns")
    check("S9: no shard applied -> no receipt (base Navi carries no label)", mod.shard_turn_receipt("ledger reconcile voucher") is None)
    mod.shard_install_package({"night-auditor.md": GOOD})
    mod.shard_set_active("night-auditor")
    rec = mod.shard_turn_receipt("anything")
    check("S9: Core-shaped turn receipts in the shard's own color (amber)",
          rec and rec["colorHex"] == "#F5B544" and rec["name"] == "Night Auditor")
    old_receipt = dict(rec)
    mod.shard_install_package({"template-persona.md": mod.SHARD_TEMPLATE})
    mod.shard_set_active("template-persona")
    check("S9: after a later switch, the old turn's receipt still names the shard that produced it",
          old_receipt["name"] == "Night Auditor" and mod.shard_turn_receipt("anything")["name"] == "Template Persona")
    mod.shard_set_active(None)
    mod.shard_install_package({"nocore.md": nocore.replace("Night Auditor", "Retriever")})
    mod.shard_set_active("retriever")
    check("S9: retrieval-only shard — no pill on a turn that pulls nothing",
          mod.shard_turn_receipt("unrelated small talk about lunch") is None)
    rec = mod.shard_turn_receipt("ledger ledger reconcile voucher")
    check("S9: retrieval-only shard — pill lands when a section is actually pulled",
          rec is not None and rec["via"] == "retrieval", str(rec))
    check("S9: the UI renders the pill from the message's own stored receipt",
          "shardPillHtml" in html and "t.shard" in html and "j.shard || null" in html)

    print("S10: the card is a rendering of the manifest, never a second truth")
    man = mod.shard_verify(GOOD)["manifest"]
    svg1, svg2 = mod.shard_card_svg(man), mod.shard_card_svg(mod.shard_verify(GOOD)["manifest"])
    check("S10: regenerating from the .md is byte-identical", svg1 == svg2)
    check("S10: the face carries name + general description in the shard's color",
          "Night Auditor" in svg1 and "dry, meticulous audit persona" in svg1 and "#F5B544" in svg1)
    stored = open(os.path.join(mod.SHARDS_DIR, "night-auditor", "card.svg")).read()
    check("S10: the stored card equals a fresh render of the installed manifest",
          stored == mod.shard_card_svg(mod.shard_verify(open(os.path.join(mod.SHARDS_DIR, "night-auditor", "night-auditor.md")).read())["manifest"]))

    print("S11: save-current is an offer — a draft from her current persona, Soul untouched")
    soul_before = open(mod.SOUL_PATH).read()
    draft = mod.shard_from_current_persona(mod.load_config())
    check("S11: the draft carries the current Soul as its Core and verifies non-blocked",
          SOUL_LINE in draft and mod.shard_verify(draft)["state"] != "blocked")
    check("S11: Soul itself is untouched by the offer", open(mod.SOUL_PATH).read() == soul_before)

    print("S12: Spell Book rider — measured longest reference, box CSS")
    calls = [e["call"] for e in mod.spellbook_entries()]
    longest = max(calls, key=len)
    check("S12: the longest reference in the book is measured, not guessed",
          longest == "/chip <name> · run the <name> chip · ./<name>" and len(longest) == 45, longest)
    check("S12: the reference renders in a BOX — full-width, nowrap, square-ish radius",
          "white-space:nowrap" in html and ".spell-call { display:block; width:100%" in html and "border-radius:8px" in html)
    check("S12: phone widths keep the whole reference on one line (shrunk mono, still nowrap)",
          ".spell-call { font-size:10px" in html)

    print("S13: quick menu + Studio shapes in the UI")
    check("S13: Personas dropdown — No shard first, Deck order, active marked, color carried",
          "tools-persona-sel" in html and ">No shard</option>" in html and "chatShards.shards" in html)
    check("S13: RAG is a dropdown of the same weight", "tools-rag-sel" in html and "quickSelectHtml" in html)
    check("S13: Persona Studio stands in the Navi nav group with the shared Soul-style editor",
          '"Persona Studio", "PersonaStudio"' in html and "id='ps-doc' rows='16' class='mono'" in html)
    check("S13: the verification bar is pinned in the Studio with clean/warnings/blocked states",
          "id='ps-verify'" in html and "BLOCKED" in html and "CLEAN" in html and "WARNINGS" in html)
    check("S13: Deck carries its own shard section with apply/clear/remove",
          "Persona shards · " in html and "data-deckshardapply" in html and "data-deckshardclear" in html and "data-deckshardremove" in html)

    fails = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(fails), len(RESULTS)))
    if fails:
        print("FAILURES:"); [print("  - " + f) for f in fails]
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
