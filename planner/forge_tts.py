"""Voiceover mit Kokoro (freie KI-Stimme, läuft kostenlos auf GitHub Actions).
Liefert eine WAV-Datei und Wort-Zeitpunkte für die Untertitel. Fehlen die Zeitpunkte im Modell,
werden sie anhand der Wortlängen über die Sprechdauer verteilt."""
import re

SR = 24000


def _spread(words, total):
    """Notlösung: Zeit proportional zur Wortlänge (+ kleine Pause nach Satzzeichen)."""
    w = [x for x in words if x]
    weights = [len(x) + (4 if re.search(r"[.!?,]$", x) else 0) for x in w]
    s, t, out = sum(weights) or 1, 0.0, []
    for x, wt in zip(w, weights):
        d = total * wt / s
        out.append({"w": x, "start": round(t, 3), "end": round(t + d, 3)}); t += d
    return out


def _align(text, toks):
    """Ordnet die Token-Zeiten den Wörtern des Textes zu (Wörter bleiben exakt wie im Script)."""
    words = text.split(); out, i = [], 0
    for w in words:
        need = len(re.sub(r"\s", "", w)); got, first, last = 0, None, None
        while i < len(toks) and got < need:
            t = toks[i]; got += len(re.sub(r"\s", "", t["text"]))
            first = t["start"] if first is None else first; last = t["end"]; i += 1
        if first is None: return None
        out.append({"w": w, "start": round(first, 3), "end": round(last, 3)})
    return out if i >= len(toks) - 2 else None


def synth(text, wav_path, voice="af_heart"):
    import numpy as np
    import soundfile as sf
    from kokoro import KPipeline
    pipe = KPipeline(lang_code="a")
    audio, toks, offset = [], [], 0.0
    for r in pipe(text, voice=voice, speed=1.0, split_pattern=r"\n+"):
        a = r.audio.numpy() if hasattr(r.audio, "numpy") else np.asarray(r.audio)
        for tk in (getattr(r, "tokens", None) or []):
            s, e = getattr(tk, "start_ts", None), getattr(tk, "end_ts", None)
            if s is None or e is None or not str(tk.text).strip(): continue
            toks.append({"text": str(tk.text), "start": offset + s, "end": offset + e})
        audio.append(a); offset += len(a) / SR
    if not audio: raise RuntimeError("Kokoro lieferte kein Audio")
    sf.write(str(wav_path), np.concatenate(audio), SR)
    return offset, (_align(text, toks) or _spread(text.split(), offset))
