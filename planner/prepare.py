"""Bereitet neue Bilder vor und schreibt fehlende Captions (läuft nach jedem Hochladen und vor jedem Post)."""
from platform_api import ROOT, load_accounts
from folder_sets import fill_captions, prepare

for a, c in load_accounts().items():
    if c.get("enabled", True):
        prepare(ROOT / "docs" / a / "posts")
        fill_captions(a, ROOT / "docs", c)
