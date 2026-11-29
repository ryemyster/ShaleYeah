"""Full role evidence bundles retain byte bounds distinct from individual inputs."""

import json

import pytest

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.qualification import _read_owned_json


def test_many_case_bundle_can_exceed_single_input_limit_but_not_explicit_bundle_bound(tmp_path):
    file = tmp_path / "bundle.json"
    value = {"caseEvidence": "a" * 8_388_608}
    file.write_text(json.dumps(value))
    file.chmod(0o600)
    with pytest.raises(EvaluationError, match="operator_file_denied"):
        _read_owned_json(file)
    assert _read_owned_json(file, maximum=16_777_216) == value
    file.write_bytes(b" " * 16_777_217)
    with pytest.raises(EvaluationError, match="operator_file_denied"):
        _read_owned_json(file, maximum=16_777_216)


@pytest.mark.parametrize("maximum", [0, -1, True, 16_777_217, "16777216"])
def test_invalid_or_unbounded_reader_configuration_is_rejected_before_open(tmp_path, maximum):
    with pytest.raises(EvaluationError, match="operator_file_denied"):
        _read_owned_json(tmp_path / "missing", maximum=maximum)
