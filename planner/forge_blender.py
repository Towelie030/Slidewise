"""Blender-3D-Karte für Autoforge (Toon-Objekte). Gibt eine MP4 (720x720, Papier-Hintergrund) zurück oder None bei Fehler.
Läuft in eigenem Python (BLENDER_PY, Standard: aktuelles), weil das pip-Paket bpy eine neuere Python-Version braucht."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHAPES = ("cube", "sphere", "torus", "cone", "cylinder")
MOTIONS = ("spin", "tumble", "orbit", "bounce")


def render(solid, dest, secs=3.0, log=print):
    """solid: {shape, motion, colors[]}. dest: Ziel-MP4."""
    if not solid or solid.get("shape") in (None, "", "none"): return None
    dest = Path(dest); work = dest.parent / "_blender"
    shutil.rmtree(work, ignore_errors=True); work.mkdir(parents=True)
    cfg = {"shape": solid["shape"] if solid.get("shape") in SHAPES else "cube",
           "motion": solid.get("motion") if solid.get("motion") in MOTIONS else "spin",
           "colors": [c for c in solid.get("colors", []) if isinstance(c, str) and len(c) == 7][:3] or None,
           "frames": int(secs * 30), "size": 720, "samples": 4, "out": str(work)}
    py = os.environ.get("BLENDER_PY") or sys.executable
    p = subprocess.run([py, str(HERE / "blender_card.py")], env={**os.environ, "BLENDER_SOLID": json.dumps(cfg)},
                       capture_output=True, text=True, cwd=str(HERE))
    if not list(work.glob("f_*.png")):
        log("Blender-Fehler: " + " | ".join((p.stdout + p.stderr).strip().splitlines()[-4:])[-250:]); return None
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"color=c=0xfff6e0:s=720x720:r=30:d={secs}",
                        "-framerate", "30", "-i", str(work / "f_%04d.png"), "-filter_complex", "[0][1]overlay=shortest=1,format=yuv420p",
                        "-c:v", "libx264", "-crf", "18", str(dest)], capture_output=True, text=True)
    shutil.rmtree(work, ignore_errors=True)
    if r.returncode != 0 or not dest.exists():
        log("Blender-ffmpeg-Fehler: " + r.stderr[-200:]); return None
    return dest
