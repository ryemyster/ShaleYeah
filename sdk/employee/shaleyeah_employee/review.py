"""Bounded business-state adapter around ADK; the backend owns review and execution."""

from __future__ import annotations

import os
from collections.abc import Awaitable, Callable
from typing import Any

from shaleyeah_mcp import MCPClientConfig, MCPClientError, call_tool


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
