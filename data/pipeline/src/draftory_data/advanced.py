"""Build display-only historical stats independently of the simulation publication."""

import csv
import json
from collections import Counter, defaultdict

from .source import DataError, verify_source
from .valuation import ROOT

RAW = ROOT / "data/raw/lahman-2025"
BASE = ROOT / "target/simulation-2"


def records(table):
    with (RAW / f"{table}.csv").open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            year = int(row["yearID"])
            if 2000 <= year <= 2025:
                yield year, row


def counts(row):
    return Counter({k: int(row[k]) for k in "AB H 2B 3B HR BB HBP SF SH SB CS".split()})


def pa(c):
    return sum(c[k] for k in ("AB", "BB", "HBP", "SF", "SH"))


def rates(c):
    on = c["BB"] + c["HBP"]
    bases = c["H"] + c["2B"] + 2 * c["3B"] + 3 * c["HR"]
    return (c["H"] + on) / (c["AB"] + on + c["SF"]), bases / c["AB"]


def adjusted(stints, league):
    total = Counter()
    obp_base = slg_base = park_sum = 0.0
    for c, lg, park in stints:
        total.update(c)
        obp, slg = rates(league[lg])
        obp_base += obp * (pa(c) - c["SH"])
        slg_base += slg * c["AB"]
        park_sum += park * pa(c)
    if not total["AB"] or not park_sum:
        return None
    obp, slg = rates(total)
    return (
        100
        * (obp * (pa(total) - total["SH"]) / obp_base + slg * total["AB"] / slg_base - 1)
        / (park_sum / pa(total))
    )


def main():
    source = verify_source(RAW)
    parks = {(y, r["teamID"]): int(r["BPF"]) / 100 for y, r in records("Teams")}
    league = defaultdict(Counter)
    hitters = defaultdict(list)
    for y, r in records("Batting"):
        c = counts(r)
        lg = (y, r["lgID"])
        league[lg].update(c)
        hitters[y, r["playerID"]].append((c, lg, parks[y, r["teamID"]]))
    out = BASE / "advanced"
    out.mkdir(exist_ok=True)
    for year in range(2000, 2026):
        catalog = json.loads((BASE / f"pitching/sim2-{year}.json").read_bytes())["catalog"]
        players = {}
        for player in catalog["players"]:
            key = (year, player["id"].removeprefix("lahman:"))
            stints = hitters[key]
            if sum(pa(c) for c, _, _ in stints) != player["pa"]:
                raise DataError(f"Unmatched batting record {key}")
            ops = adjusted(stints, league)
            players[player["id"]] = {"opsPlus": None if ops is None else round(ops)}
        payload = dict(version=1, year=year, source=source, players=players)
        (out / f"stats-{year}.json").write_bytes(
            json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
        )
        print(year, len(players))


if __name__ == "__main__":
    main()
