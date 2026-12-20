# Phase 5 · Simulation 2.5 balance audit

This is an offline comparison of the published editions, 2000–2025. No changes to prices, the 65-credit budget, the engine or live assets.

## Findings

Keep the 65-credit cap and both goals. The ordered strategy reached 82 wins in 66.34% of seasons and 90 wins in 22.84%. These rates meet the current gameplay goals. The audit covers 117,000 strategy and control seasons and 16,800 substitution seasons. The [2025 valuation follow-up](VALUATION_25.md) found too much variation between runs to recommend changing prices.

| Strategy        |  Wins | Runs scored | Runs allowed |    82+ |    90+ | Spend | Spent all 65 |
| --------------- | ----: | ----------: | -----------: | -----: | -----: | ----: | -----------: |
| First           | 74.78 |      717.77 |       781.08 | 18.12% |  2.26% | 41.51 |        0.77% |
| OPS             | 83.65 |      810.25 |       782.34 | 62.39% | 20.21% | 58.21 |       22.65% |
| Value           | 83.76 |      810.56 |       781.63 | 62.85% | 20.69% | 57.97 |       19.36% |
| Ordered         | 84.36 |      816.84 |       781.43 | 66.34% | 22.84% | 57.97 |       19.36% |
| Average defense | 84.30 |      816.78 |       782.11 | 66.19% | 22.53% | 57.97 |       19.36% |

Reordering added 0.60 ± 0.10 wins with identical players. Individual fielding added 0.07 ± 0.02 wins versus average defense, based on unrounded means. Ordered beat OPS by 0.71 ± 0.11 wins. The bundled value heuristic alone was close to OPS.

The ordered strategy left 7.03 credits on average, spent 55 or less in 32.74% of drafts and faced a single legal offer in 0.30% of drafts. Budget can still limit earlier offers. Only 4.15% of rosters averaged at least 90 wins over their ten replays, while 77.09% averaged at least 82. Ten replays give a noisy estimate of each team's strength.

### Interpretation

1. **2020.** The ordered strategy reached 90 wins 34.33% of the time versus 16.78% in 2024. Even OPS reached 31.22% in 2020. Of 414 available cards, 290 had fewer than 200 PA, compared with 207 of 567 in 2019. On hits, walks and hit-by-pitches per 1,000 PA, ordered versus opponent profiles averaged 333.88 versus 324.63 in 2020 and 334.55 versus 330.10 in 2019. These are unweighted input probabilities before matchup adjustments. Accept the shortened 2020 season as an exception and leave it in the overall results. No special tuning is planned.
2. **Defense and DH.** Check position use before changing a player's price. In 2025 Ryan Jeffers (5) beat Oneil Cruz (7) by 1.37 wins at DH. In 2019 Paul Goldschmidt (5) beat Jose Iglesias (7) by 2.26 at DH and Yandy Diaz (7) by 0.59 at first. In 2016 Nick Ahmed (1) beat Alexei Ramirez (1) by 0.62 wins at shortstop. These are examples selected for review, not general rankings.
3. **Advancement.** All 26 editions share the same neutral probabilities in three tested situations. With one runner and equal weighting for zero, one and two outs, a runner goes first to third on a single 29.94%, scores from second on a single 54.75% and scores from first on a double 39.79%. These are published transition weights before runner and arm adjustments. Actual in-game frequencies can differ. Evaluate season-specific baselines separately before tuning.

### Matched substitutions

Each pair used 100 seasons per player. Differences are cheaper minus costlier for DH and first base, stronger range minus the same-price alternative for shortstop and center field. Negative runs allowed means better prevention. Approximate win half-widths use variation across qualifying years.

| Position | Pairs | Mean credits | Win difference | Runs scored | Runs allowed |
| -------- | ----: | ------------ | -------------: | ----------: | -----------: |
| DH       |    26 | 4.77 vs 7.00 |   +0.50 ± 0.23 |       +5.81 |        +0.06 |
| 1B       |     7 | 4.43 vs 7.00 |   +0.01 ± 0.35 |       +1.73 |        +0.18 |
| SS       |    26 | 3.54 each    |   −0.50 ± 0.27 |      −10.01 |        −5.08 |
| CF       |    25 | 4.76 each    |   −0.31 ± 0.27 |       −6.25 |        −2.60 |

### Ordered results by edition

900 seasons per row. Runs are per 162 games. Rates are percentages of seasons.

| Year |  Wins | Scored | Allowed | 82+ (%) | 90+ (%) | Spend |
| ---- | ----: | -----: | ------: | ------: | ------: | ----: |
| 2025 | 84.14 | 765.40 |  733.59 |   64.78 |   20.89 | 57.93 |
| 2024 | 83.63 | 738.39 |  712.41 |   64.22 |   16.78 | 55.98 |
| 2023 | 83.40 | 788.97 |  763.58 |   62.56 |   18.78 | 56.14 |
| 2022 | 84.49 | 737.10 |  702.65 |   67.33 |   22.78 | 57.41 |
| 2021 | 84.36 | 802.44 |  767.47 |   65.78 |   23.67 | 56.42 |
| 2020 | 86.62 | 826.14 |  765.28 |   77.11 |   34.33 | 57.50 |
| 2019 | 84.60 | 862.05 |  822.90 |   67.44 |   22.89 | 59.59 |
| 2018 | 84.48 | 798.07 |  760.04 |   66.67 |   23.67 | 59.76 |
| 2017 | 84.88 | 851.74 |  809.62 |   69.67 |   25.56 | 59.77 |
| 2016 | 84.58 | 812.26 |  774.86 |   69.56 |   21.11 | 58.63 |
| 2015 | 85.29 | 774.41 |  732.33 |   71.22 |   25.00 | 57.73 |
| 2014 | 83.61 | 729.20 |  705.02 |   60.67 |   19.44 | 58.39 |
| 2013 | 84.02 | 757.52 |  729.03 |   66.11 |   21.89 | 58.21 |
| 2012 | 83.88 | 785.52 |  757.02 |   63.44 |   20.33 | 58.71 |
| 2011 | 84.21 | 771.04 |  739.39 |   66.33 |   21.00 | 59.50 |
| 2010 | 83.98 | 796.37 |  766.74 |   63.33 |   20.22 | 57.50 |
| 2009 | 83.37 | 843.91 |  816.72 |   59.56 |   19.78 | 58.73 |
| 2008 | 84.74 | 847.64 |  807.87 |   68.56 |   25.22 | 58.76 |
| 2007 | 84.47 | 872.06 |  833.62 |   66.89 |   23.11 | 57.08 |
| 2006 | 85.22 | 888.81 |  843.38 |   69.22 |   28.33 | 57.40 |
| 2005 | 84.47 | 841.49 |  804.81 |   67.78 |   22.89 | 57.24 |
| 2004 | 83.71 | 866.55 |  838.27 |   61.78 |   20.78 | 57.80 |
| 2003 | 83.90 | 855.38 |  821.56 |   64.33 |   20.56 | 57.99 |
| 2002 | 84.55 | 840.42 |  800.55 |   67.22 |   24.00 | 57.14 |
| 2001 | 84.27 | 856.70 |  821.71 |   63.67 |   26.78 | 57.87 |
| 2000 | 84.61 | 928.31 |  886.82 |   69.56 |   24.00 | 58.02 |

## Design

Run the native season simulator with 30 opponents and 162 games. Use draft seeds 1001–1090 in each year and ten consecutive simulation seeds per draft starting at ten times the draft seed. The same initial seed can lead to different later offers as picks and budgets change. No rerolls. Each year contributes equally. These are bot outcomes, not measured human win rates.

- **First** takes the first legal offer.
- **OPS** takes the highest historical on-base plus slugging average.
- **Value** uses the previous balance study's heuristic for OPS, running, fielding, positional flexibility and remaining budget, then makes eligible defensive swaps. These three strategies bat in position order.
- **Ordered** reuses the value roster and assignments. It sorts by OPS, picks a leadoff hitter by OBP and a cleanup hitter by slugging. Require every roster, order, seed and result to reproduce the earlier Simulation 2.5 matchup run exactly.
- **Average defense** keeps the ordered lineup, running, handedness and opposing teams fixed. Set error ratios to league average and remove individual range, throwing and double-play effects. This measures the fielding contribution of those particular teams relative to average. It does not measure the full spread between elite and poor fielders.

Each strategy has 2,340 drafts or matched roster variants and 23,400 seasons. Paired win differences use an approximate 95% half-width from variation between draft-level differences. Reusing offers, cards and simulation seeds means these estimates describe this experiment only.

## Card checks

Select candidates from prepared batting profiles before simulating. Require 200 historical PA and eligibility at the tested position. In each qualifying year and position use the first ten first-offer rosters containing neither player that can afford both substitutions. Replace the same slot, leaving the other eight hitters unchanged. Replay ten identical seeds per roster starting at 50,000 plus ten times the draft seed. The substitutions respect eligibility and the cap but do not require the player to have been offered. A player can qualify at multiple positions.

- **DH and 1B** compare a card costing at most five with one costing seven through twelve. Require the cheaper hitter to have at least as much probability of reaching by hit, walk or hit by pitch and at least as many expected total bases on hits per PA. Take the largest reach advantage. An initial narrower screen of four versus eight found very few pairs. The wider screen is exploratory.
- **SS and CF** compare equal prices. Take the largest range advantage where the positive-range fielder gives up some or all of that offensive advantage to a neutral or negative-range peer. The specialist must rank no higher on either batting measure. These swaps include hitting, baserunning and all fielding skills. They do not isolate a single rating.

The selected pairs deliberately stress the pricing system. They cannot tell us how common bargains are. A DH comparison ignores a player's value at other positions. The ten rosters per pair are a small sample. Treat individual names as follow-up candidates, especially after screening many players.

## Reproduce

Use the [published edition build](MLB_ERAS.md) and [Simulation 2.5 comparison](MATCHUPS.md) to prepare the pinned matchup bundles and matchup replay files. From the repository root in PowerShell:

```powershell
cargo build --locked --release --example balance
$env:BALANCE_POOL = 'lighter'
$env:MATCHUPS_COMPARE = '1'
$env:PHASE5 = '1'
foreach ($year in 2025..2000) {
  node --experimental-strip-types scripts/balance-pass.mjs 65 $year
  node --experimental-strip-types scripts/phase5-cards.mjs $year
}
Remove-Item Env:PHASE5, Env:MATCHUPS_COMPARE, Env:BALANCE_POOL
node scripts/phase5-report.mjs
```

The report checks hashes, spend, lineup size, seed order, matched assignments, original replay results and sample counts. Raw results stay in target/simulation-2.
