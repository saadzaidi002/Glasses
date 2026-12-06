"""SQLite storage. Only text is stored here, never images."""
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

MERGE_WINDOW = timedelta(minutes=15)

SCHEMA = """
CREATE TABLE IF NOT EXISTS sightings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id   TEXT    NOT NULL,
  item        TEXT    NOT NULL,
  location    TEXT    NOT NULL,
  note        TEXT,
  first_seen  TEXT    NOT NULL,
  last_seen   TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sightings_item_last ON sightings(item, last_seen DESC);
CREATE INDEX IF NOT EXISTS idx_sightings_last ON sightings(last_seen);
CREATE TABLE IF NOT EXISTS device_status (
  device_id      TEXT PRIMARY KEY,
  last_upload_at TEXT NOT NULL,
  battery_mv     INTEGER,
  usb_power      INTEGER
);
"""


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def to_iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def from_iso(text: str) -> datetime:
    return datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


class Database:
    def __init__(self, path: str):
        self.path = path
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.executescript(SCHEMA)
            columns = {row[1] for row in conn.execute("PRAGMA table_info(device_status)")}
            if "usb_power" not in columns:  # databases made before charging was reported
                conn.execute("ALTER TABLE device_status ADD COLUMN usb_power INTEGER")

    @contextmanager
    def _connect(self):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            with conn:  # commit, or roll back on error
                yield conn
        finally:
            conn.close()

    def heartbeat(self, device_id: str, battery_mv: int | None, now: datetime | None = None,
                  usb_power: bool | None = None):
        """usb_power: True while the glasses are plugged in (charging), None if they do not say."""
        usb = None if usb_power is None else int(usb_power)
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO device_status (device_id, last_upload_at, battery_mv, usb_power) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(device_id) DO UPDATE SET "
                "last_upload_at = excluded.last_upload_at, battery_mv = excluded.battery_mv, "
                "usb_power = excluded.usb_power",
                (device_id, to_iso(now or utcnow()), battery_mv, usb),
            )

    def save_sightings(self, device_id: str, objects: list[dict], now: datetime | None = None) -> int:
        """Insert or refresh each {"item", "location"}. Returns how many were saved or refreshed."""
        now = now or utcnow()
        stamp = to_iso(now)
        recent = to_iso(now - MERGE_WINDOW)
        # The same item in two places in one photo (two cups) is kept as two entries.
        unique = list(dict.fromkeys((o["item"], o["location"]) for o in objects))
        with self._connect() as conn:
            for item, location in unique:
                newest = conn.execute(
                    "SELECT id, location, last_seen FROM sightings WHERE device_id = ? AND item = ? "
                    "ORDER BY last_seen DESC, id DESC LIMIT 1",
                    (device_id, item),
                ).fetchone()
                if newest and newest["location"] == location and newest["last_seen"] >= recent:
                    conn.execute("UPDATE sightings SET last_seen = ? WHERE id = ?", (stamp, newest["id"]))
                else:
                    conn.execute(
                        "INSERT INTO sightings (device_id, item, location, first_seen, last_seen) "
                        "VALUES (?, ?, ?, ?, ?)",
                        (device_id, item, location, stamp, stamp),
                    )
        return len(unique)

    def recent_sightings(self, retention_hours: int, now: datetime | None = None) -> list[dict]:
        """All sightings inside the retention window, newest first."""
        cutoff = to_iso((now or utcnow()) - timedelta(hours=retention_hours))
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM sightings WHERE last_seen >= ? ORDER BY last_seen DESC, id DESC",
                (cutoff,),
            ).fetchall()
        return [dict(r) for r in rows]

    def latest_status(self) -> dict | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM device_status ORDER BY last_upload_at DESC LIMIT 1").fetchone()
        return dict(row) if row else None

    def cleanup(self, retention_hours: int, now: datetime | None = None) -> int:
        cutoff = to_iso((now or utcnow()) - timedelta(hours=retention_hours))
        with self._connect() as conn:
            conn.execute("PRAGMA secure_delete = ON")  # overwrite deleted text on disk
            return conn.execute("DELETE FROM sightings WHERE last_seen < ?", (cutoff,)).rowcount
