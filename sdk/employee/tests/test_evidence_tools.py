"""Tools of a role that quotes documents: what the model writes, and what its server gets for it."""

import pytest

from shaleyeah_employee import role_tools
from shaleyeah_employee.evidence_tools import EvidenceTools

QUOTE = {"evidence_id": "document.one", "evidence_revision": "r2", "section_id": "basis"}
ANSWER = {
    "question_id": "question.one",
    "kind": "question",
    "statement": "Which datum applies?",
    "quotes": [{**QUOTE, "quote": "Café 🛢"}, {**QUOTE, "quote": "10000 ft", "occurrence": 1}],
}
PACKET = {"summary": "Supplied depth", "observations": [ANSWER]}
TASK = ("task.one", "r1")


class Tools(EvidenceTools):
    evaluation = "eval.role"
    draft_tool = ("draft_role_packet", ("work", "role"))


@pytest.fixture
def calls(monkeypatch):
    made = []

    async def call_tool(_config, name, arguments, **_options):
        made.append((name, arguments))
        analysis = {"work": {"status": "ready_for_review"}, "role": {}, "state": "awaiting-review"}
        return {"isError": False, "structuredContent": {"success": True, "analysis": analysis}}

    monkeypatch.setattr(role_tools, "call_tool", call_tool)
    return made


@pytest.mark.asyncio
async def test_reading_names_the_exact_revision_and_the_page(calls):
    tools = Tools(None)
    await tools._view("read_role_inputs", *TASK)
    await tools._source("read_role_source", ("evidence.corpus", "r3"), 20, 100)
    await tools._section("read_role_evidence", TASK, ("document.one", "r2", "basis"), (0, 6))
    task = {"taskRef": {"id": "task.one", "revision": "r1"}}
    assert calls == [
        ("read_role_inputs", task),
        (
            "read_role_source",
            {
                "sourceRef": {"id": "evidence.corpus", "revision": "r3"},
                "offset": 20,
                "maxChars": 100,
            },
        ),
        (
            "read_role_evidence",
            {
                **task,
                "evidenceRef": {"id": "document.one", "revision": "r2"},
                "sectionId": "basis",
                "offset": 0,
                "maxChars": 6,
            },
        ),
    ]


@pytest.mark.asyncio
async def test_a_packet_is_sent_as_words_only(calls):
    await Tools(None)._draft(TASK, PACKET, "r4")
    [(name, sent)] = calls
    place = {"evidenceRef": {"id": "document.one", "revision": "r2"}, "sectionId": "basis"}
    assert (name, sent["revision"], sent["summary"]) == (
        "draft_role_packet",
        "r4",
        "Supplied depth",
    )
    assert sent["observations"] == [
        {
            "questionId": "question.one",
            "kind": "question",
            "statement": "Which datum applies?",
            "citations": [
                {**place, "quote": "Café 🛢"},
                {**place, "quote": "10000 ft", "occurrence": 1},
            ],
        }
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "wrong",
    [
        {**PACKET, "approved": True},
        {**PACKET, "observations": [{**ANSWER, "cost": "450000"}]},
        {
            **PACKET,
            "observations": [{**ANSWER, "quotes": [{**QUOTE, "quote": "x", "sha256": "0"}]}],
        },
    ],
)
async def test_a_field_that_nobody_knows_is_refused_and_not_dropped(calls, wrong):
    tools = Tools(None)
    for refused in (
        await tools._draft(TASK, wrong, "r1"),
        await tools._prepare(TASK, wrong, "r1", None),
    ):
        assert "Extra inputs are not permitted" in refused["structuredContent"]["error"]
    assert calls == []
