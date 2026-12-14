"""Prepare versioned Simulation 2.1 bundles without repricing any cards."""

import csv
from collections import Counter
from math import sqrt

from .calibration import write
from .fielding import FOLDER
from .opportunities import POLICY, POSITIONS, estimate
from .sim2 import load
from .source import DataError, verify_source
from .valuation import ROOT

ENABLED = {"advance", "infield", "outfield", "catcher", "opponent"}


def supported(data, skill):
    gains = []
    for year, d in data.items():
        result = estimate(d["rows"][skill], skill, True)[2]
        if year == 2021 and sum(result.values()) <= 0:
            return False
        gains.extend(result.values())
    return sum(gains) > 1.96 * sqrt(sum(x * x for x in gains))


def ppm(rate):
    return round(1_000_000 * rate)


def prepare(year, d, crosswalk):
    bundle = load(FOLDER / f"preview/sim2-{year}.json")
    template = bundle["template"]
    rates = {skill: estimate(d["rows"][skill], skill)[0] for skill in ENABLED}
    c = d["counts"]
    share = {str(i): c[f"zone{i}"] / c["contact"] for i in range(3, 10)}
    skills = {}
    for player in bundle["catalog"]["players"]:
        pid = player["id"]
        key = crosswalk.get(pid, "")
        zones = []
        for i in range(3, 10):
            rate = (
                rates["infield" if i < 7 else "outfield"].get(str(i) + key, 0)
                if POSITIONS[i] in player["positions"] and key
                else 0
            )
            zones.append(ppm(rate * share[str(i)]))
        skills[pid] = dict(
            advance=ppm(rates["advance"].get(key, 0)),
            range=zones,
            catcher=ppm(rates["catcher"].get(key, 0)) if "C" in player["positions"] else 0,
        )
    n2 = c["pa2"] + c["sb3"] + c["cs3"]
    n1 = c["pa1"] + sum(n for _, _, _, _, n in d["rows"]["catcher"])
    env = dict(
        stealThird=ppm(c["sb3"] / n2),
        caughtThird=ppm(c["cs3"] / n2),
        pickoffFirst=ppm(c["po1"] / (n1 + c["po1"])),
        pickoffSecond=ppm(c["po2"] / (n2 + c["po2"])),
        opponentRange=0,
    )
    by_id = {p["id"]: pid for pid, p in bundle["profiles"].items()}
    for team in [template["userTeam"], *template["opponents"]]:
        team["environment"] = env.copy()
        if team is not template["userTeam"]:
            code = team["id"].split(":")[-1]
            team["environment"]["opponentRange"] = ppm(
                rates["opponent"].get(code, 0) * sum(share.values())
            )
        for batter in team["lineup"]:
            batter["skills"] = skills[by_id[batter["profileId"]]]
    template.update(
        schemaVersion="1.6.0", gameSchemaVersion="1.8.0", rulesVersion="opportunity-nine-inning-v1"
    )
    bundle["skills"] = skills
    print(
        year,
        env,
        "advance/range/catcher",
        sum(bool(s["advance"]) for s in skills.values()),
        sum(any(s["range"]) for s in skills.values()),
        sum(bool(s["catcher"]) for s in skills.values()),
        "opponents",
        [t["environment"]["opponentRange"] for t in template["opponents"]],
    )
    write(FOLDER / f"skills/sim2-{year}.json", bundle)


def paired_inputs(year):
    bundle = load(FOLDER / f"skills/sim2-{year}.json")
    for path in (FOLDER / "running").glob(f"{year}-*.json"):
        data = load(path)
        by_id = {p["id"]: p["provenance"]["playerId"] for p in data["profiles"]}
        for team in [data["userTeam"], *data["opponents"]]:
            template = bundle["template"]
            match = next(
                t for t in [template["userTeam"], *template["opponents"]] if t["id"] == team["id"]
            )
            team["environment"] = match["environment"]
            for player in team["lineup"]:
                player["skills"] = bundle["skills"][by_id[player["profileId"]]]
        for key in ("schemaVersion", "gameSchemaVersion", "rulesVersion"):
            data[key] = bundle["template"][key]
        write(FOLDER / "paired" / path.name, data)


def main():
    data = {
        year: load(FOLDER / f"opportunities-{year}.json")
        for year in (2016, 2022, 2023, 2024, 2025, 2021)
    }
    passed = {skill for skill in POLICY if supported(data, skill)}
    if not ENABLED.issubset(passed):
        raise DataError(f"Review failed opportunity checks: {ENABLED - passed}")
    crosswalk = player_crosswalk()
    for year in (2016, 2024, 2025):
        prepare(year, data[year], crosswalk)
        paired_inputs(year)


def player_crosswalk():
    source = ROOT / "data/raw/lahman-2025"
    verify_source(source)
    with (source / "People.csv").open(encoding="utf-8-sig", newline="") as stream:
        people = list(csv.DictReader(stream))
    ids = Counter(p["retroID"] for p in people)
    return {
        "lahman:" + p["playerID"]: p["retroID"]
        for p in people
        if p["retroID"] and ids[p["retroID"]] == 1
    }


if __name__ == "__main__":
    main()
