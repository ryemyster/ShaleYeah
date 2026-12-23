"""The same autonomy cases as the TypeScript binding."""

import copy
import json
from functools import reduce
from pathlib import Path

import pytest

from shaleyeah_contracts.autonomy import (
    AutonomyValidationError,
    validate_autonomy_settings,
    validate_autonomy_stop,
)

CASES = json.loads((Path(__file__).parents[1] / "fixtures/autonomy.json").read_text())
VALIDATE = {"settings": validate_autonomy_settings, "stop": validate_autonomy_stop}


def test_an_owners_policies_and_stop_switch_are_accepted_as_written():
    assert validate_autonomy_settings(CASES["settings"])["policies"][0]["mode"] == "auto_approve"
    assert validate_autonomy_stop(CASES["stop"])["stopAll"] is False
    for validate, other in ((validate_autonomy_settings, "stop"), (validate_autonomy_stop, "settings")):
        with pytest.raises(AutonomyValidationError):
            validate(CASES[other])


def test_two_policies_cannot_share_an_id():
    twice = copy.deepcopy(CASES["settings"])
    twice["policies"] *= 2
    with pytest.raises(AutonomyValidationError):
        validate_autonomy_settings(twice)


@pytest.mark.parametrize("case", CASES["invalid"], ids=lambda case: case["name"])
def test_a_loose_record_is_refused(case):
    changed = copy.deepcopy(CASES[case["record"]])
    parent = reduce(lambda item, key: item[key], case["path"][:-1], changed)
    if "value" in case:
        parent[case["path"][-1]] = case["value"]
    else:
        del parent[case["path"][-1]]
    with pytest.raises(AutonomyValidationError):
        VALIDATE[case["record"]](changed)
