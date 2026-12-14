"""Audit full-PA error/out pair support and eligible fielding samples before rating."""

import json
from collections import Counter

from . import retrosheet
from .defense import POSITIONS, SCALE, baseline, effect, event_audit, verify_dev
from .defense_research import aggregate_fielding
from .source import DataError, verify_source
from .tables import read_table
from .transitions import conservative
from .valuation import ROOT


def check_pairs(model, observations):
    cells = {(c["outs"], c["baseMask"]): c for c in model["cells"] if c["event"] == "otherContact"}
    counts = Counter()
    for (outs, mask, index, position), count in observations.items():
        cell = cells[outs, mask]
        choices = cell["choices"]
        error = choices[index]
        hold = conservative("otherContact", outs, mask)[0]
        ordinary = [
            c
            for c in choices
            if tuple(c["destinations"]) == hold and not c.get("reach") and not any(c["rbi"])
        ]
        if len(ordinary) != 1 or error.get("reach") != "error":
            raise DataError("Ambiguous or missing error/out pair")
        for choice in [error, ordinary[0]]:
            if choice["weight"] <= 0 or choice.get("runnerPlay") or choice.get("sacrifice"):
                raise DataError("Unsupported error/out choice")
        counts[POSITIONS[position - 2]] += count
    return counts


def verify_weights(model, observations, supported, maxima):
    """Bound all eligible infield combinations, including mutually exclusive assignments."""
    cells = {(c["outs"], c["baseMask"]): c for c in model["cells"] if c["event"] == "otherContact"}
    allocated, increases = Counter(), Counter()
    for (outs, mask, index, position), count in observations.items():
        pos = POSITIONS[position - 2]
        if pos not in supported:
            continue
        cell = cells[outs, mask]
        weight = count * SCALE // cell["observations"]
        allocated[outs, mask, index] += weight
        if not weight or allocated[outs, mask, index] > cell["choices"][index]["weight"]:
            raise DataError("Attributed mass exceeds error support")
        increases[outs, mask] += max(0, weight * maxima[pos] // SCALE - weight)
    for (outs, mask), increase in increases.items():
        hold = conservative("otherContact", outs, mask)[0]
        ordinary = next(
            c
            for c in cells[outs, mask]["choices"]
            if tuple(c["destinations"]) == hold and not c.get("reach")
        )
        if increase >= ordinary["weight"]:
            raise DataError("Worst-case error increase exhausts ordinary outs")
    return len(allocated)


def main(export=None, catalogs=None):
    source = ROOT / "data/raw/lahman-2025"
    verify_source(source)
    retro = ROOT / "data/raw/retrosheet-m4"
    dev = ROOT / "data/raw/retrosheet-defense-2024"
    retrosheet.verify(retro)
    verify_dev(dev)
    model = json.loads((ROOT / "data/fixtures/sacrifice-season-2024-v1.json").read_bytes())[
        "config"
    ]["contextualModel"]
    # Old error reaches keep their geometry. Re-resolve indexes against the new joint table.
    training = Counter()
    components = Counter()
    for year in (2022, 2023, 2024):
        counts, observations = event_audit(dev if year == 2024 else retro, year, model)
        paired = check_pairs(model, observations)
        if year != 2024:
            training.update(paired)
            components.update(observations)
        print(year, dict(paired), "unpaired", counts.get("noSupportedPair", 0))
    supported = [pos for pos in POSITIONS if training[pos] >= 50]
    print("Training", dict(training), "supported", supported)
    lines = aggregate_fielding(
        {name: list(read_table(source, name)) for name in ("Fielding.csv", "FieldingOFsplit.csv")}
    )
    lookup = {(line.player, line.year, line.position): line for line in lines}
    for year in (2025, 2024, 2016) if catalogs is None else catalogs:
        folder = ROOT / ("apps/web/src/generated" if year == 2016 else "data/publications")
        catalog = (
            json.loads((folder / f"mlb-draft-{year}-v2.json").read_bytes())
            if catalogs is None
            else catalogs[year]
        )
        maxima = dict.fromkeys(supported, SCALE)
        for pos in supported:
            reference = baseline(lines, year, pos)
            samples = Counter()
            for player in catalog["players"]:
                if pos in player["positions"]:
                    line = lookup.get((player["id"].removeprefix("lahman:"), year, pos))
                    status, ratio = effect(line, reference)
                    maxima[pos] = max(maxima[pos], ratio)
                    samples[status] += 1
            print(year, pos, dict(samples))
        print(year, "checked error choices", verify_weights(model, components, supported, maxima))
        if export:
            export(catalog, model, components, lines, lookup)


if __name__ == "__main__":
    main()
