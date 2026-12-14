# Opponent pitching in Simulation 2.2

Each of the 30 opponents in each of 26 editions uses its own historical staff for the entire game. Only the drafted hitters face that staff. The drafted team's pitching remains at the season average. There are no individual pitchers, rotations, fatigue or bullpen changes.

Game details show the observed share of plate appearances ending in a strikeout, walk or home run against that team. The simulation gives smaller samples less weight. These estimates include the effects of the opponents a club faced and its parks. They measure historical staff results, not isolated pitcher talent.

## Evidence

Use full regular-season plate appearances from the pinned Retrosheet play files. Group by pitching club and year. Assign each game to one of three groups using CRC32 of its game ID modulo three. Predict each group using only the other two, including for league averages and the amount of shrinkage.

For each event, subtract estimated binomial sampling noise from the variance of team rates. If the remaining variance is zero, use the league rate. Otherwise shrink observed rates toward the league rate with a prior sample size equal to the league Bernoulli variance divided by the remaining variance. Convert to multipliers relative to all remaining outcomes. Rust applies the millionths multipliers to the hitter's outcome weights and normalizes the distribution before sampling.

The table gives the reduction in summed squared probability error per season against a league-average forecast. Positive numbers favor team pitching. Margins are 1.96 standard errors across seasons. Each event must clear zero after subtracting its margin both alone and in combination. The same folds select and evaluate effects, so this is a screening check, not a separate final test.

| Event      | Seasons improved alone | Average reduction together | Margin |
| ---------- | ---------------------: | -------------------------: | -----: |
| Strikeouts |               26 of 26 |                     47.282 |  8.649 |
| Walks      |               26 of 26 |                      7.388 |  1.602 |
| Home runs  |               22 of 26 |                      0.498 |  0.176 |

## Balance comparison

Across 2,340 value-based drafts with ordered lineups (90 per year), the 23,400 paired season replays gave these results at 65 credits. The paired change was −0.06 wins with an approximate 95% margin of 0.06 wins, grouping replays by draft. These are strategy benchmarks. Human players may see different results.

| Pitching       | Mean wins | 82+ wins | 90+ wins |
| -------------- | --------: | -------: | -------: |
| League average |     84.42 |   66.48% |   23.09% |
| Opponent staff |     84.36 |   66.36% |   22.68% |

Follow the [edition build](MLB_ERAS.md) through staff generation, retaining the league-average replay files for the original three editions and each added year. Run from the repository root.

```powershell
$env:BALANCE_POOL = 'lighter'
$env:STAFF_COMPARE = '1'
foreach ($year in 2025..2000) {
  node --experimental-strip-types scripts/balance-pass.mjs 65 $year
  if ($LASTEXITCODE) { throw "Failed staff comparison for $year" }
}
Remove-Item Env:STAFF_COMPARE, Env:BALANCE_POOL
node scripts/staff-report.mjs --verify
```

Use `--pin` only when accepting a reviewed new publication. The comparison checks original bundle hashes, matching rosters, schedules and drafts. Each draft has ten seeded replays. Changes in scoring can alter the subsequent random draws and how often teams bat, so runs allowed can also move slightly.
