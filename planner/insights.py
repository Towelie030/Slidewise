"""Auswertungen aus den TikTok-Statistiken: welcher Post war welches Video, Themen, beste Uhrzeiten.

TikTok verrät bei Entwürfen nicht, welches Video daraus wurde. Deshalb ordnen wir über den Text zu:
Titel bzw. Anfang der Beschreibung, die wir gesendet haben, gegen Titel/Beschreibung der Videos.
"""
import re
from datetime import datetime, timezone

VIRAL_TAGS = ["fyp", "foryou", "viral", "trending"]
CTA = {
    "deutsch": ["👉 Folge für mehr!", "Folg mir für Teil 2 👀", "➕ Folgen, damit du nichts verpasst!",
                "Mehr davon? Dann folge mir 🔔"],
    "englisch": ["👉 Follow for more!", "Follow for part 2 👀", "➕ Follow so you don't miss the next one!",
                 "Want more? Follow me 🔔"],
}
FOLLOW_RE = re.compile(r"folg|follow", re.I)


def theme_of(post_id: str) -> str:
    """'001_luftpolsterfolie_01' -> 'luftpolsterfolie', '017-strand.jpg' -> 'strand'."""
    name = re.sub(r"\.[a-z0-9]+$", "", post_id, flags=re.I)
    name = re.sub(r"^\d+[\s_\-.]*", "", name)
    name = re.sub(r"[\s_\-.]*\d+$", "", name)
    name = re.sub(r"[_\-.]+", " ", name).strip().lower()
    return name or "sonstiges"


def _norm(s: str) -> str:
    s = re.sub(r"#\S+", " ", s or "")
    return re.sub(r"[^0-9a-zäöüß]+", "", s.lower())


def match_videos(sets, videos):
    """{post_id: [video, ...]} – Zuordnung über Titel oder Beschreibungsanfang."""
    out = {}
    keys = []
    for s in sets:
        t, d = _norm(s.get("title", "")), _norm(s.get("description", ""))[:40]
        keys.append((s["id"], t if len(t) >= 6 else "", d if len(d) >= 12 else ""))
    for v in videos:
        vt = _norm(v.get("title", ""))
        vd = _norm(v.get("video_description", "")) or vt
        for pid, t, d in keys:
            if (t and (vt.startswith(t) or vd.startswith(t))) or (d and (d in vd or d in vt)):
                out.setdefault(pid, []).append(v)
                break
    return out


def post_scores(matches):
    """Bester Aufrufwert pro Post (falls er schon mehrmals gepostet wurde)."""
    return {pid: max(v.get("view_count", 0) for v in vs) for pid, vs in matches.items() if vs}


def theme_table(matches):
    agg = {}
    for pid, vs in matches.items():
        th = theme_of(pid)
        a = agg.setdefault(th, {"theme": th, "posts": 0, "views": 0, "likes": 0, "comments": 0, "shares": 0})
        for v in vs:
            a["posts"] += 1
            for k, f in (("views", "view_count"), ("likes", "like_count"), ("comments", "comment_count"), ("shares", "share_count")):
                a[k] += v.get(f, 0)
    rows = []
    for a in agg.values():
        n = max(a["posts"], 1)
        rows.append({**a, "avg_views": round(a["views"] / n), "avg_likes": round(a["likes"] / n),
                     "er": round(100 * (a["likes"] + a["comments"] + a["shares"]) / a["views"], 2) if a["views"] else 0})
    return sorted(rows, key=lambda r: r["avg_views"], reverse=True)


def best_hours(videos, tz, count, min_videos=8, earliest=7, latest=23, gap=3):
    """Uhrzeiten mit den meisten Aufrufen (geglättet über ±1 Stunde). None, wenn zu wenig Daten."""
    pts = [(datetime.fromtimestamp(v["create_time"], timezone.utc).astimezone(tz).hour, v.get("view_count", 0))
           for v in videos if v.get("create_time")]
    if len(pts) < min_videos or count < 1:
        return None
    score = {}
    for h in range(earliest, latest + 1):
        near = [vw for hh, vw in pts if min(abs(hh - h), 24 - abs(hh - h)) <= 1]
        if near:
            score[h] = sum(near) / len(near)
    chosen = []
    for h, _ in sorted(score.items(), key=lambda x: x[1], reverse=True):
        if all(abs(h - c) >= gap for c in chosen):
            chosen.append(h)
        if len(chosen) == count:
            break
    return sorted(chosen) if len(chosen) == count else None


def fnv(text: str) -> int:
    """Kleiner, stabiler Hash (FNV-1a, 32 Bit) – identisch in docs/app.js, damit die Vorschau stimmt."""
    h = 0x811C9DC5
    for b in text.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def hidden_themes(groups):
    """Batches, die nur in ausgeblendeten Gruppen stecken, sind komplett aus dem Spiel."""
    vis, hid = set(), set()
    for g in (groups or {}).values():
        (hid if g.get("ausgeblendet") else vis).update(g.get("batches", []))
    return hid - vis


def active_group(cfg, groups):
    g = (groups or {}).get(cfg.get("gruppe") or "")
    return g if g and not g.get("ausgeblendet") else None


LIB = "_library"   # Batch-Bibliothek: docs/_library/posts/


def lib_share(lib_sets, account, cfg, accounts, groups, posted_elsewhere=()):
    """Posts aus der Bibliothek, die dieser Account bekommt: Batches seiner Gruppe, aufgeteilt auf alle
    aktiven Accounts mit derselben Gruppe (zufällig, aber gleichmäßig). Kein Post geht an zwei Accounts."""
    grp = active_group(cfg, groups)
    if not grp:
        return []
    members = [a for a, c in accounts.items() if c.get("gruppe") == cfg.get("gruppe") and (c.get("enabled", True) or a == account)]
    if account not in members:
        return []
    want = set(grp.get("batches", []))
    by_theme = {}
    for s in lib_sets:
        k = theme_of(s["id"])
        if k in want:
            by_theme.setdefault(k, []).append(s)
    seq = bool(grp.get("reihe"))   # der Reihe nach: Teil 1 + Teil 2 (zwei aufeinanderfolgende Posts) an denselben Account
    out = []
    for k, lst in by_theme.items():
        lst = sorted(lst, key=lambda s: s["id"]) if seq else sorted(lst, key=lambda s: fnv(f"{k}|{s['id']}"))
        out += [s for i, s in enumerate(lst) if members[((i // 2) if seq else i) % len(members)] == account and s["id"] not in posted_elsewhere]
    return out


def order_sets(sets, cfg, scores=None, groups=None, seed=""):
    """Batches (= Thema aus dem Ordnernamen) anwenden: pausierte und ausgeblendete weglassen, Reihenfolge.
    Hat der Account eine Gruppe, kommen nur deren Batches dran, zufällig gemischt (seed = Account + Runde).
    scores (optional): Aufrufe pro Post → die Gewinner zuerst."""
    conf = cfg.get("batches", {})
    hidden = hidden_themes(groups)
    grp = active_group(cfg, groups)
    allowed = set(grp.get("batches", [])) if grp else None
    buckets = {}
    for s in sets:
        k = theme_of(s["id"])
        if conf.get(k, {}).get("pausiert") or k in hidden or (allowed is not None and k not in allowed):
            continue
        buckets.setdefault(k, []).append(s)
    if grp and grp.get("reihe"):                      # Gruppe der Reihe nach: Batch für Batch (Reihenfolge der Gruppe), je 1 … N
        return [s for k in grp.get("batches", []) for s in sorted(buckets.get(k, []), key=lambda s: s["id"])]
    if grp:                                            # Gruppe: alles zusammengewürfelt
        out = sorted((s for k in buckets for s in buckets[k]), key=lambda s: fnv(f"{seed}|{s['id']}"))
        if scores:
            out.sort(key=lambda s: (s["id"] not in scores, -scores.get(s["id"], 0)))
        return out
    if scores:
        for k in buckets:
            buckets[k].sort(key=lambda s: (s["id"] not in scores, -scores.get(s["id"], 0)))
    wish = [k for k in cfg.get("batch_reihenfolge", []) if k in buckets]
    order = wish + [k for k in buckets if k not in wish]
    if cfg.get("batch_modus") == "gemischt":          # abwechselnd: A1, B1, C1, A2, B2, …
        lists, out = [list(buckets[k]) for k in order], []
        while any(lists):
            for l in lists:
                if l:
                    out.append(l.pop(0))
        return out
    return [s for k in order for s in buckets[k]]   # nacheinander: erst alle von A, dann B …


def direct_share(lib_sets, account, cfg, accounts, posted_elsewhere=()):
    """Einzeln zugewiesene Batches (cfg["direkt"]): alle Posts des Batches, der Reihe nach. Hat mehr als ein
    Account denselben Batch, wird paarweise aufgeteilt (Teil 1 + Teil 2 bleiben zusammen)."""
    out = []
    for k in cfg.get("direkt", []):
        members = [a for a, c in accounts.items() if k in c.get("direkt", []) and (c.get("enabled", True) or a == account)]
        if account not in members:
            continue
        lst = sorted((s for s in lib_sets if theme_of(s["id"]) == k), key=lambda s: s["id"])
        out += [s for i, s in enumerate(lst) if members[(i // 2) % len(members)] == account and s["id"] not in posted_elsewhere]
    return out


def plan_items(cfg, groups):
    """Reihenfolge des Accounts: einzelne Batches (cfg["direkt"]) und die Gruppe an Position cfg["gruppe_pos"]."""
    items = [("b", k) for k in cfg.get("direkt", [])]
    if active_group(cfg, groups):
        items.insert(max(0, min(int(cfg.get("gruppe_pos", 0) or 0), len(items))), ("g", cfg["gruppe"]))
    return items


def plan_order(sets, cfg, scores=None, groups=None, seed=""):
    """Postreihenfolge eines Accounts. Ohne einzelne Batches wie bisher (order_sets). Mit einzelnen Batches
    von oben nach unten: Gruppe nach ihrer Einstellung, einzelne Batches immer der Reihe nach (1 … N)."""
    if not cfg.get("direkt"):
        return order_sets(sets, cfg, scores, groups, seed)
    conf, out, used = cfg.get("batches", {}), [], set()
    for t, v in plan_items(cfg, groups):
        if t == "g":
            seg = order_sets(sets, cfg, scores, groups, seed)
        elif conf.get(v, {}).get("pausiert"):
            continue
        else:
            seg = sorted((s for s in sets if theme_of(s["id"]) == v), key=lambda s: s["id"])
        for s in seg:
            if s["id"] not in used:
                used.add(s["id"]); out.append(s)
    return out


def finalize_caption(post_id, desc, cfg):
    """Folgen-Aufruf und virale Hashtags sicherstellen (gilt auch für schon gespeicherte Captions)."""
    desc = (desc or "").strip()
    body = re.sub(r"(?:\s*#\S+)+\s*$", "", desc).strip()
    tags = re.findall(r"#(\S+)", desc[len(body):])
    if cfg.get("follow_cta", True) and not FOLLOW_RE.search(body):
        lang = "englisch" if cfg.get("sprache", "Englisch").lower().startswith(("eng", "en")) else "deutsch"
        options = CTA[lang]
        body = (body + "\n" if body else "") + options[sum(map(ord, post_id)) % len(options)]
    tags += [t.lstrip("#") for t in cfg.get("batches", {}).get(theme_of(post_id), {}).get("hashtags", [])]
    if cfg.get("viral_hashtags", True):
        tags += VIRAL_TAGS
    seen, out = set(), []
    for t in tags:
        if t.lower() not in seen:
            seen.add(t.lower()); out.append(t)
    return (body + ("\n\n" + " ".join("#" + t for t in out) if out else "")).strip()
