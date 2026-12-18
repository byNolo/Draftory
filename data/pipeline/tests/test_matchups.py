import pytest

from draftory_data.matchups import fit, league_mix, passed


def sample(group=0, side="L"):
    # Each player supplies 25 effective comparisons.
    return [
        [group, "A", str(i), hand, side, {"pa": 50, "walk": walks}]
        for i in range(9)
        for hand, walks in [("L", 2), ("R", 5)]
    ]


def test_split_is_pooled_excluding_the_current_hitter_and_withheld_games():
    rows = sample()
    rows[0][-1]["walk"] = 50
    rows += sample(1, "R")
    ratings, mix, teams = fit(rows, 1)
    assert ratings["0"][1]["walk"] == pytest.approx(-0.06)
    assert ratings["0"][3] == ("L", "L")
    assert teams["A"]["pa"] == 900
    assert mix["A"] == league_mix(mix, teams) == 0.5


def test_switch_hitters_observed_from_both_sides_and_small_samples_are_neutral():
    rows = sample()
    for row in rows:
        if row[3] == "L":
            row[4] = "R"
    assert not fit(rows)[0]
    assert not fit(sample(side="B"))[0]
    rows = sample()
    rows[0][-1]["pa"] = 19
    assert "0" not in fit(rows)[0]
    assert not fit(rows[:8])[0]
    assert not passed({2021: 0, 2022: 1})
