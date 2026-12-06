from datetime import timedelta

from app.battery import mv_to_percent
from app.db import utcnow
from app.normalize import matches, normalize_name


def seed(app, minutes_ago, item, location):
    when = utcnow() - timedelta(minutes=minutes_ago)
    app.state.db.save_sightings("glasses-1", [{"item": item, "location": location}], when)


def test_api_requires_login(client):
    for url in ("/api/search?q=keys", "/api/items", "/api/status"):
        assert client.get(url).status_code == 401
    assert client.get("/app", follow_redirects=False).headers["location"] == "/login"


def test_forged_cookie_rejected(client):
    client.cookies.set("session", "ok.forged.signature")
    assert client.get("/api/items").status_code == 401


def test_login_logout_and_cookie_flags(client):
    assert client.post("/login", data={"password": "nope"}).status_code == 401
    response = client.post("/login", data={"password": "test-password"})
    cookie = response.headers["set-cookie"].lower()
    assert "secure" in cookie and "httponly" in cookie and "samesite=lax" in cookie
    assert client.get("/api/items").status_code == 200
    client.post("/logout")
    assert client.get("/api/items").status_code == 401


def test_login_rate_limit(client):
    codes = [client.post("/login", data={"password": "no"}).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]


def test_search_newest_first_with_synonyms(app, logged_in):
    seed(app, 120, "keys", "on the sofa")
    seed(app, 5, "keys", "on the table")
    seed(app, 1, "wallet", "on the bed")
    for query in ("keys", "KEY", "car keys", "key bunch", "ke"):
        data = logged_in.get("/api/search", params={"q": query}).json()
        assert data["latest"]["location"] == "on the table", query
        assert data["latest"]["ago"] == "5 minutes ago"
        assert data["latest"]["sentence"].startswith("Keys on table at ")
        assert [h["location"] for h in data["history"]] == ["on the sofa"]


def test_search_nothing_found(app, logged_in):
    seed(app, 5, "keys", "on the table")
    for query in ("umbrella", ""):
        data = logged_in.get("/api/search", params={"q": query}).json()
        assert data == {"query": query, "latest": None, "history": []}


def test_history_limit_and_expired_rows_hidden(app, logged_in):
    for n in range(30):
        seed(app, n * 20, "phone", f"place {n}")
    seed(app, 49 * 60, "watch", "on the bed")
    assert len(logged_in.get("/api/search?q=mobile").json()["history"]) == 20
    assert [i["item"] for i in logged_in.get("/api/items").json()["items"]] == ["phone"]


def test_status(app, logged_in):
    assert logged_in.get("/api/status").json()["online"] is False
    app.state.db.heartbeat("glasses-1", 3870, utcnow() - timedelta(minutes=2))
    data = logged_in.get("/api/status").json()
    assert data["online"] and data["last_upload_ago"] == "2 minutes ago"
    assert data["battery_percent"] == mv_to_percent(3870)
    app.state.db.heartbeat("glasses-1", 100, utcnow() - timedelta(minutes=4))
    data = logged_in.get("/api/status").json()
    assert not data["online"] and data["battery_percent"] is None
    assert data["charging"] is None
    app.state.db.heartbeat("glasses-1", 4050, utcnow(), usb_power=True)
    assert logged_in.get("/api/status").json()["charging"] is True
    app.state.db.heartbeat("glasses-1", 4050, utcnow(), usb_power=False)
    assert logged_in.get("/api/status").json()["charging"] is False


def test_old_database_gets_the_usb_column(tmp_path):
    import sqlite3
    from app.db import Database
    path = tmp_path / "old.sqlite3"
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE device_status (device_id TEXT PRIMARY KEY, last_upload_at TEXT NOT NULL, battery_mv INTEGER)")
    db = Database(str(path))
    db.heartbeat("glasses-1", 3900, usb_power=True)
    assert db.latest_status()["usb_power"] == 1


def test_normalize():
    assert normalize_name("  Car  Keys ") == "keys"
    assert normalize_name("Smartphone") == "phone"
    assert normalize_name("spectacles") == "glasses"
    assert normalize_name("pills") == "medicine"
    assert normalize_name("books") == "book"
    assert normalize_name("a Remote") == "remote control"
    assert matches("water bottle", "bottle")
    assert not matches("cup", "keys")


def test_battery_curve():
    assert [mv_to_percent(v) for v in (4300, 4200, 3850, 3300, 3000)] == [100, 100, 58, 0, 0]
    assert mv_to_percent(599) is None and mv_to_percent(None) is None
