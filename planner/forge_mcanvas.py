"""Motion-Canvas-Ablaufdiagramm für Autoforge: Kästchen mit Pfeilen erscheinen nacheinander (Cartoon-Look, 900x900).
Gibt eine MP4 zurück oder None bei Fehler. Läuft headless: Vite + Playwright klicken "Render" (planner/motioncanvas/run.mjs)."""
import json
import shutil
import subprocess
from pathlib import Path

DIR = Path(__file__).resolve().parent / "motioncanvas"


def render(flow, dest, log=print):
    """flow: {title, steps[2-5 kurze Texte]}"""
    steps = [str(s)[:22] for s in (flow or {}).get("steps", []) if str(s).strip()][:5]
    if len(steps) < 2: return None
    (DIR / "src" / "data.json").write_text(json.dumps({"title": str(flow.get("title", ""))[:30], "steps": steps}, ensure_ascii=False), encoding="utf-8")
    p = subprocess.run(["node", "run.mjs"], cwd=DIR, capture_output=True, text=True, timeout=240)
    out = DIR / "output" / "project.mp4"
    if p.returncode != 0 or not out.exists():
        log("Motion-Canvas-Fehler: " + (p.stdout + p.stderr).strip()[-250:]); return None
    shutil.copy(out, dest)
    return Path(dest)
