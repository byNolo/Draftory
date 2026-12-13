"""Publish a verified draft edition with season-specific native valuations and opponents."""

import argparse
import json
import sys
from fractions import Fraction

from .draft_catalog import elite_body, write_catalog
from .draft_research import POLICIES, POSITIONS, eligibility
from .opponents import prepare
from .simulation import identity
from .source import digest
from .valuation import FIXTURE_SHA, ROOT, load_publication, representative, value_players


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year", type=int, choices=[2016, 2025], default=2025)
    year = parser.parse_args().year
    publication = ROOT / f"data/processed/d1-{year}"
    assets = ROOT / ("data/publications" if year == 2025 else "apps/web/src/generated")
    assets.mkdir(parents=True, exist_ok=True)
    scratch = ROOT / f"data/processed/draft-{year}"
    opponents = prepare(
        ROOT / "data/raw/lahman-2025", publication, assets / f"opponents-{year}-v1.json", year
    )
    players, manifest = load_publication(publication, ROOT / "infra/d1/migrations", year)
    path = ROOT / "crates/baseball-sim/tests/fixtures/season-modern-2024.json"
    if digest(path) != FIXTURE_SHA:
        raise ValueError("Unexpected contextual rules fixture")
    fixture = json.loads(path.read_bytes())
    fixture["pitchingEnvironment"]["contextId"] = opponents["contextId"]

    def team(index):
        t = opponents["opponents"][index]
        return {
            "id": t["id"],
            "lineup": [{k: b[k] for k in ("id", "profileId")} for b in t["lineup"]],
        }

    fixture["userTeam"] = team(0)
    fixture["opponents"] = [team(3)]
    used = {
        b["profileId"] for t in [fixture["userTeam"], *fixture["opponents"]] for b in t["lineup"]
    }
    fixture["profiles"] = [p for p in opponents["profiles"] if p["id"] in used]
    fixture["opponentSetKind"] = "reconstructedFixedLineups"
    fixture["userLineupKind"] = "synthetic"
    pilot = {
        "schemaVersion": "1.0.0",
        "engineVersion": "0.4.0",
        "fixtureSha256": FIXTURE_SHA,
        "year": year,
        "sourceId": opponents["sourceId"],
        "policyId": opponents["policyId"],
        "leagueContextId": opponents["contextId"],
        "transitionModelId": opponents["transitionModelId"],
        "userTeamId": fixture["userTeam"]["id"],
        "userPlayerIds": [b["playerId"] for b in opponents["opponents"][0]["lineup"]],
        "season": {k: v for k, v in fixture.items() if k not in ("profiles", "userTeam", "seed")},
        "opponentProfiles": [
            p
            for p in fixture["profiles"]
            if p["id"] in {b["profileId"] for b in fixture["opponents"][0]["lineup"]}
        ],
    }
    write_catalog(assets / f"mlb-pilot-{year}-v1.json", {"id": identity(pilot, "pilot"), **pilot})
    runner = (
        ROOT
        / "target/release/examples"
        / ("calibrate.exe" if sys.platform == "win32" else "calibrate")
    )
    records = value_players(
        players, fixture, representative(players, fixture), runner, scratch, 8, True
    )
    observations = {r["id"]: r["marginalReplicateTeamRuns"] for r in records}
    values = {pid: Fraction(sum(r), len(r)) for pid, r in observations.items()}
    body = elite_body(
        {
            "datasetId": manifest["datasetId"],
            "year": year,
            "sourceId": pilot["sourceId"],
            "profilePolicyId": pilot["policyId"],
            "contextId": pilot["leagueContextId"],
            "researchMeasurementSha256": identity(observations, "measurement").split(":")[1],
            "eligibilityPolicy": "observed-10-universal-dh-v1",
            "sourceSqlSha256": manifest["sqlSha256"],
            "players": [
                {
                    "id": p["id"],
                    "name": p["name"],
                    "profileId": p["profile"]["id"],
                    "pa": p["pa"],
                    "positions": list(eligibility(p, POLICIES[3])),
                    "games": {pos: p["appearances"].get(pos) for pos in POSITIONS},
                }
                for p in sorted(players, key=lambda p: p["id"])
            ],
        },
        values,
    )
    body["attribution"] = (
        f"SABR Lahman (CC BY-SA 3.0); provisional prices based on paired {year} simulations. "
        "See docs/DATA_ATTRIBUTION.md."
    )
    write_catalog(
        assets / f"mlb-draft-{year}-v2.json", {"id": identity(body, "draft-catalog"), **body}
    )


if __name__ == "__main__":
    main()
