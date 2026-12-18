"""Draftory historical position-player WAR estimate. No simulation inputs are modified."""

from collections import Counter, defaultdict

from .source import DataError

POSITIONS = ("1B", "2B", "3B", "SS", "LF", "CF", "RF")
POSITION_RUNS = dict(zip(POSITIONS, (-12.5, 2.5, 2.5, 7.5, -7.5, 2.5, -7.5), strict=True), C=12.5)


def batting_value(c):
    singles = c["H"] - c["2B"] - c["3B"] - c["HR"]
    return (
        0.69 * c["BB"]
        + 0.72 * c["HBP"]
        + 0.89 * singles
        + 1.27 * c["2B"]
        + 1.62 * c["3B"]
        + 2.1 * c["HR"]
    )


def running_value(c):
    return 0.2 * c["SB"] - 0.4 * c["CS"]


def defense_tables(records):
    lines = defaultdict(list)
    chances = defaultdict(Counter)
    for table in ("Fielding", "FieldingOFsplit"):
        for y, row in records(table):
            pos = row["POS"]
            # Use split outfield records exactly once. Pitching is excluded.
            if pos not in POSITION_RUNS:
                continue
            key = y, row["playerID"]
            errors = int(row["E"])
            plays = int(row["PO"]) + int(row["A"]) + errors
            chances[y, pos].update(plays=plays, errors=errors)
            lines[key].append((pos, int(row["InnOuts"]), plays, errors))
    dh = Counter()
    for y, row in records("Appearances"):
        dh[y, row["playerID"]] += int(row["G_dh"])
    return lines, chances, dh


def field_runs(key, tables, skills, contacts_per_game):
    lines, chances, dh = tables
    value = -17.5 * dh[key] / 162
    for pos, outs, plays, errors in lines[key]:
        games = outs / 27
        expected = chances[key[0], pos]
        value += games * POSITION_RUNS[pos] / 162
        value += 0.75 * (plays * expected["errors"] / expected["plays"] - errors)
        if pos in POSITIONS:
            # Range is the change in out probability per bases-empty single/out.
            rate = skills["range"][POSITIONS.index(pos)] / 1_000_000
            value += 0.75 * games * contacts_per_game * rate
    return value


def estimate(stints, league, defense, pa, runs_per_pa, runs_per_win, replacement):
    runs = defense
    for c, lg, park in stints:
        pool = league[lg]
        n = pa(c)
        if not n:
            continue
        fraction = n / pa(pool)
        runs += (batting_value(c) - fraction * batting_value(pool)) / 1.2
        runs += running_value(c) - fraction * running_value(pool)
        runs += n * ((1 - park) * runs_per_pa + replacement)
    if runs_per_win <= 0:
        raise DataError("Invalid run environment")
    return round(runs / runs_per_win, 1) or 0.0
