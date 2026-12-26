import json
from app.main import app  # noqa: F401
from app import documents, rag
from test_documents import login, send, setup_function  # noqa: F401

def test_answer_streams_then_is_saved(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    monkeypatch.setattr(rag, "chat_stream", lambda m: iter(["Agile ", "[1]. [9]"]))
    a, b = login("a@example.com"), login("b@example.com")
    body = {"question": "What method?", "document_ids": [send(a, "m.txt", b"We used Agile.").json()["id"]]}
    events = [json.loads(line) for line in a.post("/api/ask/stream", json=body).text.splitlines()]
    assert [e["delta"] for e in events[:2]] == ["Agile ", "[1]. [9]"]
    done = events[-1]["done"]
    assert "[9]" not in done["answer"] and done["sources"][0]["number"] == 1
    saved = a.get(f"/api/conversations/{done['conversation_id']}").json()["messages"]
    assert len(saved) == 2
    assert b.post("/api/ask/stream", json=body).status_code == 404
