"""Historical batter and pitching-hand observations from pinned Retrosheet games."""

import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from math import sqrt
from zlib import crc32

from .calibration import write
from .opportunities import FOLDER, archive, plays
from .pitching import KEYS, SCALE, fit_staff
from .sim2 import load
from .simulation import PreparationPolicy, identity
from .skills import player_crosswalk
from .source import DataError

DEST = FOLDER / "matchups"
YEARS = range(2000, 2026)
EVENTS = ("k", "walk", "hr", "single", "double", "triple")


def extract(year):
    groups = defaultdict(Counter)
    missing = 0
    for r in plays(year):
        if r["gametype"] != "regular" or r["pbp"] != "full" or r["pa"] != "1":
            continue
        if not r["gid"] or not r["pitteam"] or not r["batter"]:
            raise DataError("Unidentified plate appearance")
        if r["pithand"] not in ("L", "R"):
            missing += 1
            continue
        fold = crc32(r["gid"].encode()) % 3
        group = groups[fold, r["pitteam"], r["batter"], r["pithand"], r["bathand"]]
        group["pa"] += 1
        events = [key for key in EVENTS if r[key] == "1"]
        if len(events) > 1:
            raise DataError("Ambiguous plate appearance")
        group.update(events)
    write(
        DEST / f"observed-{year}.json",
        dict(
            year=year,
            source=archive(year)[2],
            missing=missing,
            rows=[[*key, dict(c)] for key, c in sorted(groups.items())],
        ),
    )
    print(year, sum(c["pa"] for c in groups.values()), missing, flush=True)


def fit(rows, fold=None):
    teams = defaultdict(Counter)
    left = Counter()
    bats = defaultdict(lambda: defaultdict(Counter))
    for group, club, batter, pitch, side, c in rows:
        if group == fold:
            continue
        teams[club].update(c)
        if pitch == "L":
            left[club] += c["pa"]
        line = bats[batter][pitch]
        line.update(c)
        line[side] += c["pa"]
    # Compare each hitter with himself. Weight by effective sample size.
    eligible = {}
    pool = defaultdict(Counter)
    for batter, hands in bats.items():
        left_line, r = hands["L"], hands["R"]
        if min(left_line["pa"], r["pa"]) < 20:
            continue
        sides = tuple("L" if c["L"] > c["R"] else "R" for c in (left_line, r))
        if sides[0] != sides[1]:
            continue
        if any(c[s] < 0.9 * c["pa"] for c, s in zip((left_line, r), sides, strict=True)):
            continue
        n = left_line["pa"] * r["pa"] / (left_line["pa"] + r["pa"])
        diff = {e: left_line[e] / left_line["pa"] - r[e] / r["pa"] for e in EVENTS}
        eligible[batter] = (sides, n, diff, left_line, r)
        pool[sides]["n"] += n
        for e in EVENTS:
            pool[sides][e] += n * diff[e]
    splits = {}
    for batter, (sides, n, diff, left_line, r) in eligible.items():
        base = pool[sides]
        if base["n"] - n < 150:
            continue
        delta = {}
        for e in EVENTS:
            prior = (base[e] - n * diff[e]) / (base["n"] - n)
            delta[e] = prior
        splits[batter] = (
            left_line["pa"] / (left_line["pa"] + r["pa"]),
            delta,
            left_line + r,
            sides,
        )
    return splits, {k: left[k] / t["pa"] for k, t in teams.items()}, teams


def league_mix(mix, teams):
    return sum(mix[k] * t["pa"] for k, t in teams.items()) / sum(t["pa"] for t in teams.values())


def score(rows, fold):
    splits, mix, teams = fit(rows, fold)
    staffs = fit_staff(teams, list(KEYS))
    lg = league_mix(mix, teams)
    pool = sum(teams.values(), Counter())
    prior = PreparationPolicy("ordinary-out-proxy-v1").prior_pa
    smoothed = {
        b: {e: counts[e] + prior * pool[e] / pool["pa"] for e in ("pa", *EVENTS)}
        for b, (_, _, counts, _) in splits.items()
    }
    gains = Counter()
    for group, club, batter, pitch, _side, c in rows:
        if group != fold or batter not in splits:
            continue
        delta = splits[batter][1]
        counts = smoothed[batter]
        odds = staffs[club]
        total = counts["pa"] + sum(counts[e] * (odds[k] / SCALE - 1) for e, k in KEYS.items())
        for e in EVENTS:
            p = counts[e] * odds.get(KEYS.get(e), SCALE) / SCALE / total
            for mode, x in (("mix", mix[club]), ("known", pitch == "L")):
                shift = max(-p, min(1 - p, (x - lg) * delta[e]))
                gains[mode, e] += shift * (2 * c.get(e, 0) - c["pa"] * (2 * p + shift))
    return gains


def observations(year):
    d = load(DEST / f"observed-{year}.json")
    if d["year"] != year or d["source"] != archive(year)[2] or d["missing"]:
        raise DataError("Incomplete pitching hand coverage")
    return d["rows"]


def publish(year, ids):
    rows = observations(year)
    splits, mix, teams = fit(rows)
    lg = league_mix(mix, teams)
    b = load(FOLDER / f"turns/sim2-{year}.json")
    if len(teams) != 30:
        raise DataError("Missing staff")
    for team, label in zip(b["template"]["opponents"], b["opponentLabels"], strict=True):
        code = team["id"].split(":")[-1]
        key = "ANA" if code == "LAA" else code
        if team["id"] != label["id"] or label["staffCounts"]["pa"] != teams[key]["pa"]:
            raise DataError("Staff mismatch")
        share = mix.pop(key)
        team["environment"]["staff"]["leftDelta"] = round((share - lg) * SCALE)
        label["staffCounts"]["left"] = round(share * teams[key]["pa"])
    exposure = defaultdict(Counter)
    stances = defaultdict(set)
    for _, _, batter, pitch, side, counts in rows:
        exposure[batter][pitch] += counts["pa"]
        stances[batter].add(side)
    cards = {}
    for pid, skill in b["skills"].items():
        k = ids.get(pid)
        if k not in splits:
            if k in exposure and len(stances[k]) == 1:
                side = next(iter(stances[k]))
                if side in ("L", "R", "B"):
                    cards[pid] = dict(
                        bats="S" if side == "B" else side,
                        left=exposure[k]["L"],
                        right=exposure[k]["R"],
                    )
            continue
        ref, delta, counts, sides = splits[k]
        slope = round(delta["walk"] * SCALE)
        if abs(slope) > 100_000:
            raise DataError("Excessive matchup effect")
        skill["platoonWalk"] = slope
        left_count = round(ref * counts["pa"])
        cards[pid] = dict(
            bats=sides[0],
            left=left_count,
            right=counts["pa"] - left_count,
        )
    b["matchups"] = cards
    b["leagueId"] = identity(
        dict(previous=b["leagueId"], skills=b["skills"], teams=b["template"]["opponents"]), "league"
    )
    write(DEST / f"sim2-{year}.json", b)
    return sum("platoonWalk" in skill for skill in b["skills"].values())


def passed(values):
    return values[2021] > 0 and sum(values.values()) > 1.96 * sqrt(
        sum(x * x for x in values.values())
    )


def run():
    totals = defaultdict(dict)
    for year in YEARS:
        rows = observations(year)
        result = Counter()
        for fold in range(3):
            result.update(score(rows, fold))
        for k, v in result.items():
            totals[k][year] = v
    for k, v in totals.items():
        print(
            k,
            sum(v.values()),
            sqrt(sum(x * x for x in v.values())),
            sum(x > 0 for x in v.values()),
            v[2021],
            flush=True,
        )
    if {e for e in EVENTS if all(passed(totals[mode, e]) for mode in ("mix", "known"))} != {"walk"}:
        raise DataError("Review matchup validation")
    ids = player_crosswalk()
    print("supported", sum(publish(year, ids) for year in YEARS))


if __name__ == "__main__":
    DEST.mkdir(exist_ok=True)
    if sys.argv[1:] == ["extract"]:
        with ProcessPoolExecutor(max_workers=3) as pool:
            list(pool.map(extract, YEARS))
    else:
        run()
