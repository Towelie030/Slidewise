"""Autoforge AUTO: schreibt Scripts für Ideas automatisch mit Claude.

Läuft im Workflow forge.yml (nach jeder Änderung an forge/queue.json oder forge/chat.json und stündlich).
Für jede Idea eines Projects mit AUTO:
  - fehlt etwas Wichtiges → Claude stellt EINE kurze Rückfrage im Chat (Status bleibt "idea")
  - sonst → Hook, Szenen, Voiceover werden ausgefüllt, Status "review" (Hans approved selbst)
Neue Nachrichten von Hans im Chat (Antwort oder Korrektur) lösen eine Überarbeitung aus.
Alle Kosten zählen ins Daily Limit (forge/settings.json → spent).
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent / "forge"
MODEL = "claude-opus-5-5"
PRICE_IN, PRICE_OUT = 4.0 / 1e6, 20.0 / 1e6     # $ pro Token (Claude Opus 5.5)
MAX_PER_RUN = 10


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
            "type": "object", "additionalProperties": False, "required": ["visual", "text"],
            "properties": {"visual": {"type": "string"}, "text": {"type": "string"}}}},
        "voiceover": {"type": "string"},
    },
}

RULES = """You write scripts for short faceless vertical videos (TikTok, YouTube Shorts, Instagram Reels).
Rules:
- Everything in the script (title, hook, on-screen text, voiceover) is in ENGLISH.
- Format: 9:16 full frame, no borders; describe visuals for a continuous, flowing full-screen background.
- Hook = first 2 seconds, stops the scroll, max ~12 words. No clickbait the video does not deliver.
- 5 to 8 scenes. Each scene: "visual" = what is shown (concrete, animatable with motion graphics / simple AI images),
  "text" = short on-screen text (max ~6 words, may be empty).
- Voiceover: natural spoken English, about 2.5 words per second; aim for 20-40 seconds unless told otherwise.
- End with a question to the viewer and a short call to follow.
- No invented facts or numbers. If the topic needs current facts you cannot know, keep it general or ask.
- Ad mode: tell a short story, mention the product naturally in context, build up to presenting the product at the end.
Ask a question (kind="question") ONLY when something essential is missing or ambiguous (e.g. ad mode without a
product, or a topic that can mean very different things). Then ask exactly ONE short question in German, because
the owner speaks German, and leave the script fields empty. Otherwise write the script (kind="script") and put a
one-sentence German note about what you did in "reply" (question empty)."""


def build_prompt(project, item, chat):
    p = project
    lines = [
        f"Project: {p.get('name', '')}",
        f"Mode: {'Ad (TikTok Shop, product story)' if p.get('mode') == 'ad' else 'Content (explainer)'}",
        f"Niche / topic area: {p.get('niche') or '-'}",
        f"Style: {p.get('style') or '-'}",
        f"Product: {p.get('product') or '-'}" if p.get("mode") == "ad" else "",
        "",
        f"Idea: {item.get('title', '')}",
    ]
    if item.get("hook") or item.get("scenes") or item.get("voiceover"):
        lines += ["", "Current script (revise it according to the owner's latest message):",
                  json.dumps({k: item.get(k) for k in ("title", "hook", "scenes", "voiceover")}, ensure_ascii=False)]
    if chat:
        lines += ["", "Conversation with the owner so far (oldest first):"]
        lines += [f"{'Owner' if m['role'] == 'user' else 'You'}: {m['text']}" for m in chat[-12:]]
    return "\n".join(x for x in lines if x is not None)


def ask_claude(project, item, chat):
    import anthropic
    client = anthropic.Anthropic()
    resp = client.beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        system=RULES,
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[{"role": "user", "content": build_prompt(project, item, chat)}],
    )
    cost = resp.usage.input_tokens * PRICE_IN + resp.usage.output_tokens * PRICE_OUT
    if resp.stop_reason == "refusal":
        raise RuntimeError("Claude hat abgelehnt")
    data = json.loads(next(b.text for b in resp.content if b.type == "text"))
    return data, cost


def needs_work(item, chat):
    """idea ohne offene Frage, oder Hans hat zuletzt geschrieben (Antwort/Korrektur)."""
    if item.get("status") not in ("idea", "script", "review"):
        return False
    last = chat[-1] if chat else None
    if last and last["role"] == "user":
        return True
    return item.get("status") == "idea" and not (last and last["role"] == "ai" and last.get("question"))


def main():
    projects = {p["id"]: p for p in read("projects.json", [])}
    queue = read("queue.json", [])
    chats = read("chat.json", {})
    settings = {"daily_limit": 5, "spent": {}, **read("settings.json", {})}
    status = {"updated": now(), "problems": []}
    today = datetime.now(ZoneInfo("Europe/Berlin")).date().isoformat()
    spent = settings.setdefault("spent", {})

    todo = [q for q in queue if projects.get(q.get("project"), {}).get("auto", True)
            and needs_work(q, chats.get(q["id"], []))]
    if not todo:
        print("Nichts zu tun")
    elif not os.environ.get("ANTHROPIC_API_KEY", "").strip():
        status["problems"].append({"type": "key", "text": "ANTHROPIC_API_KEY fehlt: AUTO kann keine Scripts schreiben."})
        print("Kein ANTHROPIC_API_KEY")
        todo = []

    changed = False
    for item in todo[:MAX_PER_RUN]:
        if spent.get(today, 0) >= settings["daily_limit"]:
            status["problems"].append({"type": "limit", "text": f"Daily Limit ({settings['daily_limit']} $) erreicht. AUTO macht morgen weiter."})
            break
        chat = chats.setdefault(item["id"], [])
        try:
            data, cost = ask_claude(projects[item["project"]], item, chat)
        except Exception as e:
            print(f"{item['title']}: Fehler {e}")
            status["problems"].append({"type": "error", "item": item["id"], "text": f"„{item['title']}“: {e}"[:300]})
            continue
        spent[today] = round(spent.get(today, 0) + cost, 4)
        changed = True
        if data["kind"] == "question" and data["question"].strip():
            chat.append({"role": "ai", "text": data["question"].strip(), "question": True, "at": now()})
            item["updated"] = now()
            print(f"{item['title']}: Rückfrage gestellt ({cost:.3f} $)")
            continue
        item.update({
            "title": data["title"].strip() or item["title"],
            "hook": data["hook"].strip(),
            "scenes": [{"visual": s["visual"].strip(), "text": s["text"].strip()} for s in data["scenes"]],
            "voiceover": data["voiceover"].strip(),
            "status": "review", "auto": True, "updated": now(),
        })
        chat.append({"role": "ai", "text": data["reply"].strip() or "Script ist fertig und liegt im Review.", "at": now()})
        print(f"{item['title']}: Script geschrieben ({cost:.3f} $)")

    # offene Rückfragen ebenfalls als Hinweis
    for q in queue:
        c = chats.get(q["id"], [])
        if c and c[-1]["role"] == "ai" and c[-1].get("question") and q.get("status") == "idea":
            status["problems"].append({"type": "question", "item": q["id"], "text": f"Rückfrage zu „{q['title']}“"})

    if changed:
        write("queue.json", queue)
        write("chat.json", chats)
        write("settings.json", settings)
    old = read("status.json", {})
    if changed or old.get("problems") != status["problems"]:
        write("status.json", status)
    return 0


if __name__ == "__main__":
    sys.exit(main())
