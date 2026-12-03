"""Research output uses the shared actual-response parser, without caller substitution."""

import json
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.employee_output import parse_employee_response

OBSERVED = json.loads(
    (Path(__file__).parents[1] / "fixtures/research/observed-packet.json").read_text()
)
VALUE = {key: OBSERVED[key] for key in ("work", "research")}


def response(text):
    return {"role": "model", "parts": [{"text": text}]}


def test_actual_research_json_and_explicit_deferral_are_supported():
    assert parse_employee_response(response(json.dumps(VALUE)), "research") == VALUE
    assert parse_employee_response(
        response('{"deferred":"Current source access is required"}'), "research"
    ) == {"deferred": "Current source access is required"}


@pytest.mark.parametrize(
    "text",
    [
        '{"work":{},"research":{},"research":{}}',
        '{"work":{},"research":{},"approved":true}',
        '{"work":{},"research":{"price":NaN}}',
        "[]",
        '{"work":{},"research":{"quote":"\\ud83d"}}',
        '{"work":{},"research":{"quote":"\\udee2"}}',
        "```json\n{}\n```",
        '{"deferred":""}',
        '{"work":{},"research":true}',
    ],
    ids=["duplicate", "extra", "nan", "array", "high-surrogate", "low-surrogate", "fence", "empty-deferral", "boolean"],
)
def test_ambiguous_or_noncanonical_research_output_is_rejected(text):
    assert parse_employee_response(response(json.dumps(VALUE)), "research") == VALUE
    with pytest.raises(EvaluationError, match="invalid_employee_output"):
        parse_employee_response(response(text), "research")
