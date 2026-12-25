"""Voiceover mit ElevenLabs (Secret ELEVENLABS_API_KEY, Modell eleven_multilingual_v2: Englisch und Deutsch).
Liefert eine WAV-Datei und Wort-Zeitpunkte für die Untertitel. Fehlen die Zeitpunkte im Modell,
werden sie anhand der Wortlängen über die Sprechdauer verteilt."""
import re

SR = 24000

TAG = re.compile(r"\s*\[[^\]\n]{1,40}\]\s*")


def strip_tags(text):
    """Regie-Tags wie [whispers] entfernen: für Untertitel, Wortzahl und das Ersatzmodell."""
    return re.sub(r"\s{2,}", " ", TAG.sub(" ", text)).strip()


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


VOICES = {("en", "f"): "el_lola_en", ("en", "m"): "el_lucius_en", ("de", "f"): "el_lola_de", ("de", "m"): "el_lucius_de"}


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
    if voice in ("f", "m"): v = cat.get(VOICES[(lang, voice)])   # alte Projekte ohne Stimme
    else:
        v = cat.get(voice)
        if not (v and v["lang"] == lang):   # nie still eine andere Stimme nehmen: lieber klar abbrechen
            raise RuntimeError(f"Stimme „{voice}“ gibt es nicht (mehr) für {lang}: im Projekt eine Stimme wählen")
    return "eleven", v["vid"]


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
    # v3 versteht Regie-Tags im Text ([whispers], [fearful] ...) und klingt bei Stability 0.0 (Creative) am lebendigsten;
    # das Ersatzmodell v2 kennt keine Tags und bekommt den Text ohne sie.
    tries = [("eleven_v3", {"stability": 0.0, "similarity_boost": 0.8, "style": 0.6, "use_speaker_boost": True}),
             ("eleven_multilingual_v2", {"stability": 0.28, "similarity_boost": 0.8, "style": 0.55, "use_speaker_boost": True, "speed": 1.0})]
    r = None
    for model, vs in tries:
        r = requests.post(f"https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps",
                          params={"output_format": "mp3_44100_128"}, headers={"xi-api-key": key},
                          json={"text": text if model == "eleven_v3" else strip_tags(text), "model_id": model, "voice_settings": vs}, timeout=180)
        if r.status_code == 200: break
        print(f"ElevenLabs {model}: {r.status_code} {r.text[:160]}", flush=True)
    if r.status_code != 200: raise RuntimeError(f"ElevenLabs {r.status_code}: {r.text[:200]}")
    j = r.json(); mp3 = base64.b64decode(j["audio_base64"])
    al = j.get("normalized_alignment") or j.get("alignment") or {}
    chars = al.get("characters", [])
    drop = set()   # Zeichen, die zu einem gesprochenen Regie-Tag gehören, kommen nicht in die Untertitel-Zeiten
    for m in re.finditer(r"\[[^\]\n]{1,40}\]", "".join(chars)):
        drop.update(range(m.start(), m.end()))
    toks = [{"text": c, "start": s0 / TEMPO, "end": e0 / TEMPO} for k, (c, s0, e0) in
            enumerate(zip(chars, al.get("character_start_times_seconds", []), al.get("character_end_times_seconds", []))) if c.strip() and k not in drop]
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-filter:a", f"atempo={TEMPO}", "-f", "s16le", "-ac", "1", "-ar", str(SR), "pipe:1"],
                         input=mp3, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0, toks


def speak(text, lang="en", gender="f"):
    """Spricht den Text. lang en/de, gender = Stimmen-ID oder f/m. Gibt (Audio float32 @24k, Wörter [{w,start,end}]) zurück."""
    engine, voice = resolve(lang, gender)
    audio, toks = _eleven(text, voice)
    clean = strip_tags(text)
    dur = len(audio) / SR
    return audio, (_align(clean, toks) or _spread(clean.split(), dur))


def synth(text, wav_path, lang="en", gender="f", outro="", gap=0.55):
    """Voiceover + optional Outro-Satz (nach einer kurzen Pause, mit eigenem Übergang im Bild).
    Gibt zurück: (Dauer Hauptteil, Dauer gesamt, Wörter inkl. Outro, Startzeit Outro oder None)."""
    import numpy as np
    import soundfile as sf
    if not outro.strip():
        a, words = speak(text, lang, gender)
        sf.write(str(wav_path), a, SR)
        return len(a) / SR, len(a) / SR, words, None
    # Voiceover und Outro in EINEM Aufruf: gleiche Stimme, gleiches Modell, gleicher Klang. Beim Outro-Wort wird getrennt.
    full = text.strip() + "\n\n" + outro.strip()
    a, words = speak(full, lang, gender)
    n = len(strip_tags(text).split())
    if len(words) <= n:
        raise RuntimeError("Outro nicht im Voiceover gefunden")
    start = words[n]["start"]
    main = words[n - 1]["end"]
    return_words = words
    sf.write(str(wav_path), a, SR)
    return main, len(a) / SR, return_words, round(start, 3)
