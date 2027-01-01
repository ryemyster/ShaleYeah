"""What the tools of every role share. A role adds its own tools, with the words that a model reads."""

from __future__ import annotations

from typing import Any, ClassVar

from shaleyeah_mcp import MCPClientConfig, MCPClientError, call_tool

from .review import draft_submitter
from .tool_arguments import refuse_arguments

WAITING = (
    "Only the review system can decide this, and nobody in this conversation. Ask nobody here for an approval, "
    "a digest or a grant. This tool returns them once the review is approved."
)
NOT_CURRENT = (
    "This one was not submitted. An earlier submission may already be with the reviewer, even if its answer got "
    "lost: read the review status before you say what is submitted."
)

NOTHING_SUBMITTED = (
    "Nothing has been submitted for this task under this ID. So nothing is waiting or in the way: to submit, read the "
    "inputs, write the draft and submit it now. This says nothing about the reviewer: do not say that one is missing."
)

DRAFTED = (
    "This is only a draft. Nothing was submitted, and nobody has seen it. If the person asked you to submit it, do that now "
    "with the tool that prepares the review and the same arguments. It needs no further permission or input, because the "
    "reviewer decides afterwards. Only that tool's result has a reviewId."
)

NOT_THERE = (
    "These words do not stand in that section. Read the section again and copy them from there, without quotation marks "
    "or other signs of your own. The same words again will be refused again."
)


def without_text_copy(result: dict[str, Any]) -> dict[str, Any]:
    """A tool result as the model should get it. A server sends a success twice, as data and as text, and the
    second copy only costs tokens. The text of a failure stays, because it can be all there is."""
    payload = result.get("structuredContent")
    if result.get("isError") or type(payload) is not dict or payload.get("success") is not True:
        return result
    return {key: value for key, value in result.items() if key != "content"}


def _explain_waiting(result: dict[str, Any]) -> dict[str, Any]:
    """Say with the state itself who decides. Rules elsewhere did not keep a small model from asking the person
    in the chat for the review's IDs."""
    payload = result.get("structuredContent")
    receipt = payload.get("analysis") if type(payload) is dict else None
    if type(receipt) is not dict or receipt.get("state") != "awaiting-review":
        return result
    return {**result, "structuredContent": {**payload, "analysis": {**receipt, "whatNow": WAITING}}}


def explain_refusal(result: dict[str, Any], code: str, meaning: str) -> dict[str, Any]:
    """Say what a code means where a model took it for something else."""
    payload = result.get("structuredContent")
    blocker = payload.get("blocker") if type(payload) is dict else None
    if type(blocker) is not dict or blocker.get("code") != code:
        return result
    return {**result, "structuredContent": {**payload, "whatNow": meaning}}


def _explain_draft(result: dict[str, Any]) -> dict[str, Any]:
    """A small model took its own draft for a submission. The note stands before the draft, which can be long and stays as
    it is."""
    payload = result.get("structuredContent")
    if type(payload) is not dict or payload.get("success") is not True:
        return result
    return {**result, "structuredContent": {"success": True, "submitted": False, "whatNow": DRAFTED, **payload}}


def chosen_name(value: str | None) -> str | None:
    """An ID, or nothing. A small model writes "None" as a word where it means that there is none."""
    return None if value is None or value.strip().lower() in ("", "none", "null") else value


def chosen(name: str, values: list[str] | None) -> dict[str, list[str]]:
    """The argument for the things that a model chose, or none for all of them. It writes `["null"]` for "no choice"."""
    named = [value for value in ([values] if isinstance(values, str) else values or []) if chosen_name(value)]
    return {name: named} if named else {}


class RoleTools:
    """The connection of a role's tools to its server. ADK reads the public methods of a subclass as tools."""

    evaluation: ClassVar[str]
    """The evaluation that is asked for with every submission."""
    draft_tool: ClassVar[tuple[str, tuple[str, ...]]]
    """The server's drafting tool, and the parts of its result that are submitted."""

    def __init__(self, backend: MCPClientConfig, *, events: Any = None, context_hooks: Any = None):
        self.backend, self.events = backend, events
        self._draft_and_submit = draft_submitter(
            self._call, self.draft_tool, evaluation=self.evaluation, context_hooks=context_hooks
        )

    async def _call(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        options = {"events": self.events} if self.events is not None else {}
        try:
            result = without_text_copy(await call_tool(self.backend, name, arguments, **options))
            result = explain_refusal(result, "quote_unavailable", NOT_THERE)
            if name == "prepare_review":
                result = explain_refusal(result, "revision_mismatch", NOT_CURRENT)
            return _explain_draft(result) if name == self.draft_tool[0] else result
        except MCPClientError as error:
            # Nothing was sent, and the model can correct it. Any other failure is no matter of the arguments.
            if error.code != "invalid_input":
                raise
            return refuse_arguments(error.detail)

    async def _submit(self, arguments: dict[str, Any], expected_head: str | None) -> dict[str, Any]:
        """Submit what the server drafts now from `arguments`. The model never copies a draft."""
        return _explain_waiting(await self._draft_and_submit(arguments, chosen_name(expected_head)))

    async def _status(self, review_id: str | None = None) -> dict[str, Any]:
        arguments = {"reviewId": name} if (name := chosen_name(review_id)) else {}
        status = _explain_waiting(await self._call("get_review_status", arguments))
        return explain_refusal(status, "review_unavailable", NOTHING_SUBMITTED)

    async def _save(self, tool: str, review_id: str, packet_digest: str, grant_id: str) -> dict[str, Any]:
        """Ask the server to save exactly one approved packet. The server checks the grant, and not this code."""
        return await self._call(
            tool, {"reviewId": review_id, "packetDigest": packet_digest, "grantId": grant_id}
        )
