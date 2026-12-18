//! Simulation 2.1. Only transfer probability between supported, legal alternatives.
use crate::{Bases, ContextEvent, Team, TransitionCell, WEIGHT_SCALE};
use serde::{Deserialize, Serialize};

pub const SKILL_INPUT_VERSION: &str = "1.8.0";
pub const SKILL_RULES_VERSION: &str = "opportunity-nine-inning-v1";

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Skills {
    pub advance: i32,
    pub range: [i32; 7],
    pub catcher: i32,
    /// Walk rate versus lefties minus righties, in millionths.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub platoon_walk: Option<i32>,
    /// 2B pivot and SS feed contributions with zero and one out, respectively.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub double_play: Option<[[i32; 2]; 2]>,
    /// LF, CF, RF. Within each position, three safe advances per out count.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outfield_arm: Option<[[i32; 9]; 3]>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Environment {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub staff: Option<Staff>,
    pub opponent_range: i32,
    pub pickoff_first: u32,
    pub pickoff_second: u32,
    pub steal_third: u32,
    pub caught_third: u32,
}

/// Season-relative odds in parts per million, against remaining outcomes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Staff {
    /// Staff left-handed PA share relative to the season mean.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left_delta: Option<i32>,
    pub strikeout: u32,
    pub walk: u32,
    pub home_run: u32,
}

impl Skills {
    pub(crate) fn valid(&self) -> bool {
        self.advance.unsigned_abs() <= 150_000
            && self
                .platoon_walk
                .is_none_or(|v| v.unsigned_abs() <= 100_000)
            && self.range.iter().all(|x| x.unsigned_abs() <= 10_000)
            && self.catcher.unsigned_abs() <= 100_000
            && self
                .double_play
                .as_ref()
                .is_none_or(|m| m.iter().flatten().all(|v| v.unsigned_abs() <= 80_000))
            && self
                .outfield_arm
                .as_ref()
                .is_none_or(|m| m.iter().flatten().all(|v| v.unsigned_abs() <= 25_000))
    }
}
impl Environment {
    pub(crate) fn valid(&self) -> bool {
        self.staff.is_none_or(|s| {
            s.left_delta.is_none_or(|v| v.unsigned_abs() <= 1_000_000)
                && [s.strikeout, s.walk, s.home_run]
                    .iter()
                    .all(|v| (500_000..=1_500_000).contains(v))
        }) && self.opponent_range.unsigned_abs() <= 25_000
            && self.pickoff_first <= 10_000
            && self.pickoff_second <= 10_000
            && self.steal_third <= 30_000
            && self.caught_third <= 10_000
    }
}

fn pair(cell: &TransitionCell, base: usize, hit: u8, delta: i32) -> Option<(usize, usize, i32)> {
    let hold = hit + base as u8;
    if hold > 3 || delta == 0 {
        return None;
    }
    let index = |dest| {
        cell.choices
            .iter()
            .position(|t| t.destinations[0] == hit && t.destinations[base] == dest)
    };
    let (a, b) = (index(hold)?, index(hold + 1)?);
    let (slow, fast) = (cell.choices[a].weight, cell.choices[b].weight);
    let shift = (i64::from(delta) * i64::from(slow + fast) / i64::from(WEIGHT_SCALE)) as i32;
    Some((a, b, shift.clamp(-(fast as i32), slow as i32)))
}

pub(crate) fn advancement(
    cell: &TransitionCell,
    bases: &Bases,
    team: &Team,
    defense: Option<&Assigned>,
    ticket: u32,
) -> Option<usize> {
    if cell.event == ContextEvent::OtherContact {
        return turn(cell, &defense?.turns, ticket);
    }
    let base = match cell.base_mask {
        1 => 1,
        2 => 2,
        _ => return None,
    };
    let hit = match cell.event {
        ContextEvent::Single => 1,
        ContextEvent::Double => 2,
        _ => return None,
    };
    let id = &bases[base - 1].as_ref()?.batter_id;
    let delta = team
        .lineup
        .iter()
        .find(|b| &b.id == id)?
        .skills
        .as_ref()?
        .advance;
    let scenario = match (base, hit) {
        (1, 1) => 0,
        (1, 2) => 1,
        (2, 1) => 2,
        _ => return None,
    };
    let hold = defense.map_or(0, |d| d.arms[usize::from(cell.outs) * 3 + scenario]);
    let (a, b, shift) = pair(cell, base, hit, delta - hold)?;
    let mut sum = 0;
    cell.choices.iter().enumerate().position(|(i, c)| {
        sum += c.weight as i32
            + if i == a {
                -shift
            } else if i == b {
                shift
            } else {
                0
            };
        (ticket as i32) < sum
    })
}

use crate::{ContactReach, ContextualModel, GameInput, PlateAppearance, SplitMix64};

/// Transfer only tickets inside the original force or GDP interval. All
/// other outcomes keep their exact ticket, even if the pair is nonadjacent.
fn turn(cell: &TransitionCell, rates: &[i32; 2], ticket: u32) -> Option<usize> {
    if cell.base_mask != 1 || cell.event != ContextEvent::OtherContact {
        return None;
    }
    let delta = *rates.get(usize::from(cell.outs))?;
    if delta == 0 {
        return None;
    }
    let mut force = None;
    let mut double = None;
    let mut start = 0;
    for (i, c) in cell.choices.iter().enumerate() {
        if c.sacrifice.is_none() && c.runner_play.is_none() {
            match (c.destinations, c.reach) {
                ([1, 0, 5, 5], Some(ContactReach::FieldersChoice)) => {
                    force = Some((i, start, c.weight))
                }
                ([0, 0, 5, 5], None) => double = Some((i, start, c.weight)),
                _ => {}
            }
        }
        start += c.weight;
    }
    let (from, to) = if delta > 0 {
        (force?, double?)
    } else {
        (double?, force?)
    };
    let moved = (u64::from(from.2 + to.2) * u64::from(delta.unsigned_abs())
        / u64::from(WEIGHT_SCALE)) as u32;
    (ticket >= from.1 && ticket < from.1 + moved.min(from.2)).then_some(to.0)
}

#[derive(Default)]
pub(crate) struct Assigned {
    pub range: i32,
    pub catcher: i32,
    arms: [i32; 9],
    turns: [i32; 2],
}

/// Contributions are already weighted by the zone's share of eligible contact.
/// Assign by profile identity, never by batting slot.
pub(crate) fn assigned(input: &GameInput) -> Assigned {
    let d = input.config.defense.as_ref().expect("validated defense");
    let team = if input.teams.away.id == d.team_id {
        &input.teams.away
    } else {
        &input.teams.home
    };
    let mut range = 0;
    let mut catcher = 0;
    let mut arms = [0; 9];
    let mut turns = [0; 2];
    for (slot, p) in d.assignments.iter().enumerate() {
        let skills = team
            .lineup
            .iter()
            .find(|b| b.profile_id == p.batting_profile_id)
            .and_then(|b| b.skills.as_ref())
            .expect("validated fielder");
        if slot == 0 {
            catcher = skills.catcher;
        } else {
            range += skills.range[slot - 1];
            if let (Some(m), 2 | 4) = (skills.double_play, slot) {
                for (total, v) in turns.iter_mut().zip(m[slot / 2 - 1]) {
                    *total += v;
                }
            }
            if let Some(matrix) = &skills.outfield_arm {
                if let Some(index) = slot.checked_sub(5) {
                    for (rate, value) in arms.iter_mut().zip(matrix[index]) {
                        *rate += value;
                    }
                }
            }
        }
    }
    Assigned {
        range,
        catcher,
        arms,
        turns,
    }
}

/// Only clean singles and ordinary outs with nobody on can trade places.
/// Keep errors, extra-base hits, and runners thrown out stretching hits intact.
pub(crate) fn convert(
    model: &ContextualModel,
    cell: &TransitionCell,
    index: usize,
    shift: i32,
    weights: (u32, u32),
    rng: &mut SplitMix64,
) -> Option<(PlateAppearance, usize)> {
    if shift == 0 || cell.base_mask != 0 {
        return None;
    }
    let (from, to, kind, event, source) = match (cell.event, shift > 0) {
        (ContextEvent::Single, true) => (
            1,
            0,
            ContextEvent::OtherContact,
            PlateAppearance::OtherContact,
            weights.0,
        ),
        (ContextEvent::OtherContact, false) => (
            0,
            1,
            ContextEvent::Single,
            PlateAppearance::Single,
            weights.1,
        ),
        _ => return None,
    };
    let c = &cell.choices[index];
    if c.destinations[0] != from || c.reach.is_some() || source == 0 {
        return None;
    }
    let target = model
        .cell(kind, cell.outs, 0)
        .choices
        .iter()
        .position(|x| x.destinations[0] == to && x.reach.is_none() && x.weight > 0)?;
    (u64::from(rng.ticket()) * u64::from(source)
        < u64::from(shift.unsigned_abs()) * u64::from(weights.0 + weights.1))
    .then_some((event, target))
}

#[cfg(test)]
mod turn_tests {
    use super::*;
    #[test]
    fn only_the_legal_force_pair_moves_with_one_runner() {
        let outcome = |destinations, reach, weight| crate::RunnerTransition {
            destinations,
            weight,
            reach,
            rbi: [false; 4],
            sacrifice: None,
            runner_play: None,
        };
        let mut cell = TransitionCell {
            event: ContextEvent::OtherContact,
            outs: 0,
            base_mask: 1,
            observations: 100,
            fallback: false,
            choices: vec![
                outcome([0, 0, 5, 5], None, 200_000),
                outcome([0, 1, 5, 5], None, 500_000),
                outcome([1, 0, 5, 5], Some(ContactReach::FieldersChoice), 300_000),
            ],
        };
        let rates = [20_000, -20_000];
        assert_eq!(turn(&cell, &rates, 700_000), Some(0));
        assert_eq!(turn(&cell, &rates, 709_999), Some(0));
        assert_eq!(turn(&cell, &rates, 710_000), None);
        assert_eq!(turn(&cell, &rates, 699_999), None);
        assert_eq!(turn(&cell, &[0; 2], 700_000), None);
        cell.outs = 1;
        assert_eq!(turn(&cell, &rates, 0), Some(2));
        cell.outs = 2;
        assert_eq!(turn(&cell, &rates, 0), None);
        cell.outs = 0;
        cell.base_mask = 3;
        assert_eq!(turn(&cell, &rates, 700_000), None);
        cell.base_mask = 1;
        cell.choices[2].reach = Some(ContactReach::Error);
        assert_eq!(turn(&cell, &rates, 700_000), None);
    }
}
