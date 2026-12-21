from fractions import Fraction

import pytest

from draftory_data.reprice import LIGHTER, centered, quotes
from draftory_data.source import DataError


def test_prices_are_relative_monotone_and_ties_share_a_price():
    values = {str(i): Fraction(i) for i in range(101)}
    costs = quotes(values)
    assert list(costs.values()) == sorted(costs.values())
    assert (costs["0"], costs["50"], costs["90"], costs["100"]) == (1, 4, 10, 30)
    live = quotes(values, LIGHTER)
    assert list(live.values()) == sorted(live.values())
    assert (live["0"], live["50"], live["93"], live["100"]) == (1, 4, 9, 30)
    assert costs == quotes({k: 2 * v - 1000 for k, v in reversed(values.items())})
    assert quotes({"a": 1, "b": 1}) == {"a": 4, "b": 4}


def test_shared_roster_effects_cancel_and_missing_positions_fail():
    players = [dict(id="a", positions=["DH"]), dict(id="b", positions=["SS", "2B", "DH"])]
    trials = [f"{s}-{i}" for s in ("first", "cheapest", "ops") for i in range(1, 9)]
    data = {
        "a": [(t, "DH", i) for i, t in enumerate(trials)],
        "b": [(t, "SS" if i % 2 else "2B", i + 4) for i, t in enumerate(trials)],
    }
    assert centered(players, data) == {"a": -2, "b": 2}
    data["b"] = [(t, "SS", d) for t, _, d in data["b"]]
    with pytest.raises(DataError):
        centered(players, data)


def test_valuation_repeats_pool_runs_before_pricing_and_require_matching_trials():
    from draftory_data.valuation25 import compare

    players = [dict(id="a", positions=["DH"], price=1), dict(id="b", positions=["DH"], price=30)]
    trials = [f"{s}-{i}" for s in ("first", "cheapest", "ops") for i in range(1, 9)]
    low = [(t, "DH", 0) for t in trials]
    high = [(t, "DH", 4) for t in trials]
    original = {"a": low, "b": high}
    reverse = {"a": high, "b": low}
    live, a, b, pooled = compare(players, original, original, reverse)
    assert live == a == {"a": 1, "b": 30}
    assert b == {"a": 30, "b": 1}
    assert pooled == {"a": 4, "b": 4}
    with pytest.raises(DataError, match="Trial or position"):
        compare(players, original, original, {"a": high[1:], "b": low})
    players[0]["price"] = 2
    with pytest.raises(DataError, match="live prices"):
        compare(players, original, original, reverse)


def test_smoothing_is_monotone_and_leaves_the_lower_97_percent_alone():
    from draftory_data.curve_study import candidates
    from draftory_data.pricing import round_half_up

    values = {str(i): Fraction(i) for i in range(101)}
    baseline = quotes(values, LIGHTER)
    for name, curve in candidates():
        prices = quotes(values, curve)
        assert prices["100"] == curve[-1][1]
        assert list(prices.values()) == sorted(prices.values())
        assert all(prices[str(i)] == baseline[str(i)] for i in range(98))
        if name == "current":
            assert prices == baseline
        else:
            assert prices["99"] == round_half_up(Fraction(11 + 2 * curve[-1][1], 3))
