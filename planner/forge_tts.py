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


def synth(text, wav_path, voice="af_heart"):
    import numpy as np
    import soundfile as sf
    from kokoro import KPipeline
    pipe = KPipeline(lang_code="a")
    audio, words, offset = [], [], 0.0
    for r in pipe(text, voice=voice, speed=1.0, split_pattern=r"\n+"):
        a = r.audio.numpy() if hasattr(r.audio, "numpy") else np.asarray(r.audio)
        for tk in (getattr(r, "tokens", None) or []):
            s, e = getattr(tk, "start_ts", None), getattr(tk, "end_ts", None)
            if s is None or e is None or not str(tk.text).strip(): continue
            words.append({"w": str(tk.text).strip(), "start": round(offset + s, 3), "end": round(offset + e, 3)})
        audio.append(a); offset += len(a) / SR
    if not audio: raise RuntimeError("Kokoro lieferte kein Audio")
    sf.write(str(wav_path), np.concatenate(audio), SR)
    total = offset
    # Satzzeichen-Tokens ("," ".") an das vorige Wort hängen
    merged = []
    for w in words:
        if merged and re.fullmatch(r"[.,!?;:…\"'”’)\-]+", w["w"]): merged[-1]["w"] += w["w"]; merged[-1]["end"] = w["end"]
        else: merged.append(w)
    if len(merged) < max(3, len(text.split()) // 2): merged = _spread(text.split(), total)
    return total, merged
