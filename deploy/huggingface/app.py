"""Hugging Face ZeroGPU (Gradio SDK) entry point.

A free account can only run a server inside a Gradio Space, so Gradio is launched and the
dashboard's FastAPI routes are put in front of Gradio's own. The model runs on the CPU, so no
daily GPU quota is used.
"""
import io
import os
import sys
import threading
import time
from pathlib import Path

import spaces  # must be imported before torch
import gradio as gr
from PIL import Image

ROOT = Path(__file__).resolve().parent
os.environ.setdefault("VISION_PROVIDER", "local")
os.environ.setdefault("DB_PATH", "/tmp/memory-glasses/memory.db")
os.environ.setdefault("LOCAL_MODEL_DIR", str(ROOT / "models" / "detector"))
os.environ.setdefault("KEEP_PHOTOS", "20")  # in memory only

from app.config import load_settings  # noqa: E402

REQUIRED = ("DEVICE_KEY", "APP_PASSWORD", "SESSION_SECRET")


@spaces.GPU
def _unused_gpu_function():
    """ZeroGPU refuses to start without one. It is never called."""


if not (Path(os.environ["LOCAL_MODEL_DIR"]) / "config.json").is_file():
    sys.path.insert(0, str(ROOT / "scripts"))
    import setup_local_model  # noqa: F401  (downloads the model)

from app.local_vision import LocalVisionClient  # noqa: E402

model = LocalVisionClient(os.environ["LOCAL_MODEL_DIR"], float(os.environ.get("LOCAL_MIN_CONFIDENCE") or 0.18),
                          int(os.environ.get("IMAGE_ROTATE_DEGREES") or 90))

# Self-test with a blank picture, so the log shows that the model really runs and how fast.
_blank = io.BytesIO()
Image.new("RGB", (640, 480), "gray").save(_blank, "JPEG")
_started = time.time()
model.detect(_blank.getvalue())
print(f"SELFTEST model ok in {time.time() - _started:.1f}s", flush=True)

# Second self-test on a public sample photo (two remote controls on a sofa) to check the boxes.
try:
    import urllib.request

    with urllib.request.urlopen("http://images.cocodataset.org/val2017/000000039769.jpg", timeout=20) as reply:
        _sample = reply.read()
    _rotate, model.rotate_degrees = model.rotate_degrees, 0
    _started = time.time()
    _found, _maybe = model.detect(_sample)
    model.rotate_degrees = _rotate
    print(f"SELFTEST sample {time.time() - _started:.1f}s found={[(o['item'], o['location'], o['score'], o['box']) for o in _found]}"
          f" maybe={[(o['item'], o['score']) for o in _maybe]}", flush=True)
except Exception as error:
    print("SELFTEST sample skipped:", type(error).__name__, flush=True)

missing = [name for name in REQUIRED if not os.environ.get(name)]
with gr.Blocks(title="Memory Glasses") as demo:
    gr.Markdown("# Memory Glasses\n" + (
        f"Setup needed: add these **secrets** in the Space settings: `{'`, `'.join(missing)}`"
        if missing else "The dashboard is at the main address of this Space."))

server, _, _ = demo.launch(server_name="0.0.0.0", server_port=7860, ssr_mode=False, prevent_thread_lock=True)

if missing:
    print("SETUP missing secrets:", ", ".join(missing), flush=True)
else:
    from app.main import create_app

    settings = load_settings()
    dashboard = create_app(settings, model)
    database = dashboard.state.db
    server.state.settings = settings
    server.state.db = database
    server.router.routes[:0] = dashboard.router.routes  # ours win over Gradio's "/" and "/login"

    def cleanup_forever():
        while True:
            try:
                database.cleanup(settings.retention_hours)
            except Exception as error:
                print("cleanup failed:", type(error).__name__, flush=True)
            time.sleep(15 * 60)

    threading.Thread(target=cleanup_forever, daemon=True).start()
    print("DASHBOARD ready", flush=True)

demo.block_thread()
