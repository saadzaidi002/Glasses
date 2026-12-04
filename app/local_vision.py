"""Find objects with a Hugging Face model on the server itself. No API key.

OWLv2 finds boxes for the names below. The location phrase is worked out from where the box
sits relative to furniture boxes, so it is simpler (and less reliable) than a language model's.
"""
import asyncio
import io
import logging
import math
import os
from pathlib import Path

from PIL import Image

from .vision import VisionError, rotate_jpeg

log = logging.getLogger("uvicorn.error")

# stored item name -> what the model is asked to look for. Add new objects here.
ITEMS = {
    "keys": "a bunch of keys",
    "wallet": "a wallet",
    "phone": "a mobile phone",
    "glasses": "a pair of eyeglasses",
    "medicine": "a medicine box or pill bottle",
    "remote control": "a tv remote control",
    "bag": "a bag",
    "water bottle": "a water bottle",
    "cup": "a cup or mug",
    "book": "a book",
    "laptop": "a laptop computer",
    "charger": "a phone charger",
    "watch": "a wristwatch",
    "documents": "paper documents",
    "headphones": "headphones",
    "pen": "a pen",
    "shoes": "a pair of shoes",
    "umbrella": "an umbrella",
    "keyboard": "a computer keyboard",
    "mouse": "a computer mouse",
}
# things used to describe where an item is
SURFACES = {"table": "a table", "sofa": "a sofa", "bed": "a bed", "chair": "a chair",
            "shelf": "a shelf", "kitchen counter": "a kitchen counter", "floor": "the floor"}
LANDMARKS = {"TV": "a television", "door": "a door"}


def _area(box):
    return max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])


def overlap(a, b):
    """Intersection over union of two (x0, y0, x1, y1) boxes."""
    common = _area((max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])))
    total = _area(a) + _area(b) - common
    return common / total if total else 0.0


def describe_location(box, places, width, height) -> str:
    """places is a list of (name, box) for surfaces and landmarks."""
    x, y = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    under = [(name, b) for name, b in places
             if name in SURFACES and b[0] <= x <= b[2] and b[1] <= y <= b[3] and _area(b) > _area(box)]
    if under:
        # Prefer furniture over the floor, then the smallest thing around the item.
        name, _ = min(under, key=lambda p: (p[0] == "floor", _area(p[1])))
        return f"on the {name}"

    def gap(b):
        return math.hypot(max(b[0] - x, 0, x - b[2]), max(b[1] - y, 0, y - b[3]))

    near = [(gap(b), name) for name, b in places if name != "floor"]
    if near:
        distance, name = min(near)
        if distance <= 0.2 * math.hypot(width, height):
            return f"{'next to' if name in LANDMARKS else 'near'} the {name}"
    return "somewhere in view"


def _relative(box, width, height):
    """Box as fractions of the photo, so the dashboard can draw it at any size."""
    limits = (width, height, width, height)
    return [round(min(1.0, max(0.0, value / size)), 4) for value, size in zip(box, limits)]


def to_objects(detections, width, height, min_confidence) -> list[dict]:
    """detections is a list of (name, score, box). Returns [{"item", "location", "score", "box"}]."""
    places = [(name, box) for name, score, box in detections
              if name not in ITEMS and score >= min_confidence]
    kept: list[tuple] = []
    results = []
    for name, score, box in sorted(detections, key=lambda d: -d[1]):
        if name not in ITEMS or score < min_confidence:
            continue
        # One box per item name, and one name per box.
        if any(name == other or overlap(box, other_box) > 0.7 for other, other_box in kept):
            continue
        kept.append((name, box))
        results.append({"item": name, "location": describe_location(box, places, width, height),
                        "score": round(score, 2), "box": _relative(box, width, height)})
    return results


def to_possible(detections, saved, width, height, min_confidence, floor) -> list[dict]:
    """Weak guesses that were not saved, shown so people can see what the model almost found."""
    names = {o["item"] for o in saved}
    guesses = []
    for name, score, box in sorted(detections, key=lambda d: -d[1]):
        if name in ITEMS and name not in names and floor <= score < min_confidence:
            names.add(name)
            guesses.append({"item": name, "score": round(score, 2), "box": _relative(box, width, height)})
    return guesses[:5]


class LocalVisionClient:
    def __init__(self, model_dir: str, min_confidence: float = 0.18, rotate_degrees: int = 0):
        if not (Path(model_dir) / "config.json").is_file():
            raise RuntimeError(f"No model in {model_dir}. Run: python scripts/setup_local_model.py")
        os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
        import torch  # imported here: large, and only needed for the local option
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

        self._torch = torch
        self._processor = AutoProcessor.from_pretrained(model_dir, local_files_only=True)
        self._model = AutoModelForZeroShotObjectDetection.from_pretrained(model_dir, local_files_only=True)
        self._model.eval()
        prompts = {**ITEMS, **SURFACES, **LANDMARKS}
        self._names, self._prompts = list(prompts), list(prompts.values())
        self.min_confidence = min_confidence
        self.rotate_degrees = rotate_degrees
        self._lock = asyncio.Lock()  # one photo at a time

    def detect(self, jpeg: bytes) -> tuple[list[dict], list[dict]]:
        """Returns (objects to save, weak guesses)."""
        with Image.open(io.BytesIO(rotate_jpeg(jpeg, self.rotate_degrees)), formats=["JPEG"]) as source:
            image = source.convert("RGB")
        inputs = self._processor(text=[self._prompts], images=image, return_tensors="pt")
        with self._torch.inference_mode():
            outputs = self._model(**inputs)
        found = self._processor.post_process_grounded_object_detection(
            outputs, threshold=self.floor,
            target_sizes=self._torch.tensor([[image.height, image.width]]),
        )[0]
        detections = [
            (self._names[int(label)], float(score), tuple(float(v) for v in box))
            for label, score, box in zip(found["labels"], found["scores"], found["boxes"])
        ]
        saved = to_objects(detections, image.width, image.height, self.min_confidence)
        return saved, to_possible(detections, saved, image.width, image.height, self.min_confidence, self.floor)

    @property
    def floor(self) -> float:
        return self.min_confidence / 2

    async def describe(self, jpeg: bytes) -> list[dict]:
        return (await self.analyze(jpeg))[0]

    async def analyze(self, jpeg: bytes) -> tuple[list[dict], list[dict]]:
        async with self._lock:
            try:
                return await asyncio.to_thread(self.detect, jpeg)
            except VisionError:
                raise
            except Exception as error:  # message must not carry image data
                raise VisionError(f"local model failed: {type(error).__name__}") from None
