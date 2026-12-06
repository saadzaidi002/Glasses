import tempfile
from datetime import timedelta
from pathlib import Path

from app.db import to_iso, utcnow
from conftest import JPEG


def rows(app):
    return app.state.db.recent_sightings(48)


def test_healthz_needs_no_auth(client):
    assert client.get("/healthz").json() == {"ok": True}


def test_wrong_or_missing_key(upload, vision):
    assert upload(key="wrong").status_code == 401
    assert upload(key=None).status_code == 401
    assert vision.calls == 0


def test_not_a_jpeg(upload):
    assert upload(body=b"hello, not an image").status_code == 415


def test_too_large(upload):
    assert upload(body=b"\xff\xd8\xff" + b"0" * 20_000).status_code == 413


def test_too_large_without_content_length(client):
    chunks = iter([b"\xff\xd8\xff"] + [b"0" * 4000] * 5)
    response = client.post("/upload", content=chunks, headers={"X-Device-Key": "test-device-key"})
    assert response.status_code == 413


def test_valid_upload_then_merge_then_new_location(app, upload, vision):
    assert upload().json() == {"ok": True, "items": 1}
    # Pretend the first sighting was 5 minutes ago, so the refresh is visible.
    earlier = to_iso(utcnow() - timedelta(minutes=5))
    with app.state.db._connect() as conn:
        conn.execute("UPDATE sightings SET first_seen = ?, last_seen = ?", (earlier, earlier))
    assert upload().status_code == 200
    [row] = rows(app)
    assert row["first_seen"] == earlier and row["last_seen"] > earlier

    vision.objects = [{"item": "keys", "location": "on the sofa"}]
    upload()
    assert len(rows(app)) == 2


def test_same_location_after_15_minutes_is_a_new_row(app):
    db, keys = app.state.db, [{"item": "keys", "location": "on the table"}]
    db.save_sightings("glasses-1", keys, utcnow() - timedelta(minutes=16))
    db.save_sightings("glasses-1", keys)
    assert len(rows(app)) == 2


def test_ai_failure_keeps_only_the_heartbeat(app, upload, vision):
    vision.error = True
    assert upload(**{"X-Device-Id": "glasses-7"}).status_code == 502
    assert rows(app) == []
    status = app.state.db.latest_status()
    assert status["device_id"] == "glasses-7" and status["battery_mv"] == 3870


def test_missing_or_bad_battery_header(app, client):
    headers = {"X-Device-Key": "test-device-key", "X-Battery-mV": "abc"}
    assert client.post("/upload", content=JPEG, headers=headers).status_code == 200
    assert app.state.db.latest_status()["battery_mv"] is None


def test_usb_power_header(app, client):
    def send(value):
        headers = {"X-Device-Key": "test-device-key", "X-Battery-mV": "4100"}
        if value is not None:
            headers["X-USB-Power"] = value
        assert client.post("/upload", content=JPEG, headers=headers).status_code == 200
        return app.state.db.latest_status()["usb_power"]
    assert send("1") == 1
    assert send("0") == 0
    assert send(None) is None
    assert send("yes") is None


def test_rate_limit(upload):
    assert [upload().status_code for _ in range(11)] == [200] * 10 + [429]


def test_image_is_never_written_to_disk(upload, settings, tmp_path, monkeypatch):
    work, temp = tmp_path / "work", tmp_path / "temp"
    work.mkdir()
    temp.mkdir()
    monkeypatch.chdir(work)
    monkeypatch.setattr(tempfile, "tempdir", str(temp))
    assert upload().status_code == 200
    assert list(work.iterdir()) == [] and list(temp.iterdir()) == []
    data = Path(settings.db_path).parent
    assert [p.name for p in data.iterdir()] == ["memory.db"]
    assert b"SECRET-IMAGE-BYTES" not in Path(settings.db_path).read_bytes()


def test_photos_are_off_by_default(logged_in, upload):
    upload()
    assert logged_in.get("/api/photos").json() == {"limit": 0, "photos": []}


def test_photos_kept_in_memory_behind_login(settings, vision):
    from dataclasses import replace

    from fastapi.testclient import TestClient

    from app.main import create_app

    app = create_app(replace(settings, keep_photos=2, image_rotate_degrees=0), vision)
    with TestClient(app, base_url="https://testserver") as client:
        headers = {"X-Device-Key": "test-device-key"}
        for _ in range(3):
            assert client.post("/upload", content=JPEG, headers=headers).status_code == 200
        assert client.get("/api/photos").status_code == 401
        assert client.post("/api/login", data={"password": "test-password"}).status_code == 200
        photos = client.get("/api/photos").json()["photos"]
        assert len(photos) == 2 and photos[0]["objects"][0]["item"] == "keys"
        image = client.get(f"/api/photos/{photos[0]['id']}.jpg")
        assert image.content == JPEG and image.headers["cache-control"] == "no-store"
        assert b"SECRET-IMAGE-BYTES" not in Path(settings.db_path).read_bytes()
        client.delete("/api/photos")
        assert client.get("/api/photos").json()["photos"] == []
        assert client.get(f"/api/photos/{photos[0]['id']}.jpg").status_code == 404
