"""store — the PET system's file primitives.

Every PET store rides these: atomic JSON writes (write-temp-then-
rename, so a crash never leaves a torn file), owner-only writes for
credential material, and the small pure helpers (slug, digests)
shared across modules. No state lives here; this is the toolbox
every other module builds on.
"""

import hashlib
import json
import os
import re
import tempfile


def read_json(path, default=None):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data
    except Exception:
        return default


def write_json(path, data, mode=None):
    """Atomically write JSON. `mode` (e.g. 0o600) is applied to the
    file itself — credential files are born owner-only, never
    chmodded after the fact."""
    d = os.path.dirname(path)
    if d:
        os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d or ".", prefix=".pet-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")
        if mode is not None:
            os.chmod(tmp, mode)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except Exception:
            pass
        raise


def read_bytes(path, default=None):
    try:
        with open(path, "rb") as f:
            return f.read()
    except Exception:
        return default


def write_bytes(path, data, mode=None):
    d = os.path.dirname(path)
    if d:
        os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d or ".", prefix=".pet-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        if mode is not None:
            os.chmod(tmp, mode)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except Exception:
            pass
        raise


def read_text(path, default=""):
    data = read_bytes(path)
    if data is None:
        return default
    return data.decode("utf-8", "replace")


def slugify(text, fallback="item"):
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", str(text or "")).strip("-.")
    slug = slug.lower()
    return slug[:64] or fallback


def sha256_hex(data):
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def spacekey(sub):
    """The account key for an OIDC subject — the door's scheme,
    promoted (gateway_spacekey): the key names the account's
    directory, and the directory is the account's whole world."""
    return hashlib.sha256(("row:" + str(sub)).encode()).hexdigest()[:32]
