from datetime import timedelta

from app.db import Database, utcnow


def test_cleanup_removes_only_old_rows(tmp_path):
    db = Database(str(tmp_path / "memory.db"))
    now = utcnow()
    for hours, item in ((50, "old"), (49, "older"), (47, "kept"), (0, "new")):
        db.save_sightings("d", [{"item": item, "location": "here"}], now - timedelta(hours=hours))
    assert db.cleanup(48, now) == 2
    assert {r["item"] for r in db.recent_sightings(1000, now)} == {"kept", "new"}


def test_cleanup_runs_on_startup(settings, vision):
    from fastapi.testclient import TestClient

    from app.main import create_app

    app = create_app(settings, vision)
    app.state.db.save_sightings("d", [{"item": "x", "location": "y"}], utcnow() - timedelta(hours=60))
    with TestClient(app):
        assert app.state.db.recent_sightings(1000) == []
