"""Check transfer of existing range ratings and direct throw attribution."""

import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from math import sqrt
from zlib import crc32

from .calibration import write
from .opportunities import FOLDER, advance, archive, estimate, plays
from .sim2 import load

DEST = FOLDER / "defense45"
YEARS = range(2000, 2026)


def direct(r, base, hit):
    pos = r["firstf"]
    target = "3" if base + hit == 2 else "H"
    pair = pos + ("5" if target == "3" else "2")
    return (
        pos in ("7", "8", "9")
        and r["fseq"] == pair
        and r["a" + pos] == "1"
        and r[f"brout{base}"] == pos
        and f"{base}X{target}({pair})" in r["event"]
        and r["runs"] == "0"
        and int(r["outs_post"]) == int(r["outs_pre"]) + 1
        and (r["outs_post"] == "3" or r[f"br{hit}_post"] == r["batter"])
        and "B-" not in r["event"]
        and "BX" not in r["event"]
    )


def extract(year):
    empty = []
    ranges = []
    throws = []
    for r in plays(year):
        if (
            r["gametype"] != "regular"
            or r["pbp"] != "full"
            or r["pa"] != "1"
            or r["bip"] != "1"
            or r["br3_pre"]
            or (r["br1_pre"] and r["br2_pre"])
            or r["bunt"] == "1"
            or r["roe"] == "1"
            or "/E" in r["event"]
            or "(E" in r["event"]
        ):
            continue
        fold = crc32(r["gid"].encode()) % 3
        loc = r["loc"].rstrip("+-")
        zone = loc[:1] if not any(c.isdigit() for c in loc[1:]) else ""
        if not (
            zone in ("3", "4", "5", "6")
            and r["hittype"] == "G"
            or zone in ("7", "8", "9")
            and r["hittype"] in ("F", "L")
        ):
            zone = ""
        if not r["br1_pre"] and not r["br2_pre"]:
            if r["single"] == "1" or r["othout"] == "1":
                player = r["f" + zone] if zone else ""
                empty.append(
                    [
                        fold,
                        zone + player if player else "",
                        loc + r["hittype"] + r["bathand"],
                        int(r["othout"] == "1"),
                    ]
                )
            continue
        base = 1 if r["br1_pre"] else 2
        hit = 1 if r["single"] == "1" else 2 if r["double"] == "1" else 0
        fields = [r["f" + str(i)] for i in range(3, 10)]
        ctx = r["outs_pre"] + str(base)
        runner = r[f"br{base}_pre"]
        if hit and base + hit <= 3:
            extra = advance(r, base)
            if extra is not None or direct(r, base, hit):
                throws.append([fold, ctx + str(hit), r["firstf"], int(extra is None), *fields[4:]])
        if (
            hit == 1
            and advance(r, base) is False
            or (
                r["othout"] == "1"
                and r["runs"] == "0"
                and r["fc"] != "1"
                and r["sf"] != "1"
                and int(r["outs_post"]) == int(r["outs_pre"]) + 1
                and (r["outs_post"] == "3" or r[f"br{base}_post"] == runner)
            )
        ):
            ranges.append(
                [fold, ctx, r["bathand"], zone, loc + r["hittype"], int(hit == 0), *fields]
            )
    write(
        DEST / f"{year}.json",
        dict(source=archive(year)[2], ranges=ranges, throws=throws, empty=empty),
    )
    print(year, len(ranges), len(throws), sum(row[3] for row in throws), flush=True)


def extract_all():
    DEST.mkdir(exist_ok=True, parents=True)
    with ProcessPoolExecutor(max_workers=3) as pool:
        list(pool.map(extract, YEARS))


def gain(p, delta, y):
    q = max(0, min(1, p + delta))
    return (p - y) ** 2 - (q - y) ** 2


def score_throws(rows, fold, result):
    attempts = Counter()
    outs = Counter()
    arm_rows = []
    for group, ctx, pos, out, *fielders in rows:
        if group == fold:
            continue
        for key in (ctx, ctx + ":" + pos):
            attempts[key] += 1
            outs[key] += out
        if pos in ("7", "8", "9") and fielders[int(pos) - 7]:
            arm_rows.append((False, fielders[int(pos) - 7], ctx + ":" + pos, out, 1))
    arms = estimate(arm_rows, "arm")[0]
    for group, ctx, pos, out, *fielders in rows:
        if group != fold:
            continue
        if pos in ("7", "8", "9") and attempts[ctx + ":" + pos] >= 20:
            result["direct_known"] += gain(
                outs[ctx + ":" + pos] / attempts[ctx + ":" + pos],
                arms.get(fielders[int(pos) - 7], 0),
                out,
            )
        delta = sum(
            arms.get(f, 0) * attempts[ctx + ":" + str(i)] / attempts[ctx]
            for i, f in enumerate(fielders, 7)
        )
        result["direct"] += gain(outs[ctx] / attempts[ctx], delta, out)


def range_ratings(empty, fold):
    # Refit the live empty-base ratings and zone shares on training games only.
    ratings = {}
    training = [(False, player, ctx, out, 1) for group, player, ctx, out in empty if group != fold]
    for skill, positions in (("infield", "3456"), ("outfield", "789")):
        records = [row for row in training if row[1] and row[1][0] in positions]
        ratings.update(estimate(records, skill)[0])
    n = Counter(row[1][:1] for row in training)
    return ratings, {pos: n[pos] / len(training) for pos in "3456789"}


def score_range(rows, empty, fold, result):
    ratings, shares = range_ratings(empty, fold)
    totals = Counter()
    outs = Counter()
    for group, ctx, hand, _zone, loc, out, *_fielders in rows:
        if group == fold:
            continue
        for key in ((ctx, hand), (ctx, hand, loc)):
            totals[key] += 1
            outs[key] += out
    for group, ctx, hand, zone, loc, out, *fielders in rows:
        if group != fold:
            continue
        key = ctx, hand, loc
        if zone and totals[key] >= 20:
            result["range_known"] += gain(
                outs[key] / totals[key], ratings.get(zone + fielders[int(zone) - 3], 0), out
            )
        key = ctx, hand
        if totals[key] < 20:
            continue
        delta = sum(ratings.get(str(i) + f, 0) * shares[str(i)] for i, f in enumerate(fielders, 3))
        result["range"] += gain(outs[key] / totals[key], delta, out)


def evaluate(year):
    data = load(DEST / f"{year}.json")
    if data["source"] != archive(year)[2]:
        raise ValueError("Mismatched season")
    result = Counter()
    for fold in range(3):
        score_throws(data["throws"], fold, result)
        score_range(data["ranges"], data["empty"], fold, result)
    result.update(
        ranges=len(data["ranges"]),
        throws=len(data["throws"]),
        direct_outs=sum(row[3] for row in data["throws"]),
    )
    return result


def passes(values):
    return values[2021] > 0 and sum(values.values()) > 1.96 * sqrt(
        sum(x * x for x in values.values())
    )


def report():
    with ProcessPoolExecutor(max_workers=3) as pool:
        years = dict(zip(YEARS, pool.map(evaluate, YEARS), strict=True))
    for k in ("ranges", "throws", "direct_outs"):
        print(k, sum(r[k] for r in years.values()))
    for name in ("range", "direct"):
        supported = True
        for key in (name + "_known", name):
            values = {y: r[key] for y, r in years.items()}
            supported &= passes(values)
            a = list(values.values())
            print(key, sum(a), sqrt(sum(v * v for v in a)), sum(v > 0 for v in a), values[2021])
        print(name, "supported" if supported else "keep neutral")


if __name__ == "__main__":
    if sys.argv[1:] == ["extract"]:
        extract_all()
    elif not sys.argv[1:]:
        report()
    else:
        raise SystemExit("Usage: python -m draftory_data.defense45 [extract]")
