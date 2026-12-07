"""Voiceover mit ElevenLabs (Secret ELEVENLABS_API_KEY, Modell eleven_multilingual_v2: Englisch und Deutsch).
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


VOICES = {("en", "f"): "el_rachel_en", ("en", "m"): "el_adam_en", ("de", "f"): "el_rachel_de", ("de", "m"): "el_adam_de"}


def catalog():
    """Stimmen-Katalog (docs/voices.json, derselbe wie in der Oberfläche): {id: {engine, lang, ...}}."""
    import json
    from pathlib import Path
    f = Path(__file__).resolve().parent.parent / "docs" / "voices.json"
    try: return {v["id"]: v for v in json.loads(f.read_text(encoding="utf-8"))["voices"]}
    except Exception: return {}


def resolve(lang, voice):
    """voice = Stimmen-ID aus dem Katalog oder 'f'/'m' (alt/unbekannt). Gibt (Engine, ElevenLabs-Voice-ID) zurück."""
    cat = catalog()
    v = cat.get(voice)
    if not (v and v["lang"] == lang): v = cat.get(VOICES.get((lang, "m" if voice == "m" else "f")) or VOICES[("en", "f")])
    return "eleven", (v or {}).get("vid") or "21m00Tcm4TlvDq8ikWAM"


TEMPO = 1.08   # Sprechtempo +8 % (Tonhöhe bleibt), Wortzeiten werden mit skaliert


def _eleven(text, voice):
    """ElevenLabs mit Zeitstempeln pro Zeichen; liefert (Audio float32 @24k, Zeichen-Tokens)."""
    import base64
    import os
    import subprocess
    import numpy as np
    import requests
    key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not key: raise RuntimeError("ELEVENLABS_API_KEY fehlt (GitHub-Secret setzen)")
    # Natürlicher: zuerst Eleven v3 (ausdrucksstark), sonst Multilingual v2 mit lockeren Einstellungen (niedrige Stability, mehr Style)
    tries = [("eleven_v3", {"stability": 0.5, "similarity_boost": 0.8, "style": 0.4, "use_speaker_boost": True}),
             ("eleven_multilingual_v2", {"stability": 0.32, "similarity_boost": 0.8, "style": 0.45, "use_speaker_boost": True, "speed": 1.0})]
    r = None
    for model, vs in tries:
        r = requests.post(f"https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps",
                          params={"output_format": "mp3_44100_128"}, headers={"xi-api-key": key},
                          json={"text": text, "model_id": model, "voice_settings": vs}, timeout=180)
        if r.status_code == 200: break
        print(f"ElevenLabs {model}: {r.status_code} {r.text[:160]}", flush=True)
    if r.status_code != 200: raise RuntimeError(f"ElevenLabs {r.status_code}: {r.text[:200]}")
    j = r.json(); mp3 = base64.b64decode(j["audio_base64"])
    al = j.get("normalized_alignment") or j.get("alignment") or {}
    toks = [{"text": c, "start": s0 / TEMPO, "end": e0 / TEMPO} for c, s0, e0 in
            zip(al.get("characters", []), al.get("character_start_times_seconds", []), al.get("character_end_times_seconds", [])) if c.strip()]
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-filter:a", f"atempo={TEMPO}", "-f", "s16le", "-ac", "1", "-ar", str(SR), "pipe:1"],
                         input=mp3, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0, toks


def speak(text, lang="en", gender="f"):
    """Spricht den Text. lang en/de, gender = Stimmen-ID oder f/m. Gibt (Audio float32 @24k, Wörter [{w,start,end}]) zurück."""
    engine, voice = resolve(lang, gender)
    audio, toks = _eleven(text, voice)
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
