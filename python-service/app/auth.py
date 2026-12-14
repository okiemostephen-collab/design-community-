from dataclasses import dataclass
from typing import Annotated
import httpx
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.config import Settings, get_settings

bearer = HTTPBearer(auto_error=False)

@dataclass(frozen=True)
class Member:
    id: str
    email: str | None = None

async def require_member(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Member:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Sign in to Steve Connect to use Steve AI.")
    if not settings.supabase_url or not settings.supabase_publishable_key:
        raise HTTPException(status_code=503, detail="Supabase authentication is not configured on the Python service.")
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                settings.supabase_url.rstrip("/") + "/auth/v1/user",
                headers={"apikey": settings.supabase_publishable_key, "Authorization": "Bearer " + credentials.credentials},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Could not verify your Steve Connect session.") from exc
    if response.status_code != 200:
        raise HTTPException(status_code=401, detail="Your session has expired. Sign in again.")
    data = response.json()
    if not data.get("id"):
        raise HTTPException(status_code=401, detail="The authentication service returned an invalid member.")
    return Member(id=data["id"], email=data.get("email"))
