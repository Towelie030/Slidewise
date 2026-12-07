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


VOICES = {("en", "f"): "af_heart", ("en", "m"): "am_michael",
          ("de", "f"): "de-DE-KatjaNeural", ("de", "m"): "de-DE-ConradNeural"}
_PIPE = {}


def catalog():
    """Stimmen-Katalog (docs/voices.json, derselbe wie in der Oberfläche): {id: {engine, lang, ...}}."""
    import json
    from pathlib import Path
    f = Path(__file__).resolve().parent.parent / "docs" / "voices.json"
    try: return {v["id"]: v for v in json.loads(f.read_text(encoding="utf-8"))["voices"]}
    except Exception: return {}


def resolve(lang, voice):
    """voice = Stimmen-ID aus dem Katalog oder 'f'/'m' (alt). Gibt (Engine, Stimmenname) zurück."""
    v = catalog().get(voice)
    if v and v["lang"] == lang: return v["engine"], v["id"]
    name = VOICES.get((lang, "m" if voice == "m" else "f")) or VOICES[("en", "f")]
    return ("edge" if lang == "de" or "Neural" in name else "kokoro"), name


def _kokoro(text, voice):
    import numpy as np
    from kokoro import KPipeline
    pipe = _PIPE.setdefault("a", KPipeline(lang_code="a"))
    audio, toks, offset = [], [], 0.0
    for r in pipe(text, voice=voice, speed=1.0, split_pattern=r"\n+"):
        a = r.audio.numpy() if hasattr(r.audio, "numpy") else np.asarray(r.audio)
        for tk in (getattr(r, "tokens", None) or []):
            s, e = getattr(tk, "start_ts", None), getattr(tk, "end_ts", None)
            if s is None or e is None or not str(tk.text).strip(): continue
            toks.append({"text": str(tk.text), "start": offset + s, "end": offset + e})
        audio.append(a); offset += len(a) / SR
    if not audio: raise RuntimeError("Kokoro lieferte kein Audio")
    return np.concatenate(audio), toks


def _edge(text, voice):
    """Deutsche Stimme: Microsoft Edge TTS (kostenlos, kein Key), liefert Wortzeiten."""
    import asyncio
    import subprocess
    import numpy as np
    import edge_tts

    async def go():
        mp3, toks = bytearray(), []
        com = edge_tts.Communicate(text, voice, boundary="WordBoundary")
        async for ch in com.stream():
            if ch["type"] == "audio": mp3.extend(ch["data"])
            elif ch["type"] == "WordBoundary":
                s = ch["offset"] / 1e7; toks.append({"text": ch["text"], "start": s, "end": s + ch["duration"] / 1e7})
        return bytes(mp3), toks
    mp3, toks = asyncio.run(go())
    if not mp3: raise RuntimeError("Edge TTS lieferte kein Audio")
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-f", "s16le", "-ac", "1", "-ar", str(SR), "pipe:1"],
                         input=mp3, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0, toks


def speak(text, lang="en", gender="f"):
    """Spricht den Text. lang en/de, gender = Stimmen-ID oder f/m. Gibt (Audio float32 @24k, Wörter [{w,start,end}]) zurück."""
    engine, voice = resolve(lang, gender)
    audio, toks = (_edge if engine == "edge" else _kokoro)(text, voice)
    dur = len(audio) / SR
    return audio, (_align(text, toks) or _spread(text.split(), dur))


def synth(text, wav_path, lang="en", gender="f", outro="", gap=0.55):
    """Voiceover + optional Outro-Satz (nach einer kurzen Pause, mit eigenem Übergang im Bild).
    Gibt zurück: (Dauer Hauptteil, Dauer gesamt, Wörter inkl. Outro, Startzeit Outro oder None)."""
    import numpy as np
    import soundfile as sf
    a, words = speak(text, lang, gender)
    main = len(a) / SR
    start = None
    if outro.strip():
        b, w2 = speak(outro.strip(), lang, gender)
        start = round(main + gap, 3)
        a = np.concatenate([a, np.zeros(int(gap * SR), dtype=a.dtype), b])
        words = words + [{"w": x["w"], "start": round(x["start"] + start, 3), "end": round(x["end"] + start, 3)} for x in w2]
    sf.write(str(wav_path), a, SR)
    return main, len(a) / SR, words, start
