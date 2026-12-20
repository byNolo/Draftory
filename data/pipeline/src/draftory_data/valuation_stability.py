"""Offline seed sensitivity of the existing season-relative price curve."""

import argparse
import csv
from functools import lru_cache
from itertools import combinations
from math import comb
from random import Random
from statistics import mean

from .reprice import FOLDER, LIGHTER, centered, load, quotes
from .source import DataError


def measurement(year, index):
    tag = ("25", "25-repeat")[index] if index < 2 else f"25-batch-{index}"
    return load(FOLDER / f"valuation{tag}-{year}.json")


def samples(players, batches):
    expected = None
    values = []
    counts = []
    for rows in batches:
        ratings = centered(players, rows)
        layout = {pid: {trial: pos for trial, pos, _ in obs} for pid, obs in rows.items()}
        if expected is None:
            expected = layout
            counts = [len(obs) for obs in rows.values()]
        if layout != expected:
            raise DataError("Mismatched assignments across valuation batches")
        if ratings in values:
            raise DataError("Duplicate valuation batch")
        values.append(ratings)
    return values, counts


def pooled(values, indices):
    # Identical trial coverage means equal batch weights for each player.
    return quotes({pid: mean(values[i][pid] for i in indices) for pid in values[0]}, LIGHTER)


def splits(n, size):
    """Every individual pair at size one. Reuse batches across larger splits only."""
    if size < 1 or 2 * size > n:
        raise ValueError("Two disjoint samples required")
    if size == 1:
        for i, j in combinations(range(n), 2):
            yield (i,), (j,)
        return
    rng = Random(25)
    # First split is prespecified. Ignore permutations within a side and mirrored pairs.
    seen = set()
    order = list(range(n))
    count = min(64, comb(n, size) * comb(n - size, size) // 2)
    while len(seen) < count:
        left = tuple(sorted(order[: 2 * size : 2]))
        right = tuple(sorted(order[1 : 2 * size : 2]))
        key = tuple(sorted((left, right)))
        if key not in seen:
            seen.add(key)
            yield left, right
        rng.shuffle(order)


def differences(a, b, ids):
    return [abs(a[k] - b[k]) for k in ids]


def passes(row):
    return 100 * sum(d <= 1 for d in row) >= 95 * len(row)


def summarize(deltas):
    flat = [d for row in deltas for d in row]
    exact = 100 * flat.count(0) / len(flat)
    within = [100 * sum(x <= 1 for x in row) / len(row) for row in deltas]
    return exact, mean(within), min(within), max(within), mean(flat), max(flat)


def review_table(year, players, values, observations):
    # No catalog writer. The all-batch quote is a research estimate only.
    all_batches = pooled(values, range(len(values)))
    path = FOLDER / f"valuation-stability-{year}-{len(values)}.csv"
    with path.open("w", encoding="utf8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "year",
                "player_id",
                "name",
                "live_credits",
                "batches_per_side",
                "min_quote",
                "max_quote",
                "exact_pct",
                "within_one_pct",
                "all_batches_quote",
            ]
        )
        for i, p in enumerate(players):
            left = [a[i] for a, b in observations]
            right = [b[i] for a, b in observations]
            delta = [abs(a - b) for a, b in zip(left, right, strict=True)]
            writer.writerow(
                [
                    year,
                    p["id"],
                    p["name"],
                    p["price"],
                    len(values) // 2,
                    min(left + right),
                    max(left + right),
                    round(100 * delta.count(0) / len(delta), 2),
                    round(100 * sum(d <= 1 for d in delta) / len(delta), 2),
                    all_batches[p["id"]],
                ]
            )


def study(year, n):
    players = load(FOLDER / f"matchups/sim2-{year}.json")["catalog"]["players"]
    values, counts = samples(players, (measurement(year, i) for i in range(n)))
    ids = [p["id"] for p in players]
    premium = [p["id"] for p in players if p["price"] >= 10]
    print(
        year,
        len(ids),
        "cards,",
        len(premium),
        "priced at least 10,",
        sum(counts),
        "substitutions/batch",
    )
    print(
        "batches min mean max | exact within1 minWithin1 maxWithin1 MAE maxDiff | premium"
        " same metrics | splits passing 95% | first comparison within1"
    )

    @lru_cache(maxsize=256)
    def prices(indices):
        return pooled(values, indices)

    for size in range(1, n // 2 + 1):
        gaps = []
        high = []
        observations = []
        for left, right in splits(n, size):
            a, b = prices(left), prices(right)
            if size == n // 2:
                observations.append(([a[k] for k in ids], [b[k] for k in ids]))
            gaps.append(differences(a, b, ids))
            high.append(differences(a, b, premium))
        print(
            size,
            min(counts) * size,
            round(mean(counts) * size, 2),
            max(counts) * size,
            *(f"{x:.2f}" for x in (*summarize(gaps), *summarize(high))),
            sum(passes(row) for row in gaps),
            len(gaps),
            f"{summarize([gaps[0]])[1]:.2f}",
            flush=True,
        )
        if observations:
            review_table(year, players, values, observations)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("year", type=int)
    parser.add_argument("batches", type=int)
    args = parser.parse_args()
    if args.batches < 2:
        parser.error("At least two batches required")
    study(args.year, args.batches)
