"""FastAPI application entrypoint for HeroBrine AI."""
import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from google.genai import errors as genai_errors
from fastapi.middleware.cors import CORSMiddleware

from app.ai.retry import BUSY_STATUS_CODES, AIBusyError
from app.api.ai import router as ai_router
from app.api.commitments import router as commitment_router
from app.api.internal_discord import router as internal_discord_router
from app.api.integrations import router as integrations_router
from app.api.notifications import router as notifications_router
from app.api.planner import router as planner_router
from app.api.profile import router as profile_router
from app.api.suggestions import router as suggestions_router
from app.auth.dependencies import get_current_user
from app.core.config import settings
from app.services import worker
from fastapi import Depends


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(worker.run_forever()) if settings.WORKER_ENABLED else None
    yield
    if task:
        task.cancel()


app = FastAPI(title="HeroBrine AI API", lifespan=lifespan)

# Allow frontend to access backend
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_AI_BUSY = JSONResponse(
    status_code=503,
    content={"detail": "The AI is busy right now. Please try again in a minute."},
)


@app.exception_handler(AIBusyError)
def ai_busy_handler(request: Request, exc: AIBusyError) -> JSONResponse:
    return _AI_BUSY


@app.exception_handler(genai_errors.APIError)
def gemini_error_handler(request: Request, exc: genai_errors.APIError) -> JSONResponse:
    if exc.code in BUSY_STATUS_CODES:
        return _AI_BUSY
    return JSONResponse(status_code=502, content={"detail": "The AI service returned an error."})


app.include_router(ai_router)
app.include_router(commitment_router)
app.include_router(internal_discord_router)
app.include_router(profile_router)
app.include_router(notifications_router)
app.include_router(integrations_router)
app.include_router(suggestions_router)
app.include_router(planner_router)


@app.get("/")
def root() -> dict[str, str]:
    return {"message": "Welcome to HeroBrine AI API"}
@app.get("/me")
def me(user=Depends(get_current_user)):
    return user
@app.get("/health", tags=["System"])
async def health():
    return {"status": "ok"}