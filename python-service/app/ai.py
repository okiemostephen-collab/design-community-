from typing import Annotated, Literal
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.auth import Member, require_member
from app.config import Settings, get_settings

router = APIRouter(prefix="/v1/ai", tags=["Steve AI"])

class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)

class ChatInput(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    history: list[Turn] = Field(default_factory=list, max_length=12)
    mode: Literal["general", "project", "writing", "coding", "planning"] = "general"

def mock_reply(message: str) -> str:
    q = message.lower()
    if any(word in q for word in ("plan", "project", "roadmap")):
        return ("Let's turn that into a clear plan. Start with: 1) define the outcome, "
                "2) list the deliverables, 3) split each deliverable into small tasks, "
                "4) assign an owner and due date, and 5) review progress weekly. "
                "Share the project goal and I can help draft the first task list. "
                "(Demo mode: this is a guided sample response, not live AI reasoning.)")
    if any(word in q for word in ("task", "todo", "deadline")):
        return ("A useful task should have one clear action, an owner, a priority and a due date. "
                "Break large tasks into steps that can be completed independently. "
                "(Demo mode: connect a live AI provider for open-ended reasoning.)")
    if any(word in q for word in ("write", "draft", "document", "email")):
        return ("I can help structure a draft. A good starting format is: purpose, key points, "
                "supporting details and a clear next action. Tell me the audience and tone. "
                "(Demo mode: sample guidance only.)")
    if any(word in q for word in ("code", "python", "javascript", "html", "css", "bug")):
        return ("For a coding issue, share the relevant code, the exact error and what you expected "
                "to happen. We can then isolate the cause and work through a fix. "
                "(Demo mode: live code analysis is not enabled yet.)")
    return ("Thanks for sharing that. I can help organize ideas, plan projects, structure tasks, "
            "draft content and explain technical concepts. Tell me the outcome you want and "
            "we'll break it into manageable steps. (Demo mode: responses use guided examples.)")

@router.get("/status")
async def status(
    member: Annotated[Member, Depends(require_member)],
    settings: Annotated[Settings, Depends(get_settings)],
):
    return {"available": True, "mode": "live" if settings.ai_api_key else "mock", "model": settings.ai_model if settings.ai_api_key else "guided-demo"}

@router.post("/chat")
async def chat(
    payload: ChatInput,
    member: Annotated[Member, Depends(require_member)],
    settings: Annotated[Settings, Depends(get_settings)],
):
    if not settings.ai_api_key:
        return {"reply": mock_reply(payload.message), "mode": "mock"}
    messages = [{"role": "system", "content": (
        "You are Steve AI inside Steve Connect. Help members plan projects, organize tasks, "
        "write documents and solve coding problems. Be practical and clear. Never claim to "
        "have accessed private project, profile, file or message data unless it is included "
        "in the request. Respect account privacy."
    )}]
    messages.extend([turn.model_dump() for turn in payload.history[-12:]])
    messages.append({"role": "user", "content": payload.message})
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(45, connect=10)) as client:
            response = await client.post(
                settings.ai_base_url.rstrip("/") + "/chat/completions",
                headers={"Authorization": "Bearer " + settings.ai_api_key},
                json={"model": settings.ai_model, "messages": messages, "temperature": 0.4, "max_tokens": 900},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Steve AI could not reach its model provider.") from exc
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="The AI provider rejected the request. Check its Render settings.")
    try:
        reply = response.json()["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise HTTPException(status_code=502, detail="The AI provider returned an unexpected response.") from exc
    if not isinstance(reply, str) or not reply.strip():
        raise HTTPException(status_code=502, detail="Steve AI received an empty response.")
    return {"reply": reply.strip(), "mode": "live"}
