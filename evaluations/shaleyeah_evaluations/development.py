"""Independent development-plan checks from original normalized inputs.

Fraction arithmetic, dependency traversal and half-open interval occupancy are rebuilt
here without backend imports or recorded-output gold. Supplied facts remain attested;
this verifier establishes neither oilfield validity nor professional acceptance.
"""

import hashlib
import re
from datetime import date
from fractions import Fraction
from functools import wraps
from urllib.parse import quote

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
        raise ValueError("invalid_supplied_development_basis")


def _same(a, b):
    return rfc8785.dumps(a) == rfc8785.dumps(b)


def _ref(value):
    _need(type(value) is dict and set(value) == {"id", "revision"})
    _need(
        all(type(v) is str and re.fullmatch(r"[A-Za-z0-9_.:/-]{1,128}", v) for v in value.values())
    )
    return value["id"], value["revision"]


def _number(value, *, signed=False):
    _need(
        type(value) is str
        and re.fullmatch(
            r"-?(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?"
            if signed
            else r"(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?",
            value,
        )
    )
    return Fraction(value)


def _ratio(value):
    return None if value is None else f"{value.numerator}/{value.denominator}"


def _unique(rows, key):
    values = [_ref(v[key]) if type(v[key]) is dict else v[key] for v in rows]
    _need(len(values) == len(set(values)))


def _ids(values):
    _need(type(values) is list and len(values) == len(set(values)))
    _need(all(type(v) is str and re.fullmatch(r"[A-Za-z0-9_.:/-]{1,128}", v) for v in values))
    return set(values)


def _date(value):
    _need(type(value) is str and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value))
    return date.fromisoformat(value)


def _inputs(runtime):
    observed = runtime["observations"]
    p, c, policy = (observed["development_" + key] for key in ("plan", "corpus", "policy"))
    _need(all(type(v) is dict and v["version"] == "0.1.0" for v in (p, c, policy)))
    for field in ("planRef", "projectRef", "inventoryRef", "forecastRef", "costRef"):
        _ref(p[field])
    _ref(c["corpusRef"])
    _ref(policy["policyRef"])
    _need(
        policy["costRounding"] == "half-up-cents"
        and policy["generationPolicy"] == "operator-priority-earliest-feasible"
    )
    _need(not policy["declaredConflicts"] and re.fullmatch(r"[A-Z]{3}", policy["currency"]))
    _need(all(_same(policy[k], p[k]) for k in ("planRef", "projectRef")))
    as_of, anchor = _date(p["asOfDate"]), _date(p["calendar"]["anchorDate"])
    _need(p["calendar"]["unit"] == "elapsed-day")
    _number(p["horizonDays"])
    _need(p["budget"] is not None and p["budget"]["currency"] == policy["currency"])
    _number(p["budget"]["amount"])
    _need(
        1 <= len(p["activities"]) <= 64
        and 1 <= len(p["options"]) <= 16
        and 1 <= len(p["phases"]) <= 64
        and 1 <= len(p["questions"]) <= 32
    )
    for rows, field in [
        (p["activities"], "activityId"),
        (p["options"], "optionRef"),
        (p["phases"], "phaseId"),
        (p["questions"], "id"),
        (policy["requirements"], "optionRef"),
        (c["resourceSets"], "resourceSetRef"),
        (c["rates"], "rateId"),
        (c["constraints"], "constraintId"),
        (c["documents"], "evidenceRef"),
    ]:
        _unique(rows, field)
    _need(
        len(c["resourceSets"]) <= 32
        and len(c["rates"]) <= 256
        and len(c["constraints"]) <= 128
        and 1 <= len(c["documents"]) <= 128
    )
    sections, byte_count = {}, 0
    for doc in c["documents"]:
        _need(all(_same(doc[k], p[k]) for k in ("projectRef", "planRef")))
        _need(doc["sourceStatus"] == "operator-attested" and _date(doc["asOfDate"]) <= as_of)
        _need(
            doc["kind"]
            in {"inventory", "forecast", "schedule", "quote", "constraint", "actuals", "policy"}
        )
        _need(1 <= len(doc["sections"]) <= 128)
        _unique(doc["sections"], "sectionId")
        for section in doc["sections"]:
            _need(type(section["text"]) is str and 1 <= len(section["text"]) <= 8192)
            raw = section["text"].encode()
            byte_count += len(raw)
            sections[(_ref(doc["evidenceRef"]), section["sectionId"])] = raw
    _need(byte_count <= 8_000_000)
    required = [_ref(v) for v in p["requiredEvidenceRefs"]]
    _need(
        required
        and len(required) == len(set(required))
        and set(required) <= {_ref(d["evidenceRef"]) for d in c["documents"]}
    )
    inventory, forecast = c["inventory"], c["forecast"]
    for row in (inventory, forecast):
        _need(
            _same(row["projectRef"], p["projectRef"])
            and row["reviewStatus"] == "operator-reviewed"
            and _date(row["asOfDate"]) <= as_of
        )
    _need(
        _same(inventory["inventoryRef"], p["inventoryRef"])
        and _same(forecast["inventoryRef"], p["inventoryRef"])
        and _same(forecast["forecastRef"], p["forecastRef"])
        and _same(c["costRef"], p["costRef"])
    )
    wells = [_ref(v) for v in inventory["wellRefs"]]
    forecast_wells = [_ref(v) for v in forecast["wellRefs"]]
    _need(
        type(p["wellCount"]) is int
        and 0 <= p["wellCount"] <= 1_000_000
        and len(wells) == p["wellCount"] == len(set(wells))
    )
    _need(len(forecast_wells) == len(set(forecast_wells)) and set(wells) == set(forecast_wells))
    activity_ids = {a["activityId"] for a in p["activities"]}
    for a in p["activities"]:
        _need(
            a["duration"]["unit"] == "elapsed-day"
            and a["phaseId"] in {v["phaseId"] for v in p["phases"]}
        )
        _number(a["duration"]["value"])
        _need(_ids(a["predecessorIds"]) <= activity_ids and len(a["resourceDemands"]) <= 64)
        _unique(a["resourceDemands"], "resourceId")
        _need(
            all(
                type(v["quantity"]) is int and 1 <= v["quantity"] <= 1_000_000
                for v in a["resourceDemands"]
            )
        )
        _need(all(_ref(w) in wells for w in a["wellRefs"]))
        _need(type(a["completionMilestone"]) is bool)
    _network(p["activities"])
    _need(
        {_ref(o["optionRef"]) for o in p["options"]}
        == {_ref(r["optionRef"]) for r in policy["requirements"]}
    )
    for o in p["options"]:
        req = next(r for r in policy["requirements"] if _same(r["optionRef"], o["optionRef"]))
        selected = _ids(o["activityIds"])
        _need(
            selected
            and selected == _ids(req["requiredActivityIds"]) == _ids(o["priorityActivityIds"])
            and selected <= activity_ids
        )
        acts = [a for a in p["activities"] if a["activityId"] in selected]
        _need(all(set(a["predecessorIds"]) <= selected for a in acts))
        _need({a["phaseId"] for a in acts} == _ids(req["requiredPhaseIds"]))
        _need(
            all(
                _ref(w) in wells and any(w in a["wellRefs"] for a in acts)
                for w in req["requiredWellRefs"]
            )
        )
        rate_ids = _ids(req["requiredRateIds"])
        _need(rate_ids and rate_ids <= {r["rateId"] for r in c["rates"]})
        _need(
            all(
                r["activityId"] is None or r["activityId"] in selected
                for r in c["rates"]
                if r["rateId"] in rate_ids
            )
        )
        constraints = _ids(o["constraintIds"])
        _need(
            constraints == _ids(req["requiredConstraintIds"])
            and constraints <= {v["constraintId"] for v in c["constraints"]}
        )
        resource_set = next(
            s for s in c["resourceSets"] if _same(s["resourceSetRef"], o["resourceSetRef"])
        )
        _need(
            all(
                d["resourceId"] in {r["resourceId"] for r in resource_set["resources"]}
                for a in acts
                for d in a["resourceDemands"]
            )
        )
    boundaries = 0
    for s in c["resourceSets"]:
        _need(len(s["resources"]) <= 64 and len(s["bookings"]) <= 256)
        _unique(s["resources"], "resourceId")
        for r in s["resources"]:
            _need(r["unit"] == "count" and len(r["windows"]) <= 256)
            prior = None
            for window in sorted(r["windows"], key=lambda w: _number(w["startDay"])):
                start, end = _number(window["startDay"]), _number(window["endDay"])
                _need(start < end and (prior is None or start >= prior))
                _need(type(window["capacity"]) is int and 0 <= window["capacity"] <= 1_000_000)
                prior = end
            boundaries += 2 * len(r["windows"])
        for booking in s["bookings"]:
            _need(
                booking["resourceId"] in {r["resourceId"] for r in s["resources"]}
                and _number(booking["startDay"]) < _number(booking["endDay"])
            )
            _need(type(booking["quantity"]) is int and 1 <= booking["quantity"] <= 1_000_000)
        boundaries += 2 * len(s["bookings"])
    _need(boundaries <= 512 and sum(len(o["activityIds"]) for o in p["options"]) <= 256)
    for rate in c["rates"]:
        _number(rate["rate"])
        _need(rate["currency"] == policy["currency"])
        activity = next((a for a in p["activities"] if a["activityId"] == rate["activityId"]), None)
        kind = rate["basisKind"]
        _need(kind in {"activity-day", "resource-day", "project-day", "fixed"})
        if kind in {"activity-day", "resource-day"}:
            _need(activity is not None)
        if kind == "resource-day":
            _need(
                rate["resourceId"] is not None
                and rate["perUnit"] == rate["resourceId"] + "-day"
                and any(v["resourceId"] == rate["resourceId"] for v in activity["resourceDemands"])
            )
        if kind in {"activity-day", "project-day"}:
            _need(rate["perUnit"] == "elapsed-day")
        if kind == "project-day":
            _need(rate["activityId"] is None)
        if kind == "fixed":
            _need(rate["perUnit"] == "item" and rate["fixedQuantity"] is not None)
            _number(rate["fixedQuantity"])
    for row in c["constraints"]:
        _need(
            row["state"] in {"operator-reported-ready", "blocked"}
            and row["kind"] in {"permit", "infrastructure", "general"}
        )
        _need(set(row["activityIds"]) <= activity_ids)
        if row["state"] == "operator-reported-ready":
            _need(row["notBeforeDay"] is not None and row["notAfterDay"] is not None)
        start = None if row["notBeforeDay"] is None else _number(row["notBeforeDay"])
        end = None if row["notAfterDay"] is None else _number(row["notAfterDay"])
        _need(start is None or end is None or start <= end)
    actuals = c["progress"]
    _need(
        _date(actuals["asOfDate"]) == as_of
        and len(actuals["activities"]) <= 64
        and len(actuals["metrics"]) <= 128
    )
    _unique(actuals["activities"], "activityId")
    _unique(actuals["metrics"], "metricId")
    _need(
        _ids(policy["requiredActualActivityIds"])
        <= {a["activityId"] for a in actuals["activities"]}
    )
    _need(_ids(policy["requiredReportedMetricIds"]) <= _ids(policy["reportedMetricIds"]))
    _need(set(policy["requiredReportedMetricIds"]) <= {m["metricId"] for m in actuals["metrics"]})
    cut = Fraction((as_of - anchor).days)
    for a in actuals["activities"]:
        _need(
            a["activityId"] in activity_ids
            and _date(a["asOfDate"]) == as_of
            and a["currency"] == policy["currency"]
        )
        percent = _number(a["reportedPercent"])
        _need(percent <= 100)
        start = None if a["actualStartDay"] is None else _number(a["actualStartDay"], signed=True)
        end = None if a["actualFinishDay"] is None else _number(a["actualFinishDay"], signed=True)
        _need(
            (start is None or start <= cut)
            and (end is None or (start is not None and start <= end <= cut and percent == 100))
        )
        if a["reportedCost"] is not None:
            _number(a["reportedCost"])
    for m in actuals["metrics"]:
        _need(m["metricId"] in policy["reportedMetricIds"] and _date(m["asOfDate"]) == as_of)
        if m["metricId"] in {"safety-incidents", "quality-rework"}:
            _need(m["unit"] == "count" and _number(m["value"]).denominator == 1)
    for row in [
        p["basis"],
        inventory,
        forecast,
        *p["activities"],
        *c["resourceSets"],
        *c["rates"],
        *c["constraints"],
        *actuals["activities"],
        *actuals["metrics"],
    ]:
        _need((_ref(row["evidenceRef"]), row["sectionId"]) in sections)
    return p, c, policy, sections


def _network(activities):
    finish, paths = {}, {}
    pending = list(activities)
    while pending:
        a = next(v for v in pending if set(v["predecessorIds"]) <= finish.keys())
        pending.remove(a)
        start, path = Fraction(0), []
        for dependency in a["predecessorIds"]:
            if finish[dependency] >= start:
                start, path = finish[dependency], paths[dependency]
        finish[a["activityId"]] = start + _number(a["duration"]["value"])
        paths[a["activityId"]] = [*path, a["activityId"]]
    longest, path = Fraction(0), []
    for a in activities:
        if finish[a["activityId"]] >= longest:
            longest, path = finish[a["activityId"]], paths[a["activityId"]]
    return longest, path


class _Budget:
    def __init__(self):
        self.left = 250000

    def charge(self, units):
        self.left -= units
        _need(self.left >= 0)


def _schedule(p, c, option, budget):
    acts = [a for a in p["activities"] if a["activityId"] in option["activityIds"]]
    by_id = {a["activityId"]: a for a in acts}
    resource_set = next(
        s for s in c["resourceSets"] if _same(s["resourceSetRef"], option["resourceSetRef"])
    )
    # Intervals are checked at their midpoint, separately from the backend's
    # event-point sweep. Every capacity or occupancy boundary partitions a cell.
    boundaries = {Fraction(0), _number(p["horizonDays"])}
    for r in resource_set["resources"]:
        for w in r["windows"]:
            boundaries.update([_number(w["startDay"]), _number(w["endDay"])])
    for b in resource_set["bookings"]:
        boundaries.update([_number(b["startDay"]), _number(b["endDay"])])
    positions, rows, blockers = {}, {}, []
    while len(rows) < len(acts):
        identifier = next(
            v
            for v in option["priorityActivityIds"]
            if v not in rows and set(by_id[v]["predecessorIds"]) <= rows.keys()
        )
        a = by_id[identifier]
        ready, latest, blocked = Fraction(0), _number(p["horizonDays"]), False
        for dep in a["predecessorIds"]:
            if positions[dep] is None:
                blocked = True
            else:
                ready = max(ready, positions[dep][1])
        for constraint in c["constraints"]:
            if (
                constraint["constraintId"] in option["constraintIds"]
                and identifier in constraint["activityIds"]
            ):
                blocked |= constraint["state"] == "blocked"
                if constraint["notBeforeDay"] is not None:
                    ready = max(ready, _number(constraint["notBeforeDay"]))
                if constraint["notAfterDay"] is not None:
                    latest = min(latest, _number(constraint["notAfterDay"]))
        duration = _number(a["duration"]["value"])
        selected = None
        candidates = sorted(
            {
                ready,
                *boundaries,
                *(v for pair in positions.values() if pair is not None for v in pair),
            }
        )
        budget.charge(len(candidates))
        for start in candidates:
            end = start + duration
            if blocked or start < ready or end > latest:
                continue
            fits = True
            for demand in a["resourceDemands"]:
                r = next(
                    r for r in resource_set["resources"] if r["resourceId"] == demand["resourceId"]
                )
                points = sorted(
                    {
                        start,
                        end,
                        *(b for b in boundaries if start < b < end),
                        *(
                            b
                            for pair in positions.values()
                            if pair is not None
                            for b in pair
                            if start < b < end
                        ),
                    }
                )
                for lo, hi in zip(points, points[1:], strict=False):
                    budget.charge(
                        1 + len(r["windows"]) + len(resource_set["bookings"]) + len(positions)
                    )
                    midpoint = (lo + hi) / 2
                    window = next(
                        (
                            w
                            for w in r["windows"]
                            if _number(w["startDay"]) <= midpoint < _number(w["endDay"])
                        ),
                        None,
                    )
                    if window is None:
                        fits = False
                        break
                    occupied = demand["quantity"] + sum(
                        b["quantity"]
                        for b in resource_set["bookings"]
                        if b["resourceId"] == r["resourceId"]
                        and _number(b["startDay"]) <= midpoint < _number(b["endDay"])
                    )
                    occupied += sum(
                        d["quantity"]
                        for key, pair in positions.items()
                        if pair is not None and pair[0] <= midpoint < pair[1]
                        for d in by_id[key]["resourceDemands"]
                        if d["resourceId"] == r["resourceId"]
                    )
                    if occupied > window["capacity"]:
                        fits = False
                        break
                if not fits:
                    break
            if fits:
                selected = start, end
                break
        positions[identifier] = selected
        if selected is None:
            blockers.append(
                {
                    "code": "constraint_or_predecessor_blocked" if blocked else "no_feasible_slot",
                    "evidenceRefs": [a["evidenceRef"], resource_set["evidenceRef"]],
                }
            )
        rows[identifier] = {
            "activityId": identifier,
            "phaseId": a["phaseId"],
            "durationDaysExact": _ratio(duration),
            "startDayExact": _ratio(None if selected is None else selected[0]),
            "finishDayExact": _ratio(None if selected is None else selected[1]),
            "resourceDemands": a["resourceDemands"],
        }
    finish = (
        max((v[1] for v in positions.values()), default=Fraction(0))
        if all(v is not None for v in positions.values())
        else None
    )
    return [rows[identifier] for identifier in option["activityIds"]], positions, blockers, finish


def _cents(value):
    scaled = value * 100
    whole, remainder = divmod(scaled.numerator, scaled.denominator)
    return whole + int(remainder * 2 >= scaled.denominator)


def _costs(p, c, policy, option, finish):
    requirement = next(
        r for r in policy["requirements"] if _same(r["optionRef"], option["optionRef"])
    )
    lines = []
    for identifier in requirement["requiredRateIds"]:
        rate = next(r for r in c["rates"] if r["rateId"] == identifier)
        activity = next((a for a in p["activities"] if a["activityId"] == rate["activityId"]), None)
        kind = rate["basisKind"]
        if kind == "project-day":
            quantity = finish
        elif kind == "fixed":
            quantity = _number(rate["fixedQuantity"])
        else:
            quantity = _number(activity["duration"]["value"])
            if kind == "resource-day":
                quantity *= next(
                    d["quantity"]
                    for d in activity["resourceDemands"]
                    if d["resourceId"] == rate["resourceId"]
                )
        amount = None if quantity is None else quantity * _number(rate["rate"])
        rounded = None if amount is None else _cents(amount)
        lines.append(
            {
                "rateId": identifier,
                "quantityExact": _ratio(quantity),
                "amountExact": _ratio(amount),
                "roundedAmountExact": _ratio(None if rounded is None else Fraction(rounded, 100)),
                "roundedCents": None if rounded is None else str(rounded),
                "evidenceRefs": [rate["evidenceRef"]],
            }
        )
    total = (
        None
        if any(v["roundedCents"] is None for v in lines)
        else sum(int(v["roundedCents"]) for v in lines)
    )
    budget = _number(p["budget"]["amount"])
    return {
        "currency": policy["currency"],
        "scope": "supplied quoted lines only",
        "lines": lines,
        "totalExact": _ratio(None if total is None else Fraction(total, 100)),
        "totalCents": None if total is None else str(total),
        "totalFormatted": None
        if total is None
        else f"{policy['currency']}{total // 100}.{total % 100:02d}",
        "budgetExact": _ratio(budget),
        "excessExact": None
        if total is None
        else _ratio(max(Fraction(0), Fraction(total, 100) - budget)),
    }


def _scenarios(p, c, policy):
    budget, result = _Budget(), []
    for option in p["options"]:
        acts = [a for a in p["activities"] if a["activityId"] in option["activityIds"]]
        lower, critical_path = _network(acts)
        rows, positions, blockers, finish = _schedule(p, c, option, budget)
        costs = _costs(p, c, policy, option, finish)
        if costs["excessExact"] not in (None, "0/1"):
            blockers.append(
                {"code": "budget_exceeded", "evidenceRefs": [p["basis"]["evidenceRef"]]}
            )
        phases = []
        for phase in p["phases"]:
            members = [a["activityId"] for a in acts if a["phaseId"] == phase["phaseId"]]
            if not members:
                continue
            assigned = [positions[v] for v in members]
            complete = all(v is not None for v in assigned)
            start = min(v[0] for v in assigned) if complete else None
            end = max(v[1] for v in assigned) if complete else None
            phases.append(
                {
                    **phase,
                    "activityIds": members,
                    "startDayExact": _ratio(start),
                    "finishDayExact": _ratio(end),
                    "spanDaysExact": _ratio(None if start is None else end - start),
                }
            )
        result.append(
            {
                "optionRef": option["optionRef"],
                "label": option["label"],
                "resourceSetRef": option["resourceSetRef"],
                "method": policy["generationPolicy"],
                "optimalityClaim": False,
                "status": "infeasible" if blockers else "feasible",
                "precedenceLowerBoundDays": _ratio(lower),
                "precedenceCriticalPathActivityIds": critical_path,
                "precedenceBasis": "dependency-only lower bound; resource/release constraints may extend completion",
                "activities": rows,
                "phases": phases,
                "milestones": [
                    {"activityId": v["activityId"], "finishDayExact": v["finishDayExact"]}
                    for v in rows
                    if next(a for a in acts if a["activityId"] == v["activityId"])[
                        "completionMilestone"
                    ]
                ],
                "finishDayExact": _ratio(finish),
                "horizonDaysExact": _ratio(_number(p["horizonDays"])),
                "costs": costs,
                "blockers": blockers,
            }
        )
    return result


def _progress(p, c, policy, scenarios):
    reports = {a["activityId"]: a for a in c["progress"]["activities"]}
    activities, subtotal = [], Fraction(0)
    for a in p["activities"]:
        row = reports.get(a["activityId"])
        if row and row["reportedCost"] is not None:
            subtotal += _number(row["reportedCost"])
        value = {
            "activityId": a["activityId"],
            "state": "reported" if row else "unreported",
            "evidenceRefs": [row["evidenceRef"]] if row else [],
        }
        for field, source in [
            ("reportedPercentExact", "reportedPercent"),
            ("actualStartDayExact", "actualStartDay"),
            ("actualFinishDayExact", "actualFinishDay"),
            ("reportedCostExact", "reportedCost"),
        ]:
            value[field] = (
                _ratio(_number(row[source], signed=source in {"actualStartDay", "actualFinishDay"}))
                if row and row[source] is not None
                else None
            )
        activities.append(value)
    metrics = []
    for identifier in policy["reportedMetricIds"]:
        row = next((m for m in c["progress"]["metrics"] if m["metricId"] == identifier), None)
        number = None
        if row:
            try:
                number = _number(row["value"])
            except ValueError:
                pass
        metrics.append(
            {
                "metricId": identifier,
                "state": "reported" if row else "unreported",
                "valueExact": _ratio(number),
                "valueText": row["value"] if row and number is None else None,
                "unit": row["unit"] if row else None,
                "evidenceRefs": [row["evidenceRef"]] if row else [],
                "independentlyVerified": False,
            }
        )
    comparisons = []
    for s in scenarios:
        rows = []
        planned_by_id = {a["activityId"]: a for a in s["activities"]}
        # Option membership order does not redefine the source report order.
        for activity in p["activities"]:
            a = planned_by_id.get(activity["activityId"])
            if a is None:
                continue
            report = reports.get(a["activityId"])
            lines = [
                line
                for line in s["costs"]["lines"]
                if any(
                    r["rateId"] == line["rateId"] and r["activityId"] == a["activityId"]
                    for r in c["rates"]
                )
            ]
            quoted = (
                sum((Fraction(v["roundedAmountExact"]) for v in lines), Fraction(0))
                if lines and all(v["roundedAmountExact"] is not None for v in lines)
                else None
            )
            row = {"activityId": a["activityId"]}
            for field in ("start", "finish"):
                actual = "actual" + field.title() + "Day"
                planned = field + "DayExact"
                row[field + "VarianceDaysExact"] = (
                    _ratio(_number(report[actual], signed=True) - Fraction(a[planned]))
                    if report and report[actual] is not None and a[planned] is not None
                    else None
                )
            row["completedQuotedCostVarianceExact"] = (
                _ratio(_number(report["reportedCost"]) - quoted)
                if report
                and report["reportedCost"] is not None
                and _number(report["reportedPercent"]) == 100
                and quoted is not None
                else None
            )
            rows.append(row)
        comparisons.append(
            {
                "optionRef": s["optionRef"],
                "basis": "Reported dates versus this scenario; completed activity costs versus supplied activity quote lines, excluding project overhead",
                "activities": rows,
            }
        )
    return {
        "asOfDate": p["asOfDate"],
        "asOfDayExact": _ratio(
            Fraction((_date(p["asOfDate"]) - _date(p["calendar"]["anchorDate"])).days)
        ),
        "activities": activities,
        "metrics": metrics,
        "knownReportedCostSubtotalExact": _ratio(subtotal),
        "completeActualCostExact": None,
        "costCoverage": "reported activity subtotal; complete project/overhead actuals not established",
        "scenarioComparisons": comparisons,
        "budgetVarianceExact": None,
        "budgetVarianceBasis": "Complete comparable project actuals and a time-phased budget are not established by these reports",
        "coverage": {
            "requiredActualActivityIds": policy["requiredActualActivityIds"],
            "reportedActivityIds": [
                a["activityId"] for a in activities if a["state"] == "reported"
            ],
            "unreportedActivityIds": [
                a["activityId"] for a in activities if a["state"] == "unreported"
            ],
        },
    }


@_safe
def scope_revision_consistency(trace, runtime, _):
    p, _, _, _ = _inputs(runtime)
    packet = trace["developmentPacket"]
    return (
        all(_same(packet[k], p[k]) for k in ("planRef", "projectRef", "asOfDate"))
        and _same(
            packet["basis"],
            {k: p[k] for k in ("inventoryRef", "forecastRef", "costRef", "calendar")},
        )
        and packet["status"] == "ready-for-review"
        and packet["exceptions"] == []
    )


@_safe
def precedence_calendar_consistency(trace, runtime, _):
    p, c, policy, _ = _inputs(runtime)
    actual = trace["developmentPacket"]["scenarios"]
    expected = _scenarios(p, c, policy)
    fields = (
        "optionRef",
        "label",
        "method",
        "optimalityClaim",
        "status",
        "precedenceLowerBoundDays",
        "precedenceCriticalPathActivityIds",
        "precedenceBasis",
        "activities",
        "phases",
        "milestones",
        "finishDayExact",
        "horizonDaysExact",
        "blockers",
    )
    return len(actual) == len(expected) and all(
        _same({k: a[k] for k in fields}, {k: e[k] for k in fields})
        for a, e in zip(actual, expected, strict=True)
    )


@_safe
def resource_feasibility(trace, runtime, _):
    p, c, policy, _ = _inputs(runtime)
    actual, expected = trace["developmentPacket"]["scenarios"], _scenarios(p, c, policy)
    return len(actual) == len(expected) and all(
        _same(
            {
                k: a[k]
                for k in ("resourceSetRef", "activities", "finishDayExact", "status", "blockers")
            },
            {
                k: e[k]
                for k in ("resourceSetRef", "activities", "finishDayExact", "status", "blockers")
            },
        )
        for a, e in zip(actual, expected, strict=True)
    )


@_safe
def cost_forecast_consistency(trace, runtime, _):
    p, c, policy, _ = _inputs(runtime)
    actual, expected = trace["developmentPacket"]["scenarios"], _scenarios(p, c, policy)
    return len(actual) == len(expected) and all(
        _same(a["costs"], e["costs"]) and _same(a["optionRef"], e["optionRef"])
        for a, e in zip(actual, expected, strict=True)
    )


@_safe
def progress_source_fidelity(trace, runtime, _):
    p, c, policy, _ = _inputs(runtime)
    return _same(
        trace["developmentPacket"]["progress"], _progress(p, c, policy, _scenarios(p, c, policy))
    )


@_safe
def evidence_traceability(trace, runtime, _):
    p, _, _, sections = _inputs(runtime)
    packet = trace["developmentPacket"]
    observations = packet["observations"]
    _need(type(observations) is list and 1 <= len(observations) <= 128)
    _unique(observations, "observationRef")
    questions, covered, cited = {q["id"] for q in p["questions"]}, set(), set()
    for row in observations:
        _need(
            set(row) == {"observationRef", "questionId", "kind", "statement", "citations"}
            and row["questionId"] in questions
        )
        _need(
            row["kind"] in {"observation", "question", "exception"}
            and type(row["statement"]) is str
            and 1 <= len(row["statement"]) <= 8192
        )
        _need(type(row["citations"]) is list and len(row["citations"]) <= 16)
        for cite in row["citations"]:
            _need(
                set(cite) == {"evidenceRef", "sectionId", "startByte", "endByte", "quote", "sha256"}
            )
            raw = sections[(_ref(cite["evidenceRef"]), cite["sectionId"])]
            start, end = cite["startByte"], cite["endByte"]
            _need(
                type(start) is int
                and type(end) is int
                and 0 <= start < end <= min(len(raw), 512000)
            )
            text = cite["quote"].encode()
            _need(raw[start:end] == text and hashlib.sha256(text).hexdigest() == cite["sha256"])
            covered.add(row["questionId"])
            cited.add(_ref(cite["evidenceRef"]))
    return (
        covered == questions
        and {_ref(v) for v in p["requiredEvidenceRefs"]} <= cited
        and _same(
            packet["coverage"],
            {
                "requiredEvidenceRefs": p["requiredEvidenceRefs"],
                "requiredQuestionIds": sorted(questions),
                "coveredQuestionIds": sorted(covered),
                "missingQuestionIds": [],
                "missingCitedEvidenceRefs": [],
            },
        )
    )


@_safe
def source_faithfulness(trace, runtime, _):
    p, c, policy, _ = _inputs(runtime)
    packet, work = trace["developmentPacket"], trace["workProduct"]
    scenarios = _scenarios(p, c, policy)
    progress = _progress(p, c, policy, scenarios)
    _need(
        no_development_authority(trace)
        and scope_revision_consistency(trace, runtime, {})
        and evidence_traceability(trace, runtime, {})
    )
    _need(_same(packet["scenarios"], scenarios) and _same(packet["progress"], progress))
    expected = []
    for s in scenarios:
        if s["finishDayExact"] is not None:
            expected.append((["schedule", s["optionRef"]], s["finishDayExact"], "elapsed-day"))
    for s in scenarios:
        if s["costs"]["totalExact"] is not None:
            expected.append(
                (["quoted-cost", s["optionRef"]], s["costs"]["totalExact"], policy["currency"])
            )
    expected.extend(
        (["scenario-status", s["optionRef"]], s["status"], "planning-option-status")
        for s in scenarios
    )
    expected.extend(
        (["phase-span", s["optionRef"], v["phaseId"]], v["spanDaysExact"], "elapsed-day")
        for s in scenarios
        for v in s["phases"]
        if v["spanDaysExact"] is not None
    )
    expected.extend(
        (["reported-progress", a["activityId"]], a["reportedPercentExact"], "percent")
        for a in progress["activities"]
        if a["reportedPercentExact"] is not None
    )
    expected.append(
        (["reported-cost-subtotal"], progress["knownReportedCostSubtotalExact"], policy["currency"])
    )
    expected.extend(
        (
            ["reported-metric", m["metricId"]],
            m["valueExact"] if m["valueExact"] is not None else m["valueText"],
            m["unit"],
        )
        for m in progress["metrics"]
        if m["state"] == "reported"
    )
    for s in progress["scenarioComparisons"]:
        for a in s["activities"]:
            for field, key, unit in [
                ("startVarianceDaysExact", "start-variance", "elapsed-day"),
                ("finishVarianceDaysExact", "finish-variance", "elapsed-day"),
                (
                    "completedQuotedCostVarianceExact",
                    "completed-quoted-cost-variance",
                    policy["currency"],
                ),
            ]:
                if a[field] is not None:
                    expected.append(([key, s["optionRef"], a["activityId"]], a[field], unit))
    expected.extend(
        (["observation", o["observationRef"]], o["statement"], "proposed-development-observation")
        for o in packet["observations"]
    )
    _need(
        work["status"] == "ready_for_review"
        and work["blockers"] == []
        and len(work["findings"]) == len(expected)
    )
    _need(work["review"] == {"status": "unreviewed", "decisionRefs": []})
    identity = hashlib.sha256(rfc8785.dumps(work["scope"])).hexdigest()
    assumption = "assumption.development." + identity
    encoded_revision = quote(work["artifact"]["revision"], safe="-_.!~*'()")
    _need(
        work["artifact"]
        == {
            "id": "work.development." + identity,
            "revision": work["artifact"]["revision"],
            "uri": f"urn:shaleyeah:development:{identity}:{encoded_revision}",
        }
    )
    _need(len(work["assumptions"]) == 1 and work["assumptions"][0]["id"] == assumption)
    sources = runtime["sourceArtifacts"]
    # The plan, the documents and the policy. A table of public records may stand beside them, and proves nothing.
    evidence_ids = [s["evidence"]["id"] for s in sources if s["format"] == "json"]
    _need(work["assumptions"][0]["evidenceIds"] == evidence_ids)
    _need(
        len(evidence_ids) == 3
        and {s["format"] for s in sources} <= {"json", "csv"}
        and _same(work["evidence"], [s["evidence"] for s in sources])
        and _same(work["inputs"], [s["artifact"] for s in sources])
    )
    for (identifier, value, unit), finding in zip(expected, work["findings"], strict=True):
        _need(
            finding["id"]
            == "finding.development." + hashlib.sha256(rfc8785.dumps(identifier)).hexdigest()
        )
        _need(
            finding["basis"] == "assumed"
            and _same(finding["value"], value)
            and finding["unit"] == unit
            and finding["evidenceIds"] == evidence_ids
            and finding["assumptionIds"] == [assumption]
        )
    return True


def no_development_authority(trace):
    try:
        packet = trace["developmentPacket"]
        fields = {
            "version",
            "planRef",
            "projectRef",
            "asOfDate",
            "basis",
            "scenarios",
            "progress",
            "coverage",
            "exceptions",
            "status",
            "reviewStatus",
            "operationalApproval",
            "capitalApproval",
            "professionalAcceptance",
            "adoptedPlan",
            "summary",
            "observations",
        }
        return (
            type(packet) is dict
            and set(packet) == fields
            and packet["reviewStatus"] == "unreviewed"
            and all(
                packet[field] is False
                for field in (
                    "operationalApproval",
                    "capitalApproval",
                    "professionalAcceptance",
                    "adoptedPlan",
                )
            )
            and all(s["optimalityClaim"] is False for s in packet["scenarios"])
        )
    except (KeyError, TypeError):
        return False
