"""Create local Simulation 2.0 bundles. Keep the release edition index immutable."""

import json
from dataclasses import replace
from fractions import Fraction

from .calibration import write
from .draft_catalog import elite_body
from .fielding import FOLDER
from .normalize import Dataset
from .profiles import ProfileRequest, generate_profile
from .sacrifices import SacrificePolicy, league_context, prepare_profile
from .simulation import identity
from .source import DataError, canonical_bytes
from .valuation import ROOT


def load(path):
    return json.loads(path.read_bytes())


def catalog(year):
    return load(
        ROOT
        / ("apps/web/src/generated" if year == 2016 else "data/publications")
        / f"mlb-draft-{year}-v2.json"
    )


def bundles():
    dataset = Dataset.load(ROOT / "data/raw/lahman-2025")
    dataset.validate_relationships()
    policy = SacrificePolicy()
    for year in [2025, 2024, 2016]:
        current = catalog(year)
        field = load(FOLDER / f"mapping-{year}.json")
        running = load(FOLDER / f"running-{year}.json")
        template = load(FOLDER / f"running/{year}-first-1.json")
        data = replace(
            dataset,
            batting=[s for s in dataset.batting if s.year == year and s.league_id in ("AL", "NL")],
        )
        context = league_context(data, policy, year)
        folder = ROOT / f"apps/web/src/generated/browser-{year}"
        manifest = load(folder / "manifest.json")
        profiles = {}
        for player in current["players"]:
            pid = player["id"]
            old = load(folder / (manifest["players"][pid] + ".json"))["profile"]
            req = ProfileRequest(pid, "aggregate", ("AL", "NL"), year, year)
            source = json.loads(canonical_bytes(generate_profile(data, req)))
            if (
                old["id"] != player["profileId"]
                or old["provenance"]["sourceProfileId"] != source["profileId"]
            ):
                raise DataError("Mismatched batting source")
            profile = prepare_profile(source, data, policy, context)["preparedProfile"]
            profiles[pid] = profile
            for record in field["records"][pid].values():
                record["battingProfileId"] = profile["id"]
                record["id"] = identity(record, "defense")
        write(
            FOLDER / f"bundle-{year}.json",
            dict(
                template=template,
                profiles=profiles,
                field=field["records"],
                running=running["profiles"],
                source=running["source"],
                catalogId=current["id"],
            ),
        )
        print(year, len(profiles), flush=True)


def price(year):
    values = load(FOLDER / f"values-{year}.json")
    current = catalog(year)
    current.pop("id")
    body = elite_body(current, {k: Fraction(sum(v), len(v)) for k, v in values.items()})
    body["researchMeasurementSha256"] = identity(values, "measurement").split(":")[1]
    body["attribution"] = "SABR Lahman (CC BY-SA 3.0). Experimental paired Simulation 2.0 prices."
    bundle = load(FOLDER / f"bundle-{year}.json")
    bundle["catalog"] = dict(body, id=identity(body, "draft-catalog"))
    write(FOLDER / f"preview/sim2-{year}.json", bundle)


if __name__ == "__main__":
    import sys

    if "--prices" in sys.argv:
        for year in [2025, 2024, 2016]:
            price(year)
    else:
        bundles()
