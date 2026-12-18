use baseball_sim::*;

fn fixture() -> SeasonInput {
    serde_json::from_str(include_str!(
        "../../../data/fixtures/defense-season-2024-v1.json"
    ))
    .unwrap()
}
fn neutral(mut value: SeasonInput) -> SeasonInput {
    for p in &mut std::sync::Arc::make_mut(value.config.defense.as_mut().unwrap()).assignments {
        p.error_ratio = WEIGHT_SCALE;
    }
    value
}
fn legacy(mut value: SeasonInput) -> SeasonInput {
    value.config.defense = None;
    value.schema_version = "1.0.0".into();
    value.game_schema_version = CONTEXT_INPUT_SCHEMA_VERSION.into();
    value.rules_version = CONTEXT_RULES_VERSION.into();
    value
}

#[test]
fn explicit_neutral_preserves_every_legacy_event_and_rng_draw() {
    let mut input = neutral(fixture());
    input.detail = Detail::Events;
    let a = simulate_season(input.clone()).unwrap();
    let b = simulate_season(legacy(input)).unwrap();
    assert_eq!(a.games, b.games);
    assert_eq!(a.team, b.team);
    assert_eq!(a.opponent_totals, b.opponent_totals);
    assert_eq!(a.runs_allowed, b.runs_allowed);
}

#[test]
fn modifiers_preserve_probability_mass_geometry_support_and_gdp_choices() {
    let mut input = fixture();
    let base = input.config.contextual_model.clone().unwrap();
    for ratio in [0, 500_000, 1_000_000, 1_500_000, 1_000_000_000] {
        for p in &mut std::sync::Arc::make_mut(input.config.defense.as_mut().unwrap()).assignments {
            if p.status == "observed" {
                p.error_ratio = ratio;
            }
        }
        input.validate().unwrap();
        let changed = input.config.defense.as_ref().unwrap().prepare(&base);
        changed.validate().unwrap();
        for (a, b) in base.cells.iter().zip(&changed.cells) {
            assert_eq!(a.choices.len(), b.choices.len());
            for (x, y) in a.choices.iter().zip(&b.choices) {
                assert_eq!(x.destinations, y.destinations);
                assert_eq!(x.rbi, y.rbi);
                assert_eq!(x.reach, y.reach);
                assert!(y.weight > 0);
                if a.event != ContextEvent::OtherContact
                    || (x.destinations[0] == 0 && x.destinations[1] == 0)
                {
                    assert_eq!(x.weight, y.weight);
                }
            }
            assert_eq!(
                b.choices.iter().map(|x| x.weight).sum::<u32>(),
                WEIGHT_SCALE
            );
        }
    }
}

#[test]
fn wrong_identity_position_year_source_model_and_legacy_mode_are_rejected() {
    let base = fixture();
    for mutation in 0..9 {
        let mut input = base.clone();
        let defense = std::sync::Arc::make_mut(input.config.defense.as_mut().unwrap());
        match mutation {
            0 => defense.assignments.swap(0, 1),
            1 => defense.assignments[0].year = 2023,
            2 => defense.assignments[0].player_id = "lahman:wrong01".into(),
            3 => defense.assignments[0].source_id = "wrong-source".into(),
            4 => defense.assignments[0].model_id = "wrong-model".into(),
            5 => defense.assignments[0].error_ratio = 0, // modelNeutral cannot have an effect
            6 => input.game_schema_version = "1.2.0".into(),
            7 => input
                .config
                .contextual_model
                .as_mut()
                .unwrap()
                .cells
                .clear(),
            _ => defense.model.cells[0].components.push(ErrorComponent {
                choice_index: 999,
                position: 6,
                weight: 1,
            }),
        }
        assert!(input.validate().is_err(), "mutation {mutation}");
    }
}

#[test]
fn fielding_assignment_is_independent_of_batting_order_and_has_no_dh() {
    let mut input = fixture();
    let before = input.config.defense.clone();
    input.user_team.lineup.rotate_left(3);
    input.validate().unwrap();
    assert_eq!(input.config.defense, before);
    assert_eq!(input.config.defense.as_ref().unwrap().assignments.len(), 8);
    assert!(
        !input
            .config
            .defense
            .as_ref()
            .unwrap()
            .assignments
            .iter()
            .any(|p| p.position == "DH")
    );
}

#[test]
fn missing_observations_remain_neutral_and_defensive_events_replay_exactly() {
    let mut input = neutral(fixture());
    let p = &mut std::sync::Arc::make_mut(input.config.defense.as_mut().unwrap()).assignments[1];
    p.status = "unknown".into();
    p.games = None;
    p.inn_outs = None;
    p.chances = None;
    p.errors = None;
    input.validate().unwrap();
    input.detail = Detail::Events;
    let game_input = fixture().game_input(0).unwrap();
    let mut detailed = game_input;
    detailed.detail = Detail::Events;
    let expected = simulate_game(detailed.clone()).unwrap();
    let mut replay = Game::new(detailed).unwrap();
    for record in expected.event_log.as_ref().unwrap() {
        if let Some(index) = record.transition_index {
            replay
                .apply_contextual_event(record.supplied_event, index)
                .unwrap();
        } else {
            replay.apply_event(record.supplied_event).unwrap();
        }
    }
    assert_eq!(expected, replay.result().unwrap());
}

#[test]
fn changed_outcomes_first_diverge_while_opponent_bats_on_both_home_and_away() {
    for mut season in [fixture(), combined()] {
        season.detail = Detail::Events;
        for game_index in [0, 1] {
            let mut witnessed = false;
            for seed in 0..100 {
                let mut a = neutral(season.clone()).game_input(game_index).unwrap();
                a.seed = seed.to_string();
                let mut b = a.clone();
                for p in
                    &mut std::sync::Arc::make_mut(b.config.defense.as_mut().unwrap()).assignments
                {
                    if p.status == "observed" {
                        p.error_ratio = 0;
                    }
                }
                let baseline = simulate_game(a).unwrap();
                let changed = simulate_game(b).unwrap();
                if let Some((x, y)) = baseline
                    .event_log
                    .unwrap()
                    .iter()
                    .zip(changed.event_log.unwrap())
                    .find(|(x, y)| **x != *y)
                {
                    assert_eq!(
                        x.half,
                        if game_index == 0 {
                            Half::Bottom
                        } else {
                            Half::Top
                        }
                    );
                    assert_eq!(x.supplied_event, y.supplied_event);
                    witnessed = true;
                    break;
                }
            }
            assert!(witnessed);
        }
    }
}

#[test]
fn real_defense_repeats_and_events_match_summary_and_new_golden() {
    let input = fixture();
    let a = simulate_season(input.clone()).unwrap();
    let b = simulate_season(input.clone()).unwrap();
    assert_eq!(a, b);
    let mut detailed = input;
    detailed.detail = Detail::Events;
    let mut events = simulate_season(detailed).unwrap();
    for g in &mut events.games {
        g.event_log = None;
    }
    events.input.detail = Detail::Summary;
    assert_eq!(a, events);
    let actual = serde_json::json!({"wins":a.wins,"losses":a.losses,
        "runsScored":a.runs_scored,"runsAllowed":a.runs_allowed,
        "team":a.team.totals,"opponent":a.opponent_totals});
    let golden: serde_json::Value = serde_json::from_str(include_str!(
        "../../../data/fixtures/defense-season-2024-v1.golden.json"
    ))
    .unwrap();
    assert_eq!(actual, golden);
}

// Synthetic assignment identities and one supported error component per cell.
// No historical defensive rating is inferred from lineup order.
fn combined() -> SeasonInput {
    let mut s: SeasonInput = serde_json::from_str(include_str!(
        "../../../data/fixtures/sacrifice-season-2024-v1.json"
    ))
    .unwrap();
    let mut d = fixture().config.defense.unwrap();
    let def = std::sync::Arc::make_mut(&mut d);
    def.team_id = s.user_team.id.clone();
    def.model.model_version = "full-pa-error-avoidance-v1".into();
    let model = s.config.contextual_model.as_ref().unwrap();
    def.model.transition_model_id = model.id.clone();
    for (profile, batter) in def.assignments.iter_mut().zip(&s.user_team.lineup) {
        let p = s
            .profiles
            .iter()
            .find(|p| p.id == batter.profile_id)
            .unwrap();
        profile.batting_profile_id = p.id.clone();
        profile.player_id = p.provenance.as_ref().unwrap().player_id.clone();
    }
    for (cell, base) in def.model.cells.iter_mut().zip(&model.cells[48..]) {
        cell.ordinary_index = base.choices.iter().position(|c| {
            c.destinations[0] == 0
                && c.runner_play.is_none()
                && c.sacrifice.is_none()
                && c.reach.is_none()
                && (1..4).all(|i| {
                    c.destinations[i]
                        == if cell.base_mask & (1 << (i - 1)) != 0 {
                            i as u8
                        } else {
                            5
                        }
                })
        });
        cell.components.clear();
        if let Some((i, c)) = base.choices.iter().enumerate().find(|(_, c)| {
            c.reach == Some(ContactReach::Error) && c.runner_play.is_none() && c.sacrifice.is_none()
        }) {
            cell.components.push(ErrorComponent {
                choice_index: i,
                position: 6,
                weight: c.weight,
            });
        }
    }
    s.config.defense = Some(d);
    s.schema_version = "1.4.0".into();
    s.game_schema_version = FIELDING_INPUT_VERSION.into();
    s.rules_version = FIELDING_RULES_VERSION.into();
    s
}

#[test]
fn full_pa_neutral_replays_and_rejects_old_mapping() {
    let mut s = neutral(combined());
    s.user_team.lineup.rotate_left(3);
    s.detail = Detail::Events;
    let actual = simulate_season(s.clone()).unwrap();
    let mut plain = s.clone();
    plain.config.defense = None;
    plain.schema_version = "1.3.0".into();
    plain.game_schema_version = SACRIFICE_INPUT_VERSION.into();
    plain.rules_version = SACRIFICE_RULES_VERSION.into();
    assert_eq!(actual.games, simulate_season(plain).unwrap().games);
    std::sync::Arc::make_mut(s.config.defense.as_mut().unwrap())
        .model
        .model_version = "error-avoidance-v1".into();
    assert!(s.validate().is_err());
}

fn running(sb: u32, cs: u32) -> SeasonInput {
    let mut s = combined();
    s.schema_version = "1.5.0".into();
    s.game_schema_version = RUNNING_INPUT_VERSION.into();
    s.rules_version = RUNNING_RULES_VERSION.into();
    s.detail = Detail::Summary;
    for t in std::iter::once(&mut s.user_team).chain(s.opponents.iter_mut()) {
        for b in &mut t.lineup {
            b.running = Some(RunningRates {
                sb,
                cs,
                observed: true,
                opportunities: 100,
            });
        }
    }
    s
}
#[test]
fn second_base_attempts_replay_and_conserve_outs() {
    let baseline = simulate_season(combined()).unwrap();
    let zero = simulate_season(running(0, 0)).unwrap();
    assert_eq!(baseline.games, zero.games);
    for (sb, cs) in [(0, WEIGHT_SCALE), (WEIGHT_SCALE, 0)] {
        let s = running(sb, cs);
        let result = simulate_season(s.clone()).unwrap();
        assert_eq!(result, simulate_season(s).unwrap());
        assert_eq!(result.team.totals.stolen_bases > 0, sb > 0);
        assert_eq!(result.team.totals.caught_stealing > 0, cs > 0);
        for game in result.games {
            for team in game.teams {
                assert_eq!(
                    team.totals.plate_appearances,
                    team.totals.runs + team.left_on_base + team.outs_recorded
                );
                assert_eq!(
                    team.totals.caught_stealing,
                    team.batters
                        .iter()
                        .map(|b| b.stats.caught_stealing)
                        .sum::<u32>()
                );
            }
        }
    }
    assert!(running(WEIGHT_SCALE, 1).validate().is_err());
    let mut bad = running(0, 0);
    bad.user_team.lineup[0].running = None;
    assert!(bad.validate().is_err());
}

fn skilled() -> SeasonInput {
    let mut s = running(40_000, 10_000);
    s.schema_version = "1.6.0".into();
    s.game_schema_version = SKILL_INPUT_VERSION.into();
    s.rules_version = SKILL_RULES_VERSION.into();
    s.games = 40;
    for t in std::iter::once(&mut s.user_team).chain(s.opponents.iter_mut()) {
        t.environment = Some(Environment::default());
        for b in &mut t.lineup {
            b.skills = Some(Skills::default());
        }
    }
    s
}
#[test]
fn neutral_opportunities_replay_and_versions_are_isolated() {
    let s = skilled();
    let mut old = running(40_000, 10_000);
    old.games = s.games;
    let new = simulate_season(s.clone()).unwrap();
    assert_eq!(new.games, simulate_season(old.clone()).unwrap().games);
    assert_eq!(new, simulate_season(s.clone()).unwrap());
    old.user_team.environment = Some(Environment::default());
    assert!(old.validate().is_err());
    let mut bad = s.clone();
    bad.opponents[0].lineup[0].skills = None;
    assert!(bad.validate().is_err());
    let mut fast = s;
    for b in &mut fast.user_team.lineup {
        b.skills.as_mut().unwrap().advance = 150_000;
    }
    assert_ne!(new.games, simulate_season(fast.clone()).unwrap().games);
    fast.user_team.lineup[0].skills.as_mut().unwrap().advance = 150_001;
    assert!(fast.validate().is_err());
}

#[test]
fn range_is_specific_to_the_assigned_position() {
    let mut s = skilled();
    let neutral = simulate_season(s.clone()).unwrap();
    let id = s.config.defense.as_ref().unwrap().assignments[4]
        .batting_profile_id
        .clone();
    let ss = s
        .user_team
        .lineup
        .iter()
        .position(|b| b.profile_id == id)
        .unwrap();
    s.user_team.lineup[ss].skills.as_mut().unwrap().range[1] = 10000;
    assert_eq!(neutral.games, simulate_season(s.clone()).unwrap().games);
    s.user_team.lineup[ss].skills.as_mut().unwrap().range[3] = 10000;
    assert_ne!(neutral.games, simulate_season(s.clone()).unwrap().games);
    let d = std::sync::Arc::make_mut(s.config.defense.as_mut().unwrap());
    let (left, right) = d.assignments.split_at_mut(4);
    std::mem::swap(
        &mut left[1].batting_profile_id,
        &mut right[0].batting_profile_id,
    );
    std::mem::swap(&mut left[1].player_id, &mut right[0].player_id);
    assert_eq!(neutral.games, simulate_season(s).unwrap().games);
}

#[test]
fn extra_running_and_opponents_are_deterministic_and_conserve_outs() {
    let mut s = skilled();
    s.games = 162;
    let old = simulate_season(s.clone()).unwrap();
    for opp in &mut s.opponents {
        opp.environment.as_mut().unwrap().opponent_range = 25000;
    }
    assert_ne!(old.games, simulate_season(s.clone()).unwrap().games);
    let env = s.user_team.environment.as_mut().unwrap();
    env.steal_third = 30000;
    env.caught_third = 10000;
    env.pickoff_first = 10000;
    env.pickoff_second = 10000;
    for b in &mut s.user_team.lineup {
        b.skills.as_mut().unwrap().catcher = 100000;
        let rates = b.running.as_mut().unwrap();
        rates.sb = 0;
        rates.cs = 0;
    }
    let result = simulate_season(s.clone()).unwrap();
    assert_eq!(result, simulate_season(s).unwrap());
    assert!(result.team.totals.picked_off > 0);
    assert!(result.team.totals.stolen_bases > 0);
    assert!(result.team.totals.caught_stealing > 0);
    for game in result.games {
        for team in game.teams {
            assert_eq!(
                team.totals.plate_appearances,
                team.totals.runs + team.left_on_base + team.outs_recorded
            );
        }
    }
}

#[test]
fn only_the_assigned_catcher_changes_the_outcome_of_attempts() {
    let mut s = skilled();
    let id = s.config.defense.as_ref().unwrap().assignments[0]
        .batting_profile_id
        .clone();
    for opp in &mut s.opponents {
        for b in &mut opp.lineup {
            let rates = b.running.as_mut().unwrap();
            rates.sb = 400000;
            rates.cs = 100000;
        }
    }
    let baseline = simulate_season(s.clone()).unwrap();
    for b in &mut s.user_team.lineup {
        if b.profile_id != id {
            b.skills.as_mut().unwrap().catcher = 100000;
        }
    }
    assert_eq!(baseline.games, simulate_season(s.clone()).unwrap().games);
    for b in &mut s.user_team.lineup {
        b.skills.as_mut().unwrap().catcher = 100000;
    }
    let improved = simulate_season(s).unwrap();
    let count = |result: &SeasonResult| {
        result
            .games
            .iter()
            .enumerate()
            .map(|(i, g)| g.teams[1 - i % 2].totals.caught_stealing)
            .sum::<u32>()
    };
    assert!(count(&improved) > count(&baseline));
}

#[test]
fn historical_fielding_accepts_supported_years_and_rejects_mixed_editions() {
    for year in [1999, 2000, 2010, 2020, 2025, 2026] {
        let mut s = combined();
        let d = std::sync::Arc::make_mut(s.config.defense.as_mut().unwrap());
        d.model.year = year;
        for p in &mut d.assignments {
            p.year = year;
        }
        assert_eq!(s.validate().is_ok(), (2000..=2025).contains(&year));
        std::sync::Arc::make_mut(s.config.defense.as_mut().unwrap()).assignments[0].year = 2009;
        assert!(s.validate().is_err());
    }
}

#[test]
fn opposing_staff_is_versioned_directional_and_repeatable() {
    let mut s = skilled();
    let baseline = simulate_season(s.clone()).unwrap();
    let neutral = Staff {
        left_delta: None,
        strikeout: 1_000_000,
        walk: 1_000_000,
        home_run: 1_000_000,
    };
    s.pitching_environment.mode = PitchingMode::OpponentStaffV1;
    assert!(s.validate().is_err());
    for t in &mut s.opponents {
        t.environment.as_mut().unwrap().staff = Some(neutral);
    }
    assert_eq!(simulate_season(s.clone()).unwrap().games, baseline.games);
    s.user_team.environment.as_mut().unwrap().staff = Some(neutral);
    assert!(s.validate().is_err());
    s.user_team.environment.as_mut().unwrap().staff = None;
    for t in &mut s.opponents {
        t.environment.as_mut().unwrap().staff = Some(Staff {
            left_delta: None,
            strikeout: 1_500_000,
            walk: 500_000,
            home_run: 500_000,
        });
    }
    let strong = simulate_season(s.clone()).unwrap();
    assert!(strong.runs_scored < baseline.runs_scored);
    assert_eq!(simulate_season(s.clone()).unwrap().games, strong.games);
    s.opponents[0]
        .environment
        .as_mut()
        .unwrap()
        .staff
        .as_mut()
        .unwrap()
        .walk = 0;
    assert!(s.validate().is_err());
    s.opponents[0].environment.as_mut().unwrap().staff = Some(neutral);
    s.pitching_environment.mode = PitchingMode::LeagueAverage;
    assert!(s.validate().is_err());
}

#[test]
fn arms_follow_the_assigned_outfielder_and_replay() {
    let mut s = skilled();
    s.games = 162;
    let neutral = simulate_season(s.clone()).unwrap();
    let lf = s.config.defense.as_ref().unwrap().assignments[5]
        .batting_profile_id
        .clone();
    let i = s
        .user_team
        .lineup
        .iter()
        .position(|b| b.profile_id == lf)
        .unwrap();
    s.user_team.lineup[i].skills.as_mut().unwrap().outfield_arm =
        Some([[0; 9], [25000; 9], [25000; 9]]);
    assert_eq!(neutral.games, simulate_season(s.clone()).unwrap().games);
    for b in &mut s.user_team.lineup {
        b.skills.as_mut().unwrap().outfield_arm = Some([[25000; 9]; 3]);
    }
    let strong = simulate_season(s.clone()).unwrap();
    assert_ne!(strong.games, neutral.games);
    assert_eq!(strong, simulate_season(s.clone()).unwrap());
    s.user_team.lineup[i].skills.as_mut().unwrap().outfield_arm = Some([[25001; 9]; 3]);
    assert!(s.validate().is_err());
}

#[test]
fn double_play_ratings_follow_the_assigned_position() {
    let mut s = skilled();
    s.games = 162;
    let baseline = simulate_season(s.clone()).unwrap();
    for (slot, row) in [(2, 0), (4, 1)] {
        let mut season = s.clone();
        let profile = season.config.defense.as_ref().unwrap().assignments[slot]
            .batting_profile_id
            .clone();
        let i = season
            .user_team
            .lineup
            .iter()
            .position(|b| b.profile_id == profile)
            .unwrap();
        let mut matrix = [[0; 2]; 2];
        matrix[1 - row] = [80000; 2];
        season.user_team.lineup[i]
            .skills
            .as_mut()
            .unwrap()
            .double_play = Some(matrix);
        assert_eq!(
            baseline.games,
            simulate_season(season.clone()).unwrap().games
        );
        matrix[row] = [80000; 2];
        season.user_team.lineup[i]
            .skills
            .as_mut()
            .unwrap()
            .double_play = Some(matrix);
        let improved = simulate_season(season.clone()).unwrap();
        assert_ne!(baseline.games, improved.games);
        assert_eq!(improved, simulate_season(season.clone()).unwrap());
        matrix[row][1] = 80001;
        season.user_team.lineup[i]
            .skills
            .as_mut()
            .unwrap()
            .double_play = Some(matrix);
        assert!(season.validate().is_err());
    }
}

#[test]
fn platoon_effect_requires_both_opponent_mix_and_hitter_evidence() {
    let mut s = skilled();
    s.games = 162;
    s.pitching_environment.mode = PitchingMode::OpponentStaffV1;
    for club in &mut s.opponents {
        club.environment.as_mut().unwrap().staff = Some(Staff {
            left_delta: Some(300000),
            walk: 1000000,
            strikeout: 1000000,
            home_run: 1000000,
        });
    }
    let baseline = simulate_season(s.clone()).unwrap();
    for club in &mut s.opponents {
        for batter in &mut club.lineup {
            batter.skills.as_mut().unwrap().platoon_walk = Some(100000);
        }
    }
    assert_eq!(baseline.games, simulate_season(s.clone()).unwrap().games);
    for batter in &mut s.user_team.lineup {
        batter.skills.as_mut().unwrap().platoon_walk = Some(100000);
    }
    let adjusted = simulate_season(s.clone()).unwrap();
    assert!(adjusted.runs_scored > baseline.runs_scored);
    assert_eq!(adjusted, simulate_season(s.clone()).unwrap());
    s.user_team.lineup[0].skills.as_mut().unwrap().platoon_walk = Some(100001);
    assert!(s.validate().is_err());
    s.user_team.lineup[0].skills.as_mut().unwrap().platoon_walk = None;
    s.opponents[0]
        .environment
        .as_mut()
        .unwrap()
        .staff
        .as_mut()
        .unwrap()
        .left_delta = Some(-1000001);
    assert!(s.validate().is_err());
}
