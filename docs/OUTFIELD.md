# Simulation 2.3 · Outfield arms and runner advancement

The three outfield assignments on the drafted team affect whether a lone opponent runner stops at second or takes third on a single, scores from second on a single, or scores from first on a double. The app shows the arm at the selected position. This estimates how often runners hold, with no direct measurement of throw speed. It leaves outs, hit types, stolen bases, multiple runners, opponent arms and historical WAR untouched.

## Evidence and limits

Retrosheet identifies a scorer with the runner's ID in run1 or run2. The old extractor looked for a numeric flag. That excluded 25,327 scoring singles and 13,997 scoring doubles from individual runner and arm samples. The frozen 2.1–2.2 control build preserves its old sample for reproducible pricing. The new export refits both effects from 210,728 clean safe decisions across 2000–2025. These are regular-season full play records with a lone runner, unchanged outs and the batter on the expected base. Exclude bunts and recorded errors.

Keep games together in three groups by CRC32 of the game ID modulo three. Each year, train on two groups and score the third, rotating through all three. Compare each fielder with peers at the same position, hit type, starting base and outs. Pool a player's residuals across outfield positions. Require 20 observations for the context and 15 for the fielder. Add 100 neutral opportunities, cap the residual at 10 percentage points and apply one quarter of it. This conservative scaling followed exploratory comparisons on these same years. The full-strength single-position model failed. Treat this as internal validation, with no untouched external test set.

The engine does not draw a ball location. Instead, weight each of the three fielders by the season's share of the relevant plays that went to that position. Use all three defenders when scoring withheld plays, without revealing which one fielded the hit. Compare against the runner-adjusted prediction. The reduction in summed squared probability error was 7.49 across all seasons, positive in 21 of 26 including 2021. Dividing by the root sum of squared annual changes gives 3.31 against a screening threshold of 1.96. The runner effect improved all 26 years. The small gain supports a modest effect only. Positioning, parks and runner selection may also influence it.

After screening, fit the complete season. 3,853 player-seasons have nonzero arm contributions. Sparse or unmatched players stay neutral. In each eligible LF, CF and RF row, store three groups for zero, one and two outs. Each group contains first on a single, first on a double and second on a single, in that order, in millionths of the safe pair. Rust selects by fielding assignment and profile ID and shifts weight only between those two destinations with the same random draw.

## Reproduce the comparison

Follow [the edition build](MLB_ERAS.md). Retain the [2.2 controls](PITCHING.md), rebuild the native balance example and WASM, and run from the repository root.

```powershell
$env:BALANCE_POOL = 'lighter'
$env:OUTFIELD_COMPARE = '1'
foreach ($year in 2025..2000) {
  node --experimental-strip-types scripts/balance-pass.mjs 65 $year
  if ($LASTEXITCODE) { throw "Failed comparison for $year" }
}
Remove-Item Env:OUTFIELD_COMPARE, Env:BALANCE_POOL
node scripts/staff-report.mjs --outfield --verify
```

The draft heuristic uses the original running ratings to keep picks and lineups fixed. The comparison checks bundle differences and requires identical draft records. Use `--pin` only when accepting new hashes.

## Balance at 65 credits

Across 2,340 identical drafts with 10 seeded seasons each, average wins were 84.36 in both versions. The share reaching 82 wins went from 66.36% to 66.32%, and the share reaching 90 wins went from 22.68% to 22.69%. Of 23,400 pairs, 5,303 finished with different win totals. This measures the runner correction and arm effect together under the ordered draft strategy. It does not isolate the value of choosing any one fielder.
