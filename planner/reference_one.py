"""Analysiert ein einzelnes Referenz-Video (YouTube). Wird von reference.py je Video gestartet.
Baut aus einem Link forge/references/<Gruppe>/<Video>/analysis.md + frames/ + contact_N.jpg und setzt den Status in forge/references.json.
Umgebungsvariablen: GROUP, VID, URL."""
import glob, json, os, re, subprocess, sys, tempfile
from datetime import datetime, timezone
from urllib.parse import urlparse
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GROUP, VID, URL = os.environ["GROUP"], os.environ["VID"], os.environ["URL"].strip()
REFS = os.path.join(ROOT, "forge", "references.json")
OUT = os.path.join(ROOT, "forge", "references", GROUP, VID)
MAX_FRAMES, MAX_CUTS = 36, 24


def setstatus(**kw):
    try:
        data = json.load(open(REFS, encoding="utf-8"))
    except Exception:
        data = {"groups": []}
    for g in data.get("groups", []):
        if g.get("id") == GROUP:
            for v in g.get("videos", []):
                if v.get("id") == VID:
                    v.update(kw)
    json.dump(data, open(REFS, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    open(REFS, "a").write("\n")


def gitq(*a):
    return subprocess.run(["git", "-C", ROOT, *a], capture_output=True, text=True)


def prog(pc):
    """Fortschritt in % sofort ins Repo schreiben, damit die Oberfläche ihn zeigt (nur der Eintrag dieses Videos)."""
    try:
        gitq("config", "user.name", "slidewise"); gitq("config", "user.email", "slidewise@users.noreply.github.com")
        gitq("checkout", "--", "forge/references.json")
        for _ in range(3):
            gitq("pull", "--rebase", "-q", "-X", "theirs")
            setstatus(progress=pc)
            gitq("add", "forge/references.json")
            if gitq("diff", "--cached", "--quiet").returncode == 0:
                return
            gitq("commit", "-m", "Referenz Fortschritt [skip ci]")
            if gitq("push").returncode == 0:
                return
            gitq("reset", "--soft", "HEAD~1"); gitq("checkout", "--", "forge/references.json")
    except Exception:
        pass


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def fail(msg):
    setstatus(status="error", error=msg[:400], updated=datetime.now(timezone.utc).isoformat())
    print("FEHLER:", msg)
    sys.exit(0)  # Workflow speichert den Fehlerstatus


def ts(sec):
    sec = int(sec)
    return f"{sec // 60}:{sec % 60:02d}"


host = (urlparse(URL).hostname or "").lower()
if urlparse(URL).scheme != "https" or not (host.endswith("youtube.com") or host == "youtu.be"):
    fail("Nur YouTube-Links (https) sind erlaubt.")

prog(5)
work = tempfile.mkdtemp(prefix="ref_")
cookies = os.environ.get("YT_COOKIES", "")
base = ["yt-dlp", "--no-playlist", "-f", "bv*[height<=720]+ba/b[height<=720]/b", "--merge-output-format", "mp4",
        "--write-info-json", "--write-auto-subs", "--write-subs", "--sub-langs", "de.*,en.*", "--sub-format", "vtt",
        "-o", os.path.join(work, "v.%(ext)s"), "--no-warnings"]
if cookies:
    cf = os.path.join(work, "cookies.txt"); open(cf, "w").write(cookies); base += ["--cookies", cf]
INBOX = os.path.join(ROOT, "forge", "references", "_inbox", GROUP, VID)  # vom Referenz-Helfer (PC des Nutzers) hochgeladen
if os.path.exists(os.path.join(INBOX, "v.mp4")):
    import shutil
    for f in glob.glob(os.path.join(INBOX, "*")):
        shutil.copy(f, work)
    print("Video kommt vom Referenz-Helfer, kein Download nötig.")
    cookies = ""
r = None
for clients in ((None, "tv,ios", "web_safari,mweb") if not glob.glob(os.path.join(work, "v.mp4")) else ()):
    cmd = base + (["--extractor-args", f"youtube:player_client={clients}"] if clients else []) + [URL]
    r = run(cmd)
    if glob.glob(os.path.join(work, "v.mp4")):
        break
if not glob.glob(os.path.join(work, "v.mp4")):
    err = (r.stderr or r.stdout or "").strip().splitlines()[-1:] or ["unbekannter Fehler"]
    hint = " YouTube blockiert Server-Abrufe: Referenz-Helfer auf dem PC nutzen (Settings > Referenz-Videos)." if "bot" in " ".join(err).lower() else ""
    fail("Download fehlgeschlagen: " + err[0] + hint)

video = os.path.join(work, "v.mp4")
prog(35)
info = {}
try:
    info = json.load(open(glob.glob(os.path.join(work, "*.info.json"))[0], encoding="utf-8"))
except Exception:
    pass
dur = float(info.get("duration") or 0)
if not dur:
    try:
        dur = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]).stdout.strip())
    except Exception:
        dur = 0
dims = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", video]).stdout.strip()

os.makedirs(os.path.join(OUT, "frames"), exist_ok=True)
for f in glob.glob(os.path.join(OUT, "frames", "*")) + glob.glob(os.path.join(OUT, "contact_*.jpg")):
    os.remove(f)

# 1) gleichmäßige Frames
step = max(3.0, dur / MAX_FRAMES) if dur else 4.0
times = []
t = 0.5
while t < max(dur - 0.3, 1) and len(times) < MAX_FRAMES:
    times.append(t); t += step
frames = []
for t in times:
    p = os.path.join(OUT, "frames", f"t{int(t):04d}.jpg")
    run(["ffmpeg", "-y", "-ss", f"{t:.2f}", "-i", video, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", p])
    if os.path.exists(p):
        frames.append((t, p))

prog(50)
# 2) Schnitte erkennen
sc = run(["ffmpeg", "-i", video, "-vf", "select='gt(scene,0.32)',showinfo", "-f", "null", "-"])
cuts = [float(m) for m in re.findall(r"pts_time:([0-9.]+)", sc.stderr)]
cut_frames = []
for t in cuts[:MAX_CUTS]:
    p = os.path.join(OUT, "frames", f"cut{int(t):04d}.jpg")
    run(["ffmpeg", "-y", "-ss", f"{t + 0.15:.2f}", "-i", video, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", p])
    if os.path.exists(p):
        cut_frames.append((t, p))

prog(65)
# 3) Farbpalette
pal = {}
for _, p in frames:
    try:
        im = Image.open(p).convert("RGB").resize((64, 64)).quantize(6).convert("RGB")
        for c, n in (im.getcolors() or []):
            k = tuple(v // 24 * 24 + 12 for v in n)
            pal[k] = pal.get(k, 0) + c
    except Exception:
        pass
top = sorted(pal.items(), key=lambda x: -x[1])[:8]
total = sum(pal.values()) or 1
palette = ", ".join("#%02x%02x%02x (%d%%)" % (*k, round(c / total * 100)) for k, c in top)

# 4) Lautstärke
vd = run(["ffmpeg", "-i", video, "-af", "volumedetect", "-vn", "-f", "null", "-"]).stderr
mean = re.search(r"mean_volume: (-?[0-9.]+) dB", vd)
mx = re.search(r"max_volume: (-?[0-9.]+) dB", vd)

prog(80)
# 5) Untertitel/Transkript
def parse_vtt(path):
    out, last = [], ""
    for blk in re.split(r"\n\n+", open(path, encoding="utf-8", errors="ignore").read()):
        m = re.search(r"(\d+):(\d+):([\d.]+) --> ", blk) or re.search(r"(\d+):([\d.]+) --> ", blk)
        if not m:
            continue
        g = m.groups()
        sec = (int(g[0]) * 3600 + int(g[1]) * 60 + float(g[2])) if len(g) == 3 else int(g[0]) * 60 + float(g[1])
        lines = [re.sub(r"<[^>]+>", "", l).strip() for l in blk.splitlines()[1:] if "-->" not in l and l.strip()]
        txt = " ".join(l for l in lines if l)
        if txt and txt != last:
            out.append((sec, txt)); last = txt
    return out

vtts = sorted(glob.glob(os.path.join(work, "*.vtt")), key=lambda p: (0 if ".de" in p else 1, p))
transcript = parse_vtt(vtts[0]) if vtts else []
lang = re.search(r"\.([a-z]{2}[\w-]*)\.vtt$", vtts[0]).group(1) if vtts else ""
words = sum(len(t.split()) for _, t in transcript)

prog(90)
# 6) Kontaktbögen
def sheet(items, name):
    cols, w = 4, 270
    rows = (len(items) + cols - 1) // cols
    if not rows:
        return
    h = int(w * 16 / 9) if frames and Image.open(frames[0][1]).height > Image.open(frames[0][1]).width else int(w * 9 / 16)
    img = Image.new("RGB", (cols * w, rows * h), (20, 20, 20)); d = ImageDraw.Draw(img)
    for i, (t, p) in enumerate(items):
        im = Image.open(p).convert("RGB"); im.thumbnail((w, h))
        x, y = (i % cols) * w, (i // cols) * h
        img.paste(im, (x, y)); d.rectangle([x, y, x + 54, y + 18], fill=(0, 0, 0)); d.text((x + 4, y + 3), ts(t), fill=(255, 255, 255))
    img.save(os.path.join(OUT, name), quality=80)

sheet(frames, "contact_1.jpg")
sheet(cut_frames, "contact_2_cuts.jpg")

title = info.get("title") or URL
cpm = round(len(cuts) / (dur / 60), 1) if dur else 0
md = [f"# Referenz-Analyse: {title}", "",
      f"- Link: {URL}", f"- Kanal: {info.get('uploader') or info.get('channel') or '?'}",
      f"- Länge: {ts(dur)} ({int(dur)} s), Format: {dims or '?'}", f"- Aufrufe: {info.get('view_count', '?')}, hochgeladen: {info.get('upload_date', '?')}",
      f"- Schnitte: {len(cuts)} erkannt, ca. {cpm} pro Minute (durchschnittlich alle {round(dur / len(cuts), 1) if cuts else '–'} s)",
      f"- Lautstärke: mittel {mean.group(1) if mean else '?'} dB, Spitze {mx.group(1) if mx else '?'} dB",
      f"- Farbpalette (häufigste): {palette or '?'}",
      f"- Sprache/Text: {('Transkript (' + lang + '), ' + str(words) + ' Wörter, ca. ' + str(round(words / (dur / 60))) + ' Wörter/min') if transcript else 'kein Transkript vorhanden'}", "",
      "## Bilder", "", "Kontaktbogen (gleichmäßig, Zeit oben links): contact_1.jpg", "Bilder an Schnitten: contact_2_cuts.jpg", "Einzelne Frames: frames/", "",
      "## Beschreibung des Uploaders", "", (info.get("description") or "").strip()[:1500], "", "## Transkript mit Zeit", ""]
md += [f"[{ts(s)}] {t}" for s, t in transcript] or ["(keins)"]
md += ["", "## Schnittzeiten", "", ", ".join(ts(c) for c in cuts[:120]) or "(keine erkannt)", ""]
open(os.path.join(OUT, "analysis.md"), "w", encoding="utf-8").write("\n".join(md))

setstatus(status="done", error="", title=title, channel=info.get("uploader") or "", duration=int(dur), cuts=len(cuts),
          updated=datetime.now(timezone.utc).isoformat())
print("OK", title)
