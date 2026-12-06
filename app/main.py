"""FastAPI app and routes."""
import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, Form, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from . import auth, views
from .battery import NO_BATTERY_BELOW_MV, mv_to_percent
from .config import Settings, load_settings
from .db import Database, from_iso, utcnow
from .normalize import matches
from .photos import PhotoMemory
from .vision import VisionClient, VisionError, rotate_jpeg

STATIC_DIR = Path(__file__).parent / "static"
CLEANUP_EVERY_SECONDS = 15 * 60
ONLINE_WITHIN = timedelta(minutes=3)
HISTORY_LIMIT = 20

log = logging.getLogger("uvicorn.error")


async def _cleanup_loop(db: Database, retention_hours: int):
    while True:
        await asyncio.sleep(CLEANUP_EVERY_SECONDS)
        try:
            db.cleanup(retention_hours)
        except Exception as error:  # keep the loop alive
            log.error("cleanup failed: %s", type(error).__name__)


async def _read_limited(request: Request, limit: int) -> bytes | None:
    """Read the body into memory. Returns None as soon as it is larger than `limit`."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > limit:
        return None
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            return None
    return bytes(body)


def _battery_header(value: str | None) -> int | None:
    try:
        mv = int(value)
    except (TypeError, ValueError):
        return None
    return mv if 0 <= mv <= 10_000 else None


def _usb_header(value: str | None) -> bool | None:
    """X-USB-Power: 1 while the glasses are plugged in, 0 on battery; anything else = not reported."""
    value = (value or "").strip()
    return {"1": True, "0": False}.get(value)


def build_vision(settings: Settings):
    if settings.vision_provider == "local":
        from .local_vision import LocalVisionClient

        return LocalVisionClient(
            settings.local_model_dir, settings.local_min_confidence, settings.image_rotate_degrees
        )
    return VisionClient(
        settings.anthropic_api_key, settings.anthropic_model, rotate_degrees=settings.image_rotate_degrees
    )


def create_app(settings: Settings | None = None, vision: VisionClient | None = None) -> FastAPI:
    settings = settings or load_settings()
    vision = vision or build_vision(settings)
    db = Database(settings.db_path)
    tz = ZoneInfo(settings.tz_display)
    photos = PhotoMemory(settings.keep_photos, settings.retention_hours)
    upload_limit = auth.RateLimiter(10)
    login_limit = auth.RateLimiter(5)

    @asynccontextmanager
    async def lifespan(_app):
        db.cleanup(settings.retention_hours)
        task = asyncio.create_task(_cleanup_loop(db, settings.retention_hours))
        if settings.vision_provider == "claude" and not (settings.anthropic_api_key and settings.anthropic_model):
            log.warning("ANTHROPIC_API_KEY / ANTHROPIC_MODEL not set: uploads will return 502")
        yield
        task.cancel()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.db = db
    app.state.photos = photos

    def remember(jpeg, objects, possible, failed=False):
        if not photos.limit:
            return
        try:
            photos.add(rotate_jpeg(jpeg, settings.image_rotate_degrees), objects, possible, failed)
        except VisionError:
            pass  # unreadable picture: nothing to show

    @app.get("/healthz")
    def healthz():
        return {"ok": True}

    @app.post("/upload")
    async def upload(request: Request):
        def fail(code: int, error: str):
            return JSONResponse({"ok": False, "error": error}, status_code=code)

        if not upload_limit.allow(auth.client_ip(request)):
            return fail(429, "too many requests")
        if not auth.same_secret(request.headers.get("x-device-key"), settings.device_key):
            return fail(401, "bad device key")
        jpeg = await _read_limited(request, settings.max_image_bytes)
        if jpeg is None:
            return fail(413, "image too large")
        if not jpeg.startswith(b"\xff\xd8\xff"):
            return fail(415, "not a JPEG")

        device_id = request.headers.get("x-device-id", "").strip()[:64] or "glasses-1"
        db.heartbeat(device_id, _battery_header(request.headers.get("x-battery-mv")),
                     usb_power=_usb_header(request.headers.get("x-usb-power")))
        try:
            if hasattr(vision, "analyze"):
                objects, possible = await vision.analyze(jpeg)
            else:
                objects, possible = await vision.describe(jpeg), []
            remember(jpeg, objects, possible)
        except VisionError as error:
            log.warning("vision step failed: %s", error)
            remember(jpeg, [], [], failed=True)
            return fail(502, "AI step failed")
        except Exception as error:  # never let a traceback carry request data
            log.error("vision step crashed: %s", type(error).__name__)
            return fail(502, "AI step failed")
        finally:
            del jpeg  # the image is dropped as soon as the AI call returns
        count = db.save_sightings(device_id, objects)
        log.info("upload ok: %d item(s)", count)
        return {"ok": True, "items": count}

    @app.post("/login")
    @app.post("/api/login")  # same thing; the Vercel front end forwards /api only
    def login(request: Request, password: str = Form("")):
        if not login_limit.allow(auth.client_ip(request)):
            return JSONResponse({"ok": False, "error": "Too many tries. Wait a minute."}, status_code=429)
        if not auth.same_secret(password, settings.app_password):
            return JSONResponse({"ok": False, "error": "Wrong password."}, status_code=401)
        response = JSONResponse({"ok": True})
        response.set_cookie(
            auth.COOKIE_NAME, auth.make_session_token(settings), max_age=auth.SESSION_SECONDS,
            secure=True, httponly=True, samesite="lax",
        )
        return response

    @app.post("/logout")
    @app.post("/api/logout")
    def logout():
        response = JSONResponse({"ok": True})
        response.delete_cookie(auth.COOKIE_NAME, secure=True, httponly=True, samesite="lax")
        return response

    api_auth = [Depends(auth.require_login)]

    @app.get("/api/search", dependencies=api_auth)
    def search(q: str = ""):
        now = utcnow()
        query = q.strip()[:60]
        rows = [r for r in db.recent_sightings(settings.retention_hours) if matches(r["item"], query)]
        return {
            "query": query,
            "latest": views.latest_sighting(rows[0], tz, now) if rows else None,
            "history": [views.sighting(r, tz, now) for r in rows[1:HISTORY_LIMIT + 1]],
        }

    @app.get("/api/items", dependencies=api_auth)
    def items():
        now = utcnow()
        newest: dict[str, dict] = {}
        for row in db.recent_sightings(settings.retention_hours):
            newest.setdefault(row["item"], row)
        return {"items": [views.latest_sighting(r, tz, now) for r in newest.values()]}

    @app.get("/api/status", dependencies=api_auth)
    def status():
        now = utcnow()
        row = db.latest_status()
        if row is None:
            return {"device_id": None, "last_upload_at": None, "last_upload_ago": None,
                    "battery_mv": None, "battery_percent": None, "charging": None, "online": False}
        mv = row["battery_mv"]
        if mv is not None and mv < NO_BATTERY_BELOW_MV:
            mv = None
        return {
            "device_id": row["device_id"],
            "last_upload_at": row["last_upload_at"],
            "last_upload_ago": views.ago(row["last_upload_at"], now),
            "battery_mv": mv,
            "battery_percent": mv_to_percent(mv),
            # None = the glasses do not report it (no USB sense wire); otherwise plugged in or not
            "charging": None if row.get("usb_power") is None else bool(row["usb_power"]),
            "online": now - from_iso(row["last_upload_at"]) < ONLINE_WITHIN,
        }

    @app.get("/api/photos", dependencies=api_auth)
    def photo_list():
        now = utcnow()
        return {"limit": photos.limit, "photos": [{
            "id": p["id"],
            "seen_at_local": views.local_time(p["taken_at"], tz),
            "day": views.local_day(p["taken_at"], tz, now),
            "ago": views.ago(p["taken_at"], now),
            "objects": p["objects"], "possible": p["possible"], "failed": p["failed"],
        } for p in photos.all(now)]}

    @app.get("/api/photos/{photo_id}.jpg", dependencies=api_auth)
    def photo(photo_id: str):
        found = photos.get(photo_id)
        if not found:
            return Response(status_code=404)
        return Response(found["jpeg"], media_type="image/jpeg", headers={"Cache-Control": "no-store"})

    @app.delete("/api/photos", dependencies=api_auth)
    def photo_clear():
        photos.clear()
        return {"ok": True}

    # The React app, built from frontend/ into app/static.
    def page():
        index = STATIC_DIR / "index.html"
        if not index.is_file():
            return PlainTextResponse("Frontend not built. Run: cd frontend; npm install; npm run build", 503)
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    @app.get("/")
    def home():
        return page()  # public introduction page; it contains no data

    @app.get("/app")
    def dashboard_page(request: Request):
        return page() if auth.is_logged_in(request) else RedirectResponse("/login", 303)

    @app.get("/login")
    def login_page(request: Request):
        return RedirectResponse("/app", 303) if auth.is_logged_in(request) else page()

    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets", check_dir=False), name="assets")
    return app
