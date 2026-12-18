//! Integer-only outcome sampling, independent of base advancement and scoring.

use crate::{
    EngineError, Game, GameInput, GameResult, GameStatus, OutcomeWeights, PlateAppearance,
    SAMPLED_INPUT_SCHEMA_VERSION, WEIGHT_SCALE,
};

pub const RNG_VERSION: &str = "splitmix64-v1";
pub const OUTCOME_NAMES: [&str; 9] = [
    "single",
    "double",
    "triple",
    "homeRun",
    "walk",
    "hitByPitch",
    "strikeout",
    "battedBallOut",
    "otherContact",
];
const EVENTS: [PlateAppearance; 9] = [
    PlateAppearance::Single,
    PlateAppearance::Double,
    PlateAppearance::Triple,
    PlateAppearance::HomeRun,
    PlateAppearance::Walk { intentional: false },
    PlateAppearance::HitByPitch,
    PlateAppearance::Strikeout,
    PlateAppearance::BattedBallOut,
    PlateAppearance::OtherContact,
];

/// SplitMix64, wrapping u64 arithmetic. Every u64 seed (including zero) is valid.
/// Reference/public-domain attribution: https://prng.di.unimi.it/splitmix64.c
pub struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    pub fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9e3779b97f4a7c15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
        z ^ (z >> 31)
    }

    pub(crate) fn ticket(&mut self) -> u32 {
        // Discard the incomplete residue interval rather than introducing modulo bias.
        let bound = u64::from(WEIGHT_SCALE);
        let threshold = bound.wrapping_neg() % bound;
        loop {
            let value = self.next_u64();
            if value >= threshold {
                return (value % bound) as u32;
            }
        }
    }
}

/// Validated once, then sampled without allocation, floats, parsing or I/O.
#[derive(Clone, Copy)]
pub struct OutcomeDistribution {
    cumulative: [u32; 9],
}

impl OutcomeDistribution {
    pub fn new(w: &OutcomeWeights) -> Result<Self, EngineError> {
        let values = [
            w.single,
            w.double,
            w.triple,
            w.home_run,
            w.walk,
            w.hit_by_pitch,
            w.strikeout,
            w.batted_ball_out,
            w.other_contact.unwrap_or(0),
        ];
        if values.iter().map(|&x| u64::from(x)).sum::<u64>() != u64::from(WEIGHT_SCALE) {
            return Err(EngineError::InvalidInput(
                "Weights must sum to 1000000".into(),
            ));
        }
        let mut cumulative = [0; 9];
        let mut sum = 0;
        for (i, value) in values.iter().enumerate() {
            sum += value;
            cumulative[i] = sum;
        }
        Ok(Self { cumulative })
    }

    fn facing(self, staff: crate::Staff) -> Self {
        // Scale each original interval, then round cumulative boundaries so
        // the last one remains exactly WEIGHT_SCALE and zeros stay impossible.
        let mut totals = [0_u64; 9];
        let mut previous = 0;
        let mut total = 0;
        for (i, limit) in self.cumulative.into_iter().enumerate() {
            let factor = match i {
                3 => staff.home_run,
                4 => staff.walk,
                6 => staff.strikeout,
                _ => WEIGHT_SCALE,
            };
            total += u64::from(limit - previous) * u64::from(factor);
            totals[i] = total;
            previous = limit;
        }
        Self {
            cumulative: totals.map(|n| ((n * u64::from(WEIGHT_SCALE) + total / 2) / total) as u32),
        }
    }

    /// Move weight between walks and other contact only. Do not invent
    /// previously impossible outcomes or consume an extra random draw.
    fn matchup(mut self, mix: i32, slope: i32) -> Self {
        let walks = self.cumulative[4] - self.cumulative[3];
        let contact = self.cumulative[8] - self.cumulative[7];
        if walks == 0 || contact == 0 {
            return self;
        }
        let shift = (i64::from(mix) * i64::from(slope) / i64::from(WEIGHT_SCALE))
            .clamp(-i64::from(walks), i64::from(contact));
        for limit in &mut self.cumulative[4..8] {
            *limit = (i64::from(*limit) + shift) as u32;
        }
        self
    }

    pub fn sample_index(&self, rng: &mut SplitMix64) -> usize {
        let ticket = rng.ticket();
        self.cumulative
            .iter()
            .position(|&limit| ticket < limit)
            .expect("validated cumulative weights cover every ticket")
    }

    pub fn sample(&self, rng: &mut SplitMix64) -> PlateAppearance {
        EVENTS[self.sample_index(rng)]
    }
}

/// One complete game. Limits abort with an error, never a fabricated winner.
/// Scripted replay remains available for both versions and never consumes RNG.
pub fn simulate_game(input: GameInput) -> Result<GameResult, EngineError> {
    simulate_game_prepared(input, None, false)
}

pub(crate) fn simulate_game_prepared(
    input: GameInput,
    prepared: Option<&crate::ContextualModel>,
    season_validated: bool,
) -> Result<GameResult, EngineError> {
    if !season_validated {
        input.validate()?;
    }
    if ![
        SAMPLED_INPUT_SCHEMA_VERSION,
        crate::CONTEXT_INPUT_SCHEMA_VERSION,
        crate::DEFENSE_INPUT_VERSION,
        crate::FIELDING_INPUT_VERSION,
        crate::RUNNING_INPUT_VERSION,
        crate::SKILL_INPUT_VERSION,
        crate::RUNNER_INPUT_VERSION,
        crate::SACRIFICE_INPUT_VERSION,
    ]
    .contains(&input.schema_version.as_str())
    {
        return Err(EngineError::InvalidInput(
            "Sampling requires input v1.1".into(),
        ));
    }
    let distributions: Vec<_> = input
        .profiles
        .iter()
        .map(|p| OutcomeDistribution::new(&p.weights))
        .collect::<Result<_, _>>()?;
    let mut ordered: [[OutcomeDistribution; 9]; 2] =
        [&input.teams.away, &input.teams.home].map(|team| {
            std::array::from_fn(|i| {
                let index = input
                    .profiles
                    .iter()
                    .position(|p| p.id == team.lineup[i].profile_id)
                    .expect("validated profile reference");
                distributions[index]
            })
        });
    for (side, pitching) in [&input.teams.home, &input.teams.away].iter().enumerate() {
        if let Some(staff) = pitching.environment.as_ref().and_then(|e| e.staff) {
            let hitters = [&input.teams.away, &input.teams.home][side];
            for (d, batter) in ordered[side].iter_mut().zip(&hitters.lineup) {
                let slope = batter
                    .skills
                    .as_ref()
                    .and_then(|s| s.platoon_walk)
                    .unwrap_or_default();
                *d = d
                    .facing(staff)
                    .matchup(staff.left_delta.unwrap_or_default(), slope);
            }
        }
    }
    let mut rng = SplitMix64::new(input.seed.parse().expect("validated seed"));
    let context_model = input.config.contextual_model.clone();
    let defensive_side = input
        .config
        .defense
        .as_ref()
        .map(|d| usize::from(d.team_id == input.teams.away.id));
    let owned_defense = if prepared.is_none() {
        input
            .config
            .defense
            .as_ref()
            .map(|d| d.prepare(context_model.as_ref().expect("validated contextual model")))
    } else {
        None
    };
    let defensive_model = prepared.or(owned_defense.as_ref());
    let skills = input.schema_version == crate::SKILL_INPUT_VERSION;
    let teams = skills.then(|| [input.teams.away.clone(), input.teams.home.clone()]);
    let running = skills || input.schema_version == crate::RUNNING_INPUT_VERSION;
    let mut attempts =
        SplitMix64::new(input.seed.parse::<u64>().expect("validated seed") ^ 0x5342_322d_4353_3201);
    let assigned = if skills {
        crate::skills::assigned(&input)
    } else {
        crate::skills::Assigned::default()
    };
    let mut field_draw =
        SplitMix64::new(input.seed.parse::<u64>().expect("validated seed") ^ 0x5241_4e47_4500_0001);
    let mut extra =
        SplitMix64::new(input.seed.parse::<u64>().expect("validated seed") ^ 0x5255_4e4e_4552_0001);
    let mut game = Game::from_validated(input);
    while game.snapshot().status == GameStatus::InProgress {
        if running {
            let state = game.snapshot();
            let mask = crate::base_mask(&state.bases);
            if mask == 1 || (skills && mask == 2) {
                let arm = if defensive_side == Some(state.half.batting_side().index()) {
                    assigned.catcher
                } else {
                    0
                };
                let ticket = if mask == 1 {
                    attempts.ticket()
                } else {
                    extra.ticket()
                };
                if game.running_play(usize::from(mask - 1), ticket, extra.ticket(), arm) {
                    continue;
                }
            }
        }
        let state = game.snapshot();
        let side = state.half.batting_side().index();
        let distribution = ordered[side][usize::from(state.next_batter[side])];
        let event = distribution.sample(&mut rng);
        let active_model = if defensive_side == Some(side) {
            defensive_model
        } else {
            None
        }
        .or(context_model.as_ref());
        if let (Some(model), Some(kind)) = (active_model, crate::ContextEvent::from_event(event)) {
            let cell = model.cell(kind, state.outs, crate::base_mask(&state.bases));
            let index = if cell.choices.len() == 1 {
                0
            } else {
                let ticket = rng.ticket();
                teams
                    .as_ref()
                    .and_then(|t| {
                        crate::skills::advancement(
                            cell,
                            &state.bases,
                            &t[side],
                            (defensive_side == Some(side)).then_some(&assigned),
                            ticket,
                        )
                    })
                    .unwrap_or_else(|| {
                        let mut cumulative = 0;
                        cell.choices
                            .iter()
                            .position(|c| {
                                cumulative += c.weight;
                                ticket < cumulative
                            })
                            .expect("validated transition distribution")
                    })
            };
            let shift = if defensive_side == Some(side) {
                assigned.range
            } else {
                teams
                    .as_ref()
                    .and_then(|t| t[1 - side].environment.as_ref())
                    .map_or(0, |e| e.opponent_range)
            };
            let weights = (
                distribution.cumulative[0],
                WEIGHT_SCALE - distribution.cumulative[7],
            );
            let (event, index) =
                crate::skills::convert(model, cell, index, shift, weights, &mut field_draw)
                    .unwrap_or((event, index));
            game.apply_contextual_event(event, index)?;
        } else {
            game.apply_event(event)?;
        }
    }
    game.result()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handedness_changes_only_walk_and_contact_intervals() {
        let d = OutcomeDistribution {
            cumulative: [
                100000, 120000, 130000, 160000, 240000, 250000, 500000, 500000, 1000000,
            ],
        };
        let adjusted = d.matchup(100000, -30000);
        assert_eq!(
            adjusted.cumulative,
            [
                100000, 120000, 130000, 160000, 237000, 247000, 497000, 497000, 1000000
            ]
        );
        assert_eq!(d.matchup(0, 30000).cumulative, d.cumulative);
        assert_eq!(d.matchup(100000, 0).cumulative, d.cumulative);
        let limited = d.matchup(1000000, -100000);
        assert_eq!(limited.cumulative[4], limited.cumulative[3]);
        assert_eq!(
            limited.matchup(1000000, 100000).cumulative,
            limited.cumulative
        );
    }

    #[test]
    fn reference_sequence_and_wrapping_seed_are_frozen() {
        let mut rng = SplitMix64::new(0);
        assert_eq!(
            [rng.next_u64(), rng.next_u64(), rng.next_u64()],
            [0xe220a8397b1dcdaf, 0x6e789e6aa1b965f4, 0x06c45d188009454f]
        );
        assert_eq!(SplitMix64::new(u64::MAX).next_u64(), 0xe4d971771b652c20);
    }

    #[test]
    fn zero_weights_are_never_selected_and_invalid_sums_fail() {
        let mut w = OutcomeWeights {
            single: 0,
            double: 0,
            triple: 0,
            home_run: 0,
            walk: 0,
            hit_by_pitch: 0,
            strikeout: WEIGHT_SCALE,
            batted_ball_out: 0,
            other_contact: None,
        };
        let d = OutcomeDistribution::new(&w).unwrap();
        let mut rng = SplitMix64::new(42);
        for _ in 0..10000 {
            assert_eq!(d.sample(&mut rng), PlateAppearance::Strikeout);
        }
        w.single = u32::MAX;
        assert!(OutcomeDistribution::new(&w).is_err());
        w.single = 0;
        w.strikeout = 0;
        assert!(OutcomeDistribution::new(&w).is_err());
    }

    #[test]
    fn rejection_discards_the_incomplete_modulo_interval() {
        // The first increment wraps the state to zero, whose output is zero.
        let seed = 0_u64.wrapping_sub(0x9e3779b97f4a7c15);
        let mut reference = SplitMix64::new(seed);
        assert_eq!(reference.next_u64(), 0);
        let next = reference.next_u64();
        assert!(next >= u64::from(WEIGHT_SCALE).wrapping_neg() % u64::from(WEIGHT_SCALE));
        assert_eq!(
            SplitMix64::new(seed).ticket(),
            (next % u64::from(WEIGHT_SCALE)) as u32
        );
    }

    #[test]
    fn million_draws_converge_with_fixed_seed() {
        let w = OutcomeWeights {
            single: 150000,
            double: 50000,
            triple: 5000,
            home_run: 40000,
            walk: 100000,
            hit_by_pitch: 15000,
            strikeout: 240000,
            batted_ball_out: 400000,
            other_contact: None,
        };
        let distribution = OutcomeDistribution::new(&w).unwrap();
        let mut rng = SplitMix64::new(2025);
        let mut counts = [0_u32; 9];
        for _ in 0..1_000_000 {
            counts[distribution.sample_index(&mut rng)] += 1;
        }
        for (observed, expected) in counts
            .iter()
            .zip([150000, 50000, 5000, 40000, 100000, 15000, 240000, 400000])
        {
            let p = f64::from(expected) / 1_000_000.0;
            let tolerance = 6.0 * (1_000_000.0 * p * (1.0 - p)).sqrt() + 10.0;
            assert!(f64::from(observed.abs_diff(expected)) < tolerance);
        }
    }
}
