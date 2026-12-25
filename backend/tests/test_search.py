from app.main import app  # noqa: F401
from app import documents, rag
from app.db import SessionLocal
from test_documents import login, send, setup_function  # noqa: F401

def test_exact_words_are_found(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    text = "general filler text. " * 700 + "Invoice INV-4821 was paid."
    doc = send(login("a@example.com"), "a.txt", text.encode()).json()["id"]
    with SessionLocal() as db:
        rows = rag.search(db, [doc], "When was invoice 4821 paid?")
    assert any("INV-4821" in chunk.text for chunk, _ in rows)
    assert len(rows) <= rag.TOP_K
