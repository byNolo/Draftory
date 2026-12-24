# MLB beta

See [current gameplay priorities](MLB_PRIORITIES.md).

For Simulation 2.5, including [lefty and righty matchups](MATCHUPS.md), [double plays](DOUBLE_PLAYS.md), [outfield arms](OUTFIELD.md) and [opponent pitching](PITCHING.md) in all 26 seasons, use the [historical edition build and release checks](MLB_ERAS.md). For the three original Simulation 2.1 editions, follow the [additional data and release steps](SIMULATION_2.md#simulation-21-beta-release). See the [current balance audit](PHASE5_BALANCE.md) for win rates and the [original pricing study](PRICING_21.md) for how the 65-credit game was priced. The original release command below builds the comparison version.

The release serves a static React game with an optional [gameplay counter](MLB_ANALYTICS.md). Python verifies historical publications offline. Rust runs 162 games in a browser worker. Gameplay works without a database, login, analytics or simulation service. The [scope and human playtest](MLB_RELEASE_PLAN.md) and [data credits](DATA_ATTRIBUTION.md) apply.

## Player results and awards

Select an award winner or a name in Season batting to open their player card. The first row shows simulated AVG, OBP, SLG and OPS. The second shows the hitter's actual MLB rates for the draft year when available. Only the simulated season contributes to awards and the totals below the comparison. Previous and Next follow batting order, even after sorting the table.

Select a stat heading to sort high to low, then select it again to reverse. Batting order restores the original sequence. The player column stays visible while scrolling. Highlighted cells mark the award leaders.

Team MVP goes to the highest unrounded simulated OPS. Slugger, Hits leader, Run producer and Steals leader use home runs, hits, runs batted in and stolen bases respectively. All tied leaders share the honor. A category with no positive result is omitted. Rankings are within the nine-player team. Neither prices nor historical metrics affect the awards.

## Share a season

Open **Share results** on the final scoreboard. Choose **Copy image** and paste the card into Discord. If the browser blocks image copying, choose **Save PNG** and attach the file. Devices that support sharing files can also open the system share sheet.

**Copy text** provides a Discord-formatted record, awards and batting order with a link to the Draftory homepage. If copying is blocked, select the message manually. Shared honors include all tied leaders. Sorting the table leaves the shared batting order unchanged.

The browser creates a 960 × 1120 PNG locally. These are informal snapshots. There is no account, server upload, Discord integration, replay link or verification. The shared content excludes seeds, profile identifiers, local storage and browser query parameters.

## Build a fresh checkout

Install the [prerequisites](../README.md#prerequisites), including the pinned wasm-bindgen CLI. Run these commands from the root with Node 22.13+ or 24 and Python 3.12 via uv.

```sh
npm ci
cargo build --locked --release --examples
npm run build:wasm
cd data/pipeline
uv sync --locked
uv run draftory-data fetch --source-dir ../raw/lahman-2025
uv run draftory-data export-d1 --source-dir ../raw/lahman-2025 --year 2016 --contact-policy ordinary-out-proxy-v1 --output-dir ../processed/d1-2016 --migrations-dir ../../infra/d1/migrations
uv run draftory-data export-d1 --source-dir ../raw/lahman-2025 --year 2024 --contact-policy ordinary-out-proxy-v1 --output-dir ../processed/d1-2024 --migrations-dir ../../infra/d1/migrations
uv run draftory-data export-d1 --source-dir ../raw/lahman-2025 --year 2025 --contact-policy ordinary-out-proxy-v1 --output-dir ../processed/d1-2025 --migrations-dir ../../infra/d1/migrations
cd ../..
npx playwright install chromium webkit
npm run build:release
npm run check:release
npm run test:release
```

The SQL files are offline inputs only. Building produces the ignored 2016 catalog, pilot and opponents using eight paired repetitions per hitter with the existing native valuation tool. This can take several minutes. To regenerate explicitly, run `uv run python -m draftory_data.edition_2025 --year 2016` in `data/pipeline`. The existing 2024 and 2025 publications retain their IDs. [Edition index](../contracts/mlb-editions-v1.json) order determines the default. Changes to catalog, engine, opponents or rules invalidate old comparisons. Use a clean build directory for release candidates.

## Review and release

- Preview the tested folder with `npx wrangler dev --local --config wrangler.mlb.json --port 4329`. Test each year, the saved lineup after reload, rematch, fresh randomness and a stale tab. Verify a phone can finish without coaching. Check the controls with keyboard and screen reader. Record five testers' time, first draft, replay choice and blockers using the release plan's thresholds.
- The deployable directory is `target/mlb-public`. It uses HTTPS in production, a restrictive CSP, HTML revalidation and immutable hashed assets. The beta keeps `noindex`. That header provides no access control. Confirm the target, the release audience, data terms and the approved feedback channel before launch. Save the previous artifact and Cloudflare version ID.
- With publication approval, deploy the tested directory using `npx wrangler deploy --config wrangler.mlb.json`. Set `DRAFTORY_MLB_PREVIEW` to the returned HTTPS origin without a trailing slash and run `npm run test:release` again. This exercises all three editions, saves, WASM loading and strict 404s. Clear the variable to resume local testing. If gameplay breaks, use `npx wrangler rollback <previous-version-id> --config wrangler.mlb.json` and smoke test again. Withdraw a first deployment with no good predecessor.
- The separate `npm run build:diagnostics` produces the internal harness in `apps/web/dist` for `test:playable`, `test:browser`, integration and the old D1 alpha checks. Never upload that directory for the beta.

## Balance check

Run `node --experimental-strip-types scripts/check-balance.mjs` after the release build. An optional year argument selects one edition. Each row uses 100 draft seeds, 10 matched season seeds per draft, standard defense and the default order. The script also replays each draft and its first season and validates positions through the draft engine, distinct hitters, budget and game totals.

| Year | Highest OPS mean wins |   82+ |   90+ | Highest price mean wins | First offered mean wins |
| ---- | --------------------: | ----: | ----: | ----------------------: | ----------------------: |
| 2025 |                 81.89 | 54.0% | 14.3% |                   80.84 |                   72.51 |
| 2024 |                 78.88 | 33.4% |  4.8% |                   78.45 |                   71.30 |
| 2016 |                 74.59 | 13.5% |  1.3% |                   73.23 |                   72.19 |

The other two strategies choose the cheapest card or use all available rerolls early and then take the highest OPS. All 1,500 drafts and 15,000 scored seasons completed. These are scripted strategies. Keep 65 credits until human playtests tell us whether price alone drives decisions. The 2016 edition uses modern rules including universal DH.

## Why 2026 is held back

[SABR](https://sabr.org/lahman-database/) lists seasons through 2025. A December 2026 feasibility check used [Retrosheet parsed plays](https://www.retrosheet.org/downloads/plays.html) for regular-season games. On matching 2025 player/team keys, AB, H, HR, BB and SO agreed. There were 29 unmatched Angels team keys using ANA. Comparing distinct fielding games by player and position to Appearances found 19 count differences, none changing the ten-game threshold. Among 2026 batters with a plate appearance, 107 Retrosheet IDs lacked a matching entry in the pinned People file. Full stint and batting-count reconciliation is outstanding. Preserve missing data and use a separately verified source version before expanding the current 2000–2025 policy.

The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at [www.retrosheet.org](https://www.retrosheet.org/).

## Daily Draft Challenge

Classic opens by default. Open `#daily` on the current site to play Daily. The Worker returns a shared challenge and reset time from `GET /daily` without caching. Day 1 is December 22, 2026. Midnight in America/New_York starts a new challenge, including on 23- and 25-hour days. Each shuffled 26-day cycle uses every season from 2000 through 2025 once.

Every round has three fixed cards. No player appears twice. Draft in position order and swap eligible players among filled positions. The game reserves the cheapest remaining picks and disables selections that leave too few credits. Classic picks are final. In official Daily, undo returns to the latest pick only. Choose a replacement before undo becomes available again. Practice allows consecutive undos before simulation. No rerolls. Identical lineups and positions use identical simulation inputs. Different lineups can consume randomness differently.

The first successful result locks locally. Return to Daily to reopen it or practice without changing your score. Official streaks count consecutive days completed regardless of wins. Only the latest result, draft progress and daily records live in this browser. Clearing storage or changing browsers can reset attempts. Practice progress is temporary. Classic keeps its own save.

Share text hides picks and shows nine 18-game stretches. Green means a winning stretch, yellow means even and red means losing. The image includes the full team. Links use the current site and omit query parameters. A Daily link opens the challenge active when the recipient visits.

### Balance check

After building the beta and the release balance example, run `node scripts/check-daily.mjs` with Node 22. Each card must fit at least one lineup and 40–80% of all 19,683 combinations must fit the cap. The first rotation had 12,770–15,712 legal combinations per board. Three strategies each ran 260 seasons (26 boards × ten consecutive simulation seeds including the official seed).

| Pick strategy             | Average wins | 82+ | 90+ |
| ------------------------- | -----------: | --: | --: |
| First available           |        77.62 |  64 |  13 |
| Cheapest                  |        66.98 |   4 |   0 |
| Most expensive affordable |        83.75 | 160 |  49 |

These are automated strategies with default batting order. Actual player outcomes and individual challenge difficulty will vary.
