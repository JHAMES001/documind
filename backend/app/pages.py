from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
import pymupdf
from . import ocr
from .db import Document
from .documents import owned

router = APIRouter(prefix="/api/documents")

class Mark(BaseModel):
    mark: str = Field(default="", max_length=2000)

def highlight(page, mark: str):
    """Highlight the words that make up the cited passage, if it is on this page."""
    if not mark:
        return
    words = page.get_text("words")
    if not words and page.get_images():  # scanned page: read it again to locate the words
        found = ocr.textpage(page)
        words = page.get_text("words", textpage=found) if found else []
    spans, position = [], 0
    for w in words:
        spans.append((position, position + len(w[4]), pymupdf.Rect(w[:4])))
        position += len(w[4]) + 1
    target = " ".join(mark.split())
    start = " ".join(w[4] for w in words).find(target) if target else -1
    if start < 0:
        return
    for first, last, rect in spans:
        if last > start and first < start + len(target):
            page.add_highlight_annot(rect)

@router.post("/{doc_id}/pages/{number}")
def page_image(number: int, body: Mark, doc: Document = Depends(owned)):
    if doc.file_type != "pdf" or doc.status != "ready" or not 1 <= number <= (doc.page_count or 0):
        raise HTTPException(404, "Page not found.")
    with pymupdf.open(doc.storage_path) as pdf:
        page = pdf[number - 1]
        highlight(page, body.mark)
        scale = min(2.0, 2000 / max(page.rect.width, page.rect.height))
        png = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale)).tobytes("png")
    return Response(png, media_type="image/png")
