from collections import Counter

from draftory_data.pitching import EVENTS, SCALE, estimate, fit_staff, split, validate


def sample():
    return [
        [fold, team, dict(pa=1000, k=k, walk=80, hr=30)]
        for fold in range(3)
        for team, k in [("A", 150), ("B", 200), ("C", 250)]
    ]


def test_held_out_games_are_absent_from_fit():
    rows = sample()
    trained, held = split(rows, 1)
    assert trained["A"]["pa"] == 2000
    assert held["A"]["pa"] == 1000
    rows[3][-1]["k"] = 999
    assert split(rows, 1)[0] == trained
    assert validate([sample()], EVENTS)["k"][0] > 0


def test_no_signal_stays_neutral_and_small_samples_shrink_more():
    teams, _ = split(sample())
    staff = fit_staff(teams, EVENTS)
    assert staff["A"]["strikeout"] < SCALE < staff["C"]["strikeout"]
    assert all(v == SCALE for v in fit_staff(teams, ["walk", "hr"])["A"].values())
    teams["D"] = Counter(pa=10, k=3)
    teams["E"] = Counter(pa=1000, k=300)
    avg, est = estimate(teams, "k")
    assert avg <= est["D"] < est["E"] < 0.3


def test_reject_unreviewed_extreme_effect():
    import pytest

    from draftory_data.source import DataError

    teams, _ = split(sample())
    teams["C"]["k"] = 2000
    with pytest.raises(DataError):
        fit_staff(teams, EVENTS)
