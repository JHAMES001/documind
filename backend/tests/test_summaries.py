from app.main import app  # noqa: F401
from app import documents, rag, summaries
from test_documents import login, send, setup_function  # noqa: F401

def test_summary_is_cached_private_and_checks_pages(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    calls = []
    monkeypatch.setattr(rag, "chat", lambda m, retries=0: calls.append(1) or "Agile (Page 9)")
    a, b = login("a@example.com"), login("b@example.com")
    url = f"/api/documents/{send(a, 'm.txt', b'We used Agile.').json()['id']}/summary"
    for _ in range(2):
        assert a.post(url, json={"kind": "quick"}).json()["content"] == "Agile "
    assert len(calls) == 1
    assert b.post(url, json={"kind": "quick"}).status_code == 404

def test_long_documents_are_marked_partial(monkeypatch):
    monkeypatch.setattr(rag, "chat", lambda m, retries=0: "ok")
    section = type("S", (), {"page_number": 1, "title": None, "text": "x" * 100_000})()
    assert summaries.build("quick", [section]).startswith("> Partial summary")
