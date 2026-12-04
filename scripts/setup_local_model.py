"""Download the Hugging Face detection model once, into models/. Afterwards no internet is needed."""
import os
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor  # noqa: E402

MODEL = os.environ.get("LOCAL_MODEL") or "google/owlv2-base-patch16-ensemble"
TARGET = Path(os.environ.get("LOCAL_MODEL_DIR") or Path(__file__).resolve().parent.parent / "models" / "detector")

AutoProcessor.from_pretrained(MODEL).save_pretrained(TARGET)
AutoModelForZeroShotObjectDetection.from_pretrained(MODEL).save_pretrained(TARGET)
print("Model", MODEL, "saved to", TARGET)
