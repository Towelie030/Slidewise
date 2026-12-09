"""Referenz-Helfer (Autoforge): lädt offene YouTube-Referenz-Videos mit DEINER Anmeldung auf DEINEM PC herunter
und legt sie im Repo ab. Die Analyse macht danach der Workflow "Referenz analysieren".
Start über Referenz-Helfer.bat. Alles bleibt lokal: Anmeldung (Browser-Profil) und GitHub-Token."""
import base64, glob, json, os, subprocess, sys, tempfile, time, urllib.request, urllib.error

HOME = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Referenz-Helfer")
CFG = os.path.join(HOME, "config.json")
PROFILE = os.path.join(HOME, "browser-profil")
COOKIES = os.path.join(HOME, "cookies.txt")
os.makedirs(HOME, exist_ok=True)


def cfg():
    c = json.load(open(CFG)) if os.path.exists(CFG) else {}
    if not c.get("token"):
        print("\nEinmalig: GitHub-Token (fine-grained) mit Rechten Contents: Read/Write und Actions: Read/Write auf dein Slidewise-Repo.")
        c["token"] = input("Token einfügen: ").strip()
    c.setdefault("repo", "Towelie030/Slidewise")
    json.dump(c, open(CFG, "w"))
    return c


def api(c, method, path, body=None):
    req = urllib.request.Request(f"https://api.github.com/repos/{c['repo']}/{path}", method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": "Bearer " + c["token"], "Accept": "application/vnd.github+json", "User-Agent": "referenz-helfer"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            t = r.read().decode()
            return json.loads(t) if t else {}
    except urllib.error.HTTPError as e:
        if e.code == 404 and method == "GET":
            return None
        raise SystemExit(f"GitHub-Fehler {e.code} bei {path}: {e.read().decode()[:200]}")


def login():
    """Eigenes Chrome-Fenster: einmal bei YouTube anmelden, die Sitzung bleibt im Profil gespeichert."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(PROFILE, channel="chrome", headless=False,
            args=["--disable-blink-features=AutomationControlled"], ignore_default_args=["--enable-automation"])
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto("https://www.youtube.com")
        input("\nMelde dich im geöffneten Fenster bei YouTube an (falls nicht schon geschehen). Danach hier ENTER drücken: ")
        cookies = [k for k in ctx.cookies() if "youtube.com" in k["domain"] or "google.com" in k["domain"]]
        ctx.close()
    with open(COOKIES, "w", encoding="utf-8") as f:
        f.write("# Netscape HTTP Cookie File\n")
        for k in cookies:
            d = k["domain"]
            f.write("\t".join([d, "TRUE" if d.startswith(".") else "FALSE", k.get("path", "/"), "TRUE" if k.get("secure") else "FALSE",
                               str(int(k.get("expires", 0)) if k.get("expires", -1) > 0 else 0), k["name"], k["value"]]) + "\n")
    print(f"{len(cookies)} Cookies gespeichert.")


def upload(c, path, repo_path):
    cur = api(c, "GET", f"contents/{repo_path}")
    body = {"message": "Referenz-Helfer Upload [skip ci]", "content": base64.b64encode(open(path, "rb").read()).decode()}
    if cur and cur.get("sha"):
        body["sha"] = cur["sha"]
    api(c, "PUT", f"contents/{repo_path}", body)


def main():
    c = cfg()
    if "--login" in sys.argv or not os.path.exists(COOKIES):
        login()
    refs = api(c, "GET", "contents/forge/references.json")
    data = json.loads(base64.b64decode(refs["content"]))
    vids = [(g, v) for g in data.get("groups", []) for v in g.get("videos", [])]
    def uploaded(g, v):  # liegt das Video schon im Upload-Ordner (wartet auf Analyse)?
        d = api(c, "GET", f"contents/forge/references/_inbox/{g['id']}/{v['id']}")
        return bool(d) and any(x.get("name") == "v.mp4" for x in d)
    done = [x for x in vids if x[1].get("status") == "done"]
    todo, waiting = [], []
    for g, v in vids:
        if v.get("status") in ("running", "error"):
            (waiting if uploaded(g, v) else todo).append((g, v))
    print(f"\n{len(done)} fertig, {len(waiting)} warten auf die Analyse, {len(todo)} werden heruntergeladen.")
    if waiting and not todo:
        for gid in {g["id"] for g, _ in waiting}:  # Analyse für bereits hochgeladene Videos anstoßen
            api(c, "POST", "actions/workflows/reference.yml/dispatches", {"ref": "main", "inputs": {"group": gid}})
        print("Analyse für die wartenden Videos gestartet.")
    if not todo:
        input("ENTER zum Beenden"); return
    ffloc = []
    try:
        import imageio_ffmpeg; ffloc = ["--ffmpeg-location", imageio_ffmpeg.get_ffmpeg_exe()]
    except Exception:
        pass
    wait_ids = {v["id"] for _, v in waiting}
    ok, groups = [], {g["id"] for g, _ in waiting}  # Analyse immer auch für Videos im Upload-Ordner anstoßen
    for n, (g, v) in enumerate(todo, 1):
        print(f"\n[{n}/{len(todo)}] {v['url']}")
        work = tempfile.mkdtemp(prefix="ref_")
        cmd = [sys.executable, "-m", "yt_dlp", "--no-playlist", "-f", "bv*[height<=720]+ba/b[height<=720]/bv*+ba/b", "--merge-output-format", "mp4", "--remote-components", "ejs:github",
               "--write-info-json", "--write-auto-subs", "--sub-langs", "de,en", "--sub-format", "vtt", "--sleep-subtitles", "3", "--ignore-errors",
               "-o", os.path.join(work, "v.%(ext)s"), "--no-warnings", "--cookies", COOKIES, *ffloc, v["url"]]
        r = subprocess.run(cmd)
        mp4 = os.path.join(work, "v.mp4")
        if not os.path.exists(mp4):  # Untertitel gesperrt (429)? Nochmal ohne Untertitel
            print("  Neuer Versuch ohne Untertitel ...")
            cmd2 = [x for x in cmd if x not in ("--write-auto-subs", "--sub-langs", "de,en", "--sub-format", "vtt", "--sleep-subtitles", "3")]
            subprocess.run(cmd2)
        time.sleep(4)
        if not os.path.exists(mp4):
            print("  Download fehlgeschlagen. Mit  Referenz-Helfer.bat --login  neu anmelden und nochmal versuchen."); continue
        if os.path.getsize(mp4) > 90 * 1024 * 1024:
            print("  Video größer als 90 MB, übersprungen."); continue
        for f in glob.glob(os.path.join(work, "v.*")):
            upload(c, f, f"forge/references/_inbox/{g['id']}/{v['id']}/{os.path.basename(f)}")
        print("  hochgeladen"); ok.append(v["id"]); groups.add(g["id"])
    if ok or groups:  # Status auf "läuft" setzen und Analyse starten
        refs = api(c, "GET", "contents/forge/references.json")
        data = json.loads(base64.b64decode(refs["content"]))
        for g in data["groups"]:
            for v in g["videos"]:
                if v["id"] in ok or v["id"] in wait_ids:
                    v.update(status="running", error="", progress=0, restarted=time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()))
        api(c, "PUT", "contents/forge/references.json", {"message": "Referenz-Helfer: bereit zur Analyse", "sha": refs["sha"],
            "content": base64.b64encode(json.dumps(data, ensure_ascii=False, indent=2).encode()).decode()})
        for gid in groups:
            api(c, "POST", "actions/workflows/reference.yml/dispatches", {"ref": "main", "inputs": {"group": gid}})
        print(f"\nFertig: {len(ok)} Video(s) hochgeladen, Analyse gestartet. Den Fortschritt siehst du in Autoforge.")
    input("ENTER zum Beenden")


main()
