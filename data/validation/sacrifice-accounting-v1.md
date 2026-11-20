# M9B.2 — Sacrifice accounting and statistical corrections

**Implemented as a separate opt-in mode.** Full-PA preparation retains sacrifice
mass; supported caught sacrifice flies and safe advancing sacrifice bunts now
receive correct PA/AB/SH/SF, run and RBI accounting through the M9B.1 resolver.
Default gameplay, old profiles, frozen research, prior replay modes and published
opponents/prices remain unchanged. This is an accounting/model improvement,
**not a fully calibrated baseball simulation**.

See the [implementation and reproduction guide](../../docs/SACRIFICE_ACCOUNTING.md)
and [machine-readable measurements](sacrifice-accounting-v1.json). The information
used here was obtained free of charge from and is copyrighted by Retrosheet.
Interested parties may contact Retrosheet at [www.retrosheet.org](https://www.retrosheet.org/).
Lahman attribution/license remain in [DATA_ATTRIBUTION](../../docs/DATA_ATTRIBUTION.md).

## 1. Source evidence and denominators

Verified existing source locks; fit full regular-season PAs in innings 1–8 of
2022–2023. 2024 is development. No 2025 play data or diagnostic result enters
fitting, selection or retuning. There is no new untouched confirmation set.

| Selected source window                               | 2022 training | 2023 training | 2024 development |
| ---------------------------------------------------- | ------------: | ------------: | ---------------: |
| All PA                                               |       163,997 |       165,934 |          164,326 |
| Credited SF                                          |         1,070 |         1,099 |            1,096 |
| Credited SH                                          |           311 |           335 |              353 |
| Supported SF                                         |         1,059 |         1,075 |            1,071 |
| Supported SH                                         |           276 |           303 |              323 |
| Counted unsupported sacrifice proxies                |            46 |            56 |               55 |
| Recorded bunt-contact PA                             |           960 |           937 |            1,019 |
| Bunt-contact hits                                    |           346 |           317 |              336 |
| Bunt-contact ordinary outs/other                     |           279 |           268 |              299 |
| Bunt-contact force choices                           |            20 |             9 |               25 |
| Bunt-contact error reaches                           |             4 |             8 |                6 |
| Runner on, fewer than two outs, all PA               |        40,582 |        41,909 |           40,600 |
| Third occupied, fewer than two outs, all PA          |         7,738 |         8,309 |            7,881 |
| Air catches with third occupied, fewer than two outs |         1,885 |         1,933 |            1,856 |
| SF within those eligible air catches                 |         1,069 |         1,093 |            1,091 |
| Eligible recorded bunt-contact PA                    |           554 |           580 |              631 |
| SH within eligible bunt-contact PA                   |           311 |           335 |              353 |
| Existing-runner outs on source sacrifice records     |            20 |            22 |               12 |

SF per selected PA is 0.652% / 0.662% / 0.667%;
SH is 0.190% / 0.202% / 0.215%.
These are PA frequencies, not conditional opportunities. Eligibility and matching
numerators are counted separately above. The recorded bunt flag is not a complete
pitch-level attempt process: fouls, misses and abandoned attempts are not invented.
Training bunt contacts include 646 SH, 663 hits and 588 other outcomes; fewer than
35% receive SH. A final source review restored unassisted putouts and error-free
safe-batter choices; safe-batter scoring plays have proven zero retirements.

Training supports **2,134/2,169 SF (98.39%)** and
**579/646 SH (89.63%)**. All **213,815** selected contacts
remain: 211,000 M9B.1 contacts plus 2,815 SH/SF. The 72-cell table retains the
50-observation floor and exactly one million tickets per cell. Sparse/unsupported
mass is never removed or assigned fictional sacrifice credit. Complete reason and
base/out cross-tabs are in JSON.

Remaining proxies include error-assisted advances, unknown/contradictory scoring,
unproven retirements, appeals, compound actions and unproven run/out chronology.
Scoring bunts with a retirement remain conservative: an inning-1–8 record cannot
establish whether a later hypothetical walkoff run precedes that out. Safe-batter
SH with zero outs does not have this ambiguity. Dropped-fly SF and error-assisted
SH remain excluded. This is a bounded scorer, not a full event interpreter.

## 2. Preparation and probability integrity

The new `modern-full-pa-sacrifice-v1` policy preserves the **200-PA prior** and
source completeness/season/sample rules. It maps all ten descriptive categories
on full `AB+BB+HBP+SH+SF`, merges SH/SF into unresolved contact, then smooths
player and league vectors with the unchanged rational blend and integer rounding.
Every prepared vector sums to 1,000,000; legacy `battedBallOut` is zero and
`otherContact` carries the full unresolved contact mass. No independent sacrifice
roll or global scoring multiplier is added.

The joint table distinguishes credited SF/SH from ordinary contact. Individual
SH/SF counts influence contact mass, but actual sacrifice resolution uses pooled
base/out conditional evidence. There is no invented player-specific bunt intent,
fly-ball type, speed, outfield arm/range or difficulty rating. This limitation
matters when comparing different players or eras.

New descriptive profiles are regenerated from verified source requests and their
counts/rates reconciled with the archived lineup selection. Old prepared IDs,
source profiles, price catalog, opponent publication and 65-credit budget remain
immutable. Full-PA profiles receive new policy/context/model/content IDs; old
conditional profiles cannot be silently relabeled into the new mode.

## 3. Supported mechanics and direct accounting

Caught SF requires fewer than two outs, a source-proven catch and a legally
scoring runner. It retires the batter, preserves runner identity/advancement,
records one PA and no AB, and credits retained source RBI. A catch plus a later
tag third out can count a lead runner's proven timing run. On a walkoff the catch
remains an out while the later tag is canceled. This two-out play is not GDP.

SH supports unassisted/assisted batter retirements and error-free safe-batter
choices with one or more existing runners advanced, fewer than two outs, one PA,
no AB and no hit. Safe-batter SH receives zero outs and no ordinary FC counter.
Scoring and walkoffs are supported when there is no retirement, with source RBI
and retained scorer identities; scoring bunts with a retirement remain proxied.
Failed bunt attempts and ordinary fly outs never gain SH/SF merely for advancing
a runner. All outcomes use the existing joint runner resolver, not a second
sacrifice system or an independent roll.

The scoring interpretation was checked against
[Official Baseball Rules 5.08, 9.04 and 9.08](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf).
Official credit can include dropped/error-assisted plays; excluding them here is
an explicit model limitation, not a claim that baseball rules prohibit them.

On the same observed training states, relative to an ordinary batter-out/hold
proxy, the supported records restore **2,713 non-AB PA**,
**2,134 SF**, **579 SH**,
and **2,147 runs / 2,147 RBI**. There are 27
additional SF tag retirements and 20 restored safe-batter
SH with no retirement: the net out change is +7.
Development restores 1,394 non-AB PA, 1,071 SF,
323 SH and 1,074 runs/RBI, with a net out change
of -2. These are direct source-state effects, not season projections.

Completed boxes obey `PA=AB+BB+HBP+SH+SF` and `PA=outs+runs+LOB`.
AVG/SLG use AB; OBP includes SF but excludes SH in its denominator; OPS is
OBP+SLG. Historical game-log PA targets include interference, which remains
unsupported and is disclosed as a residual mismatch.

## 4. Versions and compatibility

Game input **1.5.0**, season input/result and game result **1.3.0**;
`sacrifice-nine-inning-v1`, `retrosheet-sacrifice-v1`,
`retrosheet-sacrifice-transitions-v1`, `lahman-sacrifice-contact-adapter-v1`.
Model ID:
`sacrifice-transitions:ba21c4d09e08e1da407d13c8662f6eec71df472102b9e4a671857b777de83f3c`.
Engine package metadata stays 0.4.0 to preserve old golden serialization.

Legacy, defense and M9B.1 results/seed meanings are preserved. New rules require
the new prepared profiles and model; old rules reject new preparation/metadata.
Separate closed result/stat/compact schemas cover the new fields and two-out
plays. The compact batting projection is 1.1.0; dashboard remains its existing
computed projection under root result 1.3.0, with copied per-game SH/SF counters.
No full PA trace enters the compact payload. React supports SF-aware rates and
SH/SF columns only for the new projection; default gameplay remains unchanged.

The M8C.4 defensive supplement remains explicitly incompatible. Future integration
needs a new full-PA error/out attribution mapping, separately versioned supplement,
pairing/support validation and neutral parity checks. No ratings are reused or
retuned and no catcher/OF defense is introduced.

## 5. Historical calibration comparison

Three models × 30 clubs × 10 repetitions × three years = **2,700 seasons /
437,400 games**. The legacy control is the original contextual engine. Root seed
base 20261025 uses indexed SplitMix64 with `repeat*30+clubIndex`, followed by
unchanged game-seed derivation. Matching seeds are reproducible; changed choices
need not follow matched play streams. Fixed lineups and matchup selection are
identical between modes. These are independent synthetic team schedules with
standardized pitching, not historical roster/calendar replays. The first two
roots per club/mode capture traces: **87,480 games**, user innings 1–8.

| Year | Per user team-game |  Legacy |   M9B.1 |   M9B.2 | Historical |
| ---- | ------------------ | ------: | ------: | ------: | ---------: |
| 2022 | PA                 | 38.7680 | 38.6193 | 38.5569 |    37.4593 |
|      | AB                 | 35.1256 | 34.9960 | 34.6688 |    33.6348 |
|      | H                  |  8.6648 |  8.6341 |  8.5467 |     8.1636 |
|      | R                  |  4.2748 |  4.2441 |  4.3166 |     4.2833 |
|      | SF                 |  0.0000 |  0.0000 |  0.2311 |     0.2519 |
|      | SH                 |  0.0000 |  0.0000 |  0.0667 |     0.0802 |
| 2023 | PA                 | 39.1781 | 39.0114 | 38.9218 |    37.8815 |
|      | AB                 | 35.3211 | 35.1688 | 34.8190 |    33.8309 |
|      | H                  |  8.9060 |  8.8688 |  8.7653 |     8.4031 |
|      | R                  |  4.6322 |  4.5932 |  4.6276 |     4.6156 |
|      | SF                 |  0.0000 |  0.0000 |  0.2348 |     0.2531 |
|      | SH                 |  0.0000 |  0.0000 |  0.0674 |     0.0883 |
| 2024 | PA                 | 38.8512 | 38.6792 | 38.5921 |    37.5564 |
|      | AB                 | 35.1494 | 34.9953 | 34.6485 |    33.6943 |
|      | H                  |  8.6685 |  8.6380 |  8.5391 |     8.1974 |
|      | R                  |  4.3196 |  4.2856 |  4.3457 |     4.3934 |
|      | SF                 |  0.0000 |  0.0000 |  0.2336 |     0.2596 |
|      | SH                 |  0.0000 |  0.0000 |  0.0677 |     0.0930 |

2024 M9B.2-minus-M9B.1 changes/game with approximate MC95 half-widths:

- PA: **-0.0871 ± 0.0260**.
- AB: **-0.3468 ± 0.0283**.
- H: **-0.0989 ± 0.0141**.
- R: **+0.0601 ± 0.0165**.
- RBI: **+0.0687 ± 0.0170**.
- GDP: **-0.0627 ± 0.0053**.
- LOB: **-0.1470 ± 0.0140**.

SF is 0.2336 ± 0.0051; SH is
0.0677 ± 0.0036. All metrics, years and paired
differences are in JSON. Intervals describe sampling across ten league-level
simulation repetitions, not source/model uncertainty or independent historical
years. Historical values are exact for the observed sample.

SH+SF directly excludes 0.3013 AB/game in the new mode.
The exact descriptive identity `ΔAB=ΔPA−Δ(BB+HBP)−SH−SF` separates this accounting
from changing PA and walk/HBP exposure; it is not a causal ablation. Hits, LOB,
GDP, runs and opportunities also change through later states and sampled paths.

| 2024 distribution             | Legacy |  M9B.1 |   M9B.2 | Historical |
| ----------------------------- | -----: | -----: | ------: | ---------: |
| RBI/game                      | 4.2523 | 4.1964 |  4.2651 |     4.1949 |
| GDP/game                      | 0.8768 | 0.8698 |  0.8071 |     0.6643 |
| LOB/game                      | 7.5000 | 7.3759 |  7.2289 |     6.6614 |
| Mean within-repetition run SD | 2.9801 | 2.9728 |  2.9734 |     3.0865 |
| Shutouts                      | 6.576% | 6.761% |  6.247% |     6.608% |
| 10+ runs                      | 5.984% | 5.825% |  5.975% |     6.608% |
| Extra innings                 | 9.977% | 9.963% | 10.146% |     8.893% |

Mean runs alone do not establish calibration: PA/AB, hits, GDP, sacrifice
frequency, variance, tails and extras still disagree with history. No outcome
weights or the 200-PA prior were retuned in response to these measurements.
The JSON retains base/out exposure, GDP geometric opportunity factorization and
conditional conversion, inning-length distributions and runner-out/advancement
counts. OtherContact now includes sacrifices, so that denominator differs between
modes. This is geometric eligibility, not a new measured ground-ball class.
Safe-advance traces exclude terminal/walkoff plays; they are not official
whole-game running statistics. All three native probes repeat byte-identically
and preserve summary/events outcomes.

## 6. Performance and validation

Windows ARM64 (`aarch64-pc-windows-msvc`), rustc 1.88.0, Python 3.12.14,
Node 22.21.0. The common benchmark uses the same observed NYA/CHA orders, not a
new default gameplay roster. Native loops measure 100 seeded summary seasons;
timing includes cloning, validation, simulation and result creation, excludes
JSON I/O. The first measured season follows a standalone game.

| Native    | Mean season ms | First measured season ms | Full summary JSON bytes |
| --------- | -------------: | -----------------------: | ----------------------: |
| legacy    |          13.35 |                    23.23 |                 912,183 |
| runner    |          12.95 |                    15.49 |                 951,187 |
| sacrifice |          12.83 |                    19.45 |                 959,486 |

Browser core warm medians use five subsequent calls after one fresh Worker's
first call. Compact dashboard output is used; native/WASM full traces were
compared separately at zero and max-u64, twice each. No concurrent heavy batch
or build ran during these final timing samples.

| Browser         | Legacy core ms | M9B.1 core ms | M9B.2 core ms | M9B.2 total WASM call ms |
| --------------- | -------------: | ------------: | ------------: | -----------------------: |
| chromium        |           34.9 |          38.7 |          82.7 |                    124.8 |
| edge            |           23.7 |          25.9 |          30.0 |                     36.3 |
| firefox         |          196.0 |         179.0 |         177.0 |                    210.0 |
| mobile-chromium |           33.2 |          33.6 |          81.2 |                     96.6 |
| mobile-webkit   |           38.0 |         127.0 |         132.0 |                    186.0 |
| webkit          |           39.0 |          88.0 |          96.0 |                    144.0 |

First-call, parsing, serialization and all six samples remain in JSON. Timings
are wall-clock observations without affinity/power controls or timing confidence
intervals. Browser/JIT/system variation precludes a precise speed-effect claim.
Fresh Workers can still reuse browser/OS/code caches; emulation is not a physical
phone or WAN measurement. No new per-PA allocation or independent sacrifice roll
is introduced.

| Payload   | Input bytes / gzip | Joint model bytes / gzip | Compact JSON bytes | Max allocated WASM bytes |
| --------- | -----------------: | -----------------------: | -----------------: | -----------------------: |
| legacy    |     64,656 / 7,203 |           44,315 / 3,532 |             56,071 |                2,555,904 |
| runner    |     99,859 / 8,849 |           79,516 / 5,129 |             56,127 |                2,621,440 |
| sacrifice |    106,855 / 9,185 |           86,120 / 5,482 |             63,725 |                2,686,976 |

WASM is 505,729 bytes (162,461 bytes with Python gzip level 9).
Input/model sizes are compact UTF-8 JSON, gzip level 9 with fixed mtime. WASM
memory is allocated linear memory, not whole-process peak RSS or JS heap.
The extra compact bytes include explicit per-game SH/SF pairs; no full event
trace enters the compact response. The model is not automatically fetched by
default gameplay. Source data, large experiment rows and timings stay ignored.

| Validation                                       | Recorded result                                                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Rust workspace                                   | 79 passed; all legacy/defense/M9B.1/dashboard goldens unchanged                                           |
| Rust fmt / all-target Clippy                     | Pass                                                                                                      |
| Python full verified-source suite                | 197 passed before the final SH coverage refinement                                                        |
| Final sacrifice source/contract tests            | 8 passed with both verified sources, including exact fitter reproduction and native closed result schemas |
| Data/client/draft                                | 39 full-suite tests passed, plus focused new sacrifice assembly/rate checks                               |
| API                                              | 8 passed                                                                                                  |
| Browser regression                               | 87 passed; Edge 18 passed; final new-model parity/cost checks repeated across all six targets             |
| Real-publication local-D1 integration            | All 58 cases covered: 54 initially passed; all failures passed unchanged among 6 isolated checks          |
| Local alpha                                      | 47 passed; 5 intentional fixture-only reroll skips; tools 6 passed                                        |
| TypeScript / ESLint / Ruff / formatting / builds | Pass                                                                                                      |
| API and alpha dry runs / local D1 SELECT         | Pass; no remote operation                                                                                 |

Three initial Chromium integration failures occurred during page creation before
the app loaded. The WebKit recovery case was still simulating at its five-second
assertion. All passed unchanged in isolation. Tests and timeouts were not weakened.
Final source refinement adds unassisted, error-free safe-batter and proven-zero-out
scoring SH; source fitting, calibration, native tests, full-trace parity and timing
were refreshed for the final model. No known failing assertion remains.

## 7. Remaining limitations and next milestone

No full contact taxonomy, difficulty-adjusted fielding, retired scoring-bunt
chronology, dropped-fly SF, error-assisted SH, appeals, non-PA running, automatic
extra runner, substitutions, new pitching, pricing or schedule is implemented.
Population conditional sacrifices do not model player-specific strategy or
propensity. Full-era/park and physical-phone/WAN validation remain future work.

Recommended **M9B.3: remaining contact/runner proxy audit**—resolve scoring-bunt
ordering, dropped/error-assisted sacrifice representations and GDP/ordinary-contact
opportunity accounting from verified evidence before adding defender talent.
Reserve a genuinely new confirmation set before making new accuracy claims.
No next milestone, commit, push or deployment is started here.
