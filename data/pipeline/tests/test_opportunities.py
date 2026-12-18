from draftory_data.opportunities import advance, estimate
from draftory_data.outfield import contributions, fit


def test_extra_base_requires_matching_runner_and_unchanged_outs():
    play = dict(
        single="1",
        double="0",
        br1_pre="runner",
        batter="hitter",
        br1_post="hitter",
        outs_pre="1",
        outs_post="1",
        br2_post="",
        br3_post="runner",
        runs="0",
    )
    assert advance(play, 1)
    assert advance(dict(play, br3_post="", br2_post="runner"), 1) is False
    assert advance(dict(play, outs_post="2"), 1) is None
    assert advance(dict(play, br3_post="unknown"), 1) is None
    assert advance(
        dict(play, single="0", double="1", br2_post="hitter", br3_post="", run1="runner", runs="1"),
        1,
    )


def test_scoring_runner_is_an_id_not_a_flag():
    play = dict(
        single="1",
        double="0",
        batter="batter",
        br1_post="batter",
        br2_pre="runner",
        br3_post="",
        outs_pre="0",
        outs_post="0",
        runs="1",
        run2="runner",
    )
    assert advance(play, 2) is True
    for wrong in ("1", "different", ""):
        assert advance(dict(play, run2=wrong), 2) is None
    assert advance(dict(play, runs="2"), 2) is None


def test_held_back_games_never_influence_estimates():
    records = [
        [False, "a", "0", 1, 10],
        [False, "b", "0", 0, 10],
        [True, "a", "0", 0, 200],
        [False, "c", "1", 1, 12],
        [False, "d", "0", 1, 1],
    ]
    effect, samples, gains = estimate(records, "advance", True)
    assert samples["a"] == 10
    assert 0 < effect["a"] < 0.1 and effect["b"] < 0
    assert "c" not in effect and "d" not in effect
    assert gains["a"] < 0


def test_arm_requires_enough_clean_chances_and_excludes_holdout():
    rows = [[1, "r", "0117", 0, "left", "center", "right"]] * 15 + [
        [1, "s", "0117", 1, "other", "center", "right"]
    ] * 15
    rows += [[0, "s", "0117", 1, "left", "center", "right"]] * 90
    runners, arms, shares = fit(rows, 0)
    assert arms["left"] > 0 > arms["other"]
    assert runners["r"] < 0 < runners["s"]
    assert "center" not in arms
    assert "left" not in fit(rows[1:], 0)[1]
    assert shares["0117"] == 1


def test_arm_weighted_by_situation_and_assignment():
    matrix = contributions(0.08, {"0117": 0.25, "0118": 0.5, "2219": 0.75}, ["LF", "RF", "DH"])
    assert matrix[0] == [5000] + [0] * 8
    assert matrix[1] == [0] * 9
    assert matrix[2] == [0] * 8 + [15000]
