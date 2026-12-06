"""Schreibt Captions + Hashtags für alle Posts ohne eigene Text-Datei – in EINER Anfrage.

Mit Secret ANTHROPIC_API_KEY: Claude schreibt in einem Rutsch für alle neuen Posts eines Accounts
je einen Hook, eine Caption und Hashtags (passend zu Post-Namen, Stil und Sprache aus planner/accounts.json).
Ohne Key: Vorlage aus planner/accounts.json (default_title, default_description, hashtags).

Das Ergebnis wird als .txt neben die Bilder gespeichert. Danach liest der Planer nur noch aus diesem
Speicher – es entstehen keine weiteren Kosten, auch nicht in späteren Rotationsrunden.
"""
import json, os
from pathlib import Path

BATCH = 100   # so viele Posts pro Anfrage


def _schema(n):
    item = {
        "type": "object",
        "properties": {
            "title": {"type": "string"},
            "caption": {"type": "string"},
            "hashtags": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["title", "caption", "hashtags"],
        "additionalProperties": False,
    }
    return {"type": "object", "properties": {"posts": {"type": "array", "items": item}},
            "required": ["posts"], "additionalProperties": False}


def _tags(extra, fixed):
    tags = [t.lstrip("#").replace(" ", "") for t in list(extra) + list(fixed)]
    return " ".join("#" + t for t in dict.fromkeys(tags) if t)


def _template(cfg):
    title = cfg.get("default_title", "")
    desc = (cfg.get("default_description", "") + " " + _tags([], cfg.get("hashtags", []))).strip()
    return title, desc


def _claude_batch(names, cfg):
    import anthropic  # nur nötig, wenn ein API-Key gesetzt ist
    client = anthropic.Anthropic()
    fixed = _tags([], cfg.get("hashtags", []))
    prompt = (
        f"Schreibe TikTok-Captions für {len(names)} Foto-Posts (Karussells) eines Accounts.\n"
        f"Account: {cfg.get('name', '')}\n"
        f"Stil: {cfg.get('stil', 'locker, neugierig machend, regt zum Kommentieren an')}\n"
        f"Sprache: {cfg.get('sprache', 'Englisch')}\n"
        f"Diese Hashtags kommen sowieso dazu, wiederhole sie nicht: {fixed or 'keine'}\n\n"
        "Ziel: möglichst viel Engagement (Kommentare, Speichern, Teilen), ohne Clickbait, das der Post nicht hält, "
        "ohne erfundene Fakten. Die Captions müssen nicht alle einzigartig sein, aber abwechslungsreich.\n"
        "Pro Post: title = kurzer Hook (max. 80 Zeichen, ohne Hashtags); caption = 1–2 kurze Sätze mit Emoji "
        "mit einer Frage an die Zuschauer, und IMMER am Ende ein kurzer, abwechslungsreicher Aufruf zum Folgen "
        "(z. B. 'Folg mir für Teil 2'); hashtags = 3–4 Hashtags ohne #: die reichweitenstärksten, die zum Thema "
        "passen (große Themen-Tags wie satisfying, asmr, oddlysatisfying statt winziger Nischen-Tags). "
        "Allgemeine virale Tags wie fyp, foryou, viral, trending fügt das Programm selbst hinzu, nicht wiederholen.\n"
        "Gib genau so viele Einträge zurück wie Posts, in derselben Reihenfolge.\n\n"
        "Posts (Dateinamen verraten oft das Thema):\n" + "\n".join(f"{i+1}. {n}" for i, n in enumerate(names))
    )
    resp = client.beta.messages.create(
        model="claude-opus-5-5",
        max_tokens=32000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": _schema(len(names))}},
        messages=[{"role": "user", "content": prompt}],
    )
    if resp.stop_reason == "refusal":
        raise RuntimeError("Claude hat keine Captions geschrieben")
    posts = json.loads(next(b.text for b in resp.content if b.type == "text"))["posts"]
    if not posts:
        raise RuntimeError("leere Antwort")
    out = []
    for i in range(len(names)):
        p = posts[i % len(posts)]            # falls weniger zurückkommen: wiederverwenden
        out.append((p["title"].strip()[:90],
                    (p["caption"].strip() + "\n\n" + _tags(p["hashtags"], cfg.get("hashtags", []))).strip()))
    return out


def fill_missing(items, cfg) -> int:
    """items = [(post_name, txt_path)] ohne Text. Schreibt die .txt-Dateien. Gibt die Anzahl zurück."""
    if not items:
        return 0
    results = None
    if os.environ.get("ANTHROPIC_API_KEY", "").strip():
        results = []
        try:
            for i in range(0, len(items), BATCH):
                chunk = items[i:i + BATCH]
                results += _claude_batch([n for n, _ in chunk], cfg)
                print(f"Claude: {len(chunk)} Captions in einer Anfrage erstellt")
        except Exception as e:
            print(f"Claude-Captions fehlgeschlagen ({e}), nehme Vorlage für den Rest")
    written = 0
    for i, (name, txt) in enumerate(items):
        title, desc = results[i] if results and i < len(results) else _template(cfg)
        if not (title or desc):
            continue
        txt.write_text(f"{title}\n{desc}\n", encoding="utf-8")
        written += 1
    print(f"{written} Captions gespeichert")
    return written
