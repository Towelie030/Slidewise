"""Gemeinsame Helfer: Konfiguration, Token-Speicher (verschlüsselt), TikTok-API."""
import json, os, time
from pathlib import Path
import requests
from cryptography.fernet import Fernet

ROOT = Path(__file__).resolve().parent.parent
API = "https://open.tiktokapis.com/v2"


def env(name):
    val = os.environ.get(name, "").strip()
    if not val:
        raise SystemExit(f"Fehlt: {name} (in GitHub unter Settings > Secrets and variables > Actions eintragen)")
    return val


def site_url():
    """https://<user>.github.io/<repo>/ – die bei TikTok verifizierte URL-Präfix."""
    url = os.environ.get("SITE_URL", "").strip()
    if not url:
        repo = env("GITHUB_REPOSITORY")  # owner/repo, setzt GitHub automatisch
        owner, name = repo.split("/")
        url = f"https://{owner.lower()}.github.io/{name}/"
    return url if url.endswith("/") else url + "/"


def _fernet():
    return Fernet(env("TOKEN_KEY").encode())


def _config() -> dict:
    return json.loads((ROOT / "planner" / "accounts.json").read_text(encoding="utf-8"))


def load_accounts() -> dict:
    return {k: v for k, v in _config().items() if not k.startswith("_")}


def timezone_name() -> str:
    return _config().get("_einstellungen", {}).get("zeitzone", "Europe/Berlin")


def state_dir(account: str) -> Path:
    d = ROOT / "state" / account
    d.mkdir(parents=True, exist_ok=True)
    return d


def save_token(account: str, tok: dict):
    tok = dict(tok, saved_at=int(time.time()))
    (state_dir(account) / "token.enc").write_bytes(_fernet().encrypt(json.dumps(tok).encode()))


def load_token(account: str) -> dict:
    f = state_dir(account) / "token.enc"
    if not f.exists():
        raise RuntimeError(f"Account '{account}' ist noch nicht mit TikTok verbunden: Workflow 'TikTok verbinden' ausführen.")
    return json.loads(_fernet().decrypt(f.read_bytes()))


def _token_request(data: dict) -> dict:
    data = dict(data, client_key=env("TIKTOK_CLIENT_KEY"), client_secret=env("TIKTOK_CLIENT_SECRET"))
    r = requests.post(f"{API}/oauth/token/", data=data, timeout=30,
                      headers={"Content-Type": "application/x-www-form-urlencoded"})
    j = r.json()
    if "access_token" not in j:
        raise RuntimeError(f"Token-Fehler von TikTok: {j}")
    return j


def exchange_code(code: str) -> dict:
    return _token_request({"grant_type": "authorization_code", "code": code,
                           "redirect_uri": site_url() + "callback.html"})


def fresh_access_token(account: str) -> str:
    """Holt bei jedem Lauf ein neues Access-Token (gilt 24 h) und speichert ein evtl. neues Refresh-Token."""
    tok = load_token(account)
    new = _token_request({"grant_type": "refresh_token", "refresh_token": tok["refresh_token"]})
    if tok.get("open_id") and new.get("open_id") and tok["open_id"] != new["open_id"]:
        raise RuntimeError("Token gehört zu einem anderen TikTok-Konto.")
    save_token(account, new)
    return new["access_token"]


def api(path: str, token: str, body: dict) -> dict:
    r = requests.post(f"{API}{path}", json=body, timeout=60, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"})
    try:
        j = r.json()
    except ValueError:
        raise RuntimeError(f"TikTok-Antwort unlesbar ({r.status_code}): {r.text[:300]}")
    err = j.get("error", {})
    if err.get("code") not in (None, "ok"):
        raise RuntimeError(f"TikTok-Fehler {r.status_code} {err.get('code')}: {err.get('message')} (log_id {err.get('log_id')})")
    return j.get("data", {})


def load_posted(account: str) -> list:
    f = state_dir(account) / "posted.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else []


def save_posted(account: str, items: list):
    (state_dir(account) / "posted.json").write_text(json.dumps(items, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
