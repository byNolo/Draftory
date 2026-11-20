"""New M9B.2 comparisons only; never overwrite M4/M9A/M9B.1 research."""

import argparse
import gzip
import json
import subprocess
import sys
from collections import Counter
from statistics import mean, median, stdev

from .accuracy_audit import estimate, gdp_factors, without_trace_observations
from .calibration import write
from .retrosheet import game_logs
from .runner_transitions import upgrade as runner_upgrade
from .source import digest
from .valuation import ROOT

WORK = ROOT / "data/processed/m9b2/measurements"
VERIFIED = ROOT / "data/processed/m9b2/release"
SUFFIX = ".exe" if sys.platform == "win32" else ""
FIELDS = (
    "plateAppearances",
    "atBats",
    "hits",
    "sacrificeHits",
    "sacrificeFlies",
    "runs",
    "runsBattedIn",
    "groundedIntoDoublePlays",
)
HISTORICAL_FIELDS = dict(
    zip(FIELDS, ("pa", "ab", "hits", "sh", "sf", "runs", "rbi", "gdp"), strict=True)
)


def native(name, *args):
    return subprocess.run(
        [str(ROOT / f"target/release/examples/{name}{SUFFIX}"), *map(str, args)],
        check=True,
        capture_output=True,
        timeout=900,
    ).stdout


def summarize(rows, repeats):
    values = {
        field: []
        for field in (
            *FIELDS,
            "lob",
            "shutouts",
            "tenPlus",
            "extraInnings",
            "runSD",
            "playedUserHalves",
        )
    }
    cells = [[0] * 24 for _ in range(3)]
    histogram = Counter()
    runner_metrics = [0, 0, 0]
    for rep in range(repeats):
        selected = [r for r in rows if r["repeat"] == rep]
        if len(selected) != 30:
            raise ValueError("Incomplete historical replication")
        games = [g for r in selected for g in r["games"]]
        n = len(games)
        for field in FIELDS:
            values[field].append(sum(r["totals"].get(field, 0) for r in selected) / n)
        values["lob"].append(mean(g["lob"] for g in games))
        scores = [g["score"][0] for g in games]
        values["shutouts"].append(scores.count(0) / n)
        values["tenPlus"].append(sum(s >= 10 for s in scores) / n)
        values["extraInnings"].append(mean(g["innings"] > 9 for g in games))
        values["runSD"].append(stdev(scores))
        values["playedUserHalves"].append(
            mean(
                sum(line["home"] is not None if g["home"] else True for line in g["lines"])
                for g in games
            )
        )
        for r in selected:
            for k in range(3):
                for j in range(24):
                    cells[k][j] += r["traceCells"][k][j]
                runner_metrics[k] += r["runnerMetrics"][k]
            histogram.update({int(k): v for k, v in r["inningPA"].items()})
    return {
        "metrics": {key: estimate(samples) for key, samples in values.items()},
        "trace": {
            "cells": cells,
            "gdpFactors": gdp_factors(cells),
            "inningPA": dict(sorted(histogram.items())),
            "paPerPlayedHalf": sum(k * v for k, v in histogram.items()) / histogram.total(),
            "runnerMetrics": runner_metrics,
            "runnerMetricOrder": ["tagOuts", "extraBatterBases", "existingRunnerAdvanceBases"],
        },
        "replicationSamples": values,
    }


def collect(execute=False, benchmark=False, repeats=10, traces=2):
    WORK.mkdir(parents=True, exist_ok=True)
    runner_model = json.loads(
        (ROOT / "data/fixtures/runner-season-2024-v1.json").read_text("utf-8")
    )["config"]["contextualModel"]
    results, paired = {}, {}
    for year in (2022, 2023, 2024):
        old = json.loads((ROOT / f"data/processed/m4/inputs-{year}.json").read_text("utf-8"))
        new = json.loads((VERIFIED / f"inputs-{year}.json").read_text("utf-8"))
        modes = {
            "legacy": old,
            "runner": [runner_upgrade(i, runner_model) for i in old],
            "sacrifice": new,
        }
        per_year = {}
        seeds = None
        for mode, inputs in modes.items():
            path, dest = WORK / f"inputs-{year}-{mode}.json", WORK / f"rows-{year}-{mode}.jsonl"
            write(path, inputs)
            if execute:
                dest.write_bytes(native("audit_accuracy", path, repeats, traces, 20261025))
            rows = [json.loads(line) for line in dest.read_bytes().splitlines()]
            keys = {(r["team"], r["repeat"]): r["seed"] for r in rows}
            if (
                len(rows) != 30 * repeats
                or len(keys) != len(rows)
                or (seeds is not None and seeds != keys)
            ):
                raise ValueError("Incomplete or unpaired experiment")
            seeds = keys
            per_year[mode] = summarize(rows, repeats)
            for r in rows:
                t = r["totals"]
                if t["plateAppearances"] != t["atBats"] + t["walks"] + t["hitByPitch"] + t.get(
                    "sacrificeHits", 0
                ) + t.get("sacrificeFlies", 0):
                    raise ValueError("PA/AB reconciliation failed")
        logs = game_logs(ROOT / "data/raw/retrosheet-m4", year)
        observed = [t["stats"] for g in logs for t in g["teams"]]
        scores = [t["runs"] for t in observed]
        per_year["historical"] = {
            key: mean(s[source] for s in observed) for key, source in HISTORICAL_FIELDS.items()
        }
        per_year["historical"].update(
            lob=mean(t["lob"] for t in observed),
            shutouts=scores.count(0) / len(scores),
            tenPlus=sum(s >= 10 for s in scores) / len(scores),
            runSD=stdev(scores),
            extraInnings=mean(max(len(t["lineScore"]) for t in g["teams"]) > 9 for g in logs),
        )
        paired[str(year)] = {
            f"sacrifice-minus-{mode}": {
                key: estimate(
                    [
                        a - b
                        for a, b in zip(
                            per_year["sacrifice"]["replicationSamples"][key],
                            per_year[mode]["replicationSamples"][key],
                            strict=True,
                        )
                    ]
                )
                for key in per_year[mode]["replicationSamples"]
            }
            for mode in ("legacy", "runner")
        }
        for mode in modes:
            per_year[mode].pop("replicationSamples")
        results[str(year)] = per_year
        print(f"Compared {year}: three models, {repeats} repetitions per club", flush=True)
    fixtures = {
        "legacy": ROOT / "crates/baseball-sim/tests/fixtures/season-modern-2024.json",
        "runner": ROOT / "data/fixtures/runner-season-2024-v1.json",
        "sacrifice": ROOT / "data/fixtures/sacrifice-season-2024-v1.json",
    }
    sizes = {}
    probes = {}
    for mode, path in fixtures.items():
        value = json.loads(path.read_text("utf-8"))
        raw = json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()
        model = json.dumps(
            value["config"]["contextualModel"], separators=(",", ":"), ensure_ascii=False
        ).encode()
        sizes[mode] = {
            "inputBytes": len(raw),
            "inputGzipBytes": len(gzip.compress(raw, mtime=0)),
            "modelBytes": len(model),
            "modelGzipBytes": len(gzip.compress(model, mtime=0)),
        }
        probe = WORK / f"probe-{mode}.json"
        write(probe, [value])
        first = native("audit_accuracy", probe, 2, 2, 20261102)
        if first != native("audit_accuracy", probe, 2, 2, 20261102):
            raise ValueError("Repeated native probe differs")
        detailed = [json.loads(line) for line in first.splitlines()]
        summary = [
            json.loads(line)
            for line in native("audit_accuracy", probe, 2, 0, 20261102).splitlines()
        ]
        if [without_trace_observations(r) for r in detailed] != [
            without_trace_observations(r) for r in summary
        ]:
            raise ValueError("Summary/events probe differs")
        probes[mode] = (
            "two seasons repeat byte-identically; summary/events agree; base seed 20261102"
        )
    bench_path = WORK / "native-performance.json"
    if benchmark:
        write(
            bench_path,
            {
                mode: json.loads(native("measure_season", path, 100, "summary"))
                for mode, path in fixtures.items()
            },
        )
    browser = {}
    for path in sorted((ROOT / "target/m9b2").glob("timing-*.json")):
        browser[path.stem.removeprefix("timing-")] = {
            s["mode"]: {
                "samples": s["runs"],
                "inputBytes": s["inputBytes"],
                "warmSimulationMedianMs": median(r["simulationMs"] for r in s["runs"][1:]),
                "warmWasmCallMedianMs": median(r["wasmCallMs"] for r in s["runs"][1:]),
                "compactJsonBytes": s["runs"][0]["resultJsonBytes"],
                "maximumWasmMemoryBytes": max(r["wasmMemoryAfterBytes"] for r in s["runs"]),
            }
            for s in json.loads(path.read_text("utf-8"))
        }
    report = {
        "schemaVersion": "1.0.0",
        "engineVersion": "0.4.0",
        "gameInputVersion": "1.5.0",
        "seasonInputResultVersion": "1.3.0",
        "preparationVersion": "lahman-sacrifice-contact-adapter-v1",
        "browserProtocol": (
            "isolated dedicated timing run; fresh Worker first call then five subsequent calls; "
            "compact dashboard output"
        ),
        "trainingYears": [2022, 2023],
        "developmentYears": [2024],
        "holdoutUsed": False,
        "baseSeed": "20261025",
        "seedDerivation": "splitmix64-index-v1; repeat*30+clubIndex",
        "repetitionsPerClub": repeats,
        "traceRepetitionsPerClub": traces,
        "confidence": (
            "95% Monte Carlo half widths across league-level replications; "
            "not source/model uncertainty"
        ),
        "sourceAudit": json.loads((VERIFIED / "source-audit.json").read_text("utf-8")),
        "comparisons": results,
        "pairedDifferences": paired,
        "sizes": sizes,
        "reproducibility": probes,
        "sourceStateProbabilityChecks": {
            "window": "2022-2023 selected training contact states; not simulated seasons",
            "expectedCounts": {
                label: sum(
                    c["observations"]
                    * sum(t["weight"] for t in c["choices"] if predicate(t))
                    / 1_000_000
                    for c in json.loads((VERIFIED / "transitions.json").read_text("utf-8"))["cells"]
                    if c["event"] == "otherContact"
                )
                for label, predicate in {
                    "SF": lambda t: t.get("sacrifice") == "fly",
                    "SH": lambda t: t.get("sacrifice") == "bunt",
                    "GDP": lambda t: not t.get("sacrifice")
                    and t["destinations"][0] == t["destinations"][1] == 0,
                }.items()
            },
        },
        "nativePerformance": json.loads(bench_path.read_text("utf-8"))
        if bench_path.exists()
        else None,
        "browserPerformance": browser,
        "runnerSha256": digest(ROOT / f"target/release/examples/audit_accuracy{SUFFIX}"),
        "artifacts": {
            str(p.relative_to(ROOT)): digest(p) for p in sorted(WORK.iterdir()) if p.is_file()
        },
    }
    write(ROOT / "data/validation/sacrifice-accounting-v1.json", report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--measure-native", action="store_true")
    args = parser.parse_args()
    collect(args.run, args.measure_native)


if __name__ == "__main__":
    main()
