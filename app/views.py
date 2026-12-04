"""Turn database rows into the text the dashboard shows."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from .db import from_iso


def local_time(iso: str, tz: ZoneInfo) -> str:
    return from_iso(iso).astimezone(tz).strftime("%I:%M %p").lstrip("0")


def local_day(iso: str, tz: ZoneInfo, now: datetime) -> str:
    day = from_iso(iso).astimezone(tz).date()
    today = now.astimezone(tz).date()
    if day == today:
        return "Today"
    if day == today - timedelta(days=1):
        return "Yesterday"
    return f"{day.day} {day.strftime('%b')}"


def ago(iso: str, now: datetime) -> str:
    seconds = max(0, int((now - from_iso(iso)).total_seconds()))
    if seconds < 60:
        return "just now"
    for size, unit in ((86400, "day"), (3600, "hour"), (60, "minute")):
        if seconds >= size:
            count = seconds // size
            return f"{count} {unit}{'' if count == 1 else 's'} ago"


def sighting(row: dict, tz: ZoneInfo, now: datetime) -> dict:
    return {
        "item": row["item"],
        "location": row["location"],
        "seen_at": row["last_seen"],
        "seen_at_local": local_time(row["last_seen"], tz),
        "day": local_day(row["last_seen"], tz, now),
    }


def latest_sighting(row: dict, tz: ZoneInfo, now: datetime) -> dict:
    result = sighting(row, tz, now)
    name = row["item"][:1].upper() + row["item"][1:]
    place = row["location"].replace(" the ", " ", 1)
    sentence = f"{name} {place} at {result['seen_at_local']}"
    if result["day"] == "Yesterday":
        sentence += " yesterday"
    elif result["day"] != "Today":
        sentence += f" on {result['day']}"
    result.update(ago=ago(row["last_seen"], now), sentence=sentence)
    return result
