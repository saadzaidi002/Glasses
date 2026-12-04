"""Send one photo to the AI and turn the answer into text records.

The image exists only in memory. Nothing here writes or logs image bytes or base64.
"""
import base64
import io
import json
import logging
import math

import anthropic
from PIL import Image

from .normalize import normalize_name

# The SDK's debug logging would include request bodies (the base64 image).
for _name in ("anthropic", "httpx", "httpx2", "httpcore", "httpcore2"):
    logging.getLogger(_name).setLevel(logging.WARNING)

PROMPT = """You are helping a person with memory problems remember where everyday objects are.
Look at this photo taken from their glasses. List the important personal objects you can clearly see,
for example: keys, wallet, phone, glasses, medicine box or pills, remote control, bag, water bottle,
cup, book, laptop, charger, watch, documents.
For each object give a short location phrase relative to what is around it
("on the table", "on the sofa", "next to the TV", "in the person's hand", "on the bed").
Rules:
- Only include objects you can see clearly. Do not guess.
- Do not identify people. If a person is visible, you may use "a person" only.
- Ignore text on screens and documents; do not copy it.
- Use short lowercase singular names.
Return ONLY valid JSON in this exact shape, with no other text:
{"objects":[{"name":"keys","location":"on the table","confidence":0.9}]}
If there are no such objects return {"objects":[]}."""

MIN_CONFIDENCE = 0.5
TIMEOUT_SECONDS = 20.0
PEOPLE = {"person", "people", "man", "woman", "child", "face"}


class VisionError(Exception):
    """The AI step failed. The message must never contain image data."""


def parse_response(text: str) -> list[dict]:
    body = text.strip()
    if body.startswith("```"):
        body = body.split("\n", 1)[1] if "\n" in body else ""
        body = body.rsplit("```", 1)[0]
    try:
        objects = json.loads(body)["objects"]
    except (ValueError, KeyError, TypeError):
        raise VisionError("AI reply was not the expected JSON") from None
    if not isinstance(objects, list):
        raise VisionError("AI reply was not the expected JSON")

    results = []
    for obj in objects:
        if not isinstance(obj, dict):
            continue
        name, location, confidence = obj.get("name"), obj.get("location"), obj.get("confidence")
        if not isinstance(name, str) or not isinstance(location, str):
            continue
        if not isinstance(confidence, (int, float)) or math.isnan(confidence) or confidence < MIN_CONFIDENCE:
            continue
        item = normalize_name(name)[:60]
        location = " ".join(location.split()).strip(" .")[:120]
        if not item or not location or item in PEOPLE:
            continue
        results.append({"item": item, "location": location})
    return results


# Pillow's names count anticlockwise; our setting counts clockwise.
ROTATIONS = {90: Image.Transpose.ROTATE_270, 180: Image.Transpose.ROTATE_180, 270: Image.Transpose.ROTATE_90}
MAX_PIXELS = 4000 * 3000


def rotate_jpeg(jpeg: bytes, degrees: int) -> bytes:
    """Turn the photo clockwise, entirely in memory."""
    if degrees == 0:
        return jpeg
    try:
        with Image.open(io.BytesIO(jpeg), formats=["JPEG"]) as image:
            if image.width * image.height > MAX_PIXELS:
                raise VisionError("image dimensions too large")
            output = io.BytesIO()
            image.transpose(ROTATIONS[degrees]).save(output, "JPEG", quality=90)
    except (OSError, ValueError, Image.DecompressionBombError):
        raise VisionError("image could not be decoded") from None
    return output.getvalue()


class VisionClient:
    def __init__(self, api_key: str, model: str, client=None, rotate_degrees: int = 0):
        self.model = model
        self.rotate_degrees = rotate_degrees
        self._client = client
        if client is None and api_key and model:
            # max_retries=1: retry once on a network error or temporary server error.
            self._client = anthropic.AsyncAnthropic(api_key=api_key, timeout=TIMEOUT_SECONDS, max_retries=1)

    async def describe(self, jpeg: bytes) -> list[dict]:
        if self._client is None:
            raise VisionError("ANTHROPIC_API_KEY or ANTHROPIC_MODEL is not set")
        jpeg = rotate_jpeg(jpeg, self.rotate_degrees)
        try:
            response = await self._client.messages.create(
                model=self.model,
                max_tokens=4000,
                messages=[{
                    "role": "user",
                    "content": [
                        {"type": "image", "source": {
                            "type": "base64",
                            "media_type": "image/jpeg",
                            "data": base64.standard_b64encode(jpeg).decode("ascii"),
                        }},
                        {"type": "text", "text": PROMPT},
                    ],
                }],
            )
        except anthropic.APIError as error:
            status = getattr(error, "status_code", "")
            raise VisionError(f"AI request failed: {type(error).__name__} {status}".strip()) from None
        if response.stop_reason in ("refusal", "max_tokens"):
            raise VisionError(f"AI stopped early: {response.stop_reason}")
        return parse_response("".join(b.text for b in response.content if b.type == "text"))
