"""Settings read from environment variables only."""
import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    anthropic_api_key: str
    anthropic_model: str
    device_key: str
    app_password: str
    session_secret: str
    db_path: str = "/data/memory.db"
    retention_hours: int = 48
    max_image_bytes: int = 2_000_000
    tz_display: str = "Asia/Karachi"
    image_rotate_degrees: int = 90
    vision_provider: str = "claude"        # "claude" or "local"
    local_model_dir: str = "models/detector"
    local_min_confidence: float = 0.18
    keep_photos: int = 0                  # last N photos held in memory; 0 = none


def load_settings(env=None) -> Settings:
    env = os.environ if env is None else env
    # Without these the app would be unprotected, so refuse to start.
    missing = [n for n in ("DEVICE_KEY", "APP_PASSWORD", "SESSION_SECRET") if not env.get(n)]
    if missing:
        raise RuntimeError("Missing environment variables: " + ", ".join(missing))
    rotate = int(env.get("IMAGE_ROTATE_DEGREES") or 90)
    if rotate not in (0, 90, 180, 270):
        raise RuntimeError("IMAGE_ROTATE_DEGREES must be 0, 90, 180 or 270")
    provider = (env.get("VISION_PROVIDER") or "claude").strip().lower()
    if provider not in ("claude", "local"):
        raise RuntimeError("VISION_PROVIDER must be claude or local")
    return Settings(
        vision_provider=provider,
        local_model_dir=env.get("LOCAL_MODEL_DIR") or "models/detector",
        local_min_confidence=float(env.get("LOCAL_MIN_CONFIDENCE") or 0.18),
        keep_photos=max(0, min(100, int(env.get("KEEP_PHOTOS") or 0))),
        image_rotate_degrees=rotate,
        # The AI settings may be empty: the dashboard still runs, uploads return 502.
        anthropic_api_key=env.get("ANTHROPIC_API_KEY", ""),
        anthropic_model=env.get("ANTHROPIC_MODEL", ""),
        device_key=env["DEVICE_KEY"],
        app_password=env["APP_PASSWORD"],
        session_secret=env["SESSION_SECRET"],
        db_path=env.get("DB_PATH") or "/data/memory.db",
        retention_hours=int(env.get("RETENTION_HOURS") or 48),
        max_image_bytes=int(env.get("MAX_IMAGE_BYTES") or 2_000_000),
        tz_display=env.get("TZ_DISPLAY") or "Asia/Karachi",
    )
