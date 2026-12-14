"""Season-specific opposing staff research from verified Retrosheet plays."""

import sys
from collections import Counter, defaultdict
from math import sqrt
from statistics import mean, stdev, variance
from zlib import crc32

from .calibration import write
from .fielding import FOLDER
from .opportunities import archive, plays
from .sim2 import load
from .simulation import identity
from .source import DataError

EVENTS = ("k", "walk", "hr")


def extract(year):
    # Keep entire games together. Never select on who won the game.
    groups = defaultdict(Counter)
    for row in plays(year):
        if row["gametype"] != "regular" or row["pbp"] != "full" or row["pa"] != "1":
            continue
        events = [key for key in EVENTS if row[key] == "1"]
        if len(events) > 1 or not row["pitteam"] or not row["gid"]:
            raise DataError("Invalid pitching observation")
        fold = crc32(row["gid"].encode()) % 3
        group = groups[fold, row["pitteam"]]
        group["pa"] += 1
        group.update(events)
    if len(groups) != 90:
        raise DataError("Expected three groups for each MLB team")
    write(
        FOLDER / f"staff-{year}.json",
        dict(
            year=year,
            source=archive(year)[2],
            rows=[[fold, team, dict(counts)] for (fold, team), counts in sorted(groups.items())],
        ),
    )
    print(year, sum(c["pa"] for c in groups.values()), flush=True)


KEYS = dict(k="strikeout", walk="walk", hr="homeRun")
SCALE = 1_000_000


def split(rows, holdout=None):
    fit, test = defaultdict(Counter), defaultdict(Counter)
    for fold, code, counts in rows:
        (test if fold == holdout else fit)[code].update(counts)
    return fit, test


def estimate(teams, key):
    # Estimate between-club variance after removing binomial sampling noise.
    total = sum(teams.values(), Counter())
    p = total[key] / total["pa"]
    if not 0 < p < 1:
        raise DataError("No league variation")
    noise = p * (1 - p)
    between = max(
        0,
        variance(c[key] / c["pa"] for c in teams.values())
        - noise * mean(1 / c["pa"] for c in teams.values()),
    )
    return p, {
        code: p + (c[key] - p * c["pa"]) * between / (noise + c["pa"] * between)
        for code, c in teams.items()
    }


def fit_staff(teams, enabled):
    fitted = {k: estimate(teams, k) for k in enabled}
    base = 1 - sum(v[0] for v in fitted.values())
    result = {}
    for code in teams:
        rest = 1 - sum(v[1][code] for v in fitted.values())
        result[code] = {
            KEYS[k]: round(SCALE * fitted[k][1][code] / fitted[k][0] * base / rest)
            if k in fitted
            else SCALE
            for k in EVENTS
        }
        if not all(500000 <= v <= 1500000 for v in result[code].values()):
            raise DataError(f"Unreviewed staff effect {code} {result[code]}")
    return result


def validate(samples, enabled):
    gains = {k: [] for k in enabled}
    for rows in samples:
        score = Counter()
        for fold in range(3):
            train, test = split(rows, fold)
            ratings = fit_staff(train, enabled)
            base = {k: estimate(train, k)[0] for k in enabled}
            for code, obs in test.items():
                odds = ratings[code]
                adj = {k: base[k] * odds[KEYS[k]] / SCALE for k in enabled}
                scale = 1 - sum(base.values()) + sum(adj.values())
                for key, p in base.items():
                    q = adj[key] / scale
                    score[key] += (q - p) * (2 * obs[key] - obs["pa"] * (p + q))
        for k in enabled:
            gains[k].append(score[k])
    return gains


def approved(gains):
    return mean(gains) > 1.96 * stdev(gains) / sqrt(len(gains))


def publish(year, rows, enabled):
    b = load(FOLDER / f"league/sim2-{year}.json")
    counts, _ = split(rows)
    ratings = fit_staff(counts, enabled)
    t = b["template"]
    if b["catalog"]["year"] != year or len(t["opponents"]) != 30:
        raise DataError("Unexpected season")
    for club, label in zip(t["opponents"], b["opponentLabels"], strict=True):
        if label["id"] != club["id"]:
            raise DataError("Mismatched club label")
        code = club["id"].split(":")[-1]
        key = "ANA" if code == "LAA" else code
        club["environment"]["staff"] = ratings.pop(key)
        label["staffCounts"] = dict(counts[key])
    if ratings:
        raise DataError("Unmatched pitching team")
    t["pitchingEnvironment"]["mode"] = "opponentStaffV1"
    b["leagueId"] = identity(
        dict(
            teams=t["opponents"],
            labels=b["opponentLabels"],
            schedule=t["modelVersion"],
            pitching=t["pitchingEnvironment"],
        ),
        "league",
    )
    dest = FOLDER / f"pitching/sim2-{year}.json"
    staged = dest.with_suffix(".tmp")
    write(staged, b)
    staged.replace(dest)


def run():
    samples = {}
    for year in range(2000, 2026):
        data = load(FOLDER / f"staff-{year}.json")
        if data["year"] != year or data["source"] != archive(year)[2]:
            raise DataError("Pitching archive mismatch")
        samples[year] = data["rows"]
    enabled = []
    for key in EVENTS:
        gains = validate(samples.values(), [key])[key]
        print(
            key,
            "seasons improved",
            sum(x > 0 for x in gains),
            "gain",
            mean(gains),
            "margin",
            1.96 * stdev(gains) / sqrt(len(gains)),
        )
        if approved(gains):
            enabled.append(key)
    if not enabled:
        raise DataError("No supported effects")
    for key, gains in validate(samples.values(), enabled).items():
        print("combined", key, mean(gains), 1.96 * stdev(gains) / sqrt(len(gains)))
        if not approved(gains):
            raise DataError("Combined pitching validation failed")
    for year, rows in samples.items():
        publish(year, rows, enabled)


if __name__ == "__main__":
    if len(sys.argv) == 1:
        run()
    for arg in sys.argv[1:]:
        extract(int(arg))
