import pytest

from draftory_data.defense45 import direct, gain


@pytest.mark.parametrize(
    ("base", "hit", "pair", "target"), [(1, 1, "95", "3"), (2, 1, "92", "H"), (1, 2, "92", "H")]
)
def test_direct_requires_one_documented_throw_to_the_correct_base(base, hit, pair, target):
    play = {
        "event": f"{'S' if hit == 1 else 'D'}9.{base}X{target}({pair})",
        "fseq": pair,
        "firstf": "9",
        "a9": "1",
        f"brout{base}": "9",
        "runs": "0",
        "outs_pre": "0",
        "outs_post": "1",
        "batter": "b",
        f"br{hit}_post": "b",
    }
    assert direct(play, base, hit)
    assert direct(dict(play, outs_pre="2", outs_post="3"), base, hit)
    for change in [
        {"fseq": "962"},
        {"a9": "0"},
        {"firstf": "7"},
        {"event": play["event"] + ";B-2"},
        {"runs": "1"},
        {"outs_post": "2"},
        {f"brout{base}": "6"},
        {f"br{hit}_post": ""},
    ]:
        assert not direct(play | change, base, hit)


def test_neutral_has_no_gain_and_overprediction_is_penalized():
    assert gain(0.1, 0, 1) == 0
    assert gain(0.1, 0.1, 0) < 0
    assert gain(0.1, 0.1, 1) > 0


def test_range_uses_only_training_games_and_neutralizes_sparse_samples():
    from draftory_data.defense45 import range_ratings

    empty = [[1, "6alice", "6GR", 1]] * 50 + [[2, "6bob", "6GR", 0]] * 49 + [[1, "", "", 0]]
    held = [[0, "6bob", "6GR", 1]] * 400
    ratings, shares = range_ratings(empty + held, 0)
    assert (ratings, shares) == range_ratings(empty, 0)
    assert ratings["6alice"] > 0
    assert "6bob" not in ratings
    assert shares["6"] == 0.99
    assert shares["7"] == 0


def test_screen_requires_broad_gain_and_positive_2021():
    from draftory_data.defense45 import passes

    assert passes(dict.fromkeys(range(2000, 2026), 1))
    assert not passes({2021: 1, 2022: 100})
    assert not passes(dict.fromkeys(range(2000, 2026), 1) | {2021: 0})
