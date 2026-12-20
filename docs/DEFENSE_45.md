# Phase 4.5 · Defense with runners aboard

Simulation 2.5 keeps individual range adjustments on bases-empty plays. With runners aboard, the historical play distributions still include hits, outs and runner movement. Individual outfield arms influence holds. Throw-outs remain at league rates. Neither proposed change cleared the prediction checks.

## Retrosheet evidence, 2000–2025

Split full regular-season games into three groups by CRC32 of game ID modulo three. Hold each group out once. Refit player estimates, position shares and baseline probabilities on the other two groups. Exclude bunts and recorded errors. Use the existing minimum samples and shrinkage from opportunities.py. The two samples overlap and should not be added together.

- **Range** covered 507,389 plays with one runner on first or second. Compare an ordinary batter out with the runner staying put (or an inning-ending third out) against a single moving the runner one base. Train the existing position ratings on bases-empty plays. Compare with the out rate for the same outs, starting base and batting hand. The diagnostic also conditions on location and hit type for attributable plays. The gameplay test weights all seven positions by their shares of contact.
- **Direct throws** covered 212,344 decisions on singles from first or second and doubles from first. Of those, 1,616 were direct outs at third or home. Require a matching runner, first fielder, assist, two-player fielding sequence, destination and one additional out. Exclude relays and batters advancing beyond the hit. Compare with the out rate for the same outs, starting base and hit type. Fit fielder effects within fielding position. The diagnostic knows the position that fielded the ball. The gameplay test weights all three outfielders by the share of plays to each position.

## Decision

Positive gain means lower summed squared prediction error. Apply the same exploratory screen as [handedness](MATCHUPS.md). Require positive 2021 gain and total gain above 1.96 times the root sum of squared annual gains in both checks. These are prediction screens, not estimates of runs or wins.

| Test                              |   Gain | Annual scale | Positive seasons | 2021 gain |
| --------------------------------- | -----: | -----------: | ---------------: | --------: |
| Range with location               |  1.644 |        1.168 |            17/26 |     0.041 |
| Range with lineup only            | -2.386 |        1.263 |             7/26 |     0.377 |
| Direct throws with known position | -0.074 |        0.400 |            10/26 |    -0.020 |
| Direct throws with lineup only    | -0.053 |        0.166 |            13/26 |     0.003 |

These results apply to the tested situations and single-season estimates. Revisit range if the simulator models batted-ball location. More seasons per player could help with rare direct throws, subject to a separate validation pass.

## Reproduce

With the pinned [historical archives](MLB_ERAS.md) available, run from data/pipeline in the project Python environment.

```sh
python -m draftory_data.defense45 extract
python -m draftory_data.defense45
python -m pytest tests/test_defense45.py
```

Generated observations stay under target/simulation-2/defense45. This audit never publishes player ratings or changes the game.
