"""Production records from the service, kept privately and scored (#834)."""

import copy
import json

import pytest
from memory_fixture import private, when
from service_fixture import JANE, service

from shaleyeah_employee.context import ContextError
from shaleyeah_employee.scorecards import ScorecardStore, gate_work, main

CUSTOMER = "operator-demo"
POLICY = {
    "version": "0.1.0", "kind": "scorecard-policy", "id": "policy.scorecard", "revision": "r1",
    "windowDays": 30, "minDecisions": 5, "maxUnattributedShare": 0, "judgeShare": 0,
    "limits": {"approvalRate": {"bound": 0.8, "mayWorsenBy": None}},
}


async def turns(root, texts, **options):
    """Run real turns, and read what the service recorded about them."""
    employee, _, _ = service(root, **options)
    for text in texts:
        started = await employee.send(JANE, "task.reporter", text)
        await employee.wait(JANE, "task.reporter", started["turnId"], 20)
    await employee.close()
    return [json.loads(line) for line in (root / "service/runs.jsonl").read_text().splitlines()]


def outcomes(runs, status="approved"):
    """What the review system exports about work that these runs produced."""
    return {
        "version": "0.1.0", "kind": "review-outcomes", "scope": runs[0]["scope"],
        "reviews": [{
            "reviewId": f"review.{index}", "state": "completed", "expiresAt": when(hours=1), "requestedAt": when(minutes=-2),
            "workRef": {"id": f"work.{index}", "revision": "r1"}, "contextRef": run["contextRefs"][-1],
            "decision": {"status": status, "approver": "person", "decidedAt": when(minutes=-1), "measurements": {"humanReviewSeconds": 60}},
        } for index, run in enumerate(runs)],
    }


@pytest.fixture
def store(tmp_path):
    opened = ScorecardStore(tmp_path / "scores", CUSTOMER)
    yield opened
    opened.close()


@pytest.mark.asyncio
async def test_the_service_records_what_each_turn_used_and_no_text(tmp_path):
    runs = await turns(tmp_path, ["a private question", "check the log"])
    assert [run["status"] for run in runs] == ["completed", "completed"]
    assert runs[0]["mode"] == "conversational" and runs[0]["model"]["provider"] == "gemini"
    assert len(runs[0]["contextRefs"]) == 1 and len(runs[1]["contextRefs"]) == 2, "One per model call"
    assert "private" not in json.dumps(runs) and "read_log" not in json.dumps(runs)


@pytest.mark.asyncio
async def test_a_failing_run_record_never_blocks_an_answer(tmp_path):
    employee, _, _ = service(tmp_path)
    (tmp_path / "service/runs.jsonl").unlink()
    started = await employee.send(JANE, "task.reporter", "hello")
    assert (await employee.wait(JANE, "task.reporter", started["turnId"], 20))["status"] == "completed"
    await employee.close()


@pytest.mark.asyncio
async def test_reviewed_work_is_credited_to_the_version_that_made_it(tmp_path, store):
    runs = await turns(tmp_path, ["hello"] * 5)
    assert store.record(outcomes=outcomes(runs), runs=runs) == {"runs": 5, "reviews": 5, "reports": 0, "defects": 0}
    assert store.record(outcomes=outcomes(runs) | {"reviews": []}, runs=runs)["runs"] == 5, "Twice is once"
    policy = private(tmp_path, "policy.json", POLICY)
    assert main(["--store", str(tmp_path / "scores"), "--customer", CUSTOMER, "gate", "--employee", "reporter",
                 "--policy", policy]) == 0


@pytest.mark.asyncio
async def test_a_decision_never_changes_and_outlives_the_erased_packet(tmp_path, store):
    runs = await turns(tmp_path, ["hello"])
    waiting = outcomes(runs)
    waiting["reviews"][0].update(state="awaiting-review", decision=None)
    store.record(outcomes=waiting, runs=runs)
    decided = outcomes(runs)
    decided["reviews"][0]["requestedAt"] = waiting["reviews"][0]["requestedAt"]
    store.record(outcomes=decided)
    erased = copy.deepcopy(decided)
    erased["reviews"][0].update(state="expired", requestedAt=None, workRef=None, contextRef=None)
    store.record(outcomes=erased)
    [kept] = store.records()["reviews"]
    assert kept["state"] == "expired" and kept["workRef"]["id"] == "work.0" and kept["decision"]["status"] == "approved"

    forged = copy.deepcopy(decided)
    forged["reviews"][0]["decision"]["status"] = "rejected"
    with pytest.raises(ContextError, match="revision_mismatch"):
        store.record(outcomes=forged)
    changed = {**runs[0], "model": {**runs[0]["model"], "id": "another-model"}}
    with pytest.raises(ContextError, match="revision_mismatch"):
        store.record(runs=[{**runs[0], "id": "turn.new"}, changed])
    assert len(store.records()["runs"]) == 1, "All or nothing"


@pytest.mark.asyncio
async def test_a_policy_approval_can_be_taken_back_or_replaced_by_a_person(tmp_path, store):
    runs = await turns(tmp_path, ["hello"])
    by_policy = outcomes(runs)
    by_policy["reviews"][0]["decision"]["approver"] = "policy"
    withdrawn = copy.deepcopy(by_policy)
    withdrawn["reviews"][0].update(state="awaiting-review", decision=None)
    person = copy.deepcopy(by_policy)
    person["reviews"][0]["decision"].update(approver="person", status="rejected")
    for export in (by_policy, withdrawn, by_policy, person):
        store.record(outcomes=export, runs=runs)
        assert store.records()["reviews"][0]["decision"] == export["reviews"][0]["decision"]
    with pytest.raises(ContextError, match="revision_mismatch"):
        store.record(outcomes=by_policy)


@pytest.mark.asyncio
async def test_the_gate_answers_for_the_version_that_made_one_work(tmp_path, store):
    runs = await turns(tmp_path, ["hello"] * 6)
    store.record(outcomes=outcomes(runs[:5]), runs=runs[:5])
    context = runs[5]["contextRefs"][0]
    ref = (context["id"], context["revision"])
    assert gate_work(store, runs, ref, POLICY)["status"] == "passed", "The newest run may not be stored yet"
    assert gate_work(store, [], ref, POLICY)["reasons"] == [{"code": "unknown_version"}]
    changed = {**runs[5], "model": {**runs[5]["model"], "id": "another-model"}}
    assert gate_work(store, [changed], ref, POLICY)["status"] == "insufficient_evidence"


@pytest.mark.asyncio
async def test_another_customer_is_refused(tmp_path, store):
    runs = await turns(tmp_path, ["hello"])
    foreign = copy.deepcopy(runs)
    foreign[0]["scope"]["customerId"] = "someone-else"
    for records in ({"runs": foreign}, {"outcomes": outcomes(foreign)}):
        with pytest.raises(ContextError, match="scope_mismatch"):
            store.record(**records)


@pytest.mark.asyncio
async def test_the_owner_works_from_the_command_line(tmp_path, capsys):
    runs = await turns(tmp_path, ["hello"] * 5)
    base = ["--store", str(tmp_path / "scores"), "--customer", CUSTOMER]
    policy = ["--policy", private(tmp_path, "policy.json", POLICY)]
    reviews = private(tmp_path, "reviews.json", outcomes(runs, "rejected"))

    def run(*arguments):
        code = main([*base, *arguments])
        output = capsys.readouterr()
        return code, json.loads(output.out) if output.out else None, output.err

    assert run("record", "--reviews", reviews, "--runs", str(tmp_path / "service/runs.jsonl"))[1]["reviews"] == 5
    code, [card], _ = run("show", *policy)
    assert code == 0 and card["approvalRate"] == 0 and card["model"].startswith("gemini/")
    code, [alert], _ = run("alerts", *policy)
    assert code == 2 and alert["reasons"][0]["code"] == "outside_limit"
    code, [result], _ = run("gate", "--employee", "reporter", *policy)
    assert result["status"] == "regressed"
    fault = ["defect", "--work", "work.0", "--revision", "r1", "--reported-by", "person.jane"]
    assert run(*fault)[0] == 1, "Only approved work can have an escaped defect"
    run("record", "--reviews", private(tmp_path, "more.json", {
        **outcomes(runs), "reviews": [{**item, "reviewId": item["reviewId"] + ".b"} for item in outcomes(runs)["reviews"]]}))
    assert run(*fault)[1]["id"] == "defect.000001"
    assert run("show", "--policy", str(tmp_path / "missing.json"))[0] == 1
