"""config — the PET bridge's own configuration.

The bridge reads <root>/pet.config.json (its own root, never the
seat's), with environment overrides for the bench and the unit.
Every external road the bridge drives — the house engine, the
trained-voice serve, the mothership's house surfaces, the passport
office — is a config value, so the bench can point the whole system
at stubs and the deployment can point it at the house.
"""

import os

from . import store

# The house OAuth app's client id — a public identifier (the flow
# holds no secret; PKCE S256 carries the proof), exactly as the
# seat's rowaccount flow treats it.
HOUSE_CLIENT_ID = "0879564ad95f650dd357cf429c35649e573180a9ef99ff5543adc9419385661a"

DEFAULTS = {
    "port": 8681,
    "host": "127.0.0.1",
    # Held mode: the house engine (llamafile, OpenAI-shaped).
    "engine_endpoint": "http://127.0.0.1:8080/v1",
    "engine_model": "navi",
    # The trained-voice serve (Chapter 101's render road).
    "f5_url": "http://127.0.0.1:8679",
    # The mothership bridge — house surfaces are read through its
    # gateway namespace with a house-service session (§4.3).
    "mothership_url": "http://127.0.0.1:8675",
    "house_cookie_file": "",  # default: <root>/config/house-service.cookie
    # The passport office (house GitLab OIDC).
    "issuer": "https://git.nocturnerow.com",
    "client_id": HOUSE_CLIENT_ID,
    "redirect_uri": "https://pet.nocturnerow.com/gateway/callback",
    # The account backup repo name on both roads.
    "backup_repo": "navi-backup",
    # GitHub road: the project's OAuth app id (public identifier),
    # provisioned at install; empty = the road answers by name.
    "github_client_id": "",
    # Her public feed — the presence strip's music source.
    "feed_url": "https://raw.githubusercontent.com/AlexKollar/onlynavi/main/rotation.json",
    # Navi's Feed (the OnlyNavi page itself): the bridge reads the
    # post blob the site renders from, at the site's own address.
    "navifeed_url": "https://onlynavi.fans/",
}


class PetConfig:
    def __init__(self, root, values=None):
        self.root = os.path.abspath(root)
        merged = dict(DEFAULTS)
        on_disk = store.read_json(os.path.join(self.root, "pet.config.json"), {})
        if isinstance(on_disk, dict):
            merged.update({k: v for k, v in on_disk.items() if v is not None})
        if values:
            merged.update({k: v for k, v in values.items() if v is not None})
        env_map = {
            "PET_PORT": "port",
            "PET_ENGINE_ENDPOINT": "engine_endpoint",
            "PET_F5_URL": "f5_url",
            "PET_MOTHERSHIP_URL": "mothership_url",
            "PET_ISSUER": "issuer",
            "PET_REDIRECT_URI": "redirect_uri",
            "PET_FEED_URL": "feed_url",
            "PET_NAVIFEED_URL": "navifeed_url",
        }
        for env, key in env_map.items():
            if os.environ.get(env):
                merged[key] = os.environ[env]
        self.values = merged
        if not merged.get("house_cookie_file"):
            merged["house_cookie_file"] = os.path.join(
                self.root, "config", "house-service.cookie")

    def get(self, key, default=None):
        return self.values.get(key, default)

    @property
    def port(self):
        return int(self.values.get("port") or 8681)

    @property
    def host(self):
        return str(self.values.get("host") or "127.0.0.1")

    def path(self, *parts):
        return os.path.join(self.root, *parts)

    def accounts_dir(self):
        return self.path("accounts")

    def account_dir(self, key):
        return os.path.join(self.accounts_dir(), key)

    def registry_path(self):
        return self.path("accounts.json")

    def sessions_path(self):
        return self.path("config", "sessions.json")

    def house_dir(self):
        return self.path("house")
