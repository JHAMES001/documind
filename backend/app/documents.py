import hashlib, logging, uuid
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from . import db as database
from .core import now
from .db import Document, Section, Summary, User, get_db
from .extract import Unreadable, extract, validate
from .main import current_user
from .rag import index_document

MAX_BYTES = 20 * 1024 * 1024
STORAGE = Path(__file__).resolve().parents[1] / "storage"
router = APIRouter(prefix="/api/documents")
FIELDS = ("id", "name", "file_type", "file_size", "status", "error_message",
          "page_count", "uploaded_at", "last_accessed_at")

class Rename(BaseModel):
    name: str = Field(min_length=1, max_length=255, pattern=r"\S")

def out(doc):
    return {f: getattr(doc, f) for f in FIELDS}

def owned(doc_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(404, "Document not found.")
    return doc

def process(doc_id: int):
    with database.SessionLocal() as db:
        doc = db.get(Document, doc_id)
        if not doc:
            return
        try:
            sections, doc.page_count = extract(Path(doc.storage_path).read_bytes(), doc.file_type)
            db.add_all(Section(document_id=doc.id, page_number=p, title=t,
                               text=x.replace("\0", "")) for p, t, x in sections)
            doc.status = "ready"
        except Unreadable as e:
            doc.status, doc.error_message = "failed", str(e)
        except Exception:
            logging.exception("Extraction failed for document %s", doc_id)
            doc.status, doc.error_message = "failed", "Could not read this file. It may be corrupted."
        db.commit()
        if doc.status == "ready":
            try:
                index_document(db, doc.id)
            except Exception:  # retried on the first question
                logging.exception("Indexing failed for document %s", doc_id)

@router.post("", status_code=201)
def upload(file: UploadFile, tasks: BackgroundTasks, user: User = Depends(current_user),
           db: Session = Depends(get_db)):
    name = Path(file.filename or "").name[-255:]
    ext = name.rsplit(".", 1)[-1].lower()
    if ext not in ("pdf", "docx", "txt"):
        raise HTTPException(415, "Only PDF, DOCX and TXT files are supported.")
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Files must be 20 MB or smaller.")
    if not data or not validate(data, ext):
        raise HTTPException(415, "The file is empty or its contents do not match its type.")
    STORAGE.mkdir(exist_ok=True)
    path = STORAGE / f"{uuid.uuid4().hex}.{ext}"
    doc = Document(user_id=user.id, name=name, file_type=ext, file_size=len(data),
                   sha256=hashlib.sha256(data).hexdigest(), storage_path=str(path))
    db.add(doc)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "You have already uploaded this file.")
    path.write_bytes(data)
    db.commit()
    tasks.add_task(process, doc.id)
    return out(doc)

@router.get("")
def index(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [out(d) for d in db.scalars(select(Document).where(Document.user_id == user.id))]

@router.get("/{doc_id}/sections")
def sections(doc: Document = Depends(owned), db: Session = Depends(get_db)):
    doc.last_accessed_at = now()
    db.commit()
    rows = db.scalars(select(Section).where(Section.document_id == doc.id).order_by(Section.id))
    return [{"page_number": s.page_number, "title": s.title, "text": s.text} for s in rows]

@router.get("/{doc_id}/file")
def download(doc: Document = Depends(owned)):
    return FileResponse(doc.storage_path, filename=doc.name)

@router.patch("/{doc_id}")
def rename(body: Rename, doc: Document = Depends(owned), db: Session = Depends(get_db)):
    doc.name = body.name.strip()
    db.commit()
    return out(doc)

@router.delete("/{doc_id}", status_code=204)
def remove(doc: Document = Depends(owned), db: Session = Depends(get_db)):
    path = Path(doc.storage_path)
    db.execute(delete(Section).where(Section.document_id == doc.id))
    db.execute(delete(Summary).where(Summary.document_id == doc.id))
    db.delete(doc)
    db.commit()
    path.unlink(missing_ok=True)
