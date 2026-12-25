from app.main import app  # noqa: F401  (load the app before its routers)
from app import documents, rag
from test_documents import login, send, setup_function  # noqa: F401

def test_split_overlaps():
    parts = list(rag.split("word " * 600))
    assert len(parts) > 2 and all(len(p) <= rag.CHUNK_SIZE for p in parts)

def test_citations_and_isolation(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    monkeypatch.setattr(rag, "chat", lambda messages: "Agile was used [1]. Invented [9].")
    a, b = login("a@example.com"), login("b@example.com")
    doc = send(a, "m.txt", b"We used Agile.").json()["id"]
    body = {"question": "What method?", "document_ids": [doc]}
    result = a.post("/api/ask", json=body).json()
    assert "[9]" not in result["answer"]
    assert [s["document"] for s in result["sources"]] == ["m.txt"]
    assert result["sources"][0]["document_id"] == doc
    assert b.post("/api/ask", json=body).status_code == 404
