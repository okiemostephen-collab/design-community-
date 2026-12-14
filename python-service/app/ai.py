from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import AuthenticatedUser, require_user
from app.config import Settings, get_settings

router = APIRouter(prefix="/v1/ai", tags=["Steve AI"])


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=12)
    mode: Literal["general", "project", "writing", "coding", "planning"] = "general"


class ChatResponse(BaseModel):
    reply: str
    model: str


SYSTEM_PROMPT = """You are Steve AI, the practical and respectful assistant inside Steve Connect.
Help members plan projects, organize tasks, understand concepts, write and improve documents,
and solve coding problems. Be clear, structured and action-oriented. Ask for missing context
when needed. Never claim to have accessed a project, message, profile, or file unless that
information was explicitly provided in this request. Respect privacy and never request passwords,
authentication tokens, or secret keys."""


@router.get("/status")
async def ai_status(
    user: Annotated[AuthenticatedUser, Depends(require_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, str | bool]:
    return {"available": bool(settings.ai_api_key), "model": settings.ai_model, "service": "Steve AI"}


@router.post("/chat", response_model=ChatResponse)
async def chat(
    payload: ChatRequest,
    user: Annotated[AuthenticatedUser, Depends(require_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ChatResponse:
    if not settings.ai_api_key:
        raise HTTPException(status_code=503, detail="Steve AI is not configured yet. Add the AI provider key in Render environment settings.")
    messages = [{"role": "system", "content": SYSTEM_PROMPT + f"\nCurrent member ID: {user.id}. Mode: {payload.mode}."}]
    messages.extend([item.model_dump() for item in payload.history[-12:]])
    messages.append({"role": "user", "content": payload.message})
    endpoint = settings.ai_base_url.rstrip("/") + "/chat/completions"
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(45.0, connect=10.0)) as client:
            response = await client.post(
                endpoint,
                headers={"Authorization": f"Bearer {settings.ai_api_key}", "Content-Type": "application/json"},
                json={"model": settings.ai_model, "messages": messages, "temperature": 0.4, "max_tokens": 900},
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Steve AI took too long to respond. Please try again.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Steve AI could not reach its model provider.") from exc
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="The AI provider rejected the request. Check the provider settings in Render.")
    data = response.json()
    try:
        reply = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise HTTPException(status_code=502, detail="The AI provider returned an unexpected response.") from exc
    if not isinstance(reply, str) or not reply.strip():
        raise HTTPException(status_code=502, detail="Steve AI received an empty response.")
    return ChatResponse(reply=reply.strip(), model=settings.ai_model)
