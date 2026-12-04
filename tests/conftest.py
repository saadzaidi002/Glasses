import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.vision import VisionError  # noqa: E402

JPEG = b"\xff\xd8\xff\xe0" + b"SECRET-IMAGE-BYTES" * 100


class FakeVision:
    def __init__(self):
        self.objects = [{"item": "keys", "location": "on the table"}]
        self.error = False
        self.calls = 0

    async def describe(self, jpeg):
        self.calls += 1
        if self.error:
            raise VisionError("mock failure")
        return list(self.objects)


@pytest.fixture
def settings(tmp_path):
    return Settings(
        anthropic_api_key="", anthropic_model="", device_key="test-device-key",
        app_password="test-password", session_secret="test-session-secret",
        db_path=str(tmp_path / "data" / "memory.db"), max_image_bytes=10_000,
    )


@pytest.fixture
def vision():
    return FakeVision()


@pytest.fixture
def app(settings, vision):
    return create_app(settings, vision)


@pytest.fixture
def client(app):
    # https so the Secure session cookie is sent back
    with TestClient(app, base_url="https://testserver") as test_client:
        yield test_client


@pytest.fixture
def upload(client):
    def send(body=JPEG, key="test-device-key", **headers):
        all_headers = {"Content-Type": "image/jpeg", "X-Battery-mV": "3870", **headers}
        if key is not None:
            all_headers["X-Device-Key"] = key
        return client.post("/upload", content=body, headers=all_headers)
    return send


@pytest.fixture
def logged_in(client):
    assert client.post("/login", data={"password": "test-password"}).status_code == 200
    return client
