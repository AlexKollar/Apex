"""python -m pet — the navi-pet-bridge entry point.

Usage: python -m pet [--root DIR] [--port N] [--host ADDR]

Config resolution: --root names the PET config root (default
~/.local/share/navi-pet, or $NAVIPET_ROOT); pet.config.json inside
it carries the endpoints; env overrides win (see config.py).
"""

import argparse
import os

from .config import PetConfig
from .httpd import serve


def main():
    parser = argparse.ArgumentParser(prog="navi-pet-bridge")
    parser.add_argument("--root", default=None)
    parser.add_argument("--port", type=int, default=None)
    parser.add_argument("--host", default=None)
    args = parser.parse_args()
    root = args.root or os.environ.get("NAVIPET_ROOT") \
        or os.path.expanduser("~/.local/share/navi-pet")
    cfg = PetConfig(root)
    if args.port:
        cfg.values["port"] = args.port
    if args.host:
        cfg.values["host"] = args.host
    server = serve(cfg)
    print("navi-pet-bridge 1.0 on %s:%d (root %s, held mode)"
          % (cfg.host, cfg.port, cfg.root), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
