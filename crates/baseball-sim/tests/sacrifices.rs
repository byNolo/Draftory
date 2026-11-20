use baseball_sim::*;
use serde_json::json;

fn input() -> SeasonInput {
    let mut i: SeasonInput =
        serde_json::from_str(include_str!("fixtures/season-modern-2024.json")).unwrap();
    i.schema_version = "1.3.0".into();
    i.game_schema_version = SACRIFICE_INPUT_VERSION.into();
    i.rules_version = SACRIFICE_RULES_VERSION.into();
    i.config.advancement_policy = AdvancementPolicy::RetrosheetSacrificeV1;
    i.config.contextual_model.as_mut().unwrap().model_version = SACRIFICE_MODEL_VERSION.into();
    for p in &mut i.profiles {
        // Synthetic mechanics control, not a replacement historical preparation.
        p.model_version = SACRIFICE_PREPARATION_VERSION.into();
        p.provenance.as_mut().unwrap().transformation_version =
            SACRIFICE_PREPARATION_VERSION.into();
    }
    i
}
fn choice(d: [u8; 4], sac: &str, timing: bool) -> RunnerTransition {
    let kinds = std::array::from_fn::<_, 4, _>(|i| {
        if d[i] != 0 {
            "none"
        } else if i == 0 {
            if sac == "fly" {
                "catch"
            } else {
                "batterBeforeFirst"
            }
        } else if d[i] == 0 {
            "tag"
        } else {
            "none"
        }
    });
    serde_json::from_value(json!({"weight":1000000,"destinations":d,"rbi":d.map(|v| v==4),"sacrifice":sac,"runnerPlay":{"outKinds":kinds,"outBases":std::array::from_fn::<_,4,_>(|i|if d[i]!=0 {0} else if i==0 {1} else {i+1}),"runsBeforeOuts":timing}})).unwrap()
}
fn game(outs: u8, mask: u8, t: RunnerTransition) -> Game {
    let mut i = input().game_input(0).unwrap();
    i.config
        .contextual_model
        .as_mut()
        .unwrap()
        .cells
        .iter_mut()
        .find(|c| c.event == ContextEvent::OtherContact && c.outs == outs && c.base_mask == mask)
        .unwrap()
        .choices = vec![t];
    Game::new(i).unwrap()
}
fn walk(g: &mut Game) {
    g.apply_event(PlateAppearance::Walk { intentional: false })
        .unwrap();
}
fn out(g: &mut Game) {
    g.apply_event(PlateAppearance::Strikeout).unwrap();
}

#[test]
fn fly_credit_scores_the_right_runner_with_one_pa_no_ab_and_rbi() {
    let mut g = game(0, 4, choice([0, 5, 5, 4], "fly", false));
    g.apply_event(PlateAppearance::Triple).unwrap();
    let runner = g.snapshot().bases[2].clone().unwrap();
    let record = g
        .apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    let b = g.box_score(Side::Away);
    assert_eq!(record.sacrifice, Some(Sacrifice::Fly));
    assert_eq!(record.scored_batter_ids, vec![runner.batter_id]);
    assert_eq!(b.totals.plate_appearances, 2);
    assert_eq!(b.totals.at_bats, 1);
    assert_eq!(
        (
            b.totals.sacrifice_flies,
            b.totals.runs,
            b.totals.runs_batted_in
        ),
        (1, 1, 1)
    );
    assert_eq!(b.batters[1].stats.at_bats, 0);
    assert_eq!(g.snapshot().next_batter[0], 2);
}

#[test]
fn ordinary_fly_out_does_not_receive_sacrifice_credit_or_score_a_runner() {
    let mut t = choice([0, 5, 5, 3], "fly", false);
    t.sacrifice = None;
    t.runner_play = None;
    let mut g = game(0, 4, t);
    g.apply_event(PlateAppearance::Triple).unwrap();
    g.apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    let b = g.box_score(Side::Away);
    assert_eq!((b.totals.plate_appearances, b.totals.at_bats), (2, 2));
    assert_eq!(
        (
            b.totals.sacrifice_flies,
            b.totals.runs,
            b.totals.runs_batted_in
        ),
        (0, 0, 0)
    );
    assert!(g.snapshot().bases[2].is_some());
}

#[test]
fn bunts_advance_multiple_identities_and_failed_attempts_remain_at_bats() {
    let mut g = game(0, 3, choice([0, 2, 3, 5], "bunt", false));
    walk(&mut g);
    walk(&mut g);
    let before = g.snapshot().bases.clone();
    g.apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    assert_eq!(g.snapshot().bases[1], before[0]);
    assert_eq!(g.snapshot().bases[2], before[1]);
    let b = g.box_score(Side::Away);
    assert_eq!(
        (
            b.totals.plate_appearances,
            b.totals.at_bats,
            b.totals.sacrifice_hits,
            b.outs_recorded
        ),
        (3, 0, 1, 1)
    );
    // An unsuccessful bunt/ordinary contact does not gain SH from advancing-out geometry.
    let mut t = choice([0, 2, 3, 5], "bunt", false);
    t.sacrifice = None;
    t.runner_play = None;
    let mut g = game(0, 3, t);
    walk(&mut g);
    walk(&mut g);
    g.apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    assert_eq!(g.box_score(Side::Away).totals.sacrifice_hits, 0);
    assert_eq!(g.box_score(Side::Away).totals.at_bats, 1);
}

#[test]
fn timing_third_out_after_a_catch_counts_run_but_never_gdp() {
    let mut g = game(1, 5, choice([0, 0, 5, 4], "fly", true));
    out(&mut g);
    g.apply_event(PlateAppearance::Triple).unwrap();
    walk(&mut g);
    let record = g
        .apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    assert_eq!(record.outs_on_play, 2);
    assert_eq!(g.snapshot().half, Half::Bottom);
    let b = g.box_score(Side::Away);
    assert_eq!(
        (
            b.totals.runs,
            b.totals.sacrifice_flies,
            b.totals.grounded_into_double_plays
        ),
        (1, 1, 0)
    );
    assert_eq!(
        b.totals.plate_appearances,
        b.outs_recorded + b.totals.runs + b.left_on_base
    );
}

#[test]
fn credited_safe_batter_sh_has_no_out_hit_ab_or_ordinary_choice_credit() {
    let mut g = game(0, 1, choice([1, 2, 5, 5], "bunt", false));
    walk(&mut g);
    let first = g.snapshot().bases[0].clone();
    g.apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    let b = g.box_score(Side::Away);
    assert_eq!(
        (
            b.totals.sacrifice_hits,
            b.totals.at_bats,
            b.totals.hits,
            b.totals.fielders_choices,
            b.outs_recorded
        ),
        (1, 0, 0, 0, 0)
    );
    assert_eq!(g.snapshot().bases[1], first);
    assert_eq!(g.snapshot().bases.iter().flatten().count(), 2);
    assert_eq!(g.snapshot().next_batter[0], 2);
}

#[test]
fn safe_batter_squeeze_walkoff_has_proven_zero_outs_and_credits_one_run_and_rbi() {
    let mut g = game(0, 4, choice([1, 5, 5, 4], "bunt", false));
    for _ in 0..51 {
        out(&mut g);
    }
    g.apply_event(PlateAppearance::Triple).unwrap();
    let before_ab = g.box_score(Side::Home).batters[7].stats.at_bats;
    let record = g
        .apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    assert_eq!(record.outs_on_play, 0);
    assert_eq!(g.snapshot().status, GameStatus::Final);
    let b = g.box_score(Side::Home);
    assert_eq!(
        (
            b.totals.sacrifice_hits,
            b.totals.runs,
            b.totals.runs_batted_in,
            b.left_on_base
        ),
        (1, 1, 1, 1)
    );
    assert_eq!(b.batters[7].stats.at_bats, before_ab);
    assert_eq!(
        b.totals.plate_appearances,
        b.outs_recorded + b.totals.runs + b.left_on_base
    );
}

#[test]
fn walkoff_fly_retains_catch_but_cancels_later_tag_out() {
    let mut g = game(1, 5, choice([0, 0, 5, 4], "fly", true));
    for _ in 0..51 {
        out(&mut g);
    }
    assert_eq!((g.snapshot().inning, g.snapshot().half), (9, Half::Bottom));
    out(&mut g);
    g.apply_event(PlateAppearance::Triple).unwrap();
    walk(&mut g);
    let record = g
        .apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    assert_eq!(record.outs_on_play, 1);
    assert_eq!(g.snapshot().status, GameStatus::Final);
    let b = g.box_score(Side::Home);
    assert_eq!(
        (
            b.totals.runs,
            b.totals.runs_batted_in,
            b.totals.sacrifice_flies,
            b.left_on_base
        ),
        (1, 1, 1, 1)
    );
    assert_eq!(
        b.totals.plate_appearances,
        b.outs_recorded + b.totals.runs + b.left_on_base
    );
}

#[test]
fn multi_runner_fly_advancement_and_walkoff_rbi_use_retained_scorers() {
    let mut g = game(0, 7, choice([0, 2, 3, 4], "fly", false));
    walk(&mut g);
    walk(&mut g);
    walk(&mut g);
    let before = g.snapshot().bases.clone();
    g.apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    assert_eq!(g.snapshot().bases[1], before[0]);
    assert_eq!(g.snapshot().bases[2], before[1]);
    assert_eq!(g.box_score(Side::Away).totals.runs_batted_in, 1);

    let mut g = game(0, 7, choice([0, 1, 4, 4], "fly", false));
    for _ in 0..51 {
        out(&mut g);
    }
    walk(&mut g);
    walk(&mut g);
    walk(&mut g);
    let before = g.snapshot().bases.clone();
    let record = g
        .apply_contextual_event(PlateAppearance::OtherContact, 0)
        .unwrap();
    assert_eq!(
        record.scored_batter_ids,
        vec![before[2].as_ref().unwrap().batter_id.clone()]
    );
    let b = g.box_score(Side::Home);
    assert_eq!(
        (
            b.totals.runs,
            b.totals.runs_batted_in,
            b.totals.sacrifice_flies,
            b.left_on_base
        ),
        (1, 1, 1, 2)
    );
    assert_eq!(
        b.totals.plate_appearances,
        b.outs_recorded + b.totals.runs + b.left_on_base
    );
}

#[test]
fn impossible_sacrifices_and_mixed_versions_are_rejected() {
    for (outs, mask, t) in [
        (2, 4, choice([0, 5, 5, 4], "fly", false)),
        (2, 1, choice([0, 2, 5, 5], "bunt", false)),
        (0, 0, choice([0, 5, 5, 5], "fly", false)),
        (0, 4, choice([0, 5, 5, 3], "fly", false)),
        (0, 4, choice([0, 5, 5, 4], "bunt", false)),
        (0, 1, choice([0, 1, 5, 5], "bunt", false)),
        (0, 5, choice([0, 0, 5, 4], "fly", true)),
    ] {
        let bases = std::array::from_fn(|i| {
            (mask & (1 << i) != 0).then(|| Runner {
                batter_id: format!("runner{i}"),
            })
        });
        assert!(
            resolve_transition(
                &bases,
                outs,
                Runner {
                    batter_id: "batter".into()
                },
                PlateAppearance::OtherContact,
                &t
            )
            .is_err()
        );
    }
    let mut old = input();
    old.game_schema_version = RUNNER_INPUT_VERSION.into();
    old.schema_version = "1.2.0".into();
    old.rules_version = RUNNER_RULES_VERSION.into();
    old.config.advancement_policy = AdvancementPolicy::RetrosheetRunnerOutsV1;
    assert!(old.validate().is_err());
    let mut bad = input();
    bad.profiles[0].model_version = "lahman-contact-adapter-v1".into();
    assert!(bad.validate().is_err());
    let defense: SeasonInput = serde_json::from_str(include_str!(
        "../../../data/fixtures/defense-season-2024-v1.json"
    ))
    .unwrap();
    let mut bad = input();
    bad.config.defense = defense.config.defense;
    assert!(bad.validate().is_err());
}

#[test]
fn verified_source_choices_reconcile_and_seasons_repeat_and_replay() {
    let input: SeasonInput = serde_json::from_slice(
        &std::fs::read("../../data/fixtures/sacrifice-season-2024-v1.json").unwrap(),
    )
    .unwrap();
    input.validate().unwrap();
    let model = input.config.contextual_model.as_ref().unwrap();
    for c in &model.cells {
        for t in &c.choices {
            let bases = std::array::from_fn(|i| {
                (c.base_mask & (1 << i) != 0).then(|| Runner {
                    batter_id: format!("r{i}"),
                })
            });
            let event = match c.event {
                ContextEvent::Single => PlateAppearance::Single,
                ContextEvent::Double => PlateAppearance::Double,
                ContextEvent::OtherContact => PlateAppearance::OtherContact,
            };
            resolve_transition(
                &bases,
                c.outs,
                Runner {
                    batter_id: "b".into(),
                },
                event,
                t,
            )
            .unwrap();
        }
    }
    let a = simulate_season(input.clone()).unwrap();
    assert_eq!(a, simulate_season(input.clone()).unwrap());
    assert!(a.team.totals.sacrifice_flies > 0);
    assert!(a.team.totals.sacrifice_hits > 0);
    assert_eq!(
        a.team.totals.plate_appearances,
        a.team.totals.at_bats
            + a.team.totals.walks
            + a.team.totals.hit_by_pitch
            + a.team.totals.sacrifice_hits
            + a.team.totals.sacrifice_flies
    );
    let mut detailed = input;
    detailed.detail = Detail::Events;
    let b = simulate_season(detailed.clone()).unwrap();
    assert_eq!(a.team, b.team);
    for (index, game) in b.games.iter().enumerate() {
        let mut replay = Game::new(detailed.game_input(index as u16).unwrap()).unwrap();
        for play in game.event_log.as_ref().unwrap() {
            let actual = if let Some(i) = play.transition_index {
                replay.apply_contextual_event(play.supplied_event, i)
            } else {
                replay.apply_event(play.supplied_event)
            }
            .unwrap();
            assert_eq!(&actual, play);
        }
        for side in [Side::Away, Side::Home] {
            let box_score = replay.box_score(side);
            assert_eq!(
                box_score.totals.plate_appearances,
                box_score.outs_recorded + box_score.totals.runs + box_score.left_on_base
            );
        }
    }
}
