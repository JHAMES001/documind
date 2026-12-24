import io
import docx, pymupdf
from fastapi.testclient import TestClient
from app import documents
from app.db import Base, engine
from app.main import app, limiter

limiter.enabled = False

def setup_function():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)

def login(email):
    c = TestClient(app)
    r = c.post("/api/auth/register", json={"name": "A", "email": email, "password": "password123"})
    c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return c

def send(c, name, data):
    return c.post("/api/documents", files={"file": (name, data)})

def test_extraction_and_isolation(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    a, b = login("a@example.com"), login("b@example.com")
    pdf = pymupdf.open()
    for n in (1, 2):
        pdf.new_page().insert_text((72, 72), f"Page {n} text")
    word, buf = docx.Document(), io.BytesIO()
    word.add_heading("Method", 1)
    word.add_paragraph("We used Agile.")
    word.save(buf)
    ids = [send(a, n, d).json()["id"] for n, d in
           [("a.pdf", pdf.tobytes()), ("b.docx", buf.getvalue()), ("c.txt", b"hello")]]
    assert [d["status"] for d in a.get("/api/documents").json()] == ["ready"] * 3
    assert a.get(f"/api/documents/{ids[0]}/sections").json()[1]["page_number"] == 2
    assert a.get(f"/api/documents/{ids[1]}/sections").json()[0]["title"] == "Method"
    assert b.get("/api/documents").json() == []
    for path in ("sections", "file"):
        assert b.get(f"/api/documents/{ids[0]}/{path}").status_code == 404
    assert b.delete(f"/api/documents/{ids[0]}").status_code == 404
    assert a.delete(f"/api/documents/{ids[0]}").status_code == 204

def test_rejects_bad_files(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "STORAGE", tmp_path)
    a = login("a@example.com")
    assert send(a, "x.exe", b"MZ").status_code == 415
    assert send(a, "x.pdf", b"not a pdf").status_code == 415
    assert send(a, "x.txt", b"same").status_code == 201
    assert send(a, "y.txt", b"same").status_code == 409
    send(a, "bad.pdf", b"%PDF-broken")
    assert a.get("/api/documents").json()[-1]["status"] == "failed"
