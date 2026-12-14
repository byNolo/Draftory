//! Offline paired replacement runs. Each candidate bats in the reference DH slot.
use baseball_sim::*;
use serde::Deserialize;
use std::{collections::BTreeMap, fs, path::Path, sync::Arc};

#[derive(Deserialize)]
struct Bundle {
    profiles: BTreeMap<String, PreparedBatterProfile>,
    field: BTreeMap<String, BTreeMap<String, DefenseProfile>>,
    running: BTreeMap<String, RunningRates>,
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = Path::new("target/simulation-2");
    let year = std::env::args()
        .nth(1)
        .ok_or("Provide edition year")?
        .parse::<u16>()?;
    let data: Bundle =
        serde_json::from_slice(&fs::read(root.join(format!("bundle-{year}.json")))?)?;
    let mut values: BTreeMap<String, Vec<i64>> = BTreeMap::new();
    for n in 1..=8 {
        let base: SeasonInput = serde_json::from_slice(&fs::read(
            root.join(format!("running/{year}-first-{n}.json")),
        )?)?;
        let reference = simulate_season(base.clone())?.run_differential;
        for (id, profile) in &data.profiles {
            // Avoid duplicating an incumbent. Average over its other paired rosters.
            if base
                .user_team
                .lineup
                .iter()
                .any(|b| b.profile_id == profile.id)
            {
                continue;
            }
            let mut input = base.clone();
            let dh = &mut input.user_team.lineup[8];
            dh.profile_id = profile.id.clone();
            dh.id = format!("candidate:{id}");
            dh.running = Some(data.running[id].clone());
            if !input.profiles.iter().any(|p| p.id == profile.id) {
                input.profiles.push(profile.clone());
            }
            // At the most-played eligible position the incumbent becomes DH without moving in the order.
            if let Some(p) = data.field[id].values().max_by_key(|p| p.games.unwrap_or(0)) {
                let slot = FIELDING_POSITIONS
                    .iter()
                    .position(|pos| *pos == p.position)
                    .unwrap();
                Arc::make_mut(input.config.defense.as_mut().unwrap()).assignments[slot] = p.clone();
            }
            values
                .entry(id.clone())
                .or_default()
                .push(simulate_season(input)?.run_differential - reference);
        }
        println!("{year}: {n}/8");
    }
    assert_eq!(values.len(), data.profiles.len());
    fs::write(
        root.join(format!("values-{year}.json")),
        serde_json::to_vec(&values)?,
    )?;
    Ok(())
}
