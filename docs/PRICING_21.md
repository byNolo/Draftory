# Simulation 2.1 pricing and balance

This report preserves the original experiment. See the [Simulation 2.5 balance audit](PHASE5_BALANCE.md) for the current 26-season results.

Keep 65 credits. Use the lighter season rank curve for the beta. It removes the 2016 affordability bottleneck in this sample while keeping modern mean wins close to the previous game. The editions still differ in difficulty. Playtest 2016 as the easier season before tuning again.

## What changes for players

Of 1,605 cards, 1,191 changed price. Every edition averages 4.58 credits per card. Player skills, eligibility, the simulation and the 82 and 90 win goals stay the same. The beta stores new drafts and previous attempts separately from older browser saves. Earlier drafts cannot be resumed under these prices.

The table uses the value strategy with a reordered lineup. Each year has 85 drafts and ten simulations per draft. The final column is the mean paired win change and approximate 95% interval half-width, clustered by draft.

| Season | Wins before → after | 82+ before → after | 90+ before → after | Mean spent before → after | Win change   |
| ------ | ------------------- | ------------------ | ------------------ | ------------------------- | ------------ |
| 2025   | 80.02 → 80.38       | 40.12% → 44.94%    | 9.18% → 8.35%      | 60.75 → 56.44             | +0.36 ± 0.53 |
| 2024   | 80.49 → 80.65       | 41.53% → 44.35%    | 10.35% → 9.53%     | 51.64 → 57.13             | +0.16 ± 0.56 |
| 2016   | 75.78 → 84.26       | 18.59% → 67.06%    | 1.41% → 22.71%     | 64.89 → 57.69             | +8.49 ± 0.79 |

In 2016, 26 of 85 value drafts previously had a single-option round. All three drafting strategies across all three years had zero such rounds with the new prices. A player can still spend too aggressively. The bots left 7–9 credits on average with the ordered strategy. Watch for unused budget during human playtests.

Picking by OPS gained 8.12, 8.17 and 8.55 wins over taking the first offer in 2025, 2024 and 2016. The value strategy added only 0.05, 0.15 and 0.10 wins over OPS, all within sampling uncertainty. Reordering that lineup added 0.37, 1.04 and 0.48 wins. The results support choosing hitters carefully. They give little evidence for an advantage from this particular value strategy over OPS.

## Alternatives and limitations

The experiment covers 81,600 simulated seasons. Each comparison uses the same 85 draft seeds and ten replay seeds per draft, no rerolls, three editions and four strategies. The ordered strategy shares the value roster. Affordability can change the offers. Each draft must replay exactly. These are exploratory comparisons on shared seeds, without an independent human or holdout sample.

- The prior prices (skills) and old curve with new measurements (remeasured) each ran 10,200 seasons at 65. Remeasurement alone made 2016 worse, with 67 of 85 value drafts facing a single option and only 0.35% of ordered seasons reaching 90 wins.
- The steeper rank curve (repriced) ran 51,000 seasons. Ordered mean wins for caps 60 / 65 / 70 / 75 / 80 were 78.86 / 79.67 / 80.42 / 80.90 / 81.53 in 2025, 78.22 / 79.21 / 80.20 / 80.35 / 80.29 in 2024 and 82.28 / 83.04 / 83.90 / 84.74 / 84.88 in 2016. At 65 the modern 90-win rates fell to 6.24% and 5.76%. Raising the cap also helped the already easier 2016 edition.
- The chosen curve (lighter) ran 10,200 seasons at 65. The modern 90-win rates remain slightly below the 10–15% goal and 2016 exceeds it. The top 1% spans 15–30 credits, so a small shift in measured rank can move a star several credits. Check repeatability and season difficulty with fresh seeds before further changes.

## Reproduction

Follow [Simulation 2.1 setup](SIMULATION_2.md) through draftory_data.reprice. Rust compares each player with a reference DH in 24 team contexts per year, skipping incumbents and cycling eligible defensive positions. The replaced fielder moves to DH. A DH-only player stays there. Python centers each of the 37,872 run differences against its trial mean, averages per player and ranks within year. Ties share the midpoint. Interpolate the LIGHTER knots in reprice.py and round half up to whole credits. The median costs four credits, the 93rd percentile nine and the top card 30. Only the lighter catalog carries the release policy.

```powershell
cargo build --release --example balance
foreach ($pool in 'skills','remeasured','lighter','repriced') {
  $env:BALANCE_POOL = $pool
  node --experimental-strip-types scripts/balance-pass.mjs 65
  node scripts/balance-report.mjs --prices
}
foreach ($cap in 60,70,75,80) {
  node --experimental-strip-types scripts/balance-pass.mjs $cap
}
node scripts/balance-report.mjs
Remove-Item Env:BALANCE_POOL
```
