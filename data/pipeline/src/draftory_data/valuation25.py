"""Read-only comparison of existing 2.1 prices and replicated 2.5 valuations."""

import sys
from statistics import mean

from .reprice import FOLDER, LIGHTER, centered, load, quotes
from .source import DataError


def compare(players, original, first, repeat):
    values = [centered(players, sample) for sample in (original, first, repeat)]
    for pid in original:
        expected = {key: pos for key, pos, _ in original[pid]}
        for sample in (first, repeat):
            if {key: pos for key, pos, _ in sample[pid]} != expected:
                raise DataError("Trial or position mismatch")
    previous, a, b = (quotes(v, LIGHTER) for v in values)
    if previous != {p["id"]: p["price"] for p in players}:
        raise DataError("Original ratings do not reproduce live prices")
    pooled = quotes({pid: (values[1][pid] + values[2][pid]) / 2 for pid in previous}, LIGHTER)
    return previous, a, b, pooled


def report(year):
    players = load(FOLDER / f"matchups/sim2-{year}.json")["catalog"]["players"]
    inputs = [load(FOLDER / f"valuation{tag}-{year}.json") for tag in ("21", "25", "25-repeat")]
    live, a, b, pooled = compare(players, *inputs)
    print(year, len(players), "cards,", sum(map(len, inputs[0].values())), "substitutions per run")
    for label, x, y in [
        ("original vs first", live, a),
        ("original vs repeat", live, b),
        ("first vs repeat", a, b),
        ("original vs pooled", live, pooled),
    ]:
        diff = [y[k] - x[k] for k in live]
        print(
            label,
            "equal, up, down, absolute 2+, mean absolute difference",
            diff.count(0),
            sum(d > 0 for d in diff),
            sum(d < 0 for d in diff),
            sum(abs(d) >= 2 for d in diff),
            round(mean(map(abs, diff)), 3),
        )
    names = {p["id"]: p["name"] for p in players}
    for sign in (1, -1):
        ids = [k for k in live if min(sign * (a[k] - live[k]), sign * (b[k] - live[k])) >= 2]
        print("both runs", sign, "by at least two", len(ids))
        for pid in sorted(ids, key=lambda k: sign * (live[k] - pooled[k]))[:10]:
            print(names[pid], live[pid], a[pid], b[pid], pooled[pid])


if __name__ == "__main__":
    report(int(sys.argv[1]))
