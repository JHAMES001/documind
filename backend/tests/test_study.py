import json
from app.main import app  # noqa: F401
from app import documents, rag
from test_documents import login, send, setup_function  # noqa: F401

def test_quiz_keeps_only_grounded_questions(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    item = {"question": "Method?", "options": ["Agile", "B", "C", "D"], "answer": 0, "quote": "We used Agile."}
    reply = json.dumps([item, {**item, "quote": "Something invented here."}])
    monkeypatch.setattr(rag, "chat", lambda m, retries=0: reply)
    a, b = login("a@example.com"), login("b@example.com")
    url = f"/api/documents/{send(a, 'm.txt', b'We used\nAgile.').json()['id']}/quiz"
    result = a.post(url, json={}).json()
    assert len(result) == 1 and result[0]["options"][result[0]["answer"]] == "Agile"
    assert result[0]["source"]["excerpt"] == "We used\nAgile."
    assert b.post(url, json={}).status_code == 404
