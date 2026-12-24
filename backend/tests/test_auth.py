import os
os.environ.update(DATABASE_URL="sqlite:///./test.db", JWT_SECRET="t" * 40, COOKIE_SECURE="false")
from fastapi.testclient import TestClient
from app.db import Base, engine
from app.main import app, limiter

limiter.enabled = False
CREDS = {"email": "a@example.com", "password": "password123"}

def setup_function():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)

def signup(client):
    return client.post("/api/auth/register", json={"name": "Ana", **CREDS})

def bearer(r):
    return {"Authorization": f"Bearer {r.json()['access_token']}"}

def test_register_login_me():
    c = TestClient(app)
    assert signup(c).status_code == 201
    assert signup(c).status_code == 409
    assert c.post("/api/auth/login", json={**CREDS, "password": "wrong-pass"}).status_code == 401
    r = c.post("/api/auth/login", json=CREDS)
    assert c.get("/api/me", headers=bearer(r)).json()["email"] == CREDS["email"]
    assert c.get("/api/me").status_code == 401

def test_reused_refresh_token_revokes_everything():
    c = TestClient(app)
    signup(c)
    old = c.cookies["refresh_token"]
    new = c.post("/api/auth/refresh")
    assert new.status_code == 200
    thief = TestClient(app, cookies={"refresh_token": old})
    assert thief.post("/api/auth/refresh").status_code == 401
    assert c.post("/api/auth/refresh").status_code == 401
    assert c.get("/api/me", headers=bearer(new)).status_code == 401

def test_password_reset(caplog):
    c = TestClient(app)
    signup(c)
    c.post("/api/auth/forgot-password", json={"email": CREDS["email"]})
    token = caplog.text.split("?reset=")[1].split()[0]
    body = {"token": token, "password": "brand-new-pass"}
    assert c.post("/api/auth/reset-password", json=body).status_code == 204
    assert c.post("/api/auth/reset-password", json=body).status_code == 400
    assert c.post("/api/auth/login", json=CREDS).status_code == 401
