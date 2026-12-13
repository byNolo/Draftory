# Simulation 2.0 comparison

The reference is release/mlb-beta at 53a7839. Keep its Worker, publications and prices unchanged. Use the build prerequisites in [MLB beta](MLB_BETA.md), then run from the repository root.

```sh
node --experimental-strip-types scripts/check-balance.mjs --freeze
node scripts/measure-drafts.mjs beta
```

The local corpus contains 10 drafts per strategy per edition. Strategies take the first offer, lowest price, highest price, highest OPS or early rerolls followed by highest OPS. Use draft seeds 1–10, season seed ten times the draft seed, default order and neutral defense. All 150 seasons replay byte-for-byte through WASM. Each row averages 50 seasons. Wins are per season and all other columns are per team game. GDP counts groundouts into double plays.

| Edition | Wins  | Runs   | Allowed | PA      | Hits   | HR     | GDP    |
| ------- | ----- | ------ | ------- | ------- | ------ | ------ | ------ |
| 2025    | 74.80 | 4.3648 | 4.7060  | 38.8701 | 8.7042 | 1.2279 | 0.8688 |
| 2024    | 72.04 | 4.1626 | 4.6848  | 38.7473 | 8.5820 | 1.1420 | 0.8589 |
| 2016    | 69.46 | 4.2136 | 4.8798  | 38.7632 | 8.7706 | 1.1241 | 0.8979 |

Use this small matched sample to catch changes in gameplay. Keep historical accuracy checks separate because drafted teams differ from real MLB lineups. Use the [larger balance benchmark](MLB_BETA.md#balance-check) for strategy and difficulty comparisons.

## Runner and sacrifice comparison

Use the existing full-PA [sacrifice rules](SACRIFICE_ACCOUNTING.md) including joint runner transitions. The converter checks original source profile IDs for 284, 283 and 270 distinct hitters respectively, including opponents. It writes only to the ignored target directory. Run after freezing drafts, building release examples and installing the pipeline.

```sh
(cd data/pipeline && uv run python -m draftory_data.draft_comparison)
node scripts/measure-drafts.mjs beta --native
node scripts/measure-drafts.mjs full-pa --native
```

| Edition | Wins  | Runs   | Allowed | PA      | Hits   | HR     | GDP    | SH     | SF     |
| ------- | ----- | ------ | ------- | ------- | ------ | ------ | ------ | ------ | ------ |
| 2025    | 75.58 | 4.3758 | 4.7284  | 38.6012 | 8.5573 | 1.2012 | 0.7870 | 0.0736 | 0.2284 |
| 2024    | 74.88 | 4.3202 | 4.6757  | 38.6098 | 8.5114 | 1.1495 | 0.7695 | 0.0746 | 0.2263 |
| 2016    | 71.68 | 4.2700 | 4.8930  | 38.5205 | 8.6714 | 1.1291 | 0.7901 | 0.0727 | 0.2352 |

All 300 native dashboards matched WASM and repeated exactly. Sacrifice counts reconciled across games, players and team totals. Both arms use neutral defense. The smaller hits and GDP totals agree in direction with the [historical development measurements](../data/validation/sacrifice-accounting-v1.md). Plate appearances and hits still ran high against actual 2024 clubs in that study. Keep full-PA rules experimental. A change in mean wins on this sample alone cannot justify repricing or a difficulty change.

## Defensive coverage before engine integration

Run `uv run python -m draftory_data.defense_coverage` from data/pipeline with the verified sources described in [the defensive experiment](DEFENSIVE_SIMULATION.md). Re-resolve the existing error-attribution test against the full-PA table. Retain the 2022–23 training window and reserve 2024 for development. All 1,754 training observations had ordinary-out alternatives. Eleven development cases lacked a supported pair and stay unchanged.

| Position | Training events | 2025   | 2024   | 2016  |
| -------- | --------------- | ------ | ------ | ----- |
| 1B       | 210             | 77/91  | 75/93  | 68/81 |
| 2B       | 259             | 91/115 | 83/100 | 73/93 |
| 3B       | 558             | 90/105 | 87/104 | 69/91 |
| SS       | 573             | 60/76  | 66/77  | 61/72 |

Fractions count eligible player-position combinations meeting the existing defensive sample requirements. A versatile player can appear in multiple rows. Keep insufficient samples neutral. Catcher (13), LF (48), CF (45) and RF (48) fall below the 50-event minimum. No fielding effect applies at DH.

Across all three editions, the 80 supported error choices had enough probability for the attributed components. Even combining the largest eligible error ratios at every supported position left positive ordinary-out probability in every affected cell. This establishes feasibility for error avoidance only. It does not measure range, throwing or catcher framing.

Next implement a versioned compatibility path in Rust and the input contracts. Keep legacy modes and goldens intact. Require exact neutral replay, validate assignment identity independently of batting order and test that only opponent batting can first diverge. Measure effects before considering steals, pricing or UI changes.

The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at [www.retrosheet.org](https://www.retrosheet.org/). See [data credits](DATA_ATTRIBUTION.md).
