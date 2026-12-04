"""Download the Hugging Face detection model once, into models/. Afterwards no internet is needed."""
import os
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor  # noqa: E402

MODEL = "google/owlvit-base-patch32"
TARGET = Path(__file__).resolve().parent.parent / "models" / "owlvit"

AutoProcessor.from_pretrained(MODEL).save_pretrained(TARGET)
AutoModelForZeroShotObjectDetection.from_pretrained(MODEL).save_pretrained(TARGET)
print("Model saved to", TARGET)
