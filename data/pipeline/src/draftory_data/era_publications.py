"""Prepare verified historical hitter inputs, without touching live data."""

import sys

from .normalize import Dataset
from .publication import export_publication
from .simulation import PreparationPolicy
from .source import DataError
from .valuation import ROOT

YEARS = [year for year in range(2023, 1999, -1) if year != 2016]


def main(years):
    if not years or not set(years) <= set(YEARS):
        raise DataError("Expected additional MLB years")
    dataset = Dataset.load(ROOT / "data/raw/lahman-2025")
    dataset.validate_relationships()
    for year in years:
        manifest = export_publication(
            dataset,
            year,
            PreparationPolicy("ordinary-out-proxy-v1"),
            ROOT / f"data/processed/d1-{year}",
            ROOT / "infra/d1/migrations",
        )
        print(year, manifest["datasetId"], flush=True)


if __name__ == "__main__":
    main([int(y) for y in sys.argv[1:]] or YEARS)
