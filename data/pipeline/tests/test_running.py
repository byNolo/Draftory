from collections import Counter

from draftory_data.running import event, rates


def test_running_standalone_only():
    play = dict(
        gametype="regular",
        pbp="full",
        br1_pre="r",
        br2_pre="",
        br3_pre="",
        pa="0",
        sb2="1",
        cs2="0",
        event="SB2",
        br2_post="r",
        outs_pre="1",
        outs_post="1",
    )
    assert event(play) == "sb"
    assert event(dict(play, br2_pre="other")) is None
    assert event(dict(play, br2_post="other")) is None
    assert event(dict(play, pa="1")) == "hold"
    caught = dict(
        play,
        sb2="0",
        cs2="1",
        event="CS2(26)",
        br1_post="",
        br2_post="",
        br3_post="",
        outs_post="2",
    )
    assert event(caught) == "cs"
    assert event(dict(caught, outs_post="1")) is None


def test_small_samples_keep_year_rates():
    league = Counter(hold=90, sb=8, cs=2)
    assert rates(Counter(sb=49), league)["sb"] == 80000
    assert rates(Counter(sb=50), league)["sb"] == 540000
    assert not rates(Counter(), league)["observed"]
