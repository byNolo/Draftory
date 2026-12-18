from draftory_data.turns import fit, opportunity, passed

PLAY = dict(
    gid="game",
    br1_pre="runner",
    br2_pre="",
    br3_pre="",
    outs_pre="0",
    outs_post="2",
    gametype="regular",
    pbp="full",
    pa="1",
    bip="1",
    ground="1",
    bunt="0",
    roe="0",
    event="64(1)3/GDP/G6",
    bathand="R",
    runs="0",
    firstf="6",
    f4="second",
    f6="short",
    gdp="1",
    loc="6+",
    batter="b",
    br1_post="",
)


def test_force_and_relay_require_matching_fielders_and_runner():
    assert opportunity(PLAY)[3:9] == ["6", "4", "6", 1, "second", "short"]
    force = dict(PLAY, event="64(1)/FO/G6.B-1", outs_post="1", gdp="0", br1_post="b")
    assert opportunity(force)[6] == 0
    assert opportunity(dict(force, br1_post="runner")) is None
    assert opportunity(dict(PLAY, event="6(1)3/GDP/G6"))[3:5] == ["-", "6"]
    assert opportunity(dict(PLAY, event="46(1)3/GDP/G4", firstf="4"))[3:5] == ["4", "6"]


def test_excludes_ambiguous_and_ineligible_plays():
    for change in [
        dict(br2_pre="x"),
        dict(outs_pre="2"),
        dict(outs_post="1"),
        dict(gdp="0"),
        dict(bunt="1"),
        dict(ground="0"),
        dict(event="64(1)/FO/E4"),
        dict(firstf="4"),
        dict(f4=""),
        dict(event="63/G6.1-2"),
    ]:
        assert opportunity(dict(PLAY, **change)) is None


def test_feed_and_pivot_are_distinct_and_test_games_stay_out():
    rows = [[0, "1", "L", "6", "4", "6", 1, "a", "b"]] * 20 + [
        [0, "1", "L", "6", "4", "6", 0, "c", "d"]
    ] * 20
    rows += [[1, "1", "L", "6", "4", "6", 0, "a", "b"]] * 100
    effects, chances = fit(rows, 1)
    assert chances["1"] == 40
    assert set(effects) == {"pivot4a", "pivot4c", "feed6b", "feed6d"}
    assert effects["pivot4a"] > 0 > effects["feed6d"]
    assert "pivot4a" not in fit(rows[1:], 1)[0]
    assert passed(dict.fromkeys(range(2000, 2026), 1))
    assert not passed({**dict.fromkeys(range(2000, 2026), 1), 2021: 0})
