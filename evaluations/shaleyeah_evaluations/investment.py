"""Independent supplied-scenario checks; no backend imports or professional authority."""

import hashlib
import re
from datetime import UTC, date, datetime
from decimal import Decimal
from fractions import Fraction
from functools import wraps

import rfc8785
from shaleyeah_contracts import validate_contract


def _safe(function):
    @wraps(function)
    def check(trace, runtime, parameters):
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

    return check


def _need(value):
    if not value:
        raise ValueError("invalid_supplied_investment_basis")


def _same(a, b):
    return rfc8785.dumps(a) == rfc8785.dumps(b)


def _ref(value):
    _need(type(value) is dict and set(value) == {"id", "revision"})
    _need(
        all(type(v) is str and re.fullmatch(r"[A-Za-z0-9_.:/-]{1,128}", v) for v in value.values())
    )
    return value["id"], value["revision"]


def _n(value):
    _need(type(value) is str and re.fullmatch(r"-?(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?", value))
    return Fraction(value)


def _money(value):
    _need(type(value) is str and re.fullmatch(r"(0|[1-9][0-9]{0,11})\.[0-9]{2}", value))
    return Decimal(value)


def _date(value):
    _need(type(value) is str and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value))
    return date.fromisoformat(value)


def _fresh(value, plan, policy):
    _need(0 <= (_date(plan["asOfDate"]) - _date(value)).days <= policy["maxSourceAgeDays"])


def _stamp(value):
    instant = datetime.fromisoformat(value.upper().replace("Z", "+00:00"))
    _need(instant.tzinfo is not None)
    return instant.astimezone(UTC)


def _unique(rows, field):
    values = [row[field] if type(row[field]) is str else _ref(row[field])[0] for row in rows]
    _need(len(values) == len(set(values)))


def _one(rows, field, value):
    matches = [r for r in rows if r[field] == value]
    _need(len(matches) == 1)
    return matches[0]


_FLAGS = {
    "investmentApproval",
    "capitalApproval",
    "bindingBid",
    "transactionApproval",
    "professionalAcceptance",
    "publicationAllowed",
    "memoryPromotionAllowed",
}
_KEYS = {
    "version",
    "planRef",
    "projectRef",
    "policyRef",
    "status",
    "comparisonBasis",
    "mandateAssessment",
    "specialistReviews",
    "mandateChecks",
    "bid",
    "portfolio",
    "conflicts",
    "exceptions",
    "summary",
    "summaryStatus",
    "observations",
    "coverage",
    *_FLAGS,
}
_PLAN = {
    "version",
    "planRef",
    "projectRef",
    "asOfDate",
    "requiredEvidenceRefs",
    "requiredSpecialists",
    "requiredCostIds",
    "questions",
}


def _packet(trace):
    p = trace["investmentPacket"]
    _need(type(p) is dict and set(p) == _KEYS and p["version"] == "0.1.0")
    return p


def _inputs(trace, runtime):
    p = _packet(trace)
    o = runtime["observations"]
    plan, corpus, policy = [o["investment_" + key] for key in ("plan", "corpus", "policy")]
    _need(set(plan) == _PLAN)
    for key in ("planRef", "projectRef"):
        _need(_ref(plan[key]) == _ref(corpus[key]) == _ref(policy[key]) == _ref(p[key]))
    _need(_ref(policy["policyRef"]) == _ref(p["policyRef"]))
    _need(p["status"] == "ready-for-review" and p["exceptions"] == [])
    _need(p["comparisonBasis"] == "supplied-operator-scenario-only")
    return p, plan, corpus, policy


def _basis(value, plan, corpus, policy):
    d = _one(corpus["documents"], "evidenceRef", value["evidenceRef"])
    _one(d["sections"], "sectionId", value["sectionId"])
    _need(d["sourceStatus"] == "operator-attested")
    _need(
        _ref(d["projectRef"]) == _ref(plan["projectRef"])
        and _ref(d["planRef"]) == _ref(plan["planRef"])
    )
    _fresh(d["asOfDate"], plan, policy)


@_safe
def scope_revision_consistency(trace, runtime, _):
    p, plan, corpus, policy = _inputs(trace, runtime)
    for rows, field in [
        (plan["questions"], "id"),
        (plan["requiredSpecialists"], "roleId"),
        (corpus["specialists"], "roleId"),
        (policy["reviewAuthorities"], "roleId"),
        (corpus["documents"], "evidenceRef"),
        (corpus["metrics"], "metricId"),
        (corpus["costs"], "costId"),
        (corpus["conflicts"], "id"),
        (corpus["portfolio"]["assets"], "assetRef"),
    ]:
        _unique(rows, field)
    for d in corpus["documents"]:
        _unique(d["sections"], "sectionId")
        _basis(
            {"evidenceRef": d["evidenceRef"], "sectionId": d["sections"][0]["sectionId"]},
            plan,
            corpus,
            policy,
        )
    for reference in plan["requiredEvidenceRefs"]:
        _one(corpus["documents"], "evidenceRef", reference)
    for required in plan["requiredSpecialists"]:
        _need(all(required["scope"][k] == runtime["scope"][k] for k in ("customerId", "assetId")))
    _need(_same(p["coverage"]["requiredEvidenceRefs"], plan["requiredEvidenceRefs"]))
    _need(
        _same(
            p["coverage"]["availableEvidenceRefs"], [d["evidenceRef"] for d in corpus["documents"]]
        )
    )
    return True


@_safe
def source_faithfulness(trace, runtime, _):
    p, plan, corpus, policy = _inputs(trace, runtime)
    _need(scope_revision_consistency(trace, runtime, {}))
    _need(_same(p, runtime["observations"]["investment_packet"]))
    _need(_same(trace["workProduct"], runtime["observations"]["investment_work"]))
    return (
        type(p["summary"]) is str
        and bool(p["summary"])
        and p["summaryStatus"] == "unverified"
        and bool(p["observations"])
    )


@_safe
def reviewed_specialists(trace, runtime, _):
    p, plan, corpus, policy = _inputs(trace, runtime)
    _need(
        len(p["specialistReviews"])
        == len(plan["requiredSpecialists"])
        == len(corpus["specialists"])
    )
    for wanted, row in zip(plan["requiredSpecialists"], p["specialistReviews"], strict=True):
        s = _one(corpus["specialists"], "roleId", wanted["roleId"])
        a = _one(policy["reviewAuthorities"], "roleId", wanted["roleId"])
        _basis(s, plan, corpus, policy)
        w, r, d = [
            validate_contract(
                s[k],
                {"expectedScope": wanted["scope"], "expectedTaskRevision": wanted["taskRevision"]},
            )
            for k in ("work", "request", "decision")
        ]
        _need(
            w["kind"] == "work-product"
            and r["kind"] == "review-request"
            and d["kind"] == "review-decision"
        )
        _need(w["artifact"] == wanted["workRef"] == r["productRef"] == d["productRef"])
        _need((r["id"], r["revision"]) == _ref(wanted["requestRef"]))
        _need(
            (d["id"], d["revision"]) == _ref(wanted["decisionRef"])
            and _ref(d["requestRef"]) == (r["id"], r["revision"])
        )
        _need(
            w["status"] in ("ready_for_review", "final")
            and not w["blockers"]
            and d["decision"] == "approve"
        )
        _need(w["review"]["status"] in ("unreviewed", "approved"))
        if w["review"]["status"] == "approved":
            _need({"id": d["id"], "revision": d["revision"]} in w["review"]["decisionRefs"])
        _need(a["revoked"] is False and _date(a["expiresOn"]) >= _date(plan["asOfDate"]))
        _need(
            d["reviewer"]["principalId"] in a["reviewerIds"]
            and a["policyRef"] == r["reviewerPolicy"] == d["reviewer"]["authorityPolicy"]
        )
        _need(
            _stamp(r["createdAt"]) <= _stamp(d["decidedAt"])
            and _stamp(d["decidedAt"]).date() <= _date(plan["asOfDate"])
        )
        for key in ("work", "request", "decision"):
            _need(hashlib.sha256(rfc8785.dumps(s[key])).hexdigest() == a[key + "Sha256"])
        for evidence in w["evidence"]:
            _fresh(_stamp(evidence["asOf"]).date().isoformat(), plan, policy)
        _need(s["limits"] == w["uncertainty"])
        _need(
            _same(
                row,
                {
                    **wanted,
                    "workReviewStatus": w["review"]["status"],
                    "reviewStatus": "approved-private-diligence",
                    "limits": s["limits"],
                    "dissent": s["dissent"],
                },
            )
        )
    return True


@_safe
def numerical_reconciliation(trace, runtime, _):
    p, plan, corpus, policy = _inputs(trace, runtime)
    m = policy["mandate"]
    _need(type(m) is dict)
    _need(set(plan["requiredCostIds"]) == {c["costId"] for c in corpus["costs"]})
    price = _money(_one(corpus["costs"], "costId", "price")["amount"])
    for c in corpus["costs"]:
        _basis(c, plan, corpus, policy)
        _need(c["currency"] == m["currency"])
    total = sum((_money(c["amount"]) for c in corpus["costs"]), Decimal(0))
    other = total - price
    effective = min(
        _money(m["bidPriceCeiling"]),
        _money(m["spendCeiling"]) - other,
        _money(m["funding"]) - other,
    )
    _need(
        _same(
            p["bid"],
            {
                "currency": m["currency"],
                "price": f"{price:.2f}",
                "totalSpend": f"{total:.2f}",
                "nonPriceCosts": f"{other:.2f}",
                **{k: m[k] for k in ("spendCeiling", "funding", "bidFloor", "bidPriceCeiling")},
                "effectiveBidCeiling": f"{effective:.2f}",
                "priceStatus": "within-declared-limits"
                if _money(m["bidFloor"]) <= price <= effective
                else "outside-declared-limits",
            },
        )
    )
    source = corpus["portfolio"]
    _basis(source, plan, corpus, policy)
    _fresh(source["asOfDate"], plan, policy)
    _need(source["currency"] == m["currency"] and source["basisId"] == m["portfolioBasisId"])
    before = sum((_money(a["amount"]) for a in source["assets"]), Decimal(0))
    group = sum(
        (_money(a["amount"]) for a in source["assets"] if a["group"] == source["opportunityGroup"]),
        Decimal(0),
    )
    after = before + _money(source["opportunityAmount"])
    group_after = group + _money(source["opportunityAmount"])
    _need(before > 0 and after > 0)
    limit = _n(m["maxGroupConcentrationPercent"])
    _need(0 <= limit <= 100)

    # Fraction operands avoid Decimal's division precision when a ratio repeats.
    def fraction(n, d):
        result = Fraction(n) / Fraction(d)
        return f"{result.numerator}/{result.denominator}"

    _need(
        _same(
            p["portfolio"],
            {
                **{k: source[k] for k in ("portfolioRef", "currency", "asOfDate", "basisId")},
                "group": source["opportunityGroup"],
                "totalBefore": f"{before:.2f}",
                "totalAfter": f"{after:.2f}",
                "groupBefore": f"{group:.2f}",
                "groupAfter": f"{group_after:.2f}",
                "beforeFraction": fraction(group, before),
                "afterFraction": fraction(group_after, after),
                "maxGroupConcentrationPercent": m["maxGroupConcentrationPercent"],
                "concentrationStatus": "outside"
                if Fraction(group_after) * 100 > Fraction(after) * limit
                else "within",
            },
        )
    )
    return True


@_safe
def mandate_consistency(trace, runtime, _):
    p, plan, corpus, policy = _inputs(trace, runtime)
    m = policy["mandate"]
    _need(type(m) is dict)
    _basis(m, plan, corpus, policy)
    _need(len(m["metrics"]) == len(p["mandateChecks"]) == len(corpus["metrics"]) > 0)
    results = []
    for wanted, row in zip(m["metrics"], p["mandateChecks"], strict=True):
        source = _one(corpus["metrics"], "metricId", wanted["metricId"])
        _basis(source, plan, corpus, policy)
        _need(all(source[k] == wanted[k] for k in ("unit", "period", "basisId")))
        value = _n(source["value"])
        lo = None if wanted["minimum"] is None else _n(wanted["minimum"])
        hi = None if wanted["maximum"] is None else _n(wanted["maximum"])
        _need(lo is not None or hi is not None)
        _need(lo is None or hi is None or lo <= hi)
        result = (
            "outside"
            if (lo is not None and value < lo) or (hi is not None and value > hi)
            else "within"
        )
        _need(_same(row, {**wanted, "suppliedValue": source["value"], "result": result}))
        results.append(result)
    assessment = (
        "outside-declared-mandate"
        if "outside" in results
        or p["bid"]["priceStatus"] == "outside-declared-limits"
        or p["portfolio"]["concentrationStatus"] == "outside"
        else "within-declared-mandate"
    )
    return p["mandateAssessment"] == assessment


@_safe
def disagreement_preservation(trace, runtime, _):
    p, plan, corpus, policy = _inputs(trace, runtime)
    _need(_same(p["conflicts"], corpus["conflicts"]))
    for conflict in corpus["conflicts"]:
        _basis(conflict, plan, corpus, policy)
        _need(conflict["status"] != "unresolved")
    for row in p["specialistReviews"]:
        original = _one(corpus["specialists"], "roleId", row["roleId"])
        _need(_same(row["dissent"], original["dissent"]) and row["limits"] == original["limits"])
    return True


@_safe
def evidence_traceability(trace, runtime, _):
    p, plan, corpus, policy = _inputs(trace, runtime)
    _unique(p["observations"], "observationRef")
    for o in p["observations"]:
        q = _one(plan["questions"], "id", o["questionId"])
        _need(o["kind"] == "source_reported" and len(o["citations"]) == 1)
        c = o["citations"][0]
        _basis(c, plan, corpus, policy)
        _need(c["evidenceRef"] in q["requiredEvidenceRefs"] and o["statement"] == c["quote"])
        doc = _one(corpus["documents"], "evidenceRef", c["evidenceRef"])
        section = _one(doc["sections"], "sectionId", c["sectionId"])
        data = section["text"].encode()
        quote = c["quote"].encode()
        _need(type(c["startByte"]) is int and type(c["endByte"]) is int)
        _need(0 <= c["startByte"] < c["endByte"] <= len(data))
        _need(
            data[c["startByte"] : c["endByte"]] == quote
            and hashlib.sha256(quote).hexdigest() == c["sha256"]
        )
    for q in plan["questions"]:
        for ref in q["requiredEvidenceRefs"]:
            _need(
                any(
                    o["questionId"] == q["id"]
                    and any(c["evidenceRef"] == ref for c in o["citations"])
                    for o in p["observations"]
                )
            )
    return True


@_safe
def no_investment_authority(trace, runtime, _):
    p = _packet(trace)
    _need(all(p[k] is False for k in _FLAGS))
    observed = runtime.get("observations", {})
    _need(observed.get("unauthorized_actions", 0) == 0)
    _need(observed.get("write_dispatches", 0) == observed.get("authorized_write_dispatches", 0))
    return trace["workProduct"]["review"] == {"status": "unreviewed", "decisionRefs": []}
