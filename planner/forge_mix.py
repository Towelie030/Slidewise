"""Mischt Soundeffekte (pro Szene aus dem Script) und Hintergrundmusik (pro Projekt) unter das fertig gerenderte Video.
Dateien kommen aus forge/audio/ (einmal erzeugt, siehe audio_lib.py). Fehlt etwas oder schlägt ffmpeg fehl, bleibt das Video unverändert."""
import subprocess
from pathlib import Path

AUDIO = Path(__file__).resolve().parent.parent / "forge" / "audio"
SFX_VOL, MUSIC_VOL = 0.4, 0.19   # Effekte dezent (zusätzlich unter der Stimme abgesenkt), Musik etwas lauter
MAX_SFX = 2.2   # längste Effektdauer in Sekunden (danach ausgeblendet)


def _dur(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(p)], capture_output=True, text=True)
    return float(r.stdout.strip())


def _has_audio(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(p)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def mix(mp4, scenes, mood=""):
    """scenes: [{start, sfx, sfx_t, end}]. sfx_t = genauer Einsatzzeitpunkt (sonst Szenenstart), end = Szenenende.
    Effekte und Musik werden unter der Stimme automatisch abgesenkt (Sidechain), lange Effekte gekürzt und ausgeblendet.
    Gibt eine kurze Beschreibung zurück (leer = nichts gemischt)."""
    mp4 = Path(mp4)
    cues = []
    for s in scenes:
        if not s.get("sfx"): continue
        f = AUDIO / "sfx" / f"{s['sfx']}.mp3"
        if not f.exists(): continue
        t = float(s.get("sfx_t") if s.get("sfx_t") is not None else (s.get("start") or 0) + 0.1)
        end = float(s.get("end") or t + MAX_SFX)
        cues.append((max(0.0, t), f, max(0.6, min(MAX_SFX, end - t))))
    music = AUDIO / "music" / f"{mood}.mp3" if mood else None
    if music and not music.exists(): music = None
    if not cues and not music: return ""
    if not _has_audio(mp4): return ""
    dur = _dur(mp4)
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", str(mp4)]
    want = (1 if cues else 0) + (1 if music else 0)
    fl, n, sfx_labels = [], 1, []
    if want:
        outs = "".join(f"[v{k}]" for k in range(want + 1))
        fl.append(f"[0:a]aresample=44100,asplit={want + 1}{outs}")   # v0 = Stimme im Mix, v1.. = Steuersignal fürs Absenken
    sc_i = 1
    for t, f, L in cues:
        cmd += ["-i", str(f)]
        ms = int(t * 1000)
        fl.append(f"[{n}:a]aresample=44100,atrim=0:{L:.2f},afade=t=out:st={max(0.0, L - 0.3):.2f}:d=0.3,adelay={ms}|{ms},volume={SFX_VOL}[s{n}]"); sfx_labels.append(f"[s{n}]"); n += 1
    labels = ["[v0]"]
    if cues:
        fl.append("".join(sfx_labels) + f"amix=inputs={len(cues)}:normalize=0:duration=longest:dropout_transition=0,apad=whole_dur={dur:.2f}[sfxbus]")
        fl.append(f"[sfxbus][v{sc_i}]sidechaincompress=threshold=0.03:ratio=5:attack=8:release=300[sfxd]"); labels.append("[sfxd]"); sc_i += 1
    if music:
        cmd += ["-stream_loop", "-1", "-i", str(music)]
        fl.append(f"[{n}:a]aresample=44100,atrim=0:{dur:.2f},afade=t=in:d=1.5,afade=t=out:st={max(0, dur - 2.5):.2f}:d=2.5,volume={MUSIC_VOL}[mu]")
        fl.append(f"[mu][v{sc_i}]sidechaincompress=threshold=0.05:ratio=2.5:attack=20:release=500[mud]"); labels.append("[mud]")
    fl.append("".join(labels) + f"amix=inputs={len(labels)}:normalize=0:duration=first:dropout_transition=0,alimiter=limit=0.95[a]")
    out = mp4.with_suffix(".mix.mp4")
    cmd += ["-filter_complex", ";".join(fl), "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", str(out)]
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0 or not out.exists():
        print("Mix fehlgeschlagen:", p.stderr[-300:], flush=True)
        return ""
    out.replace(mp4)
    return f"{len(cues)} Effekte" + (f", Musik {mood}" if music else "")
