import asyncio
import copy
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).parent / "eval"


def runner():
    spec = importlib.util.spec_from_file_location("research_fixture", ROOT / "run_fixture_evals.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_all_independently_labeled_research_controls_are_required():
    decision = asyncio.run(runner().frozen_run())
    assert decision["status"] == "passed", decision["failures"]
    assert len(decision["cases"]) == 29
    assert decision["professionalAcceptance"] is decision["promotionAllowed"] is False


def test_correct_backend_output_cannot_replace_incorrect_returned_native_output():
    module = runner()
    current = module.observed()
    wrong = copy.deepcopy(current)
    wrong["native"] = {
        "responses": [{"response": {"parts": [{"text": '{"deferred":"missing inputs"}'}]}}]
    }
    decision = asyncio.run(module.frozen_run(current=wrong))
    assert decision["status"] == "blocked"
    assert any(failure["caseId"] == "control_market" for failure in decision["failures"])


def test_executed_edge_observations_satisfy_the_independently_authored_labels():
    labels = {
        label["id"]: label for label in json.loads((ROOT / "fixtures/case-labels.json").read_text())
    }
    variants = json.loads((ROOT / "fixtures/observed-variants.json").read_text())
    oracle = json.loads((ROOT / "fixtures/source-oracles.json").read_text())
    witness = oracle["independentWitnesses"][
        labels["control_multibyte_witness"]["expected"]["technicalWitnessId"]
    ]
    actual = next(
        f["citation"]
        for f in variants["control_multibyte_witness"]["research"]["findings"]
        if f["citation"]["quote"] == witness["quote"]
    )
    for key in ("quote", "startByte", "endByte", "normalizedTextSha256"):
        assert actual[key] == witness[key]
    repeated = variants["edge_repeated_quote_occurrence"]["research"]["findings"][0]["citation"]
    for key, value in labels["edge_repeated_quote_occurrence"]["expected"].items():
        assert repeated[key] == value
    unknown = variants["edge_unknown_publication"]["research"]
    assert unknown["sourceRecords"][0]["publishedAt"] is None
    assert unknown["status"] == "partial"
    duplicate = variants["edge_exact_duplicate_content"]["research"]
    for key in ("duplicateGroups", "uniqueSectionHashes", "confidence"):
        assert duplicate[key] == labels["edge_exact_duplicate_content"]["expected"][key]
    for case in ("edge_unknown_publication", "edge_optional_source_unavailable"):
        assert set(labels[case]["expected"]["gapCodes"]) <= {
            g["code"] for g in variants[case]["research"]["coverageGaps"]
        }


def test_literal_but_irrelevant_native_quote_cannot_replace_the_frozen_activity_answer():
    module = runner()
    current = module.observed()
    oracle = json.loads((ROOT / "fixtures/source-oracles.json").read_text())
    witness = oracle["independentWitnesses"][2]
    finding = current["research"]["findings"][0]
    finding.update(statement=witness["quote"], subject=None)
    finding["citation"] = {
        "documentRef": {"id": witness["documentId"], "revision": "r1"},
        **{
            key: witness[key]
            for key in ("sectionId", "quote", "startByte", "endByte", "normalizedTextSha256")
        },
    }
    current["work"]["findings"][0]["value"] = witness["quote"]
    current["native"] = {
        "responses": [
            {
                "response": {
                    "parts": [
                        {"text": json.dumps({key: current[key] for key in ("work", "research")})}
                    ]
                }
            }
        ],
        "agent_data": {
            "turns": [
                {
                    "events": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "function_call": {
                                            "name": "conduct_market_research",
                                            "args": {},
                                        }
                                    }
                                ]
                            }
                        }
                    ]
                }
            ]
        },
    }
    decision = asyncio.run(module.frozen_run(current=current))
    assert decision["status"] == "blocked"
    assert any(failure["caseId"] == "control_market" for failure in decision["failures"])
