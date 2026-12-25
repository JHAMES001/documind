from app.main import app  # noqa: F401
from app import documents, rag
from test_documents import login, send, setup_function  # noqa: F401

def test_history_is_saved_searchable_and_private(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    seen = []
    monkeypatch.setattr(rag, "chat", lambda m: seen.append(len(m)) or "Agile [1].")
    a, b = login("a@example.com"), login("b@example.com")
    body = {"question": "What method?", "document_ids": [send(a, "m.txt", b"We used Agile.").json()["id"]]}
    cid = a.post("/api/ask", json=body).json()["conversation_id"]
    a.post("/api/ask", json={**body, "conversation_id": cid})
    assert seen == [2, 4]  # the follow-up includes history
    url = f"/api/conversations/{cid}"
    again = {**body, "conversation_id": cid, "regenerate": True}
    assert a.post("/api/ask", json=again).status_code == 200
    assert seen[-1] == 4
    assert len(a.get(url).json()["messages"]) == 4
    assert a.get("/api/conversations?q=agile").json()[0]["title"] == "What method?"
    assert a.get("/api/conversations?q=%25").json() == []
    assert b.get(url).status_code == 404
    assert b.delete(url).status_code == 404
    assert a.patch(url, json={"title": "Method"}).json()["title"] == "Method"
    assert a.delete(url).status_code == 204
    assert a.get("/api/conversations").json() == []
