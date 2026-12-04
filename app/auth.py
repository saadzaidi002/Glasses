"""Device key check, dashboard session cookie, and a small rate limiter."""
import hashlib
import hmac
import os
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request
from itsdangerous import BadSignature, TimestampSigner

COOKIE_NAME = "session"
SESSION_SECONDS = 7 * 24 * 3600


def same_secret(given: str | None, expected: str) -> bool:
    if not given or not expected:
        return False
    return hmac.compare_digest(given.encode("utf-8"), expected.encode("utf-8"))


def _signer(settings) -> TimestampSigner:
    # The password is part of the key, so changing it logs everyone out.
    key = hmac.new(settings.session_secret.encode(), settings.app_password.encode(), hashlib.sha256).hexdigest()
    return TimestampSigner(key)


def make_session_token(settings) -> str:
    return _signer(settings).sign(b"ok").decode("ascii")


def is_logged_in(request: Request) -> bool:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return False
    try:
        _signer(request.app.state.settings).unsign(token, max_age=SESSION_SECONDS)
    except BadSignature:
        return False
    return True


def require_login(request: Request):
    if not is_logged_in(request):
        raise HTTPException(status_code=401, detail="login required")


def client_ip(request: Request) -> str:
    # On Fly.io the real address is in a header set by the Fly proxy.
    if os.environ.get("FLY_APP_NAME"):
        forwarded = request.headers.get("fly-client-ip")
        if forwarded:
            return forwarded
    # On Hugging Face the proxy appends the real address to X-Forwarded-For.
    if os.environ.get("SPACE_ID"):
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


class RateLimiter:
    """Allow `limit` requests per `window` seconds for each key (kept in memory)."""

    def __init__(self, limit: int, window: float = 60.0):
        self.limit, self.window = limit, window
        self._hits: dict[str, deque] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        if len(self._hits) > 10_000:
            self._hits = defaultdict(deque, {
                k: v for k, v in self._hits.items() if v and now - v[-1] < self.window
            })
        hits = self._hits[key]
        while hits and now - hits[0] >= self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            return False
        hits.append(now)
        return True
