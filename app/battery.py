"""Approximate LiPo charge from millivolts."""

CURVE = [(4200, 100), (4100, 90), (4000, 80), (3900, 65), (3800, 50),
         (3700, 35), (3600, 20), (3500, 10), (3300, 0)]
NO_BATTERY_BELOW_MV = 600


def mv_to_percent(mv: int | None) -> int | None:
    if mv is None or mv < NO_BATTERY_BELOW_MV:
        return None
    if mv >= CURVE[0][0]:
        return 100
    for (high_mv, high_pct), (low_mv, low_pct) in zip(CURVE, CURVE[1:]):
        if mv >= low_mv:
            return round(low_pct + (mv - low_mv) * (high_pct - low_pct) / (high_mv - low_mv))
    return 0
