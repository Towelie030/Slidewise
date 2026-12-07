"""Autoforge RENDER: macht aus einer approved Idea ein fertiges 1080x1920-Video (Content-Modus).

Ablauf pro Idea: Voiceover (Kokoro) -> Bilder (kostenlos, mit Ersatz-Hintergrund) -> Animation (HyperFrames)
-> Release-Datei "videos" -> Post-Ordner im TikTok-Account (docs/S<n>/posts/<id>/), den Slidewise zu den Zeiten
des Accounts als Entwurf in die TikTok-Inbox legt. Status danach: "done".
Fortschritt steht in item.render {stage, pct, at, error} und wird zwischendurch committed (Anzeige in der Steuerzentrale).
Ad-Modus kommt mit V1.30 und wird hier übersprungen."""
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

import requests

import forge_hf

REPO = Path(__file__).resolve().parent.parent
FORGE = REPO / "forge"
HFD = Path(__file__).resolve().parent / "hyperframes"
JOB = HFD / "job"
MAX_PER_RUN = int(os.environ.get("RENDER_MAX", "2"))
FPS = 30
OFFLINE = os.environ.get("RENDER_OFFLINE") == "1"      # Test: keine Bilder aus dem Netz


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


def fetch_image(visual, style, dest, seed):
    """Kostenloses Bild-Modell (Pollinations, kein Key). Gibt es nichts, bleibt der fließende Verlauf."""
    if OFFLINE: return False
    prompt = f"{visual}. Art style (same in every image): {style}. 2D comic book illustration, flat 2D, not 3D, not photo-realistic. Vertical 9:16, no text, no letters, no watermark, clean, high quality"
    url = "https://image.pollinations.ai/prompt/" + urllib.parse.quote(prompt[:900]) + f"?width=1080&height=1920&nologo=true&seed={seed}&model=flux"
    for i in range(3):
        try:
            r = requests.get(url, timeout=120)
            if r.status_code == 200 and r.headers.get("content-type", "").startswith("image") and len(r.content) > 20000:
                dest.write_bytes(r.content); return True
        except requests.RequestException: pass
        time.sleep(4 * (i + 1))
    return False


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

    progress(iid, "voice", 10)
    if os.environ.get("RENDER_FAKE_TTS"):
        from forge_tts import _spread
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=200:duration=12", str(JOB / "voice.wav")], check=True)
        dur, words = 12.0, _spread(vo.split(), 12.0)
    else:
        from forge_tts import synth
        dur, words = synth(vo, JOB / "voice.wav")
    total = round(dur + 0.8, 3)
    tm = timing(scenes, total)

    progress(iid, "images", 30)
    style = (proj.get("style") or "").strip()
    if not style:
        try: style = json.loads((REPO / "forge" / "styles.json").read_text(encoding="utf-8")).get(proj.get("id"), {}).get("style", "")
        except Exception: style = ""
    style = ("cartoon illustration, " + (style or proj.get("niche") or "flat vector")).strip()
    sc = []
    for i, s in enumerate(scenes):
        img = f"s{i}.jpg"
        ok = fetch_image(s.get("visual", ""), style, JOB / img, sum(map(ord, iid)) % 1000 + i)
        card = ""
        ch = s.get("chart") or {}
        if ch.get("kind") not in (None, "", "none") and ch.get("values"):
            import forge_manim
            if forge_manim.render(ch, JOB / f"card{i}.mp4"): card = f"card{i}.mp4"
        fl = s.get("flow") or {}
        if not card and len(fl.get("steps") or []) >= 2:
            import forge_mcanvas
            if forge_mcanvas.render(fl, JOB / f"card{i}.mp4"): card = f"card{i}.mp4"
        so = s.get("solid") or {}
        if not card and so.get("shape") not in (None, "", "none"):
            import forge_blender
            secs = min(4.0, max(2.0, tm[i][1] - 0.4))
            if forge_blender.render(so, JOB / f"card{i}.mp4", secs): card = f"card{i}.mp4"
        sc.append({"card": card, "text": s.get("text", ""), "image": img if ok else "", "start": tm[i][0], "dur": tm[i][1],
                   "motion": s.get("motion"), "fx": s.get("fx"), "trans": s.get("trans"), "physics": s.get("physics")})
        progress(iid, "images", 30 + int(20 * (i + 1) / len(scenes)))

    wm = proj.get("watermark") or {}
    logo = ""
    if wm.get("file") and (REPO / wm["file"]).exists():
        logo = "logo.png"; shutil.copy(REPO / wm["file"], JOB / logo)
    claim = (wm.get("claim_text") or "") if wm.get("claim", True) else ""
    shutil.copy(forge_hf.gsap_file(), JOB / "gsap.min.js")
    shutil.copy(forge_hf.matter_file(), JOB / "matter.min.js")
    props = {"color": proj.get("color") or "#3d7bf0", "duration": total, "voice": "voice.wav",
             "watermark": {"text": claim or ("" if logo else proj.get("name", "")), "logo": logo}, "scenes": sc, "words": words}
    forge_hf.build(props, JOB)
    for f in ("hyperframes.json", "meta.json"): shutil.copy(HFD / f, JOB / f)

    progress(iid, "video", 55)
    out = HFD / "out" / f"{iid}.mp4"
    out.parent.mkdir(exist_ok=True)
    forge_hf.render(JOB, out)
    return out


def publish(item, proj, mp4):
    """Release-Datei + Post-Ordner im Account. Das Hochladen zu TikTok übernimmt Slidewise (post.py)."""
    iid, acc = item["id"], (proj.get("accounts") or {}).get("tt") or ""
    asset = f"forge_{iid}.mp4"
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    url = f"https://github.com/{repo}/releases/download/videos/{asset}" if repo else str(mp4)
    if os.environ.get("CI"):
        shutil.copy(mp4, f"/tmp/{asset}")
        if subprocess.run(["gh", "release", "view", "videos"], capture_output=True).returncode != 0:
            sh("gh", "release", "create", "videos", "--title", "Slidewise Videos", "--notes", "Ablage für Videos. Nicht löschen.", "--latest=false")
        sh("gh", "release", "upload", "videos", f"/tmp/{asset}", "--clobber")
    handoff = ""
    if re.fullmatch(r"S\d+", acc):
        d = REPO / "docs" / acc / "posts" / iid
        d.mkdir(parents=True, exist_ok=True)
        (d / "video.mp4.json").write_text(json.dumps({"url": url, "asset": asset, "type": "video/mp4", "size": mp4.stat().st_size}), encoding="utf-8")
        (d / "text.txt").write_text(f"{item.get('title', '')}\n\n{item.get('hook', '')}".strip() + "\n", encoding="utf-8")
        handoff = acc
    return url, handoff


def main():
    q = load("queue.json", [])
    projects = {p["id"]: p for p in load("projects.json", [])}
    todo = [x for x in q if x.get("status") == "approved" and not x.get("video_url")
            and (x.get("render") or {}).get("stage") != "error"
            and (projects.get(x["project"]) or {}).get("mode", "content") == "content"]
    only = os.environ.get("ITEM")
    if only: todo = [x for x in q if x["id"] == only]
    print(f"{len(todo)} Idea(s) zu rendern", flush=True)
    for item in todo[:MAX_PER_RUN]:
        proj = projects.get(item["project"]) or {}
        try:
            mp4 = render_one(item, proj)
            progress(item["id"], "upload", 94)
            url, handoff = publish(item, proj, mp4)
            def done(it):
                it["video_url"] = url; it["status"] = "done"; it["render"] = {"stage": "done", "pct": 100, "at": now()}
                if handoff: it["handoff"] = handoff
            save_item(item["id"], done, f"Video fertig: {item.get('title', '')}")
        except Exception as e:
            fail(item["id"], str(e))
    return 0


if __name__ == "__main__":
    sys.exit(main())
