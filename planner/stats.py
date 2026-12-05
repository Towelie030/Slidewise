"""Holt Statistiken (Follower, Likes, Aufrufe pro Post) für alle verbundenen Accounts.

Speichert pro Account state/<Account>/stats.json:
  profile  = Name, Avatar, Follower, Likes …
  history  = ein Eintrag pro Tag (Follower/Likes/Posts) für den Verlauf
  videos   = die letzten bis zu 60 Posts mit Aufrufen, Likes, Kommentaren, Shares
  themes   = Top-Hook-Analyse: welches Thema (aus dem Post-Namen) im Schnitt die meisten Aufrufe holt
  best_hours = Uhrzeiten mit den meisten Aufrufen; bei "zeiten_auto" werden sie als post_times übernommen
Läuft automatisch höchstens alle STATS_EVERY_H Stunden mit (oder sofort mit FORCE=1).
Benötigt die Scopes user.info.stats und video.list (Account danach einmal neu verbinden).
"""
import json, os
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import requests
from folder_sets import build_sets
from insights import best_hours, match_videos, theme_table
from platform_api import API, ROOT, fresh_access_token, load_accounts, state_dir, timezone_name

TZ = ZoneInfo(timezone_name())
CFG_FILE = ROOT / "planner" / "accounts.json"

EVERY_H = float(os.environ.get("STATS_EVERY_H", "3"))
FORCE = os.environ.get("FORCE") == "1"
ONLY = os.environ.get("ACCOUNT", "").strip()
USER_FIELDS = "open_id,display_name,avatar_url,username,follower_count,following_count,likes_count,video_count"
VIDEO_FIELDS = "id,create_time,cover_image_url,share_url,title,video_description,like_count,comment_count,share_count,view_count"


def call(method, path, token, **kw):
    r = requests.request(method, f"{API}{path}", timeout=60, headers={"Authorization": f"Bearer {token}"}, **kw)
    j = r.json()
    err = j.get("error", {})
    if err.get("code") not in (None, "ok"):
        raise RuntimeError(err.get("code") or f"HTTP {r.status_code}")
    return j.get("data", {})


def fetch(account, cfg):
    f = state_dir(account) / "stats.json"
    old = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    now = datetime.now(timezone.utc)
    if not FORCE and old.get("updated"):
        age_h = (now - datetime.fromisoformat(old["updated"])).total_seconds() / 3600
        if age_h < EVERY_H:
            return print(f"[{account}] Statistik aktuell ({age_h:.1f} h alt)")
    token = fresh_access_token(account)
    try:
        user = call("GET", "/user/info/", token, params={"fields": USER_FIELDS}).get("user", {})
        videos, cursor = [], None
        for _ in range(3):                                  # bis zu 60 Posts
            body = {"max_count": 20, **({"cursor": cursor} if cursor else {})}
            d = call("POST", f"/video/list/?fields={VIDEO_FIELDS}", token, json=body)
            videos += d.get("videos", [])
            if not d.get("has_more"):
                break
            cursor = d.get("cursor")
        error = None
    except RuntimeError as e:
        code = str(e)
        print(f"[{account}] Statistik nicht verfügbar: {code}")
        user, videos = {}, old.get("videos", [])
        error = "scope" if "scope" in code else code
    history = old.get("history", [])
    if user:
        today = now.astimezone(TZ).date().isoformat()
        entry = {"date": today, "followers": user.get("follower_count", 0), "likes": user.get("likes_count", 0),
                 "videos": user.get("video_count", 0), "following": user.get("following_count", 0),
                 "views": sum(v.get("view_count", 0) for v in videos)}
        history = [h for h in history if h["date"] != today] + [entry]
        history = history[-400:]
    sets = build_sets(account, ROOT / "docs", cfg)
    matches = match_videos(sets, videos)
    slots = len(cfg.get("post_times", cfg.get("post_times_utc", []))) or 3
    bh = best_hours(videos, TZ, slots)
    out = {"updated": now.isoformat(timespec="seconds"), "error": error,
           "profile": user or old.get("profile", {}), "history": history, "videos": videos,
           "matches": {pid: [v["id"] for v in vs] for pid, vs in matches.items()},
           "themes": theme_table(matches), "best_hours": bh}
    f.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if user:
        print(f"[{account}] {user.get('follower_count', 0)} Follower, {len(videos)} Posts abgerufen, "
              f"{len(matches)} davon Posts aus Slidewise zugeordnet")
    return bh


def apply_best_hours(account, hours):
    """Übernimmt die besten Uhrzeiten, solange der Account auf automatisch steht (Standard)."""
    raw = json.loads(CFG_FILE.read_text(encoding="utf-8"))
    c = raw.get(account, {})
    if not hours or not c.get("zeiten_auto", True) or "post_times" not in c or sorted(c["post_times"]) == hours:
        return
    print(f"[{account}] Beste Uhrzeiten: {c['post_times']} -> {hours}")
    c["post_times"] = hours
    CFG_FILE.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


for a, c in load_accounts().items():
    if ONLY and a != ONLY:
        continue
    if not (state_dir(a) / "token.enc").exists():           # alle verbundenen Accounts, auch pausierte
        continue
    try:
        apply_best_hours(a, fetch(a, c))
    except Exception as e:                                   # Statistik darf das Posten nie stören
        print(f"[{a}] Statistik-Fehler: {e}")
