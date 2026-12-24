import os
os.environ.update(DATABASE_URL="sqlite:///./test.db", JWT_SECRET="t" * 40, COOKIE_SECURE="false", GROQ_API_KEY="")

import pytest

@pytest.fixture(autouse=True)
def fake_embeddings(monkeypatch):
    from app import rag
    monkeypatch.setattr(rag, "embed", lambda texts: [[1.0] + [0.0] * 383 for _ in texts])
