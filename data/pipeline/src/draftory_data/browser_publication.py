"""Export immutable, lazy browser assets from an existing verified publication.

No fitting or acquisition: the SQL digest must match the pinned draft catalog.
SQLite is in-memory only; source facts, nulls and prepared profiles are preserved.
"""

import argparse
import hashlib
import json
import sqlite3
from pathlib import Path

from .publication import validate_prepared
from .source import canonical_bytes


def export_browser(root: Path, year: int) -> dict:
    assets = root / ("apps/web/src/generated" if year == 2016 else "data/publications")
    catalog = json.loads((assets / f"mlb-draft-{year}-v2.json").read_bytes())
    sql = (root / f"data/processed/d1-{year}/import.sql").read_bytes()
    if hashlib.sha256(sql).hexdigest() != catalog["sourceSqlSha256"]:
        raise ValueError("Publication SQL differs from pinned draft catalog")
    output = root / f"apps/web/src/generated/browser-{year}"
    output.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(":memory:") as db:
        db.row_factory = sqlite3.Row
        db.executescript((root / "infra/d1/migrations/0001_mlb_player_data.sql").read_text())
        db.executescript(sql.decode())
        row = db.execute(
            "SELECT metadata_json FROM mlb_datasets WHERE id=?", (catalog["datasetId"],)
        ).fetchone()
        dataset = json.loads(row[0])
        dataset["id"] = catalog["datasetId"]
        dataset["contextId"] = dataset.pop("context")["id"]
        entries = {}
        for expected in catalog["players"]:
            row = db.execute(
                "SELECT p.*, f.payload_json FROM mlb_players p "
                "JOIN mlb_profiles f ON f.source_id=p.source_id AND f.player_id=p.id "
                "WHERE p.id=? AND f.id=?",
                (expected["id"], expected["profileId"]),
            ).fetchone()
            profile = json.loads(row["payload_json"])
            validate_prepared(profile)
            stints = []
            for stint in db.execute(
                "SELECT b.stint, b.team_id AS teamId, b.league_id AS leagueId, "
                "t.name AS teamName, b.source_row AS sourceRow, b.counts_json "
                "FROM mlb_batting_stints b JOIN mlb_team_seasons t "
                "ON t.source_id=b.source_id AND t.year=b.year "
                "AND t.team_id=b.team_id AND t.league_id=b.league_id "
                "WHERE b.source_id=? AND b.player_id=? AND b.year=? "
                "ORDER BY b.stint,b.team_id,b.league_id",
                (catalog["sourceId"], expected["id"], year),
            ):
                item = dict(stint)
                item["counts"] = json.loads(item.pop("counts_json"))
                stints.append(item)
            player = {
                "id": row["id"],
                "displayName": row["display_name"],
                "profileId": profile["id"],
                "year": year,
                "metadata": json.loads(row["metadata_json"]),
                "stints": stints,
                "positions": [
                    dict(p)
                    for p in db.execute(
                        "SELECT team_id AS teamId, league_id AS leagueId, position, "
                        "games, source_row AS sourceRow FROM mlb_position_appearances "
                        "WHERE source_id=? AND player_id=? AND year=? "
                        "ORDER BY team_id,league_id,position",
                        (catalog["sourceId"], expected["id"], year),
                    )
                ],
            }
            body = {"schemaVersion": "1.0.0", "player": player, "profile": profile}
            digest = hashlib.sha256(canonical_bytes(body)).hexdigest()
            (output / f"{digest}.json").write_bytes(canonical_bytes(body))
            entries[player["id"]] = digest
        manifest = {
            "schemaVersion": "1.0.0",
            "catalogId": catalog["id"],
            "sourceSqlSha256": catalog["sourceSqlSha256"],
            "dataset": dataset,
            "players": entries,
        }
        (output / "manifest.json").write_bytes(canonical_bytes(manifest))
        return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--year", type=int, choices=[2016, 2024, 2025], required=True)
    args = parser.parse_args()
    result = export_browser(args.root, args.year)
    print(f"Exported {len(result['players'])} verified {args.year} browser profiles")
