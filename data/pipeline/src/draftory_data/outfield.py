"""Rebuild clean single-runner opportunities from pinned Retrosheet plays."""

import json
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from math import sqrt
from zlib import crc32

from .calibration import write
from .opportunities import FOLDER, advance, archive, estimate, plays
from .simulation import identity
from .skills import player_crosswalk
from .source import DataError

DEST = FOLDER / "outfield"


def extract(year):
    rows = []
    for r in plays(year):
        if (
            (r["single"] != "1" and r["double"] != "1")
            or r["br3_pre"]
            or bool(r["br1_pre"]) == bool(r["br2_pre"])
        ):
            continue
        if (
            r["gametype"] != "regular"
            or r["pbp"] != "full"
            or r["pa"] != "1"
            or r["bip"] != "1"
            or r["bunt"] == "1"
            or r["roe"] == "1"
            or "/E" in r["event"]
            or "(E" in r["event"]
        ):
            continue
        base = 1 if r["br1_pre"] else 2
        extra = advance(r, base)
        if extra is None:
            continue
        fold = crc32(r["gid"].encode()) % 3
        pos = r["firstf"]
        context = r["outs_pre"] + str(base) + r["single"] + pos
        rows.append([fold, r[f"br{base}_pre"], context, int(extra), *[r["f" + i] for i in "789"]])
    write(DEST / f"observed-{year}.json", dict(year=year, source=archive(year)[2], rows=rows))
    print(year, len(rows), flush=True)


def fit(rows, fold=None):
    arms = []
    runners = []
    counts = Counter()
    for group, runner, context, extra, *fielders in rows:
        if fold == group:
            continue
        pos = context[3:]
        runners.append((False, runner, context, extra, 1))
        counts[context[:3]] += 1
        if pos in ("7", "8", "9"):
            subject = fielders[int(pos) - 7]
            if subject:
                arms.append((False, subject, context, 1 - extra, 1))
                counts[context] += 1
    ratings = estimate(arms, "arm")[0]
    speed = estimate(runners, "advance")[0]
    shares = {
        ctx: counts[ctx] / counts[ctx[:3]] for ctx in counts if len(ctx) == 4 and ctx[3] in "789"
    }
    return speed, ratings, shares


def score(rows, fold):
    speed, ratings, shares = fit(rows, fold)
    hits = Counter()
    totals = Counter()
    for group, _runner, context, extra, *_fielders in rows:
        if group != fold:
            hits[context[:3]] += extra
            totals[context[:3]] += 1
    gains = Counter()

    runs = Counter()
    for group, runner, context, extra, *fielders in rows:
        ctx = context[:3]
        if group != fold or totals[ctx] < 20:
            continue
        p = hits[ctx] / totals[ctx]
        q = min(1, max(0, p + speed.get(runner, 0)))
        runs[runner] += (extra - p) ** 2 - (extra - q) ** 2
        arm = sum(
            ratings.get(k, 0) * shares.get(ctx + str(i), 0) for i, k in enumerate(fielders, 7)
        )
        # Conservative quarter strength after the exploratory full-strength fit failed.
        adjusted = min(1, max(0, p + speed.get(runner, 0) - arm / 4))
        gains[tuple(fielders)] += (extra - q) ** 2 - (extra - adjusted) ** 2
    return sum(gains.values()), sum(runs.values())


def contributions(rating, shares, positions):
    return [
        [
            round(1_000_000 * rating * shares.get(str(outs) + event + str(i), 0) / 4)
            if pos in positions
            else 0
            for outs in range(3)
            for event in ("11", "10", "21")
        ]
        for i, pos in enumerate(("LF", "CF", "RF"), 7)
    ]


def publish(year, rows, crosswalk):
    speed, ratings, shares = fit(rows)
    b = json.loads((FOLDER / f"pitching/sim2-{year}.json").read_bytes())
    changed = 0
    for p in b["catalog"]["players"]:
        pid = p["id"]
        k = crosswalk.get(pid, "")
        skill = b["skills"][pid]
        skill["advance"] = round(1_000_000 * speed.get(k, 0))
        arms = contributions(ratings.get(k, 0), shares, p["positions"])
        if any(any(slot) for slot in arms):
            skill["outfieldArm"] = arms
            changed += 1
    by_profile = {
        profile["id"]: b["skills"][pid]["advance"]
        for pid, profile in b["profiles"].items()
        if pid in b["skills"]
    }
    template = b["template"]
    for team in [template["userTeam"], *template["opponents"]]:
        for batter in team["lineup"]:
            batter["skills"]["advance"] = by_profile[batter["profileId"]]
    b["leagueId"] = identity(dict(previous=b["leagueId"], skills=b["skills"]), "league")
    write(DEST / f"sim2-{year}.json", b)
    return changed


def run():
    years = range(2000, 2026)
    data = {}
    scores = []
    for year in years:
        d = json.loads((DEST / f"observed-{year}.json").read_bytes())
        if d["year"] != year or d["source"] != archive(year)[2]:
            raise DataError("Outfield publication source mismatch")
        data[year] = d["rows"]
        scores.append([sum(v) for v in zip(*(score(d["rows"], i) for i in range(3)), strict=True)])
    for label, gains in zip(("arm", "runner"), zip(*scores, strict=True), strict=True):
        norm = sqrt(sum(g * g for g in gains))
        print(label, sum(gains), norm, sum(g > 0 for g in gains), gains[21])
        if gains[21] <= 0 or sum(gains) <= 1.96 * norm:
            raise DataError(f"Insufficient validation for {label}")
    crosswalk = player_crosswalk()
    print("rated", sum(publish(year, data[year], crosswalk) for year in years))


if __name__ == "__main__":
    DEST.mkdir(exist_ok=True)
    if sys.argv[1:] == ["extract"]:
        with ProcessPoolExecutor(max_workers=3) as pool:
            list(pool.map(extract, range(2000, 2026)))
    else:
        run()
