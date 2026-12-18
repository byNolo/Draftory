"""Offline Phase 1 opportunity audit. Counts stay outside the browser publication."""

import json
from collections import Counter, defaultdict
from importlib.resources import files
from math import sqrt
from zlib import crc32

from .calibration import write
from .fielding import FOLDER
from .retrosheet import zip_rows
from .running import event
from .source import DataError, digest
from .valuation import ROOT

# Minimum observed opportunities, league-average prior, max probability shift.
POLICY = {
    "advance": (10, 40, 0.15),
    "infield": (50, 400, 0.05),
    "outfield": (50, 400, 0.05),
    "arm": (15, 100, 0.10),
    "catcher": (15, 80, 0.10),
    "turn": (20, 150, 0.08),
    "opponent": (300, 1500, 0.025),
}
POSITIONS = ["", "", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]


def archive(year):
    resource = files("draftory_data").joinpath("resources")
    locks = json.loads(resource.joinpath("running.lock.json").read_bytes())
    locks += json.loads(resource.joinpath("opportunities.lock.json").read_bytes())
    folder = (
        ROOT / "data/raw" / ("retrosheet-defense-2024" if year == 2024 else "retrosheet-running")
    )
    if year in (2022, 2023):
        folder = ROOT / "data/raw/retrosheet-m4"
        locks += [
            dict(item, year=year)
            for item in json.loads(resource.joinpath("retrosheet-m4.lock.json").read_bytes())[
                "files"
            ]
            if item["name"] == f"{year}plays.zip"
        ]
    locks += json.loads(resource.joinpath("eras.lock.json").read_bytes())
    lock = next(item for item in locks if item["year"] == year)
    path = folder / f"{year}plays.zip"
    if path.stat().st_size != lock["sizeBytes"] or digest(path) != lock["sha256"]:
        raise DataError("Unverified opportunity source")
    return folder, path, lock


def plays(year):
    folder, path, _ = archive(year)
    yield from zip_rows(folder, path.name, f"{year}plays.csv", headers=True)


def advance(r, base):
    # Isolate the safe hold/extra pair. Do not recode outs, errors or extra bases by the hitter.
    hit = 1 if r["single"] == "1" else 2 if r["double"] == "1" else 0
    if (
        not hit
        or base + hit > 3
        or r["outs_post"] != r["outs_pre"]
        or r[f"br{hit}_post"] != r["batter"]
    ):
        return None
    runner = r[f"br{base}_pre"]
    hold = base + hit
    if r[f"br{hold}_post"] == runner and r["runs"] == "0":
        return False
    if hold == 3:
        return True if runner and r[f"run{base}"] == runner and r["runs"] == "1" else None
    return True if r["br3_post"] == runner and r["runs"] == "0" else None


def extract(year, collect_running=False):
    running = defaultdict(Counter)
    rows = defaultdict(Counter)
    counts = Counter()

    def add(skill, subject, context, success):
        if subject:
            rows[skill][(fold, subject, context, int(success))] += 1

    for r in plays(year):
        if r["gametype"] != "regular" or r["pbp"] != "full":
            continue
        fold = crc32(r["gid"].encode()) % 3 == 0
        occupied = [i for i in (1, 2, 3) if r[f"br{i}_pre"]]
        base = occupied[0] if len(occupied) == 1 else 0
        outs = r["outs_pre"]
        if base == 1:
            kind = event(r)
            if collect_running and kind:
                running[r["br1_pre"]][kind] += 1
            if kind in ("sb", "cs"):
                add("catcher", r["f2"], outs, kind == "cs")
        if base in (1, 2):
            absent = not any(r[f"br{i}_post"] for i in (1, 2, 3))
            retired = int(r["outs_post"]) == int(outs) + 1 and absent and r["runs"] == "0"
            if r["pa"] == "1":
                counts[f"pa{base}"] += 1
            elif r["event"].startswith(f"PO{base}(") and r[f"pko{base}"] == "1" and retired:
                counts[f"po{base}"] += 1
            elif base == 2:
                if (
                    r["event"].startswith("SB3")
                    and r["sb3"] == "1"
                    and r["br3_post"] == r["br2_pre"]
                    and r["outs_post"] == outs
                ):
                    counts["sb3"] += 1
                if r["event"].startswith("CS3") and r["cs3"] == "1" and retired:
                    counts["cs3"] += 1
        if (
            r["pa"] != "1"
            or r["bip"] != "1"
            or r["bunt"] == "1"
            or r["roe"] == "1"
            or "/E" in r["event"]
            or "(E" in r["event"]
        ):
            continue
        if base in (1, 2):
            fast = advance(r, base)
            # Frozen 2.1 pricing and control publications excluded scoring advances.
            # The separate outfield export refits both sides with all safe pairs.
            if fast is not None and r["runs"] == "0":
                context = outs + str(base) + r["single"] + r["firstf"]
                add("advance", r[f"br{base}_pre"], context, fast)
                if r["firstf"] in ("7", "8", "9"):
                    pos = r["firstf"]
                    add("arm", pos + r["f" + pos], context, not fast)
        loc = r["loc"].rstrip("+-")
        if not occupied and (r["single"] == "1" or r["othout"] == "1"):
            counts["contact"] += 1
            pos = loc[:1]
            if pos not in ("3", "4", "5", "6", "7", "8", "9") or any(c.isdigit() for c in loc[1:]):
                continue
            skill = "infield" if int(pos) < 7 else "outfield"
            if r["hittype"] not in (("G",) if skill == "infield" else ("F", "L")):
                continue
            if not r["f" + pos]:
                continue
            out = r["othout"] == "1"
            counts["zone" + pos] += 1
            context = loc + r["hittype"] + r["bathand"]
            add(skill, pos + r["f" + pos], context, out)
            add("opponent", r["pitteam"], context, out)
        if (
            base == 1
            and outs in ("0", "1")
            and r["ground"] == "1"
            and r["firstf"] in ("4", "6")
            and (r["gdp"] == "1" or r["othout"] == "1" or r["fc"] == "1")
        ):
            pos = r["firstf"]
            add("turn", pos + r["f" + pos], pos + outs + r["bathand"], r["gdp"] == "1")
    write(
        FOLDER / f"opportunities-{year}.json",
        dict(
            counts=counts,
            **({"running": running} if collect_running else {}),
            rows={key: [[*row, n] for row, n in records.items()] for key, records in rows.items()},
        ),
    )


def estimate(records, skill, split=False):
    minimum, prior, limit = POLICY[skill]
    success = Counter()
    total = Counter()
    for test, _, context, y, n in records:
        if not (test and split):
            success[context] += n * y
            total[context] += n
    rates = {k: v / total[k] for k, v in success.items() if total[k] >= 20}
    residuals = Counter()
    samples = Counter()
    for test, subject, context, y, n in records:
        if context in rates and not (test and split):
            residuals[subject] += n * (y - rates[context])
            samples[subject] += n
    effects = {
        s: max(-limit, min(limit, residuals[s] / (n + prior)))
        for s, n in samples.items()
        if n >= minimum
    }
    gains = Counter()
    for test, s, context, y, n in records:
        if test and s in effects and context in rates:
            p = rates[context]
            q = max(0, min(1, p + effects[s]))
            gains[s] += n * ((p - y) ** 2 - (q - y) ** 2)
    return effects, samples, gains


def audit():
    data = {
        year: json.loads((FOLDER / f"opportunities-{year}.json").read_bytes())
        for year in (2016, 2022, 2023, 2024, 2025, 2021)
    }
    for year, d in data.items():
        print(year, d["counts"])
    for skill in POLICY:
        gains = []
        for year, d in data.items():
            g = list(estimate(d["rows"][skill], skill, True)[2].values())
            print(skill, year, len(g), round(sum(g), 3), end="; ")
            gains.extend(g)
        print(
            "gain",
            round(sum(gains), 3),
            "cluster z",
            round(sum(gains) / sqrt(sum(x * x for x in gains)), 2) if gains else 0,
        )


if __name__ == "__main__":
    import sys

    if len(sys.argv) == 1:
        audit()
    for arg in sys.argv[1:]:
        extract(int(arg))
