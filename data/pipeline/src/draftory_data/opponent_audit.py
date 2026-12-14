"""Reconstruct all clubs for offline schedule sensitivity checks only."""

from .calibration import write
from .fielding import FOLDER
from .opponents import TEAM_IDS, select_players
from .opportunities import estimate
from .sim2 import load
from .skills import ppm
from .source import DataError, verify_source
from .tables import read_table
from .valuation import ROOT


def build(year, batting):
    bundle = load(FOLDER / f"lighter/sim2-{year}.json")
    d = load(FOLDER / f"opportunities-{year}.json")
    rates = estimate(d["rows"]["opponent"], "opponent")[0]
    counts = d["counts"]
    share = sum(counts[f"zone{i}"] / counts["contact"] for i in range(3, 10))
    teams = []
    for code in sorted({r["teamID"] for _, r in batting if r["yearID"] == year}):
        tid = f"representative:{year}:{code}"
        environment = bundle["template"]["userTeam"]["environment"].copy()
        environment["opponentRange"] = ppm(rates["ANA" if code == "LAA" else code] * share)
        lineup = []
        for p, _ in select_players(bundle["catalog"]["players"], batting, code, year):
            pid = p["id"]
            lineup.append(
                dict(
                    id=f"{tid}:{pid}",
                    profileId=bundle["profiles"][pid]["id"],
                    running=bundle["running"][pid],
                    skills=bundle["skills"][pid],
                )
            )
        teams.append(dict(id=tid, environment=environment, lineup=lineup))
    selected = [t for t in teams if t["id"].split(":")[-1] in TEAM_IDS]
    if len(teams) != 30 or selected != bundle["template"]["opponents"]:
        raise DataError("Check reconstructed opponents against release")
    write(FOLDER / f"audit-{year}.json", teams)


if __name__ == "__main__":
    source = ROOT / "data/raw/lahman-2025"
    verify_source(source)
    rows = list(read_table(source, "Batting.csv"))
    for edition in (2016, 2024, 2025):
        build(edition, rows)
