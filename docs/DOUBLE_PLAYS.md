# Simulation 2.4 · Turning two

On a ground ball with a lone runner on first and zero or one out, a shortstop can improve the feed to second. The second baseman can improve the pivot and throw to first. Below-average ratings can also reduce the chances of a double play. A player at another position gets neither adjustment. The opponent's defense remains at the existing baseline.

## Evidence

The original screen used the first fielder alone. This version distinguishes the fielder who starts the play from the one recording the force at second. Use the pinned Retrosheet regular-season files for 2000–2025, keeping full play records with a clean ground ball and a force at second. Match the fielding sequence to the first fielder, lead runner retirement, double-play flag, out count and batter on first for a single out. Exclude errors, bunts, ambiguous sequences, extra runners and unknown batter handedness. There were 74,993 qualifying plays.

Within each year assign whole games to three groups by CRC32 of game ID modulo three. Train on two groups and score the third, rotating through all three. Estimate success relative to plays with the same outs, batter handedness, feeding position and pivot position. Require 20 plays per context and 20 eligible opportunities for a player in a role. Add 150 neutral opportunities and cap each difference at eight percentage points before weighting by how frequently the role occurs at that out count.

The simulation has no hit direction for this play. Score predictions using only the out count and the assigned infielders, without looking ahead to which fielder gets the ball. The gain is the sum of reductions in squared probability error. Divide total gain by the root sum of squared annual gains for the screening ratio. Require a ratio above 1.96 and a positive gain in 2021. Use the same tests for the combined model and for adding each effect to the other.

| Candidate           |  Gain | Ratio | 2021 gain | Decision |
| ------------------- | ----: | ----: | --------: | -------- |
| Shortstop feed      | 1.454 |  2.66 |     0.062 | Use      |
| Second-base pivot   | 6.274 |  2.38 |     0.367 | Use      |
| Second-base feed    | 0.047 |  0.36 |     0.031 | Neutral  |
| Shortstop pivot     | 2.653 |  2.30 |    −0.054 | Neutral  |
| Both selected roles | 7.269 |  2.71 |     0.420 | Use      |
| Add pivot to feed   | 5.815 |  2.26 |     0.357 | Use      |
| Add feed to pivot   | 0.995 |  2.00 |     0.053 | Use      |

The combined forecast improved 18 of 26 seasons. These are internal screening results. The shortstop's incremental effect only narrowly cleared the gate. Teammates, runner speed, hitter speed and contact quality can influence the estimates. Treat them as modest historical associations. The same folds were used to select and evaluate the roles.

Refit on complete seasons after screening. The release includes 755 second-base and 475 shortstop ratings. Sparse and unmatched records stay neutral. The optional doublePlay matrix contains two rows in 2B and SS order, each with zero-out and one-out contributions in millionths. Rust uses the assigned profile IDs. Only tickets inside the existing force or ground double-play alternatives can move. Absent pairs, steals, errors, other contact results, two outs and other base states keep their original probabilities.

## Reproduction

Follow the [historical release build](MLB_ERAS.md). Keep the [2.3 paired seasons](OUTFIELD.md). The balance tool retains the same draft heuristic as that comparison. Rebuild the native balance example and WASM before running these commands from the repository root.

```powershell
$env:BALANCE_POOL = 'lighter'
$env:TURNS_COMPARE = '1'
foreach ($year in 2025..2000) {
  node --experimental-strip-types scripts/balance-pass.mjs 65 $year
  if ($LASTEXITCODE) { throw "Failed comparison for $year" }
}
Remove-Item Env:TURNS_COMPARE, Env:BALANCE_POOL
node scripts/staff-report.mjs --turns --verify
```

## Balance at 65 credits

Across 2,340 identical drafts and ten seeded replays each, the average stayed at 84.36 wins. Compared with Simulation 2.3, the share reaching 82 wins moved from 66.32% to 66.38% and the share reaching 90 wins from 22.69% to 22.74%. Win totals changed in 2,782 of 23,400 pairs. The paired mean change rounds to zero with an approximate 95% margin of 0.01 wins, grouping replays by draft. These figures measure the ordered drafting strategy. Prices and eligibility remain unchanged.
