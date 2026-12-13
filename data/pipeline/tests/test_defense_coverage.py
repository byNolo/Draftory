import pytest

from draftory_data.defense_coverage import check_pairs, verify_weights
from draftory_data.source import DataError


def pair():
    ordinary = {"destinations": [0, 5, 5, 5], "rbi": [False] * 4, "weight": 990000}
    error = {"destinations": [1, 5, 5, 5], "reach": "error", "rbi": [False] * 4, "weight": 10000}
    return {
        "cells": [{"event": "otherContact", "outs": 0, "baseMask": 0, "choices": [ordinary, error]}]
    }


def test_pairs_require_supported_ordinary_and_error_choices():
    observations = {(0, 0, 1, 6): 47, (0, 0, 1, 3): 22}
    model = pair()
    assert check_pairs(model, observations) == {"SS": 47, "1B": 22}
    choices = model["cells"][0]["choices"]
    choices.append(choices[0])
    with pytest.raises(DataError, match="Ambiguous"):
        check_pairs(model, observations)


@pytest.mark.parametrize(
    "change", [{"weight": 0}, {"sacrifice": "fly"}, {"runnerPlay": {"runsBeforeOuts": True}}]
)
@pytest.mark.parametrize("index", [0, 1])
def test_reject_unsupported_transfers(index, change):
    model = pair()
    model["cells"][0]["choices"][index].update(change)
    with pytest.raises(DataError, match="Unsupported"):
        check_pairs(model, {(0, 0, 1, 6): 1})


def test_error_budget_combines_positions_and_reserves_ordinary_out():
    model = pair()
    model["cells"][0]["observations"] = 1000
    parts = {(0, 0, 1, 6): 6, (0, 0, 1, 3): 4}
    ratios = {"SS": 1200000, "1B": 1000000}
    assert verify_weights(model, parts, ratios.keys(), ratios) == 1
    with pytest.raises(DataError, match="exceeds"):
        verify_weights(model, {**parts, (0, 0, 1, 3): 5}, ratios.keys(), ratios)
    with pytest.raises(DataError, match="exhausts"):
        verify_weights(model, parts, ratios.keys(), {**ratios, "SS": 166000000})
