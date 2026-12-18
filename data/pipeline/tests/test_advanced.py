from collections import Counter

import pytest

from draftory_data.advanced import adjusted


def test_league_average_and_park_direction():
    c = Counter(AB=100, H=25, BB=10, HR=5, SF=1, HBP=1)
    league = {"AL": c}
    assert adjusted([(c, "AL", 1)], league) == pytest.approx(100)
    assert adjusted([(c, "AL", 1.1)], league) < 100
    assert adjusted([(c, "AL", 0.9)], league) > 100
    assert adjusted([(Counter(BB=2), "AL", 1)], league) is None


def test_trade_weights_each_league_and_park_by_opportunities():
    a = Counter(AB=100, H=25, BB=10)
    b = Counter(AB=200, H=60, BB=40, HR=8)
    assert adjusted([(a, "AL", 1.1), (b, "NL", 0.9)], {"AL": a, "NL": b}) == pytest.approx(
        100 * 350 / 337
    )
