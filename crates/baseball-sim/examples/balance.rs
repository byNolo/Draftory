//! Read one season per roster from stdin and replay ten consecutive seeds.
use baseball_sim::{SeasonInput, simulate_season};
use std::io::{self, BufRead};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let audit = std::env::args().nth(1).as_deref() == Some("--audit");
    for line in io::stdin().lock().lines() {
        let mut input: SeasonInput = serde_json::from_str(&line?)?;
        let start = input.seed.parse::<u64>()?;
        let mut wins = Vec::new();
        let mut runs = Vec::new();
        for i in 0..10 {
            input.seed = (start + i).to_string();
            let result = simulate_season(input.clone())?;
            assert_eq!(result.wins + result.losses, 162);
            wins.push(result.wins);
            runs.push((result.wins, result.runs_scored, result.runs_allowed));
        }
        if audit {
            println!("{}", serde_json::to_string(&runs)?);
        } else {
            println!("{}", serde_json::to_string(&wins)?);
        }
    }
    Ok(())
}
