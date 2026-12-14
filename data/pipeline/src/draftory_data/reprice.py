"""Compare rank prices against the old curve with the same 2.1 measurements."""

from collections import defaultdict
from fractions import Fraction
from statistics import mean

from .calibration import write
from .draft_catalog import elite_body
from .fielding import FOLDER
from .pricing import round_half_up
from .sim2 import load
from .simulation import identity
from .source import DataError

POLICY = "mlb-2.1-season-rank-v1"
# Percentile and credits. Follow the typical beta edition, with a broad
# one-credit pool to preserve late choices and a separate superstar tail.
CURVE = (
    (0, 1),
    (8, 1),
    (15, 2),
    (30, 3),
    (50, 4),
    (60, 5),
    (70, 6),
    (80, 7),
    (90, 10),
    (95, 11),
    (98, 13),
    (99, 15),
    (100, 30),
)


LIGHTER = (
    (0, 1),
    (8, 1),
    (15, 2),
    (35, 3),
    (55, 4),
    (65, 5),
    (75, 6),
    (85, 7),
    (93, 9),
    (97, 11),
    (99, 15),
    (100, 30),
)


def quotes(values, curve=CURVE):
    if len(values) < 2:
        raise DataError("Need a distribution of values")
    ranks = defaultdict(list)
    for i, value in enumerate(sorted(values.values())):
        ranks[value].append(i)
    result = {}
    for pid, value in values.items():
        tied = ranks[value]
        pct = Fraction(50 * (tied[0] + tied[-1]), len(values) - 1)
        for (lo, a), (hi, b) in zip(curve, curve[1:], strict=False):
            if pct <= hi:
                result[pid] = round_half_up(a + (pct - lo) * (b - a) / (hi - lo))
                break
    return result


def centered(players, measurements):
    # The reference DH and season differ by trial. Remove the trial mean
    # before averaging so skipped incumbent pairings do not bias a player.
    if set(measurements) != {p["id"] for p in players}:
        raise DataError("Player identities differ")
    trials = {f"{strategy}-{i}" for strategy in ("first", "cheapest", "ops") for i in range(1, 9)}
    groups = defaultdict(list)
    for p in players:
        obs = measurements[p["id"]]
        keys = {k for k, _, _ in obs}
        positions = set(p["positions"]) - {"DH"}
        if (
            len(keys) != len(obs)
            or len(keys) < 16
            or not keys <= trials
            or {pos for _, pos, _ in obs} != (positions or {"DH"})
        ):
            raise DataError("Incomplete or invalid trial coverage")
        for trial, _, diff in obs:
            if type(diff) is not int:
                raise DataError("Invalid run differential")
            groups[trial].append(diff)
    if set(groups) != trials:
        raise DataError("Missing trial")
    avg = {k: Fraction(sum(v), len(v)) for k, v in groups.items()}
    return {pid: mean(diff - avg[k] for k, _, diff in obs) for pid, obs in measurements.items()}


def publish(year):
    bundle = load(FOLDER / f"skills/sim2-{year}.json")
    measured = load(FOLDER / f"valuation21-{year}.json")
    current = bundle.pop("catalog")
    current.pop("id")
    values = centered(current["players"], measured)
    for folder in ("remeasured", "repriced", "lighter"):
        body = elite_body(current, values)
        body["researchMeasurementSha256"] = identity(measured, "measurement").split(":")[1]
        body["attribution"] = "SABR Lahman (CC BY-SA 3.0). Paired Simulation 2.1 run differentials."
        if folder != "remeasured":
            ranks = quotes(values, LIGHTER if folder == "lighter" else CURVE)
            body["pricingPolicy"] = POLICY if folder == "lighter" else "research-steeper"
            for p in body["players"]:
                p["price"] = ranks[p["id"]]
        catalog = dict(body, id=identity(body, "draft-catalog"))
        write(FOLDER / f"{folder}/sim2-{year}.json", dict(bundle, catalog=catalog))
        print(
            year,
            folder,
            len(values),
            sum(map(len, measured.values())),
            round(mean(p["price"] for p in body["players"]), 3),
            flush=True,
        )


if __name__ == "__main__":
    for edition in (2016, 2024, 2025):
        publish(edition)
