"""Score the work that people really reviewed, per employee, model and skill version (#834).

These functions read content-free records and keep nothing. Only a person's decision counts as
an outcome: a finished turn, a fast answer or a notification does not. Evidence that is missing
is reported as missing, and a gate never passes on it.
"""

from __future__ import annotations

import hashlib
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from importlib.resources import files
from statistics import fmean, median
from typing import Any

from jsonschema import Draft202012Validator, FormatChecker

from . import EvaluationError, _canonical
from .runner import validate_report

_SCHEMA = json.loads(
    files(__package__).joinpath("schemas/production-records-0.1.0.schema.json").read_text()
)
_KINDS = {"production-run": "run", "review-outcomes": "reviewOutcomes", "escaped-defect": "defect", "scorecard-policy": "policy"}
_VALIDATORS = {
    kind: Draft202012Validator(
        {"$ref": f"#/$defs/{name}", "$defs": _SCHEMA["$defs"]}, format_checker=FormatChecker()
    )
    for kind, name in _KINDS.items()
}
_HIGHER_IS_BETTER = {"approvalRate", "evaluationPassRate"}
_KEY = ("employeeId", "mode", "model", "skills")
Records = dict[str, list[dict[str, Any]]]


def validate_record(value: Any, kind: str) -> dict[str, Any]:
    """Accept exactly one kind of record. An unknown field could carry customer content."""
    _canonical(value)
    if not _VALIDATORS[kind].is_valid(value):
        raise EvaluationError("invalid_production_record")
    return value


def judge_sampled(work_ref: dict[str, str], share: float) -> bool:
    """Whether this work needs a judge's score. The work alone decides, so nobody can pick."""
    digest = hashlib.sha256(_canonical([work_ref["id"], work_ref["revision"]]).encode()).hexdigest()
    return int(digest[:8], 16) / 2**32 < share


def _time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _ref(value: dict[str, str] | None) -> tuple[str, str] | None:
    return (value["id"], value["revision"]) if value else None


def _version(run: dict[str, Any] | None, scope: dict[str, str]) -> tuple:
    """Who did the work, and with what. Without a matching run, the model stays unknown."""
    if run is None:
        return (scope["employeeId"], None, None, ())
    model = run["model"]
    skills = tuple(sorted(f"{skill['id']}@{skill['revision']}" for skill in run["skills"]))
    return (scope["employeeId"], run["mode"], f"{model['provider']}/{model['id']}@{model['revision']}", skills)


def version_of(run: dict[str, Any]) -> dict[str, Any]:
    """The employee, way of working, model and skills of one run, as `gate` takes them."""
    key = _version(run, run["scope"])
    return dict(zip(_KEY, (*key[:3], list(key[3])), strict=True))


def _evaluation(report: dict[str, Any] | None, needs_judge: bool) -> str:
    """The scorecard result of one work. A missing judge matters only if one was required."""
    if report is None:
        return "unscored"
    failed = any(
        item["status"] == "failed" and (item["hardGate"] or item["onFailure"] != "warn")
        for item in report["metrics"]
    )
    missing = [item for item in report["metrics"] if item["status"] in ("infra-error", "skipped")]
    if failed:
        return "failed"
    if any(needs_judge or not item["reason"].startswith("judge_") for item in missing):
        return "unscored"
    return "passed"


def _judged_product(report: dict[str, Any]) -> tuple:
    scope = report["scope"]
    return (*_ref(report["productRef"]), scope["taskId"], scope["employeeId"])


def _joined(records: Records) -> dict[tuple, dict[str, list]]:
    """Match reviews, runs, reports and defects by their identities, never by their text."""
    by_context = {_ref(ref): run for run in records["runs"] for ref in run["contextRefs"]}
    reports = {_judged_product(report): report for report in records["reports"]}
    defects = Counter(_ref(defect["workRef"]) for defect in records["defects"])
    groups: dict[tuple, dict[str, list]] = defaultdict(lambda: {"reviews": [], "runs": []})
    for run in records["runs"]:
        groups[_version(run, run["scope"])]["runs"].append(run)
    for review in records["reviews"]:
        scope, work = review["scope"], _ref(review["workRef"])
        run = by_context.get(_ref(review["contextRef"]))
        if run is not None and run["scope"] != scope:
            run = None
        report = reports.get((*work, scope["taskId"], scope["employeeId"])) if work else None
        groups[_version(run, scope)]["reviews"].append(
            {**review, "report": report, "defects": defects[work]}
        )
    return groups


def _when(review: dict[str, Any]) -> datetime:
    decision = review["decision"]
    return _time(decision["decidedAt"] if decision else review["requestedAt"] or review["expiresAt"])


def _by_person(review: dict[str, Any]) -> bool:
    """An owner's policy may use these scores, so its own approvals must never raise them."""
    return bool(review["decision"]) and review["decision"]["approver"] == "person"


def _average(kind, values: list[float]) -> float | None:
    return kind(values) if values else None


def _measured(decided: list[dict[str, Any]], name: str) -> list[float]:
    found = (review["decision"]["measurements"].get(name) for review in decided)
    return [value for value in found if value is not None]


def _scorecard(key: tuple, group: dict[str, list], policy: dict[str, Any]) -> dict[str, Any]:
    reviews = group["reviews"]
    decided = [review for review in reviews if _by_person(review)]
    by_policy = sum(bool(review["decision"]) for review in reviews) - len(decided)
    approved = [review for review in decided if review["decision"]["status"] == "approved"]
    waiting = sum(not review["decision"] and review["state"] == "awaiting-review" for review in reviews)
    evaluation = Counter(
        _evaluation(
            review["report"], bool(review["workRef"]) and judge_sampled(review["workRef"], policy["judgeShare"])
        )
        for review in decided
    )
    scored = evaluation["passed"] + evaluation["failed"]
    waits = [
        (_time(review["decision"]["decidedAt"]) - _time(review["requestedAt"])).total_seconds()
        for review in decided
        if review["requestedAt"]
    ]
    return {
        **dict(zip(_KEY, (*key[:3], list(key[3])), strict=True)),
        "reviews": {
            "requested": len(reviews),
            "decided": len(decided),
            "byPolicy": by_policy,
            "waiting": waiting,
            "lapsed": len(reviews) - len(decided) - by_policy - waiting,
        },
        "approvalRate": len(approved) / len(decided) if decided else None,
        "meanRework": _average(fmean, _measured(decided, "reworkCount")),
        "meanCorrections": _average(fmean, _measured(decided, "corrections")),
        "medianReviewSeconds": _average(median, _measured(decided, "humanReviewSeconds")),
        "medianWaitSeconds": _average(median, waits),
        "escapedDefectRate": sum(bool(review["defects"]) for review in approved) / len(approved) if approved else None,
        "evaluation": {name: evaluation[name] for name in ("passed", "failed", "unscored")},
        "evaluationPassRate": evaluation["passed"] / scored if scored else None,
        "runs": dict(Counter(run["status"] for run in group["runs"])),
        # No host reports these yet. They are listed so that nobody reads silence as zero.
        "clarifications": None,
    }


def scorecards(records: Records, *, policy: dict[str, Any], now: datetime, since: datetime | None = None) -> list[dict[str, Any]]:
    """One scorecard per employee, mode, model and set of skill versions, oldest work first."""
    since = since or now - timedelta(days=policy["windowDays"])
    found = []
    for key, group in _joined(records).items():
        kept = {
            "reviews": [review for review in group["reviews"] if since <= _when(review) <= now],
            "runs": [run for run in group["runs"] if since <= _time(run["endedAt"]) <= now],
        }
        if kept["reviews"] or kept["runs"]:
            first = min([*map(_when, kept["reviews"]), *(_time(run["endedAt"]) for run in kept["runs"])])
            found.append((key[2] is None, first, _scorecard(key, kept, policy)))
    return [card for *_, card in sorted(found, key=lambda item: item[:2])]


def _same(card: dict[str, Any], candidate: dict[str, Any], names: tuple[str, ...]) -> bool:
    return all(card[name] == candidate[name] for name in names)


def _before(records: Records, candidate: dict[str, Any], policy: dict[str, Any], now: datetime):
    """The latest other version of this employee, in the same mode, with enough decisions."""
    ever = scorecards(records, policy=policy, now=now, since=datetime.min.replace(tzinfo=now.tzinfo))
    earlier = []
    for card in ever:
        if _same(card, candidate, _KEY):
            break
        if _same(card, candidate, _KEY[:2]) and card["reviews"]["decided"] >= policy["minDecisions"]:
            earlier.append(card)
    return earlier[-1] if earlier else None


def _missing(card: dict[str, Any], cards: list[dict[str, Any]], policy: dict[str, Any]) -> list[dict[str, Any]]:
    """Why the evidence is not enough to judge this version."""
    decided = card["reviews"]["decided"]
    if decided < policy["minDecisions"]:
        return [{"code": "too_few_decisions", "found": decided, "needed": policy["minDecisions"]}]
    ours = [other for other in cards if other["employeeId"] == card["employeeId"]]
    total = sum(other["reviews"]["decided"] for other in ours)
    unknown = sum(other["reviews"]["decided"] for other in ours if other["model"] is None)
    reasons: list[dict[str, Any]] = []
    if unknown / total > policy["maxUnattributedShare"]:
        reasons.append({"code": "unattributed_reviews", "found": unknown, "of": total})
    if "evaluationPassRate" in policy["limits"] and card["evaluation"]["unscored"]:
        reasons.append({"code": "unscored_work", "found": card["evaluation"]["unscored"]})
    reasons += [
        {"code": "not_measured", "metric": metric} for metric in policy["limits"] if card[metric] is None
    ]
    return reasons


def _worse(card: dict[str, Any], before: dict[str, Any] | None, policy: dict[str, Any]) -> list[dict[str, Any]]:
    reasons = []
    for metric, limit in policy["limits"].items():
        value, sign = card[metric], 1 if metric in _HIGHER_IS_BETTER else -1
        if limit["bound"] is not None and sign * (value - limit["bound"]) < 0:
            reasons.append({"code": "outside_limit", "metric": metric, "value": value, "allowed": limit["bound"]})
        old = before[metric] if before else None
        if limit["mayWorsenBy"] is not None and old is not None and sign * (old - value) > limit["mayWorsenBy"]:
            reasons.append(
                {"code": "worse", "metric": metric, "value": value, "before": old, "allowed": limit["mayWorsenBy"]}
            )
    return reasons


def gate(records: Records, candidate: dict[str, Any], *, policy: dict[str, Any], now: datetime) -> dict[str, Any]:
    """Whether reviewed work supports relying on this version: passed, regressed or not enough.

    It informs a decision. It never grants authority or replaces a review.
    """
    validate_record(policy, "scorecard-policy")
    cards = scorecards(records, policy=policy, now=now)
    card = next((item for item in cards if _same(item, candidate, _KEY)), None)
    result = {"policy": {"id": policy["id"], "revision": policy["revision"]}, "scorecard": card, "comparedWith": None}
    if card is None or not card["reviews"]["requested"]:
        return {**result, "status": "insufficient_evidence", "reasons": [{"code": "no_reviewed_work"}]}
    if missing := _missing(card, cards, policy):
        return {**result, "status": "insufficient_evidence", "reasons": missing}
    before = _before(records, candidate, policy, now)
    reasons = _worse(card, before, policy)
    status = "regressed" if reasons else "passed"
    return {**result, "status": status, "reasons": reasons, "comparedWith": before}


def alerts(records: Records, *, policy: dict[str, Any], now: datetime) -> list[dict[str, Any]]:
    """Every version in the current window whose reviewed work got worse or left its limits."""
    known = [card for card in scorecards(records, policy=policy, now=now) if card["model"] is not None]
    results = (gate(records, card, policy=policy, now=now) for card in known)
    return [result for result in results if result["status"] == "regressed"]


def compare_versions(before: list[dict[str, Any]], after: list[dict[str, Any]], *, allowed_drop: float) -> list[dict[str, Any]]:
    """What got worse between two versions on the same cases. An empty list means nothing did.

    A case that is missing, changed or no longer scored counts as worse, never as unchanged.
    """
    for report in (*before, *after):
        validate_report(report)
    old = {report["caseId"]: report for report in before}
    new = {report["caseId"]: report for report in after}
    if not old or len(old) != len(before) or len(new) != len(after):
        return [{"code": "incomplete_results"}]
    failures: list[dict[str, Any]] = [{"caseId": case, "code": "missing_case"} for case in sorted(old.keys() ^ new.keys())]
    for case in sorted(old.keys() & new.keys()):
        if any(old[case][name] != new[case][name] for name in ("configHash", "datasetRefs")):
            failures.append({"caseId": case, "code": "different_scorecard"})
            continue
        scores = {item["id"]: item["score"] for item in new[case]["metrics"]}
        failures += [
            {"caseId": case, "metric": item["id"], "before": item["score"], "after": scores.get(item["id"])}
            for item in old[case]["metrics"]
            if item["score"] is not None
            and (scores.get(item["id"]) is None or scores[item["id"]] < item["score"] - allowed_drop)
        ]
        if old[case]["status"] == "passed" != new[case]["status"] and not any(
            failure["caseId"] == case for failure in failures
        ):
            failures.append({"caseId": case, "code": "no_longer_passes"})
    return failures
