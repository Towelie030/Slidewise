"""Einmalig pro Account: Autorisierungscode von der callback.html-Seite gegen Tokens tauschen."""
import os
from tiktok import exchange_code, load_accounts, save_token

account = os.environ.get("ACCOUNT", "").strip()
code = os.environ.get("AUTH_CODE", "").strip()
accounts = load_accounts()
if account not in accounts:
    raise SystemExit(f"Unbekannter Account '{account}'. Vorhanden: {', '.join(accounts)} (siehe bot/accounts.json)")
if not code:
    raise SystemExit("Kein Code angegeben.")
tok = exchange_code(code)
scopes = tok.get("scope", "")
if "video.upload" not in scopes:
    raise SystemExit(f"Verbunden, aber ohne Upload-Recht (Scopes: {scopes}). Content Posting API in der App hinzufügen und neu verbinden.")
save_token(account, tok)
print(f"Account '{account}' verbunden. Scopes: {scopes}. Refresh-Token gültig ca. {int(tok.get('refresh_expires_in', 0)) // 86400} Tage.")
