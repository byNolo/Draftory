# Simulation 2.0 comparison

The reference is release/mlb-beta at 53a7839. Its original publications and prices remain available for comparison. Use the build prerequisites in [MLB beta](MLB_BETA.md), then run from the repository root.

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

## Local comparison build

Season input 1.4.0 adds position-specific error avoidance for the four supported infield positions. Assignments follow the fielder through batting-order changes. Season input 1.5.0 adds attempts to steal second between plate appearances with first base alone occupied. Both lineups can run. A caught stealing can end the inning. Only the drafted team has modeled fielding. The running path supports dashboard and detail summaries without a full event log.

The running importer verifies regular-season opportunities against base and out states and links unique Retrosheet identities. Uncertain identities and fewer than 50 opportunities get league rates. The provisional smoothing prior adds 50 league-average opportunities. Individual rates cover 292 of 537 players in 2025, 310 of 526 in 2024 and 296 of 542 in 2016. The draft shows attempt rates per eligible opportunity, including unsuccessful attempts.

The frozen 150 seasons matched native and WASM dashboards for both fielding and running. With running enabled, the original drafts averaged 74.76 wins in 2025, 74.48 in 2024 and 71.84 in 2016.

## Pricing and balance

For each of 1,605 player-seasons, compare run differential against eight first-offer teams with matching seeds. Skip teams already containing the player. Replace the ninth hitter and move the incumbent at the candidate's most played eligible position to DH. Apply the existing price curve to mean differences. Treat these prices as provisional given the small sample and fixed batting slot.

The repriced comparison uses 20 drafts per strategy and five season seeds per draft. Mean wins across 1,500 seasons follow.

| Edition | First | Cheapest | Most expensive | Highest OPS | Reroll then OPS |
| ------- | ----- | -------- | -------------- | ----------- | --------------- |
| 2025    | 70.60 | 62.90    | 77.35          | 79.05       | 78.55           |
| 2024    | 72.12 | 63.80    | 79.88          | 81.63       | 79.47           |
| 2016    | 72.80 | 66.47    | 72.77          | 74.10       | 74.11           |

Keep 65 credits for comparison. In 2016 the most expensive strategy saw 16 single-option rounds across 20 drafts and both OPS strategies saw 10 each. Neither other edition saw any. Prioritize testing 2016 for late-round choice and repeat pricing with more lineups before promoting these prices.

## Reproduce locally

Start with the beta browser assets, the frozen corpus, full-PA inputs and verified defensive sources above. Place the archives pinned in running.lock.json under data/raw/retrosheet-running for 2016 and 2025 and data/raw/retrosheet-defense-2024 for 2024. From the root with the pipeline Python environment active, run the following commands.

```sh
python -m draftory_data.fielding
python -m draftory_data.running
python -m draftory_data.sim2
cargo build --locked --release --examples
npm run build:wasm
target/release/examples/value_drafts 2025
target/release/examples/value_drafts 2024
target/release/examples/value_drafts 2016
python -m draftory_data.sim2 --prices
node --experimental-strip-types scripts/check-balance.mjs --simulation2
npm run build:simulation2
npm run test:simulation2
npm run preview:simulation2
```

The preview uses port 4330 on loopback and separate save and challenge keys. Stop it before running browser tests. Generated bundles and assets stay under target/simulation-2. The public beta uses the same mode and a separate release folder.

## Simulation 2.0 beta release

After generating the comparison files, run these commands from PowerShell. The build emits three content-hashed bundles alongside the normal release headers and 404 page. The audit checks the edition identities, model version, price cap and asset references. Release tests exercise the status page, historical saves, native parity, rematches and all three years.

```powershell
npm run build:beta2
npm run check:release
$env:DRAFTORY_SIMULATION = '2'
npm run test:release
```

Use the [MLB release procedure](MLB_BETA.md#review-and-release) for deployment and hosted verification. The original build:release command regenerates the older comparison build in the same folder. Always run build:beta2 last before verifying a Simulation 2.0 candidate. The previous Cloudflare version was 457559cf-6d37-48d5-bd6f-57fc8da43b0c.

Update SimulationStatus.tsx with any change to playable rules. The guide at [Simulation status](https://draftory-mlb.draftory.workers.dev/#simulation-status) ships only in Simulation 2.0. It preserves the mounted game during navigation. The older beta's draft and comparison records use separate keys because price and eligibility checks depend on the original catalog.

The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at [www.retrosheet.org](https://www.retrosheet.org/). See [data credits](DATA_ATTRIBUTION.md).
