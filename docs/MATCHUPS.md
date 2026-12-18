# Lefty and righty matchups · Simulation 2.5

Each opponent uses the share of plate appearances pitched by lefties that season. Compare that share with the PA-weighted MLB average for the year. A right-handed hitter generally walks a little more against a lefty-heavy staff. The reverse holds for left-handed hitters. Your pitching stays league average. The game never assigns a starter or relief pitcher.

## Estimation

The Retrosheet extract covers 4,705,922 full regular-season plate appearances across 780 team seasons (2000–2025). Check each staff total against the pitching data. Require at least 20 appearances against each hand and the same dominant batting side in at least 90% of appearances in both groups. Leave switch hitters and weak or missing samples neutral.

For each eligible hitter calculate the difference between walk rates against lefties and righties. Average those differences among other eligible hitters with the same batting side that season, weighting by L × R / (L + R) plate appearances. Require at least 150 effective comparisons from peers. Individual splits alone were too noisy. Use the peer estimate only.

Multiply the peer difference by the opponent's excess lefty share. Both inputs use millionths. After applying normal opponent pitching strength, Rust transfers probability between walks and other contact, without an extra random draw. A league-average mix changes nothing. No direct adjustment applies to hits or strikeouts.

## Evidence and limits

Withhold whole games in three folds per year and refit hitters, staff ratings, mixes and peers on the remaining games. Compare squared prediction errors against the staff model with the existing 200 PA hitter prior. Check actual pitcher hand as a diagnostic, then hide that hand and use only the staff mix. Require positive 2021 gain and total gain above 1.96 times the root sum of squared annual gains in both tests. This exploratory screen uses the same seasons for model selection and evaluation. It is not independent confirmation.

| Outcome   | Staff mix gain | Positive seasons |
| --------- | -------------: | ---------------: |
| Walk      |          5.099 |               19 |
| Strikeout |          0.537 |               13 |
| Home run  |          0.657 |               14 |
| Single    |         -0.209 |               12 |
| Double    |          0.790 |               15 |
| Triple    |         -0.003 |               14 |

Only walks passed. The walk gain was 2.07 times the annual scale with staff mix and 4.79 times with known hand. The separate switch-hitter walk check fell short at 1.74 with negative 2021 gain.

## Balance

After the [edition build](MLB_ERAS.md), use the release balance example with BALANCE_POOL=lighter. Run node --experimental-strip-types scripts/balance-pass.mjs 65 YEAR for each year, first with TURNS_COMPARE=1 alone and then MATCHUPS_COMPARE=1 alone. Run node scripts/staff-report.mjs --matchups --verify.

Identical 65-credit drafts and seed sets across 26 seasons (90 drafts × 10 simulations each) yielded 84.36 mean wins in both versions. The share reaching 82 wins went from 66.38% to 66.34%, and 90 wins from 22.74% to 22.84%. Mean season runs scored changed by +0.05 and runs allowed by +0.02. These are simulated drafts, not player success rates.
