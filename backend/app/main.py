import logging
from datetime import timedelta
import jwt
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from .core import DUMMY_HASH, access_token, digest, hasher, new_token, now, settings
from .db import Token, User, get_db

log = logging.getLogger("uvicorn.error")
hide = None if settings.cookie_secure else "/docs"
app = FastAPI(title="DocuMind API", docs_url=hide, redoc_url=None,
              openapi_url="/openapi.json" if hide else None)
limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.update({"X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
                             "Referrer-Policy": "no-referrer", "Cache-Control": "no-store"})
    return response

bearer = HTTPBearer(auto_error=False)
COOKIE, PATH = "refresh_token", "/api/auth"

class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

class Register(Credentials):
    name: str = Field(min_length=1, max_length=100)

class Email(BaseModel):
    email: EmailStr

class Reset(BaseModel):
    token: str
    password: str = Field(min_length=8, max_length=128)

class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=100)

class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str

class Session_(BaseModel):
    access_token: str
    user: UserOut

def issue(db: Session, user: User, kind: str, life: timedelta):
    raw = new_token()
    db.add(Token(user_id=user.id, kind=kind, digest=digest(raw), expires_at=now() + life))
    return raw

def start_session(db: Session, user: User, response: Response):
    raw = issue(db, user, "refresh", timedelta(days=14))
    db.commit()
    response.set_cookie(COOKIE, raw, max_age=14 * 86400, path=PATH, httponly=True,
                        secure=settings.cookie_secure, samesite="lax")
    return {"access_token": access_token(user.id, user.token_version),
            "user": UserOut.model_validate(user, from_attributes=True)}

def find(db: Session, raw: str, kind: str):
    return db.scalar(select(Token).where(
        Token.digest == digest(raw), Token.kind == kind, Token.expires_at > now()))

def consume(db: Session, token: Token):
    # Atomic: only one request can use a token.
    return db.execute(update(Token).where(Token.id == token.id, Token.used.is_(False))
                      .values(used=True)).rowcount == 1

def revoke_all(db: Session, user: User):
    user.token_version += 1
    db.execute(delete(Token).where(Token.user_id == user.id))

def current_user(auth: HTTPAuthorizationCredentials | None = Depends(bearer),
                 db: Session = Depends(get_db)):
    try:
        claims = jwt.decode(auth.credentials, settings.jwt_secret, algorithms=["HS256"])
        user = db.get(User, int(claims["sub"]))
        if user and user.token_version == claims["ver"]:
            return user
    except (AttributeError, KeyError, ValueError, jwt.InvalidTokenError):
        pass
    raise HTTPException(401, "Please sign in again.")

@app.post("/api/auth/register", status_code=201, response_model=Session_)
@limiter.limit("5/minute")
def register(request: Request, body: Register, response: Response, db: Session = Depends(get_db)):
    user = User(name=body.name.strip(), email=body.email.lower(),
                password_hash=hasher.hash(body.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "That email is already registered.")
    return start_session(db, user, response)

@app.post("/api/auth/login", response_model=Session_)
@limiter.limit("10/minute")
def login(request: Request, body: Credentials, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    ok = hasher.verify(body.password, user.password_hash if user else DUMMY_HASH)
    if not (user and ok):
        raise HTTPException(401, "Email or password is incorrect.")
    return start_session(db, user, response)

@app.post("/api/auth/refresh", response_model=Session_)
def refresh(response: Response, refresh_token: str = Cookie(""), db: Session = Depends(get_db)):
    token = find(db, refresh_token, "refresh")
    if not token:
        raise HTTPException(401, "Please sign in again.")
    user = db.get(User, token.user_id)
    if not consume(db, token):  # reuse of a rotated token: assume theft
        revoke_all(db, user)
        db.commit()
        raise HTTPException(401, "Please sign in again.")
    return start_session(db, user, response)

@app.post("/api/auth/logout", status_code=204)
def logout(response: Response, refresh_token: str = Cookie(""), db: Session = Depends(get_db)):
    db.execute(delete(Token).where(Token.digest == digest(refresh_token)))
    db.commit()
    response.delete_cookie(COOKIE, path=PATH)

@app.post("/api/auth/forgot-password", status_code=202)
@limiter.limit("3/minute")
def forgot(request: Request, body: Email, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user:
        raw = issue(db, user, "reset", timedelta(minutes=30))
        db.commit()
        if not settings.cookie_secure:  # development only; email sending comes in Phase 6
            log.warning("Reset link: %s/?reset=%s", settings.frontend_url, raw)
    return {"message": "If that account exists, a reset link has been created."}

@app.post("/api/auth/reset-password", status_code=204)
@limiter.limit("5/minute")
def reset(request: Request, body: Reset, db: Session = Depends(get_db)):
    token = find(db, body.token, "reset")
    if not token or not consume(db, token):
        raise HTTPException(400, "This reset link is invalid or has expired.")
    user = db.get(User, token.user_id)
    user.password_hash = hasher.hash(body.password)
    revoke_all(db, user)
    db.commit()

@app.get("/api/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user

@app.patch("/api/me", response_model=UserOut)
def rename(body: Profile, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.name = body.name.strip()
    db.commit()
    return user

from .documents import router as documents_router  # needs current_user above
app.include_router(documents_router)
from .ask import router as ask_router
app.include_router(ask_router)
from .summaries import router as summaries_router
app.include_router(summaries_router)
from .pages import router as pages_router
app.include_router(pages_router)
from .study import router as study_router
app.include_router(study_router)
