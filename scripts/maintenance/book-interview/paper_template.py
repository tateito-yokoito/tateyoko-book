"""Resolve the same editable paper policy as the BOOK builder in this release."""
import hashlib
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[3]
RENDERER = root / "scripts/render_interview_pdf.mjs"
SETTINGS = json.loads(subprocess.check_output(["node", str(RENDERER), "--settings"]))
LAYOUT = SETTINGS["paperLayout"]
files = [RENDERER, root / "scripts/render_book_pdf.mjs",
         root / "supabase/functions/_shared/bookPaper.js",
         root / "supabase/functions/_shared/book-curriculum-20261214.json",
         *sorted((root / "src/lib").glob("book*.js"))]
REVISION = hashlib.sha256(b"".join(hashlib.sha256(p.read_bytes()).digest() for p in files)).hexdigest()
