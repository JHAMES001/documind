import json, logging
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session
from . import db as database, rag
from .core import now
from .db import Conversation, Document, Message, User, get_db
from .main import current_user, limiter

router = APIRouter(prefix="/api")

class Ask(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    document_ids: list[int] = Field(min_length=1, max_length=20)
    conversation_id: int | None = None
    regenerate: bool = False

class Title(BaseModel):
    title: str = Field(min_length=1, max_length=100, pattern=r"\S")

def owned(conversation_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    conv = db.get(Conversation, conversation_id)
    if not conv or conv.user_id != user.id:
        raise HTTPException(404, "Conversation not found.")
    return conv

def messages(db: Session, conv_id: int):
    return db.scalars(select(Message).where(Message.conversation_id == conv_id).order_by(Message.id)).all()

def summary(c: Conversation):
    return {"id": c.id, "title": c.title, "document_ids": c.document_ids,
            "created_at": c.created_at, "updated_at": c.updated_at}

def start(body: Ask, user: User, db: Session):
    """Check access, gather history and index the documents before answering."""
    conv = owned(body.conversation_id, user, db) if body.conversation_id else None
    ids = set(db.scalars(select(Document.id).where(
        Document.id.in_(body.document_ids), Document.user_id == user.id, Document.status == "ready")))
    if ids != set(body.document_ids):
        raise HTTPException(404, "Document not found or not ready.")
    past = messages(db, conv.id) if conv else []
    last_id = None
    if body.regenerate:
        if len(past) < 2:
            raise HTTPException(409, "There is no answer to regenerate.")
        body.question, last_id, past = past[-2].content, past[-1].id, past[:-2]
    history = [{"role": m.role, "content": m.content[:4000]} for m in past[-4:]]
    try:
        for doc_id in ids:
            rag.index_document(db, doc_id)
    except Exception:
        logging.exception("Indexing failed")
        raise HTTPException(500, "Could not search your documents. Check the backend window for details.")
    return sorted(ids), history, last_id

def save(db: Session, body: Ask, user_id: int, ids: list[int], last_id: int | None, result: dict):
    conv = db.get(Conversation, body.conversation_id) if body.conversation_id else None
    if not conv:
        conv = Conversation(user_id=user_id, title=" ".join(body.question.split())[:100], document_ids=ids)
        db.add(conv)
    conv.document_ids, conv.updated_at = ids, now()
    db.flush()
    last = db.get(Message, last_id) if last_id else None
    if last:
        last.content, last.sources = result["answer"], result["sources"]
    else:
        db.add(Message(conversation_id=conv.id, role="user", content=body.question, sources=[]))
        db.add(Message(conversation_id=conv.id, role="assistant",
                       content=result["answer"], sources=result["sources"]))
    db.commit()
    return {**result, "conversation_id": conv.id}

@router.post("/ask")
@limiter.limit("10/minute")
def ask(request: Request, body: Ask, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ids, history, last_id = start(body, user, db)
    try:
        result = rag.answer(db, ids, body.question, history)
    except rag.LLMError as e:
        raise HTTPException(502, str(e))
    return save(db, body, user.id, ids, last_id, result)

@router.post("/ask/stream")
@limiter.limit("10/minute")
def ask_stream(request: Request, body: Ask, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ids, history, last_id = start(body, user, db)
    prompt, rows = rag.prepare(db, ids, body.question, history)
    user_id = user.id

    def events():  # one JSON object per line
        text = ""
        try:
            for piece in rag.chat_stream(prompt):
                text += piece
                yield json.dumps({"delta": piece}) + "\n"
            if not text:
                raise rag.LLMError("The model returned an empty answer. Try again.")
            with database.SessionLocal() as session:  # the request's session may be closed
                done = save(session, body, user_id, ids, last_id, rag.finish(text, rows))
            yield json.dumps({"done": done}) + "\n"
        except rag.LLMError as e:
            yield json.dumps({"error": str(e)}) + "\n"
        except Exception:
            logging.exception("Streaming failed")
            yield json.dumps({"error": "Something went wrong. Try again."}) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson",
                             headers={"X-Accel-Buffering": "no"})

@router.get("/conversations")
def index(q: str = "", user: User = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(Conversation).where(Conversation.user_id == user.id)
    if q:
        term = q.lower()
        hit = select(Message.conversation_id).where(func.lower(Message.content).contains(term, autoescape=True))
        stmt = stmt.where(or_(func.lower(Conversation.title).contains(term, autoescape=True),
                              Conversation.id.in_(hit)))
    return [summary(c) for c in db.scalars(stmt.order_by(Conversation.updated_at.desc()))]

@router.get("/conversations/{conversation_id}")
def show(conv: Conversation = Depends(owned), db: Session = Depends(get_db)):
    return {**summary(conv), "messages": [
        {"role": m.role, "content": m.content, "sources": m.sources} for m in messages(db, conv.id)]}

@router.patch("/conversations/{conversation_id}")
def rename(body: Title, conv: Conversation = Depends(owned), db: Session = Depends(get_db)):
    conv.title = body.title.strip()
    db.commit()
    return summary(conv)

@router.delete("/conversations/{conversation_id}", status_code=204)
def remove(conv: Conversation = Depends(owned), db: Session = Depends(get_db)):
    db.execute(delete(Message).where(Message.conversation_id == conv.id))
    db.delete(conv)
    db.commit()
