# MLB gameplay priorities

Draftory is a casual 162-game baseball simulator. Keep the 65-credit cap and the [browser-based architecture](ARCHITECTURE.md) while gameplay remains local.

## Shipped through Simulation 2.4

| Phase | Playable features                                                               |
| ----- | ------------------------------------------------------------------------------- |
| 1     | Individual baserunning, positional range, catcher throwing, steals and pickoffs |
| 2     | Season-relative prices, balance testing and all 30 opponents per year           |
| 3     | Historical seasons from 2000 through 2025 and the decade picker                 |
| 4     | [Opponent pitching](PITCHING.md)                                                |
| 4.1   | [Informational OPS+ and Draftory WAR estimates](MLB_ERAS.md)                    |
| 4.2   | [Outfield holds and corrected runner advancement](OUTFIELD.md)                  |
| 4.3   | [Shortstop feeds and second-base pivots](DOUBLE_PLAYS.md)                       |

## Proposed order

1. **Lefty and righty matchups.** Establish opponent pitching handedness and validate hitter splits with small samples kept neutral.
2. **Expanded position-specific defense.** Evaluate range with runners aboard and direct outfield throws separately from holds. Require reliable attribution and legal runner outcomes.
3. **Simulation and pricing audit.** Compare scoring, advancement and wins across all years. Replay identical drafts before adjusting any prices.
4. **Player season results and awards.** Make individual contributions easier to understand after a season.
5. **Shareable teams and results.** Keep sharing optional and results informal.
6. **Daily draft challenge.** Give friends the same set of draft choices.
7. **Additional historical decades.** Require reliable coverage and a balance check for each new edition.
8. **Individual pitchers and bullpens.** Revisit after playtesting the simpler team pitching model.

The [simulation status page](https://draftory-mlb.draftory.workers.dev/#simulation-status) describes live mechanics. Pitch-by-pitch play, weather and simulated ballpark effects remain outside the plan.
