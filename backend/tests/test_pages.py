import pymupdf
from app.main import app  # noqa: F401
from app import documents
from test_documents import login, send, setup_function  # noqa: F401

def test_page_images_are_highlighted_and_private(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    a, b = login("a@example.com"), login("b@example.com")
    pdf = pymupdf.open()
    pdf.new_page().insert_text((72, 72), "We used the Agile method")
    url = f"/api/documents/{send(a, 'a.pdf', pdf.tobytes()).json()['id']}/pages/"
    plain = a.post(url + "1", json={})
    marked = a.post(url + "1", json={"mark": "Agile method"})
    assert plain.content.startswith(b"\x89PNG") and marked.content != plain.content
    assert a.post(url + "2", json={}).status_code == 404
    assert b.post(url + "1", json={}).status_code == 404
