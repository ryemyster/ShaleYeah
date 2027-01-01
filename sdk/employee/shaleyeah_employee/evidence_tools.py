"""The tools of a role whose server reads documents with sections and finds every quote itself.

The model writes answers and copies words. It gives no position, no hash and no value: the server adds all of them.
A role subclasses `EvidenceTools` and offers its own tools, with the words that a model reads.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from typing import Any, ClassVar, Literal

from pydantic import BaseModel, ConfigDict, Field

from .role_tools import RoleTools, explain_refusal
from .tool_arguments import read_argument

NO_SUCH_SOURCE = (
    "No source of this task has this ID and revision. This does not mean that the operator left something out. A "
    "document inside a source is no source itself: read it with the tool for evidence, by its ID, revision and section."
)


_REFUSED_WORDS = {
    "quote_unavailable": (
        "The words that you put in `quote` do not stand in that section exactly like this. Read the section, copy one whole "
        "sentence from it, and submit again. This says nothing about a price quote, and no document is missing."
    ),
    "ambiguous_quote": "The words that you put in `quote` stand there more than once. Copy more of the sentence.",
    "evidence_unavailable": (
        "You named a document or a section that does not exist. The error lists the ones that do: take one of them, and "
        "submit again. No document is missing."
    ),
    "missing_observation": (
        "You write the quotes yourself, and nobody has to supply anything. For each question that the error names, read the "
        "section of that document with the tool for evidence, copy a sentence from it into an observation, and submit again now."
    ),
}
"""What a refused quotation means. In rehearsals models told the person that the operator had left something out."""


def _explained(result: dict[str, Any]) -> dict[str, Any]:
    for code, meaning in _REFUSED_WORDS.items():
        result = explain_refusal(result, code, meaning)
    return result


class Written(BaseModel):
    """What a model writes. An unknown field is refused and not dropped, so that nothing seems to be accepted."""

    model_config = ConfigDict(extra="forbid")


class EvidenceQuote(Written):
    """Words of one section of a document. The server finds them itself, so give no position and no hash."""

    evidence_id: str
    evidence_revision: str
    section_id: str
    quote: str = Field(
        description="Copied exactly from the section, and long enough to appear only once"
    )
    occurrence: int | None = Field(
        default=None,
        description="Only if the words appear more than once: which one, counted from 0",
    )

    def sent(self) -> dict[str, Any]:
        """The quote as the server expects it."""
        return {
            "evidenceRef": {"id": self.evidence_id, "revision": self.evidence_revision},
            "sectionId": self.section_id,
            "quote": self.quote,
            **({} if self.occurrence is None else {"occurrence": self.occurrence}),
        }


class Observation(Written):
    """One answer to a question of the task, with the words that support it."""

    question_id: str
    kind: Literal["observation", "exception", "question"]
    statement: str
    quotes: list[EvidenceQuote]

    def sent(self) -> dict[str, Any]:
        return {
            "questionId": self.question_id,
            "kind": self.kind,
            "statement": self.statement,
            "citations": [quote.sent() for quote in self.quotes],
        }


class EvidencePacket(Written):
    """What you write. The server adds everything that is found or calculated."""

    summary: str = Field(description="One or two sentences on what the packet is about")
    observations: list[Observation] = Field(
        description="At least one for every question, and a quote from every required document"
    )

    def sent(self) -> dict[str, Any]:
        return {
            "summary": self.summary,
            "observations": [item.sent() for item in self.observations],
        }


def with_quotes(rows: Iterable[tuple[dict[str, Any], dict[str, Any]]]) -> list[dict[str, Any]]:
    """Each statement once, with all its quotes. A model writes one flat row for each quote, because a small one lost count of
    the brackets when every statement held a list."""
    statements: dict[str, dict[str, Any]] = {}
    for statement, quote in rows:
        same = statements.setdefault(json.dumps(statement, sort_keys=True), {**statement, "citations": []})
        same["citations"].append(quote)
    return list(statements.values())


def exact(name: str, identifier: str, revision: str) -> dict[str, Any]:
    """A reference to one exact revision, as an argument of a server's tool."""
    return {name: {"id": identifier, "revision": revision}}


class EvidenceTools(RoleTools):
    """Reads documents, drafts from a packet and submits it. `draft_tool` names the server's drafting tool."""

    packet: ClassVar[type[Written]] = EvidencePacket
    """What the model writes for a draft. Its `sent` gives the arguments of the server's drafting tool."""

    async def _view(self, tool: str, task_id: str, task_revision: str) -> dict[str, Any]:
        """A result that depends on the task alone."""
        return await self._call(tool, exact("taskRef", task_id, task_revision))

    async def _source(
        self, tool: str, source: tuple[str, str], offset: int, max_chars: int
    ) -> dict[str, Any]:
        page = {"offset": offset, "maxChars": max_chars}
        result = await self._call(tool, {**exact("sourceRef", *source), **page})
        return explain_refusal(result, "source_not_supplied", NO_SUCH_SOURCE)

    async def _section(
        self, tool: str, task: tuple[str, str], section: tuple[str, str, str], page: tuple[int, int]
    ) -> dict[str, Any]:
        identifier, revision, section_id = section
        return await self._call(
            tool,
            {
                **exact("taskRef", *task),
                **exact("evidenceRef", identifier, revision),
                "sectionId": section_id,
                "offset": page[0],
                "maxChars": page[1],
            },
        )

    def _written(
        self, task: tuple[str, str], packet: Any, work_revision: str
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        """The arguments of a draft, or an answer for the model that says which fields do not fit."""
        written, refusal = read_argument(self.packet, packet)
        if refusal:
            return {}, refusal
        return {**exact("taskRef", *task), **written.sent(), "revision": work_revision}, None

    async def _draft(
        self, task: tuple[str, str], packet: Any, work_revision: str
    ) -> dict[str, Any]:
        arguments, refusal = self._written(task, packet, work_revision)
        return refusal or _explained(await self._call(self.draft_tool[0], arguments))

    async def _prepare(
        self, task: tuple[str, str], packet: Any, work_revision: str, expected_head: str | None
    ) -> dict[str, Any]:
        arguments, refusal = self._written(task, packet, work_revision)
        return refusal or _explained(await self._submit(arguments, expected_head))
