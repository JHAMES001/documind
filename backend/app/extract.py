import io, zipfile
import docx
import pymupdf
from . import ocr

class Unreadable(Exception):
    pass

def validate(data: bytes, ext: str) -> bool:
    """Check the content matches the extension."""
    if ext == "pdf":
        return data.startswith(b"%PDF-")
    if ext == "docx":
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
            return ("word/document.xml" in z.namelist()
                    and sum(i.file_size for i in z.infolist()) < 200_000_000)
        except zipfile.BadZipFile:
            return False
    try:
        data.decode("utf-8-sig")
        return b"\0" not in data
    except UnicodeDecodeError:
        return False

def extract(data: bytes, ext: str):
    """Return (sections, page_count). A section is (page, title, text)."""
    sections, pages = [], None
    if ext == "pdf":
        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            if pdf.needs_pass:
                raise Unreadable("This PDF is password-protected.")
            pages = pdf.page_count
            scanned = 0
            for n, page in enumerate(pdf, 1):
                text = page.get_text().strip()
                if not text and page.get_images():
                    scanned += 1
                    if scanned > ocr.MAX_OCR_PAGES:
                        raise Unreadable(f"More than {ocr.MAX_OCR_PAGES} scanned pages. Split the file and try again.")
                    found = ocr.textpage(page)
                    if found is None:
                        raise Unreadable("This PDF is scanned. Install Tesseract OCR, then delete and upload it again.")
                    text = page.get_text(textpage=found).strip()
                sections.append((n, None, text))
    elif ext == "docx":
        title, lines = None, []
        for block in docx.Document(io.BytesIO(data)).iter_inner_content():
            if hasattr(block, "rows"):  # table
                lines += [" | ".join(c.text for c in row.cells) for row in block.rows]
            elif block.style.name.startswith("Heading"):
                sections.append((None, title, "\n".join(lines).strip()))
                title, lines = block.text[:255], [block.text]
            else:
                lines.append(block.text)
        sections.append((None, title, "\n".join(lines).strip()))
    else:
        sections = [(None, None, data.decode("utf-8-sig").strip())]
    sections = [s for s in sections if s[2]]
    if not sections:
        raise Unreadable("No text found. It may be empty or too unclear to read."[:255])
    return sections, pages
