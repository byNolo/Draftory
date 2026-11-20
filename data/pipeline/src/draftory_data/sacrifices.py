"""M9B.2: full-PA preparation and bounded, source-reconciled joint sacrifices.

No old artifact is rewritten. Fit 2022/23 only; 2024 is development, never 2025.
"""

import argparse
import json
import re
from collections import Counter, defaultdict
from copy import deepcopy
from dataclasses import dataclass, replace
from fractions import Fraction
from pathlib import Path

from . import retrosheet, simulation
from .calibration import write
from .defense import verify_dev
from .defense_research import contact_event, play_flags
from .runner_transitions import classify as runner_classify
from .source import DataError, canonical_bytes, lock_digest
from .transitions import EVENTS, MIN_CELL_OBSERVATIONS, conservative
from .valuation import ROOT

MODEL = "retrosheet-sacrifice-transitions-v1"
RULES = "sacrifice-nine-inning-v1"
POLICY = "retrosheet-sacrifice-v1"
PREPARATION = "lahman-sacrifice-contact-adapter-v1"


@dataclass(frozen=True)
class SacrificePolicy(simulation.PreparationPolicy):
    contact_policy: str = "ordinary-out-proxy-v1"

    def __post_init__(self):
        super().__post_init__()
        if self.contact_policy != "ordinary-out-proxy-v1" or self.prior_pa != 200:
            raise DataError(
                "M9B.2 requires joint contact preparation and the unchanged 200-PA prior"
            )

    def document(self):
        body = {**super().document(), "version": "modern-full-pa-sacrifice-v1"}
        body.pop("id")
        body["contactMapping"] = "otherAtBat+SH+SF-joint-v1"
        return {"id": simulation.identity(body, "policy"), **body}


def map_full_pa(rates):
    values = simulation.fractions(rates)
    mapped = {k: values[k] for k in simulation.OUTCOMES[:7]}
    mapped["battedBallOut"] = values["otherAtBat"] + values["sacrificeHit"] + values["sacrificeFly"]
    return mapped


def league_context(data, policy, year):
    context = simulation.league_context(data, policy, year, year)
    context["version"] = "league-average-full-pa-v1"
    context["mappedProbabilities"] = {
        k: float(v) for k, v in map_full_pa(context["historicalProbabilities"]).items()
    }
    context["mapping"] = {
        "retainedMass": 1,
        "excludedSacrificeMass": 0,
        "contactIncludesSHSF": True,
    }
    context["id"] = simulation.identity({k: v for k, v in context.items() if k != "id"}, "context")
    return context


def prepare_profile(profile, data, policy, context):
    # Reuse source regeneration, missingness, sample/window and context validation.
    audit = simulation.prepare_profile(
        profile,
        data,
        policy,
        context,
        outcome_mapper=lambda rates, _: (
            map_full_pa(rates),
            {"retainedMass": 1, "excludedSacrificeMass": 0},
        ),
    )
    n = audit["effectiveSamplePa"]
    alpha = Fraction(n, n + policy.prior_pa)
    mapped = map_full_pa(profile["probabilities"])
    baseline = map_full_pa(context["historicalProbabilities"])
    smoothed = {k: alpha * mapped[k] + (1 - alpha) * baseline[k] for k in mapped}
    weights = simulation.integer_weights(smoothed)
    weights["otherContact"] = weights["battedBallOut"]
    weights["battedBallOut"] = 0
    prepared = audit["preparedProfile"]
    prepared.update(modelVersion=PREPARATION, weights=weights)
    prepared["provenance"]["transformationVersion"] = PREPARATION
    prepared["qualityFlags"] = [
        f
        for f in prepared["qualityFlags"]
        if f not in ("conditional-on-no-sacrifice", "ordinary-out-contact-proxy")
    ] + ["full-pa-contact-includes-sacrifices", "population-conditional-sacrifice-frequency"]
    prepared["id"] = simulation.identity(
        {k: v for k, v in prepared.items() if k != "id"}, "prepared"
    )
    audit.update(
        mapping={"retainedMass": 1, "excludedSacrificeMass": 0, "contactIncludesSHSF": True},
        mappedProbabilities={k: float(v) for k, v in mapped.items()},
        smoothedProbabilities={k: float(v) for k, v in smoothed.items()},
    )
    audit["maxRoundingError"] = max(
        abs(weights["otherContact" if k == "battedBallOut" else k] / 1_000_000 - float(v))
        for k, v in smoothed.items()
    )
    return audit


def classify(row, event, outs, mask):
    if row["sh"] == row["sf"] == "0":
        outcome, reason = runner_classify(row, event, outs, mask)
        return (*outcome, None), reason
    fallback = (*conservative("otherContact", outs, mask), None, None)

    def reject(reason):
        return fallback, "sacrifice-proxy:" + reason

    fly = row["sf"] == "1"
    if row["sh"] == row["sf"] == "1" or event != "otherContact" or outs >= 2 or not mask:
        return reject("ineligible-state")
    if any(row.get(key) != "0" for key in ("ab", "single", "double", "triple", "hr", "k", "gdp")):
        return reject("contradictory-or-unknown-batting-credit")
    if any(
        int(row[k])
        for k in (
            "roe",
            "wp",
            "pb",
            "bk",
            "sb2",
            "sb3",
            "sbh",
            "cs2",
            "cs3",
            "csh",
            "pko1",
            "pko2",
            "pko3",
            "oa",
            "tp",
        )
    ):
        return reject("error-or-compound")
    main, _, advances = row["event"].partition(".")
    if any(x in row["event"] for x in ("?", "#", "/AP")):
        return reject("uncertain-or-appeal")
    primary = main.split("/")[0]
    safe_bunt = not fly and bool(re.fullmatch(r"FC[1-9]?", primary))
    if not safe_bunt and not re.fullmatch(r"[1-9]" if fly else r"[1-9]{1,4}", primary):
        return reject("unproven-batter-retirement")
    if (fly and "/SF" not in main) or (not fly and (row["bunt"] != "1" or "/SH" not in main)):
        return reject("unproven-sacrifice")
    before = [row["batter"], *(row[f"br{i}_pre"] for i in range(1, 4))]
    if not before[0] or len([p for p in before if p]) != len({p for p in before if p}):
        return reject("identity")
    delta = int(row["outs_post"]) - outs
    terminal = outs + delta == 3
    if delta not in ((1, 2) if fly else (0,) if safe_bunt else (1,)):
        return reject("unsupported-outs")
    explicit = {}
    for token in advances.split(";") if advances else []:
        match = re.fullmatch(r"([B123])([-X])([123H])((?:\([^()]*\))*)", token)
        if not match:
            return reject("advance-syntax")
        origin = 0 if match[1] == "B" else int(match[1])
        if origin in explicit or not before[origin] or "E" in match[4] or "AP" in match[4]:
            return reject("ambiguous-advance")
        explicit[origin] = (match[2], 4 if match[3] == "H" else int(match[3]))
    if 0 in explicit and not (safe_bunt and explicit[0] == ("-", 1)):
        return reject("contradictory-batter-advance")
    if safe_bunt and row["br1_post"] != row["batter"]:
        return reject("unproven-safe-bunt")
    d, rbi = [1 if safe_bunt else 0, 5, 5, 5], [False] * 4
    kinds, out_bases = (
        ["none" if safe_bunt else "catch" if fly else "batterBeforeFirst", "none", "none", "none"],
        [0 if safe_bunt else 1, 0, 0, 0],
    )
    post = [row[f"br{i}_post"] for i in range(1, 4)]
    lob = {row[f"lob_id{i}"] for i in range(1, 4)} - {""}
    for i in range(1, 4):
        player = before[i]
        if not player:
            if row[f"run{i}"] or row[f"rbi{i}"] != "0" or row[f"brout{i}"] not in ("", "0"):
                return reject("absent-runner-facts")
            continue
        raw = explicit.get(i)
        if row[f"run{i}"] not in ("", player) or row[f"rbi{i}"] not in ("0", "1"):
            return reject("scoring-identity")
        if raw and raw[0] == "X":
            if not fly or row[f"brout{i}"] in ("", "0") or raw[1] <= i:
                return reject("unproven-running-out")
            d[i], kinds[i], out_bases[i] = 0, "tag", raw[1]
        elif row[f"run{i}"] == player:
            d[i] = 4
        elif not terminal and player in post:
            d[i] = post.index(player) + 1
        elif terminal and player in lob:
            d[i] = raw[1] if raw else i
        else:
            return reject("unresolved-destination")
        if raw and raw[0] == "-" and d[i] != raw[1]:
            return reject("advance-disagreement")
        rbi[i] = row[f"rbi{i}"] == "1"
        if rbi[i] and d[i] != 4:
            return reject("rbi")
    if sum(x == 0 for x in d) != delta or set(post) - {""} - set(before):
        return reject("out-reconciliation")
    if len([p for p in post if p]) != len(set(post) - {""}) or (
        not terminal
        and set(post) - {""}
        != {p for p, dest in zip(before, d, strict=True) if p and 1 <= dest <= 3}
    ):
        return reject("post-reconciliation")
    if (
        row["run_b"]
        or row["rbi_b"] != "0"
        or sum(x == 4 for x in d) != int(row["runs"])
        or sum(rbi) != int(row["rbi"])
    ):
        return reject("run-reconciliation")
    survivors = [x for x in d if x not in (0, 5)]
    if (
        survivors != sorted(survivors)
        or len([x for x in survivors if x < 4]) != len({x for x in survivors if x < 4})
        or any(0 < x < i for i, x in enumerate(d) if x != 5)
    ):
        return reject("collision-or-passing")
    if terminal and lob != {p for p, dest in zip(before, d, strict=True) if p and 1 <= dest <= 3}:
        return reject("lob-reconciliation")
    if fly and (4 not in d or any(dest == 4 and not r for dest, r in zip(d, rbi, strict=True))):
        return reject("no-credited-fly-run")
    if not fly and not safe_bunt and 4 in d:
        return reject("unproven-bunt-run-out-order")
    if not any(i > 0 and i < dest <= 4 for i, dest in enumerate(d)):
        return reject("no-advancement")
    if delta == 2 and (not terminal or kinds.count("tag") != 1 or 4 in d[: kinds.index("tag") + 1]):
        return reject("unproven-timing")
    play = {"outKinds": kinds, "outBases": out_bases, "runsBeforeOuts": delta == 2}
    return (
        tuple(d),
        tuple(rbi),
        "none",
        canonical_bytes(play).decode(),
        "fly" if fly else "bunt",
    ), "supported:SF" if fly else "supported:SH"


def collect(directory, year):
    counts, reasons, audit, opportunities, categories = (
        defaultdict(Counter),
        Counter(),
        Counter(),
        Counter(),
        Counter(),
    )
    states = defaultdict(Counter)
    direct = Counter()
    for row in retrosheet.zip_rows(directory, f"{year}plays.zip", f"{year}plays.csv", headers=True):
        if (
            row["gametype"] != "regular"
            or row["pbp"] != "full"
            or int(row["inning"]) > 8
            or row["pa"] != "1"
        ):
            continue
        outs, mask, _ = play_flags(row)
        audit["pa"] += 1
        audit["SF"] += int(row["sf"])
        audit["SH"] += int(row["sh"])
        # Geometric eligibility is not a fly-ball/bunt-attempt denominator.
        opportunities["runner-on-fewer-than-two-outs"] += int(mask != 0 and outs < 2)
        opportunities["third-occupied-fewer-than-two-outs"] += int(bool(mask & 4) and outs < 2)
        air_catch = bool(re.fullmatch(r"[1-9]", row["event"].split(".")[0].split("/")[0])) and any(
            marker in row["event"] for marker in ("/F", "/L", "/P")
        )
        opportunities["observed-air-catch-PA"] += int(air_catch)
        opportunities["air-catch-third-occupied-fewer-than-two-outs"] += int(
            air_catch and bool(mask & 4) and outs < 2
        )
        audit["creditedSFOnThirdEligibleAirCatch"] += int(
            air_catch and bool(mask & 4) and outs < 2 and row["sf"] == "1"
        )
        if air_catch:
            audit["airCatchRunnerAdvances"] += sum(
                bool(row[f"br{i}_pre"])
                and (
                    row[f"run{i}"] == row[f"br{i}_pre"]
                    or any(row[f"br{j}_post"] == row[f"br{i}_pre"] for j in range(i + 1, 4))
                )
                for i in range(1, 4)
            )
        if row["bunt"] == "1":
            audit["buntContactPA"] += 1
            opportunities["bunt-contact-runner-on-fewer-than-two-outs"] += int(
                mask != 0 and outs < 2
            )
            audit["creditedSHInEligibleBuntContact"] += int(
                mask != 0 and outs < 2 and row["sh"] == "1"
            )
            categories[
                "SH"
                if row["sh"] == "1"
                else "hit"
                if int(row["single"]) + int(row["double"]) + int(row["triple"]) + int(row["hr"])
                else "error"
                if row["roe"] == "1"
                else "force-choice"
                if row["fc"] == "1"
                else "ordinary-out-or-other"
            ] += 1
        event = "otherContact" if row["sh"] == "1" or row["sf"] == "1" else contact_event(row)
        if event is None:
            continue
        outcome, reason = classify(row, event, outs, mask)
        counts[event, outs, mask][outcome] += 1
        reasons[reason] += 1
        states[f"{outs}:{mask}"][reason] += 1
        if reason in ("supported:SF", "supported:SH"):
            direct["plateAppearancesDelta"] += 0
            direct["atBatsDelta"] -= 1
            direct["sacrificeFliesDelta" if reason == "supported:SF" else "sacrificeHitsDelta"] += 1
            direct["outsDelta"] += outcome[0].count(0) - 1
            direct["runsDelta"] += outcome[0].count(4)
            direct["rbiDelta"] += sum(outcome[1])
        if row["sf"] == "1" or row["sh"] == "1":
            audit["sacrificeSourceOuts"] += int(row["outs_post"]) - outs
            audit["sacrificeSourceRuns"] += int(row["runs"])
            audit["sacrificeSourceRBI"] += int(row["rbi"])
            audit["sacrificeRunnerOuts"] += sum(
                row[f"brout{i}"] not in ("", "0") for i in range(1, 4)
            )
    return counts, {
        "year": year,
        "window": "regular/full PA innings 1-8",
        "counts": dict(audit),
        "opportunities": dict(opportunities),
        "buntContactCategories": dict(categories),
        "classifications": dict(sorted(reasons.items())),
        "states": dict(states),
        "directVersusOrdinaryBatterOutHoldingRunners": dict(direct),
    }


def prepare(output):
    source = retrosheet.verify(ROOT / "data/raw/retrosheet-m4")
    dev = verify_dev(ROOT / "data/raw/retrosheet-defense-2024")
    combined, audits = defaultdict(Counter), []
    for year in (2022, 2023, 2024):
        counts, audit = collect(
            ROOT
            / ("data/raw/retrosheet-defense-2024" if year == 2024 else "data/raw/retrosheet-m4"),
            year,
        )
        audits.append(audit)
        if year != 2024:
            for key, value in counts.items():
                combined[key].update(value)
    cells = []
    for event in EVENTS:
        for outs in range(3):
            for mask in range(8):
                counter = combined[event, outs, mask]
                n = counter.total()
                fallback = n < MIN_CELL_OBSERVATIONS
                if fallback:
                    counter = Counter({(*conservative(event, outs, mask), None, None): 1})
                items = sorted(counter.items(), key=lambda item: canonical_bytes(item[0]))
                scaled = [Fraction(n * 1_000_000, counter.total()) for _, n in items]
                weights = [x.numerator // x.denominator for x in scaled]
                order = sorted(range(len(items)), key=lambda i: (-(scaled[i] - weights[i]), i))
                for i in order[: 1_000_000 - sum(weights)]:
                    weights[i] += 1
                choices = [
                    {
                        "destinations": d,
                        "rbi": r,
                        "weight": w,
                        **({"reach": reach} if reach != "none" else {}),
                        **({"runnerPlay": json.loads(play)} if play else {}),
                        **({"sacrifice": sac} if sac else {}),
                    }
                    for ((d, r, reach, play, sac), _), w in zip(items, weights, strict=True)
                    if w
                ]
                cells.append(
                    {
                        "event": event,
                        "outs": outs,
                        "baseMask": mask,
                        "observations": n,
                        "fallback": fallback,
                        "choices": choices,
                    }
                )
    body = {
        "modelVersion": MODEL,
        "sourceId": "retrosheet:" + lock_digest(retrosheet.source_lock()),
        "cells": cells,
    }
    model = {"id": simulation.identity(body, "sacrifice-transitions"), **body}
    output.mkdir(parents=True, exist_ok=True)
    encoded = canonical_bytes(model) + b"\n"
    path = output / "transitions.json"
    if path.exists() and path.read_bytes() != encoded:
        raise DataError("Refusing to overwrite different sacrifice model")
    path.write_bytes(encoded)
    write(
        output / "source-audit.json",
        {
            "source": source,
            "developmentArchive": dev,
            "trainingYears": [2022, 2023],
            "developmentYears": [2024],
            "audits": audits,
            "minimumCellObservations": MIN_CELL_OBSERVATIONS,
            "modelId": model["id"],
        },
    )
    return model


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "data/processed/m9b2/release")
    parser.add_argument("--prepare-inputs", action="store_true")
    args = parser.parse_args()
    model = prepare(args.output_dir)
    if args.prepare_inputs:
        prepare_inputs(args.output_dir, model)
    print(model["id"])


def upgrade(value, model, profiles, context_id):
    if (
        value["schemaVersion"] != "1.0.0"
        or value["gameSchemaVersion"] != "1.2.0"
        or "defense" in value["config"]
    ):
        raise DataError(
            "Sacrifice mode requires explicit neutral input and new full-PA profiles; "
            "defense is incompatible"
        )
    value = deepcopy(value)
    value.update(schemaVersion="1.3.0", gameSchemaVersion="1.5.0", rulesVersion=RULES)
    value["config"].update(advancementPolicy=POLICY, contextualModel=model)
    value["pitchingEnvironment"]["contextId"] = context_id
    for team in [value["userTeam"], *value["opponents"]]:
        for batter in team["lineup"]:
            batter["profileId"] = profiles[batter["profileId"]]["id"]
    value["profiles"] = sorted(
        (profiles[p["id"]] for p in value["profiles"]), key=lambda p: p["id"]
    )
    return value


def prepare_inputs(output, model):
    from .normalize import Dataset
    from .profiles import ProfileRequest, generate_profile

    data = Dataset.load(ROOT / "data/raw/lahman-2025")
    lineups = json.loads((ROOT / "data/processed/m4/lineups.json").read_text("utf-8"))
    historical = {
        p["basePreparation"]["historicalProfile"]["profileId"]: p["basePreparation"][
            "historicalProfile"
        ]
        for a in lineups
        if a["season"] in (2022, 2023, 2024)
        for p in a["profiles"]
    }
    policy = SacrificePolicy()
    fixture = json.loads(
        (ROOT / "crates/baseball-sim/tests/fixtures/season-modern-2024.json").read_text("utf-8")
    )
    for year in (2022, 2023, 2024):
        subset = replace(data, batting=[s for s in data.batting if s.year == year])
        context = league_context(subset, policy, year)
        inputs = json.loads((ROOT / f"data/processed/m4/inputs-{year}.json").read_text("utf-8"))
        prepared, audits = {}, []
        for old in inputs[0]["profiles"]:
            archived = historical[old["provenance"]["sourceProfileId"]]
            regenerated = json.loads(
                canonical_bytes(generate_profile(subset, ProfileRequest(**archived["request"])))
            )
            for key in (
                "historicalTotals",
                "includedTotals",
                "seasonSamples",
                "request",
                "probabilities",
            ):
                if canonical_bytes(archived[key]) != canonical_bytes(regenerated[key]):
                    raise DataError(f"Archived/source batting mismatch: {old['id']} {key}")
            audit = prepare_profile(regenerated, subset, policy, context)
            prepared[old["id"]] = audit["preparedProfile"]
            audits.append(audit)
        write(
            output / f"preparation-{year}.json",
            {"policy": policy.document(), "context": context, "profiles": audits},
        )
        write(
            output / f"inputs-{year}.json",
            [upgrade(value, model, prepared, context["id"]) for value in inputs],
        )
        if year == 2024:
            value = upgrade(fixture, model, prepared, context["id"])
            path = ROOT / "data/fixtures/sacrifice-season-2024-v1.json"
            encoded = canonical_bytes(value) + b"\n"
            if path.exists():
                if canonical_bytes(json.loads(path.read_bytes())) != canonical_bytes(value):
                    raise DataError("Refusing to replace sacrifice fixture")
            else:
                path.write_bytes(encoded)
    print("Prepared verified 2022-2024 full-PA inputs")


if __name__ == "__main__":
    main()
