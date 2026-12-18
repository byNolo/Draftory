"""Compare clean forces at second with completed ground-ball double plays."""

import json
import re
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from math import sqrt
from zlib import crc32

from .calibration import write
from .opportunities import FOLDER, archive, estimate, plays
from .simulation import identity
from .skills import player_crosswalk
from .source import DataError

DEST = FOLDER / "turns"
YEARS = range(2000, 2026)


def opportunity(r):
    if (
        not r["br1_pre"]
        or r["br2_pre"]
        or r["br3_pre"]
        or r["outs_pre"] not in ("0", "1")
        or r["gametype"] != "regular"
        or r["pbp"] != "full"
        or r["pa"] != "1"
        or r["bip"] != "1"
        or r["ground"] != "1"
        or r["bunt"] == "1"
        or r["roe"] == "1"
        or "E" in r["event"]
        or r["bathand"] not in ("L", "R")
        or r["runs"] != "0"
    ):
        return None
    m = re.match(r"^([13456]?)([46])\(1\)(3?)(?:/|\.|$)", r["event"])
    if not m:
        return None
    feed, pivot, finish = m.groups()
    if r["firstf"] != (feed or pivot) or not r["f4"] or not r["f6"]:
        return None
    made = bool(finish)
    if (r["gdp"] == "1") != made or int(r["outs_post"]) - int(r["outs_pre"]) != 1 + made:
        return None
    if not made and r["br1_post"] != r["batter"]:
        return None
    return [
        crc32(r["gid"].encode()) % 3,
        r["outs_pre"],
        r["bathand"],
        feed or "-",
        pivot,
        r["loc"].rstrip("+-"),
        int(made),
        r["f4"],
        r["f6"],
        r["batter"],
        r["br1_pre"],
    ]


def extract(year):
    rows = [row for r in plays(year) if (row := opportunity(r))]
    write(DEST / f"observed-{year}.json", dict(year=year, source=archive(year)[2], rows=rows))
    print(year, len(rows), flush=True)


def fit(rows, fold=None):
    records = []
    chances = Counter()
    for group, outs, hand, feed, pivot, _loc, made, second, short, *_ in rows:
        if group == fold:
            continue
        context = outs + hand + feed + pivot
        chances[outs] += 1
        for role, pos in [("pivot", pivot), ("feed", feed)]:
            if pos not in ("4", "6"):
                continue
            key = role + pos
            chances[outs + key] += 1
            records.append(
                (False, key + (second if pos == "4" else short), role + context, made, 1)
            )
    return estimate(records, "turn")[0], chances


def score(rows, fold):
    effects, chances = fit(rows, fold)
    baseline = Counter()
    for group, outs, _, _, _, _, made, *_ in rows:
        if group != fold:
            baseline[outs] += made
    gain = Counter()
    for group, outs, _, _, _, _, made, second, short, *_ in rows:
        if group != fold:
            continue
        p = baseline[outs] / chances[outs]
        changes = {
            role + pos: effects.get(role + pos + player, 0)
            * chances[outs + role + pos]
            / chances[outs]
            for role in ("feed", "pivot")
            for pos, player in [("4", second), ("6", short)]
        }
        changes["supported"] = changes["feed6"] + changes["pivot4"]
        for key, d in changes.items():
            gain[key] += (p - made) ** 2 - (p + d - made) ** 2
    return gain


def passed(gains):
    return gains[2021] > 0 and sum(gains.values()) > 1.96 * sqrt(sum(g * g for g in gains.values()))


def publish(year, rows, ids):
    b = json.loads((FOLDER / f"outfield/sim2-{year}.json").read_bytes())
    effects, chances = fit(rows)
    count = Counter()
    for p in b["catalog"]["players"]:
        pid = p["id"]
        key = ids.get(pid)
        if not key:
            continue
        matrix = []
        for pos, role in (("2B", "pivot4"), ("SS", "feed6")):
            value = effects.get(role + key, 0) if pos in p["positions"] else 0
            rates = [round(1_000_000 * value * chances[o + role] / chances[o]) for o in "01"]
            matrix.append(rates)
            if any(rates):
                count[pos] += 1
        if any(any(r) for r in matrix):
            b["skills"][pid]["doublePlay"] = matrix
    b["leagueId"] = identity(dict(previous=b["leagueId"], skills=b["skills"]), "league")
    write(DEST / f"sim2-{year}.json", b)
    return count


def run():
    data = {}
    scores = {}
    for year in YEARS:
        d = json.loads((DEST / f"observed-{year}.json").read_bytes())
        if d["year"] != year or d["source"] != archive(year)[2]:
            raise DataError("Wrong double-play evidence")
        data[year] = d["rows"]
        t = Counter()
        for fold in range(3):
            t.update(score(data[year], fold))
        for role in ("feed6", "pivot4"):
            t["vs" + role] = t["supported"] - t[role]
        scores[year] = t
    enabled = set()
    for key in ("feed4", "feed6", "pivot4", "pivot6", "supported", "vsfeed6", "vspivot4"):
        gains = {y: s[key] for y, s in scores.items()}
        print(
            key,
            sum(gains.values()),
            sqrt(sum(g * g for g in gains.values())),
            sum(g > 0 for g in gains.values()),
            gains[2021],
        )
        if passed(gains):
            enabled.add(key)
    if enabled != {"feed6", "pivot4", "supported", "vsfeed6", "vspivot4"}:
        raise DataError("Review double-play evidence before publication")
    ids = player_crosswalk()
    totals = Counter()
    for year in YEARS:
        totals.update(publish(year, data[year], ids))
    print(totals)


if __name__ == "__main__":
    DEST.mkdir(exist_ok=True)
    if sys.argv[1:] == ["extract"]:
        with ProcessPoolExecutor(max_workers=3) as pool:
            list(pool.map(extract, YEARS))
    else:
        run()
