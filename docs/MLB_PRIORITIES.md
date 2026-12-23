# MLB gameplay priorities

Draftory is a casual 162-game baseball simulator. Keep the 65-credit cap and the [browser-based architecture](ARCHITECTURE.md) while gameplay remains local.

## Shipped through Simulation 2.5

| Phase | Playable features                                                               |
| ----- | ------------------------------------------------------------------------------- |
| 1     | Individual baserunning, positional range, catcher throwing, steals and pickoffs |
| 2     | Season-relative prices, balance testing and all 30 opponents per year           |
| 3     | Historical seasons from 2000 through 2025 and the decade picker                 |
| 4     | [Opponent pitching](PITCHING.md)                                                |
| 4.1   | [Informational OPS+ and Draftory WAR estimates](MLB_ERAS.md)                    |
| 4.2   | [Outfield holds and corrected runner advancement](OUTFIELD.md)                  |
| 4.3   | [Shortstop feeds and second-base pivots](DOUBLE_PLAYS.md)                       |
| 4.4   | [Lefty and righty matchups](MATCHUPS.md)                                        |

[Phase 4.5 defensive validation](DEFENSE_45.md) is complete. Keep range adjustments limited to empty bases and direct throw-outs at league rates.

The [Phase 5 audit](PHASE5_BALANCE.md) supports keeping the 65-credit cap and the 82- and 90-win goals. Accept the shortened 2020 season as an exception.

[Phase 6 player results and awards](MLB_BETA.md#player-results-and-awards) adds sortable simulated batting totals and individual player comparisons.

**Player valuation.** Keep the existing curve. The [2025 smoothing study](SUPERSTAR_PRICES.md) found that the most repeatable alternatives sharply discounted the top two hitters. Defer repricing other seasons.

[Phase 7 sharing](MLB_BETA.md#share-a-season) adds a Discord-ready card and message for the completed lineup and season.

[Phase 7.5](MLB_ANALYTICS.md) adds gameplay counts, browser opt-out and a Discord feedback link. Verify the free plan before enabling collection.

[Phase 8 Daily Draft Challenge](MLB_BETA.md#daily-draft-challenge) adds shared offers, official results, streaks, practice and spoiler-free sharing.

## Proposed order

1. **Career history and personal records.** Extend the local record beyond Daily.
2. **Additional historical decades.** Require reliable coverage and a balance check for each new edition.
3. **Individual pitchers and bullpens.** Revisit after playtesting the simpler team pitching model.

The [simulation status page](https://draftory-mlb.draftory.workers.dev/#simulation-status) describes live mechanics. Pitch-by-pitch play, weather and simulated ballpark effects remain outside the plan.
