import asyncio
import copy
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).parent / "eval"


def runner():
    spec = importlib.util.spec_from_file_location("reporter_fixture", ROOT / "run_fixture_evals.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_every_labeled_control_counts_and_none_is_a_professional_acceptance():
    decision = asyncio.run(runner().frozen_run())
    assert decision["status"] == "passed", decision["failures"]
    assert len(decision["cases"]) == 9
    assert decision["professionalAcceptance"] is decision["promotionAllowed"] is False


def test_a_correct_draft_of_the_server_cannot_stand_in_for_a_wrong_answer():
    module = runner()
    wrong = copy.deepcopy(module.observed()["current"])
    wrong["native"] = {
        "responses": [{"response": {"parts": [{"text": '{"deferred":"missing inputs"}'}]}}]
    }
    decision = asyncio.run(module.frozen_run(current=wrong))
    assert decision["status"] == "blocked"
    assert {failure["caseId"] for failure in decision["failures"]} == {"control_source_faithful"}


def test_the_observations_come_from_the_service_and_show_what_the_labels_say():
    observed = runner().observed()
    assert {name: item["work"]["status"] for name, item in observed.items()} == {
        "current": "ready_for_review",
        "conflict": "blocked",
        "unknown-value": "ready_for_review",
        "shared-work": "ready_for_review",
    }
    [conflict] = observed["conflict"]["publication"]["openPoints"]["conflicts"]
    assert [item["value"] for item in conflict["stated"]] == [0, 14], "both values stay"
    [unknown] = observed["unknown-value"]["publication"]["openPoints"]["unknown"]
    assert unknown["reason"] == "The curve is absent"
    [shared] = observed["shared-work"]["publication"]["sources"]
    assert shared["employeeId"] == "reservoir-engineer"
    assert json.dumps(observed).count('"publicationAllowed": true') == 0
