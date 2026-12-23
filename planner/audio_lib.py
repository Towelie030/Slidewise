"""Erzeugt die Audio-Bibliothek (Soundeffekte + Hintergrundmusik) EINMAL mit ElevenLabs und legt sie unter forge/audio/ ab.
Vorhandene Dateien werden übersprungen: pro Video entstehen danach keine Kosten mehr. Neue Einträge in audio_lib.json
werden beim nächsten Lauf (Workflow "Audio library") ergänzt."""
import json
import os
import sys
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "forge" / "audio"
KEY = os.environ.get("ELEVENLABS_API_KEY", "").strip()


def post(url, body):
    r = requests.post(url, params={"output_format": "mp3_44100_128"}, headers={"xi-api-key": KEY}, json=body, timeout=300)
    if r.status_code != 200: raise RuntimeError(f"{r.status_code} {r.text[:200]}")
    return r.content


def main():
    if not KEY:
        print("ELEVENLABS_API_KEY fehlt"); return 1
    lib = json.loads((HERE / "audio_lib.json").read_text(encoding="utf-8"))
    (OUT / "sfx").mkdir(parents=True, exist_ok=True); (OUT / "music").mkdir(parents=True, exist_ok=True)
    ok = fail = 0
    for kind, items in (("sfx", lib["sfx"]), ("music", lib["music"])):
        for name, d in items.items():
            f = OUT / kind / f"{name}.mp3"
            if f.exists(): continue
            try:
                if kind == "sfx":
                    data = post("https://api.elevenlabs.io/v1/sound-generation", {"text": d["prompt"], "duration_seconds": d["sec"], "prompt_influence": 0.6})
                else:
                    data = post("https://api.elevenlabs.io/v1/music", {"prompt": d["prompt"], "music_length_ms": int(d["sec"] * 1000), "force_instrumental": True})
                f.write_bytes(data); ok += 1; print("ok", kind, name, flush=True)
            except Exception as e:
                fail += 1; print("FEHLER", kind, name, e, flush=True)
    print(f"{ok} erzeugt, {fail} fehlgeschlagen")
    return 0


if __name__ == "__main__":
    sys.exit(main())
