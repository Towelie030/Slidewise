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
MAX_TURNS = os.environ.get("CC_MAX_TURNS", "80")

BRIEF = """You are the animation director and motion designer for ONE short vertical video (1080x1920, 9:16, full frame, no borders or bars).
Write the complete HyperFrames composition into ./index.html in this folder. It must look like a hand-made motion-graphics piece, not a slideshow.

Inputs (already in this folder):
- plan.json: look (name + description, keep it in EVERY scene; look.direction = extra motion/content rules of this channel, follow them in every scene), brand colour, total duration, scenes [{start, dur, visual, weight}], words [{w,start,end}] (timing of EVERY spoken word, outro included), watermark {text, logo}, lang, outro {start, dur, text} (the closing line, spoken after the story).
- voice.wav: the voiceover (already measured; scenes are timed to it). Include it as the <audio> element.
- gsap.min.js, matter.min.js (local, load with relative <script src>), optional logo.png.
- reference.html: a WORKING example of the file format (data-composition-id root, .clip elements with data-start / data-duration / data-track-index, paused GSAP timeline registered as window.__timelines["main"]). Follow its structure and rules exactly; do not copy its visuals.

Creative rules:
- No photos and no external images or fonts: build everything with HTML, CSS, inline SVG and GSAP (matter.js allowed for physics). Use system fonts only.
- Each scene's "visual" describes what the viewer should SEE; turn it into real animated objects (shapes, icons, diagrams, charts, characters made of SVG) that move with purpose: draw-on strokes, morphing, staggered entrances, counters, parallax layers, easing with overshoot, camera moves.
- One consistent look from the plan across all scenes; continuous background that fills the whole frame; transitions between scenes via shared elements or wipes instead of hard cuts.
- SUBTITLES: exactly ONE text layer for speech: word-by-word subtitles built from plan.words (current word highlighted), large, readable, kept inside safe margins (60px sides, 250px top, 400px bottom for the TikTok UI) in the lower-middle area. Do NOT show a second caption, keyword or headline that repeats or paraphrases the spoken words; the scenes are pure visuals (labels inside a diagram are fine only when the picture needs them). The subtitle language is plan.lang words as given. CLEAN subtitles: NO background box, NO grey/dark panel, NO pill, border, frame or backdrop behind the text, only bold text with a thin dark outline (-webkit-text-stroke + paint-order) and a soft text-shadow. Show ONE short line (max ~4 words, one block of plan.words at a time); the previous block must be fully gone before the next appears, subtitles must never overlap each other or any other text, label or element (keep other on-screen text out of the subtitle zone).
- OUTRO (plan.outro, required): when the story ends at outro.start, do a clean, designed transition into a closing card that invites the viewer to follow for more. Choose it to fit the look: the scene elements wipe/morph/collapse away, the brand colour floods in, then logo or @name pops large with an animated Follow button (plus icon, tap/pulse), a subtle arrow or hand pointing to it, small decorative motion. Never a hard cut, never a static card. The outro line is only spoken and subtitled (via plan.words), do not print it as an extra caption. Keep the Follow button label in plan.lang ("Follow" / "Folgen"). The closing card lasts until the end of the video.
- COVER FRAME (required): the very first frame (t=0 to 0.2 s) is the video's thumbnail, because TikTok/Instagram/YouTube use it as the cover. Build it as a top-layer overlay that is fully visible at t=0 and fades out within 0.2 s, revealing scene 1 underneath: the video title (plan.title) in huge, bold, perfectly readable type inside the safe margins, one strong motif that fits the topic (clean SVG illustration), the brand colour and the look of the plan, high contrast, polished like a designed poster. Everything else (scenes, subtitles, audio) starts normally at t=0; the cover must not delay anything.
- Watermark small and calm in the BOTTOM-LEFT corner (logo + text from plan), left 44px, about 150px above the bottom edge, about 55% opacity; it stays visible through the outro.
- Everything deterministic (seeded randomness only), no Date.now / Math.random, no network.
- Must contain animation in EVERY second; nothing static for more than ~1 s.
- Richness: build each scene from 3 depth layers (background shapes drifting slowly, a mid layer with the main actors, foreground accents), add secondary motion (floating particles, glow pulses, subtle wobble loops, drawn-on lines, sparkles on key moments), camera moves per scene (slow push-in, pan, parallax), and animate the main idea step by step exactly as the scene's "visual" describes. Add fine detail everywhere (small props, textures, secondary elements, labels that belong to the picture) so each scene looks dense and premium, and use a punchy zoom-in on a key detail in scenes where it adds drama (optional, not in every scene). Aim for polish: consistent easing (power3/back/elastic where fitting), staggered entrances, overlapping transitions, balanced composition, generous scale of the main subject.

Sense and realism (most important):
- The animation MUST make sense: every object, movement and transition exists to explain what the voiceover says at that moment (use plan.words timing to sync key events with the spoken words). Nothing decorative without meaning.
- FACES: never draw a realistic or detailed human face and never animate one (no lip-sync, no morphing, no expressions that deform). People are faceless silhouettes, stick figures or simple shapes (at most two plain eye dots), seen from behind, in shadow or small in the frame; show emotion through posture, complete well-drawn hands, objects, light, colour shifts, shakes and camera moves.
- Anatomy: never draw a body part alone. A finger always belongs to a complete, well-proportioned hand (palm, five fingers, thumb, wrist) attached to an arm or character; build hands as clean SVG with proper joints, not blobs or sausages. If you cannot draw a hand convincingly, use a simple pointer/ripple/glow marker instead of a hand.
- Devices: when the scene is about a phone/screen/app, draw the whole device with a large, readable display showing the relevant simplified UI, and zoom to it while it is explained; cut away to diagrams or close-ups in other scenes so it is not on screen all the time.
- LAYERING (z-order, strict): give every object an explicit z-index and keep this stack in every scene: background < devices/props/diagrams < characters and hands < foreground accents < subtitles < watermark < cover overlay. A hand or arm is ALWAYS in front of the thing it touches or holds (a finger tip may overlap a screen, never disappear behind its bezel). Build a hand as ONE <g> with parts in fixed back-to-front order (arm/wrist, palm, fingers, thumb on top), one consistent skin colour with a single outline, no gaps, no cut-off or doubled parts, no part drawn outside its group; animate the group as a whole (translate/rotate the group, only fingertips bend slightly). Never let two objects fight for the same z-index or cross through each other by accident.
- CHAT MESSAGES: whenever a scene shows a message, chat or text typed on a phone, build a real chat UI (rounded bubbles, sender left/right, typing indicator with three bouncing dots first), and TYPE the actual message text letter by letter into the bubble (typewriter, deterministic, 25-40 characters per second, then the bubble settles). The text must be the real words of the story, taken from the scene's "visual" description or the voiceover (plan.words), in plan.lang, never lorem ipsum or empty bubbles. Messages must be fully legible (large type, high contrast, inside the safe margins) and shown long enough to read.
- SOUND: the sound effects (scene.sfx) and the background music are mixed in afterwards by another tool. Do NOT add any <audio> element except the voiceover and do not try to create sounds. Time the visual beat of a scene (pop, knock, impact, message arriving) at the scene start, because scene.sfx plays there.
- Follow the scene order and the scene "visual" description faithfully; keep the story logical and the transitions motivated.

Process:
1. Write index.html.
2. Run `npx --no-install hyperframes check .` and fix every error.
3. Run `npx --no-install hyperframes snapshot . --frames 8 -o snaps`, open the PNGs with the Read tool and judge them: wrong layering (hand/finger/device z-order, missing or doubled body parts, objects cut off), overlaps, text outside safe area, empty frames, look mismatch, boring scenes.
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
    plan = {"look": {"name": look.get("name", ""), "description": look.get("prompt", ""), "direction": look.get("direction", "")}, "color": props["color"],
            "title": props.get("title", ""), "duration": props["duration"], "voice": props["voice"], "watermark": props["watermark"],
            "scenes": [{k: s.get(k) for k in ("start", "dur", "visual", "weight", "sfx")} for s in props["scenes"]],
            "words": props.get("words") or [], "lang": "German" if props.get("lang") == "de" else "English", "outro": props.get("outro")}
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
