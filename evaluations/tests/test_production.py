"""Scorecards of real, reviewed work (#834).

Control: two model versions with enough decisions can be compared.
Edge: too little, unmatched or unscored evidence never passes.
Boundary: activity that nobody reviewed never counts as good work.
"""

import copy
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.production import (
    alerts,
    compare_versions,
    gate,
    judge_sampled,
    scorecards,
    validate_record,
)

NOW = datetime(2026, 12, 20, tzinfo=UTC)
SCOPE = {"customerId": "operator", "assetId": "asset.north", "employeeId": "economist"}
REPORT = json.loads((Path(__file__).parents[1] / "fixtures/production-report.json").read_text())
POLICY = {
    "version": "0.1.0", "kind": "scorecard-policy", "id": "policy.scorecard", "revision": "r1",
    "windowDays": 30, "minDecisions": 5, "maxUnattributedShare": 0.1, "judgeShare": 0,
    "limits": {
        "approvalRate": {"bound": 0.5, "mayWorsenBy": 0.2},
        "meanRework": {"bound": 2, "mayWorsenBy": 0.5},
        "medianReviewSeconds": {"bound": None, "mayWorsenBy": 60},
        "escapedDefectRate": {"bound": 0.1, "mayWorsenBy": None},
    },
}


class Month:
    """The work of one employee, as the host, the review system and a person recorded it."""

    def __init__(self):
        self.records = {"runs": [], "reviews": [], "reports": [], "defects": []}
        self.count = 0

    def work(self, model="m1", status="approved", **changes):
        self.count += 1
        number = f"{self.count:03d}"
        usual = {"days": 10, "seconds": 100, "rework": 0, "run": True, "report": "passed",
                 "mode": "conversational", "skills": ("las-quality-review@1.0.0",), "employee": "economist",
                 "approver": "person"}
        about = {**usual, **changes}
        scope = {**SCOPE, "taskId": f"task.{number}", "employeeId": about["employee"]}
        at = NOW - timedelta(days=about["days"])
        ref = {"id": f"work.{number}", "revision": "r1"}
        context = {"id": f"context.{number}", "revision": f"c{number}"}
        if about["run"]:
            self.records["runs"].append({
                "version": "0.1.0", "kind": "production-run", "id": f"turn.{number}", "scope": scope,
                "mode": about["mode"], "status": "completed",
                "startedAt": at.isoformat(), "endedAt": (at + timedelta(seconds=9)).isoformat(),
                "model": {"provider": "vendor", "id": model, "revision": "1"},
                "skills": [dict(zip(("id", "revision"), item.split("@"), strict=True)) for item in about["skills"]],
                "contextRefs": [context],
            })
        decision = None
        if status in ("approved", "rejected", "revision-requested"):
            measured = {"reworkCount": about["rework"]}
            if about["seconds"] is not None:
                measured["humanReviewSeconds"] = about["seconds"]
            decision = {"status": status, "approver": about["approver"], "decidedAt": (at + timedelta(hours=2)).isoformat(), "measurements": measured}
        state = {"approved": "completed", "revision-requested": "superseded"}.get(status, status)
        self.records["reviews"].append({
            "scope": scope, "reviewId": f"review.{number}", "state": state, "expiresAt": NOW.isoformat(),
            "requestedAt": at.isoformat(), "workRef": ref, "contextRef": context, "decision": decision,
        })
        self.records["reports"].append(self.report(ref, scope, about["report"]))
        return ref

    @staticmethod
    def report(ref, scope, result):
        value = copy.deepcopy(REPORT)
        value.update(productRef=ref, scope=scope)
        judged = next(item for item in value["metrics"] if item["judge"])
        if result == "no judge":
            judged.update(status="infra-error", score=None, reason="judge_unavailable", judge=None)
            value.update(status="infra-error", promotionBlocked=True, score=None)
        elif result == "failed":
            value["metrics"][0].update(status="failed", score=0, reason="failed")
            value.update(status="blocked", promotionBlocked=True, hardFailures=[value["metrics"][0]["id"]])
        return value

    def cards(self):
        return scorecards(self.records, policy=POLICY, now=NOW)

    def gate(self, model="m1", **changes):
        candidate = {
            "employeeId": "economist", "mode": "conversational",
            "model": f"vendor/{model}@1", "skills": ["las-quality-review@1.0.0"], **changes,
        }
        return gate(self.records, candidate, policy=POLICY, now=NOW)


def test_a_month_on_two_models_shows_what_changed():
    month = Month()
    for _ in range(6):
        month.work("m1", days=20, seconds=100)
    for status in ("approved", "approved", "approved", "rejected", "rejected", "revision-requested"):
        month.work("m2", status, days=5, seconds=300, rework=1)
    old, new = month.cards()
    assert (old["model"], old["approvalRate"], old["medianReviewSeconds"]) == ("vendor/m1@1", 1, 100)
    assert (new["model"], new["approvalRate"], new["meanRework"]) == ("vendor/m2@1", 0.5, 1)
    assert new["reviews"] == {"requested": 6, "decided": 6, "byPolicy": 0, "waiting": 0, "lapsed": 0}
    assert new["medianWaitSeconds"] == 7200

    assert month.gate("m1")["status"] == "passed"
    result = month.gate("m2")
    assert result["status"] == "regressed"
    assert {item["metric"] for item in result["reasons"]} == {"approvalRate", "meanRework", "medianReviewSeconds"}
    assert result["comparedWith"]["model"] == "vendor/m1@1"
    [alert] = alerts(month.records, policy=POLICY, now=NOW)
    assert alert["scorecard"]["model"] == "vendor/m2@1" and alert["status"] == "regressed"


def test_too_few_decisions_are_never_a_pass():
    month = Month()
    assert month.gate()["reasons"] == [{"code": "no_reviewed_work"}]
    for _ in range(4):
        month.work()
    result = month.gate()
    assert result["status"] == "insufficient_evidence"
    assert result["reasons"] == [{"code": "too_few_decisions", "found": 4, "needed": 5}]


def test_only_decisions_count_and_everything_else_stays_visible():
    month = Month()
    for _ in range(5):
        month.work()
    for status in ("awaiting-review", "expired", "superseded"):
        month.work(status=status)
    [card] = month.cards()
    assert card["approvalRate"] == 1 and card["reviews"] == {"requested": 8, "decided": 5, "byPolicy": 0, "waiting": 1, "lapsed": 2}
    month.records["runs"].append({**month.records["runs"][0], "id": "turn.extra", "status": "cancelled", "contextRefs": []})
    [card] = month.cards()
    assert card["runs"] == {"completed": 8, "cancelled": 1} and card["reviews"]["decided"] == 5


def test_a_policy_cannot_earn_its_own_trust():
    month = Month()
    for _ in range(4):
        month.work(status="rejected")
    for _ in range(50):
        month.work(approver="policy")
    [card] = month.cards()
    assert card["approvalRate"] == 0
    assert card["reviews"] == {"requested": 54, "decided": 4, "byPolicy": 50, "waiting": 0, "lapsed": 0}
    assert month.gate()["reasons"] == [{"code": "too_few_decisions", "found": 4, "needed": 5}]


def test_work_without_a_matching_run_is_not_credited_to_a_model():
    month = Month()
    for _ in range(9):
        month.work()
    month.work(run=False)
    known, unknown = month.cards()
    assert unknown["model"] is None and unknown["reviews"]["decided"] == 1
    assert month.gate()["status"] == "passed"
    month.work(run=False)
    result = month.gate()
    assert result["status"] == "insufficient_evidence"
    assert result["reasons"][0]["code"] == "unattributed_reviews"


def test_a_required_judge_that_did_not_answer_is_missing_evidence():
    month = Month()
    for _ in range(6):
        month.work(report="no judge")
    assert month.gate()["status"] == "passed", "No judge was required for these"
    strict = {**POLICY, "judgeShare": 1, "limits": {**POLICY["limits"], "evaluationPassRate": {"bound": 1, "mayWorsenBy": None}}}
    candidate = {"employeeId": "economist", "mode": "conversational", "model": "vendor/m1@1", "skills": ["las-quality-review@1.0.0"]}
    result = gate(month.records, candidate, policy=strict, now=NOW)
    assert result["status"] == "insufficient_evidence" and {"code": "unscored_work", "found": 6} in result["reasons"]
    month = Month()
    for index in range(6):
        month.work(report="failed" if index == 0 else "passed")
    result = gate(month.records, candidate, policy=strict, now=NOW)
    assert result["status"] == "regressed" and result["scorecard"]["evaluation"] == {"passed": 5, "failed": 1, "unscored": 0}


def test_the_judge_sample_is_fixed_by_the_work_and_near_its_share():
    works = [{"id": f"work.{index}", "revision": "r1"} for index in range(2000)]
    chosen = [judge_sampled(work, 0.2) for work in works]
    assert chosen == [judge_sampled(work, 0.2) for work in works]
    assert 0.15 < sum(chosen) / len(chosen) < 0.25
    assert not any(judge_sampled(work, 0) for work in works) and all(judge_sampled(work, 1) for work in works)


def test_a_defect_found_later_counts_against_the_approval():
    month = Month()
    refs = [month.work() for _ in range(5)]
    month.records["defects"].append({
        "version": "0.1.0", "kind": "escaped-defect", "id": "defect.1", "customerId": "operator",
        "workRef": refs[0], "foundAt": NOW.isoformat(), "reportedBy": "person.jane",
    })
    assert month.cards()[0]["escapedDefectRate"] == 0.2
    assert month.gate()["reasons"][0]["metric"] == "escapedDefectRate"


def test_modes_skills_and_employees_are_scored_apart():
    month = Month()
    month.work()
    month.work(mode="autonomous")
    month.work(mode="delegated")
    month.work(skills=("las-quality-review@1.1.0",))
    month.work(skills=())
    month.work(employee="geologist")
    keys = {(card["employeeId"], card["mode"], tuple(card["skills"])) for card in month.cards()}
    assert len(month.cards()) == len(keys) == 6


def test_what_was_not_measured_stays_unknown():
    month = Month()
    for _ in range(5):
        month.work(seconds=None)
    [card] = month.cards()
    assert card["medianReviewSeconds"] is None and card["clarifications"] is None
    result = month.gate()
    assert result["status"] == "insufficient_evidence"
    assert result["reasons"] == [{"code": "not_measured", "metric": "medianReviewSeconds"}]


def test_old_work_leaves_the_window_but_stays_the_comparison():
    month = Month()
    for _ in range(5):
        month.work("m1", days=200)
    for _ in range(5):
        month.work("m2", days=5, rework=1)
    assert [card["model"] for card in month.cards()] == ["vendor/m2@1"]
    result = month.gate("m2")
    assert result["comparedWith"]["model"] == "vendor/m1@1"
    assert result["reasons"] == [{"code": "worse", "metric": "meanRework", "value": 1, "before": 0, "allowed": 0.5}]


@pytest.mark.parametrize("change", [
    {"minDecisions": 1}, {"kind": "production-run"}, {"limits": {}}, {"windowDays": 0}, {"content": "text"},
])
def test_a_loose_or_unknown_policy_is_refused(change):
    with pytest.raises(EvaluationError, match="invalid_production_record"):
        validate_record({**POLICY, **change}, "scorecard-policy")


def test_two_versions_are_compared_case_by_case_and_metric_by_metric():
    def results(score, case="control"):
        report = Month.report({"id": "work.1", "revision": "r1"}, {**SCOPE, "taskId": "task.1"}, "passed")
        next(item for item in report["metrics"] if item["judge"])["score"] = score
        return [{**report, "caseId": case}]

    assert compare_versions(results(0.95), results(0.94), allowed_drop=0.02) == []
    assert compare_versions(results(0.95), results(0.85), allowed_drop=0.02) == [
        {"caseId": "control", "metric": "response.rubric", "before": 0.95, "after": 0.85}
    ]
    assert compare_versions(results(0.9), results(0.9, "other"), allowed_drop=0)[0]["code"] == "missing_case"
    assert compare_versions([], [], allowed_drop=0) == [{"code": "incomplete_results"}]
    other = [{**results(0.9)[0], "configHash": "0" * 64}]
    assert compare_versions(results(0.9), other, allowed_drop=0)[0]["code"] == "different_scorecard"
    with pytest.raises(EvaluationError, match="invalid_report"):
        compare_versions(results(0.9), [{"caseId": "control"}], allowed_drop=0)
