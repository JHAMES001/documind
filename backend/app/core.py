from datetime import datetime, timedelta, timezone
import hashlib, secrets
import jwt
from pwdlib import PasswordHash
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../.env", extra="ignore")
    database_url: str
    jwt_secret: str = Field(min_length=32)
    cookie_secure: bool = True
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    frontend_url: str = "http://localhost:5173"

settings = Settings()
hasher = PasswordHash.recommended()
DUMMY_HASH = hasher.hash("timing-equaliser")

def now():
    return datetime.now(timezone.utc)

def new_token():
    return secrets.token_urlsafe(48)

def digest(token: str):
    return hashlib.sha256(token.encode()).hexdigest()

def access_token(user_id: int, version: int):
    claims = {"sub": str(user_id), "ver": version, "exp": now() + timedelta(minutes=15)}
    return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")
