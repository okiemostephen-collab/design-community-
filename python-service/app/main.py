from typing import Annotated
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.ai import router as ai_router
from app.auth import Member, require_member
from app.config import get_settings

settings = get_settings()
app = FastAPI(title="Steve Connect Python API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(ai_router)

@app.get("/health")
async def health():
    return {"service": "steve-connect-python", "status": "ok"}

@app.get("/v1/me")
async def current_member(member: Annotated[Member, Depends(require_member)]):
    return {"id": member.id, "email": member.email}
