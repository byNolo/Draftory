# Simulation 2.5 valuation check · 2025

This offline experiment checks whether the existing pricing procedure produces stable results when the current simulator replaces the old one. It does not publish a catalog. The [balance audit](PHASE5_BALANCE.md) remains the reference for 82+ and 90+ win rates.

## Follow-up

The [16-batch stability study](VALUATION_STABILITY.md) supersedes this pilot for sample-size decisions.

## Recommendation

Keep the live prices. Across 25,392 simulated seasons, changing only the seeds moved more quotes than switching from the historical measurements to either new run. Some differences could be meaningful, but a single pass is too noisy to justify repricing all 26 editions. Test a larger seed sample and measure repeatability before reconsidering prices.

| Comparison               | Same | Higher | Lower | Changed by 2+ | Mean absolute change |
| ------------------------ | ---: | -----: | ----: | ------------: | -------------------: |
| Live to first run        |  223 |    159 |   155 |            96 |                0.825 |
| Live to repeat           |  216 |    164 |   157 |           100 |                0.857 |
| First run to repeat      |  201 |    164 |   172 |           119 |                0.922 |
| Live to pooled estimates |  243 |    149 |   145 |            71 |                0.730 |

Both runs put 14 cards at least two credits higher and 22 at least two credits lower. The following examples were selected after seeing results. They are candidates for further testing. The pooled price can fall outside the two quotes because pooling happens before ranking the entire pool.

| Player        | Live | First | Repeat | Pooled |
| ------------- | ---: | ----: | -----: | -----: |
| Nick Kurtz    |   16 |    24 |     24 |     24 |
| Jo Adell      |    6 |     9 |      9 |      9 |
| Michael Busch |   10 |    13 |     13 |     13 |
| Jose Altuve   |    7 |     4 |      4 |      4 |
| Rafael Devers |   13 |    10 |     10 |     10 |
| Juan Soto     |   24 |    16 |     22 |     16 |

## Method

Use all 537 published 2025 hitters. The original [Simulation 2.1 study](PRICING_21.md) uses 24 reference rosters, eight each from first-offer, cheapest and highest-OPS drafts. Replay those exact hitters and seeds against the current 30-team field with the published 2.5 skills. The previous measurement used nine opponents. The comparison combines changes to opponents and player mechanics.

For each trial replace the ninth hitter, rotate the candidate through eligible fielding positions and skip duplicates. Compare the 162-game run differential to the original roster, subtract the trial mean, then average each card's centered differences. Use the existing season-relative price curve. Each run includes 12,672 substitutions and 24 reference seasons. The eight seed values are reused across strategies.

Repeat with 1,000 added to each seed, keeping rosters and positions fixed. Pool the two centered estimates before applying the curve. Compare both runs with each other and with the original prices. A change across versions is hard to attribute to a particular mechanic when changing only the replay seeds also changes rankings.

## Reproduce

With the original paired inputs and valuation21 file from the [pricing study](PRICING_21.md) and the [pinned 2.5 edition](MLB_ERAS.md), run from the root in PowerShell.

```powershell
node --experimental-strip-types scripts/valuation25.mjs 2025
cargo build --locked --release --example value_drafts
target/release/examples/value_drafts.exe 2025 --valuation25
target/release/examples/value_drafts.exe 2025 --valuation25-repeat
$env:PYTHONPATH = 'data/pipeline/src'
data/pipeline/.venv/Scripts/python.exe -m draftory_data.valuation25 2025
```

The adapter verifies the pinned bundle, batting identities and assignments. The report requires identical player, trial and position coverage and exact reproduction of every live price from the archived measurements. Generated files remain under target/simulation-2.
