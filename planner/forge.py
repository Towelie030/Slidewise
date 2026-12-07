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
import json, re
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent / "forge"
MODEL = "claude-haiku-5-5"      # günstig: Scripts brauchen kein großes Modell
PRICE_IN, PRICE_OUT = 1.0 / 1e6, 5.0 / 1e6      # $ pro Token (Claude Haiku 5.5, grob)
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


SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["kind", "question", "reply", "title", "hook", "scenes", "voiceover"],
    "properties": {
        "kind": {"type": "string", "enum": ["script", "question"]},
        "question": {"type": "string"},
        "reply": {"type": "string"},
        "title": {"type": "string"},
        "hook": {"type": "string"},
        "scenes": {"type": "array", "items": {
            "type": "object", "additionalProperties": False, "required": ["visual", "text", "motion", "fx", "trans", "weight", "physics", "chart", "solid", "flow"],
            "properties": {
                "visual": {"type": "string"}, "text": {"type": "string"},
                "motion": {"type": "string", "enum": ["push_in", "pull_out", "pan_left", "pan_right", "drift_up", "drift_down"]},
                "fx": {"type": "string", "enum": ["pop", "slide", "stamp", "rise", "split"]},
                "trans": {"type": "string", "enum": ["fade", "flash", "wipe", "zoom"]},
                "weight": {"type": "integer"},
                "physics": {"type": "string", "enum": ["none", "pile", "bounce", "rain"]},
                "flow": {"type": "object", "additionalProperties": False, "required": ["title", "steps"],
                         "properties": {"title": {"type": "string"}, "steps": {"type": "array", "items": {"type": "string"}}}},
                "solid": {"type": "object", "additionalProperties": False, "required": ["shape", "motion", "colors"],
                          "properties": {"shape": {"type": "string", "enum": ["none", "cube", "sphere", "torus", "cone", "cylinder"]},
                                         "motion": {"type": "string", "enum": ["spin", "tumble", "orbit", "bounce"]},
                                         "colors": {"type": "array", "items": {"type": "string"}}}},
                "chart": {"type": "object", "additionalProperties": False, "required": ["kind", "title", "labels", "values"],
                          "properties": {"kind": {"type": "string", "enum": ["none", "bars", "line", "counter"]}, "title": {"type": "string"},
                                         "labels": {"type": "array", "items": {"type": "string"}},
                                         "values": {"type": "array", "items": {"type": "number"}}}}}}},
        "voiceover": {"type": "string"},
        "style": {"type": "string"},
    },
}

RULES = """You write scripts for short faceless vertical videos (TikTok, YouTube Shorts, Instagram Reels).
Rules:
- Everything in the script (title, hook, on-screen text, voiceover) is in ENGLISH.
- The visual look is fixed per project, kept for every video. The prompt gives "Art style (locked)": use exactly that look in every
  scene's "visual" and copy it unchanged into "style". For a typography look the visuals are only abstract gradient backgrounds; the on-screen text carries the story.
- Format: 9:16 full frame, no borders; describe visuals for a continuous, flowing full-screen background.
- Hook = first 2 seconds, stops the scroll, max ~12 words. No clickbait the video does not deliver.
- 5 to 8 scenes. Plan the whole video first: hook, build-up with one new idea per scene, payoff, closing question.
  Each scene has:
  "visual" = a detailed image prompt (60-100 words): subject, setting, composition for a vertical frame, lighting, colours,
    camera angle, art style. Keep ONE consistent art style and colour palette across all scenes. No text or letters in the image.
  "text" = short on-screen text (max ~6 words, may be empty).
  "motion" = camera move on the image: push_in (reveal/focus), pull_out (context), pan_left/pan_right (comparison),
    drift_up/drift_down (calm). Vary it, never the same twice in a row.
  "fx" = text effect: pop (energy), slide (steps), stamp (key fact or number), rise (calm explanation), split (contrast).
  "trans" = transition into the scene: fade (smooth), flash (surprise), wipe (next step), zoom (big reveal).
  "physics" = optional cartoon physics overlay (falling, bouncing objects): none (default, most scenes), pile (things stack up,
    amounts, collecting), bounce (energy, joy, surprise), rain (flood, abundance, chaos). Use in at most 2 scenes per video.
  "chart" = optional animated data card (Manim): kind none (default), bars (compare 2-6 values), line (growth over 3-6 steps),
    counter (one big number, labels[0] = unit). title max 4 words, labels short (max 8 chars each, same count as values).
    ONLY with real, well-known numbers you are sure about; never invent data. Use in at most 2 scenes per video.
  "solid" = optional 3D cartoon object card (Blender, slow to render): shape none (default), else cube/sphere/torus/cone/cylinder as a
    simple symbol for the scene; motion spin/tumble (one object), orbit/bounce (three objects); colors = up to 3 hex colours of the
    project palette. Never together with "chart" in the same scene. Use in at most 1 scene per video.
  "flow" = optional animated process diagram (Motion Canvas): boxes with arrows appear one after another. title max 4 words,
    steps = 2-5 very short labels (max 3 words each) in order, e.g. how something works step by step. Empty steps = none (default).
    Never together with "chart" or "solid" in the same scene. Use in at most 1 scene per video.
  "weight" = 1-5, how long the scene stays relative to the others (more words spoken = higher).
- Voiceover: natural spoken English, about 2.5 words per second; aim for 20-40 seconds unless told otherwise.
- End with a question to the viewer and a short call to follow.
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
        f"Product: {p.get('product') or '-'}" if p.get("mode") == "ad" else "",
        "",
        f"Idea: {item['title']}" if item.get("title") else
        "Idea: none given. Invent ONE fresh, specific idea that fits the niche, style and product. Do not ask a question, "
        "make reasonable assumptions and write the script.",
    ]
    if not item.get("title") and titles:
        lines += ["", "Ideas that already exist (do NOT repeat or closely resemble them): " + " | ".join(titles[-40:])]
    if item.get("hook") or item.get("scenes") or item.get("voiceover"):
        lines += ["", "Current script (revise it according to the owner's latest message):",
                  json.dumps({k: item.get(k) for k in ("title", "hook", "scenes", "voiceover")}, ensure_ascii=False)]
    if chat:
        lines += ["", "Conversation with the owner so far (oldest first):"]
        lines += [f"{'Owner' if m['role'] == 'user' else 'You'}: {m['text']}" for m in chat[-12:]]
    return "\n".join(x for x in lines if x is not None)


def ask_claude(project, item, chat, titles=(), retry=True):
    import anthropic
    client = anthropic.Anthropic()
    resp = client.messages.create(
        model=MODEL,
        max_tokens=16000,
        system=RULES,
        output_config={"format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[{"role": "user", "content": build_prompt(project, item, chat, titles)}],
    )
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
    if item.get("status") not in ("idea", "script", "review"):
        return False
    last = chat[-1] if chat else None
    if last and last["role"] == "user":
        return True
    return item.get("status") == "idea" and bool(item.get("go")) and not (last and last["role"] == "ai" and last.get("question"))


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


def pick_item(pid, queue, chats, taken):
    """Die älteste manuell eingetragene Idea ohne offene Rückfrage, sonst None (dann erfindet Claude eine)."""
    for q in sorted(queue, key=lambda x: x.get("created", "")):
        if (q.get("project") == pid and q.get("status") == "idea" and q["id"] not in taken
                and not has_question(q, chats.get(q["id"], [])) and not (q.get("hook") or q.get("scenes"))):
            return q
    return None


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
            item = pick_item(p["id"], queue, chats, taken)
            if item is None:
                item = {"id": "q_" + os.urandom(5).hex(), "project": p["id"], "title": "", "status": "idea", "invented": True,
                        "hook": "", "scenes": [], "voiceover": "", "created": now(), "updated": now()}
            else:
                taken.add(item["id"])
            todo.append((item, mark))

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
    elif not os.environ.get("ANTHROPIC_API_KEY", "").strip():
        status["problems"].append({"type": "key", "text": "ANTHROPIC_API_KEY fehlt: Claude kann keine Scripts schreiben."})
        print("Kein ANTHROPIC_API_KEY")
        todo = []

    changed = runs_changed = False
    titles = [q.get("title", "") for q in queue if q.get("title")]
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
        invented = bool(item.get("invented")) and not item.get("title")
        chat = chats.get(item["id"], []) if invented else chats.setdefault(item["id"], [])
        try:
            data, cost = ask_claude(projects[item["project"]], item, chat, titles)
        except Exception as e:
            print(f"{item.get('title') or 'neue Idea'}: Fehler {e}")
            status["problems"].append({"type": "error", "item": item["id"], "text": f"„{item.get('title') or 'neue Idea'}“: {e}"[:300]})
            continue
        spent[today] = round(spent.get(today, 0) + cost, 4)
        changed = True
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
            "scenes": [{"visual": s["visual"].strip(), "text": s["text"].strip(), "motion": s["motion"], "fx": s["fx"],
                        "trans": s["trans"], "physics": s.get("physics", "none"), "chart": s.get("chart") or {"kind": "none"}, "solid": s.get("solid") or {"shape": "none"}, "flow": s.get("flow") or {"title": "", "steps": []}, "weight": max(1, min(5, int(s["weight"] or 3)))} for s in data["scenes"]],
            "voiceover": data["voiceover"].strip(),
            "status": "review", "auto": True, "updated": now(),
        })
        titles.append(item["title"])
        chat.append({"role": "ai", "text": data["reply"].strip() or "Script ist fertig und liegt im Review.", "at": now()})
        print(f"{item['title']}: Script geschrieben ({cost:.3f} $)")

    # offene Rückfragen ebenfalls als Hinweis
    for q in queue:
        if has_question(q, chats.get(q["id"], [])):
            status["problems"].append({"type": "question", "item": q["id"], "text": f"Rückfrage zu „{q['title']}“"})

    if changed:
        write("queue.json", queue)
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
