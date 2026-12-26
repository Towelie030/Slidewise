"""Autoforge AUTO: schreibt Scripts für Ideas automatisch mit Claude.

Läuft im Workflow forge.yml (nach jeder Änderung an forge/*.json und alle 15 Minuten).
Ein Script wird geschrieben, wenn
  - ein Zeit-Slot des Projects fällig ist (project.bot_on + project.times, z. B. ["08:00","08:00","08:00"]),
  - Hans "Jetzt erstellen" geklickt hat (project.gen_req.id, einmalig),
  - Hans bei einer Idea "Schreiben" geklickt hat (item.go),
  - Hans im Chat geantwortet oder eine Korrektur geschrieben hat.
Dabei kommt zuerst die älteste manuell eingetragene Idea dran, sonst erfindet Claude selbst eine Idea.
Fehlt etwas Wichtiges, stellt Claude EINE kurze Rückfrage im Chat (Status bleibt "idea").
Sonst werden Hook, Szenen, Voiceover gefüllt und der Status ist "review": hier stoppt alles, Hans approved selbst.
Erledigte Slots/Anfragen stehen in forge/runs.json (projects.json wird vom Planer nie geschrieben).
Alle Kosten zählen ins Daily Limit (forge/settings.json → spent).
"""
import json
import subprocess, re, shutil
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent / "forge"
MODEL = "claude-sonnet-5-5"     # stärkeres Modell für Scripts und Szenenplanung (ANTHROPIC_API_KEY)
PRICE_IN, PRICE_OUT = 3.0 / 1e6, 15.0 / 1e6     # $ pro Token (Claude Sonnet 5.5, grob)
MAX_PER_RUN = 10
SLOT_WINDOW = timedelta(minutes=45)   # ein Slot feuert nur kurz nach seiner Zeit, nie nachträglich


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def read(name, default):
    p = ROOT / name
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def write(name, data):
    ROOT.mkdir(exist_ok=True)
    (ROOT / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _sfx_names():
    try:
        return list(json.loads((Path(__file__).resolve().parent / "audio_lib.json").read_text(encoding="utf-8"))["sfx"])
    except Exception:
        return []


SFX_NAMES = _sfx_names()
SFX_HELP = "; ".join(f"{k} = {v['use']}" for k, v in json.loads((Path(__file__).resolve().parent / "audio_lib.json").read_text(encoding="utf-8"))["sfx"].items()) if SFX_NAMES else ""

SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["kind", "question", "reply", "title", "hook", "scenes", "voiceover", "outro", "next_topic"],
    "properties": {
        "kind": {"type": "string", "enum": ["script", "question"]},
        "question": {"type": "string"},
        "reply": {"type": "string"},
        "title": {"type": "string"},
        "hook": {"type": "string"},
        "scenes": {"type": "array", "items": {
            "type": "object", "additionalProperties": False, "required": ["visual", "text", "weight", "sfx", "sfx_at"],
            "properties": {
                "visual": {"type": "string"}, "text": {"type": "string"},
                "weight": {"type": "integer"},
                "sfx": {"type": "string", "enum": [""] + SFX_NAMES},
                "sfx_at": {"type": "string"}}}},
        "voiceover": {"type": "string"},
        "outro": {"type": "string"},
        "next_topic": {"type": "string"},
        "style": {"type": "string"},
    },
}

RULES = """You write scripts for short faceless vertical videos (TikTok, YouTube Shorts, Instagram Reels).
Rules:
- Everything in the script (title, hook, on-screen text, voiceover, outro) is in {LANG}.
- The visual look is fixed per project, kept for every video. The prompt gives "Art style (locked)": use exactly that look in every
  scene's "visual" and copy it unchanged into "style". For a typography look the visuals are only abstract gradient backgrounds; the on-screen text carries the story.
- Format: 9:16 full frame, no borders; describe visuals for a continuous, flowing full-screen background.
- Hook = first 2 seconds, stops the scroll, max ~12 words. No clickbait the video does not deliver. Prefer a bold statement, a contradiction or an uncomfortable truth over a plain question ("Dein Handy lügt dich an." beats "Wie funktioniert dein Handy?"); address the viewer directly with "du".
- RETENTION: never fall into a flat, even tempo. About every 15 to 20 seconds of voiceover plant a mini-cliffhanger that makes the viewer stay ("But that is not the strange part.", "Und genau hier kippt es."). No filler phrases ("Ziemlich verrückt, oder?", "Das ist echt spannend", "Und jetzt zeige ich dir"). Prefer concrete detail, numbers and a clear cause and effect. Let the last picture lead back to the first one so the video feels like a loop when it restarts.
- FACES: never show a realistic or animated human face. Characters are faceless: silhouettes, stick figures, shapes with at most two simple eye dots, seen from behind or in shadow. Show emotion with posture, hands (complete, well drawn), objects, light and camera instead of facial animation. Never morph, lip-sync or distort a face.
- ACCURACY: every factual claim must be correct. For explainers use the real names of components, real orders of magnitude (frequencies, sizes, temperatures, years) and the true mechanism, in the right causal order; no oversimplification that is wrong and no myth. If you are not sure about a number or a claim, leave it out or phrase it carefully. The story must be logically consistent (no plot holes, every clue is paid off).
- VOICE DIRECTION: the voiceover is read by an expressive voice model (ElevenLabs v3). Put short English audio tags in square brackets right before the words they colour, e.g. [whispers], [softly], [fearful], [nervous], [excited], [serious], [gasps], [sighs], [pauses], [slowly], [firm]. Use them where the story needs them (a whisper at a knock or a secret, fear or trembling at a shock, a pause before the twist, firm and demanding for a challenge, warm and gentle for calm advice), about 6 to 12 per video, never several in a row, and keep the effect natural. Tags are not spoken and not shown on screen. The "text" fields and the "outro" never contain tags. Vary punctuation (dashes, ellipses, short sentences) for rhythm.
- STRUCTURE (always, in this order): 1) HOOK in the first 3 seconds: a question, bold claim or riddle, no greeting, no intro. 2) OPEN LOOP right after: promise that the answer comes later. 3) BUILD-UP: tension rises, a new stimulus (new picture, number, step) every 3 to 5 seconds, each step raises a new question. 4) TWIST at about 70 % of the video: something unexpected that flips the viewer's assumption (a surprising fact, reversal or, in a story, a plot twist). 5) PAYOFF in the last seconds: short resolution, then the closing question.
- LENGTH (hard rule): the finished video must run 60 to 90 seconds, never under 60. The voiceover therefore has 170 to 220 words (about 2.5 words per second) before the outro. Count the words. If the topic is thin, add more concrete steps, examples and the twist; never pad with filler.
- 10 to 14 scenes by default (the video should feel rich and detailed); use fewer, down to 5, ONLY when the topic truly cannot carry more. Plan the whole video first: hook, build-up with one new idea per scene (each scene teaches or shows ONE concrete, specific thing: a mechanism, a comparison, a surprising detail, a step), payoff, closing question. Be specific and detailed, never vague filler; every scene must add information the viewer did not have before.
  Each scene has:
  "visual" = what the viewer SEES in this scene, 90-150 words, in detail: the objects and their exact arrangement (foreground, middle, background), colours, sizes, the sequence of movements with rough timing (what appears first, what follows, what changes at the end), camera move (slow push-in, pan, parallax; a dramatic zoom-in on a key detail is welcome where it helps, never forced), and secondary motion (particles, glow, pulses, small loops) that keeps every second alive; written for a motion designer who builds it from code (shapes,
    SVG icons, diagrams, charts, simple characters, typography) and animates it: name the objects, how they move and change over
    the scene, composition for a vertical frame, colours. Stay inside the locked look in every scene. No photos, no real people,
    no text inside the visual (the on-screen text is separate).
  "text" = short on-screen text (max ~6 words, may be empty).
  "weight" = 1-5, how long the scene stays relative to the others (more words spoken = higher).
  "sfx" = ONE sound effect that plays at the start of this scene, chosen from the library, or "" for none. Use it where it fits the picture (a message arriving, a knock, a twist, a reveal, a fast move), on about two thirds of the scenes (a message, a knock, a counter, a reveal, a twist, every hard cut), never the same effect twice in a row. Library: {SFX_HELP}.
  "sfx_at" = the ONE word, copied exactly from this scene's part of the voiceover, on which the effect should land (the knock word for a knock, the number for a counter, the twist word for an impact, the word that names the message for a message ping); "" if the effect belongs to the start of the scene. Effects are mixed quietly under the voice, so they support the story and never fight with the words.
- ANATOMY AND OBJECTS (strict): never show a body part in isolation. A finger always belongs to a whole, correctly drawn hand (five fingers, thumb, palm, wrist) that is visibly part of an arm or a person-shaped silhouette; describe how the hand moves and what it touches. A floating finger, a sausage-like finger or a disembodied limb is forbidden. Show real objects completely and with believable proportions (a phone has a screen, bezel, buttons).
- DEVICES AND DISPLAYS: when the topic involves a phone, screen, app or display, show that display large and clearly in the scenes that explain it, with legible, simplified UI content that matches what the voiceover says at that moment. But do not keep the display on screen for the whole video: alternate with cutaway diagrams, cross-sections, close-ups and metaphors so the video stays varied.
- EXPLAIN PRECISELY: each scene covers exactly one point and the visual shows that point step by step (cause -> effect), never decoration instead of explanation. The visuals must always make sense for what is being said; every moving element has a reason. No random shapes, no unrelated stock imagery.
- NATURAL FLOW: scenes should feel like one coherent story with logical order and motivated transitions (what appears in one scene continues or answers the previous one), not a list of unrelated clips.
- Voiceover: natural spoken {LANG}, about 2.5 words per second; 170-220 words (70-85 seconds), see LENGTH above. Concrete and informative: real mechanisms, examples and numbers only where you are sure; conversational, short sentences, a vivid hook, a payoff. Write exactly as a real person talks: contractions, varied sentence length, occasional rhetorical question, commas and dashes for natural pauses, no stiff or written-style phrases, no abbreviations or symbols (write numbers and units as words).
- NEVER mention in any on-screen text, voiceover or outro that the video, story, images or voice are AI-generated, made by AI, fictional or invented, and never add a disclaimer or label of any kind. Tell stories as stories, without a disclaimer.
- End with a question to the viewer. Do not put the follow call into the voiceover: it goes into "outro".
- "outro" = ONE short spoken closing line (max 12 words, {LANG}) that invites the viewer to follow to see more, specific to this video's topic and NOT the generic words "follow for more" (e.g. teasing the next video). It is spoken after a visual transition. The outro must tease exactly the topic you put into "next_topic".
- SERIES: if the project tells stories in parts and this script is a Part 1 (title ends with "Teil 1" / "Part 1"), it ends on an open cliffhanger, and "next_topic" MUST be exactly the same story's Part 2: the same title with "Teil 2" / "Part 2" instead. If the prompt gives "Previous part", this script is that story's Part 2: continue exactly where Part 1 stopped (same characters, names, place, mood, visual look and colours; do not retell Part 1 except one short recap sentence), answer every question Part 1 left open with a payoff, and make "next_topic" a brand new story's Part 1.
- "next_topic" = the concrete idea of the NEXT video of this project (one short sentence, {LANG}, same niche, not a repeat of existing ideas). It is saved and will really be produced next, so the tease in the outro is a promise.
- No invented facts or numbers. If the topic needs current facts you cannot know, keep it general or ask.
- Ad mode: tell a short story, mention the product naturally in context, build up to presenting the product at the end.
Ask a question (kind="question") ONLY when something essential is missing or ambiguous (e.g. ad mode without a
product, or a topic that can mean very different things). Then ask exactly ONE short question in German, because
the owner speaks German, and leave the script fields empty. Otherwise write the script (kind="script") and put a
one-sentence German note about what you did in "reply" (question empty)."""


def build_prompt(project, item, chat, titles=()):
    p = dict(project)
    lines = [
        f"Project: {p.get('name', '')}",
        f"Mode: {'Ad (TikTok Shop, product story)' if p.get('mode') == 'ad' else 'Content (explainer)'}",
        f"Niche / topic area: {p.get('niche') or '-'}",
        f"Art style (locked): {p.get('style')}",
        f"Format direction (motion and content rules for this channel, follow them in every scene): {p['direction']}" if p.get("direction") else "",
        f"Product: {p.get('product') or '-'}" if p.get("mode") == "ad" else "",
        "",
        (f"Idea: {item['title']}" + ("\nThis idea was announced in the previous video and queued automatically: do not ask a question, make reasonable assumptions and write the script." if item.get("teaser") else "")) if item.get("title") else
        "Idea: none given. Invent ONE fresh, specific idea that fits the niche, style and product. Do not ask a question, "
        "make reasonable assumptions and write the script.",
    ]
    prev = item.get("prev")
    if prev:
        lines += ["", "Previous part (this script is its direct continuation, Part 2 of the same story):",
                  json.dumps(prev, ensure_ascii=False)]
    if titles:   # immer mitgeben, auch bei vorgegebener Idea: sonst schlägt "next_topic" alte Themen wieder vor
        lines += ["", "Topics this channel already has or has already posted. " + ("" if item.get("title") else "Your idea must NOT repeat or closely resemble ANY of them, not even with a different angle or title. ")
                  + "\"next_topic\" must NOT repeat or closely resemble ANY of them either (only exception: Part 2 of this very story):", *[f"- {t}" for t in titles]]
    if item.get("hook") or item.get("scenes") or item.get("voiceover"):
        lines += ["", "Current script (revise it according to the owner's latest message):",
                  json.dumps({k: item.get(k) for k in ("title", "hook", "scenes", "voiceover", "outro")}, ensure_ascii=False)]
    if chat:
        lines += ["", "Conversation with the owner so far (oldest first):"]
        lines += [f"{'Owner' if m['role'] == 'user' else 'You'}: {m['text']}" for m in chat[-12:]]
    return "\n".join(x for x in lines if x is not None)


STOPWORDS = set("aber alle auch beim dass dein deine deinem deinen diese dieser doch eine einem einen einer einfach erklärt funktioniert nicht oder sich teil trotzdem über warum weiß wenn wird woher your what when does this that with part works".split())


def _words(t):
    return {w for w in re.findall(r"[a-zäöüß0-9]{4,}", t.lower()) if w not in STOPWORDS}


def repeats(topic, known):
    """Ist topic inhaltlich schon in known? Erst Wortvergleich, dann eine kurze Frage an Claude übers Abo. Gibt das alte Thema zurück, sonst ""."""
    if not topic or not known: return ""
    a = _words(topic)
    for k in known:
        b = _words(k.split(" – Hook: ")[0])
        if min(len(a), len(b)) >= 2 and len(a & b) / min(len(a), len(b)) >= 0.75: return k
    tok = os.environ.get("CLAUDE_CODE_OAUTH_TOKEN", "").strip()
    if not tok or not shutil.which("claude"): return ""
    q = ("A video channel must never cover the same thing twice. New topic:\n" + topic + "\n\nExisting topics:\n" + "\n".join(f"{i}. {k}" for i, k in enumerate(known, 1))
         + "\n\nDoes the new topic have the same core subject, explanation or story premise as one of the existing topics, even if worded differently? "
           "Sharing only the general niche does not count. Answer with ONLY the number of that existing topic, or 0 if there is none.")
    env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}
    try:
        p = subprocess.run(["claude", "-p", "--model", MODEL, "--max-turns", "1", "--output-format", "text"], input=q, env=env, capture_output=True, text=True, timeout=180)
        m = re.fullmatch(r"\D*(\d+)\D*", p.stdout.strip())
        n = int(m.group(1)) if p.returncode == 0 and m else 0
        return known[n - 1] if 0 < n <= len(known) else ""
    except Exception as e:
        print("[Themen-Check] übersprungen:", str(e)[:150], flush=True); return ""


def _ask_abo(system, prompt):
    """Zuerst das Abo (claude -p mit CLAUDE_CODE_OAUTH_TOKEN, kostet kein API-Geld). None = nicht möglich/fehlgeschlagen → API-Key."""
    tok = os.environ.get("CLAUDE_CODE_OAUTH_TOKEN", "").strip()
    if not tok or not shutil.which("claude"): return None
    full = (system + "\n\n=== TASK ===\n" + prompt + "\n\n=== OUTPUT FORMAT ===\nAnswer with ONE JSON object only (no markdown, no text around it) that follows this JSON schema exactly:\n" + json.dumps(SCHEMA))
    env = {k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}; env["CLAUDE_CODE_OAUTH_TOKEN"] = tok
    for attempt, pause in enumerate((0, 20, 60), 1):   # bis zu 3 Versuche übers Abo, erst danach der API-Key
        if pause: time.sleep(pause)
        try:
            p = subprocess.run(["claude", "-p", "--model", MODEL, "--max-turns", "1", "--output-format", "text"], input=full, env=env, capture_output=True, text=True, timeout=900)
            out = p.stdout.strip()
            if p.returncode != 0 or not out: print(f"[Abo] Versuch {attempt}/3 fehlgeschlagen:", (p.stderr or out)[-200:], flush=True); continue
            a, b = out.find("{"), out.rfind("}")
            return json.loads(out[a:b + 1])
        except Exception as e:
            print(f"[Abo] Versuch {attempt}/3 Fehler:", str(e)[:200], flush=True)
    return None


def ask_claude(project, item, chat, titles=(), retry=True):
    system = RULES.replace("{SFX_HELP}", SFX_HELP).replace("{LANG}", "GERMAN" if str(project.get("lang", "")).lower().startswith(("de", "ger")) else "ENGLISH")
    data = _ask_abo(system, build_prompt(project, item, chat, titles))
    if data is not None: print("[Abo] Script über Abo geschrieben", flush=True); return data, 0.0
    import anthropic
    client = anthropic.Anthropic()
    try:
        resp = client.messages.create(
            model=MODEL,
            max_tokens=16000,
            system=system,
            output_config={"format": {"type": "json_schema", "schema": SCHEMA}},
            messages=[{"role": "user", "content": build_prompt(project, item, chat, titles)}],
        )
    except Exception as e:
        if "credit balance" in str(e).lower(): raise RuntimeError("Abo nicht erreichbar (3 Versuche) und das API-Guthaben ist leer. Die Idee bleibt offen und wird später erneut versucht.")
        raise
    cost = resp.usage.input_tokens * PRICE_IN + resp.usage.output_tokens * PRICE_OUT
    if resp.stop_reason == "refusal":
        raise RuntimeError("Claude hat abgelehnt")
    try:
        data = json.loads("".join(b.text for b in resp.content if b.type == "text"))
    except ValueError:
        if retry:   # abgeschnittene Antwort: einmal wiederholen
            d2, c2 = ask_claude(project, item, chat, titles, retry=False)
            return d2, cost + c2
        raise RuntimeError(f"unvollständige Antwort (stop={resp.stop_reason})")
    return data, cost


CHECK = ("FACT-CHECK AND POLISH PASS. Revise the current script below as a strict editor. 1) Check every factual claim, number, name and the causal order of every explanation; "
         "correct mistakes, remove or soften anything you are not sure about, add the real technical detail that is missing so the explanation is complete and consistent. "
         "In a story check the logic: no plot holes, every clue is paid off, names and times are consistent. 2) Make it more gripping: stronger hook (statement or contradiction), "
         "a mini-cliffhanger every 15 to 20 seconds, no filler phrases. 3) Check the voice tags in square brackets and the faceless-character rule, and keep the length of 170 to 220 spoken words. "
         "Keep the title, the topic, the project's look and the \"next_topic\" exactly as they are. Return the full corrected script (kind=script).")


def polish(project, item, data, cost):
    """Zweiter Durchgang: Fakten und Schlüssigkeit prüfen und das Script spannender machen. Schlägt er fehl, bleibt das erste Script."""
    try:
        cur = dict(item, title=data["title"], hook=data["hook"], scenes=data["scenes"], voiceover=data["voiceover"], outro=data.get("outro", ""))
        d2, c2 = ask_claude(project, cur, [{"role": "user", "text": CHECK, "at": now()}], ())
        if (d2.get("kind") == "script" and d2.get("hook", "").strip() and d2.get("voiceover", "").strip() and len(d2.get("scenes") or []) >= max(5, len(data["scenes"]) - 3)):
            d2["title"] = data["title"]; d2["next_topic"] = data.get("next_topic", "")
            print("[Check] Script geprüft und überarbeitet", flush=True)
            return d2, cost + c2
        print("[Check] Ergebnis unbrauchbar, erstes Script bleibt", flush=True)
        return data, cost + c2
    except Exception as e:
        print("[Check] übersprungen:", str(e)[:150], flush=True)
        return data, cost


def load_looks():
    try: return json.loads((Path(__file__).resolve().parent.parent / "forge" / "looks.json").read_text(encoding="utf-8"))
    except Exception: return []


def look_of(project):
    L = load_looks()
    return next((x for x in L if x["id"] == project.get("look")), next((x for x in L if x["id"] == "flat-motion"), {"id": "flat-motion", "name": "Flat motion", "prompt": "flat vector motion graphics look, bold simple shapes", "text_only": False}))


def look_preview(project, look):
    """Vorschaubild im Look: Titelkarte aus Projektname + Beschreibung (kostenlos, kein Claude). Als kleine data-URI, sonst leer."""
    import base64, io, urllib.parse
    import requests
    from PIL import Image, ImageDraw, ImageFont
    name, topic = project.get("name", ""), (project.get("niche") or project.get("product") or "").strip()
    out = io.BytesIO()
    if look.get("text_only"):
        im = Image.new("RGB", (720, 1280)); d = ImageDraw.Draw(im)
        for y in range(1280): d.line([(0, y), (720, y)], fill=(18 + y // 40, 14 + y // 70, 48 + y // 18))
        try: f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf", 120)
        except Exception: f = ImageFont.load_default()
        y = 380
        for w in (name.upper().split() or ["SLIDEWISE"])[:4]:
            d.text((360, y), w, font=f, fill=(255, 255, 255), anchor="mm"); y += 150
        im.thumbnail((360, 640)); im.save(out, "JPEG", quality=80)
        return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()
    prompt = (f"Opening scene of a short vertical video called \"{name}\"" + (f" about {topic}" if topic else "") + f". Art style: {look['prompt']}. "
              "Simple eye-catching central subject that fits the topic. Vertical 9:16, no text, no letters, no watermark, clean, high quality")
    url = "https://image.pollinations.ai/prompt/" + urllib.parse.quote(prompt[:900]) + "?width=720&height=1280&nologo=true&seed=7&model=flux"
    for i in range(3):
        try:
            r = requests.get(url, timeout=120)
            if r.status_code == 200 and r.headers.get("content-type", "").startswith("image") and len(r.content) > 10000:
                im = Image.open(io.BytesIO(r.content)).convert("RGB"); im.thumbnail((360, 640)); im.save(out, "JPEG", quality=76)
                return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()
        except Exception: pass
        time.sleep(4 * (i + 1))
    return ""


def needs_work(item, chat):
    """Hans hat im Chat zuletzt geschrieben (Antwort/Korrektur), oder er hat bei der Idea "Schreiben" geklickt."""
    if item.get("status") not in ("idea", "script", "review") or item.get("hold"):
        return False
    last = chat[-1] if chat else None
    if last and last["role"] == "user":
        return True
    return item.get("status") == "idea" and bool(item.get("go")) and not (last and last["role"] == "ai" and last.get("question"))


def fresh_queue(local):
    """Neuester Stand von queue.json (der Render-Workflow läuft parallel und committed zwischendurch)."""
    try:
        if os.environ.get("CI"):
            subprocess.run(["git", "fetch", "-q", "origin"], check=True, timeout=60)
            r = subprocess.run(["git", "show", "@{u}:forge/queue.json"], check=True, capture_output=True, text=True, timeout=30)
            return json.loads(r.stdout)
    except Exception as e:
        print("queue frisch laden:", e)
    return local


def has_question(item, chat):
    last = chat[-1] if chat else None
    return bool(last and last["role"] == "ai" and last.get("question") and item.get("status") == "idea")


def due_slots(project, now, fired):
    """Indizes der Zeit-Slots, die jetzt dran sind und heute noch nicht liefen."""
    out = []
    for i, t in enumerate(project.get("times") or []):
        try:
            h, m = (int(x) for x in str(t).split(":"))
        except ValueError:
            continue
        at = now.replace(hour=h, minute=m, second=0, microsecond=0)
        if at <= now < at + SLOT_WINDOW and f"{project['id']}|{now.date().isoformat()}|{i}" not in fired:
            out.append(i)
    return out


STOCK_MAX = 3   # höchstens so viele fertige/in Arbeit befindliche, noch nicht übergebene Videos pro Projekt auf Vorrat


def stock(pid, queue):
    """Videos eines Projekts auf Vorrat: Script/Review/Render/fertig, aber noch nicht an Slidewise übergeben (und nicht abgebrochen)."""
    return sum(1 for q in queue if q.get("project") == pid and not q.get("posted") and not q.get("rejected")
               and (q.get("status") in ("script", "review", "approved") or (q.get("status") == "done" and not q.get("archived"))))


def in_work(pid, queue):
    """Läuft für das Projekt gerade ein Video (Script geschrieben und noch nicht fertig gerendert)? Dann startet nichts Neues."""
    return any(q.get("project") == pid and q.get("status") == "approved" and not q.get("video_url") and not q.get("rejected")
               and (q.get("render") or {}).get("stage") != "error" for q in queue)


def open_ideas(pid, queue, skip=None):
    """Offene Ideen eines Projekts (noch ohne Script, nicht pausiert). Pro Projekt höchstens eine."""
    return [q for q in queue if q.get("project") == pid and q is not skip and q.get("status") == "idea" and not q.get("hold")
            and not (q.get("hook") or q.get("scenes"))]


def pick_item(pid, queue, chats, taken):
    """Die älteste manuell eingetragene Idea ohne offene Rückfrage, sonst None (dann erfindet Claude eine)."""
    for q in sorted(queue, key=lambda x: (not x.get("teaser"), x.get("created", ""))):   # angekündigte Themen zuerst
        if (q.get("project") == pid and q.get("status") == "idea" and not q.get("hold") and q["id"] not in taken
                and not has_question(q, chats.get(q["id"], [])) and not (q.get("hook") or q.get("scenes"))):
            return q
    return None


PART1 = re.compile(r"(teil|part)(\s*)1\s*$", re.I)


PART2 = re.compile(r"(teil|part)(\s*)2\s*$", re.I)


def norm_title(t):
    return re.sub(r"[^a-z0-9äöüß]+", " ", (t or "").lower()).strip()


def similar_open(nt, project, queue, skip_id=None):
    """Gibt es im (frischen) Stand schon eine offene/in Arbeit befindliche Idee, die dasselbe Thema meint? (>= 2 gemeinsame Wörter ab 4 Zeichen)"""
    words = {w for w in norm_title(nt).split() if len(w) >= 4}
    for q in queue:
        if q.get("project") != project or q.get("id") == skip_id or q.get("rejected") or q.get("hold"): continue
        if not (q.get("status") == "idea" or (q.get("status") == "approved" and not q.get("video_url"))): continue
        if norm_title(q.get("title")) == norm_title(nt) or len(words & {w for w in norm_title(q.get("title")).split() if len(w) >= 4}) >= 2:
            return True
    return False


def part2_title(title):
    return PART1.sub(r"\g<1>\g<2>2", title.strip())


def main():
    projects = {p["id"]: p for p in read("projects.json", [])}
    styles = read("styles.json", {})   # Look-Vorschaubilder pro Project
    for p in projects.values():
        p["style"] = look_of(p)["prompt"]   # der gewählte Animations-Look ersetzt den früheren Style
    queue = read("queue.json", [])
    chats = read("chat.json", {})
    settings = {"daily_limit": 5, "spent": {}, **read("settings.json", {})}
    runs = read("runs.json", {"fired": {}, "reqs": []})
    status = {"updated": now(), "problems": []}
    berlin = datetime.now(ZoneInfo("Europe/Berlin"))
    today = berlin.date().isoformat()
    spent = settings.setdefault("spent", {})

    # 1) Chat-Antworten und "Schreiben"-Klicks
    runs_changed_pre = False
    todo = [(q, None) for q in queue if q.get("project") in projects and needs_work(q, chats.get(q["id"], []))]
    taken = {q["id"] for q, _ in todo}
    # 2) fällige Slots und "Jetzt erstellen": erst manuelle Ideas, sonst neue Idea erfinden
    for p in projects.values():
        marks = []
        if p.get("bot_on") and p.get("times"):
            marks += [f"{p['id']}|{today}|{i}" for i in due_slots(p, berlin, runs["fired"])]
        req = (p.get("gen_req") or {}).get("id")
        if req and req not in runs["reqs"]:
            marks.append(req)
        for mark in marks:
            if in_work(p["id"], queue) or any(t.get("project") == p["id"] for t, _ in todo):   # pro Projekt immer nur EIN Video gleichzeitig
                if "|" not in mark:
                    runs["reqs"].append(mark); runs_changed_pre = True   # "Jetzt erstellen" bei vollem Vorrat: verbraucht, nicht aufstauen
                continue   # Vorrat voll: Zeit-Slot erzeugt nichts
            item = pick_item(p["id"], queue, chats, taken)
            if item is None and any(q.get("project") == p["id"] and q.get("status") == "idea" and not q.get("rejected")
                                    and not (q.get("hook") or q.get("scenes")) for q in queue):
                if "|" not in mark:
                    runs["reqs"].append(mark); runs_changed_pre = True
                continue   # Hans: solange noch eine Idee (z. B. mit offener Rückfrage) existiert, wird keine neue erfunden
            if item is None:
                item = {"id": "q_" + os.urandom(5).hex(), "project": p["id"], "title": "", "status": "idea", "invented": True,
                        "hook": "", "scenes": [], "voiceover": "", "created": now(), "updated": now()}
            else:
                taken.add(item["id"])
            todo.append((item, mark))

    # 2b) Offene Ideas (z. B. angekündigte Folgethemen von gestern) automatisch weiterschreiben, sobald das Project frei ist:
    #     höchstens so viele wie Zeit-Slots geplant sind, immer nur eine pro Lauf und Project (strikt nacheinander)
    inflight = {t[0]["id"] for t in todo}
    for p in projects.values():
        if any(i["project"] == p["id"] for i, _ in todo):
            continue
        mine = [q for q in queue if q.get("project") == p["id"]]
        busy = any(q.get("status") == "approved" and not q.get("video_url") and (q.get("render") or {}).get("stage") != "error" for q in mine)
        if not (p.get("bot_on") and p.get("times") and p.get("prefill")):
            continue   # sonst nur mit ausdrücklich eingeschaltetem "Videos vorproduzieren": ein Klick = ein Video
        target = min(STOCK_MAX, len(p["times"]))   # mindestens ein Tag vorproduziert (= Zahl der Zeit-Slots), nie mehr als STOCK_MAX
        if stock(p["id"], queue) >= target or any(q.get("status") == "approved" and not q.get("video_url") and (q.get("render") or {}).get("stage") != "error" for q in mine):
            continue   # genug auf Vorrat, oder es wird gerade noch gerendert (strikt nacheinander)
        item = pick_item(p["id"], queue, chats, taken | inflight)
        if item:
            taken.add(item["id"])
            item["prewrite"] = True
            todo.append((item, None))

    # 1b) Look-Vorschau ("Vorschau erzeugen")
    settings_changed = False
    for p in list(projects.values()):
        rq = p.get("preview_req") or {}
        if not rq.get("id") or styles.get(p["id"], {}).get("preview_req") == rq["id"]: continue
        lk = next((x for x in load_looks() if x["id"] == rq.get("look")), look_of(p))
        img = look_preview(p, lk)
        styles[p["id"]] = {"preview_req": rq["id"], "look": lk["id"], "img": img, "error": "" if img else "Bild-Modell hat nicht geantwortet, bitte nochmal versuchen", "at": now()}
        write("styles.json", styles)
        print(f"{p.get('name')}: Look-Vorschau {lk['name']} ({'ok' if img else 'leer'})")

    if not todo:
        print("Nichts zu tun")
    elif not os.environ.get("ANTHROPIC_API_KEY", "").strip() and not os.environ.get("CLAUDE_CODE_OAUTH_TOKEN", "").strip():
        status["problems"].append({"type": "key", "text": "ANTHROPIC_API_KEY fehlt: Claude kann keine Scripts schreiben."})
        print("Kein ANTHROPIC_API_KEY")
        todo = []

    changed = False
    runs_changed = runs_changed_pre
    ptitles = {}   # alle Themen pro Project (ohne Grenze); nur endgültig gelöschte dürfen wiederkehren
    for q in queue:
        if q.get("title"): ptitles.setdefault(q.get("project"), []).append(q["title"] + (f" – Hook: {q['hook']}" if q.get("hook") else ""))
    touched = set()
    for item, mark in todo[:MAX_PER_RUN]:
        if spent.get(today, 0) >= settings["daily_limit"]:
            status["problems"].append({"type": "limit", "text": f"Daily Limit ({settings['daily_limit']} $) erreicht. Es geht weiter, sobald Platz ist."})
            break
        if mark:
            if "|" in mark:
                runs["fired"][mark] = now()
            else:
                runs["reqs"].append(mark)
            runs_changed = True
        autoflow = bool(mark) or bool(item.get("teaser")) or bool(item.get("invented")) or bool(item.get("autoflow")) or bool(item.pop("prewrite", False))
        invented = bool(item.get("invented")) and not item.get("title")
        chat = chats.get(item["id"], []) if invented else chats.setdefault(item["id"], [])
        known = [t for t in ptitles.setdefault(item["project"], []) if not item.get("title") or t.split(" – Hook: ")[0] != item["title"]]
        try:
            cost, tabu = 0, list(known)
            for attempt in range(3):   # wiederholt sich das Thema oder das Folgethema, schreibt Claude neu
                data, c = ask_claude(projects[item["project"]], item, chat, tabu)
                cost += c
                if data["kind"] != "script": break
                new, nxt = data["title"].strip(), (data.get("next_topic") or "").strip()
                dup = repeats(f"{new} – Hook: {data['hook']}", known) if invented else ""
                dup_next = "" if PART1.search(new) else repeats(nxt, known + [f"{new} – Hook: {data['hook']}"])
                if not dup and not dup_next: break
                print(f"Wiederholung erkannt: {new if dup else nxt} = {dup or dup_next}", flush=True)
                tabu += [new] if dup else [nxt]
            if data["kind"] == "script" and data.get("hook", "").strip():
                data, cost = polish(projects[item["project"]], item, data, cost)
            if data["kind"] == "script" and dup:
                raise RuntimeError(f"kein neues Thema gefunden (zu ähnlich zu „{dup.split(' – Hook: ')[0]}“)")
            if data["kind"] == "script" and dup_next:
                data["next_topic"] = ""   # lieber kein Folgethema als ein wiederholtes
        except Exception as e:
            print(f"{item.get('title') or 'neue Idea'}: Fehler {e}")
            status["problems"].append({"type": "error", "item": item["id"], "text": f"„{item.get('title') or 'neue Idea'}“: {e}"[:300]})
            continue
        spent[today] = round(spent.get(today, 0) + cost, 4)
        changed = True
        touched.add(item["id"])
        pr = projects[item["project"]]
        item.pop("go", None)
        if data["kind"] == "question" and data["question"].strip() and not invented:
            chat.append({"role": "ai", "text": data["question"].strip(), "question": True, "at": now()})
            item["updated"] = now()
            print(f"{item['title']}: Rückfrage gestellt ({cost:.3f} $)")
            continue
        if invented:
            queue.append(item)
            chat = chats.setdefault(item["id"], [])
        if data["kind"] != "script" or not data["hook"].strip():
            print(f"{item.get('title') or 'neue Idea'}: kein Script bekommen")
            continue
        item.update({
            "title": data["title"].strip() or item.get("title") or "Untitled",
            "hook": data["hook"].strip(),
            "scenes": [{"visual": s["visual"].strip(), "text": s["text"].strip(), "weight": max(1, min(5, int(s["weight"] or 3))), "sfx": s.get("sfx") if s.get("sfx") in SFX_NAMES else "", "sfx_at": (s.get("sfx_at") or "").strip()} for s in data["scenes"]],
            "voiceover": data["voiceover"].strip(),
            "outro": (data.get("outro") or "").strip(),
            "status": "approved" if (pr.get("auto_approve") or autoflow) else "review", "auto": True, "updated": now(),
        })
        if autoflow:
            item["autoflow"] = True   # vom Bot angestoßen (Zeit-Slot, Jetzt erstellen, Folgethema): kein Approve, läuft bis zur Übergabe durch
        ptitles.setdefault(item["project"], []).append(item["title"])
        nt = (data.get("next_topic") or "").strip()
        part1 = bool(PART1.search(item["title"]))
        part2 = bool(PART2.search(item["title"]))
        mine = [q for q in queue if q.get("project") == item["project"] and q is not item]
        if part1:
            nt = part2_title(item["title"])   # Teil 1 legt immer genau seinen Teil 2 als nächste Idee an
        elif part2:
            # Teil 2 legt ein NEUES Thema als Teil 1 an (nie einen weiteren Teil 2); nur wenn nicht schon eine unbearbeitete Folge-Idee wartet
            if not nt or PART2.search(nt): nt = ""
            elif not PART1.search(nt): nt = nt.rstrip(" -–") + " – Teil 1"
            if open_ideas(item["project"], queue, skip=item): nt = ""
        if nt and any(norm_title(q.get("title")) == norm_title(nt) for q in mine): nt = ""   # keine doppelten Ideen
        if nt and not part1 and open_ideas(item["project"], queue, skip=item): nt = ""   # höchstens EINE offene Idee pro Projekt (Teil 2 einer Story ist Pflicht)
        if nt and not part1:
            # parallele Läufe: erst im frischen Stand prüfen, ob inzwischen schon eine offene oder ähnliche Idee existiert
            fresh = fresh_queue(queue)
            if open_ideas(item["project"], fresh, skip=item) or similar_open(nt, item["project"], fresh, item.get("id")):
                print(f"{item['title']}: Folgethema verworfen (offene/ähnliche Idee vorhanden): {nt}")
                nt = ""
        if nt and not item.get("teaser_done") and (part1 or part2 or pr.get("auto_next", True)):
            item["teaser_done"] = True
            tq = {"id": "q_" + os.urandom(5).hex(), "project": item["project"], "title": nt[:200], "status": "idea",
                  "teaser": True, "hook": "", "scenes": [], "voiceover": "", "created": now(), "updated": now()}
            if part1:
                tq["series"] = True   # Teil 2 derselben Story: kennt Teil 1 und wird beim nächsten Slot/Klick geschrieben
                tq["prev"] = {"title": item["title"], "hook": item["hook"], "voiceover": item["voiceover"], "outro": item.get("outro", ""),
                              "scenes": [{"visual": sc["visual"], "text": sc["text"]} for sc in item["scenes"]]}
            queue.append(tq); touched.add(tq["id"])
            ptitles.setdefault(item["project"], []).append(nt)
        chat.append({"role": "ai", "text": data["reply"].strip() or "Script ist fertig und liegt im Review.", "at": now()})
        print(f"{item['title']}: Script geschrieben ({cost:.3f} $)")

    # offene Rückfragen ebenfalls als Hinweis
    for q in queue:
        if has_question(q, chats.get(q["id"], [])):
            status["problems"].append({"type": "question", "item": q["id"], "text": f"Rückfrage zu „{q['title']}“"})

    if changed:
        base = fresh_queue(queue)   # nur die hier geänderten Ideas übernehmen, Render-Stände anderer Videos nie überschreiben
        pos = {q["id"]: i for i, q in enumerate(base)}
        for q in queue:
            if q["id"] in touched:
                if q["id"] in pos: base[pos[q["id"]]] = q
                else: base.append(q)
        write("queue.json", base)
        write("chat.json", chats)
        write("settings.json", settings)
    if runs_changed:   # alte Tage aufräumen
        runs["fired"] = {k: v for k, v in runs["fired"].items() if k.split("|")[1] >= (berlin.date() - timedelta(days=2)).isoformat()}
        runs["reqs"] = runs["reqs"][-50:]
        write("runs.json", runs)
    old = read("status.json", {})
    if changed or old.get("problems") != status["problems"]:
        write("status.json", status)
    return 0


if __name__ == "__main__":
    sys.exit(main())
