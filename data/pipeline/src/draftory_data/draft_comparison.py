"""Prepare matched full-PA seasons for the local Simulation 2.0 benchmark."""

import json
from dataclasses import replace

from .calibration import write
from .normalize import Dataset
from .profiles import ProfileRequest, generate_profile
from .sacrifices import SacrificePolicy, league_context, prepare_profile, upgrade
from .source import DataError, canonical_bytes
from .valuation import ROOT


def main():
    folder = ROOT / "target/simulation-2"
    fixture = json.loads((ROOT / "data/fixtures/sacrifice-season-2024-v1.json").read_bytes())
    model = fixture["config"]["contextualModel"]
    dataset = Dataset.load(ROOT / "data/raw/lahman-2025")
    dataset.validate_relationships()
    policy = SacrificePolicy()
    for year in (2025, 2024, 2016):
        paths = sorted((folder / "beta").glob(f"{year}-*.json"))
        if len(paths) != 50:
            raise DataError("Run check-balance.mjs --freeze before preparing matched seasons")
        data = replace(
            dataset,
            batting=[s for s in dataset.batting if s.year == year and s.league_id in ("AL", "NL")],
        )
        context = league_context(data, policy, year)
        profiles = {}
        for path in paths:
            base = json.loads(path.read_bytes())
            for old in base["profiles"]:
                if old["id"] in profiles:
                    continue
                provenance = old["provenance"]
                request = ProfileRequest(
                    provenance["playerId"], "aggregate", ("AL", "NL"), year, year
                )
                source = json.loads(canonical_bytes(generate_profile(data, request)))
                if source["profileId"] != provenance["sourceProfileId"]:
                    raise DataError(f"Source profile mismatch: {old['id']}")
                profiles[old["id"]] = prepare_profile(source, data, policy, context)[
                    "preparedProfile"
                ]
            candidate = upgrade(base, model, profiles, context["id"])
            write(folder / "full-pa" / path.name, candidate)
        print(f"{year}: {len(profiles)} verified hitters, {len(paths)} seasons")


if __name__ == "__main__":
    main()
