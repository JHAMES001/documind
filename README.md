# DocuMind

Upload PDF, DOCX and TXT files, ask questions with source citations, and generate summaries.

**Stack:** React, TypeScript, Tailwind, FastAPI, PostgreSQL with pgvector, local embeddings (bge-small), Groq.

## Run locally
1. Copy `.env.example` to `.env`; set `DB_PASSWORD` (letters and numbers, also in `DATABASE_URL`), `JWT_SECRET`, `GROQ_API_KEY`.
2. `docker compose up -d`
3. In `backend`: create a venv, `pip install -r requirements.txt`, `alembic upgrade head`, `fastapi dev app/main.py`
4. In `frontend`: `npm install`, `npm run dev`, then open http://localhost:5173

Tests: `python -m pytest` in `backend`.

## Production
`docker compose -f docker-compose.prod.yml up -d --build` serves the app on port 8080.
Put it behind HTTPS before exposing it to the internet.

## How data is handled
Files and extracted text stay on your server. Questions, recent chat messages and relevant excerpts are sent to Groq; summaries send larger parts of a document.

## Known limitations
No OCR; no password reset emails; long documents are only partly summarized; citations do not jump to the page; no regenerate button.

![Workspace](screenshots/workspace.png)

![Answer with citations](screenshots/answer.png)

![Summary](screenshots/summary.png)
