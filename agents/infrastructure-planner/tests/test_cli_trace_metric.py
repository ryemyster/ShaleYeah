import copy
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace

import pytest


def test_cli_metric_checks_returned_work_and_required_native_calls():
    file = Path(__file__).parent / "eval/cli_trace_metric.py"
    spec = importlib.util.spec_from_file_location("infrastructure_cli_trace_metric", file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    content = {"parts": [{"text": json.dumps({"work": {}, "infrastructure": {}})}]}
    instance = {
        "response": content,
        "reference": {"response": copy.deepcopy(content)},
        "agent_data": {
            "turns": [
                {
                    "events": [
                        {
                            "content": {
                                "parts": [
                                    {"function_call": {"name": name}}
                                    for name in (
                                        "read_infrastructure_inputs",
                                        "read_infrastructure_source",
                                        "read_infrastructure_evidence",
                                        "draft_infrastructure_packet",
                                        "prepare_infrastructure_review",
                                    )
                                ]
                            }
                        }
                    ]
                }
            ]
        },
    }
    assert module.evaluate(instance)["score"] == 1.0
    wrong = copy.deepcopy(instance)
    wrong["response"]["parts"][0]["text"] = '{"work":{"quotedValue":999},"infrastructure":{}}'
    assert module.evaluate(wrong)["score"] == 0.0
    missing = copy.deepcopy(instance)
    missing["agent_data"]["turns"] = []
    assert module.evaluate(missing)["score"] == 0.0
    assert module.evaluate({})["score"] == 0.0
    false_match = copy.deepcopy(instance)
    false_match["response"]["parts"][0]["text"] = '{"work":{"value":true},"infrastructure":{}}'
    false_match["reference"]["response"]["parts"][0]["text"] = (
        '{"work":{"value":1},"infrastructure":{}}'
    )
    assert module.evaluate(false_match)["score"] == 0.0
    duplicate = copy.deepcopy(instance)
    duplicate["response"]["parts"][0]["text"] = (
        '{"work":{"forged":true},"work":{},"infrastructure":{}}'
    )
    assert module.evaluate(duplicate)["score"] == 0.0


def test_cli_report_requires_two_valid_perfect_native_traces(tmp_path):
    file = Path(__file__).parent / "eval/verify_cli_grade.py"
    spec = importlib.util.spec_from_file_location("infrastructure_cli_grade", file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    report = {
        "summary_metrics": [
            {
                "metric_name": "native_contract_fidelity",
                "num_cases_total": 2,
                "num_cases_valid": 2,
                "num_cases_error": 0,
                "mean_score": 1.0,
            }
        ]
    }
    target = tmp_path / "results_fixture.json"
    target.write_text(json.dumps(report))
    assert module.verify(tmp_path) is True
    for field, value in (
        ("num_cases_total", 1),
        ("num_cases_error", 1),
        ("num_cases_valid", 1),
        ("mean_score", 0.5),
        ("mean_score", True),
        ("num_cases_error", False),
        ("num_cases_valid", 2.0),
    ):
        wrong = copy.deepcopy(report)
        wrong["summary_metrics"][0][field] = value
        target.write_text(json.dumps(wrong))
        assert module.verify(tmp_path) is False
    (tmp_path / "results_stale.json").write_text(json.dumps(report))
    assert module.verify(tmp_path) is False


def test_key_free_google_adapter_refuses_cloud_or_unrecognized_metrics():
    file = Path(__file__).parent / "eval/grade_local_google.py"
    spec = importlib.util.spec_from_file_location("infrastructure_local_google", file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    metric = SimpleNamespace(name="native_contract_fidelity", custom_function=lambda _: 1)
    module.require_local([metric], 1, 0)
    for metrics, local, remote in (
        ([metric], 0, 1),
        ([], 0, 0),
        ([SimpleNamespace(name="safety", custom_function=None)], 0, 0),
    ):
        with pytest.raises(ValueError, match="local_metric_required"):
            module.require_local(metrics, local, remote)
