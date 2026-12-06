"""Manim-Diagramm-Kärtchen für Autoforge (Balken, Linie, Zähler). Gibt eine MP4 (900x900) zurück oder None bei Fehler."""
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def render(chart, dest, log=print):
    """chart: {kind: bars|line|counter, title, labels[], values[]}. dest: Zielpfad der MP4."""
    if not chart or chart.get("kind") in (None, "", "none") or not chart.get("values"):
        return None
    dest = Path(dest)
    media = dest.parent / "_manim"
    env = {**os.environ, "MANIM_CHART": json.dumps(chart, ensure_ascii=False)}
    cmd = [sys.executable, "-m", "manim", "render", "-qm", "--fps", "30", "-r", "900,900", "--media_dir", str(media),
           "--disable_caching", "-o", "card", str(HERE / "manim_card.py"), "Card"]
    p = subprocess.run(cmd, env=env, capture_output=True, text=True, cwd=str(HERE))
    out = next(media.rglob("card.mp4"), None)
    if p.returncode != 0 or out is None:
        log("Manim-Fehler: " + " | ".join((p.stdout + p.stderr).strip().splitlines()[-4:])[-250:])
        return None
    out.replace(dest)
    return dest
