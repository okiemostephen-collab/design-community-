from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.ai import router as ai_router
from app.auth import AuthenticatedUser, require_user
from app.config import get_settings

settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Secure Python and Steve AI services for Steve Connect. Supabase remains the identity and data system of record.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(ai_router)


@app.get("/health", tags=["operations"])
async def health() -> dict[str, str]:
    return {"service": "steve-connect-python", "status": "ok", "version": "1.0.0"}


@app.get("/v1/me", tags=["identity"])
async def current_user(user: Annotated[AuthenticatedUser, Depends(require_user)]) -> dict[str, str | None]:
    return {"id": user.id, "email": user.email}
