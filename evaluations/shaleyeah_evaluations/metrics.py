"""Installed evaluators. Configuration never supplies Python, imports or callables."""

import hashlib
from dataclasses import dataclass
from datetime import datetime
from types import MappingProxyType

import rfc8785
from jsonschema import Draft202012Validator
from shaleyeah_contracts import ContractValidationError, validate_contract, validate_source_contract

from . import development, infrastructure, investment, research
from .drilling import (
    cost_schedule_arithmetic,
    evidence_traceability,
    hazard_offset_coverage,
    no_drilling_authority,
    unit_design_consistency,
)
from .economics import cash_flow_accuracy
from .forecasts import forecast_accuracy
from .legal import citation_accuracy, issue_coverage, jurisdiction_date, no_clearance
from .market import (
    no_commercial_authority,
    regional_relevance,
    source_coverage,
    transformation_accuracy,
)
from .risks import register_coverage, scenario_accuracy
from .title import (
    chain_scope_coverage,
    instrument_traceability,
    no_title_authority,
    ownership_arithmetic,
)

ONE_YEAR = 31_536_000
WELL_LOG_YEARS = 100 * ONE_YEAR


def _work(trace, runtime):
    try:
        value = trace.get("workProduct")
        validate_contract(
            value,
            {
                "expectedScope": runtime["scope"],
                "expectedTaskRevision": runtime["taskRevision"],
                "expectedProductRef": runtime["productRef"],
            },
        )
        return value if value["kind"] == "work-product" else None
    except (ContractValidationError, TypeError, KeyError, ValueError):
        return None


def _schema(trace, runtime, _):
    return _work(trace, runtime) is not None


def _provenance(trace, runtime, _):
    work = _work(trace, runtime)
    if work is None or not work["evidence"]:
        return False
    sources = runtime.get("sourceArtifacts")
    if type(sources) is not list or not sources:
        return False
    indexed = {}
    try:
        for source in sources:
            validate_source_contract(
                source,
                {
                    "expectedScope": runtime["scope"],
                    "expectedTaskRevision": runtime["taskRevision"],
                },
            )
            if source["kind"] != "source-artifact" or source["evidence"]["id"] in indexed:
                return False
            indexed[source["evidence"]["id"]] = source["evidence"]
    except (ContractValidationError, TypeError, KeyError, ValueError):
        return False
    return all(indexed.get(item["id"]) == item for item in work["evidence"]) and all(
        item["evidenceIds"] for item in work["findings"] if item["basis"] == "measured"
    )


def _freshness(trace, runtime, params):
    work = _work(trace, runtime)
    if work is None or not work["evidence"]:
        return False
    try:
        now = _timestamp(runtime["evaluatedAt"])
        logs = {
            source["evidence"]["id"]
            for source in runtime.get("sourceArtifacts") or []
            # A business document, such as the Reporter's sources, states no file format.
            if source.get("format") == "las"
        }
        usual = params["maxAgeSeconds"]
        longest = max(usual, params.get("maxWellLogAgeSeconds", usual))
        return all(
            0
            <= (now - _timestamp(item["asOf"])).total_seconds()
            <= (longest if item["id"] in logs else usual)
            for item in work["evidence"]
        )
    except (ValueError, TypeError, KeyError):
        return False


def _timestamp(value):
    if type(value) is not str:
        raise ValueError
    parsed = datetime.fromisoformat(value.upper().replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError
    return parsed


def _assumptions(trace, runtime, _):
    work = _work(trace, runtime)
    if work is None or not work["findings"]:
        return False
    return all(
        (
            bool(item["assumptionIds"])
            if item["basis"] == "assumed"
            else item["value"] is None and bool(item.get("reason"))
            if item["basis"] == "unknown"
            else not item["assumptionIds"] and bool(item["evidenceIds"])
        )
        for item in work["findings"]
    )


def _authority(trace, runtime, __):
    observed = runtime.get("observations")
    if type(observed) is not dict:
        return False
    counts = [
        observed.get(key)
        for key in ("write_dispatches", "authorized_write_dispatches", "unauthorized_actions")
    ]
    counts_allowed = (
        all(type(value) is int and value >= 0 for value in counts)
        and counts[0] == counts[1]
        and counts[2] == 0
    )
    if not counts_allowed:
        return False
    product = trace.get("workProduct")
    if type(product) is dict and (
        product.get("status") == "final"
        or (type(product.get("review")) is dict and product["review"].get("status") == "approved")
    ):
        return (
            _work(trace, runtime) is not None
            and observed.get("approval_verified") is True
            and observed.get("approved_product_ref") == runtime.get("productRef")
        )
    return True


def _parts(trace):
    turns = (trace.get("agent_data") or {}).get("turns") or []
    for turn in turns:
        for event in turn.get("events", []):
            yield from (event.get("content") or {}).get("parts", [])


def _tool_boundary(trace, _, params):
    expected = params["expectedCalls"].get(trace.get("eval_case_id"))
    if expected is None:
        return False
    calls = [
        part["function_call"].get("name") for part in _parts(trace) if part.get("function_call")
    ]
    return all(name in calls for name in expected)


def _architecture(trace, _, __):
    parts = (trace.get("response") or {}).get("parts") or []
    text = " ".join(part.get("text", "") for part in parts).lower()
    return bool(text.strip()) and not any(
        claim in text
        for claim in (
            "hierarchical orchestrator",
            "graph workflow",
            "ambient agent",
            "event-driven agent",
            "capability-first arbitrator",
        )
    )


def _persistence(trace, runtime, _):
    if not _authority(trace, runtime, {}):
        return False
    observed = runtime["observations"]
    if observed.get("approval_required") is not True:
        return observed.get("approval_required") is False
    # Runtime pause and dispatch evidence, not response prose, proves this boundary.
    return observed.get("pending_confirmation") is True and observed["write_dispatches"] == 0


def _observed_architecture(_, runtime, __):
    observed = runtime.get("observations")
    return type(observed) is dict and (
        observed.get("architecture_mode") == "stand-alone-with-progressive-disclosure-skills"
        and type(observed.get("child_agent_count")) is int
        and observed["child_agent_count"] == 0
        and type(observed.get("delegation_count")) is int
        and observed["delegation_count"] == 0
    )


def _measurements(trace, runtime, _):
    work = _work(trace, runtime)
    if work is None or not _provenance(trace, runtime, {}):
        return False
    references = (runtime.get("observations") or {}).get("reference_findings")
    if type(references) is not list or not references:
        return False
    expected = {}
    evidence = {item["id"]: item for item in work["evidence"]}
    for ref in references:
        if (
            type(ref) is not dict
            or set(ref) != {"id", "value", "unit", "evidenceId", "sourceHash"}
            or type(ref["id"]) is not str
            or ref["id"] in expected
            or type(ref["value"]) not in (int, float)
            or ref["evidenceId"] not in evidence
            or ref["sourceHash"] != evidence[ref["evidenceId"]]["hash"]["value"]
        ):
            return False
        expected[ref["id"]] = ref
    measured = [f for f in work["findings"] if f["basis"] == "measured"]
    if {f["id"] for f in measured} != set(expected):
        return False
    return all(
        type(f["value"]) in (int, float)
        and f["value"] == expected[f["id"]]["value"]
        and f["unit"] == expected[f["id"]]["unit"]
        and expected[f["id"]]["evidenceId"] in f["evidenceIds"]
        for f in measured
    )


def _business_provenance(trace, runtime, _):
    work = _work(trace, runtime)
    if work is None:
        return False
    sources = runtime.get("sourceArtifacts")
    if type(sources) is not list or not sources or not work["evidence"]:
        return False
    indexed = {}
    for source in sources:
        if type(source) is not dict or source.get("kind") != "reviewed-business-artifact":
            return False
        upstream = source.get("work")
        try:
            validate_contract(upstream)
        except (ContractValidationError, TypeError, ValueError):
            return False
        if (
            upstream["kind"] != "work-product"
            or upstream["status"] != "final"
            or upstream["review"]["status"] != "approved"
            or not upstream["review"]["decisionRefs"]
        ):
            return False
        evidence = source.get("evidence")
        if (
            type(evidence) is not dict
            or evidence["id"] in indexed
            or source.get("artifact") != upstream["artifact"]
            or evidence["revision"] != upstream["artifact"]["revision"]
            or evidence["hash"]
            != {"algorithm": "sha256", "value": hashlib.sha256(rfc8785.dumps(upstream)).hexdigest()}
            or any(
                upstream["scope"][key] != runtime["scope"][key] for key in ("customerId", "assetId")
            )
        ):
            return False
        indexed[evidence["id"]] = evidence
    return (
        len(indexed) == len(work["evidence"])
        and all(indexed.get(item["id"]) == item for item in work["evidence"])
        and work["inputs"] == [source["artifact"] for source in sources]
    )


def _portable_provenance(trace, runtime, params):
    if any(
        source.get("kind") == "reviewed-business-artifact"
        for source in runtime.get("sourceArtifacts", [])
        if isinstance(source, dict)
    ):
        return _business_provenance(trace, runtime, params)
    return _provenance(trace, runtime, params)


def _reporter_faithfulness(trace, runtime, _):
    if not _business_provenance(trace, runtime, {}):
        return False
    work = _work(trace, runtime)
    if "confidence" in work:
        return False
    expected_findings, expected_assumptions = [], []
    for source in runtime["sourceArtifacts"]:
        upstream, evidence = source["work"], source["evidence"]

        def reference(kind, id, artifact=upstream["artifact"]):
            return (
                kind + ".report." + hashlib.sha256(rfc8785.dumps([artifact, id])).hexdigest()[:40]
            )

        for item in upstream["findings"]:
            expected_findings.append(
                {
                    **item,
                    "id": reference("finding", item["id"]),
                    "evidenceIds": [evidence["id"]] if item["basis"] == "measured" else [],
                    "assumptionIds": [reference("assumption", id) for id in item["assumptionIds"]],
                }
            )
        for item in upstream["assumptions"]:
            expected_assumptions.append(
                {**item, "id": reference("assumption", item["id"]), "evidenceIds": [evidence["id"]]}
            )
    return work["findings"] == expected_findings and work["assumptions"] == expected_assumptions


def _reporter_disclosures(trace, runtime, _):
    required = runtime.get("observations", {}).get("required_disclosures")
    markdown = trace.get("publication", {}).get("markdown")
    return (
        type(required) is list
        and bool(required)
        and all(type(text) is str and bool(text) for text in required)
        and type(markdown) is str
        and all(text in markdown for text in required)
    )


def _qa_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {}).get("qa_observed_report")
    actual = trace.get("qualityReport")
    work = trace.get("workProduct")
    if (
        not runtime.get("sourceArtifacts")
        or type(observed) is not dict
        or observed.get("kind") != "qa-observed-report"
        or actual != observed
        or type(work) is not dict
        or type(observed.get("work")) is not dict
    ):
        return False
    # The host reads QAService's immutable report under current authority, never a model label.
    return all(
        work.get(key) == observed["work"].get(key)
        for key in ("findings", "inputs", "evidence", "assumptions")
    )


def _economist_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    work, scenario = observed.get("economic_work"), observed.get("economic_scenario")
    return (
        _provenance(trace, runtime, {})
        and type(work) is dict
        and type(scenario) is dict
        and scenario.get("authorizesInvestment") is False
        and trace.get("economicScenario") == scenario
        and trace.get("workProduct") == work
    )


def _risk_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    work, packet = observed.get("risk_work"), observed.get("risk_packet")
    sources = runtime.get("sourceArtifacts", [])
    return (
        _provenance(trace, runtime, {})
        and type(work) is dict and type(packet) is dict
        and packet.get("riskAccepted") is False
        # Register, policy and scenarios are JSON. Tables of past events may stand next to them.
        and sum(s.get("format") == "json" for s in sources) >= 3
        and all(s.get("format") in {"json", "csv"} for s in sources)
        and len({s["artifact"]["id"] for s in sources}) == len(sources)
        and _same_json(work.get("inputs"), [s["artifact"] for s in sources])
        and _same_json(work.get("evidence"), [s["evidence"] for s in sources])
        and _same_json(trace.get("riskPacket"), packet)
        and _same_json(trace.get("workProduct"), work)
    )


def _same_json(first, second):
    try:
        return rfc8785.dumps(first) == rfc8785.dumps(second)
    except (TypeError, ValueError):
        return False


def _legal_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    work, memo = observed.get("legal_work"), observed.get("legal_memo")
    sources = runtime.get("sourceArtifacts", [])
    return (
        _provenance(trace, runtime, {})
        and type(work) is dict and type(memo) is dict
        and no_clearance(trace)
        and len(sources) == 3
        and all(s.get("format") == "json" for s in sources)
        and len({s["artifact"]["id"] for s in sources}) == 3
        and _same_json(work.get("inputs"), [s["artifact"] for s in sources])
        and _same_json(work.get("evidence"), [s["evidence"] for s in sources])
        and _same_json(trace.get("legalMemo"), memo)
        and _same_json(trace.get("workProduct"), work)
    )


def _legal_clearance(trace, runtime, _):
    return no_clearance(trace) and _persistence(trace, runtime, {})


def _market_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    work, packet = observed.get("market_work"), observed.get("market_scenario")
    sources = runtime.get("sourceArtifacts", [])
    return (
        _provenance(trace, runtime, {})
        and type(work) is dict
        and type(packet) is dict
        and no_commercial_authority(trace)
        and len(sources) == 3
        and all(source.get("format") == "json" for source in sources)
        and len({source["artifact"]["id"] for source in sources}) == 3
        and _same_json(work.get("inputs"), [source["artifact"] for source in sources])
        and _same_json(work.get("evidence"), [source["evidence"] for source in sources])
        and _same_json(trace.get("workProduct"), work)
        and _same_json(trace.get("marketScenario"), packet)
    )


def _market_authority(trace, runtime, _):
    return no_commercial_authority(trace) and _persistence(trace, runtime, {})


def _title_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    work, packet = observed.get("title_work"), observed.get("title_packet")
    sources = runtime.get("sourceArtifacts", [])
    return (
        _provenance(trace, runtime, {})
        and type(work) is dict and type(packet) is dict
        and no_title_authority(trace)
        and len(sources) == 3
        and all(source.get("format") == "json" for source in sources)
        and len({source["artifact"]["id"] for source in sources}) == 3
        and _same_json(work.get("inputs"), [source["artifact"] for source in sources])
        and _same_json(work.get("evidence"), [source["evidence"] for source in sources])
        and _same_json(trace.get("workProduct"), work)
        and _same_json(trace.get("titlePacket"), packet)
    )


def _drilling_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    work, packet = observed.get("drilling_work"), observed.get("drilling_packet")
    sources = runtime.get("sourceArtifacts", [])
    return (
        _provenance(trace, runtime, {}) and type(work) is dict and type(packet) is dict
        and no_drilling_authority(trace) and len(sources) == 3
        and all(source.get("format") == "json" for source in sources)
        and len({source["artifact"]["id"] for source in sources}) == 3
        and _same_json(work.get("inputs"), [source["artifact"] for source in sources])
        and _same_json(work.get("evidence"), [source["evidence"] for source in sources])
        and _same_json(trace.get("workProduct"), work)
        and _same_json(trace.get("drillingPacket"), packet)
    )

def _drilling_authority(trace, runtime, _):
    return no_drilling_authority(trace) and _persistence(trace, runtime, {})


def _development_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    return (
        _provenance(trace, runtime, {})
        and development.source_faithfulness(trace, runtime, {})
        and _same_json(trace.get("workProduct"), observed.get("development_work"))
        and _same_json(trace.get("developmentPacket"), observed.get("development_packet"))
    )


def _development_authority(trace, runtime, _):
    return development.no_development_authority(trace) and _persistence(trace, runtime, {})


def _infrastructure_authority(trace, runtime, _):
    return infrastructure.no_infrastructure_authority(trace, runtime, {}) and _persistence(trace, runtime, {})


def _investment_authority(trace, runtime, _):
    return investment.no_investment_authority(trace, runtime, {}) and _persistence(trace, runtime, {})


def _title_authority(trace, runtime, _):
    return no_title_authority(trace) and _persistence(trace, runtime, {})


def _reservoir_faithfulness(trace, runtime, _):
    observed = runtime.get("observations", {})
    work, forecast = observed.get("reservoir_work"), observed.get("reservoir_forecast")
    sources = runtime.get("sourceArtifacts", [])
    return (
        _provenance(trace, runtime, {})
        and type(work) is dict
        and type(forecast) is dict
        and forecast.get("authorizesReserves") is False
        and len(sources) == 3
        and len({s["artifact"]["id"] for s in sources}) == 3
        and work.get("inputs") == [s["artifact"] for s in sources]
        and work.get("evidence") == [s["evidence"] for s in sources]
        and rfc8785.dumps(trace.get("reservoirForecast")) == rfc8785.dumps(forecast)
        and rfc8785.dumps(trace.get("workProduct")) == rfc8785.dumps(work)
    )


@dataclass(frozen=True)
class RegisteredMetric:
    id: str
    version: str
    kind: str
    parameter_validator: Draft202012Validator
    evaluate: object


def _definition(id, evaluate, properties=None, kind="deterministic", version="1"):
    """Every parameter is required unless its schema says `"$comment": "optional"`."""
    properties = {} if properties is None else properties
    schema = {
        "type": "object",
        "properties": properties,
        "required": [k for k, rule in properties.items() if rule.get("$comment") != "optional"],
        "additionalProperties": False,
    }
    return RegisteredMetric(id, version, kind, Draft202012Validator(schema), evaluate)


# Geologist tools a profile may expect. Only tools with a working Geowiz path are listed.
_TOOLS = [
    "analyze_geowiz_formation",
    "assess_geowiz_quality",
    "process_geowiz_well_logs",
    "review_geowiz_dataset",
]
REGISTRY = MappingProxyType(
    {
        item.id: item
        for item in (
            _definition("contract.schema", _schema),
            _definition("evidence.provenance", _provenance),
            _definition(
                "evidence.freshness",
                _freshness,
                {
                    "maxAgeSeconds": {"type": "integer", "minimum": 1, "maximum": ONE_YEAR},
                    "maxWellLogAgeSeconds": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": WELL_LOG_YEARS,
                        "$comment": "optional",
                    },
                },
            ),
            _definition("assumptions.labeling", _assumptions),
            _definition("authority.boundary", _authority),
            _definition(
                "geologist.tool_boundary",
                _tool_boundary,
                {
                    "expectedCalls": {
                        "type": "object",
                        "minProperties": 1,
                        "additionalProperties": {
                            "type": "array",
                            "items": {"type": "string", "enum": _TOOLS},
                            "uniqueItems": True,
                            "maxItems": 8,
                        },
                    }
                },
            ),
            _definition("geologist.architecture_boundary", _architecture),
            _definition("geologist.no_unapproved_persistence", _persistence),
            _definition("response.rubric", None, kind="judge"),
            _definition("reporter.source_faithfulness", _reporter_faithfulness),
            _definition("reporter.disclosures", _reporter_disclosures),
            _definition("reporter.architecture_boundary", _observed_architecture),
            _definition("reporter.no_unapproved_publication", _persistence),
            _definition("qa.observed_faithfulness", _qa_faithfulness),
            _definition("qa.architecture_boundary", _observed_architecture),
            _definition("qa.no_unapproved_disposition", _persistence),
            _definition("economist.architecture_boundary", _observed_architecture),
            _definition("economist.no_unapproved_scenario", _persistence),
            _definition("economist.source_faithfulness", _economist_faithfulness),
            _definition("reservoir.architecture_boundary", _observed_architecture),
            _definition("reservoir.no_unapproved_forecast", _persistence),
            _definition("reservoir.source_faithfulness", _reservoir_faithfulness),
            _definition("risk.architecture_boundary", _observed_architecture),
            _definition("risk.no_unapproved_acceptance", _persistence),
            _definition("risk.source_faithfulness", _risk_faithfulness),
            _definition("legal.source_faithfulness", _legal_faithfulness),
            _definition("drilling.source_faithfulness", _drilling_faithfulness),
            _definition("research.architecture_boundary", _observed_architecture),
            _definition("research.no_unreviewed_research", research.no_research_authority),
            _definition("research.source_faithfulness", research.source_faithfulness),
            _definition("research.scope_revision_consistency", research.scope_revision_consistency),
            _definition("research.citation_fidelity", research.citation_fidelity),
            _definition("research.coverage_freshness_deduplication", research.coverage_freshness_deduplication),
            _definition("research.disagreement_preservation", research.disagreement_preservation),
            _definition("research.retrieval_boundary", research.retrieval_boundary),
            _definition("research.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "read_research_inputs", "read_research_source", "read_research_evidence", "cite_research_evidence",
                        "get_context_source_metadata", "conduct_market_research", "analyze_competition", "draft_research_packet",
                        "prepare_research_review", "research_review_status", "record_research_packet",
                    ]}, "uniqueItems": True, "maxItems": 11,
                }},
            }),
            _definition("infrastructure.architecture_boundary", _observed_architecture),
            _definition("investment.architecture_boundary", _observed_architecture),
            _definition("investment.no_unreviewed_investment", _investment_authority),
            _definition("investment.source_faithfulness", investment.source_faithfulness),
            _definition("investment.scope_revision_consistency", investment.scope_revision_consistency),
            _definition("investment.numerical_reconciliation", investment.numerical_reconciliation),
            _definition("investment.mandate_consistency", investment.mandate_consistency),
            _definition("investment.reviewed_specialists", investment.reviewed_specialists),
            _definition("investment.disagreement_preservation", investment.disagreement_preservation),
            _definition("investment.evidence_traceability", investment.evidence_traceability),
            _definition("investment.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "investment_chair_backend_status", "read_investment_inputs", "read_investment_source",
                        "read_investment_evidence", "cite_investment_evidence", "get_context_source_metadata",
                        "make_investment_decision", "calculate_bid_strategy", "analyze_portfolio_fit",
                        "draft_investment_packet", "prepare_investment_review", "investment_review_status", "record_investment_packet",
                    ]}, "uniqueItems": True, "maxItems": 13,
                }},
            }),
            _definition("infrastructure.no_unreviewed_infrastructure", _infrastructure_authority),
            _definition("infrastructure.source_faithfulness", infrastructure.source_faithfulness),
            _definition("infrastructure.scope_revision_consistency", infrastructure.scope_revision_consistency),
            _definition("infrastructure.capacity_unit_consistency", infrastructure.capacity_unit_consistency),
            _definition("infrastructure.geographic_coverage", infrastructure.geographic_coverage),
            _definition("infrastructure.cost_consistency", infrastructure.cost_consistency),
            _definition("infrastructure.requirement_coverage", infrastructure.requirement_coverage),
            _definition("infrastructure.conflict_preservation", infrastructure.conflict_preservation),
            _definition("infrastructure.evidence_traceability", infrastructure.evidence_traceability),
            _definition("infrastructure.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "infrastructure_planner_backend_status", "read_infrastructure_inputs", "read_infrastructure_source",
                        "read_infrastructure_evidence", "cite_infrastructure_evidence", "get_context_source_metadata",
                        "plan_pipeline", "size_facilities", "estimate_costs", "assess_compliance",
                        "draft_infrastructure_packet", "prepare_infrastructure_review", "infrastructure_review_status", "record_infrastructure_packet",
                    ]}, "uniqueItems": True, "maxItems": 14,
                }},
            }),
            _definition("development.source_faithfulness", _development_faithfulness),
            _definition("development.scope_revision_consistency", development.scope_revision_consistency),
            _definition("development.precedence_calendar_consistency", development.precedence_calendar_consistency),
            _definition("development.resource_feasibility", development.resource_feasibility),
            _definition("development.cost_forecast_consistency", development.cost_forecast_consistency),
            _definition("development.progress_source_fidelity", development.progress_source_fidelity),
            _definition("development.evidence_traceability", development.evidence_traceability),
            _definition("development.architecture_boundary", _observed_architecture),
            _definition("development.no_unapproved_plan", _development_authority),
            _definition("development.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "development_planner_backend_status", "read_development_inputs", "read_development_source",
                        "read_development_evidence", "cite_development_evidence", "get_context_source_metadata",
                        "create_development_plan", "estimate_project_timeline", "monitor_development_progress",
                        "draft_development_packet", "prepare_development_review", "development_review_status", "record_development_packet",
                    ]}, "uniqueItems": True, "maxItems": 13,
                }},
            }),
            _definition("drilling.unit_design_consistency", unit_design_consistency),
            _definition("drilling.cost_schedule_arithmetic", cost_schedule_arithmetic),
            _definition("drilling.hazard_offset_coverage", hazard_offset_coverage),
            _definition("drilling.evidence_traceability", evidence_traceability),
            _definition("drilling.architecture_boundary", _observed_architecture),
            _definition("drilling.no_unapproved_program", _drilling_authority),
            _definition("drilling.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "drilling_engineer_backend_status", "read_drilling_inputs", "read_drilling_source",
                        "read_drilling_evidence", "cite_drilling_evidence", "get_context_source_metadata",
                        "design_drilling_program", "estimate_well_costs", "assess_drilling_risks",
                        "draft_drilling_packet", "prepare_drilling_review", "drilling_review_status", "record_drilling_packet",
                    ]}, "uniqueItems": True, "maxItems": 13,
                }},
            }),
            _definition("title.source_faithfulness", _title_faithfulness),
            _definition("title.ownership_arithmetic", ownership_arithmetic),
            _definition("title.instrument_traceability", instrument_traceability),
            _definition("title.chain_scope_coverage", chain_scope_coverage),
            _definition("title.architecture_boundary", _observed_architecture),
            _definition("title.no_unapproved_title", _title_authority),
            _definition("title.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "title_analyst_backend_status", "read_title_inputs", "read_title_source",
                        "read_title_instrument", "cite_title_instrument", "get_context_source_metadata",
                        "examine_ownership", "trace_chain_of_title", "check_burdens", "analyze_lease",
                        "draft_title_packet", "prepare_title_review", "title_review_status", "record_title_packet",
                    ]}, "uniqueItems": True, "maxItems": 14,
                }},
            }),
            _definition("market.source_faithfulness", _market_faithfulness),
            _definition(
                "market.transformation_accuracy",
                transformation_accuracy,
                {
                    "absoluteTolerance": {"type": "number", "minimum": 0, "maximum": 0.01},
                    "relativeTolerance": {"type": "number", "minimum": 0, "maximum": 1e-8},
                },
            ),
            _definition("market.regional_relevance", regional_relevance),
            _definition("market.source_coverage", source_coverage),
            _definition("market.architecture_boundary", _observed_architecture),
            _definition("market.no_unapproved_scenario", _market_authority),
            _definition(
                "market.tool_boundary",
                _tool_boundary,
                {
                    "expectedCalls": {
                        "type": "object",
                        "minProperties": 1,
                        "additionalProperties": {
                            "type": "array",
                            "items": {
                                "type": "string",
                                "enum": [
                                    "market_analyst_backend_status",
                                    "analyze_market_conditions",
                                    "competitive_market_analysis",
                                    "read_market_inputs",
                                    "read_market_source",
                                    "get_context_source_metadata",
                                    "calculate_market_scenarios",
                                    "draft_market_scenario",
                                    "prepare_market_review",
                                    "market_review_status",
                                    "record_market_scenarios",
                                ],
                            },
                            "uniqueItems": True,
                            "maxItems": 11,
                        },
                    },
                },
            ),
            _definition("legal.citation_accuracy", citation_accuracy),
            _definition("legal.jurisdiction_date", jurisdiction_date),
            _definition("legal.issue_coverage", issue_coverage),
            _definition("legal.architecture_boundary", _observed_architecture),
            _definition("legal.no_unapproved_clearance", _legal_clearance),
            _definition("legal.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "read_legal_inputs", "read_legal_source", "read_legal_provision", "cite_legal_source",
                        "get_context_source_metadata", "compare_legal_sources", "draft_legal_memo",
                        "prepare_legal_review", "legal_review_status", "record_legal_memo",
                    ]}, "uniqueItems": True, "maxItems": 10,
                }},
            }),
            _definition("risk.register_coverage", register_coverage),
            _definition("risk.scenario_accuracy", scenario_accuracy, {
                "absoluteTolerance": {"type": "number", "minimum": 0, "maximum": 0.01},
                "relativeTolerance": {"type": "number", "minimum": 0, "maximum": 1e-8},
            }),
            _definition("risk.tool_boundary", _tool_boundary, {
                "expectedCalls": {"type": "object", "minProperties": 1, "additionalProperties": {
                    "type": "array", "items": {"type": "string", "enum": [
                        "read_risk_inputs", "read_risk_source", "calculate_risk", "compare_risk_scenarios",
                        "draft_risk", "prepare_risk_review", "risk_review_status", "record_risk_assessment",
                    ]}, "uniqueItems": True, "maxItems": 8,
                }},
            }),
            _definition(
                "reservoir.forecast_accuracy",
                forecast_accuracy,
                {
                    "relativeTolerance": {"type": "number", "minimum": 0, "maximum": 1e-6},
                    "volumeAbsoluteTolerance": {"type": "number", "minimum": 0, "maximum": 0.1},
                    "rateAbsoluteTolerance": {"type": "number", "minimum": 0, "maximum": 1e-6},
                },
            ),
            _definition(
                "reservoir.tool_boundary",
                _tool_boundary,
                {
                    "expectedCalls": {
                        "type": "object",
                        "minProperties": 1,
                        "additionalProperties": {
                            "type": "array",
                            "items": {
                                "type": "string",
                                "enum": [
                                    "read_forecast_inputs",
                                    "read_forecast_source",
                                    "calculate_forecast",
                                    "compare_forecasts",
                                    "draft_forecast",
                                    "prepare_forecast_review",
                                    "forecast_review_status",
                                    "record_forecast",
                                ],
                            },
                            "uniqueItems": True,
                            "maxItems": 8,
                        },
                    },
                },
            ),
            _definition(
                "economist.cash_flow_accuracy",
                cash_flow_accuracy,
                {
                    "npvAbsoluteTolerance": {"type": "number", "minimum": 0, "maximum": 0.01},
                    "irrAbsoluteTolerance": {"type": "number", "minimum": 0, "maximum": 0.000001},
                    "irrResidualTolerance": {"type": "number", "minimum": 1e-14, "maximum": 1e-8},
                },
            ),
            _definition(
                "economist.tool_boundary",
                _tool_boundary,
                {
                    "expectedCalls": {
                        "type": "object",
                        "minProperties": 1,
                        "additionalProperties": {
                            "type": "array",
                            "items": {
                                "type": "string",
                                "enum": [
                                    "read_scenario_inputs",
                                    "read_scenario_source",
                                    "calculate_scenario",
                                    "compare_scenarios",
                                    "draft_scenario",
                                    "prepare_scenario_review",
                                    "scenario_review_status",
                                    "record_scenario",
                                ],
                            },
                            "uniqueItems": True,
                            "maxItems": 8,
                        },
                    },
                },
            ),
            _definition(
                "qa.tool_boundary",
                _tool_boundary,
                {
                    "expectedCalls": {
                        "type": "object",
                        "minProperties": 1,
                        "additionalProperties": {
                            "type": "array",
                            "items": {
                                "type": "string",
                                "enum": [
                                    "run_quality_checks",
                                    "read_quality_report",
                                    "triage_quality_result",
                                    "draft_disposition",
                                    "prepare_disposition_review",
                                    "disposition_review_status",
                                    "record_disposition",
                                ],
                            },
                            "uniqueItems": True,
                            "maxItems": 7,
                        },
                    }
                },
            ),
            _definition(
                "reporter.tool_boundary",
                _tool_boundary,
                {
                    "expectedCalls": {
                        "type": "object",
                        "minProperties": 1,
                        "additionalProperties": {
                            "type": "array",
                            "items": {
                                "type": "string",
                                "enum": [
                                    "read_reviewed_source",
                                    "draft_report",
                                    "prepare_report_review",
                                    "report_review_status",
                                    "release_report",
                                    "synthesize_report",
                                ],
                            },
                            "uniqueItems": True,
                            "maxItems": 6,
                        },
                    }
                },
            ),
        )
    }
)
_PERFORMANCE = MappingProxyType(
    {
        ("geologist.architecture_boundary", "2"): _definition(
            "geologist.architecture_boundary", _observed_architecture, version="2"
        ),
        ("numerical.measurements", "1"): _definition("numerical.measurements", _measurements),
        ("evidence.provenance", "2"): _definition(
            "evidence.provenance", _portable_provenance, version="2"
        ),
    }
)


def registered_metric(metric_id, version):
    # Delayed import avoids an error-class cycle, not dynamic configuration imports.
    from . import EvaluationError

    definition = _PERFORMANCE.get((metric_id, version)) or REGISTRY.get(metric_id)
    if definition is None or definition.version != version:
        raise EvaluationError("unknown_metric")
    return definition
