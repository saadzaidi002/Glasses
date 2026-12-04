"""The last few photos, held in memory only so a caregiver can check what the camera sees.

Off unless KEEP_PHOTOS is set. Nothing here touches the disk: a restart empties it.
This is a deliberate change from the original "never keep images" rule, made at the owner's request.
"""
import secrets
from collections import deque
from datetime import datetime, timedelta

from .db import to_iso, utcnow


class PhotoMemory:
    def __init__(self, limit: int, retention_hours: int):
        self.limit = limit
        self._retention = timedelta(hours=retention_hours)
        self._photos: deque = deque(maxlen=limit)

    def add(self, jpeg: bytes, objects: list, possible: list, failed: bool, now: datetime | None = None):
        if not self.limit:
            return
        self._photos.appendleft({
            "id": secrets.token_urlsafe(9), "taken_at": to_iso(now or utcnow()), "jpeg": jpeg,
            "objects": objects, "possible": possible, "failed": failed,
        })

    def all(self, now: datetime | None = None) -> list[dict]:
        """Newest first, without anything older than the retention window."""
        cutoff = to_iso((now or utcnow()) - self._retention)
        while self._photos and self._photos[-1]["taken_at"] < cutoff:
            self._photos.pop()
        return list(self._photos)

    def get(self, photo_id: str) -> dict | None:
        return next((p for p in self.all() if p["id"] == photo_id), None)

    def clear(self):
        self._photos.clear()
