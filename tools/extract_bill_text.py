#!/usr/bin/env python3
"""
Reads the text inside every PDF listed in data/legislation.json and saves it
to data/legislation-text.json, so the search bar on bills.html can find
words inside the documents, not just in the titles.

    pip install pypdf
    python tools/extract_bill_text.py

Run it after adding or replacing a PDF. (The GitHub Action in
.github/workflows/index-bill-text.yml does this for you on every push.)

Note: scanned PDFs (a photo of a printed page) have no text inside them, so
they can't be searched. The script lists any it finds; export the bill from
Word/Google Docs as a PDF instead, or run it through OCR.
"""
import json
import re
import sys
from pathlib import Path

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
LIST_FILE = ROOT / "data" / "legislation.json"
OUT_FILE = ROOT / "data" / "legislation-text.json"
MAX_CHARS = 60000          # per document; a typical bill is far smaller


def pdf_text(path):
    reader = PdfReader(str(path))
    pages = []
    for page in reader.pages:
        try:
            pages.append(page.extract_text() or "")
        except Exception:          # one bad page shouldn't stop the rest
            pages.append("")
    text = " ".join(pages)
    text = re.sub(r"-\s*\n\s*", "", text)        # re-join words split across lines ("legis-\nlation")
    text = re.sub(r"\s+", " ", text).strip()     # collapse line breaks and extra spaces
    return text[:MAX_CHARS]


def main():
    try:
        bills = json.loads(LIST_FILE.read_text(encoding="utf-8")).get("bills", [])
    except json.JSONDecodeError as e:
        sys.exit(f"data/legislation.json isn't valid JSON (line {e.lineno}): {e.msg}")

    out, missing, no_text = {}, [], []
    for bill in bills:
        rel = (bill.get("pdf") or "").strip()
        if not rel or rel.startswith(("http://", "https://")):
            continue                                   # only PDFs stored in this repo
        path = ROOT / rel
        if not path.is_file():
            missing.append(rel)
            continue
        try:
            text = pdf_text(path)
        except Exception as e:
            print(f"::warning::Couldn't read {rel}: {e}")
            continue
        if len(text) < 20:
            no_text.append(rel)
        out[rel] = text

    OUT_FILE.write_text(json.dumps(out, ensure_ascii=False, indent=0, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_FILE.relative_to(ROOT)}: text from {len(out)} PDF(s)")

    for rel in missing:
        print(f"::warning::Listed in legislation.json but not found: {rel} (check the file name, including capitals)")
    for rel in no_text:
        print(f"::warning::No searchable text in {rel}. It's probably a scan; only its title and description will be searchable.")


if __name__ == "__main__":
    main()
