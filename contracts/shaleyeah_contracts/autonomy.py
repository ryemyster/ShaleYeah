"""The owner's autonomy policies and stop switch, checked like the TypeScript binding does.

These functions say whether a record is well formed. They never decide whether an action may
run: only the backend that runs it does (ADR 0005).
"""

import json
from importlib.resources import files

from jsonschema import Draft202012Validator, FormatChecker

_SCHEMA = json.loads(files(__package__).joinpath("schemas/autonomy-0.1.0.schema.json").read_text())
Draft202012Validator.check_schema(_SCHEMA)


def _validator(name):
    schema = {"$defs": _SCHEMA["$defs"], "$ref": f"#/$defs/{name}"}
    return Draft202012Validator(schema, format_checker=FormatChecker(formats=["date-time"]))


_SETTINGS, _STOP = _validator("AutonomySettings"), _validator("AutonomyStop")


class AutonomyValidationError(ValueError):
    def __init__(self):
        super().__init__("Autonomy record rejected")


def validate_autonomy_settings(value):
    if not _SETTINGS.is_valid(value) or len({policy["id"] for policy in value["policies"]}) != len(value["policies"]):
        raise AutonomyValidationError
    return value


def validate_autonomy_stop(value):
    if not _STOP.is_valid(value):
        raise AutonomyValidationError
    return value
