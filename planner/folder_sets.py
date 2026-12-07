"""Baut Sets aus dem Ordner docs/<account>/posts/ und bereitet Bilder für TikTok vor."""
import json
from pathlib import Path
from PIL import Image, ImageOps

try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except ImportError:
    pass

IMG = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
MAX_W, MAX_H = 1080, 1920          # TikTok: höchstens 1080p
MAX_BYTES = 20 * 1024 * 1024


def _read_text(txt: Path, cfg: dict):
    if txt.exists():
        lines = txt.read_text(encoding="utf-8").lstrip("\ufeff").rstrip().splitlines()
        title = lines[0].strip() if lines else ""
        desc = "\n".join(lines[1:]).strip() or title
        return title, desc
    return cfg.get("default_title", ""), cfg.get("default_description", "")


def prepare(posts: Path) -> bool:
    """Wandelt Bilder in JPG ≤1080x1920 um. Gibt True zurück, wenn sich etwas geändert hat."""
    changed = False
    for f in sorted(posts.rglob("*")):
        if not f.is_file() or f.suffix.lower() not in IMG:
            continue
        ok_type = f.suffix.lower() in (".jpg", ".jpeg", ".webp")
        with Image.open(f) as im:
            fits = im.width <= MAX_W and im.height <= MAX_H
            if ok_type and fits and f.stat().st_size <= MAX_BYTES and f.suffix == f.suffix.lower():
                continue
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((MAX_W, MAX_H), Image.LANCZOS)
            out = f.with_suffix(".jpg")
            im.save(out, "JPEG", quality=90, optimize=True)
        if out != f:
            f.unlink()
        print("vorbereitet:", out.relative_to(posts))
        changed = True
    return changed


def video_of(entry: Path):
    """Video-Post: Ordner mit video<.ext>.json (das Video selbst liegt als Release-Datei auf GitHub)."""
    if not entry.is_dir():
        return None
    for f in sorted(entry.glob("video*.json")):
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            return None
    return None


def _entries(posts: Path):
    for entry in sorted(posts.iterdir(), key=lambda p: p.name.lower()):
        if entry.name.startswith("."):
            continue
        if entry.is_dir():
            if (entry / "archived.flag").exists():   # archiviert: wird nicht gepostet
                continue
            imgs = sorted([p for p in entry.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".webp")],
                          key=lambda p: p.name.lower())[:35]
            txt = entry / "text.txt"
        elif entry.suffix.lower() in (".jpg", ".jpeg", ".webp"):
            imgs, txt = [entry], entry.with_suffix(".txt")
        else:
            continue
        if imgs or video_of(entry):
            yield entry, imgs, txt


def fill_captions(account: str, docs: Path, cfg: dict) -> bool:
    from captions import fill_missing
    posts = docs / account / "posts"
    if not posts.exists():
        return False
    missing = [(entry.name, txt) for entry, imgs, txt in _entries(posts) if not txt.exists() and not (video_of(entry) and not imgs)]   # Video-Posts: keine Caption (TikTok-Inbox nimmt keine an)
    return fill_missing(missing, cfg) > 0


def build_sets(account: str, docs: Path, cfg: dict) -> list:
    posts = docs / account / "posts"
    sets = []
    if not posts.exists():
        return sets
    for entry, imgs, txt in _entries(posts):
        title, desc = _read_text(txt, cfg)
        st = {"id": entry.name, "title": title, "description": desc,
              "images": [str(p.relative_to(docs)).replace("\\", "/") for p in imgs]}
        vid = video_of(entry)
        if vid and not imgs:
            st["video"] = vid
        sets.append(st)
    return sets
