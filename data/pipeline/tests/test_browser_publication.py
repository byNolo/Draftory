"""Browser assets preserve the existing publication; no raw releases required."""

import hashlib
import json
import shutil
import sqlite3
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

from draftory_data.browser_publication import export_browser
from draftory_data.source import canonical_bytes

ROOT = Path(__file__).resolve().parents[3]


def test_browser_export_preserves_stints_nulls_profiles_and_rejects_changed_sql(tmp_path):
    sql = (ROOT / "data/fixtures/d1-player-data.synthetic.sql").read_bytes()
    migrations = tmp_path / "infra/d1/migrations"
    migrations.mkdir(parents=True)
    shutil.copy(ROOT / "infra/d1/migrations/0001_mlb_player_data.sql", migrations)
    with sqlite3.connect(":memory:") as db:
        db.executescript((migrations / "0001_mlb_player_data.sql").read_text())
        db.executescript(sql.decode())
        dataset_id, source_id = db.execute("SELECT id,source_id FROM mlb_datasets").fetchone()
        players = [
            {"id": p, "profileId": f}
            for p, f in db.execute("SELECT player_id,profile_id FROM mlb_dataset_profiles")
        ]
        profiles = {
            p: json.loads(v) for p, v in db.execute("SELECT id,payload_json FROM mlb_profiles")
        }
    catalog = {
        "id": "synthetic-catalog",
        "datasetId": dataset_id,
        "sourceId": source_id,
        "sourceSqlSha256": hashlib.sha256(sql).hexdigest(),
        "players": players,
    }
    publications = tmp_path / "data/publications"
    publications.mkdir(parents=True)
    (publications / "mlb-draft-2000-v2.json").write_bytes(canonical_bytes(catalog))
    processed = tmp_path / "data/processed/d1-2000"
    processed.mkdir(parents=True)
    (processed / "import.sql").write_bytes(sql)
    manifest = export_browser(tmp_path, 2000)
    registry = Registry().with_resources(
        (
            f"https://draftory.example/contracts/{p.name}",
            Resource.from_contents(json.loads(p.read_bytes()), default_specification=DRAFT202012),
        )
        for p in (ROOT / "contracts").glob("*.schema.json")
    )
    contract = "https://draftory.example/contracts/browser-player-data.schema.json#/$defs/"
    Draft202012Validator({"$ref": contract + "manifest"}, registry=registry).validate(manifest)
    assert export_browser(tmp_path, 2000) == manifest
    assert manifest["dataset"]["id"] == dataset_id
    output = tmp_path / "apps/web/src/generated/browser-2000"
    for player_id, digest in manifest["players"].items():
        payload = (output / f"{digest}.json").read_bytes()
        assert hashlib.sha256(payload).hexdigest() == digest
        body = json.loads(payload)
        Draft202012Validator({"$ref": contract + "shard"}, registry=registry).validate(body)
        assert body["profile"] == profiles[body["player"]["profileId"]]
        assert body["player"]["id"] == player_id
        if player_id == "lahman:synthetic01":
            assert len(body["player"]["stints"]) == 2
            assert sum(s["counts"]["AB"] for s in body["player"]["stints"]) == 200
            assert any(p["games"] is None for p in body["player"]["positions"])
    (processed / "import.sql").write_bytes(sql + b"\n")
    with pytest.raises(ValueError, match="differs from pinned"):
        export_browser(tmp_path, 2000)
