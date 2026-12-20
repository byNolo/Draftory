# Simulation 2.0 budget comparison

This report preserves the original experiment. See the [Simulation 2.5 balance audit](PHASE5_BALANCE.md) for the current 26-season results.

Keep the current 65-credit cap during playtesting. Test edition-specific price calibration first. Increasing the cap helps 2016, has little effect in 2024 and gives 2025 the highest ceiling. Even at 80 credits, the 2016 lineup strategy won 90 games in only 5.41% of seasons.

## What a draft buys

At 65 credits, the value drafter spent 60.46 in 2025, 51.65 in 2024 and 64.93 in 2016. Of 85 drafts in each edition, 25 in 2016 included a single-option round. Neither modern edition had one. Average player prices were 5.09, 4.54 and 7.71 credits respectively. Only 157 of 542 cards in 2016 cost four credits or less, compared with 296 of 537 in 2025 and 304 of 526 in 2024.

With the batting order heuristic, 51 of 85 teams in 2025 reached 90 wins at least once in ten replays. In 2024 it was 48 and in 2016 it was 11. Only 22, 29 and zero respectively averaged 82 wins across those replays. A single high score and a consistently competitive lineup are different achievements.

## All budgets with the batting order heuristic

Each row covers 850 seasons. Forced counts single-option rounds across 85 drafts. The last column compares mean wins against 65 credits using an approximate 95% paired interval over 85 draft seeds.

| Year | Cap | Spent | Forced | Wins  | 82+    | 90+    | 95+   | 100+  | Best | Change vs 65   |
| ---- | --- | ----- | ------ | ----- | ------ | ------ | ----- | ----- | ---- | -------------- |
| 2025 | 60  | 57.76 | 0      | 79.38 | 36.59% | 6.94%  | 0.82% | 0.00% | 99   | -0.82 +/- 0.65 |
| 2025 | 65  | 60.46 | 0      | 80.19 | 41.65% | 10.00% | 1.88% | 0.24% | 103  | 0.00 +/- 0.00  |
| 2025 | 70  | 62.52 | 0      | 80.42 | 43.88% | 8.12%  | 2.59% | 0.47% | 103  | 0.23 +/- 0.62  |
| 2025 | 75  | 64.13 | 0      | 81.08 | 48.59% | 13.41% | 3.18% | 0.82% | 102  | 0.89 +/- 0.74  |
| 2025 | 80  | 66.06 | 0      | 82.13 | 53.29% | 16.12% | 4.47% | 0.59% | 109  | 1.94 +/- 0.75  |
| 2024 | 60  | 51.21 | 2      | 80.46 | 42.59% | 10.00% | 1.76% | 0.24% | 100  | -0.09 +/- 0.51 |
| 2024 | 65  | 51.65 | 0      | 80.55 | 43.41% | 10.12% | 2.35% | 0.24% | 102  | 0.00 +/- 0.00  |
| 2024 | 70  | 51.94 | 0      | 80.52 | 42.71% | 9.65%  | 2.71% | 0.47% | 103  | -0.02 +/- 0.40 |
| 2024 | 75  | 51.94 | 0      | 80.58 | 43.76% | 8.59%  | 2.35% | 0.35% | 103  | 0.03 +/- 0.46  |
| 2024 | 80  | 52.28 | 0      | 80.62 | 42.47% | 10.12% | 2.71% | 0.35% | 102  | 0.08 +/- 0.50  |
| 2016 | 60  | 59.93 | 42     | 73.93 | 12.24% | 0.82%  | 0.12% | 0.00% | 97   | -1.67 +/- 0.60 |
| 2016 | 65  | 64.93 | 30     | 75.60 | 16.82% | 1.65%  | 0.12% | 0.00% | 95   | 0.00 +/- 0.00  |
| 2016 | 70  | 69.80 | 19     | 76.68 | 24.59% | 3.41%  | 0.12% | 0.00% | 96   | 1.09 +/- 0.55  |
| 2016 | 75  | 74.53 | 12     | 78.15 | 31.18% | 4.35%  | 0.94% | 0.00% | 98   | 2.55 +/- 0.56  |
| 2016 | 80  | 79.11 | 9      | 79.21 | 36.94% | 5.41%  | 0.82% | 0.00% | 99   | 3.61 +/- 0.58  |

## Strategy and luck at 65 credits

| Edition | First offer | Highest OPS | Value | Value with batting order | Replay SD | Across-roster SD |
| ------- | ----------- | ----------- | ----- | ------------------------ | --------- | ---------------- |
| 2025    | 71.93       | 79.46       | 79.82 | 80.19                    | 6.47      | 2.57             |
| 2024    | 71.12       | 79.82       | 79.98 | 80.55                    | 6.49      | 2.27             |
| 2016    | 72.39       | 74.64       | 75.42 | 75.60                    | 6.31      | 1.18             |

Entries are mean wins. The last two columns show standard deviations in wins for the ordered strategy. Replay variance averages each roster's sample variance. Estimated across-roster variance subtracts one tenth of replay variance from the variance of ten-season means. This describes variation under one policy, including differences in offers. It cannot estimate a percentage of human skill.

Choosing OPS over the first card gained 7.53, 8.70 and 2.25 wins respectively. The batting order change alone gained 0.38 +/- 0.52, 0.56 +/- 0.46 and 0.18 +/- 0.46 wins. Only 2024 has an interval excluding zero, before adjusting for multiple comparisons. A single replay can easily obscure a small lineup advantage.

## Method and reproduction

Use the [preview prerequisites](SIMULATION_2.md#reproduce-locally), then run from the repository root.

```sh
cargo build --locked --release --example balance
node --experimental-strip-types scripts/balance-pass.mjs
node scripts/balance-report.mjs
```

The benchmark runs 3 editions x 5 caps x 4 strategies x 85 draft seeds x 10 replays, totaling 51,000 scored 162-game seasons. All strategies use draft seeds 1 through 85 and season seeds ten times the draft seed plus 0 through 9. Changing a pick or cap can change later offers. No rerolls. Identical rosters and seeds can repeat across policies or caps. Each comparison pairs by seed and treats the ten replays as one cluster.

First takes the first legal offer. OPS ranks by historical on-base plus slugging. Value adds 0.04 times the fractional reduction in error rate, adds 0.005 per additional open non-DH position and subtracts 0.01 per credit above the remaining per-slot allowance until the final pick. It then makes legal swaps that improve summed error avoidance. These are experimental drafting weights only.

Ordered reuses the value roster and defense. Start with descending OPS, lead off with the highest OBP among the first five, then bat the highest slugging hitter among slots three through five fourth. This tests a simple heuristic, without searching for the best possible lineup or consulting simulated outcomes.
