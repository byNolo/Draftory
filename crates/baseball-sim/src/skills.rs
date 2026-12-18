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
    pub strikeout: u32,
    pub walk: u32,
    pub home_run: u32,
}

impl Skills {
    pub(crate) fn valid(&self) -> bool {
        self.advance.unsigned_abs() <= 150_000
            && self.range.iter().all(|x| x.unsigned_abs() <= 10_000)
            && self.catcher.unsigned_abs() <= 100_000
            && self
                .outfield_arm
                .as_ref()
                .is_none_or(|m| m.iter().flatten().all(|v| v.unsigned_abs() <= 25_000))
    }
}
impl Environment {
    pub(crate) fn valid(&self) -> bool {
        self.staff.is_none_or(|s| {
            [s.strikeout, s.walk, s.home_run]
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
    arms: Option<&[i32; 9]>,
    ticket: u32,
) -> Option<usize> {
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
    let hold = arms.map_or(0, |rates| rates[usize::from(cell.outs) * 3 + scenario]);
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

use crate::{ContextualModel, GameInput, PlateAppearance, SplitMix64};

/// Contributions are already weighted by the zone's share of eligible contact.
/// Assign by profile identity, never by batting slot.
pub(crate) fn assigned(input: &GameInput) -> (i32, i32, [i32; 9]) {
    let d = input.config.defense.as_ref().expect("validated defense");
    let team = if input.teams.away.id == d.team_id {
        &input.teams.away
    } else {
        &input.teams.home
    };
    let mut range = 0;
    let mut catcher = 0;
    let mut arms = [0; 9];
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
            if let Some(matrix) = &skills.outfield_arm {
                if let Some(index) = slot.checked_sub(5) {
                    for (rate, value) in arms.iter_mut().zip(matrix[index]) {
                        *rate += value;
                    }
                }
            }
        }
    }
    (range, catcher, arms)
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
