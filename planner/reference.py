"""Referenz-Videos analysieren: arbeitet ALLE offenen Videos (status "running") einer Gruppe nacheinander ab.
Je Video läuft reference_one.py als eigener Prozess; ein Fehler stoppt die anderen nicht.
Aufruf per Workflow reference.yml mit GROUP (Gruppen-ID)."""
import json, os, re, subprocess, sys
from urllib.parse import urlparse, parse_qs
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


def vkey(url):
    """Gleiches Video = gleicher Schlüssel (watch?v=, shorts/, youtu.be/, embed/, live/)."""
    u = urlparse(url.strip())
    h = (u.hostname or "").lower()
    if h == "youtu.be":
        return u.path.strip("/").split("/")[0]
    q = parse_qs(u.query).get("v")
    if q:
        return q[0]
    m = re.search(r"/(?:shorts|embed|live|v)/([\w-]{6,})", u.path)
    return m.group(1) if m else url.strip().lower()


def git(*a):
    return subprocess.run(["git", "-C", ROOT, *a], capture_output=True, text=True)


def publish(vid, vdir):
    """Sofort speichern: erst die eigenen Dateien des Videos, dann nur dessen Eintrag in references.json
    (auf dem frischesten Stand aus dem Repo), damit Änderungen aus der Oberfläche nicht überschrieben werden."""
    mine = next((v for g in load().get("groups", []) if g.get("id") == GROUP for v in g.get("videos", []) if v.get("id") == vid), None)
    git("config", "user.name", "slidewise"); git("config", "user.email", "slidewise@users.noreply.github.com")
    git("checkout", "--", "forge/references.json")
    if os.path.isdir(vdir):
        git("add", "-A", vdir)
    git("rm", "-r", "-q", "--ignore-unmatch", "-f", f"forge/references/_inbox/{GROUP}/{vid}")  # Upload des Referenz-Helfers aufräumen
    if git("diff", "--cached", "--quiet").returncode != 0:
        git("commit", "-m", "Referenz Dateien [skip ci]")
    for _ in range(4):
        git("pull", "--rebase", "-q", "-X", "theirs")
        data = load()
        g = next((g for g in data.get("groups", []) if g.get("id") == GROUP), None)
        if g is not None and mine is not None:
            cur = next((v for v in g.get("videos", []) if v.get("id") == vid), None)
            if cur is not None:
                cur.update(mine)
            else:
                pass  # in der Oberfläche gelöscht: nicht wieder anlegen
        json.dump(data, open(REFS, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        open(REFS, "a").write("\n")
        git("add", "forge/references.json")
        if git("diff", "--cached", "--quiet").returncode == 0:
            return
        git("commit", "-m", "Referenz analysiert [skip ci]")
        if git("push").returncode == 0:
            return
        git("reset", "--soft", "HEAD~1"); git("checkout", "--", "forge/references.json")


data0 = load()
done_keys = {vkey(v["url"]) for g in data0.get("groups", []) for v in g.get("videos", []) if v.get("status") == "done"}
seen, todo, dupes = set(done_keys), [], []
for g in data0.get("groups", []):
    for v in g.get("videos", []):
        if v.get("status") != "running":
            continue
        k = vkey(v["url"])
        if k in seen:
            dupes.append((g.get("id"), v["id"]))
        else:
            seen.add(k)
            if g.get("id") == GROUP:
                todo.append((v["id"], v["url"]))
if dupes:  # doppelte Links nie zweimal analysieren: Eintrag entfernen
    for g in data0["groups"]:
        g["videos"] = [v for v in g.get("videos", []) if (g.get("id"), v.get("id")) not in dupes]
    json.dump(data0, open(REFS, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    open(REFS, "a").write("\n")
    git("add", "forge/references.json"); git("commit", "-m", "Doppelte Referenz-Links entfernt [skip ci]")
    git("pull", "--rebase", "-q", "-X", "theirs"); git("push")
print(f"{len(todo)} Video(s) offen in Gruppe {GROUP}, {len(dupes)} Doppelte entfernt")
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
    publish(vid, os.path.join(ROOT, "forge", "references", GROUP, vid))
