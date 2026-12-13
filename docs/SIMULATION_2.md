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
