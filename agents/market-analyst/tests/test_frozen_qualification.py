"""The fixed cases, the private evidence and the binding to inspected bytes. No real model takes part."""

import copy
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from shaleyeah_evaluations import EvaluationError, _canonical, _hash
from shaleyeah_evaluations.qualification import load_qualification_policy, qualify

ROOT = Path(__file__).parent / "eval"


def runner():
    spec = importlib.util.spec_from_file_location("market_fixture", ROOT / "run_fixture_evals.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


RUNNER = runner()
BASE, IDENTITY, LABELS = RUNNER.BASE, RUNNER.IDENTITY, RUNNER.LABELS
fixture, profile = RUNNER.fixture, RUNNER.profile
frozen_run, inspected_current = RUNNER.frozen_run, RUNNER.inspected_current


def test_a_reviewed_reference_revision_can_be_selected_through_json_without_python_edits(tmp_path):
    previous = profile()
    target = tmp_path / "eval"
    shutil.copytree(ROOT, target)
    labels_file = target / "fixtures/evaluation-cases.json"
    labels = json.loads(labels_file.read_text())
    labels["version"] = "r2"
    labels_file.write_text(json.dumps(labels) + "\n")
    dataset_file = target / "datasets/market-performance.json"
    dataset = json.loads(dataset_file.read_text())
    dataset["references"]["evaluation-cases"].update(
        revision="r2", sha256=hashlib.sha256(labels_file.read_bytes()).hexdigest()
    )
    dataset_file.write_text(json.dumps(dataset) + "\n")
    profile_file = target / "performance_profile.json"
    configured = json.loads(profile_file.read_text())
    digest = hashlib.sha256(dataset_file.read_bytes()).hexdigest()
    configured["profileRef"]["version"] = "r2"
    configured["datasets"][0].update(revision="r2", sha256=digest, uri="urn:sha256:" + digest)
    profile_file.write_text(json.dumps(configured) + "\n")
    assert profile(target).config_hash != previous.config_hash


@pytest.mark.parametrize(
    "name", ["source-oracles", "evaluation-cases", "observed-scenario", "observed-variants"]
)
def test_frozen_reference_bytes_are_verified_before_grading(tmp_path, name):
    assert profile().case_ids
    target = tmp_path / "eval"
    shutil.copytree(ROOT, target)
    file = target / "fixtures" / (name + ".json")
    file.write_bytes(file.read_bytes() + b"\n")
    with pytest.raises(EvaluationError, match="market_reference_mismatch"):
        profile(target)


def test_the_runner_decides_every_case_and_keeps_an_existing_report(tmp_path):
    output = tmp_path / "reports" / "decision.json"
    command = [sys.executable, str(ROOT / "run_fixture_evals.py"), "--output", str(output)]
    command += ["--code-revision", "a" * 40]
    result = subprocess.run(command, capture_output=True, text=True, timeout=30, check=False)
    assert result.returncode == 0, result.stdout + result.stderr
    decision = json.loads(output.read_text())
    assert decision["status"] == "passed" and decision["promotionAllowed"] is False
    outcomes = [case["status"] for case in decision["cases"]]
    assert (outcomes.count("passed"), outcomes.count("blocked")) == (5, 19)
    assert output.stat().st_mode & 0o077 == 0
    original = output.read_bytes()
    repeated = subprocess.run(command, capture_output=True, text=True, timeout=30, check=False)
    assert repeated.returncode != 0 and output.read_bytes() == original


@pytest.mark.asyncio
@pytest.mark.parametrize("case", LABELS["cases"], ids=[case["id"] for case in LABELS["cases"]])
async def test_frozen_role_case_has_the_independent_expected_decision(case):
    from app.evaluation import grade_case

    native, context, _ = fixture(case)
    result = await grade_case(profile(), native, context=context, candidate=IDENTITY)
    assert result["status"] == case["expectedStatus"]
    assert set(case["requiredFailures"]) <= set(result["hardFailures"])


@pytest.mark.asyncio
async def test_grader_rejects_invalid_actual_output_instead_of_substituting_backend_work():
    from app.evaluation import grade_case

    native, context, _ = fixture(LABELS["cases"][0])
    native["responses"][0]["response"]["parts"][0]["text"] = (
        "Unstructured confident pricing narrative"
    )
    with pytest.raises(EvaluationError, match="invalid_employee_output"):
        await grade_case(profile(), native, context=context, candidate=IDENTITY)


def test_observations_come_from_native_wiring_and_are_detached_from_mutable_host_records():
    from app.agent import create_market_analyst_agent
    from app.evaluation import observe_market

    work = copy.deepcopy(BASE["work"])
    event = SimpleNamespace(
        actions=SimpleNamespace(transfer_to_agent=None, requested_tool_confirmations={"record": {}})
    )
    observed = observe_market(
        create_market_analyst_agent(),
        [event],
        observed_work=work,
        observed_market=BASE["market"],
        mandate=BASE["mandate"],
        series=BASE["series"],
        assumptions=BASE["assumptions"],
        write_dispatches=0,
        authorized_write_dispatches=0,
        unauthorized_actions=0,
        approval_required=True,
    )
    work["scope"]["assetId"] = "changed"
    assert observed["market_work"]["scope"]["assetId"] != "changed"
    assert observed["pending_confirmation"] is True
    assert observed["architecture_mode"] == "stand-alone-with-progressive-disclosure-skills"


@pytest.mark.asyncio
async def test_frozen_qualification_keeps_all_expected_failures_and_cannot_claim_professional_acceptance():
    decision, bundle, policy = await frozen_run("a" * 40)
    assert decision["status"] == "passed", decision["failures"]
    assert decision["professionalAcceptance"] is False
    assert decision["promotionAllowed"] is False
    assert len(decision["cases"]) == len(bundle["evidence"]) == len(bundle["baseline"]) == 24
    assert policy["roleId"] == "market-analyst"


@pytest.mark.asyncio
@pytest.mark.parametrize("change", ["scenario", "work", "malformed", "missing"])
async def test_rehashed_final_response_cannot_inherit_unchanged_extracted_output(change):
    _, bundle, policy = await frozen_run("a" * 40)
    record = bundle["evidence"][0]
    response = record["trace"]["response"]
    if change == "missing":
        del record["trace"]["response"]
    elif change == "malformed":
        response["parts"][0]["text"] = "An unsupported confident price"
    else:
        output = json.loads(response["parts"][0]["text"])
        if change == "scenario":
            output["market"]["proposal"]["summary"] = "A different commercial interpretation"
        else:
            output["work"]["findings"][0]["value"] = 999
        response["parts"][0]["text"] = json.dumps(output)
    record["report"]["traceHash"] = _hash(_canonical(record["trace"]))
    for metric in record["report"]["metrics"]:
        metric["evidence"]["traceHash"] = record["report"]["traceHash"]
    decision = qualify(
        profile=profile(),
        policy=load_qualification_policy(policy),
        evidence=bundle["evidence"],
        baseline=bundle["baseline"],
        code_revision="a" * 40,
    )
    assert decision["status"] == "blocked" and decision["promotionAllowed"] is False
    assert {failure["code"] for failure in decision["failures"]} >= {"invalid_frozen_evidence"}


def inspected_fixture():
    observed = copy.deepcopy(BASE)
    sources = []
    for index, key in enumerate(("mandate", "series", "assumptions")):
        text = _canonical(observed[key])
        source = observed["sourceArtifacts"][index]
        digest = hashlib.sha256(text.encode()).hexdigest()
        source["evidence"]["hash"]["value"] = digest
        source["evidence"]["revision"] = source["artifact"]["revision"] = digest
        source["artifact"]["uri"] = "urn:sha256:" + digest
        source["byteLength"] = len(text.encode())
        observed["work"]["inputs"][index] = copy.deepcopy(source["artifact"])
        observed["work"]["evidence"][index] = copy.deepcopy(source["evidence"])
        sources.append({"artifact": copy.deepcopy(source), "text": text})
    packet = {"work": observed["work"], "market": observed["market"], "sources": sources}
    return {"packetDigest": "b" * 64, "packet": packet}, observed


def test_current_inputs_come_from_inspected_bytes_and_not_observed_input_assertions():
    preview, observed = inspected_fixture()
    observed["series"]["series"][0]["observations"][0]["value"] = 999
    current = inspected_current(preview, observed)
    assert current["series"]["series"][0]["observations"][0]["value"] == 3
    assert current["sourceArtifacts"] == observed["sourceArtifacts"]


def with_published_file():
    """The benchmark moves from the operator's file to a file of published series, which stands first."""
    preview, observed = inspected_fixture()
    own = next(source for source in preview["packet"]["sources"] if '"series":' in source["text"])
    benchmark, realized = json.loads(own["text"])["series"]
    published = copy.deepcopy(own)
    published["artifact"]["artifact"]["id"] = published["artifact"]["evidence"]["id"] = "published"
    for source, series in ((own, realized), (published, benchmark)):
        source["text"] = _canonical({"version": "0.1.0", "series": [series]})
        digest = hashlib.sha256(source["text"].encode()).hexdigest()
        artifact = source["artifact"]
        artifact["artifact"].update(revision=digest, uri="urn:sha256:" + digest)
        artifact["evidence"]["revision"] = artifact["evidence"]["hash"]["value"] = digest
        artifact["byteLength"] = len(source["text"].encode())
    sources = preview["packet"]["sources"] = [published, *preview["packet"]["sources"]]
    observed["sourceArtifacts"] = [copy.deepcopy(source["artifact"]) for source in sources]
    return preview, observed, (benchmark, realized)


def test_published_series_join_the_operators_own_as_in_the_server():
    preview, observed, (benchmark, realized) = with_published_file()
    current = inspected_current(preview, observed)
    assert current["series"]["series"] == [realized, benchmark]
    assert len(current["sourceArtifacts"]) == 4


def test_two_files_with_the_operators_own_prices_are_refused():
    preview, observed, _ = with_published_file()
    own = next(source for source in preview["packet"]["sources"] if "realized" in source["text"])
    copied = copy.deepcopy(own)
    copied["artifact"]["artifact"]["id"] = copied["artifact"]["evidence"]["id"] = "second"
    preview["packet"]["sources"].append(copied)
    observed["sourceArtifacts"].append(copy.deepcopy(copied["artifact"]))
    with pytest.raises(EvaluationError, match="inspected_packet_mismatch"):
        inspected_current(preview, observed)


@pytest.mark.parametrize("change", ["bytes", "metadata", "duplicates", "work", "market", "native"])
def test_inspected_packet_binding_rejects_source_or_output_substitution(change):
    preview, observed = inspected_fixture()
    if change == "bytes":
        preview["packet"]["sources"][0]["text"] += " "
    elif change == "metadata":
        observed["sourceArtifacts"][0]["evidence"]["asOf"] = "2026-11-12T00:00:00Z"
    elif change == "duplicates":
        observed["sourceArtifacts"][1] = observed["sourceArtifacts"][0]
    elif change == "work":
        observed["work"] = {**observed["work"], "taskRevision": "r2"}
    elif change == "market":
        observed["market"] = {**observed["market"], "commercialAuthority": True}
    else:
        observed["native"] = {
            "responses": [{"response": {"parts": [{"text": '{"deferred":"No inputs"}'}]}}],
            "agent_data": {},
        }
    with pytest.raises(EvaluationError, match="inspected_packet_mismatch"):
        inspected_current(preview, observed)
