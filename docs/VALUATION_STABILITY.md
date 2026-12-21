# Simulation 2.5 · Price stability for the 2025 card pool

## Decision

The [superstar pricing follow-up](SUPERSTAR_PRICES.md) tested eight smoother curves and retained the current prices.

Use eight batches per estimate for a future 2025 pricing review, averaging 189 simulations per player (152–192 after duplicate exclusions). Validate against another eight disjoint batches and require at least 511 of 537 cards within one credit on that comparison. Flag unstable cards separately. Keep current live prices.

Five batches first cleared 95% on average but only passed in 37 of 64 comparisons. Eight passed in 62 of 64, including the prespecified even/odd split (97.95%). No tested size passed every split. The full sample supersedes interim averages based on fewer batches.

All agreement columns are percentages. Worst is the lowest overall within-one rate in any tested split.

| Batches per side | Mean seasons per player per side | Exact | Within one | Worst | Passing splits | 10+ exact | 10+ within one |
| ---------------- | -------------------------------: | ----: | ---------: | ----: | -------------: | --------: | -------------: |
| 1                |                             23.6 | 33.49 |      74.74 | 57.91 |          0/120 |     23.96 |          47.79 |
| 2                |                             47.2 | 42.37 |      85.51 | 72.07 |           0/64 |     28.52 |          59.28 |
| 3                |                            70.79 | 47.64 |      90.88 | 80.45 |           5/64 |     33.94 |          66.89 |
| 4                |                            94.39 | 50.88 |      93.29 | 85.47 |          23/64 |     37.99 |          72.56 |
| 5                |                           117.99 | 55.00 |      95.33 | 87.34 |          37/64 |     41.70 |          77.05 |
| 6                |                           141.59 | 57.41 |      96.46 | 91.43 |          49/64 |     44.87 |          80.08 |
| 7                |                           165.18 | 60.64 |      97.27 | 92.55 |          57/64 |     49.61 |          82.86 |
| 8                |                           188.78 | 62.36 |      97.66 | 93.67 |          62/64 |     52.98 |          85.06 |

## Individual cards

At eight batches, 71 cards individually agreed within one credit in fewer than 95% of comparisons. The 10+ group never reached 95% on average at any tested count. The current curve rises from 15 to 30 credits in the last percentile. Among 537 players, moving one untied rank in that segment can shift a quote by roughly 2.8 credits before rounding.

| Player          | Live | Eight-batch range | Within one |
| --------------- | ---: | ----------------: | ---------: |
| Juan Soto       |   24 |             16–22 |     45.31% |
| Cal Raleigh     |   22 |             14–22 |     46.88% |
| George Springer |   19 |             16–24 |     50.00% |
| Nick Kurtz      |   16 |             19–24 |     54.69% |

Even a repeatable quote can differ from the live price. Treat the upper end as a separate review before adopting new prices. Increasing the sample for a single player in isolation would miss the effect of other players changing rank.

## What counts as repeatable

Two estimates pass if at least 95% of cards differ by no more than one credit. With 537 cards, at least 511 must agree. Exact matches and the 32 cards currently priced at 10 or more are separate diagnostics. The expensive group is fixed using live prices before comparing estimates.

## How the comparison works

Build on the [two-run pilot](VALUATION_25.md) with 14 additional batches. Each batch replays 24 reference rosters using 12,672 candidate seasons and 24 reference seasons. The 16 batches total 203,136 season simulations including the original 25,392. Within each batch the three roster strategies share eight season seeds. Successive batches add 1,000 to each seed. Every group keeps the same batting slots, position rotation and opponents. Skipping a player already on the reference roster leaves 19–24 candidate seasons per card per batch.

Pool centered run differentials for each card before ranking the entire pool with the existing season-relative price curve. Do not average rounded prices. Compare two groups of equal size with no shared batch. At one batch per side use all 120 pairs. At larger sizes use 64 distinct comparisons including the fixed even/odd split and deterministic random partitions. Different comparisons reuse batches. Their spread is a sensitivity check, not a confidence interval or 64 independent experiments.

Counts are **per estimate**. A fresh validation requires two estimates. Agreement measures sensitivity to simulation seeds. It does not establish that a player is correctly valued, that reference lineups are representative, or that another year will behave the same way.

## Reproduce

Prepare the pinned 2025 simulation bundle, original valuation rosters and two pilot files using [the pilot instructions](VALUATION_25.md). From the repository root in PowerShell, rebuild the example before using the new batch flag.

```powershell
cargo build --release --locked --example value_drafts
foreach ($batch in 2..15) {
  target/release/examples/value_drafts.exe 2025 --valuation25-batch $batch
  if ($LASTEXITCODE) { throw "Valuation failed for batch $batch" }
}
$env:PYTHONPATH = 'data/pipeline/src'
data/pipeline/.venv/Scripts/python.exe -m draftory_data.valuation_stability 2025 16
```

The tool rejects duplicate ratings and mismatched trial assignments. It prints comparisons and writes an ignored local review file at target/simulation-2/valuation-stability-2025-16.csv. Its price ranges and agreement rates use the largest split. The final column pools all 16 batches for research only. The audit does not publish prices.
