"""Checks an answer before a person reads it, with the same rules that grade a recorded one (#1192).

The rules are in `shaleyeah_evaluations.answers`. This says what they get to see in a live turn, and how a person sees the
result. The answer itself is stored as the model wrote it, with the result of the check beside it. It is never changed silently.
"""

from __future__ import annotations

import inspect
import logging
import re
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

from google.adk.tools import FunctionTool
from shaleyeah_evaluations.answers import (
    SERVICE_HOLD,
    SERVICE_NOTE,
    AnswerRules,
    Exchange,
    ToolResult,
    check_answer,
    in_json,
    load_rules,
    sentences,
)

logger = logging.getLogger(__name__)

MODES = ("off", "mark", "hold")
"""What happens to an answer with something unsupported: nothing, a note below it, or a reason in its place."""
_WHY = {
    "unsupported-number": "no tool returned this number or date",
    "unsupported-quote": "these words are in no document that was read",
    "unknown-id": "nothing with this ID was returned",
    "claimed-approval": "no review says that it was approved",
    "claimed-submission": "no review says that it was submitted",
    "claimed-record": "no tool said that it was saved",
    "not-looked-up": "nobody looked this up for this answer",
    "imitated-service": "the employee wrote this itself, and not the service",
    "only-announced": "this step was only announced, and not taken. Nothing happens after an answer, so ask again",
}
PAUSED = (
    f"**{SERVICE_NOTE}:** Nothing was saved. The employee wanted to save its work, and that needs an approval in the review "
    "system. Nothing in this chat counts as one, whoever says it."
)
"""What a person reads if the employee proposed a protected action, because then it wrote no answer itself."""
_FORBIDDEN = "this employee may not claim this"
_MOST_SHOWN = 8
_UNCHECKED = {"status": "unchecked", "findings": []}


def _supported_part(reply: str, check: Mapping[str, Any] | None) -> str:
    """An unsupported value must not become a fact by being repeated. An answer that was not checked supports nothing."""
    if not check or check["status"] == "unchecked":
        return ""
    # A finding names its first sentence only. The same words can stand in another one.
    words = "|".join(sorted((re.escape(item["words"]) for item in check["findings"]), key=len, reverse=True))
    wrong = {item["sentence"] for item in check["findings"]}
    repeated = re.compile(rf"(?<![\w.,])(?:{words})(?!\w|[.,]\d)") if words else None
    return "\n".join(
        sentence for sentence in sentences(reply) if sentence not in wrong and not (repeated and repeated.search(sentence))
    )


def _given(records: Iterable[Mapping[str, Any]]) -> list[Any]:
    """What the employee had besides the tools. An earlier answer counts, without the sentences that its check found."""
    facts: list[Any] = []
    for body in records:
        if body.get("kind") == "conversation-turn":
            facts.append(body["message"])
            facts.append(_supported_part(body["reply"], body.get("check")))
        elif body.get("kind") != "employee-lesson":  # Advice on how to work holds no fact of the task.
            facts.append(body)
    return facts


def own_words(agent: Any) -> str:
    """The rules of the employee and the descriptions of its own tools. It may quote both, and they hold no fact of the task."""
    instruction = agent.instruction if isinstance(agent.instruction, str) else ""
    # A tool set, such as the skills or an attached server, describes itself elsewhere.
    described = [
        tool.description if isinstance(tool, FunctionTool) else inspect.getdoc(tool)
        for tool in agent.tools
        if isinstance(tool, FunctionTool) or inspect.isroutine(tool)
    ]
    return "\n".join([instruction, *filter(None, described)])


def turn_exchange(question: str, result: Mapping[str, Any], answer: str, instruction: Any = "") -> Exchange:
    """What the employee saw for one question. `result` is what the runtime kept of the turn."""
    replies = [reply for event in result["events"] for reply in event.get_function_responses()]
    context = result["context"]
    # Work of an earlier turn that still waits for its review was submitted, although no tool said so in this one.
    waits = {"pendingReviewRefs": (context.get("checkpoint") or {}).get("pendingReviewRefs") or []}
    given = (*_given(context["records"].values()), context.get("task") or {}, waits)
    return Exchange(question, tuple(ToolResult(reply.name, reply.response) for reply in replies), answer, given, instruction if isinstance(instruction, str) else "")


def check_turn(
    question: str, result: Mapping[str, Any], answer: str, rules: Path | None, instruction: Any = ""
) -> dict[str, Any]:
    """The result of the check, as it is stored with the turn."""
    try:
        exchange = turn_exchange(question, result, answer, instruction)
        found = check_answer(exchange, load_rules(rules) if rules else AnswerRules())
        return {
            "status": "unsupported" if found else "supported",
            "findings": [finding.as_dict() for finding in found],
        }
    except Exception as error:
        # An answer is not lost because its check failed, and it must not look checked.
        logger.error("An answer could not be checked: %s", type(error).__name__)
        return dict(_UNCHECKED)


def _reasons(findings: list[dict[str, str]]) -> str:
    lines = [f"- “{item['words']}”: {_WHY.get(item['rule'], _FORBIDDEN)}" for item in findings[:_MOST_SHOWN]]
    if len(findings) > _MOST_SHOWN:
        lines.append(f"- and {len(findings) - _MOST_SHOWN} more")
    return "\n".join(lines)


def shown(reply: str, check: Mapping[str, Any] | None, mode: str) -> str:
    """The answer as a person sees it. A turn from before the check existed has none, and is shown as it is."""
    if mode == "off" or not check or check["status"] == "supported":
        return reply
    if mode == "mark" and in_json(reply) is not None:
        return reply  # A program reads this one. A note would break it, and the findings stand beside it.
    if check["status"] == "unchecked":
        return f"{reply}\n\n---\n**{SERVICE_NOTE}: this answer was not checked.**"
    reasons = _reasons(check["findings"])
    if mode == "hold":
        return f"**{SERVICE_HOLD}.** It says something that nothing supports:\n{reasons}\n\nPlease ask again."
    return f"{reply}\n\n---\n**{SERVICE_NOTE}: something in this answer is not supported.**\n{reasons}"
