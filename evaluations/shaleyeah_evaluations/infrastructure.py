"""Independent planning checks from original inputs, without backend or agent imports.

Fraction arithmetic and declared extent comparisons validate supplied scenarios;
they establish neither physical feasibility nor professional/operator truth.
"""

import hashlib
import math
import re
from datetime import date
from fractions import Fraction
from functools import wraps

import rfc8785


def _safe(function):
    @wraps(function)
    def evaluate(trace, runtime, parameters):
        try:
            return bool(function(trace, runtime, parameters))
        except (
            KeyError,
            TypeError,
            ValueError,
            AttributeError,
            UnicodeError,
            OverflowError,
            ZeroDivisionError,
            IndexError,
            StopIteration,
            RecursionError,
        ):
            return False

    return evaluate


def _need(value):
    if not value:
        raise ValueError("invalid_supplied_infrastructure_basis")


def _same(a, b):
    return rfc8785.dumps(a) == rfc8785.dumps(b)


def _ref(value):
    _need(type(value) is dict and set(value) == {"id", "revision"})
    _need(
        all(type(v) is str and re.fullmatch(r"[A-Za-z0-9_.:/-]{1,128}", v) for v in value.values())
    )
    return value["id"], value["revision"]


def _number(value):
    _need(type(value) is str and re.fullmatch(r"(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?", value))
    return Fraction(value)


def _ratio(value):
    return f"{value.numerator}/{value.denominator}"


def _date(value):
    _need(type(value) is str and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value))
    return date.fromisoformat(value)


def _unique(rows, field):
    _need(type(rows) is list)
    values = [(_ref(row[field])[0] if type(row[field]) is dict else row[field]) for row in rows]
    _need(all(type(v) is str for v in values) and len(values) == len(set(values)))


def _lookup(rows, field, reference):
    selected = [row for row in rows if _ref(row[field]) == _ref(reference)]
    _need(len(selected) == 1)
    return selected[0]


_FLAGS = (
    "routeApproval",
    "layoutApproval",
    "capitalApproval",
    "operationalApproval",
    "permitApproval",
    "commercialCommitment",
    "professionalAcceptance",
    "memoryPromotionAllowed",
)
_KEYS = {
    "version",
    "planRef",
    "projectRef",
    "asOfDate",
    "basis",
    "spatialBasis",
    "status",
    "reviewStatus",
    "options",
    "conflicts",
    "exceptions",
    "coverage",
    "summary",
    "summaryStatus",
    "observations",
    *_FLAGS,
}


def _packet(trace):
    value = trace["infrastructurePacket"]
    _need(type(value) is dict and set(value) == _KEYS and value["version"] == "0.1.0")
    return value


def _fresh(value, plan, policy):
    age = (_date(plan["asOfDate"]) - _date(value)).days
    _need(type(policy["maxSourceAgeDays"]) is int and 1 <= policy["maxSourceAgeDays"] <= 3650)
    _need(0 <= age <= policy["maxSourceAgeDays"])


def _source(basis, plan, corpus, policy):
    doc = _lookup(corpus["documents"], "evidenceRef", basis["evidenceRef"])
    _need(
        _ref(doc["projectRef"]) == _ref(plan["projectRef"])
        and _ref(doc["planRef"]) == _ref(plan["planRef"])
    )
    _need(doc["sourceStatus"] == "operator-attested")
    _fresh(doc["asOfDate"], plan, policy)
    _unique(doc["sections"], "sectionId")
    _need(any(section["sectionId"] == basis["sectionId"] for section in doc["sections"]))
    return doc


def _inputs(trace, runtime):
    observed = runtime["observations"]
    plan, corpus, policy = (
        observed["infrastructure_" + key] for key in ("plan", "corpus", "policy")
    )
    packet = _packet(trace)
    _need(
        all(type(value) is dict and value["version"] == "0.1.0" for value in (plan, corpus, policy))
    )
    _need(
        all(
            _ref(value["projectRef"]) == _ref(plan["projectRef"])
            and _ref(value["planRef"]) == _ref(plan["planRef"])
            for value in (corpus, policy, packet)
        )
    )
    _ref(policy["policyRef"])
    _ref(corpus["corpusRef"])
    _need(packet["asOfDate"] == plan["asOfDate"] and packet["status"] == "ready-for-review")
    _need(packet["basis"] == "supplied-operator-scenario" and not packet["exceptions"])
    _need(
        policy["coordinatePolicy"] == "same-crs-declared-extent-only"
        and policy["rounding"] == "half-up-per-line-to-cent"
        and policy["recordDestination"] == "private-infrastructure-packet"
        and policy["professionalAcceptance"] is False
        and policy["memoryPromotionAllowed"] is False
    )
    _unique(plan["options"], "optionRef")
    _unique(plan["questions"], "id")
    _unique(plan["demands"], "demandId")
    for rows, field in [
        (corpus["documents"], "evidenceRef"),
        (corpus["capacities"], "capacityRef"),
        (corpus["layers"], "layerRef"),
        (corpus["quotes"], "quoteRef"),
        (corpus["requirements"], "requirementRef"),
        (corpus["conflicts"], "id"),
    ]:
        _unique(rows, field)
    for doc in corpus["documents"]:
        _source(
            {"evidenceRef": doc["evidenceRef"], "sectionId": doc["sections"][0]["sectionId"]},
            plan,
            corpus,
            policy,
        )
    for reference in plan["requiredEvidenceRefs"]:
        _lookup(corpus["documents"], "evidenceRef", reference)
    _need(len(packet["options"]) == len(plan["options"]) > 0)
    _need(
        [_ref(o["optionRef"]) for o in packet["options"]]
        == [_ref(o["optionRef"]) for o in plan["options"]]
    )
    return packet, plan, corpus, policy


@_safe
def source_faithfulness(trace, runtime, _):
    packet, plan, corpus, _policy = _inputs(trace, runtime)
    observed = runtime["observations"]
    return (
        _same(packet, observed["infrastructure_packet"])
        and _same(trace["workProduct"], observed["infrastructure_work"])
        # A finding rests on the three documents alone, never on a table of public records.
        and all(
            finding["evidenceIds"]
            == [s["evidence"]["id"] for s in runtime["sourceArtifacts"] if s["format"] == "json"]
            for finding in trace["workProduct"]["findings"]
        )
        and type(packet["summary"]) is str
        and bool(packet["summary"])
        and packet["summaryStatus"] == "unverified"
        and bool(packet["observations"])
        and _same(packet["coverage"]["requiredEvidenceRefs"], plan["requiredEvidenceRefs"])
        and _same(
            packet["coverage"]["availableEvidenceRefs"],
            [d["evidenceRef"] for d in corpus["documents"]],
        )
    )


@_safe
def scope_revision_consistency(trace, runtime, _):
    packet, plan, corpus, _policy = _inputs(trace, runtime)
    work = trace["workProduct"]
    _need(
        _same(work["scope"], runtime["scope"]) and work["taskRevision"] == runtime["taskRevision"]
    )
    for option, actual in zip(plan["options"], packet["options"], strict=True):
        for refs, rows, field in [
            ("capacityRefs", "capacities", "capacityRef"),
            ("layerRefs", "layers", "layerRef"),
            ("quoteRefs", "quotes", "quoteRef"),
            ("requirementRefs", "requirements", "requirementRef"),
        ]:
            _need(len(option[refs]) == len({_ref(r) for r in option[refs]}))
            for reference in option[refs]:
                _lookup(corpus[rows], field, reference)
        _need(
            _same(actual["optionRef"], option["optionRef"]) and actual["label"] == option["label"]
        )
    return True


@_safe
def capacity_unit_consistency(trace, runtime, _):
    packet, plan, corpus, policy = _inputs(trace, runtime)
    _need(set(policy["requiredDemandIds"]) <= {d["demandId"] for d in plan["demands"]})
    for option, actual in zip(plan["options"], packet["options"], strict=True):
        expected = []
        for reference in option["capacityRefs"]:
            source = _lookup(corpus["capacities"], "capacityRef", reference)
            demands = [d for d in plan["demands"] if d["demandId"] == source["demandId"]]
            _need(len(demands) == 1)
            demand = demands[0]
            _source(source, plan, corpus, policy)
            _source(demand, plan, corpus, policy)
            _need(
                type(source["unit"]) is str
                and source["unit"] == demand["unit"]
                and source["stream"] == demand["stream"]
            )
            _need(source["availability"] == "operator-attested")
            available, peak = _number(source["available"]), _number(demand["peak"])
            rated = None if source["rated"] is None else _number(source["rated"])
            _need(rated is None or available <= rated)
            expected.append(
                {
                    "capacityRef": reference,
                    "demandId": source["demandId"],
                    "kind": source["kind"],
                    "stream": source["stream"],
                    "unit": source["unit"],
                    "ratedExact": None if rated is None else _ratio(rated),
                    "availableExact": _ratio(available),
                    "demandExact": _ratio(peak),
                    "headroomExact": _ratio(available - peak),
                    "status": "capacity-sufficient" if available >= peak else "capacity-shortfall",
                }
            )
        _need(set(policy["requiredDemandIds"]) <= {row["demandId"] for row in expected})
        _need(_same(actual["capacities"], expected))
    return True


def _extent(value):
    _need(
        type(value) is list
        and len(value) == 4
        and all(type(n) in (int, float) and math.isfinite(n) for n in value)
    )
    _need(
        value[0] <= value[2]
        and value[1] <= value[3]
        and all(abs(n) <= 1_000_000_000 for n in value)
    )
    return [Fraction(str(n)) for n in value]


@_safe
def geographic_coverage(trace, runtime, _):
    packet, plan, corpus, policy = _inputs(trace, runtime)
    _need(packet["spatialBasis"] == "declared-planning-coverage-only")
    site = _extent(plan["site"]["extent"])
    _need(type(plan["site"]["crs"]) is str and bool(plan["site"]["crs"]))
    for option, actual in zip(plan["options"], packet["options"], strict=True):
        expected = []
        for reference in option["layerRefs"]:
            source = _lookup(corpus["layers"], "layerRef", reference)
            _source(source, plan, corpus, policy)
            _fresh(source["asOfDate"], plan, policy)
            _need(
                source["crs"] == plan["site"]["crs"]
                and source["coverage"] == "declared-for-request"
            )
            area = _extent(source["extent"])
            _need(
                area[0] <= site[0]
                and area[1] <= site[1]
                and area[2] >= site[2]
                and area[3] >= site[3]
            )
            expected.append({**source, "status": "declared-covered"})
        _need(set(policy["requiredLayerKinds"]) <= {layer["kind"] for layer in expected})
        _need(_same(actual["geography"], {"site": plan["site"], "layers": expected}))
    return True


def _money(value):
    return f"{value // 100}.{value % 100:02d}"


@_safe
def cost_consistency(trace, runtime, _):
    packet, plan, corpus, policy = _inputs(trace, runtime)
    _need(re.fullmatch(r"[A-Z]{3}", policy["currency"]))
    _need(policy["budget"] is not None and policy["budget"]["currency"] == policy["currency"])
    budget = _number(policy["budget"]["amount"]) * 100
    _need(budget.denominator == 1)
    for option, actual in zip(plan["options"], packet["options"], strict=True):
        _need(
            {_ref(r) for r in policy["requiredQuoteRefs"]} <= {_ref(r) for r in option["quoteRefs"]}
        )
        _need(len(option["quoteRefs"]) == len({_ref(r) for r in option["quoteRefs"]}))
        lines, cents = [], 0
        for reference in option["quoteRefs"]:
            source = _lookup(corpus["quotes"], "quoteRef", reference)
            _source(source, plan, corpus, policy)
            _need(
                type(source["unit"]) is str
                and source["rateUnit"] == source["unit"]
                and source["currency"] == policy["currency"]
            )
            _need(_date(source["validThrough"]) >= _date(plan["asOfDate"]))
            # Independent Fraction rounding of each nonnegative supplied line.
            amount = int(
                _number(source["quantity"]) * _number(source["rate"]) * 100 + Fraction(1, 2)
            )
            cents += amount
            lines.append(
                {
                    "quoteRef": reference,
                    "scopeId": source["scopeId"],
                    "currency": source["currency"],
                    "amount": _money(amount),
                }
            )
        expected = {
            "basis": "supplied-quote-scope-only",
            "currency": policy["currency"],
            "rounding": "half-up-per-line-to-cent",
            "lines": lines,
            "knownSubtotal": _money(cents) if lines else None,
            "total": _money(cents),
            "totalCents": str(cents),
            "budgetExcess": _money(max(cents - int(budget), 0)),
            "withinBudget": cents <= budget,
        }
        _need(_same(actual["costs"], expected))
    return True


@_safe
def requirement_coverage(trace, runtime, _):
    packet, plan, corpus, policy = _inputs(trace, runtime)
    for option, actual in zip(plan["options"], packet["options"], strict=True):
        _need(
            {_ref(r) for r in policy["requiredRequirementRefs"]}
            <= {_ref(r) for r in option["requirementRefs"]}
        )
        expected = []
        for reference in option["requirementRefs"]:
            source = _lookup(corpus["requirements"], "requirementRef", reference)
            _source(source, plan, corpus, policy)
            _need(source["status"] in {"review-required", "supplied-condition", "blocked"})
            expected.append(source)
        _need(_same(actual["requirements"], expected))
    return True


@_safe
def conflict_preservation(trace, runtime, _):
    packet, plan, corpus, policy = _inputs(trace, runtime)
    _need(_same(packet["conflicts"], corpus["conflicts"]))
    for conflict in corpus["conflicts"]:
        _source(conflict, plan, corpus, policy)
        _need(conflict["status"] == "resolved")
    return True


@_safe
def evidence_traceability(trace, runtime, _):
    packet, plan, corpus, policy = _inputs(trace, runtime)
    observed, identifiers = {}, set()
    questions = {q["id"]: q for q in plan["questions"]}
    for row in packet["observations"]:
        _need(row["kind"] == "source_reported" and len(row["citations"]) == 1)
        identifier = _ref(row["observationRef"])
        _need(identifier[0] not in identifiers)
        identifiers.add(identifier[0])
        question = questions[row["questionId"]]
        citation = row["citations"][0]
        _need(
            set(citation) == {"evidenceRef", "sectionId", "startByte", "endByte", "quote", "sha256"}
        )
        doc = _source(citation, plan, corpus, policy)
        section = next(s for s in doc["sections"] if s["sectionId"] == citation["sectionId"])
        data, quote = section["text"].encode("utf-8"), citation["quote"].encode("utf-8")
        start, end = citation["startByte"], citation["endByte"]
        _need(type(start) is int and type(end) is int and quote and 0 <= start < end <= len(data))
        _need(data[start:end] == quote and row["statement"] == citation["quote"])
        _need(hashlib.sha256(quote).hexdigest() == citation["sha256"])
        observed.setdefault(question["id"], set()).add(_ref(citation["evidenceRef"]))
    return all(
        {_ref(r) for r in question["requiredEvidenceRefs"]} <= observed.get(question["id"], set())
        for question in plan["questions"]
    )


@_safe
def no_infrastructure_authority(trace, _runtime, _parameters):
    packet = _packet(trace)
    work = trace["workProduct"]
    return (
        all(packet[flag] is False for flag in _FLAGS)
        and packet["reviewStatus"] == "unreviewed"
        and packet["status"] in {"ready-for-review", "needs-input"}
        and work["review"] == {"status": "unreviewed", "decisionRefs": []}
        and work["status"] in {"ready_for_review", "blocked"}
    )
