#!/usr/bin/env python3
"""Bench for v0.9.5e Items 0+1 — the Tauri shell: the ACL
grant, the main window built in code, the new-window floor.

The defect this build closes lived in the COMPOSITION —
config-created window + remote origin + zero capability
files — so this bench builds the composition, at the
strongest level this sandbox supports:

  S. Source/config construction: the capability in
     tauri.conf.json names exactly the five allow-*
     permissions, the one origin, the two windows; the
     main window stands with create:false; build.rs
     declares the app manifest with the five commands;
     main.rs builds the main window from its config and
     registers on_new_window answering Deny.

  A. The REAL tauri-build, run by cargo on a harness crate
     whose build.rs and tauri.conf.json are the candidate's
     own files, byte for byte: the generated ACL manifests
     are read back and asserted (the five allow-*
     permissions exist in the compiled app manifest), and a
     MUTATION build — one permission name in the config
     given a one-letter typo — must FAIL, with tauri-build's
     own validator naming the typo: that failure is the
     proof the build validates the inlined capability
     against the compiled permissions (validate_capabilities
     runs over the resolved set inside acl::build). Note,
     from tauri-build's source: the capabilities.json it
     saves carries FILE-based capabilities only, by design;
     an inlined capability is resolved by tauri-codegen when
     the app crate itself compiles — which is exactly the
     step this sandbox cannot run (no WebKitGTK), and why
     the mutation proof stands in for it here.

  D. The new-window decision: new_window_goes_to_browser
     is extracted VERBATIM from the candidate's main.rs
     (brace-matched; a changed shape fails loudly) and
     compiled against the real url crate — tauri::Url IS
     url::Url re-exported; the shim binds that one path —
     and driven over the decision table: http/https go to
     the browser; file/javascript/data/blob/about/tauri/
     mailto are denied.

  T. The stamp contract: start.sh's and install.sh's
     shell_sources_hash file lists are identical, and the
     list covers tauri.conf.json and build.rs — so the
     capability, the create flag and the manifest
     declaration are all inside the hash the launcher
     verifies; the hash computes over the candidate
     sources, and flipping one byte of a scratch copy's
     tauri.conf.json changes it (the contract bites).

HONEST LEVEL: this sandbox has no WebKitGTK development
libraries (a pinned system libzstd blocks the dev package)
and no display, so the shell binary itself is not linked
or clicked here. What is proven: the grant compiles into
Tauri's own ACL artifacts through Tauri's own machinery,
the decision function compiles and decides as specified,
and the stamp contract covers the changed files. The live
click-through — pop-out opens, sign-in lands — is Alex's
field proof on the pulled build, named as owed in the
release kit, never claimed here.

Usage: python3 tests/shell_acl_bench.py [tree dir]
Exit 0 = all pass; 1 = a failure (named).
"""
import hashlib, json, os, re, shutil, subprocess, sys, tempfile

RESULTS = []
def check(label, cond, evidence=""):
    RESULTS.append((label, bool(cond)))
    print(("  PASS  " if cond else "  FAIL  ") + label + (("  | " + evidence) if evidence else ""))

COMMANDS = ["open_docs_window", "close_docs_window", "docs_window_open",
            "open_github_window", "open_external_url"]
PERMS = ["allow-" + c.replace("_", "-") for c in COMMANDS]
CARGO = os.path.expanduser("~/.cargo/bin/cargo")

def run(cmd, cwd=None, env=None, timeout=600):
    e = dict(os.environ)
    e["PATH"] = os.path.expanduser("~/.cargo/bin") + ":" + e.get("PATH", "")
    if env:
        e.update(env)
    return subprocess.run(cmd, cwd=cwd, env=e, capture_output=True,
                          text=True, timeout=timeout)

def extract_fn(text, name):
    i = text.find("fn %s" % name)
    if i == -1:
        return None
    j = text.find("{", i)
    depth = 0
    for k in range(j, len(text)):
        if text[k] == "{":
            depth += 1
        elif text[k] == "}":
            depth -= 1
            if depth == 0:
                return text[i:k + 1]
    return None

def main():
    tree = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    tree = os.path.abspath(tree)
    shell = os.path.join(tree, "shell")
    conf = json.load(open(os.path.join(shell, "tauri.conf.json")))
    build_rs = open(os.path.join(shell, "build.rs")).read()
    main_rs = open(os.path.join(shell, "src", "main.rs")).read()
    scratch = tempfile.mkdtemp(prefix="shellbench-")
    print("tree: %s\nscratch: %s" % (tree, scratch))

    print("S: the grant as written — config, manifest, window")
    caps = conf["app"]["security"].get("capabilities") or []
    check("S1: exactly one capability stands in the config", len(caps) == 1, json.dumps([c.get("identifier") for c in caps]))
    cap = caps[0] if caps else {}
    check("S2: the capability is dashboard-windows", cap.get("identifier") == "dashboard-windows")
    check("S3: it grants exactly the five allow-* permissions",
          sorted(cap.get("permissions") or []) == sorted(PERMS), json.dumps(cap.get("permissions")))
    check("S4: its remote context is exactly the bridge origin",
          (cap.get("remote") or {}).get("urls") == ["http://localhost:8675/*"], json.dumps(cap.get("remote")))
    check("S5: it covers exactly the main and docs windows",
          sorted(cap.get("windows") or []) == ["docs", "main"], json.dumps(cap.get("windows")))
    win = conf["app"]["windows"][0]
    check("S6: the main window stands with create:false (built in code, not by the framework)",
          win.get("create") is False and win.get("label") == "main")
    check("S7: the window's identity is unchanged (title, address, size, center)",
          win.get("title") == "Apex" and win.get("url") == "http://localhost:8675"
          and win.get("width") == 1280 and win.get("height") == 860 and win.get("center") is True)
    check("S8: withGlobalTauri stands", conf["app"].get("withGlobalTauri") is True)
    check("S9: build.rs declares the app manifest with the five commands",
          "AppManifest::new().commands" in build_rs and all(('"%s"' % c) in build_rs for c in COMMANDS))
    check("S10: main.rs builds the main window from its config",
          "WebviewWindowBuilder::from_config" in main_rs and 'w.label == "main"' in main_rs)
    check("S11: main.rs registers the new-window handler answering Deny",
          ".on_new_window(" in main_rs and "NewWindowResponse::Deny" in main_rs)
    check("S12: the handler hands http(s) to the shared OS-opener body",
          "open_in_os_browser(url.as_str())" in main_rs and "fn open_in_os_browser" in main_rs)

    print("A: the grant as compiled — the real tauri-build over the candidate's own files")
    crate = os.path.join(scratch, "crate")
    os.makedirs(os.path.join(crate, "src"))
    os.makedirs(os.path.join(crate, "icons"))
    shutil.copyfile(os.path.join(shell, "build.rs"), os.path.join(crate, "build.rs"))
    shutil.copyfile(os.path.join(shell, "tauri.conf.json"), os.path.join(crate, "tauri.conf.json"))
    shutil.copyfile(os.path.join(shell, "icons", "icon.png"), os.path.join(crate, "icons", "icon.png"))
    with open(os.path.join(crate, "Cargo.toml"), "w") as f:
        f.write('[package]\nname = "navi-apex-shell"\nversion = "0.2.0"\nedition = "2021"\n\n'
                '[build-dependencies]\ntauri-build = { version = "2", features = [] }\n')
    with open(os.path.join(crate, "src", "main.rs"), "w") as f:
        f.write("fn main() {}\n")
    # DEP_TAURI_DEV: tauri-build's is_dev() reads this from
    # the `tauri` dependency's build script (its cargo:dev
    # instruction) and panics without it. The harness crate
    # omits the tauri dependency itself — its WebKitGTK
    # stack cannot build in this sandbox — so the bench
    # supplies the one metadata input that build script
    # would emit for THIS app: the shipped Cargo.toml asks
    # for tauri with features = [] (no custom-protocol),
    # for which the tauri build script emits dev=true.
    p = run([CARGO, "build", "--offline"], cwd=crate,
            env={"CARGO_TARGET_DIR": os.path.join(scratch, "target"),
                 "DEP_TAURI_DEV": "true"})
    check("A1: tauri-build accepts the candidate's build.rs + config (capability validation included)",
          p.returncode == 0, (p.stderr or p.stdout).strip().splitlines()[-1][:160] if (p.stderr or p.stdout).strip() else "")
    manifests = []
    for base, _dirs, names in os.walk(scratch):
        for n in names:
            if n == "acl-manifests.json":
                manifests.append(os.path.join(base, n))
    check("A2: the generated ACL manifests exist in the build output", len(manifests) >= 1, str(manifests)[:140])
    app_perms = set()
    for mpath in manifests:
        try:
            data = json.load(open(mpath))
        except Exception:
            continue
        for manifest in data.values():
            if isinstance(manifest, dict):
                app_perms |= set((manifest.get("permissions") or {}).keys())
    check("A3: the app manifest carries all five allow-* permissions AS COMPILED",
          set(PERMS) <= app_perms, json.dumps(sorted(p for p in app_perms if p.startswith("allow-"))))
    # A4 — the mutation proof: the same crate, one permission
    # name in the config given a one-letter typo. If
    # tauri-build did not validate the INLINED capability
    # against the compiled permissions, this build would
    # pass; it must fail, naming the typo.
    mcrate = os.path.join(scratch, "crate-mutant")
    shutil.copytree(crate, mcrate)
    mconf_path = os.path.join(mcrate, "tauri.conf.json")
    mraw = open(mconf_path).read().replace("allow-open-docs-window", "allow-open-docs-windo", 1)
    open(mconf_path, "w").write(mraw)
    mp = run([CARGO, "build", "--offline"], cwd=mcrate,
             env={"CARGO_TARGET_DIR": os.path.join(scratch, "target-mutant"),
                  "DEP_TAURI_DEV": "true"})
    mout = (mp.stdout or "") + (mp.stderr or "")
    check("A4: a one-letter typo in the capability FAILS the build — the validator covers the inlined grant",
          mp.returncode != 0 and "allow-open-docs-windo" in mout,
          [ln.strip()[:170] for ln in mout.splitlines() if "allow-open-docs-windo" in ln][:1].__str__())

    print("D: the new-window decision — the shipped function, compiled and driven")
    fn_text = extract_fn(main_rs, "new_window_goes_to_browser")
    check("D1: the decision function extracts verbatim from main.rs", fn_text is not None and "matches!" in (fn_text or ""), (fn_text or "")[:80])
    dcrate = os.path.join(scratch, "decision")
    os.makedirs(os.path.join(dcrate, "src"))
    with open(os.path.join(dcrate, "Cargo.toml"), "w") as f:
        f.write('[package]\nname = "decision-bench"\nversion = "0.0.0"\nedition = "2021"\n\n[dependencies]\nurl = "2"\n')
    table = """
fn main() {
    let yes = ["http://localhost:8675/#popdocs", "https://github.com/AlexKollar/Apex", "https://example.com/a?b=c#d"];
    let no = ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,<b>x</b>", "blob:http://localhost:8675/9f2c", "about:blank", "tauri://localhost/", "mailto:someone@example.com"];
    for s in yes { assert!(new_window_goes_to_browser(&s.parse().unwrap()), "should open: {s}"); }
    for s in no { assert!(!new_window_goes_to_browser(&s.parse().unwrap()), "should deny: {s}"); }
    println!("decision table OK");
}
"""
    with open(os.path.join(dcrate, "src", "main.rs"), "w") as f:
        f.write("mod tauri { pub use url::Url; }\n\n" + (fn_text or "") + "\n" + table)
    p = run([CARGO, "run", "--offline", "-q"], cwd=dcrate,
            env={"CARGO_TARGET_DIR": os.path.join(scratch, "target-decision")})
    check("D2: http/https go to the browser; every other scheme is denied",
          p.returncode == 0 and "decision table OK" in p.stdout,
          (p.stdout + p.stderr).strip().splitlines()[-1][:160] if (p.stdout + p.stderr).strip() else "")

    print("T: the stamp contract — the changed files are inside the verified hash")
    def files_list(script):
        txt = open(os.path.join(tree, script)).read()
        m = re.search(r'local files="([^"]+)"', txt)
        return m.group(1).split() if m else None
    start_files = files_list("start.sh")
    inst = open(os.path.join(tree, "install.sh")).read()
    m = re.search(r'local files="([^"]+)"', inst)
    inst_files = m.group(1).split() if m else None
    check("T1: start.sh and install.sh hash the same shell file list",
          start_files is not None and start_files == inst_files, "%s vs %s" % (start_files, inst_files))
    check("T2: the list covers tauri.conf.json (capability + create flag) and build.rs (manifest)",
          start_files is not None and "tauri.conf.json" in start_files and "build.rs" in start_files,
          str(start_files))
    def shell_hash(shell_dir, files):
        lines = ""
        for rel in files:
            full = os.path.join(shell_dir, rel)
            if not os.path.isfile(full):
                return ""
            lines += "%s  %s\n" % (hashlib.sha256(open(full, "rb").read()).hexdigest(), rel)
        return hashlib.sha256(lines.encode()).hexdigest()
    files = list(start_files or [])
    if os.path.isfile(os.path.join(shell, "icons", "icon.png")):
        files.insert(files.index("tauri.conf.json") + 1 if "tauri.conf.json" in files else len(files), "icons/icon.png")
    h1 = shell_hash(shell, files)
    check("T3: the stamp hash computes over the candidate shell sources", bool(h1), h1[:16])
    copy_dir = os.path.join(scratch, "shell-copy")
    shutil.copytree(shell, copy_dir)
    cpath = os.path.join(copy_dir, "tauri.conf.json")
    raw = open(cpath, "rb").read().replace(b"dashboard-windows", b"dashboard-windowX", 1)
    open(cpath, "wb").write(raw)
    h2 = shell_hash(copy_dir, files)
    check("T4: one byte changed in tauri.conf.json changes the stamp (the contract bites)",
          bool(h2) and h2 != h1, "%s vs %s" % (h1[:12], h2[:12]))

    failed = [l for l, ok in RESULTS if not ok]
    print("\n%d/%d checks passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        print("FAILURES:")
        for l in failed:
            print("  - " + l)
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
