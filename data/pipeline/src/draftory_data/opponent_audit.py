"""Build full league releases and the corresponding audit rosters."""

from .calibration import write
from .fielding import FOLDER
from .opponents import TEAM_IDS, select_players
from .opportunities import estimate
from .sim2 import load
from .simulation import identity
from .skills import ppm
from .source import DataError, verify_source
from .tables import read_table
from .valuation import ROOT


def rosters(year, batting, bundle):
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
    return teams


def build(year, batting, names):
    bundle = load(FOLDER / f"lighter/sim2-{year}.json")
    teams = rosters(year, batting, bundle)
    selected = [t for t in teams if t["id"].split(":")[-1] in TEAM_IDS]
    if len(teams) != 30 or selected != bundle["template"]["opponents"]:
        raise DataError("Check reconstructed opponents against release")
    write(FOLDER / f"audit-{year}.json", teams)
    labels = []
    for team in teams:
        row = names[year, team["id"].split(":")[-1]]
        labels.append(dict(id=team["id"], name=row["name"], abbreviation=row["teamIDBR"]))
    template = bundle["template"]
    template.update(modelVersion="full-league-162-v1", opponents=teams)
    used = {b["profileId"] for t in [template["userTeam"], *teams] for b in t["lineup"]}
    by_id = {p["id"]: p for p in bundle["profiles"].values()}
    template["profiles"] = [by_id[key] for key in sorted(used)]
    bundle["opponentLabels"] = labels
    bundle["leagueId"] = identity(
        dict(teams=teams, labels=labels, schedule=template["modelVersion"]), "league"
    )
    write(FOLDER / f"league/sim2-{year}.json", bundle)


if __name__ == "__main__":
    source = ROOT / "data/raw/lahman-2025"
    verify_source(source)
    rows = list(read_table(source, "Batting.csv"))
    names = {(r["yearID"], r["teamID"]): r for _, r in read_table(source, "Teams.csv")}
    for edition in (2016, 2024, 2025):
        build(edition, rows, names)
