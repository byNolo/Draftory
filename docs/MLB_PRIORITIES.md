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

## Proposed order

1. **Player valuation.** The [2025 stability study](VALUATION_STABILITY.md) supports eight batches per estimate with a separate validation run. Review high-priced cards before expanding to other seasons. Keep live prices unchanged.
2. **Player season results and awards.** Make individual contributions easier to understand after a season.
3. **Shareable teams and results.** Keep sharing optional and results informal.
4. **Daily draft challenge.** Give friends the same set of draft choices.
5. **Additional historical decades.** Require reliable coverage and a balance check for each new edition.
6. **Individual pitchers and bullpens.** Revisit after playtesting the simpler team pitching model.

The [simulation status page](https://draftory-mlb.draftory.workers.dev/#simulation-status) describes live mechanics. Pitch-by-pitch play, weather and simulated ballpark effects remain outside the plan.
