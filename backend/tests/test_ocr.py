import pymupdf
import pytest
from app import ocr
from app.extract import Unreadable, extract
from app.pages import highlight

def scanned_pdf():
    """A PDF whose only content is a picture of text."""
    source = pymupdf.open()
    source.new_page().insert_text((72, 100), "Invoice paid in March", fontsize=28)
    scan = pymupdf.open()
    page = scan.new_page()
    page.insert_image(page.rect, pixmap=source[0].get_pixmap(dpi=200))
    return scan.tobytes()

def test_missing_tesseract_is_explained(monkeypatch):
    monkeypatch.setattr(ocr, "tessdata", lambda: None)
    with pytest.raises(Unreadable, match="Install Tesseract"):
        extract(scanned_pdf(), "pdf")

@pytest.mark.skipif(not ocr.tessdata(), reason="Tesseract is not installed")
def test_scanned_page_is_read_and_highlighted():
    data = scanned_pdf()
    sections, pages = extract(data, "pdf")
    assert pages == 1 and "March" in sections[0][2]
    with pymupdf.open(stream=data, filetype="pdf") as pdf:
        highlight(pdf[0], "paid in March")
        assert list(pdf[0].annots())
