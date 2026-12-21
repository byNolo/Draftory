"""Offline 2025 price curve comparison on fixed valuation samples."""

import sys
from statistics import mean

from .calibration import write
from .reprice import FOLDER, LIGHTER, centered, load, quotes
from .source import DataError
from .valuation_stability import differences, measurement, passes, samples, splits, summarize


def candidates():
    yield "current", LIGHTER
    for ceiling in (30, 24, 20, 18, 16, 15, 14, 13):
        yield f"linear-{ceiling}", LIGHTER[:-2] + ((100, ceiling),)


def report():
    players = load(FOLDER / "matchups/sim2-2025.json")["catalog"]["players"]
    values, _ = samples(players, (measurement(2025, i) for i in range(16)))
    ids = list(values[0])
    premium = [p["id"] for p in players if p["price"] >= 10]

    def ratings(group):
        return {k: mean(values[i][k] for i in group) for k in ids}

    full = ratings(range(16))
    if sys.argv[1:] == ["inputs"]:
        live = centered(players, load(FOLDER / "valuation21-2025.json"))
        prices = {
            f"{variant}-{name}": quotes(scores, curve)
            for variant, scores in (("live", live), ("pooled", full))
            for name, curve in candidates()
        }
        if prices["live-current"] != {p["id"]: p["price"] for p in players}:
            raise DataError("Current prices do not match")
        write(FOLDER / "study-2025.json", prices)
        return
    raw = [(ratings(left), ratings(right)) for left, right in splits(16, 8)]
    for name, curve in candidates():
        costs = quotes(full, curve)
        all_gaps = []
        high = []
        for x, y in raw:
            a, b = quotes(x, curve), quotes(y, curve)
            all_gaps.append(differences(a, b, ids))
            high.append(differences(a, b, premium))
        print(
            name,
            round(mean(costs.values()), 3),
            sum(sorted(costs.values())[-32:]),
            *(round(v, 2) for v in (*summarize(all_gaps), *summarize(high))),
            sum(map(passes, all_gaps)),
            sum(map(passes, high)),
            flush=True,
        )


if __name__ == "__main__":
    report()
