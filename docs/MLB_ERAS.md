# MLB seasons from 2000 to 2025

The Simulation 2.2 beta lists 26 seasons in three decades. Draft and simulate a single year at a time. The original 2016, 2024 and 2025 catalogs keep their IDs, prices and browser saves. For additional years the browser loads historical batting stints and simulation data together in one content-hashed file when a draft begins. It discards the previous season bundle on a successful switch.

See [opponent pitching](PITCHING.md) for the validation and replay comparison. The balance table below records the original league-average controls.

## What carries across eras

Each draft costs up to 65 credits. Eligibility requires at least 50 plate appearances and 10 observed games at a defensive position. Every eligible hitter can DH. The game uses the same 162-game, 30-opponent [schedule](SCHEDULE_AUDIT.md#full-league-release) and universal DH rules in every year. Historical team membership comes from batting stints. A traded player's card uses his aggregate season. Opponent lineups use the highest team plate appearance counts among eligible players. Team names and codes follow that year's publication.

These are modern-rule scenarios. The play outcomes use the existing model, with annual batting, running, fielding and opponent inputs. No attempt is made to reconstruct the real schedule, pitcher batting rules, roster changes or actual standings. The shortened 2020 sample has fewer qualified players and more neutral skill estimates. The game keeps the actual statistics on the cards and simulates a full season. The 2022 and 2023 editions overlap the training window for some game rules, so their results are not independent validation of those rules.

## Historical stats on draft cards

The advanced stats export reads the verified Lahman batting and team records. It matches all 14,158 player-seasons to the published catalogs by source ID, year and plate appearances. Each season has a separate display file under `target/simulation-2/advanced`. The release audit checks coverage and verifies the original simulation bundle hashes.

Draftory estimates OPS+ using the [MLB index formula](https://www.mlb.com/glossary/advanced-stats/on-base-plus-slugging-plus). Combine the hitter’s stints before calculating OBP and SLG. Weight AL and NL baselines from all hitters by each stint’s OBP denominator and at-bats respectively. Divide the resulting index by the plate-appearance-weighted Lahman batting park factor expressed relative to 100. Round once to the nearest integer. The baseline includes pitchers who batted. Published numbers may differ because park and league adjustments vary.

## Build additional editions

First prepare the three original [Simulation 2.1 editions](SIMULATION_2.md). Use the same verified Lahman 2025 source, migrations and Retrosheet inputs. The extra play archives are pinned by URL, byte count and SHA-256 in data/pipeline/src/draftory_data/resources/eras.lock.json. Put those zip files unchanged in data/raw/retrosheet-running. Keep local sources and generated outputs outside Git.

Run from the repository root with the pipeline environment activated. Each Python command also accepts a space-separated subset of additional years after its arguments. Original years are excluded to preserve existing releases.

```powershell
cargo build --locked --release --example balance --example value_drafts --example project_season
npm run build:wasm
python -m draftory_data.era_publications
python -m draftory_data.eras extract
python -m draftory_data.eras field
python -m draftory_data.eras prepare
python -m draftory_data.eras value
python -m draftory_data.eras finish
$env:BALANCE_POOL = 'lighter'
foreach ($year in 2025..2000) {
  $env:ERA_YEAR = "$year"
  node --experimental-strip-types scripts/balance-pass.mjs 65
  if ($LASTEXITCODE) { throw "Failed balance check for $year" }
}
Remove-Item Env:ERA_YEAR, Env:BALANCE_POOL
node scripts/era-report.mjs --verify
# Build the opponent pitching profiles after verifying the league-average controls.
$years = 2000..2025
python -m draftory_data.pitching @years
python -m draftory_data.pitching
python -m draftory_data.advanced
npm run build:beta2
npm run check:release
$env:DRAFTORY_SIMULATION = '2'
npm run test:release
```

The field stage rechecks supported error transitions. Preparation verifies the opportunity archive, crosswalks unique player identities and uses the existing skill thresholds. The 23 new editions have no prior price catalog, so the pipeline uses season OPS ranks solely to give preliminary costs to the 24 reference rosters. The same first-offer, cheapest and highest-OPS strategies each draft eight reference teams. Final prices come exclusively from the [paired Simulation 2.1 measurements](PRICING_21.md). The release uses all 30 clubs. The legacy nine-club set remains a reference for valuation.

The release audit checks the compiled files against contracts/mlb-era-hashes-v1.json. For an intentional catalog change, compare the report and verify the build inputs before updating the hashes with `node scripts/era-report.mjs --pin`. Preserve the old balance reports for comparison. Original years can reuse the prior 30-club comparison in schedule-league.json if their individual reports are absent.

## Balance check

Each row covers 90 ordered value drafts using seeds 1001–1090 and ten season replays per draft. There are no rerolls. A single-option round is a pick with only one affordable offer. Results describe this automated strategy. They are not player win probabilities.

| Year | Cards | Mean wins |    82+ |    90+ | Single-option rounds |
| ---- | ----: | --------: | -----: | -----: | -------------------: |
| 2025 |   537 |     84.30 | 65.89% | 22.67% |                    0 |
| 2024 |   526 |     83.85 | 63.44% | 19.33% |                    0 |
| 2023 |   542 |     83.15 | 60.00% | 16.22% |                    0 |
| 2022 |   547 |     84.55 | 68.44% | 23.78% |                    0 |
| 2021 |   556 |     84.48 | 65.89% | 23.44% |                    0 |
| 2020 |   414 |     86.70 | 79.56% | 33.78% |                    0 |
| 2019 |   567 |     84.71 | 66.22% | 24.44% |                    0 |
| 2018 |   550 |     84.82 | 70.89% | 24.44% |                    0 |
| 2017 |   546 |     84.79 | 69.44% | 25.33% |                    0 |
| 2016 |   542 |     84.55 | 68.78% | 22.22% |                    0 |
| 2015 |   546 |     85.28 | 70.33% | 26.00% |                    3 |
| 2014 |   559 |     83.34 | 60.44% | 18.56% |                    0 |
| 2013 |   558 |     84.05 | 64.78% | 22.22% |                    0 |
| 2012 |   576 |     83.78 | 64.33% | 18.44% |                    0 |
| 2011 |   579 |     84.18 | 66.00% | 20.56% |                    1 |
| 2010 |   550 |     83.88 | 63.22% | 22.33% |                    0 |
| 2009 |   541 |     83.63 | 61.89% | 19.11% |                    1 |
| 2008 |   567 |     85.04 | 70.89% | 25.33% |                    0 |
| 2007 |   543 |     84.58 | 67.00% | 24.00% |                    1 |
| 2006 |   525 |     85.11 | 69.78% | 26.44% |                    0 |
| 2005 |   532 |     84.41 | 65.89% | 23.33% |                    1 |
| 2004 |   559 |     83.69 | 60.22% | 19.22% |                    0 |
| 2003 |   551 |     84.28 | 65.89% | 22.67% |                    0 |
| 2002 |   540 |     84.70 | 66.67% | 25.89% |                    0 |
| 2001 |   559 |     84.31 | 65.78% | 25.22% |                    0 |
| 2000 |   546 |     84.72 | 66.78% | 25.22% |                    0 |
