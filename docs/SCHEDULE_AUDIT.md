# Why 2016 looks easier

Keep the [65-credit prices](PRICING_21.md) during review. The fixed nine franchises are unusually productive modern offenses. The evidence does not support a 2016-only price penalty.

## Same rosters against different opposition

The audit used 90 fresh ordered value drafts per edition (seeds 1001–1090) with ten replays each. Each comparison preserves player selection, batting order, defensive positions, spending and game seeds. The 8,100 seasons cover three conditions. These are bot results, not estimates of human success.

| Edition | Live wins | Rotating wins | Change ± approximate 95% margin | Live 90+ | Rotating 90+ | Runs allowed live → rotating |
| ------- | --------: | ------------: | ------------------------------: | -------: | -----------: | ---------------------------: |
| 2016    |     84.68 |         84.40 |                    −0.28 ± 0.51 |   23.78% |       22.89% |              776.29 → 775.51 |
| 2024    |     79.53 |         83.75 |                    +4.22 ± 0.55 |    8.44% |       20.67% |              756.05 → 711.59 |
| 2025    |     81.36 |         84.27 |                    +2.90 ± 0.65 |   11.00% |       22.22% |              760.98 → 734.09 |

Every schedule still has nine opponents, each faced 18 times with equal home and away games. Rotation samples nine at a time from 30 clubs, each appearing in 27 drafts. It uses the existing plate appearance ranking, batting, running and team range rules. The reconstructed nine match the release exactly. The intervals cluster by draft seed and describe this rotation only. A different mix of opponents changes more than hitting alone. Mean runs scored moved less than three runs in every edition.

A third diagnostic assigned every hitter on both sides identical batting probabilities (the first 2025 profile), retaining running, fielding and the live schedule. Wins averaged 81.16, 80.73 and 80.50 respectively. This synthetic check shows no large residual advantage for 2016. It cannot exclude smaller model errors.

## Historical cross-check

From the verified Lahman 2025 Teams.csv, average each club's R/G for the fixed nine and for all 30. The nine averaged 4.438 versus 4.478 in 2016, 4.727 versus 4.393 in 2024 and 4.695 versus 4.447 in 2025. Historical totals provide a directional check only. The game uses fixed lineups and league-average pitching.

If comparable challenge across years is the goal, test representative schedules before adjusting prices. Rotation brought all editions above the initial 10–15% elite target. Decide separately whether to accept that difficulty. No live rules or opponent sets changed.

## Reproduce offline

After [generating the pricing bundles](SIMULATION_2.md), from the repo root with the pipeline environment active:

```powershell
python -m draftory_data.opponent_audit
cargo build --release --example balance
$env:BALANCE_POOL = 'lighter'
foreach ($mode in 'live','rotate','equal') {
  $env:SCHEDULE_AUDIT = $mode
  node --experimental-strip-types scripts/balance-pass.mjs 65
}
Remove-Item Env:SCHEDULE_AUDIT, Env:BALANCE_POOL
node scripts/schedule-report.mjs
```

## Full league release

The earlier live baseline above is the nine-club beta. The new beta uses all 30 clubs in each edition. Run the same audit with an additional `league` mode and `node scripts/schedule-report.mjs --league`. Build the native project_season example and WASM again before browser verification.

The full-league-162-v1 schedule sorts club IDs, then shuffles them with a separate deterministic stream from the season seed. Each club gets two pairs of home and away games, then a fifth game. The first twelve shuffled clubs get a sixth with reversed venue. This guarantees 81 home and 81 away, at most one game of home/away imbalance per opponent and the same schedule on a rematch. The historical fixed lineups come from the nine eligible players with the most plate appearances for that club. The calendar is synthetic. Pitching stays league average.

| Year | Mean wins |    82+ |    90+ | Paired wins vs nine clubs |
| ---- | --------: | -----: | -----: | ------------------------: |
| 2016 |     84.55 | 68.78% | 22.22% |              -0.14 ± 0.48 |
| 2024 |     83.85 | 63.44% | 19.33% |              +4.32 ± 0.52 |
| 2025 |     84.30 | 65.89% | 22.67% |              +2.94 ± 0.51 |

The full league comparison reuses the same 270 ordered drafts for 2,700 seasons. Prices and the 65-credit cap remain unchanged. The 90-win rate exceeds the earlier target in all editions.
