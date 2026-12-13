"""Build opt-in full-PA fielding inputs from verified sources outside release assets."""

import json

from . import defense_coverage
from .calibration import write
from .defense import POSITIONS, SCALE, baseline, effect, environment
from .simulation import identity
from .source import DataError
from .valuation import ROOT

FOLDER = ROOT / "target/simulation-2"


def export(catalog, model, components, lines, lookup):
    year = catalog["year"]
    source = catalog["sourceId"]
    mapping = environment(model, source, [(None, components)])
    mapping.pop("id")
    mapping.update(year=year, modelVersion="full-pa-error-avoidance-v1")
    mapping["id"] = identity(mapping, "defense-model")
    refs = {pos: baseline(lines, year, pos) for pos in POSITIONS}
    records = {}
    for player in catalog["players"]:
        pid = player["id"]
        records[pid] = {}
        for pos in POSITIONS:
            if pos not in player["positions"]:
                continue
            line = lookup.get((pid.removeprefix("lahman:"), year, pos))
            status, ratio = effect(line, refs[pos])
            if pos not in mapping["supportedPositions"] and status == "observed":
                status, ratio = "modelNeutral", SCALE
            records[pid][pos] = dict(
                schemaVersion="1.0.0",
                year=year,
                modelId=mapping["id"],
                sourceId=source,
                playerId=pid,
                position=pos,
                status=status,
                errorRatio=ratio,
                games=line.counts["G"] if line else None,
                innOuts=line.counts["InnOuts"] if line else None,
                chances=line.chances if line else None,
                errors=line.counts["E"] if line else None,
            )
    bundle = dict(model=mapping, records=records, datasetId=catalog["datasetId"])
    bundle["id"] = identity(bundle, "fielding")
    write(FOLDER / f"mapping-{year}.json", bundle)


def apply(base, bundle):
    if (
        base["schemaVersion"] != "1.3.0"
        or "defense" in base["config"]
        or base["config"]["contextualModel"]["id"] != bundle["model"]["transitionModelId"]
    ):
        raise DataError("Expected compatible neutral full-PA input")
    profiles = {p["id"]: p for p in base["profiles"]}
    assignments = []
    # Frozen corpus uses default order. Bind by identity before any batting reordering.
    for pos, batter in zip(POSITIONS, base["userTeam"]["lineup"][:8], strict=True):
        pid = profiles[batter["profileId"]]["provenance"]["playerId"]
        record = dict(bundle["records"][pid][pos], battingProfileId=batter["profileId"])
        assignments.append(dict(record, id=identity(record, "defense")))
    defense = dict(
        schemaVersion="1.0.0",
        model=bundle["model"],
        supplementId=bundle["id"],
        datasetId=bundle["datasetId"],
        teamId=base["userTeam"]["id"],
        assignments=assignments,
    )
    return dict(
        base,
        schemaVersion="1.4.0",
        gameSchemaVersion="1.6.0",
        rulesVersion="full-pa-fielding-nine-inning-v1",
        config=dict(base["config"], defense=defense),
    )


if __name__ == "__main__":
    defense_coverage.main(export)
    for year in (2025, 2024, 2016):
        mapping = json.loads((FOLDER / f"mapping-{year}.json").read_bytes())
        paths = sorted((FOLDER / "full-pa").glob(f"{year}-*.json"))
        if len(paths) != 50:
            raise DataError("Prepare the matched full-PA corpus first")
        for path in paths:
            write(FOLDER / "fielding" / path.name, apply(json.loads(path.read_bytes()), mapping))
