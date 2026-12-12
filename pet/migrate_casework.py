"""migrate_casework — carry a seat's casework into a PET
account's own stores.

The seat's casework lives as files: cases as markdown folders
in the Vault (case.md manifest, findings/*.md, timeline.md,
the register files, evidence/ bytes), the Dossier as one JSON
store (dossiers + their run history), and the Vault's own
notes as loose markdown. This module reads that ground —
read-only, always — and writes the PET account's stores
through the account's own Vault / CaseWork objects, so what
lands is indistinguishable from what the phone would have
built. Idempotent by slug / title / run id: running it twice
lands everything once.

What it deliberately does NOT do: resurrect what the seat
deleted. A case whose directory is gone is gone — the seat's
sync tombstones are the record of a deletion, and a migration
is not an undo.
"""

import hashlib
import json
import os
import re

from . import store

REGISTER_FILES = {"entities": "entities.md",
                  "observables": "observables.md",
                  "tasks": "tasks.md"}


def _fm_parse(text):
    meta, body = {}, text or ""
    if body.startswith("---\n"):
        end = body.find("\n---\n", 3)
        if end != -1:
            head, body = body[4:end], body[end + 5:]
            for ln in head.split("\n"):
                if ":" in ln:
                    k, v = ln.split(":", 1)
                    meta[k.strip().lower()] = v.strip()
    return meta, body


def _register_parse(text):
    entries, cur = [], None
    for ln in (text or "").split("\n"):
        if ln.startswith("## "):
            cur = {"heading": ln[3:].strip(),
                   "key": hashlib.sha256(
                       ln[3:].strip().encode()).hexdigest()[:12],
                   "fields": {}, "body": ""}
            entries.append(cur)
        elif cur is not None:
            m = re.match(r"^- ([a-z0-9_]+): (.*)$", ln)
            if m and not cur["body"]:
                cur["fields"][m.group(1)] = m.group(2).strip()
            else:
                cur["body"] += ln + "\n"
    for e in entries:
        e["body"] = e["body"].strip()
    return entries


def _timeline_parse(text):
    out, cur = [], None
    for ln in (text or "").split("\n"):
        if ln.startswith("## "):
            head = ln[3:].strip()
            date, sep, title = head.partition(" — ")
            cur = {"date": date.strip(),
                   "title": (title if sep else head).strip(), "body": ""}
            out.append(cur)
        elif cur is not None:
            cur["body"] += ln + "\n"
    for e in out:
        e["body"] = e["body"].strip()
    return out


def _truthy(v):
    return str(v or "").lower() in ("yes", "true", "1")


def migrate_cases(seat_vault, casework):
    """Seat case folders -> the account's casebook.
    Returns (imported_slugs, skipped_slugs)."""
    root = os.path.join(seat_vault, "cases")
    imported, skipped = [], []
    if not os.path.isdir(root):
        return imported, skipped
    have = {c["slug"] for c in casework.list_payload()["cases"]}
    for slug in sorted(os.listdir(root)):
        d = os.path.join(root, slug)
        if not os.path.isdir(d) or slug in have:
            if os.path.isdir(d):
                skipped.append(slug)
            continue
        manifest_path = os.path.join(d, "case.md")
        if not os.path.isfile(manifest_path):
            skipped.append(slug)
            continue
        meta, _body = _fm_parse(store.read_text(manifest_path))
        detail, err = casework.create(
            meta.get("name") or meta.get("title") or slug,
            meta.get("client") or "", meta.get("scope") or "",
            {"summary": meta.get("summary") or "",
             "type": meta.get("type") or "investigation",
             "priority": meta.get("priority") or "normal",
             "tags": meta.get("tags") or "",
             "related": meta.get("related") or "",
             "owner": meta.get("owner") or "",
             "sensitive": _truthy(meta.get("sensitive"))})
        if err:
            skipped.append(slug)
            continue
        new_slug = detail["slug"]
        # The seat's slug is the case's address everywhere
        # (chats, dossier links, sync); keep it when the
        # casebook's own slug differs.
        if new_slug != slug:
            casework.rename_slug(new_slug, slug)
        # Status / opened / outcome ride as stored truth.
        casework.import_meta(slug, {
            "status": meta.get("status") or "open",
            "opened": meta.get("opened") or "",
            "closed": meta.get("closed") or "",
            "outcome": meta.get("outcome") or ""})
        fdir = os.path.join(d, "findings")
        if os.path.isdir(fdir):
            for name in sorted(os.listdir(fdir)):
                if not name.lower().endswith(".md"):
                    continue
                fm, body = _fm_parse(
                    store.read_text(os.path.join(fdir, name)))
                title = fm.get("title") or name[:-3]
                lines = body.split("\n")
                for i, ln in enumerate(lines):
                    if not ln.strip():
                        continue
                    if ln.lstrip().startswith("#") and \
                            ln.lstrip("# ").strip().lower() == \
                            title.lower():
                        body = "\n".join(lines[i + 1:]).lstrip("\n")
                    break
                casework.import_finding(slug, {
                    "file": name, "title": title,
                    "severity": fm.get("severity") or "info",
                    "internal": _truthy(fm.get("internal")),
                    "filed": fm.get("filed") or "",
                    "author": fm.get("author") or "operator",
                    "state": fm.get("state") or "",
                    "element": fm.get("element") or "",
                    "dossierId": fm.get("dossier") or "",
                    "elements": [p.strip() for p in
                                 str(fm.get("elements") or "")
                                 .split(",") if p.strip()],
                    "body": body.strip()})
        tpath = os.path.join(d, "timeline.md")
        if os.path.isfile(tpath):
            for e in _timeline_parse(store.read_text(tpath)):
                casework.import_timeline(slug, e)
        for reg, fname in REGISTER_FILES.items():
            rpath = os.path.join(d, fname)
            if os.path.isfile(rpath):
                for e in _register_parse(store.read_text(rpath)):
                    casework.import_register(slug, reg, e)
        edir = os.path.join(d, "evidence")
        if os.path.isdir(edir):
            reg = {}
            epath = os.path.join(d, "evidence.md")
            if os.path.isfile(epath):
                for e in _register_parse(store.read_text(epath)):
                    reg[e["heading"]] = e
            for name in sorted(os.listdir(edir)):
                full = os.path.join(edir, name)
                if not os.path.isfile(full):
                    continue
                raw = store.read_bytes(full, b"")
                entry = reg.get(name) or {}
                f = entry.get("fields") or {}
                casework.add_evidence_file(
                    slug, name, raw,
                    entry.get("body") or "",
                    f.get("acquired") or "",
                    f.get("custody") or
                    "Migrated from the seat's evidence folder.")
        imported.append(slug)
    return imported, skipped


def migrate_dossiers(seat_config, account):
    """The seat's dossier store -> the account's dossiers.json.
    Dossiers and the run history both carry; run ids are the
    idempotence key. Returns (dossiers, runs) counts landed."""
    src_path = os.path.join(seat_config, "dossier.json")
    src = store.read_json(src_path, None)
    if not isinstance(src, dict):
        return 0, 0
    dest_path = account.dir("vault", "dossiers.json")
    dest = store.read_json(dest_path, None)
    if not isinstance(dest, dict):
        dest = {"dossiers": [], "runs": [], "openId": ""}
    have_d = {d.get("id") for d in dest.get("dossiers") or []}
    have_r = {r.get("id") for r in dest.get("runs") or []}
    nd = nr = 0
    for d in src.get("dossiers") or []:
        if isinstance(d, dict) and d.get("id") not in have_d:
            dest.setdefault("dossiers", []).append(d)
            nd += 1
    for r in src.get("runs") or []:
        if isinstance(r, dict) and r.get("id") not in have_r:
            dest.setdefault("runs", []).append(r)
            nr += 1
    if nd or nr:
        store.write_json(dest_path, dest)
    return nd, nr


def migrate_vault_notes(seat_vault, vault):
    """Loose seat vault markdown -> PET notes, folders kept.
    Case fragments and dossier shelf files are not notes —
    they arrive through their own doors above. Returns the
    count landed."""
    landed = 0
    have = {}
    notes, _f = vault.list_notes()
    for n in notes:
        have[(n.get("folder") or "", n.get("title") or "")] = True
    for dirpath, _dirs, files in os.walk(seat_vault):
        rel_dir = os.path.relpath(dirpath, seat_vault)
        if rel_dir.split(os.sep)[0] in ("cases", "Cases", "Dossiers"):
            continue
        folder = "" if rel_dir == "." else rel_dir.replace(os.sep, "/")
        for name in sorted(files):
            if not name.lower().endswith(".md"):
                continue
            title = name[:-3]
            if have.get((folder, title)):
                continue
            text = store.read_text(os.path.join(dirpath, name))
            vault.create_note(title, text, folder)
            landed += 1
    return landed


def migrate_seat_casework(seat_config, vault, casework):
    """The whole carry, in the seat's own order. Returns the
    counts by kind — the migration's receipt."""
    seat_vault = os.path.join(seat_config, "vault")
    cases, skipped = migrate_cases(seat_vault, casework)
    dossiers, runs = migrate_dossiers(seat_config, vault.account)
    notes = migrate_vault_notes(seat_vault, vault)
    return {"cases": cases, "casesSkipped": skipped,
            "dossiers": dossiers, "dossierRuns": runs,
            "vaultNotes": notes}
