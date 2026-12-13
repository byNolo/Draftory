"""Season-specific, standalone second-base attempts with first occupied alone."""

import csv
import json
from collections import Counter, defaultdict
from importlib.resources import files

from .calibration import write
from .fielding import FOLDER
from .retrosheet import zip_rows
from .source import DataError, digest, verify_source
from .valuation import ROOT


def event(row):
    if (
        row["gametype"] != "regular"
        or row["pbp"] != "full"
        or not row["br1_pre"]
        or row["br2_pre"]
        or row["br3_pre"]
    ):
        return None
    if row["pa"] == "1":
        return "hold"
    if (
        row["sb2"] == "1"
        and row["event"].startswith("SB2")
        and row["br2_post"] == row["br1_pre"]
        and row["outs_post"] == row["outs_pre"]
    ):
        return "sb"
    if (
        row["cs2"] == "1"
        and row["event"].startswith("CS2")
        and int(row["outs_post"]) == int(row["outs_pre"]) + 1
        and not any(row[f"br{i}_post"] for i in (1, 2, 3))
    ):
        return "cs"
    return None


def rates(counts, league):
    # Estimate joint probabilities per opportunity. Sparse samples use the year baseline.
    n = sum(counts.values())
    observed = n >= 50
    return dict(
        observed=observed,
        opportunities=n,
        **{
            k: round(
                1000000
                * (
                    (counts[k] + 50 * league[k] / sum(league.values())) / (n + 50)
                    if observed
                    else league[k] / sum(league.values())
                )
            )
            for k in ("sb", "cs")
        },
    )


def main():
    source = ROOT / "data/raw/lahman-2025"
    verify_source(source)
    with (source / "People.csv").open(encoding="utf-8-sig", newline="") as stream:
        people = list(csv.DictReader(stream))
    ids = Counter(p["retroID"] for p in people)
    crosswalk = {
        "lahman:" + p["playerID"]: p["retroID"]
        for p in people
        if p["retroID"] and ids[p["retroID"]] == 1
    }
    for lock in json.loads(
        files("draftory_data").joinpath("resources/running.lock.json").read_bytes()
    ):
        year = lock["year"]
        folder = (
            ROOT
            / "data/raw"
            / ("retrosheet-defense-2024" if year == 2024 else "retrosheet-running")
        )
        path = folder / f"{year}plays.zip"
        if path.stat().st_size != lock["sizeBytes"] or digest(path) != lock["sha256"]:
            raise DataError("Unverified running source")
        counts = defaultdict(Counter)
        league = Counter()
        for row in zip_rows(folder, path.name, f"{year}plays.csv", headers=True):
            kind = event(row)
            if kind:
                counts[row["br1_pre"]][kind] += 1
                league[kind] += 1
        bundle = json.loads((FOLDER / f"mapping-{year}.json").read_bytes())
        profiles = {pid: rates(counts[crosswalk.get(pid)], league) for pid in bundle["records"]}
        write(
            FOLDER / f"running-{year}.json",
            dict(year=year, source=lock, league=league, profiles=profiles),
        )
        print(year, league, sum(p["observed"] for p in profiles.values()), len(profiles))
        for file in (FOLDER / "fielding").glob(f"{year}-*.json"):
            value = json.loads(file.read_bytes())
            by_id = {p["id"]: p["provenance"]["playerId"] for p in value["profiles"]}
            for team in [value["userTeam"], *value["opponents"]]:
                for batter in team["lineup"]:
                    batter["running"] = profiles[by_id[batter["profileId"]]]
            value.update(
                schemaVersion="1.5.0",
                gameSchemaVersion="1.7.0",
                rulesVersion="steal-second-nine-inning-v1",
            )
            write(FOLDER / "running" / file.name, value)


if __name__ == "__main__":
    main()
