from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth import AuthenticatedUser, require_user
from app.config import get_settings

settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Secure Python services for Steve Connect. Existing web UI and Supabase workflows remain the system of record.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health", tags=["operations"])
async def health() -> dict[str, str]:
    return {"service": "steve-connect-python", "status": "ok", "version": "0.1.0"}


@app.get("/v1/me", tags=["identity"])
async def current_user(user: Annotated[AuthenticatedUser, Depends(require_user)]) -> dict[str, str | None]:
    return {"id": user.id, "email": user.email}
