# Superstar prices · 2025 smoothing experiment

**Keep the live curve and 65-credit cap.** A straight line through the highest 3% of ranks only reached 95% average agreement among expensive cards when the highest price fell to 14 credits or less. That discounts even the two players with stable quotes. Judge and Ohtani cost 30 and 27 in every eight-batch estimate on the existing curve. Both cost 14 with the 14-credit ceiling. The proposed discount also made the tested drafts easier. No alternative here warrants a rollout to the other 25 seasons.

## Repeatability

Use the [2025 stability study](VALUATION_STABILITY.md) with 537 players, including the same 32 currently priced at 10+ credits. Keep the existing curve through the 97th percentile (11 credits). Replace the remaining two segments with one straight line ending at each tested ceiling. The existing line bends at the 99th percentile (15 credits). All other inputs and rounding stay fixed.

Each row uses the same 64 disjoint-sided comparisons, eight batches per side. Comparisons reuse batches. A passing comparison requires 95% within one credit, or 511 of 537 cards overall. For the separate expensive-card diagnostic the equivalent is 31 of 32. The maximum gap is the largest difference on any card across the splits.

| Curve        | Overall exact | Overall within one | Overall passes | 10+ exact | 10+ within one | 10+ passes | Max gap |
| ------------ | ------------: | -----------------: | -------------: | --------: | -------------: | ---------: | ------: |
| Current      |        62.36% |             97.66% |             62 |    52.98% |         85.06% |          5 |       8 |
| Linear to 30 |        62.03% |             96.93% |             58 |    48.05% |         76.07% |          0 |      10 |
| Linear to 24 |        62.17% |             97.18% |             61 |    50.44% |         79.93% |          0 |       7 |
| Linear to 20 |        62.17% |             97.57% |             62 |    49.61% |         85.35% |          1 |       5 |
| Linear to 18 |        62.77% |             97.93% |             62 |    59.81% |         89.50% |         10 |       4 |
| Linear to 16 |        62.80% |             98.16% |             62 |    60.30% |         92.33% |         18 |       3 |
| Linear to 15 |        62.78% |             98.31% |             63 |    59.96% |         94.58% |         31 |       3 |
| Linear to 14 |        63.22% |             98.36% |             62 |    65.58% |         95.07% |         35 |       3 |
| Linear to 13 |        63.57% |             98.45% |             63 |    69.63% |         96.29% |         40 |       2 |

At 14 credits the worst expensive-card comparison was 81.25%. The price sum of the 32 highest quotes fell from 435 to 368. Compressing the available prices makes agreement easier without demonstrating more accurate player valuations.

## Gameplay check

Use the [Phase 5 ordered strategy](PHASE5_BALANCE.md) with the same 90 draft seeds, ten simulations per draft and 30 opponents per year. The six scenarios total 5,400 seasons. Live rankings use the original 2.1 measurements. Pooled rankings use all 16 batches of 2.5 measurements. Only research prices change in memory. All live control rosters and outcomes reproduced exactly.

| Rankings | Curve        |  Wins |    82+ |    90+ | Mean spend |
| -------- | ------------ | ----: | -----: | -----: | ---------: |
| Live     | Current      | 84.14 | 64.78% | 20.89% |      57.93 |
| Live     | Linear to 14 | 84.89 | 69.56% | 22.67% |      58.06 |
| Pooled   | Current      | 83.99 | 64.56% | 20.67% |      58.47 |
| Pooled   | Linear to 18 | 84.47 | 67.78% | 22.67% |      58.48 |
| Pooled   | Linear to 14 | 84.83 | 70.11% | 23.22% |      58.34 |
| Pooled   | Linear to 13 | 85.01 | 71.56% | 24.33% |      58.41 |

With pooled rankings fixed, moving to 14 added 0.84 ± 0.62 wins relative to the current curve. At 18 the shift was 0.48 ± 0.53. These are approximate 95% half-widths across paired draft averages. Prices affect affordability and later offers, so identical seeds can yield different lineups. The 14-credit curve alone changed 88 of 90 rosters under live rankings. These estimates cover one strategy and year. They do not establish human success rates.

## Reproduce

Prepare all 16 [valuation batches](VALUATION_STABILITY.md) and the original [Phase 5 baseline](PHASE5_BALANCE.md). From the root run the following sequentially in PowerShell. Research files stay under target/simulation-2.

```powershell
$env:PYTHONPATH = 'data/pipeline/src'
data/pipeline/.venv/Scripts/python.exe -m draftory_data.curve_study
data/pipeline/.venv/Scripts/python.exe -m draftory_data.curve_study inputs
$env:BALANCE_POOL = 'lighter'
$env:MATCHUPS_COMPARE = '1'
foreach ($name in 'live-current','live-linear-14','pooled-current','pooled-linear-18','pooled-linear-14','pooled-linear-13') {
  $env:CURVE_STUDY = $name
  node --experimental-strip-types scripts/balance-pass.mjs 65 2025
  if ($LASTEXITCODE) { throw "Failed $name" }
}
Remove-Item Env:CURVE_STUDY, Env:MATCHUPS_COMPARE, Env:BALANCE_POOL
node scripts/curve-report.mjs
```
