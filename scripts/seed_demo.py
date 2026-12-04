"""Put clearly fake SAMPLE records in the local database so the dashboard has something to show.

Usage:  python scripts/seed_demo.py          add sample data
        python scripts/seed_demo.py --clear  delete ALL sightings and device status
"""
import os
import sqlite3
import sys
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
load_dotenv(ROOT / ".env")

from app.db import Database, utcnow  # noqa: E402

path = os.environ.get("DB_PATH") or "/data/memory.db"
db = Database(path)

if "--clear" in sys.argv:
    with sqlite3.connect(path) as conn:
        conn.execute("DELETE FROM sightings")
        conn.execute("DELETE FROM device_status")
    print("Cleared", path)
else:
    now = utcnow()
    samples = [  # (minutes ago, item, location)
        (1500, "keys", "next to the TV"),
        (190, "wallet", "on the bed"),
        (95, "keys", "on the sofa"),
        (40, "medicine", "on the kitchen counter"),
        (22, "glasses", "on the book shelf"),
        (6, "phone", "on the bed"),
        (5, "keys", "on the table"),
    ]
    for minutes, item, location in samples:
        db.save_sightings("glasses-1", [{"item": item, "location": location}], now - timedelta(minutes=minutes))
    db.heartbeat("glasses-1", 3870, now)
    print(f"Added {len(samples)} sample sightings to {path}")
