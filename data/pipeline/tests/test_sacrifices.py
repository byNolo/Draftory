import json
import subprocess
import sys
from copy import deepcopy
from fractions import Fraction

import pytest
from jsonschema import Draft202012Validator, ValidationError
from test_defense import registry
from test_runner_transitions import row as runner_row

from draftory_data.sacrifices import (
    MODEL,
    SacrificePolicy,
    classify,
    map_full_pa,
    prepare,
)
from draftory_data.simulation import OUTCOMES, identity, integer_weights
from draftory_data.source import DataError, canonical_bytes
from draftory_data.valuation import ROOT


def row(**changes):
    defaults = dict.fromkeys(("ab", "single", "double", "triple", "hr", "k"), "0")
    defaults.update(changes)
    return runner_row(**defaults)


def sacrifice_row(**changes):
    return row(
        event="8/SF/F8.3-H",
        sf="1",
        br3_pre="third",
        run3="third",
        rbi3="1",
        runs="1",
        rbi="1",
        brout_b="0",
        bunt="0",
        **changes,
    )


def test_full_pa_mass_is_not_conditioned_and_zero_support_remains_zero():
    rates = dict.fromkeys(OUTCOMES, 0)
    rates.update(single=0.2, otherAtBat=0.7, sacrificeHit=0.04, sacrificeFly=0.06)
    mapped = map_full_pa(rates)
    assert sum(mapped.values()) == 1
    assert mapped["single"] == Fraction(1, 5)
    assert mapped["battedBallOut"] == Fraction(4, 5)
    weights = integer_weights(mapped)
    assert weights["single"] == 200000
    assert weights["homeRun"] == 0
    assert sum(weights.values()) == 1000000
    rates.update(single=0, otherAtBat=0, sacrificeHit=0, sacrificeFly=1)
    assert map_full_pa(rates)["battedBallOut"] == 1
    policy = SacrificePolicy()
    assert policy.prior_pa == 200
    assert policy.document()["version"] == "modern-full-pa-sacrifice-v1"
    with pytest.raises(DataError, match="200-PA"):
        SacrificePolicy(prior_pa=100)


def test_caught_fly_and_timing_scorers_reconcile_source_identities():
    t, label = classify(sacrifice_row(), "otherContact", 0, 4)
    assert label == "supported:SF"
    assert t[0] == (0, 5, 5, 4)
    assert t[4] == "fly"
    assert json.loads(t[3])["outKinds"][0] == "catch"
    r = sacrifice_row()
    r.update(event="8/SF/F8.3-H;1X2(84)", br1_pre="first", brout1="8", outs_pre="1", outs_post="3")
    t, label = classify(r, "otherContact", 1, 5)
    assert label == "supported:SF"
    assert json.loads(t[3])["runsBeforeOuts"]
    r.update(outs_pre="0", outs_post="2")
    assert classify(r, "otherContact", 0, 5)[1] == "sacrifice-proxy:unproven-timing"


def test_sacrifice_bunts_are_not_all_bunt_attempts_and_scoring_bunts_stay_counted():
    r = row(
        event="54/SH/BG.2-3;1-2",
        sh="1",
        br1_pre="first",
        br2_pre="second",
        br2_post="first",
        br3_post="second",
        brout_b="0",
        bunt="1",
        runs="0",
        rbi="0",
    )
    t, label = classify(r, "otherContact", 0, 3)
    assert label == "supported:SH"
    assert t[0] == (0, 2, 3, 5)
    assert t[4] == "bunt"
    r.update(
        sh="0",
        event="54(1)/FO/BG.B-1",
        br1_post="batter",
        br2_pre="",
        br2_post="",
        br3_post="",
        fc="1",
        brout1="5",
    )
    t, _ = classify(r, "otherContact", 0, 1)
    assert t[4] is None
    squeeze = row(
        event="13/SH/BG.3-H",
        sh="1",
        bunt="1",
        br3_pre="third",
        run3="third",
        rbi3="1",
        runs="1",
        rbi="1",
        brout_b="0",
    )
    t, label = classify(squeeze, "otherContact", 0, 4)
    assert label == "sacrifice-proxy:unproven-bunt-run-out-order"
    assert t[4] is None


def test_unknown_or_impossible_sacrifices_keep_proxy_mass():
    for updates, outs in [
        ({"outs_pre": "2", "outs_post": "3"}, 2),
        ({"roe": "1"}, 0),
        ({"event": "8/SF/F8.3-H(E7)"}, 0),
        ({"rbi3": ""}, 0),
        ({"event": "8/SF/F8.B-1;3-H"}, 0),
        ({"event": "8/SF/F8.3-H(?)"}, 0),
        ({"batter": ""}, 0),
        ({"rbi1": "1"}, 0),
        ({"ab": "1"}, 0),
    ]:
        r = sacrifice_row()
        r.update(updates)
        t, label = classify(r, "otherContact", outs, 4)
        assert label.startswith("sacrifice-proxy:")
        assert t[4] is None
        assert t[0] == (0, 5, 5, 3)


def test_unassisted_and_error_free_safe_batter_sh_are_source_credited_not_hits():
    r = row(
        event="3/SH/BG.1-2",
        sh="1",
        bunt="1",
        br1_pre="first",
        br2_post="first",
        brout_b="0",
        runs="0",
        rbi="0",
    )
    t, label = classify(r, "otherContact", 0, 1)
    assert label == "supported:SH"
    assert t[0] == (0, 2, 5, 5)
    r.update(event="FC/SH/BG.1-2;B-1", outs_post="0", br1_post="batter")
    t, label = classify(r, "otherContact", 0, 1)
    assert label == "supported:SH"
    assert t[0] == (1, 2, 5, 5)
    assert json.loads(t[3])["outKinds"] == ["none"] * 4
    scoring = row(
        event="FC/SH/BG.3-H;B-1",
        sh="1",
        bunt="1",
        br3_pre="third",
        br1_post="batter",
        run3="third",
        rbi3="1",
        runs="1",
        rbi="1",
        brout_b="0",
        outs_post="0",
    )
    t, label = classify(scoring, "otherContact", 0, 4)
    assert label == "supported:SH"
    assert t[0] == (1, 5, 5, 4)
    assert t[1][3]
    assert not json.loads(t[3])["runsBeforeOuts"]
    r.update(event="FC/SH/BG.1-2;B-1(E1)")
    assert classify(r, "otherContact", 0, 1)[1] == "sacrifice-proxy:ambiguous-advance"


def test_new_contract_fixture_reconciles_mass_and_versions():
    fixture = json.loads((ROOT / "data/fixtures/sacrifice-season-2024-v1.json").read_text("utf-8"))
    schema = json.loads((ROOT / "contracts/sacrifice-season-input.schema.json").read_text("utf-8"))
    Draft202012Validator(schema, registry=registry()).validate(fixture)
    model = fixture["config"]["contextualModel"]
    assert model["modelVersion"] == MODEL
    assert model["id"] == identity(
        {k: v for k, v in model.items() if k != "id"}, "sacrifice-transitions"
    )
    assert all(sum(t["weight"] for t in c["choices"]) == 1000000 for c in model["cells"])
    assert sum(c["observations"] for c in model["cells"]) == 211000 + 1070 + 311 + 1099 + 335
    assert all(
        p["modelVersion"] == "lahman-sacrifice-contact-adapter-v1" for p in fixture["profiles"]
    )
    assert all(sum(p["weights"].values()) == 1000000 for p in fixture["profiles"])
    old = json.loads(
        (ROOT / "crates/baseball-sim/tests/fixtures/season-modern-2024.json").read_text("utf-8")
    )
    assert [x["id"] for x in fixture["userTeam"]["lineup"]] == [
        x["id"] for x in old["userTeam"]["lineup"]
    ]
    bad = deepcopy(fixture)
    bad["config"]["defense"] = {}
    with pytest.raises(ValidationError):
        Draft202012Validator(schema, registry=registry()).validate(bad)


def test_source_fitter_is_reproducible_without_2025(official_dataset, request, tmp_path):
    if not request.config.getoption("--retrosheet-source"):
        pytest.skip("Needs verified Retrosheet inputs")
    expected = json.loads(
        (ROOT / "data/fixtures/sacrifice-season-2024-v1.json").read_text("utf-8")
    )["config"]["contextualModel"]
    assert canonical_bytes(prepare(tmp_path)) == canonical_bytes(expected)


def test_native_full_and_compact_results_match_new_closed_contracts(tmp_path):
    suffix = ".exe" if sys.platform == "win32" else ""
    binary = ROOT / f"target/release/examples/season{suffix}"
    projection = ROOT / f"target/release/examples/project_season{suffix}"
    if not binary.exists() or not projection.exists():
        pytest.skip("Build release examples for native result contract validation")
    value = json.loads((ROOT / "data/fixtures/sacrifice-season-2024-v1.json").read_text("utf-8"))
    value["detail"] = "events"
    path = tmp_path / "input.json"
    path.write_bytes(canonical_bytes(value))
    result = json.loads(subprocess.check_output([str(binary), str(path)], timeout=60))
    schema = json.loads((ROOT / "contracts/sacrifice-season-result.schema.json").read_text("utf-8"))
    Draft202012Validator(schema, registry=registry()).validate(result)
    compact = json.loads(subprocess.check_output([str(projection), str(path)], timeout=60))
    schema = json.loads(
        (ROOT / "contracts/sacrifice-season-dashboard-summary.schema.json").read_text("utf-8")
    )
    Draft202012Validator(schema, registry=registry()).validate(compact)
    assert compact["batting"]["totals"] == result["team"]["totals"]
    assert (
        sum(g["sacrificeFlies"][0] for g in compact["dashboard"]["games"])
        == result["team"]["totals"]["sacrificeFlies"]
    )
