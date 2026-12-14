import json
from pathlib import Path

import pytest

from draftory_data.era_publications import YEARS
from draftory_data.eras import main
from draftory_data.opportunities import extract
from draftory_data.source import DataError


def test_eras_cover_supported_window_and_preserve_original_editions():
    contracts = Path(__file__).resolve().parents[3] / "contracts"
    eras = json.loads((contracts / "mlb-eras-v1.json").read_bytes())
    original = json.loads((contracts / "mlb-editions-v1.json").read_bytes())
    legacy = {row["year"] for row in original["editions"]}
    assert eras["years"] == list(range(2025, 1999, -1))
    assert set(YEARS).isdisjoint(legacy)
    assert set(eras["years"]) == legacy | set(YEARS)
    with pytest.raises(DataError):
        main("finish", [2016])


def test_archive_opportunities_include_only_eligible_standalone_runners(monkeypatch):
    from draftory_data import opportunities

    saved = {}
    row = dict(
        gametype="regular",
        pbp="full",
        gid="sample",
        outs_pre="0",
        br1_pre="one",
        br2_pre="",
        br3_pre="",
        br1_post="one",
        br2_post="",
        br3_post="",
        outs_post="0",
        pa="1",
        runs="0",
        ground="0",
        firstf="",
        bip="0",
        event="W",
        single="0",
        double="0",
        f2="c",
        hitloc="",
        hittype="",
    )
    monkeypatch.setattr(
        opportunities,
        "plays",
        lambda _: [
            row,
            dict(row, gametype="post"),
            dict(row, pbp="partial"),
            dict(row, br2_pre="two"),
        ],
    )
    monkeypatch.setattr(opportunities, "write", lambda path, value: saved.update(value))
    extract(2000, True)
    assert saved["running"] == {"one": {"hold": 1}}
