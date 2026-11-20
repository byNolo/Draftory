# Sacrifice accounting — experimental M9B.2

This opt-in mode retains SH/SF in batting preparation and resolves supported
sacrifices through the existing joint runner engine. Default gameplay, historical
profiles, published opponents/prices, the 65-credit budget and old replay modes
are unchanged. See the [completion report](../data/validation/sacrifice-accounting-v1.md)
and [measurements](../data/validation/sacrifice-accounting-v1.json).

## Source selection and joint probability model

The offline producer verifies the existing Lahman/M4 Retrosheet locks and the
separate 2024 development-play lock. Only full regular-season PAs in innings 1–8
are classified. Training is 2022–2023; 2024 is development. No 2025 plays or old
2025 diagnostic results enter fitting or parameter selection. Same-year Lahman
batting profiles are conditioning information, not a forecasting experiment.

The same 72 cells cover single/double/otherContact × 3 out states × 8 base masks.
Unlike M9B.1, the otherContact denominator includes credited SH and SF. Every
selected record stays in its cell, including unsupported cases. The unchanged
50-observation cell floor uses conservative fallback for sparse cells; Hamilton
rounding gives exactly 1,000,000 integer tickets. There is no independent
sacrifice probability roll, invented zero-support outcome or run-target tuning.
M9B.1's supported single/double transitions and runner-out geometry remain intact.
Conditional GDP frequency can change when the contact denominator includes
sacrifices; this is explicit denominator restoration, not a GDP effect rating.

Raw SH/SF flags alone do not prove supported resolution. The fitter reconciles
pre/post player identities, outs, scorers, RBI, explicit advances and terminal
LOB. A caught SF requires a source-confirmed air-ball retirement and credited
run; failed bunt contacts retain ordinary hit/out/error/choice classification.
Recorded bunt-contact PAs are not all pitch-level bunt attempts: fouls, misses
and abandoned attempts cannot be inferred from final-PA contact flags.

## Full-PA preparation

`modern-full-pa-sacrifice-v1` / `lahman-sacrifice-contact-adapter-v1` keeps:

```text
PA = AB + BB + HBP + SH + SF
contact = otherAtBat + SH + SF
P(hit/BB/HBP/K) = historical category count / full PA
P(otherContact) = contact / full PA
prepared = N/(N+200) × player + 200/(N+200) × league
```

The existing confidence/minimum-PA, complete-field, season-window and aggregation
checks are reused. The 200-PA prior is unchanged. Player and league are both
mapped on full PA before smoothing and integer rounding. Descriptive profiles
are regenerated against the verified source; new policy/context/prepared IDs
cannot overwrite an old profile. Explicit zero probabilities remain supported.

SH/SF become possible _conditional joint resolutions_ of contact, not separate
unconditional events. Their frequencies are population base/out estimates;
individual historical SH/SF counts contribute to total contact mass, but do not
provide a player-specific bunt-intent or fly-ball propensity model. Summing the
observed SH/SF rates as additional independent rolls would double-count mass.
Unsupported sacrifice mass remains conservative contact, with missing SH/SF
credit reported rather than fabricated. Interference remains outside this PA
identity; historical game-log PA targets include it and disclose that difference.

## Mechanics and accounting

`RunnerTransition.sacrifice` is absent, `fly`, or `bunt`. New metadata still uses
fixed four-entry destination/RBI/out arrays. `catch` identifies a retired batter
on a caught fly; no general GB/FB/LD/pop-up model or defender rating is introduced.
All transitions use the existing resolver, scorer identities and inning engine.
For the typed catch, `outBases[0]=1` is a retired-batter marker, not a catch
location or a claim that the batter was forced out at first.

- **Caught SF:** fewer than two outs, occupied bases, retired batter, at least
  one legal scorer with source RBI credit. Other runners may hold/advance. A
  sole later tag third out is supported when source runs prove timing and the
  scorer starts ahead of the tagged runner. The catch happens first. A walkoff
  retains that catch out and cancels the later tag out; only retained scorers
  receive runs/RBI. A caught-fly timing double play is never credited as GDP.
- **SH:** fewer than two outs, an occupied base, source-credited bunt and at
  least one existing runner advanced. Retired batters include unassisted putouts.
  An error-free unsuccessful fielder choice can leave the batter safe at first
  with no out; it still receives SH, no hit/AB, and no ordinary FC counter.
  Multiple safe advances and scoring on zero-out safe-batter plays are supported,
  including walkoffs. Scoring bunts with a retirement and other runner outs remain excluded.
- **Ordinary contact / failed bunt / non-scoring fly:** never receives SH/SF
  merely for advancing runners. Existing ordinary/force/error/hit behavior stays
  distinct from sacrifice credit. Ordinary fly outs can still hold or advance
  runners under their existing supported transitions.
- **Statistics:** one PA and one cursor advance; credited SH/SF adds no AB or
  hit. Per-player and team totals reconcile. AVG = H/AB; SLG = total bases/AB;
  OBP = (H+BB+HBP)/(AB+BB+HBP+SF); OPS = OBP+SLG. SH does not enter OBP's
  denominator. Zero denominators display unknown, not a fabricated rate.

The bounded scoring interpretation follows Rules 5.08, 9.04 and 9.08 of the
[Official Baseball Rules](https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf).
A dropped fly can receive SF and an error-assisted bunt can receive SH under
official scoring. These error cases need additional event/chronology
representation and remain counted fallbacks here. Scoring bunts with a retirement do not
establish batter-out versus winning-run timing in the parsed record, so this
version does not claim to simulate them. Appeals, compound actions, ambiguous
retirements and unproven run/out ordering also remain explicit proxies.

## Contracts, compatibility and delivery

| Boundary                         | Opt-in identifier                                                     |
| -------------------------------- | --------------------------------------------------------------------- |
| Game input                       | 1.5.0, `sacrifice-game-input.schema.json`                             |
| Season input/result; game result | 1.3.0, separate sacrifice schemas                                     |
| Rules / policy                   | `sacrifice-nine-inning-v1` / `retrosheet-sacrifice-v1`                |
| Joint model                      | `retrosheet-sacrifice-transitions-v1`                                 |
| Model ID prefix                  | `sacrifice-transitions:`                                              |
| Preparation / policy             | `lahman-sacrifice-contact-adapter-v1` / `modern-full-pa-sacrifice-v1` |
| Compact batting                  | 1.1.0 within result 1.3.0                                             |
| Dashboard                        | 1.0.0 projection under new closed sacrifice result contract           |

New stat counters `sacrificeHits` and `sacrificeFlies` omit zeros in serialization,
so old modes remain byte-identical. New-mode absence means zero under its result
version. Compact game details copy SH/SF pairs directly from Rust counters.
The existing Rust/WASM exports and Worker envelopes carry the new versions;
full PA traces remain off the compact path. React adds SH/SF columns only for
the new batting projection and uses SF in the OBP denominator. No default
gameplay toggle or additional asset download is introduced.

`validateSacrificeSeason` is an explicit diagnostic integrity check for a full
offline-prepared input. It checks model/profile hashes, preparation versions,
context and absence of defense; Rust validates geometry, identities and weights.
It cannot turn old API profiles into full-PA profiles by relabeling them. These
hashes protect snapshot integrity, not externally authenticated scientific truth.

All legacy/M9B.1 schemas, goldens and publications retain their semantics. New
rules require new preparation; old rules reject it. The new result schemas permit
two-out contextual plays, including GDP and catch-plus-tag plays. The new mode
explicitly rejects M8C.4 defense: its error/ordinary-out mapping was fitted on a
different denominator/choice space. Future compatibility needs a new immutable
mapping and supplement, revalidated pairing/support and neutral-parity tests.
No catcher/OF ratings, fielding-effect retuning or new pitching model is added.

## Reproduction

From the repository root with the existing verified local sources:

```powershell
.\data\pipeline\.venv\Scripts\python.exe -m draftory_data.sacrifices --prepare-inputs --output-dir data/processed/m9b2/release
cargo fmt --all -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace
cargo build --locked --release --examples
npm run build:wasm
npm run build
.\data\pipeline\.venv\Scripts\python.exe -m pytest data/pipeline/tests --lahman-source data/raw/lahman-2025 --retrosheet-source data/raw/retrosheet-m4
npm run test:data-client
npm run test:api
npm run test:browser
npm run test:edge
$env:M6B_IMPORT_SQL = 'data/processed/d1-2024/import.sql'
npm run test:integration
Remove-Item Env:M6B_IMPORT_SQL
.\data\pipeline\.venv\Scripts\python.exe -m draftory_data.sacrifice_validation --run
.\data\pipeline\.venv\Scripts\python.exe -m draftory_data.sacrifice_validation --measure-native
```

Run timed measurements without concurrent builds/batches; native timing includes
cloning, validation and result creation, excludes JSON I/O. Browser timing separates
initialization, parsing, core simulation, serialization, WASM copies and allocated
linear memory. Browser emulation is not a physical phone/WAN benchmark. Raw plays,
large experiment inputs/rows, local D1 and timing samples stay ignored. Source locks,
frozen research, current publications and prior goldens must not be overwritten.
This milestone authorizes no commit, push, deployment or subsequent milestone.
