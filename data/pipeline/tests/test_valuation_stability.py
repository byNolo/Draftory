import pytest

from draftory_data.source import DataError
from draftory_data.valuation_stability import passes, pooled, samples, splits, summarize


def test_comparisons_use_distinct_disjoint_reproducible_seed_sets():
    for size in range(1, 9):
        pairs = list(splits(16, size))
        assert pairs == list(splits(16, size))
        assert len(pairs) == (120 if size == 1 else 64)
        assert len({tuple(sorted(pair)) for pair in pairs}) == len(pairs)
        for left, right in pairs:
            assert len(set(left) | set(right)) == size * 2
            assert all(0 <= x < 16 for x in left + right)
    assert list(splits(2, 1)) == [((0,), (1,))]
    assert len(list(splits(4, 2))) == 3
    with pytest.raises(ValueError):
        list(splits(3, 2))


def test_pool_before_ranking_and_keep_matched_incumbents():
    players = [dict(id=k, positions=["DH"]) for k in "ab"]
    trials = [f"{strategy}-{i}" for strategy in ("first", "cheapest", "ops") for i in range(1, 9)]
    low = [(t, "DH", 0) for t in trials]
    high = [(t, "DH", 4) for t in trials]
    a = {"a": low, "b": high}
    b = {"a": high, "b": low}
    values, counts = samples(players, [a, b])
    assert counts == [24, 24]
    assert pooled(values, (0,)) == {"a": 1, "b": 30}
    assert pooled(values, (0, 1)) == {"a": 4, "b": 4}
    with pytest.raises(DataError, match="Duplicate"):
        samples(players, [a, a])
    with pytest.raises(DataError, match="Mismatched"):
        samples(players, [a, {"a": high[1:], "b": low}])


def test_summary_reports_card_rates_and_split_extremes():
    assert summarize([[0, 1], [0, 3]]) == (50, 75, 50, 100, 1, 3)


def test_cutoff_is_inclusive_and_never_rounded_up():
    assert passes([1] * 19 + [2])
    assert passes([0] * 511 + [2] * 26)
    assert not passes([0] * 510 + [2] * 27)
