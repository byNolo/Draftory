from draftory_data.opportunities import advance, estimate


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
        dict(play, single="0", double="1", br2_post="hitter", br3_post="", run1="1", runs="1"), 1
    )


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
