"""Lädt pro Account das nächste noch nicht gepostete Karussell als Entwurf in die TikTok-Inbox.

Ohne ACCOUNT: prüft alle aktiven Accounts und postet dort, wo laut Zeitplan heute noch ein Post fällig ist
(robust gegen verspätete GitHub-Läufe: fällig = Anzahl vergangener Uhrzeiten heute > Anzahl Posts heute).
Mit ACCOUNT=name: postet sofort ein Set für diesen Account (mit ANZAHL=n gleich mehrere, "Rapid Fire").
TikTok erlaubt höchstens 5 offene Entwürfe in 24 Stunden, deshalb wird die Anzahl darauf begrenzt.
Ab Runde 2 kommen die Posts mit den meisten Aufrufen zuerst ("Gewinner zuerst").
"""
import hashlib, json, os, sys, time
from datetime import datetime, timedelta, timezone
import requests
from folder_sets import build_sets
from zoneinfo import ZoneInfo
from platform_api import timezone_name
from platform_api import _config, ROOT, api, fresh_access_token, load_accounts, load_posted, save_posted, site_url, state_dir
from insights import LIB, theme_of, active_group, finalize_caption, lib_share, match_videos, order_sets, post_scores

TZ = ZoneInfo(timezone_name())
DRY = "--dry-run" in sys.argv or os.environ.get("DRY_RUN") == "1"
FORCE_ACCOUNT = os.environ.get("ACCOUNT", "").strip()
ONLY_THEME = os.environ.get("THEME", "").strip()   # optional: nur Posts, deren Name das enthält
try:
    COUNT = max(1, min(5, int(os.environ.get("ANZAHL", "1") or 1)))
except ValueError:
    COUNT = 1
DAILY_LIMIT = 5   # TikTok: max. 5 offene Entwürfe pro 24 h
TRY_ANYWAY = os.environ.get("LIMIT_IGNORIEREN", "") in ("1", "true")   # Test: eigene 5er-Sperre überspringen, TikTok entscheidet


def sent_last_24h(posted, now):
    return sum(1 for p in posted if is_ok(p) and now - datetime.fromisoformat(p["at"]) < timedelta(hours=24))


def view_scores(account, sets):
    """Aufrufe der letzten Veröffentlichung pro Post (für „Gewinner zuerst“)."""
    f = state_dir(account) / "stats.json"
    if not f.exists():
        return None
    try:
        videos = json.loads(f.read_text(encoding="utf-8")).get("videos", [])
    except ValueError:
        return None
    return post_scores(match_videos(sets, videos)) or None


def is_ok(p):
    return p.get("status") != "FAILED"


def due(cfg, posted, now):
    """Fällig, wenn heute (deutsche Zeit) mehr Uhrzeiten vorbei sind als schon Posts gesendet wurden."""
    if "post_times" in cfg:                       # Uhrzeiten in lokaler Zeit (Standard)
        local = now.astimezone(TZ)
        hours = cfg["post_times"]
    else:                                         # ältere Konfiguration in UTC
        local = now.astimezone(timezone.utc)
        hours = cfg.get("post_times_utc", [])
    slots = sum(1 for h in hours if int(h) <= local.hour)
    done_today = sum(1 for p in posted if is_ok(p) and
                     datetime.fromisoformat(p["at"]).astimezone(local.tzinfo).date() == local.date())
    return slots > done_today


def load_sets(account, cfg):
    return build_sets(account, ROOT / "docs", cfg)


def img_hash(rel):
    return hashlib.sha256((ROOT / "docs" / rel).read_bytes()).hexdigest()


def foreign_hashes(account, accounts):
    """Bild-Fingerabdrücke aller ANDEREN Accounts. Jeder Account soll eigenen Inhalt haben:
    TikTok wertet gleiche Inhalte auf mehreren Konten als Spam."""
    out = {}
    names = list(accounts)
    for a, c in accounts.items():
        # Bei doppelten Bildern darf der Account mit der kleineren Nummer posten, der andere wird gestoppt.
        if a == account or names.index(a) > names.index(account):
            continue
        for st in load_sets(a, c):
            for rel in st["images"]:
                if (ROOT / "docs" / rel).exists():
                    out[img_hash(rel)] = a
    return out


def load_groups():
    f = ROOT / "planner" / "groups.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    except ValueError:
        return {}


def library_sets(account, cfg, accounts, groups):
    lib_cfg = {**cfg, **_config().get(LIB, {})}
    lib = [s for s in build_sets(LIB, ROOT / "docs", lib_cfg)
           if not _config().get(LIB, {}).get("batches", {}).get(theme_of(s["id"]), {}).get("pausiert")]
    elsewhere = {p["id"] for a in accounts if a != account for p in load_posted(a) if is_ok(p)}
    return lib_share(lib, account, cfg, accounts, groups, elsewhere)


def post_one(account, cfg, accounts):
    groups = load_groups()
    sets = load_sets(account, cfg) + library_sets(account, cfg, accounts, groups)
    posted = load_posted(account)
    cfg = {**cfg, "batches": {**_config().get(LIB, {}).get("batches", {}), **cfg.get("batches", {})}}
    wanted = order_sets([s for s in sets if not ONLY_THEME or ONLY_THEME.lower() in s["id"].lower()], cfg, groups=groups)
    if not wanted:
        print(f"[{account}] Keine aktiven Posts (Ordner docs/{account}/posts/ leer, alle Batches pausiert/ausgeblendet "
              f"oder die Gruppe enthält keine Batches dieses Accounts).")
        return
    runde = max([p.get("runde", 1) for p in posted if is_ok(p)] or [1])
    done = {p["id"] for p in posted if is_ok(p) and p.get("runde", 1) == runde}
    todo = [s for s in wanted if s["id"] not in done]
    if not todo:
        if not cfg.get("rotation", True):
            print(f"[{account}] Alle Posts sind durch, Rotation ist aus. Bitte neue Inhalte hinzufügen.")
            return
        runde += 1
        todo = wanted
        print(f"[{account}] Alle {len(wanted)} Posts sind durch – Runde {runde} beginnt von vorne.")
    winners = runde >= 2 and cfg.get("gewinner_zuerst", True)
    if winners or active_group(cfg, groups):
        todo = order_sets(todo, cfg, view_scores(account, todo) if winners else None, groups, seed=f"{account}-{runde}")
    s = dict(todo[0])
    s["description"] = finalize_caption(s["id"], s["description"], cfg)
    other = foreign_hashes(account, accounts)
    for rel in s["images"]:
        if img_hash(rel) in other:
            raise RuntimeError(f"{rel} ist auch bei Account {other[img_hash(rel)]} hinterlegt. "
                               "Jeder Account braucht eigenen Inhalt (doppelte Inhalte wertet TikTok als Spam). Bild entfernen.")
    urls = [site_url() + p for p in s["images"]]
    print(f"[{account}] Runde {runde}, nächster Post: {s['id']}, in dieser Runde danach noch {len(todo) - 1}")
    print(f"[{account}] Titel: {s['title']}\n[{account}] Text: {s['description']}")
    for u in urls:
        r = requests.head(u, allow_redirects=False, timeout=30)
        if r.status_code != 200:
            raise RuntimeError(f"Bild nicht erreichbar ({r.status_code}): {u} – ist GitHub Pages aktiv?")
    if DRY:
        print(f"[{account}] Probelauf ok, nichts hochgeladen.")
        return
    token = fresh_access_token(account)
    data = api("/post/publish/content/init/", token, {
        "media_type": "PHOTO",
        "post_mode": "MEDIA_UPLOAD",          # landet als Entwurf in der TikTok-Inbox
        "is_aigc": bool(s.get("is_aigc", cfg.get("is_aigc", False))),
        "post_info": {"title": s["title"][:90], "description": s["description"][:4000]},
        "source_info": {"source": "PULL_FROM_URL", "photo_images": urls, "photo_cover_index": 0},
    })
    pid = data["publish_id"]
    status, reason = "PROCESSING", ""
    for _ in range(20):
        time.sleep(10)
        st = api("/post/publish/status/fetch/", token, {"publish_id": pid})
        status, reason = st.get("status", "?"), st.get("fail_reason", "")
        if status in ("SEND_TO_USER_INBOX", "PUBLISH_COMPLETE", "FAILED"):
            break
    posted.append({"id": s["id"], "runde": runde, "publish_id": pid, "status": status, "fail_reason": reason,
                   "at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    save_posted(account, posted)
    if status == "FAILED":
        raise RuntimeError(f"TikTok hat {s['id']} abgelehnt: {reason}. Wird beim nächsten Lauf erneut versucht.")
    print(f"[{account}] Entwurf gesendet ({status}). In der TikTok-App die Inbox öffnen, Sound wählen, posten.")
    return True


accounts = load_accounts()
now = datetime.now(timezone.utc)
if FORCE_ACCOUNT:
    if FORCE_ACCOUNT not in accounts:
        raise SystemExit(f"Unbekannter Account '{FORCE_ACCOUNT}'. Vorhanden: {', '.join(accounts)}")
    targets = [FORCE_ACCOUNT]
else:
    targets = [a for a, c in accounts.items() if c.get("enabled", True) and due(c, load_posted(a), now)
               and sent_last_24h(load_posted(a), now) < DAILY_LIMIT]
    print("Fällig:", ", ".join(targets) or "keiner")

errors = []
for a in targets:
    try:
        n = COUNT if FORCE_ACCOUNT else 1
        free = DAILY_LIMIT - sent_last_24h(load_posted(a), now)
        if TRY_ANYWAY and FORCE_ACCOUNT:
            print(f"[{a}] Test: eigene Sperre aus ({max(free, 0)} von {DAILY_LIMIT} laut Zähler frei), TikTok entscheidet selbst.")
            free = n
        if free <= 0:
            print(f"[{a}] TikTok-Limit erreicht: schon {DAILY_LIMIT} Entwürfe in den letzten 24 Stunden. Später erneut versuchen.")
            continue
        if n > free:
            print(f"[{a}] Nur noch {free} von {n} möglich (TikTok erlaubt {DAILY_LIMIT} Entwürfe pro 24 Stunden).")
            n = free
        for i in range(n):
            if n > 1:
                print(f"[{a}] Rapid Fire {i + 1}/{n}")
            if not post_one(a, accounts[a], accounts) or DRY:
                break
    except Exception as e:                   # ein Account-Fehler stoppt die anderen nicht
        if "pending_share" in str(e):
            print(f"[{a}] TikTok sagt nein: Das Limit von {DAILY_LIMIT} offenen Entwürfen pro 24 Stunden gilt (auch nach dem Veröffentlichen).")
        print(f"[{a}] FEHLER: {e}")
        errors.append(a)
if errors:
    raise SystemExit(f"Fehler bei: {', '.join(errors)}")
