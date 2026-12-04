import asyncio
import base64
import io
from types import SimpleNamespace

import pytest
from PIL import Image

from app.vision import VisionClient, VisionError, parse_response

GOOD = '{"objects":[{"name":"Car Keys","location":"on the table.","confidence":0.9}]}'


def test_parses_and_normalises():
    assert parse_response(GOOD) == [{"item": "keys", "location": "on the table"}]


def test_strips_code_fences():
    assert parse_response(f"```json\n{GOOD}\n```") == parse_response(GOOD)


def test_drops_low_confidence_people_and_broken_entries():
    text = ('{"objects":[{"name":"cup","location":"on the bed","confidence":0.4},'
            '{"name":"person","location":"on the sofa","confidence":0.9},'
            '{"name":"wallet","confidence":0.9},"junk"]}')
    assert parse_response(text) == []


@pytest.mark.parametrize("text", ["", "sorry, I cannot", "[]", '{"objects": 3}', '{"other": []}'])
def test_bad_reply_is_a_failure(text):
    with pytest.raises(VisionError):
        parse_response(text)


class FakeAnthropic:
    def __init__(self, stop_reason="end_turn"):
        self.messages = self
        self.stop_reason = stop_reason
        self.request = None

    async def create(self, **request):
        self.request = request
        blocks = [SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=GOOD)]
        return SimpleNamespace(stop_reason=self.stop_reason, content=blocks)


def test_sends_image_block():
    fake = FakeAnthropic()
    result = asyncio.run(VisionClient("k", "some-model", client=fake).describe(b"\xff\xd8\xffabc"))
    assert result == [{"item": "keys", "location": "on the table"}]
    image = fake.request["messages"][0]["content"][0]["source"]
    assert image["media_type"] == "image/jpeg"
    assert base64.b64decode(image["data"]) == b"\xff\xd8\xffabc"
    assert fake.request["model"] == "some-model"


def test_refusal_is_a_failure():
    with pytest.raises(VisionError):
        asyncio.run(VisionClient("k", "m", client=FakeAnthropic("refusal")).describe(b"x"))


def test_unconfigured_client_fails():
    with pytest.raises(VisionError):
        asyncio.run(VisionClient("", "").describe(b"x"))


@pytest.mark.parametrize("degrees,size,corner", [
    (0, (640, 480), (5, 5)), (90, (480, 640), (474, 5)),
    (180, (640, 480), (634, 474)), (270, (480, 640), (5, 634)),
])
def test_photo_is_rotated_clockwise_before_sending(degrees, size, corner):
    image = Image.new("RGB", (640, 480), "black")
    image.paste((255, 255, 255), (0, 0, 40, 40))  # white mark in the top-left corner
    photo = io.BytesIO()
    image.save(photo, "JPEG")
    fake = FakeAnthropic()
    asyncio.run(VisionClient("k", "m", client=fake, rotate_degrees=degrees).describe(photo.getvalue()))
    data = fake.request["messages"][0]["content"][0]["source"]["data"]
    sent = Image.open(io.BytesIO(base64.b64decode(data)))
    assert sent.size == size
    assert sent.convert("L").getpixel(corner) > 200


def test_broken_jpeg_is_a_failure():
    client = VisionClient("k", "m", client=FakeAnthropic(), rotate_degrees=90)
    with pytest.raises(VisionError):
        asyncio.run(client.describe(b"\xff\xd8\xffnot really"))
