"""Bereitet neue Bilder vor und schreibt fehlende Captions (läuft nach jedem Hochladen und vor jedem Post)."""
from platform_api import _config, ROOT, load_accounts
from folder_sets import fill_captions, prepare
from insights import LIB

for a, c in load_accounts().items():
    if c.get("enabled", True):
        prepare(ROOT / "docs" / a / "posts")
        fill_captions(a, ROOT / "docs", c)
if (ROOT / "docs" / LIB / "posts").exists():          # Batch-Bibliothek
    prepare(ROOT / "docs" / LIB / "posts")
    fill_captions(LIB, ROOT / "docs", {"sprache": "Englisch", **_config().get(LIB, {})})
