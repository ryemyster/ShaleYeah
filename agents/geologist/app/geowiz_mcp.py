"""Source-linked Geologist tools using the separately installed MCP client."""

import json
import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from shaleyeah_employee.agent import without_text_copy
from shaleyeah_employee.review import draft_submitter
from shaleyeah_employee.tool_arguments import read_argument
from shaleyeah_mcp import MCPClientError, call_tool, load_mcp_config

EVALUATION = "eval.geologist"


def backend_config():
    return load_mcp_config("GEOWIZ", "http://127.0.0.1:3001/mcp")


class GeologyFinding(BaseModel):
    """What you write. Geowiz adds the evidence, what it measured and what the source cannot show."""

    model_config = ConfigDict(extra="forbid")

    finding_type: Literal["formation", "well-log", "quality-assessment", "seismic", "general"]
    title: str = Field(description="The finding in one sentence")
    summary: str = Field(description="What the tool results show, and what follows from them")
    confidence: float = Field(ge=0, le=1, description="Your own estimate. Nobody has calibrated it")
    data_source: str = Field(description="The `id` of the task's source that the finding rests on")
    assumptions: list[str] = Field(description="What you take for granted. Empty if nothing")
    uncertainty: str = Field(description="What is not known or not checked")


def _words(finding: GeologyFinding) -> dict[str, Any]:
    return {
        "findingType": finding.finding_type,
        "title": finding.title,
        "summary": finding.summary,
        "confidence": finding.confidence,
        "dataSource": finding.data_source,
        "assumptions": finding.assumptions,
        "uncertainty": finding.uncertainty,
    }


def _draft(task_id: str, task_revision: str, finding: GeologyFinding, revision: str) -> dict[str, Any]:
    task = {"id": task_id, "revision": task_revision}
    return {"taskRef": task, "finding": _words(finding), "revision": revision}


def _given(**options: Any) -> dict[str, Any]:
    """Only what the caller set, so that Geowiz never sees a value that nobody chose."""
    return {name: value for name, value in options.items() if value is not None}


def _review_input(text: str, *, density: bool) -> dict[str, Any]:
    """Validate explicit scenario fields before any credential resolution."""
    try:
        if len(text) > 2048:
            raise ValueError
        def pairs(items):
            result = {}
            for key, value in items:
                if key in result:
                    raise ValueError
                result[key] = value
            return result
        value = json.loads(text, object_pairs_hook=pairs)
        fields = {"matrixDensity", "fluidDensity", "unit", "basis"} if density else {"value", "basis"}
        if type(value) is not dict or set(value) != fields:
            raise ValueError
        if type(value["basis"]) is not str or not 1 <= len(value["basis"].strip()) <= 256:
            raise ValueError
        numbers = ("matrixDensity", "fluidDensity") if density else ("value",)
        for field in numbers:
            number = value[field]
            if type(number) not in (int, float) or not math.isfinite(number):
                raise ValueError
            if (density and number <= 0) or (not density and not 0 <= number <= 1):
                raise ValueError
        if density and value["unit"] not in ("g/cm3", "kg/m3"):
            raise ValueError
        return value
    except (ValueError, TypeError, OverflowError, RecursionError):
        raise MCPClientError("invalid_assumptions", "user_action") from None


class GeologistTools:
    def __init__(self, backend, *, expected_profile=None, events=None, context_hooks=None):
        self.backend, self.events = backend, events
        self._expected_profile = expected_profile
        self._submit = draft_submitter(
            self._call,
            ("draft_finding", ("work", "finding")),
            evaluation=EVALUATION,
            context_hooks=context_hooks,
        )

    async def _call(self, name, arguments):
        options = {"events": self.events} if self.events is not None else {}
        return without_text_copy(await call_tool(self.backend, name, arguments, **options))

    async def _require_expected_model(self):
        """Geowiz may add a note from a model. It has to be the one that this employee was set up with."""
        if not self._expected_profile:
            raise MCPClientError("invalid_configuration", "user_action")
        found = await self._call("get_model_profile", {})
        payload = found.get("structuredContent") or {}
        if payload.get("success") is not True or payload.get("analysis") != self._expected_profile:
            raise MCPClientError("model_binding_mismatch", "user_action")

    async def analyze_geowiz_formation(
        self,
        file_path: str,
        formations: list[str] | None = None,
        density_assumptions_json: str | None = None,
        review_confidence_json: str | None = None,
    ) -> dict[str, Any]:
        """Review approved LAS observations; geology and model notes remain unreviewed.

        file_path: The `id` of a source of the task, or the file name or path that the user gave.
        formations: Names from the request. They label the answer; the log is not searched for them.
        density_assumptions_json: Explicit matrixDensity, fluidDensity, unit (g/cm3
            or kg/m3), and basis. Omit to use declared LAS density parameters.
        review_confidence_json: Optional reviewer value (0-1) and basis; not measured
            model confidence. Never substitute a default for missing calibration.
        """
        density, confidence = density_assumptions_json, review_confidence_json
        arguments = _given(
            filePath=file_path,
            formations=formations,
            densityAssumptions=density and _review_input(density, density=True),
            reviewConfidence=confidence and _review_input(confidence, density=False),
        )
        await self._require_expected_model()
        return await self._call("analyze_formation", arguments)

    async def assess_geowiz_quality(
        self, file_path: str, completeness_threshold: float | None = None
    ) -> dict[str, Any]:
        """Measure how complete an approved LAS log is. Accuracy cannot be measured from a log alone.

        file_path: The `id` of a source of the task, or the file name or path that the user gave.
        completeness_threshold: Share of samples (0-1) that the user asked for. Omit it if nobody named one.
        """
        wanted = completeness_threshold
        thresholds = None if wanted is None else {"completeness": wanted}
        return await self._call("assess_quality", _given(filePath=file_path, thresholds=thresholds))

    async def process_geowiz_well_logs(
        self, file_path: str, cursor: str | None = None, page_size: int | None = None
    ) -> dict[str, Any]:
        """List the curves of an approved LAS log with their statistics, without inferring formations or pay.

        file_path: The `id` of a source of the task, or the file name or path that the user gave.
        """
        return await self._call(
            "process_well_logs", _given(filePath=file_path, cursor=cursor, pageSize=page_size)
        )

    async def review_geowiz_dataset(
        self,
        file_path: str,
        layer: str | None = None,
        cursor: str | None = None,
        page_size: int | None = None,
    ) -> dict[str, Any]:
        """Describe an approved map, table, database, feed, DLIS or WITSML log, or SEG-Y file.

        Returns layers with rows, fields, units, gaps, ranges, reference system and extent, and never
        an interpretation.
        file_path: The `id` of a source of the task, or the file name or path that the user gave.
        layer: Only the layer, table or sheet with this exact name.
        """
        return await self._call(
            "review_dataset",
            _given(filePath=file_path, layer=layer, cursor=cursor, pageSize=page_size),
        )

    async def draft_geowiz_finding(
        self, task_id: str, task_revision: str, finding: GeologyFinding, work_revision: str = "r1"
    ) -> dict[str, Any]:
        """Show the work that a reviewer would get for this finding. Submits and approves nothing."""
        written, refusal = read_argument(GeologyFinding, finding)
        return refusal or await self._call(
            "draft_finding", _draft(task_id, task_revision, written, work_revision)
        )

    async def prepare_geowiz_review(
        self,
        task_id: str,
        task_revision: str,
        finding: GeologyFinding,
        work_revision: str = "r1",
        expected_head: str | None = None,
    ) -> dict[str, Any]:
        """Submit this finding to the enrolled reviewer, with the work that Geowiz writes for it now. Approves nothing.

        work_revision: new for every submission, for example r2 after r1.
        expected_head: the packetDigest of the submission that this one replaces. Omit it for the first.
        """
        written, refusal = read_argument(GeologyFinding, finding)
        return refusal or await self._submit(
            _draft(task_id, task_revision, written, work_revision), expected_head
        )

    async def get_geowiz_review_status(self, review_id: str | None = None) -> dict[str, Any]:
        """Read scoped restart-safe state; cannot inspect human-only evidence or decide."""
        return await self._call("get_review_status", _given(reviewId=review_id))

    async def save_geowiz_finding(
        self, review_id: str, packet_digest: str, grant_id: str
    ) -> dict[str, Any]:
        """Save only the exact approved private finding.

        Take all three values from get_geowiz_review_status once it says approved. Never take or ask them
        from a person. A confirmation in the chat cannot create a grant.
        """
        return await self._call(
            "save_finding",
            {"reviewId": review_id, "packetDigest": packet_digest, "grantId": grant_id},
        )
