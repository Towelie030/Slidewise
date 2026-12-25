"""Autoforge RENDER: macht aus einer approved Idea ein fertiges 1080x1920-Video (Content-Modus).

Ablauf pro Idea: Voiceover (ElevenLabs) -> Animation (Claude Code schreibt die HyperFrames-Komposition)-> Video (HyperFrames)
-> Release-Datei "videos" -> Post-Ordner im TikTok-Account (docs/S<n>/posts/<id>/), den Slidewise zu den Zeiten
des Accounts als Entwurf in die TikTok-Inbox legt. Status danach: "done".
Fortschritt steht in item.render {stage, pct, at, error} und wird zwischendurch committed (Anzeige in der Steuerzentrale).
Ad-Modus kommt mit V1.30 und wird hier übersprungen."""
import unicodedata
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import forge_hf

REPO = Path(__file__).resolve().parent.parent
FORGE = REPO / "forge"
HFD = Path(__file__).resolve().parent / "hyperframes"
JOB = HFD / "job"
MAX_PER_RUN = int(os.environ.get("RENDER_MAX", "30"))   # strikt nacheinander; ein Lauf arbeitet alle freigegebenen Videos ab
FPS = 30
OUTRO_DEFAULT = {"en": "That was just the start. Follow along to see what comes next.",
                 "de": "Das war erst der Anfang. Folge mir, um mehr zu sehen."}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sh(*a, **k):
    return subprocess.run(a, check=True, text=True, **k)


def load(name, default):
    p = FORGE / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def save_item(item_id, fn, msg, push=True):
    """Holt den neuesten Stand, ändert nur dieses Item, committed. Ohne Konflikte mit forge.py."""
    for _ in range(4):
        if push and os.environ.get("CI"):
            subprocess.run(["git", "pull", "--rebase", "-q", "-X", "theirs"], cwd=REPO)
        q = load("queue.json", [])
        it = next((x for x in q if x["id"] == item_id), None)
        if it is None: return None
        fn(it); it["updated"] = now()
        (FORGE / "queue.json").write_text(json.dumps(q, ensure_ascii=False, indent=2), encoding="utf-8")
        if not (push and os.environ.get("CI")): return it
        subprocess.run(["git", "add", "-A", "forge/", "docs/"], cwd=REPO)
        c = subprocess.run(["git", "commit", "-q", "-m", f"Autoforge: {msg} [skip ci]"], cwd=REPO, capture_output=True, text=True)
        if c.returncode not in (0, 1): print("commit:", c.stderr.strip(), flush=True)
        if subprocess.run(["git", "push", "-q"], cwd=REPO).returncode == 0: return it
    return it


def progress(item_id, stage, pct):
    print(f"[{item_id}] {stage} {pct}%", flush=True)
    save_item(item_id, lambda it: it.__setitem__("render", {"stage": stage, "pct": pct, "at": now()}), f"Rendern {stage} {pct}%")


def fail(item_id, text):
    print(f"[{item_id}] FEHLER: {text}", flush=True)
    save_item(item_id, lambda it: it.__setitem__("render", {"stage": "error", "pct": 0, "at": now(), "error": text[:300]}), "Render-Fehler")


def timing(scenes, total):
    """Szenen teilen sich die Gesamtdauer: nach Gewicht aus dem Script (weight 1-5), sonst nach Textlänge."""
    w = [float(s.get("weight") or 0) * 10 or (max(8, len(s.get("text", ""))) + 18) for s in scenes]
    tot = sum(w); out, t = [], 0.0
    for i, x in enumerate(w):
        n = total - t if i == len(w) - 1 else round(total * x / tot, 3)
        out.append((round(t, 3), n)); t += n
    return out


def render_one(item, proj):
    iid = item["id"]
    if JOB.exists(): shutil.rmtree(JOB)
    JOB.mkdir(parents=True)
    scenes = item.get("scenes") or []
    vo = (item.get("voiceover") or " ".join(s.get("text", "") for s in scenes)).strip()
    if not scenes or not vo: raise RuntimeError("Script ist leer")

    lang = "de" if str(proj.get("lang", "")).lower().startswith(("de", "ger")) else "en"
    gender = proj.get("voice_id") or ("m" if proj.get("voice") == "m" else "f")
    outro_txt = (item.get("outro") or "").strip() or OUTRO_DEFAULT[lang]
    progress(iid, "voice", 10)
    if os.environ.get("RENDER_FAKE_TTS"):
        from forge_tts import _spread
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=200:duration=12", str(JOB / "voice.wav")], check=True)
        main, dur, outro_at = 12.0, 12.0, None
        words = _spread(vo.split(), 12.0)
    else:
        from forge_tts import synth
        main, dur, words, outro_at = synth(vo, JOB / "voice.wav", lang, gender, outro_txt)
    total = round(dur + 0.8, 3)
    tm = timing(scenes, outro_at or round(main + 0.8, 3))

    from forge import look_of
    lk = dict(look_of(proj)); lk["direction"] = proj.get("direction", "")
    sc = [{"text": s.get("text", ""), "visual": s.get("visual", ""), "weight": s.get("weight"), "start": tm[i][0], "dur": tm[i][1], "sfx": s.get("sfx", "")}
          for i, s in enumerate(scenes)]
    for i, s in enumerate(scenes):   # Einsatz des Effekts: auf dem gewünschten Wort der Szene, sonst kurz nach dem Szenenstart; Whoosh/Riser davor
        t0, t1 = tm[i][0], tm[i][0] + tm[i][1]
        want = re.sub(r"[^\wäöüß]", "", (s.get("sfx_at") or "").lower())
        hit = next((w["start"] for w in words if want and t0 - 0.05 <= w["start"] < t1 and re.sub(r"[^\wäöüß]", "", w["w"].lower()) == want), None)
        lead = 0.2 if sc[i]["sfx"] in ("whoosh", "riser") else 0.0   # Übergangs- und Aufbau-Effekte laufen in den Schnitt hinein
        t = (hit if hit is not None else t0 + 0.12) - lead
        sc[i]["sfx_t"] = round(max(0.0, t), 3); sc[i]["end"] = round(t1, 3)

    wm = proj.get("watermark") or {}
    logo = ""
    if wm.get("file") and (REPO / wm["file"]).exists():
        logo = "logo.png"; shutil.copy(REPO / wm["file"], JOB / logo)
    claim = (wm.get("claim_text") or "") if wm.get("claim", True) else ""
    shutil.copy(forge_hf.gsap_file(), JOB / "gsap.min.js")
    shutil.copy(forge_hf.matter_file(), JOB / "matter.min.js")
    props = {"title": item.get("title") or "", "color": proj.get("color") or "#3d7bf0", "duration": total, "voice": "voice.wav",
             "watermark": {"text": claim or ("" if logo else proj.get("name", "")), "logo": logo}, "scenes": sc, "words": words, "lang": lang,
             "outro": {"start": outro_at, "dur": round(total - outro_at, 3), "text": outro_txt} if outro_at else None}
    for f in ("hyperframes.json", "meta.json"): shutil.copy(HFD / f, JOB / f)

    progress(iid, "animation", 35)
    import forge_cc
    note = forge_cc.compose(JOB, props, lk)
    print(f"[{iid}] Claude Code: {note}", flush=True)

    progress(iid, "video", 65)
    out = HFD / "out" / f"{iid}.mp4"
    out.parent.mkdir(exist_ok=True)
    forge_hf.render(JOB, out)
    try:
        import forge_mix
        note = forge_mix.mix(out, sc, proj.get("music") or "")
        print(f"[{iid}] Audio: {note or 'nichts gemischt (Bibliothek fehlt oder keine Effekte)'}", flush=True)
    except Exception as e:
        print(f"[{iid}] Audio-Mix übersprungen: {e}", flush=True)
    return out


def publish(item, proj, mp4):
    """Release-Datei hochladen. Der Post-Button in der Oberfläche legt das Video in die Account-Queue (Slidewise lädt es dann hoch)."""
    iid, acc = item["id"], (proj.get("accounts") or {}).get("tt") or ""
    slug = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", item.get("title") or "").encode("ascii", "ignore").decode().lower()).strip("-")[:40].strip("-")
    asset = f"{slug}_{iid}.mp4" if slug else f"forge_{iid}.mp4"
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    url = f"https://github.com/{repo}/releases/download/videos/{asset}" if repo else str(mp4)
    if os.environ.get("CI"):
        shutil.copy(mp4, f"/tmp/{asset}")
        if subprocess.run(["gh", "release", "view", "videos"], capture_output=True).returncode != 0:
            sh("gh", "release", "create", "videos", "--title", "Slidewise Videos", "--notes", "Ablage für Videos. Nicht löschen.", "--latest=false")
        sh("gh", "release", "upload", "videos", f"/tmp/{asset}", "--clobber")
    try:   # Vorschaubild für die Oberfläche (Kachel/Poster), liegt in docs/ → GitHub Pages
        th = REPO / "docs" / "forge-thumbs"; th.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "0.05", "-i", str(mp4), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", str(th / f"{iid}.jpg")], check=True)
    except Exception as e:
        print(f"[{iid}] Vorschaubild: {e}", flush=True)
    handoff = ""   # Übergabe an die Account-Queue: per Post-Button in der Oberfläche, oder automatisch bei Projects ohne Approval
    if (proj.get("auto_approve") or item.get("autoflow")) and re.fullmatch(r"S\d+", acc):
        d = REPO / "docs" / acc / "posts" / iid; d.mkdir(parents=True, exist_ok=True)
        (d / "video.mp4.json").write_text(json.dumps({"url": url, "asset": asset, "type": "video/mp4", "at": now()}), encoding="utf-8")   # keine Caption bei Videos
        handoff = acc
    return url, handoff


def pending():
    q = load("queue.json", [])
    projects = {p["id"]: p for p in load("projects.json", [])}
    return projects, [x for x in q if x.get("status") == "approved" and not x.get("video_url") and not x.get("hold")
                      and (x.get("render") or {}).get("stage") != "error"
                      and (projects.get(x["project"]) or {}).get("mode", "content") == "content"]


def main():
    only = os.environ.get("ITEM")
    done_ids = set()
    for _ in range(MAX_PER_RUN):   # nach jedem Video Queue neu lesen: neue Freigaben kommen in dieselbe Reihe, ein Fehler stoppt die anderen nicht
        if only:
            if only in done_ids: break
            q = load("queue.json", []); projects = {p["id"]: p for p in load("projects.json", [])}
            todo = [x for x in q if x["id"] == only]
        else:
            projects, todo = pending()
            todo = [x for x in todo if x["id"] not in done_ids]
        print(f"{len(todo)} Idea(s) zu rendern", flush=True)
        if not todo: break
        item = sorted(todo, key=lambda x: x.get("updated", ""))[0]
        done_ids.add(item["id"])
        proj = projects.get(item["project"]) or {}
        try:
            mp4 = render_one(item, proj)
            progress(item["id"], "upload", 94)
            url, handoff = publish(item, proj, mp4)
            def done(it):
                it["video_url"] = url; it["status"] = "done"; it["render"] = {"stage": "done", "pct": 100, "at": now()}
                if handoff:
                    it["handoff"] = handoff
                    it["posted"] = {"acc": handoff, "label": handoff, "at": now(), "auto": True}
            save_item(item["id"], done, f"Video fertig: {item.get('title', '')}")
        except Exception as e:
            fail(item["id"], str(e))
    return 0


if __name__ == "__main__":
    sys.exit(main())
