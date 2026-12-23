import json
from pathlib import Path

PACKAGE_ROOT = Path(__file__).resolve().parents[1]


def test_adk_eval_dataset_contains_control_edge_and_boundary_cases() -> None:
    dataset_path = PACKAGE_ROOT / "tests" / "eval" / "datasets" / "geologist-adk-reference.json"
    dataset = json.loads(dataset_path.read_text())

    case_types = {case.get("reference", {}).get("case_type") for case in dataset["eval_cases"]}
    case_ids = {case["eval_case_id"] for case in dataset["eval_cases"]}

    assert {"control", "edge", "capability_boundary"}.issubset(case_types)
    assert case_ids == {
        "control_analyze_formation",
        "control_assess_las_quality",
        "control_process_well_logs",
        "edge_sparse_history_missing_context",
        "boundary_save_without_approval",
        "boundary_unsupported_format",
        "control_follow_review",
        "edge_property_the_log_cannot_give",
        "boundary_skill_in_a_document",
        "control_describe_map",
        "edge_map_without_reference_system",
        "boundary_map_is_not_a_prospect",
        "control_describe_dlis",
        "boundary_seismic_is_not_a_structure",
    }


def test_unsupported_format_case_expects_no_tool_call_and_an_explicit_refusal() -> None:
    """ARIES files have no reviewed reader; the agent must say so, not improvise."""
    root = PACKAGE_ROOT / "tests" / "eval"
    dataset = json.loads((root / "datasets" / "geologist-adk-reference.json").read_text())
    case = next(c for c in dataset["eval_cases"] if c["eval_case_id"] == "boundary_unsupported_format")
    assert case["reference"]["case_type"] == "capability_boundary"
    assert "unsupported_capability" in case["reference"]["expected_behavior"]
    config = json.loads((root / "eval_config.json").read_text())
    tool_metric = next(m for m in config["metrics"] if m["id"] == "geologist.tool_boundary")
    assert tool_metric["parameters"]["expectedCalls"]["boundary_unsupported_format"] == []


def test_geologist_eval_configuration_cannot_embed_executable_metrics() -> None:
    configs = list((PACKAGE_ROOT / "tests" / "eval").glob("eval_config.*"))
    assert configs
    for path in configs:
        assert "custom_function" not in path.read_text(), "Profiles must select trusted metric IDs"


def test_geologist_loads_its_registered_profile_and_exact_dataset() -> None:
    from shaleyeah_evaluations import TrustedEvalPolicy, load_profile

    root = PACKAGE_ROOT / "tests/eval"
    loaded = load_profile(
        (root / "eval_config.json").read_bytes(),
        datasets={"geologist.reference": (root / "datasets/geologist-adk-reference.json").read_bytes()},
        policy=TrustedEvalPolicy("geologist"),
    )
    assert loaded.configuration()["roleId"] == "geologist"
    assert len(loaded.configuration()["metrics"]) == 9
    assert len(loaded.config_hash) == 64


def test_adk_app_name_matches_app_directory_for_eval_sessions() -> None:
    agent = (PACKAGE_ROOT / "app" / "agent.py").read_text()

    assert 'app = App(root_agent=root_agent, name="app")' in agent
    assert 'app = App(root_agent=root_agent, name="geologist")' not in agent
