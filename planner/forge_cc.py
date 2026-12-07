"""Autoforge Animation mit Claude Code: Claude Code schreibt pro Video die komplette HyperFrames-Komposition
(HTML + SVG + GSAP, optional matter.js), prüft Vorschau-Frames und korrigiert einmal selbst.

Anmeldung: zuerst das Abo-Token (CLAUDE_CODE_OAUTH_TOKEN). Schlägt das fehl (z. B. Limit erreicht), läuft derselbe Schritt
einmal mit ANTHROPIC_API_KEY (Fallback, Abrechnung nach API-Preisen)."""
import json
import os
import subprocess
from pathlib import Path

import forge_hf

HFD = Path(__file__).resolve().parent / "hyperframes"
MODEL = os.environ.get("CC_MODEL", "sonnet")
MAX_TURNS = os.environ.get("CC_MAX_TURNS", "60")

BRIEF = """You are the animation director and motion designer for ONE short vertical video (1080x1920, 9:16, full frame, no borders or bars).
Write the complete HyperFrames composition into ./index.html in this folder. It must look like a hand-made motion-graphics piece, not a slideshow.

Inputs (already in this folder):
- plan.json: look (name + description, keep it in EVERY scene), brand colour, total duration, scenes [{start, dur, text, visual, weight}], words [{w,start,end}] (voiceover timing), watermark {text, logo}.
- voice.wav: the voiceover (already measured; scenes are timed to it). Include it as the <audio> element.
- gsap.min.js, matter.min.js (local, load with relative <script src>), optional logo.png.
- reference.html: a WORKING example of the file format (data-composition-id root, .clip elements with data-start / data-duration / data-track-index, paused GSAP timeline registered as window.__timelines["main"]). Follow its structure and rules exactly; do not copy its visuals.

Creative rules:
- No photos and no external images or fonts: build everything with HTML, CSS, inline SVG and GSAP (matter.js allowed for physics). Use system fonts only.
- Each scene's "visual" describes what the viewer should SEE; turn it into real animated objects (shapes, icons, diagrams, charts, characters made of SVG) that move with purpose: draw-on strokes, morphing, staggered entrances, counters, parallax layers, easing with overshoot, camera moves.
- One consistent look from the plan across all scenes; continuous background that fills the whole frame; transitions between scenes via shared elements or wipes instead of hard cuts.
- Scene "text" is large, readable on a phone, kept inside safe margins (60px sides, 250px top, 400px bottom for the TikTok UI). Add word-by-word subtitles from plan.words at the bottom area (above 400px margin).
- Watermark small and calm in the top-left corner (logo + text from plan), about 55% opacity.
- Everything deterministic (seeded randomness only), no Date.now / Math.random, no network.
- Must contain animation in EVERY second; nothing static for more than ~1 s.

Process:
1. Write index.html.
2. Run `npx --no-install hyperframes check .` and fix every error.
3. Run `npx --no-install hyperframes snapshot . --frames 8 -o snaps`, open the PNGs with the Read tool and judge them: overlaps, text outside safe area, empty frames, look mismatch, boring scenes.
4. Fix what you found ONCE, re-check quickly, then stop. Do not render the video, do not touch other files.
Finish with one line: DONE or a short note of what is still weak."""


def _run(job, env_extra, drop):
    env = {k: v for k, v in os.environ.items() if k not in drop}
    env.update(env_extra)
    cmd = ["claude", "-p", BRIEF, "--model", MODEL, "--max-turns", str(MAX_TURNS),
           "--permission-mode", "acceptEdits", "--allowedTools", "Read,Write,Edit,Bash", "--output-format", "text"]
    p = subprocess.run(cmd, cwd=job, env=env, capture_output=True, text=True, timeout=40 * 60)
    return p.returncode, (p.stdout + "\n" + p.stderr)


def compose(job, props, look):
    """Bereitet den Job-Ordner vor und lässt Claude Code die Komposition schreiben. Gibt die Abschlussnotiz zurück."""
    job = Path(job)
    plan = {"look": {"name": look.get("name", ""), "description": look.get("prompt", "")}, "color": props["color"],
            "duration": props["duration"], "voice": props["voice"], "watermark": props["watermark"],
            "scenes": [{k: s.get(k) for k in ("start", "dur", "text", "visual", "weight")} for s in props["scenes"]],
            "words": props.get("words") or []}
    (job / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    ref = {"color": props["color"], "duration": min(props["duration"], 6.0), "voice": props["voice"], "watermark": props["watermark"],
           "scenes": [{"text": "Example", "image": "", "start": 0, "dur": 3, "motion": "push_in", "fx": "pop", "trans": "fade"},
                      {"text": "Reference", "image": "", "start": 3, "dur": 3, "motion": "pan_left", "fx": "rise", "trans": "wipe"}],
           "words": []}
    forge_hf.build(ref, job)
    (job / "index.html").replace(job / "reference.html")

    tok, key = os.environ.get("CLAUDE_CODE_OAUTH_TOKEN", "").strip(), os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not tok and not key: raise RuntimeError("Weder CLAUDE_CODE_OAUTH_TOKEN noch ANTHROPIC_API_KEY gesetzt")
    attempts = []
    if tok: attempts.append(("Abo", {"CLAUDE_CODE_OAUTH_TOKEN": tok}, {"ANTHROPIC_API_KEY"}))
    if key: attempts.append(("API-Key", {"ANTHROPIC_API_KEY": key}, {"CLAUDE_CODE_OAUTH_TOKEN"}))
    last = ""
    for i, (name, env, drop) in enumerate(attempts):
        rc, out = _run(job, env, drop)
        print(f"[claude code/{name}] exit {rc}\n{out[-800:]}", flush=True)
        if rc == 0 and (job / "index.html").exists():
            return f"{name}: " + (out.strip().splitlines() or [""])[-1][:160]
        last = out
    raise RuntimeError("Claude Code: " + " | ".join(last.strip().splitlines()[-3:])[-230:])
