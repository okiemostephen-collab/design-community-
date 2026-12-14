from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_returns_service_status() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "service": "steve-connect-python",
        "status": "ok",
        "version": "0.1.0",
    }


def test_identity_endpoint_rejects_requests_without_existing_supabase_session() -> None:
    response = client.get("/v1/me")

    assert response.status_code == 401
    assert response.json()["detail"] == "A valid Steve Connect session is required."
