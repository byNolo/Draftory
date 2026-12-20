//! Offline paired replacement runs. Each candidate bats in the reference DH slot.
use baseball_sim::*;
use serde::Deserialize;
use std::{collections::BTreeMap, fs, path::Path, sync::Arc};

#[derive(Deserialize)]
struct Bundle {
    profiles: BTreeMap<String, PreparedBatterProfile>,
    field: BTreeMap<String, BTreeMap<String, DefenseProfile>>,
    running: BTreeMap<String, RunningRates>,
    #[serde(default)]
    skills: BTreeMap<String, Skills>,
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = Path::new("target/simulation-2");
    let year = std::env::args()
        .nth(1)
        .ok_or("Provide edition year")?
        .parse::<u16>()?;
    let mode = std::env::args().nth(2);
    if !matches!(
        mode.as_deref(),
        None | Some("--phase2" | "--valuation25" | "--valuation25-repeat" | "--valuation25-batch")
    ) {
        return Err("Unknown valuation mode".into());
    }
    let repeat = mode.as_deref() == Some("--valuation25-repeat");
    let batch = if mode.as_deref() == Some("--valuation25-batch") {
        let index = std::env::args()
            .nth(3)
            .ok_or("Provide batch index starting at 2")?
            .parse::<u32>()?;
        if index < 2 {
            return Err("Use the original replay modes for batches 0 and 1".into());
        }
        Some(index)
    } else {
        None
    };
    let current = batch.is_some() || repeat || mode.as_deref() == Some("--valuation25");
    let paired = current || mode.as_deref() == Some("--phase2");
    let name = if current {
        format!("matchups/sim2-{year}.json")
    } else if paired {
        format!("skills/sim2-{year}.json")
    } else {
        format!("bundle-{year}.json")
    };
    let data: Bundle = serde_json::from_slice(&fs::read(root.join(name))?)?;
    let mut audit = BTreeMap::<String, Vec<(String, String, i64)>>::new();
    let dir = if current {
        "paired25"
    } else if paired {
        "paired"
    } else {
        "running"
    };
    let strategies: &[&str] = if paired {
        &["first", "cheapest", "ops"]
    } else {
        &["first"]
    };
    let mut values: BTreeMap<String, Vec<i64>> = BTreeMap::new();
    for strategy in strategies {
        for n in 1..=8 {
            let mut base: SeasonInput = serde_json::from_slice(&fs::read(
                root.join(format!("{dir}/{year}-{strategy}-{n}.json")),
            )?)?;
            if current {
                let offset = u64::from(batch.unwrap_or(u32::from(repeat))) * 1000;
                base.seed = base
                    .seed
                    .parse::<u64>()?
                    .checked_add(offset)
                    .ok_or("Seed overflow")?
                    .to_string();
            }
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
                if paired {
                    dh.skills = Some(data.skills[id].clone());
                }
                dh.id = format!("candidate:{id}");
                dh.running = Some(data.running[id].clone());
                if !input.profiles.iter().any(|p| p.id == profile.id) {
                    input.profiles.push(profile.clone());
                }
                // Cycle through eligible positions, starting with the most played. Keep the batting slot fixed.
                let mut positions: Vec<_> = data.field[id].values().collect();
                positions.sort_by_key(|p| std::cmp::Reverse(p.games.unwrap_or(0)));
                let slot_index = values.get(id).map_or(0, Vec::len) % positions.len().max(1);
                let position = if paired {
                    positions.get(slot_index).copied()
                } else {
                    data.field[id].values().max_by_key(|p| p.games.unwrap_or(0))
                };
                if let Some(p) = position {
                    let slot = FIELDING_POSITIONS
                        .iter()
                        .position(|pos| *pos == p.position)
                        .unwrap();
                    Arc::make_mut(input.config.defense.as_mut().unwrap()).assignments[slot] =
                        p.clone();
                }
                let diff = simulate_season(input)?.run_differential - reference;
                values.entry(id.clone()).or_default().push(diff);
                if paired {
                    audit.entry(id.clone()).or_default().push((
                        format!("{strategy}-{n}"),
                        position.map_or("DH", |p| &p.position).to_string(),
                        diff,
                    ));
                }
            }
            println!("{year} {strategy}: {n}/8");
        }
    }
    assert_eq!(values.len(), data.profiles.len());
    if paired {
        assert!(values.values().all(|v| v.len() >= 16));
        fs::write(
            root.join(format!(
                "valuation{}-{year}.json",
                if let Some(index) = batch {
                    format!("25-batch-{index}")
                } else if repeat {
                    "25-repeat".to_owned()
                } else if current {
                    "25".to_owned()
                } else {
                    "21".to_owned()
                }
            )),
            serde_json::to_vec(&audit)?,
        )?;
        return Ok(());
    }
    fs::write(
        root.join(format!("values-{year}.json")),
        serde_json::to_vec(&values)?,
    )?;
    Ok(())
}
