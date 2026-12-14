"""Build additional editions with the existing Simulation 2.1 preparation policies."""

import json
import subprocess
import sys
from collections import Counter, defaultdict
from dataclasses import replace

from . import defense_coverage, fielding, opponent_audit, opportunities, skills
from .calibration import write
from .draft_research import POLICIES, POSITIONS, eligibility
from .era_publications import YEARS
from .fielding import FOLDER
from .normalize import Dataset
from .opponents import TEAM_IDS
from .profiles import ProfileRequest, generate_profile
from .reprice import LIGHTER, publish, quotes
from .running import rates
from .sacrifices import SacrificePolicy, league_context, prepare_profile
from .sim2 import load
from .simulation import identity
from .source import DataError, canonical_bytes
from .tables import read_table
from .valuation import ROOT, load_publication

SOURCE = ROOT / "data/raw/lahman-2025"


def catalog(year):
    players, m = load_publication(
        ROOT / f"data/processed/d1-{year}", ROOT / "infra/d1/migrations", year
    )
    meta = m["metadata"]
    return dict(
        year=year,
        schemaVersion="2.0.0",
        defaultBudget=65,
        datasetId=m["datasetId"],
        sourceId=meta["sourceId"],
        profilePolicyId=meta["policy"]["id"],
        contextId=meta["context"]["id"],
        sourceSqlSha256=m["sqlSha256"],
        eligibilityPolicy="observed-10-universal-dh-v1",
        players=[
            dict(
                id=p["id"],
                name=p["name"],
                profileId=p["profile"]["id"],
                pa=p["pa"],
                positions=list(eligibility(p, POLICIES[3])),
                games={pos: p["appearances"].get(pos) for pos in POSITIONS},
            )
            for p in players
        ],
    )


def prepare(year, current, dataset, batting, crosswalk):
    d = load(FOLDER / f"opportunities-{year}.json")
    league = Counter()
    for line in d["running"].values():
        league.update(line)
    data = replace(
        dataset,
        batting=[s for s in dataset.batting if s.year == year and s.league_id in ("AL", "NL")],
    )
    policy = SacrificePolicy()
    context = league_context(data, policy, year)
    field = load(FOLDER / f"mapping-{year}.json")
    if field["datasetId"] != current["datasetId"] or field["model"]["year"] != year:
        raise DataError("Fielding source differs from batting edition")
    histories = {}
    stints = defaultdict(list)
    for s in data.batting:
        stints[s.player_id].append(
            dict(stint=s.stint, teamId=s.team_id, leagueId=s.league_id, counts=s.counts)
        )
    profiles, running, ops = {}, {}, {}
    for p in current["players"]:
        pid = p["id"]
        req = ProfileRequest(pid, "aggregate", ("AL", "NL"), year, year)
        raw = json.loads(canonical_bytes(generate_profile(data, req)))
        profile = prepare_profile(raw, data, policy, context)["preparedProfile"]
        profiles[pid] = profile
        for record in field["records"][pid].values():
            record["battingProfileId"] = profile["id"]
            record["id"] = identity(record, "defense")
        running[pid] = rates(Counter(d["running"].get(crosswalk.get(pid), {})), league)
        histories[pid] = dict(id=pid, year=year, profileId=p["profileId"], stints=stints[pid])
        line = Counter()
        for stint in stints[pid]:
            if any(
                stint["counts"].get(k) is None
                for k in ("AB", "H", "BB", "HBP", "2B", "3B", "HR", "SF")
            ):
                raise DataError("Missing reference batting counts")
            line.update({k: v for k, v in stint["counts"].items() if v is not None})
        ab, h, bb = line["AB"], line["H"], line["BB"] + line["HBP"]
        ops[pid] = (h + bb) / (ab + bb + line["SF"]) + (
            h + line["2B"] + 2 * line["3B"] + 3 * line["HR"]
        ) / ab
    # Only the reference rosters need preliminary costs. Final quotes always use paired Rust runs.
    costs = quotes(ops, LIGHTER)
    for p in current["players"]:
        p["price"] = costs[p["id"]]
    current["id"] = identity(current, "draft-catalog")
    template = load(ROOT / "data/fixtures/sacrifice-season-2024-v1.json")
    team = f"draft:{year}"
    template.update(
        detail="summary",
        games=162,
        seed="10",
        userLineupKind="synthetic",
        opponentSetKind="reconstructedFixedLineups",
        opponents=[],
        profiles=[],
        userTeam=dict(id=team, lineup=[]),
        pitchingEnvironment=dict(mode="leagueAverage", contextId=context["id"]),
    )
    template["config"]["defense"] = dict(
        schemaVersion="1.0.0",
        model=field["model"],
        supplementId=field["id"],
        datasetId=field["datasetId"],
        teamId=team,
        assignments=[dict(position=pos) for pos in fielding.POSITIONS],
    )
    bundle = dict(
        template=template,
        catalog=current,
        catalogId=current["id"],
        profiles=profiles,
        field=field["records"],
        running=running,
        history=histories,
        source=opportunities.archive(year)[2],
    )
    write(FOLDER / f"preview/sim2-{year}.json", bundle)
    skills.prepare(year, d, crosswalk)
    path = FOLDER / f"skills/sim2-{year}.json"
    bundle = load(path)
    teams = opponent_audit.rosters(year, batting, bundle)
    bundle["template"]["opponents"] = [t for t in teams if t["id"].split(":")[-1] in TEAM_IDS]
    write(path, bundle)
    subprocess.run(
        ["node", "--experimental-strip-types", "scripts/era-references.mjs", str(year)],
        cwd=ROOT,
        check=True,
    )


def main(stage, years):
    if not years or not set(years) <= set(YEARS):
        raise DataError("Expected additional MLB years")
    if stage == "extract":
        for year in years:
            opportunities.extract(year, True)
    elif stage == "field":
        defense_coverage.main(fielding.export, {year: catalog(year) for year in years})
    elif stage == "prepare":
        dataset = Dataset.load(SOURCE)
        dataset.validate_relationships()
        crosswalk = skills.player_crosswalk()
        batting = list(read_table(SOURCE, "Batting.csv"))
        for year in years:
            prepare(year, catalog(year), dataset, batting, crosswalk)
    elif stage == "value":
        for year in years:
            subprocess.run(
                [str(ROOT / "target/release/examples/value_drafts"), str(year), "--phase2"],
                cwd=ROOT,
                check=True,
            )
    elif stage == "finish":
        names = {(r["yearID"], r["teamID"]): r for _, r in read_table(SOURCE, "Teams.csv")}
        batting = list(read_table(SOURCE, "Batting.csv"))
        for year in years:
            publish(year)
            opponent_audit.build(year, batting, names)
    else:
        raise DataError("Unknown stage")


if __name__ == "__main__":
    main(sys.argv[1], [int(y) for y in sys.argv[2:]] or YEARS)
