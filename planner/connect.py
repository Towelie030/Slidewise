"""Einmalig pro Account: Autorisierungscode von der callback.html-Seite gegen Tokens tauschen."""
import os
from platform_api import exchange_code, load_accounts, save_token

account = os.environ.get("ACCOUNT", "").strip()
code = os.environ.get("AUTH_CODE", "").strip()
accounts = load_accounts()
if account not in accounts:
    raise SystemExit(f"Unbekannter Account '{account}'. Vorhanden: {', '.join(accounts)} (siehe planner/accounts.json)")
if not code:
    raise SystemExit("Kein Code angegeben.")
tok = exchange_code(code)
scopes = tok.get("scope", "")
if "video.upload" not in scopes:
    raise SystemExit(f"Verbunden, aber ohne Upload-Recht (Scopes: {scopes}). Content Posting API in der App hinzufügen und neu verbinden.")
save_token(account, tok)
missing = [x for x in ("user.info.stats", "video.list") if x not in scopes]
if missing:
    print(f"Hinweis: Ohne {', '.join(missing)} gibt es keine Analytics. In der TikTok-App unter Scopes hinzufügen und neu verbinden.")
print(f"Account '{account}' verbunden. Scopes: {scopes}. Refresh-Token gültig ca. {int(tok.get('refresh_expires_in', 0)) // 86400} Tage.")
