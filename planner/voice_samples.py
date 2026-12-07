"""Erzeugt Hörproben (docs/voices/<id>.mp3) für alle Stimmen aus docs/voices.json. Vorhandene werden übersprungen."""
import subprocess
from pathlib import Path

import soundfile as sf

import forge_tts

OUT = Path(__file__).resolve().parent.parent / "docs" / "voices"
OUT.mkdir(exist_ok=True)
import json
cat = json.loads((OUT.parent / "voices.json").read_text(encoding="utf-8"))
ok = fail = 0
for v in cat["voices"]:
    mp3 = OUT / f"{v['id']}.mp3"
    if mp3.exists(): continue
    try:
        audio, _ = forge_tts.speak(cat["samples"][v["lang"]], v["lang"], v["id"])
        wav = OUT / "_t.wav"; sf.write(str(wav), audio, forge_tts.SR)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-b:a", "64k", str(mp3)], check=True)
        wav.unlink(); ok += 1; print("ok", v["id"], flush=True)
    except Exception as e:
        fail += 1; print("FEHLER", v["id"], e, flush=True)
print(f"{ok} erzeugt, {fail} fehlgeschlagen")
