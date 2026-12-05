"""Holt Statistiken (Follower, Likes, Aufrufe pro Post) für alle verbundenen Accounts.

Speichert pro Account state/<Account>/stats.json:
  profile  = Name, Avatar, Follower, Likes …
  history  = ein Eintrag pro Tag (Follower/Likes/Posts) für den Verlauf
  videos   = die letzten bis zu 60 Posts mit Aufrufen, Likes, Kommentaren, Shares
Läuft automatisch höchstens alle STATS_EVERY_H Stunden mit (oder sofort mit FORCE=1).
Benötigt die Scopes user.info.stats und video.list (Account danach einmal neu verbinden).
"""
import json, os
from datetime import datetime, timezone
import requests
from platform_api import API, fresh_access_token, load_accounts, state_dir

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


def fetch(account):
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
        today = now.date().isoformat()
        entry = {"date": today, "followers": user.get("follower_count", 0), "likes": user.get("likes_count", 0),
                 "videos": user.get("video_count", 0), "following": user.get("following_count", 0)}
        history = [h for h in history if h["date"] != today] + [entry]
        history = history[-400:]
    out = {"updated": now.isoformat(timespec="seconds"), "error": error,
           "profile": user or old.get("profile", {}), "history": history, "videos": videos}
    f.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if user:
        print(f"[{account}] {user.get('follower_count', 0)} Follower, {len(videos)} Posts abgerufen")


for a, c in load_accounts().items():
    if ONLY and a != ONLY:
        continue
    if not (c.get("enabled") or ONLY) or not (state_dir(a) / "token.enc").exists():
        continue
    try:
        fetch(a)
    except Exception as e:                                   # Statistik darf das Posten nie stören
        print(f"[{a}] Statistik-Fehler: {e}")
