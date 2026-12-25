import os
from pathlib import Path
import pymupdf

MAX_OCR_PAGES = 30
WINDOWS = r"C:\Program Files\Tesseract-OCR\tessdata"

def tessdata():
    """Find Tesseract's language data, or return None if Tesseract is not installed."""
    for path in (os.environ.get("TESSDATA_PREFIX"), WINDOWS):
        if path and Path(path).is_dir():
            return path
    try:
        return pymupdf.get_tessdata() or None
    except Exception:
        return None

def textpage(page):
    data = tessdata()
    if not data:
        return None
    return page.get_textpage_ocr(language="eng", dpi=200, full=True, tessdata=data)
