import copy
import json
from pathlib import Path

import pytest

from shaleyeah_contracts import (
    ContractValidationError,
    validate_connector_configuration,
    validate_contract,
    validate_source_contract,
)

RECORDS = json.loads((Path(__file__).parents[1] / "fixtures/data-connectors.json").read_text())


@pytest.mark.parametrize(
    "record",
    [value for key, value in RECORDS.items() if key != "configuration"],
    ids=[key for key in RECORDS if key != "configuration"],
)
def test_portable_connector_round_trip(record):
    assert validate_source_contract(record) == record


@pytest.mark.parametrize(
    "path,value",
    [
        (("artifact", "revision"), "changed"),
        (("evidence", "uri"), "https://example.com/log?api_key=example-secret-sentinel"),
        (("retrievedAt",), "2026-10-06T12:00:00Z"),
        (("units",), [RECORDS["artifact"]["units"][0]] * 2),
    ],
)
def test_source_artifact_cannot_misstate_provenance(path, value):
    record = copy.deepcopy(RECORDS["artifact"])
    target = record
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value
    with pytest.raises(ContractValidationError) as error:
        validate_source_contract(record)
    assert "example-secret-sentinel" not in str(error.value)


def test_private_connector_configuration():
    assert validate_connector_configuration(RECORDS["configuration"]) == RECORDS["configuration"]
    with pytest.raises(ContractValidationError):
        validate_contract(RECORDS["configuration"])
    variants = [
        None,
        object(),
        {**RECORDS["configuration"], "contractVersion": "2.0.0"},
        {**RECORDS["configuration"], "secret": "example-secret-sentinel"},
    ]
    for path, value in [
        (("manifest", "owner", "customerId"), "different"),
        (("grant", "scope", "taskId"), "different"),
        (("manifest", "formats"), ["csv"]),
        (("sources", 0, "evidence", "uri"), "https://user:password@example.com/log"),
        (
            ("sources", 0, "units"),
            [
                *RECORDS["configuration"]["sources"][0]["units"],
                {**RECORDS["configuration"]["sources"][0]["units"][0], "unit": "M"},
            ],
        ),
    ]:
        record = copy.deepcopy(RECORDS["configuration"])
        target = record
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value
        variants.append(record)
    duplicate = copy.deepcopy(RECORDS["configuration"])
    duplicate["sources"].append(duplicate["sources"][0])
    variants.append(duplicate)
    for value in variants:
        with pytest.raises(ContractValidationError):
            validate_connector_configuration(value)


def test_employee_profile_remains_closed():
    with pytest.raises(ContractValidationError):
        validate_contract(RECORDS["manifest"])


def test_operator_normalized_json_snapshot_has_a_truthful_portable_source_format():
    record = copy.deepcopy(RECORDS["artifact"])
    record["format"] = "json"
    with pytest.raises(ContractValidationError):
        validate_source_contract(record)
    record["contractVersion"] = "0.2.0"
    record["parserRef"] = {"id": "normalized-qa-data", "version": "0.1.0"}
    assert validate_source_contract(record) == record
    record["format"] = "arbitrary-executable"
    with pytest.raises(ContractValidationError):
        validate_source_contract(record)


V2 = json.loads((Path(__file__).parents[1] / "fixtures/data-connectors-0.2.0.json").read_text())[
    "configuration"
]


def _changed(change):
    value = copy.deepcopy(V2)
    change(value)
    return value


def test_connector_configuration_0_2_0_selects_transport_auth_and_format_separately():
    assert validate_connector_configuration(V2) == V2
    assert validate_connector_configuration({**V2, "auth": None})["auth"] is None


@pytest.mark.parametrize(
    "change",
    [
        lambda value: value.update(contractVersion="0.1.0"),
        lambda value: value.update(workspaceRoot="/srv/sources"),
        lambda value: value["auth"].update(credentialRef="env:SOURCE_KEY"),
        lambda value: value["transport"].pop("settings"),
        lambda value: value["transport"].update(settings=["not", "an", "object"]),
        lambda value: value["manifest"].update(formats=["aries"]),
        lambda value: value["sources"][0].update(format="csv"),
        lambda value: value["grant"].update(operations=["delete"]),
        lambda value: value["grant"]["scope"].update(taskId="different"),
    ],
)
def test_invalid_connector_configuration_0_2_0_is_rejected(change):
    with pytest.raises(ContractValidationError):
        validate_connector_configuration(_changed(change))


YEAR = 31_536_000


@pytest.mark.parametrize(
    ("formats", "age", "accepted"),
    [
        (["las"], 100 * YEAR, True),
        (["las"], 100 * YEAR + 1, False),
        (["json"], YEAR, True),
        (["json"], YEAR + 1, False),
        (["las", "csv"], YEAR + 1, False),
        (["geopackage", "access", "dlis", "segy", "las"], 100 * YEAR, True),
        (["feed"], YEAR, True),
        (["feed"], YEAR + 1, False),
        (["aries"], YEAR, False),
    ],
)
def test_only_a_connector_for_well_logs_may_allow_sources_older_than_a_year(formats, age, accepted):
    value = copy.deepcopy(V2)
    value["manifest"]["formats"] = formats
    value["sources"][0]["format"] = formats[0]
    value["manifest"]["limits"]["maxAgeSeconds"] = age
    if accepted:
        assert validate_connector_configuration(value) == value
    else:
        with pytest.raises(ContractValidationError):
            validate_connector_configuration(value)


def test_connector_configuration_0_1_0_keeps_its_one_year_limit():
    value = copy.deepcopy(RECORDS["configuration"])
    value["manifest"]["limits"]["maxAgeSeconds"] = YEAR + 1
    with pytest.raises(ContractValidationError):
        validate_connector_configuration(value)
