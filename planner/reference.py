"""Referenz-Videos analysieren: arbeitet ALLE offenen Videos (status "running") einer Gruppe nacheinander ab.
Je Video läuft reference_one.py als eigener Prozess; ein Fehler stoppt die anderen nicht.
Aufruf per Workflow reference.yml mit GROUP (Gruppen-ID)."""
import json, os, subprocess, sys
from datetime import datetime, timezone

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REFS = os.path.join(ROOT, "forge", "references.json")
GROUP = os.environ["GROUP"]
ONE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "reference_one.py")
PER_VIDEO_SEC = 600


def load():
    try:
        return json.load(open(REFS, encoding="utf-8"))
    except Exception:
        return {"groups": []}


def mark_error(vid, msg):
    data = load()
    for g in data.get("groups", []):
        if g.get("id") == GROUP:
            for v in g.get("videos", []):
                if v.get("id") == vid:
                    v.update(status="error", error=msg, updated=datetime.now(timezone.utc).isoformat())
    json.dump(data, open(REFS, "w", encoding="utf-8"), ensure_ascii=False, indent=2)


todo = [(v["id"], v["url"]) for g in load().get("groups", []) if g.get("id") == GROUP
        for v in g.get("videos", []) if v.get("status") == "running"]
print(f"{len(todo)} Video(s) offen in Gruppe {GROUP}")
for n, (vid, url) in enumerate(todo, 1):
    print(f"--- {n}/{len(todo)}: {url}", flush=True)
    try:
        subprocess.run([sys.executable, ONE], env={**os.environ, "GROUP": GROUP, "VID": vid, "URL": url}, timeout=PER_VIDEO_SEC)
    except subprocess.TimeoutExpired:
        mark_error(vid, "Zeitüberschreitung (mehr als 10 Minuten).")
    except Exception as e:
        mark_error(vid, f"Unerwarteter Fehler: {e}"[:300])
    # Video noch "running"? Dann ist das Skript abgestürzt.
    cur = [v for g in load().get("groups", []) if g.get("id") == GROUP for v in g.get("videos", []) if v.get("id") == vid]
    if cur and cur[0].get("status") == "running":
        mark_error(vid, "Analyse ist abgebrochen.")
