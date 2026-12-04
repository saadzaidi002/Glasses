from app.local_vision import describe_location, to_objects, to_possible

TABLE = ("table", (0, 200, 400, 480))
TV = ("TV", (420, 0, 640, 150))


def test_item_on_a_surface():
    assert describe_location((100, 250, 140, 280), [TABLE, TV], 640, 480) == "on the table"


def test_item_near_a_landmark_or_nowhere():
    assert describe_location((430, 160, 470, 190), [TV], 640, 480) == "next to the TV"
    assert describe_location((10, 450, 30, 470), [TV], 640, 480) == "somewhere in view"


def test_furniture_beats_floor():
    floor = ("floor", (100, 230, 200, 300))
    assert describe_location((110, 240, 130, 260), [floor, TABLE], 640, 480) == "on the table"


def test_filters_weak_and_double_detections():
    detections = [
        ("table", 0.5, TABLE[1]),
        ("keys", 0.4, (100, 250, 140, 280)),
        ("keys", 0.2, (300, 250, 340, 280)),
        ("wallet", 0.3, (101, 251, 140, 280)),   # same box as the keys
        ("phone", 0.05, (200, 250, 240, 280)),   # too weak
    ]
    [keys] = to_objects(detections, 640, 480, 0.1)
    assert (keys["item"], keys["location"], keys["score"]) == ("keys", "on the table", 0.4)
    assert keys["box"] == [0.1562, 0.5208, 0.2188, 0.5833]
    [guess] = to_possible(detections, [keys], 640, 480, 0.1, 0.05)
    assert guess["item"] == "phone"
