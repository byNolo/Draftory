# Draftory MLB • public beta plan

**December 12, 2026 · Proposal for review**

Ship one free, mobile-friendly game at one URL. **Pick a year, draft nine hitters for 65 credits, set the order and see if you can win a 162-game season.** Give people a reason to change a pick and play again. A first-time player should get a result in five minutes without instructions from us.

**Recommended cut** — Put 2025 and 2024 in front of testers first. Target 2016 as the launch throwback. Ship the two tested years if the third holds up an otherwise ready build. Make 2026 the first fresh-data priority and include it as soon as it passes the same checks. Never advertise a year that cannot be played.

## What changes for a player

| Moment         | What the player sees and can do                                                                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open           | Resume the local draft or start fresh. Default new games to the newest verified year. Show the budget, nine positions and goal next to one start button. Keep seed controls collapsed.                                                              |
| Pick           | Compare up to three players at the same position. Surface team, season, price, credits left after picking, open slots, OBP, power and sample size. Give stat abbreviations plain-language help. Keep three shared rerolls. Classic picks are final. |
| Set the lineup | See all nine hitters, adjust batting order or play immediately. Explain that everyone plays the full season, pitching is standardized and opponents use fixed lineups.                                                                              |
| Finish         | Lead with the record, goal, runs for and against, and one concrete highlight from the game log. Keep the full batting table, game details and opponent splits below.                                                                                |
| Try again      | Lead with **Redraft this challenge**. Keep both seeds and show previous vs new record, run differential and changed picks. Label fresh randomness separately. Offer a new draft or year.                                                            |

**Test a winning season (82+ wins) as the first goal and 90 as the stretch.** A tie at 81–81 falls one win short. Keep a single difficulty and the existing simulation. Show the last comparable attempt on this device only. Compare only matching edition, rules, model settings and seeds. Different picks can change later offers and simulated events. Describe what changed without claiming one hitter caused the win difference.

## What we actually have

The working copy on `main` at `abafaac` includes three local commits ahead of its tracked remote and additional uncommitted work. Preserve and review it before implementation. A fresh checkout at that commit alone lacks the static player delivery and local save work evaluated here.

- [Game](../apps/web/src/mlb/game/MLBGame.tsx) and [draft engine](../apps/web/src/mlb/draft/engine.ts) already support protected offers, rerolls, lineup editing, a 90-win challenge, repeat seeds and redrafts. On refresh the [save](../apps/web/src/mlb/game/save.ts) restores a lineup and seed. Replaying reproduces the result. There is no durable results history.
- The 2024 and 2025 catalogs contain **526 and 537 hitter seasons** respectively. Each faces nine representative teams from its own year on a synthetic schedule. A hitter can also appear on the opposing team. This is a fantasy matchup. Historical team standings and exact daily rosters are outside the game.
- The [browser loader](../apps/web/src/mlb/browser-data.ts) fetches static player files. A Web Worker runs Rust/WASM. The local web build produced 1,082 files totaling 4.94 MB on disk, including diagnostics. Download size per visit must be measured separately.
- [Accuracy audit](../data/validation/simulation-accuracy-v1.md) documents hit, double-play and scoring-distribution biases. Keep standard rules and neutral defense for the main challenge. Preserve the 2024 experimental defense option outside standard comparisons. Leave opt-in runner and sacrifice models in research. Describe results as simulated entertainment.

**Local verification** — `npm run build --workspace @draftory/web` succeeded using existing local inputs and WASM. `npm run test:playable` passed 45/45 across Chromium, Firefox, WebKit and emulated phone and tablet projects. Coverage varies by project. Wrangler 4.152.0 is installed. Cloud access, a clean rebuild, the full CI suite, physical devices and human enjoyment remain unverified.

### Why balance comes before a larger catalog

Local screening run using the existing draft engine, published player and opponent assets, and native Rust season executable. Each row covers 30 drafts per year (seeds 1–30), each simulated with the same three season seeds (1–3). Default batting order, no rerolls or undo, first card breaks ties. OPS is historical on-base percentage plus slugging, using unrounded values.

| Pick every round | 2024 mean wins | 2024 reached 90 | 2025 mean wins | 2025 reached 90 |
| ---------------- | -------------: | --------------: | -------------: | --------------: |
| Cheapest         |           66.7 |            0/90 |           65.6 |            0/90 |
| First offered    |           74.5 |            2/90 |           71.6 |            0/90 |
| Most expensive   |           78.1 |            3/90 |           79.2 |            7/90 |
| Highest OPS      |           78.4 |            3/90 |           79.0 |            6/90 |

Choices matter in this sample. **The price tag alone performed about as well as reading the stats.** Taking the most expensive card spent 62.4 of 65 credits on average in 2024 and only 51.6 in 2025. Just 18 of 537 players cost at least 10 in 2025, compared with 44 of 526 in 2024. Investigate whether saving money ever feels worthwhile. These 720 outcomes reuse seeds and lineups. They cannot establish human success rates or validate a new pricing rule.

## Implementation order

### 1. Secure the playable build

- Inventory the pending files together, including untracked scripts, schemas, loaders and tests. Verify a clean build using locked dependencies, pinned inputs, freshly built WASM and regenerated publications. Never rely on an ignored SQL file existing on the release machine.
- Reconcile the [README](../README.md), [game guide](MLB_GAME.md) and [alpha guide](ALPHA_DEPLOYMENT.md) around one public path. Keep D1 and API diagnostics available locally. Separate the public build from the Vite `/dev` entry and diagnostic bundles.
- **Done when** both years draft, restore, reorder, simulate, replay and reset with API requests blocked. Assert identical native/browser results for a known roster in each year. Cover missing files, corrupt saves, storage disabled and a browser tab left open across a release.

### 2. Make a second draft worth playing

- Build the five moments above in the existing React screens. Put after-pick budget and team information on the card face. Use the existing stats and logs. Avoid adding an opaque player rating.
- Turn the screening run into a repeatable check. For each edition run at least 100 draft seeds per strategy with 10 matched season seeds, then exercise reroll-heavy drafts. Record spend, forced choices, completion, win spread, 82+ and 90+ rates. Require zero duplicate hitters, dead ends, overspends or irreproducible results. Test goal boundaries at 81, 82, 89 and 90.
- If taking the highest price remains as effective as informed choices and testers ignore cost, compare one budget change at a time against the same seeds. Check forced picks and player feedback before adopting any change. Version approved changes and handle old saves explicitly. Keep baseball probabilities fixed.
- **Done when** the comparison survives refresh when storage works and fresh seeds clear it. Use the preview steps in section 4 and the five-person playtest below before expanding content. Repeat release checks on the final edition set.

### 3. Add season variety once

Use **single-season editions**. A year selects hitters, prices, team memberships and opponents together. Decades can become a navigation filter later. Mixing years needs an explicit era policy and separate balancing.

| Edition       | Evidence and next action                                                                                                                                                                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2025 and 2024 | Preserve catalog identities and golden replays. Make 2025 the default while it is the newest playable edition.                                                                                                                                                                                                                                                                       |
| 2016          | Local offline publication verified against pinned provenance. 542 profiles, at least 72 eligible hitters at every position and nine eligible players for each of the existing nine opponent IDs. Rebuild from source, generate prices, opponents, pilot configuration and browser assets, then validate. No playable 2016 catalog exists yet.                                        |
| 2026          | [SABR's download page](https://sabr.org/lahman-database/) lists MLB through 2025. [Retrosheet](https://www.retrosheet.org/) reports 2026 coverage in its December release, including [game logs](https://www.retrosheet.org/gamelogs/index.html) and [parsed data](https://www.retrosheet.org/downloads/plays.html). This is a viable investigation, not a verified Draftory import. |

Generalize [the 2025 producer](../data/pipeline/src/draftory_data/edition_2025.py) into a year-parameterized offline command. Replace paired year checks in build scripts, loaders, validators, save parsing and UI with one versioned MLB edition index under `contracts/` and generated entries. Bind year, source, dataset, catalog, pilot, opponent set, model identifiers, supported options and file digests. Reject mismatches. Load only the chosen season's asset map and needed shards. Check that 2016 uses compatible team IDs and clearly label modern rules, including universal DH.

**2026 decision at implementation time** — Recheck SABR first. If available, pin a new snapshot alongside the old one. Otherwise timebox a Retrosheet feasibility check to one day. Reconstruct 2025 regular-season batting, team stints and fielding appearances first and reconcile with the pinned year, including traded hitters, new IDs, multi-position games and missing values. Document discrepancies and usage terms. Only proceed with a separate Python adapter if identities, eligibility and required counts are reliable. Otherwise publish the verified editions and wait for a compatible release. Never fill gaps with prior-year stats.

**Done per year** — Reproducible manifests, source IDs, hashes and notices. Preserve nulls and aggregate stints once. Check all positions, unique players, nine complete opponent lineups, same-year references, 162 reconciled games, balance report, replay parity and mobile smoke test. Defer any failing year. Consider 2006 and 1996 next, each with a coverage and context review.

### 4. Put the tested build on Cloudflare

Use [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/get-started/) for the public game. The existing D1-backed alpha configuration serves a different purpose. Keep it separate. Use a dedicated static configuration, no public API binding, no paid services and no remote database import. Check [Cloudflare usage terms and limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) against the final artifact.

1. Run the [repository checks](../README.md) and CI suites, including Rust fmt, Clippy, native and WASM builds, Python Ruff and pytest, web formatting, lint, types, production build, playable, browser and relevant API/alpha regression tests. Preview locally with Wrangler and run a deployment dry run against the public config.
2. Verify attribution and redistribution terms for the actual served files using [data credits](DATA_ATTRIBUTION.md). Include accessible source, modification, license and Retrosheet notices, a local-storage explanation, an independent-game disclaimer and a feedback link. Use text team names and original visuals. Check the public bundle for raw data, credentials and diagnostics.
3. Confirm Cloudflare account, target URL and authorization before publishing. Use an approved restricted preview for testing. Retain the previous build, its manifest and deployment ID. Keep preview unindexed. Review the current global `noindex` header deliberately for public discovery. Verify HTTPS, CSP, WASM MIME, HTML revalidation, immutable hashed assets and real 404s.
4. Promote the exact tested artifact. On the live URL play each edition, reload mid-draft, finish and redraft. If assets fail, saves break or a season cannot finish, restore the previous verified version and repeat smoke tests. For a first deployment with no good predecessor, withdraw the broken release.

## Release decision

**Proposed human test** — Give five new players the link with no coaching, including real iPhone Safari and Android Chrome users. Ask them to build a team, explain one tradeoff and interpret their result. Observe whether they start again before prompting. Record time to result, confusing moments and the next pick they would change. No account or analytics required.

**Go** when at least four of five finish unaided in five minutes, at least three voluntarily redraft, and nobody encounters a blocking defect. Verify keyboard-only completion, visible focus, readable cards at 375px, retry after interruption and responsive simulation on real devices. If players quit at the cards, fix comparison. If they finish and leave, fix the result and replay flow. Retest before adding another mode.

**Keep out of this release** — Pitcher drafting, benches, injuries, all 30 opponents, playoffs, mixed-era or career pools, live feeds, accounts, leaderboards, multiplayer, monetization and other sports. Leave existing open modeling decisions in the [project plan](PROJECT_PLAN.md).

**Review together** — Agree on the winning-season goal, the 2016 throwback and whether 2026 must be available on public day one. The recommended scope allows the tested game to ship independently of the data calendar.
