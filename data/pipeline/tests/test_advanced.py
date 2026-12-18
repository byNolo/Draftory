from collections import Counter

import pytest

from draftory_data.advanced import adjusted, pa
from draftory_data.historical_war import batting_value, estimate, field_runs, running_value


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


def test_war_opportunities_and_running():
    c = Counter(AB=500, H=120, BB=100)

    def value(line):
        return estimate([(line, "AL", 1)], {"AL": c}, 0, pa, 0.12, 10, 20 / 600)

    assert value(c) == 2
    assert value(c + c) == 4
    assert value(c + Counter(SB=10)) == 2.2
    assert value(c + Counter(CS=10)) == 1.6
    assert value(Counter(AB=500)) < 0
    assert running_value(Counter(SB=2, CS=1)) == 0
    assert batting_value(Counter(H=1, HR=1)) == 2.1


def test_war_fielding_position_and_dh():
    key = 2024, "test"

    def field(pos, errors=0, rate=0):
        lines = {key: [(pos, 27 * 162, 500, errors)]}
        totals = {(2024, pos): Counter(plays=5000, errors=50)}
        return field_runs(key, (lines, totals, Counter()), {"range": [rate] * 7}, 12)

    assert field("SS", 5) == 7.5
    assert field("SS") > field("1B")
    assert field("SS", 6) < field("SS", 5) < field("SS", 5, 1000)
    assert field_runs(key, ({key: []}, {}, {key: 162}), {}, 12) == -17.5
