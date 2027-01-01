"""Bounded business-state adapter around ADK; the backend owns review and execution."""

from __future__ import annotations

import json
import os
from collections.abc import Awaitable, Callable
from typing import Any

from shaleyeah_mcp import MCPClientConfig, MCPClientError, call_tool

from .context import ContextError

_NOT_SUBMITTED = "This was not submitted, because the work is not complete."
_COMPLETE_IT = (
    " You can complete your part yourself: read the evidence, copy words from it for each question and document in `missing`, "
    "and submit all answers again."
)
_WRITTEN_BY_THE_EMPLOYEE = {"missingQuestionIds", "missingCitedEvidenceRefs", "missingCitedInstrumentRefs"}
_USED_REVISION = (
    "This one was not submitted. Other work already has this work_revision. Submit it again with a new work_revision, for "
    "example r2 after r1."
)


class EmployeeReviewSupervisor:
    """Resume exactly one protected local save from its durable backend checkpoint.

    A trusted host constructs this with its employee MCP credential. Human decisions
    use the backend's separately authenticated operator API, never this agent interface.
    No native confirmation boolean, model prose or client-supplied scope grants access.
    """

    def __init__(self, backend: MCPClientConfig, *, execution_tool: str, client=call_tool):
        if (
            not isinstance(execution_tool, str)
            or not execution_tool
            or len(execution_tool) > 128
            or not all(c.islower() or c.isdigit() or c == "_" for c in execution_tool)
        ):
            raise MCPClientError("invalid_configuration", "user_action")
        self.execution_tool = execution_tool
        self.backend = backend
        self.client = client

    async def _call(self, name: str, arguments: dict[str, Any]):
        result = await self.client(self.backend, name, arguments)
        payload = result.get("structuredContent") or {}
        if (
            result.get("isError")
            or payload.get("success") is not True
            or type(payload.get("analysis")) is not dict
        ):
            raise MCPClientError("review_blocked", "user_action")
        return payload["analysis"]

    async def prepare(self, candidate: dict[str, Any], *, expected_head: str | None):
        """Submit exact draft/context/eval/action snapshots; backend verifies the evidence."""
        receipt = await self._call(
            "prepare_review", {"candidate": candidate, "expectedHead": expected_head}
        )
        # The owner's policy may have approved it at once; the backend says so and checks it again.
        by_policy = receipt.get("state") == "approved" and receipt.get("approver") == "policy"
        if not by_policy and (receipt.get("state") != "awaiting-review" or receipt.get("grantId")):
            raise MCPClientError("invalid_review_checkpoint", "user_action")
        return receipt

    async def checkpoint(self, review_id: str | None = None):
        """Read the current scoped checkpoint, including revised/rejected outcomes."""
        receipt = await self._call(
            "get_review_status", {"reviewId": review_id} if review_id else {}
        )
        if (review_id is not None and receipt.get("reviewId") != review_id) or receipt.get(
            "state"
        ) not in (
            "awaiting-review",
            "changes-requested",
            "approved",
            "completed",
            "rejected",
        ):
            raise MCPClientError("invalid_review_checkpoint", "user_action")
        return receipt

    async def resume(self, review_id: str):
        """Revalidate at the executing backend and execute only the bound reviewed operation once."""
        receipt = await self.checkpoint(review_id)
        if receipt["state"] != "approved":
            return receipt
        if type(receipt.get("grantId")) is not str or type(receipt.get("packetDigest")) is not str:
            raise MCPClientError("invalid_review_checkpoint", "user_action")
        result = await self._call(
            self.execution_tool,
            {key: receipt[key] for key in ("reviewId", "packetDigest", "grantId")},
        )
        if result.get("stored") is not True:
            raise MCPClientError("review_blocked", "user_action")
        return {**receipt, "state": "completed", "outcome": result}


def parse_candidate(text: str) -> dict[str, Any]:
    """Read the JSON object of a role whose model still copies its draft. New roles use `submit_draft`.

    A repeated key or a number such as NaN could mean one thing here and another at the backend.
    """

    def pairs(items):
        if len({key for key, _ in items}) != len(items):
            raise ValueError
        return dict(items)

    def constant(_value):
        raise ValueError

    try:
        if len(text.encode()) > 1_000_000:
            raise ValueError
        candidate = json.loads(text, object_pairs_hook=pairs, parse_constant=constant)
        if type(candidate) is not dict:
            raise ValueError
        json.dumps(candidate, allow_nan=False)  # 1e999 reads as infinity
    except (AttributeError, ValueError, TypeError, RecursionError):
        raise MCPClientError("invalid_arguments", "user_action") from None
    return candidate


def _missing(drafted: dict[str, Any], parts: tuple[str, ...]) -> dict[str, Any]:
    """What the backend's own draft says is missing, by name. The blockers of the work name only the kind."""
    return {
        name: value
        for part in parts
        if type(coverage := drafted[part].get("coverage")) is dict
        for name, value in coverage.items()
        if name.startswith("missing") and value
    }


def _what_now(missing: dict[str, Any]) -> str:
    """Who can complete the work. A model that read of both at once took its own quotes for the operator's part."""
    supplied = sorted(missing.keys() - _WRITTEN_BY_THE_EMPLOYEE)
    return (
        _NOT_SUBMITTED
        + (_COMPLETE_IT if missing.keys() & _WRITTEN_BY_THE_EMPLOYEE else "")
        + (f" Only the operator can supply {', '.join(supplied)}: name it to the person." if supplied else "")
    )


async def submit_draft(
    call: Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]],
    draft: tuple[str, dict[str, Any], tuple[str, ...]],
    *,
    evaluation: str,
    expected_head: str | None,
    context_hooks: Any | None,
) -> dict[str, Any]:
    """Submit what the backend drafts now, and keep the review with the task.

    A model names the work and never copies it: a copy costs thousands of tokens, and a changed one would
    be refused anyway. `draft` is the drafting tool, its arguments and the parts of its result that are
    submitted; one of them is `work`. `evaluation` names the role's checks. They have not run yet, and the backend asks for their
    result itself. The context comes from `context_hooks`, the role's runtime.
    """
    tool, arguments, parts = draft
    drafted = await call(tool, arguments)
    payload = drafted.get("structuredContent")
    if drafted.get("isError") or type(payload) is not dict or payload.get("success") is not True:
        return drafted  # The model gets the backend's own reason.
    work = payload.get("analysis")
    if type(work) is not dict or any(type(work.get(part)) is not dict for part in parts):
        raise MCPClientError("schema_mismatch", "user_action")
    if work["work"].get("status") == "blocked":
        reasons = {"code": "work_blocked", "blockers": work["work"].get("blockers")}
        missing = _missing(work, parts)
        refusal = {"success": False, "blocker": reasons, "error_type": "user_action", "whatNow": _what_now(missing)}
        if missing:
            refusal["missing"] = missing
        return {"isError": True, "structuredContent": refusal}
    candidate = {part: work[part] for part in parts}
    candidate["evaluations"] = [
        {"id": evaluation, "revision": "not-run", "result": "pending", "failures": []}
    ]
    if context_hooks is not None:
        try:
            candidate["context"] = await context_hooks.review_context(candidate["work"])
        except ContextError as error:
            if error.code != "revision_in_use":
                raise
            # The model can correct this itself. Before, it ended the turn, and the person got no answer.
            blocker = {"success": False, "blocker": {"code": error.code}, "error_type": "user_action"}
            return {"isError": True, "structuredContent": {**blocker, "whatNow": _USED_REVISION}}
    result = await call("prepare_review", {"candidate": candidate, "expectedHead": expected_head})
    if context_hooks is not None and not result.get("isError"):
        payload = result.get("structuredContent")
        if type(payload) is not dict or payload.get("success") is not True:
            raise MCPClientError("invalid_review_checkpoint", "user_action")
        await context_hooks.record_review(payload.get("analysis"))
    return result


def draft_submitter(
    call: Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]],
    draft: tuple[str, tuple[str, ...]],
    *,
    evaluation: str,
    context_hooks: Any | None,
) -> Callable[[dict[str, Any], str | None], Awaitable[dict[str, Any]]]:
    """`submit_draft` for one role. `draft` is its drafting tool and the parts that are submitted.

    A role's tools keep this function and not the context itself: ADK copies its tools, and the task's
    open store cannot be copied.
    """
    tool, parts = draft

    async def submit(arguments: dict[str, Any], expected_head: str | None) -> dict[str, Any]:
        return await submit_draft(
            call,
            (tool, arguments, parts),
            evaluation=evaluation,
            expected_head=expected_head,
            context_hooks=context_hooks,
        )

    return submit


def person_confirms_unless_policy(
    setting: str, status: Callable[[str], Awaitable[dict[str, Any]]]
) -> Callable[..., Awaitable[bool]]:
    """Whether the chat should pause for a person before a save. Pass it to a tool as `require_confirmation`.

    It always does, unless the owner turned policy saves on in the environment variable `setting`, and
    the backend's `status` says that a policy approved exactly this packet. The pause is not the
    authority either way: the backend checks the grant and the policy again when it saves.
    """

    async def person_confirms_save(review_id: str, packet_digest: str, grant_id: str) -> bool:
        del grant_id
        if os.getenv(setting) != "enabled":
            return True
        try:
            receipt = ((await status(review_id)).get("structuredContent") or {}).get("analysis")
        except MCPClientError:
            return True
        return not (
            type(receipt) is dict
            and receipt.get("approver") == "policy"
            and receipt.get("state") == "approved"
            and receipt.get("packetDigest") == packet_digest
        )

    return person_confirms_save
