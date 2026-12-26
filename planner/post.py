"""Lädt pro Account das nächste noch nicht gepostete Karussell als Entwurf in die TikTok-Inbox.

Ohne ACCOUNT: prüft alle aktiven Accounts und postet dort, wo laut Zeitplan heute noch ein Post fällig ist
(fällig = letzte eingestellte Uhrzeit ist höchstens 3 h her und seitdem kein geplanter Post; nichts wird nachgeholt).
Mit ACCOUNT=name: postet sofort ein Set für diesen Account (mit ANZAHL=n gleich mehrere, "Rapid Fire").
Manuelle Sends werden als "manuell" markiert und zählen nicht für die geplanten Uhrzeiten.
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
from insights import LIB, theme_of, active_group, direct_share, finalize_caption, lib_share, match_videos, plan_order, post_scores

TZ = ZoneInfo(timezone_name())
DRY = "--dry-run" in sys.argv or os.environ.get("DRY_RUN") == "1"
FORCE_ACCOUNT = os.environ.get("ACCOUNT", "").strip()
VIDEO_MODE = os.environ.get("MODE", "").strip() == "video"   # eigener Vorgang für Videos (post_video.yml); sonst nur Slides
ONLY_THEME = os.environ.get("THEME", "").strip()   # optional: nur Posts, deren Name das enthält
try:
    COUNT = max(1, min(5, int(os.environ.get("ANZAHL", "1") or 1)))
except ValueError:
    COUNT = 1
DAILY_LIMIT = 5   # TikTok: max. 5 NOCH NICHT VERÖFFENTLICHTE Entwürfe pro 24 h – das prüft TikTok selbst.
# Getestet 2026-12-06: Nach dem Veröffentlichen nimmt TikTok wieder neue an. Deshalb keine eigene Sperre mehr;
# lehnt TikTok ab (spam_risk_too_many_pending_share), hören wir für diesen Account auf und versuchen es später.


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


def is_video_entry(p):
    return bool(p.get("video"))


def is_ok(p):
    # Nur was TikTok wirklich angenommen hat zählt; PROCESSING_* (hängt) gilt als nicht gesendet und wird neu versucht
    return p.get("status") != "FAILED" and not str(p.get("status", "")).startswith("PROCESSING")


def due(cfg, posted, now):
    posted = [p for p in posted if is_video_entry(p) == VIDEO_MODE]   # Slides und Videos zählen ihre Zeit-Slots getrennt
    """Fällig nur zur eingestellten Uhrzeit: die letzte vergangene Uhrzeit von heute, höchstens 3 Stunden her
    (GitHub startet Zeitplan-Läufe oft verspätet), und seit dieser Uhrzeit noch kein geplanter Post.
    Verpasste frühere Uhrzeiten werden NICHT nachgeholt. Manuelle Sends (Jetzt senden, Rapid Fire) zählen nicht."""
    if "post_times" in cfg:                       # Uhrzeiten in lokaler Zeit (Standard)
        local = now.astimezone(TZ)
        hours = cfg["post_times"]
    else:                                         # ältere Konfiguration in UTC
        local = now.astimezone(timezone.utc)
        hours = cfg.get("post_times_utc", [])
    passed = sorted(int(h) for h in hours if int(h) <= local.hour)
    if not passed:
        return False
    slot = local.replace(hour=passed[-1], minute=0, second=0, microsecond=0)
    if local - slot > timedelta(hours=3):
        return False
    return not any(is_ok(p) and not p.get("manuell") and datetime.fromisoformat(p["at"]) >= slot for p in posted)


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
    out, seen = [], set()
    for s in lib_share(lib, account, cfg, accounts, groups, elsewhere) + direct_share(lib, account, cfg, accounts, elsewhere):
        if s["id"] not in seen:
            seen.add(s["id"]); out.append(s)
    return out


def post_one(account, cfg, accounts):
    groups = load_groups()
    if VIDEO_MODE:
        return post_one_video(account, cfg)
    sets = [s for s in load_sets(account, cfg) if not s.get("video")] + library_sets(account, cfg, accounts, groups)
    posted = load_posted(account)
    cfg = {**cfg, "batches": {**_config().get(LIB, {}).get("batches", {}), **cfg.get("batches", {})}}
    wanted = plan_order([s for s in sets if not ONLY_THEME or ONLY_THEME.lower() in s["id"].lower()], cfg, groups=groups)
    if not wanted:
        print(f"[{account}] Keine aktiven Posts (Ordner docs/{account}/posts/ leer, alle Batches pausiert/ausgeblendet "
              f"oder die Gruppe enthält keine Batches dieses Accounts).")
        return
    photo = [p for p in posted if not is_video_entry(p)]   # Runden zählen nur Slides
    runde = max([p.get("runde", 1) for p in photo if is_ok(p)] or [1])
    done = {p["id"] for p in photo if is_ok(p) and p.get("runde", 1) == runde}
    todo = [s for s in wanted if s["id"] not in done]
    if not todo:
        if not cfg.get("rotation", True):
            print(f"[{account}] Alle Posts sind durch, Rotation ist aus. Bitte neue Inhalte hinzufügen.")
            return
        runde += 1
        todo = wanted
        print(f"[{account}] Alle {len(wanted)} Posts sind durch – Runde {runde} beginnt von vorne.")
    winners = runde >= 2 and cfg.get("gewinner_zuerst", True)
    if winners or active_group(cfg, groups) or cfg.get("direkt"):
        todo = plan_order(todo, cfg, view_scores(account, todo) if winners else None, groups, seed=f"{account}-{runde}")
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
    if s.get("video"):
        pid = send_video(token, s["video"], s["id"])
    else:
        pid = send_photos(token, s, urls, cfg)
    status, reason = "PROCESSING", ""
    for _ in range(60 if s.get("video") else 30):   # Videos brauchen länger (bis ca. 10 Min.)
        time.sleep(10)
        st = api("/post/publish/status/fetch/", token, {"publish_id": pid})
        status, reason = st.get("status", "?"), st.get("fail_reason", "")
        if status in ("SEND_TO_USER_INBOX", "PUBLISH_COMPLETE", "FAILED"):
            break
    return finish(account, posted, s, runde, pid, status, reason)


def post_one_video(account, cfg):
    """Eigener Vorgang für Videos: das nächste noch nicht gesendete Video der Account-Queue, ohne Caption und Hashtags.
    Keine Rotation: ein Video geht nur einmal raus (neu senden = im Posted-Tab von Autoforge erneut übergeben)."""
    posted = load_posted(account)
    sent = {p["id"] for p in posted if is_ok(p)}   # auch ältere Einträge ohne Video-Markierung
    todo = sorted((s for s in load_sets(account, cfg) if s.get("video") and s["id"] not in sent),
                  key=lambda s: (s["video"].get("at", ""), s["id"]))
    wish = cfg.get("video_reihenfolge") or []   # von Hans in der Steuerzentrale festgelegte Reihenfolge, Rest nach Übergabezeit
    if wish:
        todo.sort(key=lambda s: wish.index(s["id"]) if s["id"] in wish else len(wish))
    if ONLY_THEME:
        todo = [s for s in todo if ONLY_THEME.lower() in s["id"].lower()]
    if not todo:
        print(f"[{account}] Keine Videos in der Queue.")
        return False
    s = todo[0]
    print(f"[{account}] Video {s['id']}, danach noch {len(todo) - 1} in der Queue. Ohne Caption.")
    if DRY:
        print(f"[{account}] Probelauf ok, nichts hochgeladen.")
        return False
    token = fresh_access_token(account)
    pid = send_video(token, s["video"], s["id"])
    status, reason = "PROCESSING", ""
    for _ in range(60):
        time.sleep(10)
        st = api("/post/publish/status/fetch/", token, {"publish_id": pid})
        status, reason = st.get("status", "?"), st.get("fail_reason", "")
        if status in ("SEND_TO_USER_INBOX", "PUBLISH_COMPLETE", "FAILED"):
            break
    return finish(account, posted, s, 1, pid, status, reason)


def find_asset(video, vid):
    """Datei im Release "videos" suchen: erst die gespeicherte URL, sonst per Release-Liste (z. B. nach Umbenennung/Neu-Rendern)."""
    r = requests.get(video["url"], timeout=300)
    if r.status_code != 404:
        r.raise_for_status()
        return r.content
    repo, tok = os.environ.get("GITHUB_REPOSITORY", ""), os.environ.get("GH_TOKEN", "")
    if repo and tok:
        h = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"}
        rel = requests.get(f"https://api.github.com/repos/{repo}/releases/tags/videos", headers=h, timeout=60)
        if rel.ok:
            for a in rel.json().get("assets", []):
                if vid and (a["name"].endswith(f"_{vid}.mp4") or a["name"] == f"forge_{vid}.mp4"):
                    d = requests.get(a["url"], headers={**h, "Accept": "application/octet-stream"}, timeout=300)
                    d.raise_for_status()
                    print(f"Video unter neuem Namen gefunden: {a['name']}")
                    return d.content
    raise RuntimeError(f"Videodatei {video.get('asset', video['url'])} liegt nicht (mehr) im Release „videos“. "
                       "In Autoforge neu rendern oder das Video im Posted-Tab erneut übergeben.")


def send_photos(token, s, urls, cfg):
    data = api("/post/publish/content/init/", token, {
        "media_type": "PHOTO",
        "post_mode": "MEDIA_UPLOAD",          # landet als Entwurf in der TikTok-Inbox
        "is_aigc": bool(s.get("is_aigc", cfg.get("is_aigc", False))),
        "post_info": {"title": s["title"][:90], "description": s["description"][:4000]},
        "source_info": {"source": "PULL_FROM_URL", "photo_images": urls, "photo_cover_index": 0},
    })
    return data["publish_id"]


def send_video(token, video, vid=""):
    """Video als Entwurf in die TikTok-Inbox (FILE_UPLOAD). Die Datei liegt als Release-Datei auf GitHub.
    Hinweis: Über die Inbox-Schnittstelle lässt sich keine Caption mitgeben, die schreibst du in der App."""
    blob = find_asset(video, vid)
    size = len(blob)
    if size <= 64 * 1024 * 1024:
        chunk, count = size, 1
    else:
        chunk = 32 * 1024 * 1024
        count = size // chunk                     # letzter Teil nimmt den Rest mit (max. 128 MB erlaubt)
    print(f"Video: {size / 1e6:.1f} MB in {count} Teil(en)")
    data = api("/post/publish/inbox/video/init/", token, {
        "source_info": {"source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": count}})
    url = data["upload_url"]
    for k in range(count):
        a = k * chunk
        b = size if k == count - 1 else a + chunk
        up = requests.put(url, data=blob[a:b], timeout=600, headers={
            "Content-Type": video.get("type", "video/mp4"), "Content-Length": str(b - a), "Content-Range": f"bytes {a}-{b - 1}/{size}"})
        if up.status_code not in (200, 201, 206):
            raise RuntimeError(f"Video-Upload Teil {k + 1}/{count} fehlgeschlagen ({up.status_code}): {up.text[:200]}")
    return data["publish_id"]


def finish(account, posted, s, runde, pid, status, reason):
    posted.append({"id": s["id"], "runde": runde, "publish_id": pid, "status": status, "fail_reason": reason,
                   **({"manuell": True} if FORCE_ACCOUNT else {}), **({"video": True} if s.get("video") else {}), "at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    save_posted(account, posted)
    if status == "FAILED":
        raise RuntimeError(f"TikTok hat {s['id']} abgelehnt: {reason}. Wird beim nächsten Lauf erneut versucht.")
    if status not in ("SEND_TO_USER_INBOX", "PUBLISH_COMPLETE"):
        raise RuntimeError(f"TikTok hat {s['id']} noch nicht in die Inbox gelegt (Status {status}). Es gilt nicht als gesendet und wird beim nächsten Lauf erneut versucht.")
    print(f"[{account}] Entwurf gesendet ({status}). In der TikTok-App die Inbox öffnen, Sound wählen, posten."
          )
    return True


accounts = load_accounts()
now = datetime.now(timezone.utc)
if FORCE_ACCOUNT:
    if FORCE_ACCOUNT not in accounts:
        raise SystemExit(f"Unbekannter Account '{FORCE_ACCOUNT}'. Vorhanden: {', '.join(accounts)}")
    targets = [FORCE_ACCOUNT]
else:
    targets = [a for a, c in accounts.items() if c.get("enabled", True) and due(c, load_posted(a), now)]
    print("Fällig:", ", ".join(targets) or "keiner")

errors = []
for a in targets:
    try:
        n = COUNT if FORCE_ACCOUNT else 1
        for i in range(n):
            if n > 1:
                print(f"[{a}] Rapid Fire {i + 1}/{n}")
            ok = post_one(a, accounts[a], accounts)
            if ok and not DRY:
                (state_dir(a) / "inbox_full.json").unlink(missing_ok=True)   # Inbox nimmt wieder an
            if not ok or DRY:
                break
    except Exception as e:                   # ein Account-Fehler stoppt die anderen nicht
        if "pending_share" in str(e):         # kein Fehler: Inbox voll, später erneut
            print(f"[{a}] TikTok-Inbox voll: schon {DAILY_LIMIT} unveröffentlichte Entwürfe. Veröffentliche ein paar, dann geht es weiter.")
            (state_dir(a) / "inbox_full.json").write_text(json.dumps({"at": datetime.now(timezone.utc).isoformat(timespec="seconds")}))
            if FORCE_ACCOUNT:                 # manueller Klick: Lauf rot, damit es nicht nach Erfolg aussieht
                errors.append(a + " (TikTok-Inbox voll)")
            continue
        print(f"[{a}] FEHLER: {e}")
        errors.append(a)
if errors:
    raise SystemExit(f"Fehler bei: {', '.join(errors)}")
