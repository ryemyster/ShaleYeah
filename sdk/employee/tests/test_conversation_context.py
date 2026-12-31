"""Earlier turns are context records: bounded, rechecked, and gone when their evidence is."""

import json

import pytest
from google.adk.models.llm_request import LlmRequest
from google.genai import types
from test_restore import opened, seeded

from shaleyeah_employee.context import ContextError, look_up


def request(text="And what about the second one?"):
    return LlmRequest(
        model="fixture", contents=[types.Content(role="user", parts=[types.Part(text=text)])]
    )


async def small(value):
    return {"tokens": 10, "model": value.model}


async def turns(catalog, count, references=()):
    for number in range(1, count + 1):
        await catalog.put_turn(
            subject_id="geologist.jane",
            message=f"question {number}",
            reply=f"answer {number}",
            references=list(references),
        )


def said(packet):
    """The conversation as the model receives it, after the context header."""
    contents = packet["request"].contents[1:]
    return [(content.role, content.parts[0].text) for content in contents]


@pytest.mark.asyncio
async def test_earlier_turns_reach_the_model_in_order_as_messages_not_as_evidence(tmp_path):
    catalog, _, work = await seeded(tmp_path / "context")
    try:
        await turns(catalog, 2)
        packet = await catalog.assemble(request(), small)
        assert packet["status"] == "ready"
        assert said(packet) == [
            ("user", "question 1"),
            ("model", "answer 1"),
            ("user", "question 2"),
            ("model", "answer 2"),
            ("user", "And what about the second one?" + look_up(packet["task"], again=True)),
        ]
        header = packet["request"].contents[0].parts[0].text
        assert work["artifact"]["id"] in header and "answer 1" not in header
        assert packet["task"]["status"] == "assigned"
        assert "assigned" not in header, "a model read it as: nobody has checked this yet"
        assert packet["task"]["reviewDecisionRefs"] == []
        assert "reviewDecisionRefs" not in header, "a model read an empty list as: nobody approved the sources"
        [capability] = packet["task"]["requiredCapabilities"]
        assert capability not in header, "a model took it for an ability that it lacks, and declined its own job"
        # A model copied the address in place of the ID, and lost two of its 64 characters.
        source = next(body for body in packet["records"].values() if body["kind"] == "source-artifact")
        assert source["artifact"]["uri"] == "urn:sha256:" + source["artifact"]["revision"]
        assert source["artifact"]["id"] in header and source["artifact"]["uri"] not in header
        refs = {ref["id"] for ref in packet["manifest"]["workingArtifactRefs"]}
        assert {"turn.000001", "turn.000002"} <= refs, "the manifest must show what was selected"
        await catalog.authorize_packet(packet)
        await catalog.record_selection(packet)
    finally:
        await catalog.close()


@pytest.mark.asyncio
async def test_a_follow_up_tells_the_model_to_look_again_and_the_persons_words_stay_as_they_are(tmp_path):
    """Two small models answered most follow-up questions from their earlier answers, and made up the rest."""
    catalog, *_ = await seeded(tmp_path / "context")
    try:
        asked = request("Is the route clear?")
        first = await catalog.assemble(asked, small)
        note = look_up(first["task"], again=False)
        assert said(first) == [("user", "Is the route clear?" + note)]
        assert "task.reporter, revision r1" in note, "a model asked the person to confirm the ID"
        assert "not of the person" in note, "a model took the note for an instruction of the person, and answered to that"
        await turns(catalog, 1)
        later = await catalog.assemble(asked, small)
        assert said(later)[-1] == ("user", "Is the route clear?" + look_up(later["task"], again=True))
        assert asked.contents[0].parts[0].text == "Is the route clear?"
        call = types.Part(function_call=types.FunctionCall(name="read_map", args={}))
        found = types.Part(function_response=types.FunctionResponse(name="read_map", response={}))
        working = asked.model_copy(deep=True)
        working.contents += [
            types.Content(role="model", parts=[call]), types.Content(role="user", parts=[found]),
        ]
        contents = (await catalog.assemble(working, small))["request"].contents
        assert contents[-3].parts[0].text.endswith(look_up(later["task"], again=True))
        assert contents[-1].parts == [found], "a tool result is never changed"
    finally:
        await catalog.close()


@pytest.mark.asyncio
async def test_a_long_conversation_keeps_the_latest_turns_and_never_displaces_required_work(tmp_path):
    catalog, _, work = await seeded(tmp_path / "context")
    try:
        await turns(catalog, 20)
        packet = await catalog.assemble(request(), small)
        kept = [text for role, text in said(packet) if role == "model"]
        assert kept == [f"answer {number}" for number in range(9, 21)]
        assert work["artifact"]["id"] in packet["records"]
        omitted = {entry["id"]: entry["reason"] for entry in packet["omitted"]}
        assert omitted["turn.000001"] == "context_limit"

        async def tight(value):
            # Room for the required work and two short messages only.
            text = json.dumps([item.model_dump(mode="json") for item in value.contents])
            return {"tokens": 100 if text.count('"answer ') <= 2 else 15_500, "model": value.model}

        packet = await catalog.assemble(request(), tight)
        assert packet["status"] == "ready"
        assert [text for role, text in said(packet) if role == "model"] == ["answer 19", "answer 20"]
        assert work["artifact"]["id"] in packet["records"]
    finally:
        await catalog.close()


@pytest.mark.asyncio
async def test_a_turn_disappears_with_the_evidence_it_used(tmp_path):
    catalog, authority, work = await seeded(tmp_path / "context")
    source = authority.source["artifact"]
    try:
        await turns(catalog, 1, [work["artifact"]])
        await catalog.put_turn(
            subject_id="geologist.jane", message="unrelated", reply="kept", references=[]
        )
        await catalog.delete({"id": source["id"], "revision": source["revision"]})
        _, _, records, _ = await catalog._snapshot()
        assert [body["body"]["reply"] for body in records.values()] == ["kept"]
    finally:
        await catalog.close()


@pytest.mark.asyncio
async def test_turns_survive_a_restart_but_are_never_exported(tmp_path):
    catalog, authority, _ = await seeded(tmp_path / "context")
    await turns(catalog, 1)
    await catalog.close()
    catalog = await opened(tmp_path / "context", authority)
    try:
        await turns(catalog, 1)
        packet = await catalog.assemble(request(), small)
        assert len(said(packet)) == 5, "numbering continues after a restart"
        exported = await catalog.export_state()
        assert "question 1" not in json.dumps(exported)
        assert {entry["kind"] for entry in exported["records"]} == {"source", "working"}
    finally:
        await catalog.close()


@pytest.mark.asyncio
async def test_an_unsafe_or_unbound_turn_is_refused(tmp_path):
    catalog, _, _ = await seeded(tmp_path / "context")
    good = {"subject_id": "geologist.jane", "message": "m", "reply": "r", "references": []}
    try:
        for change, code in (
            ({"reply": "key sk-ant-" + "a" * 20}, "secret_in_context"),
            ({"message": ""}, "invalid_contract"),
            ({"reply": None}, "invalid_contract"),
            ({"subject_id": "Not An Id"}, "invalid_contract"),
            ({"references": [{"id": "work.unknown", "revision": "r1"}]}, "missing_input"),
            ({"message": "x" * 70_000}, "record_limit"),
        ):
            with pytest.raises(ContextError) as caught:
                await catalog.put_turn(**{**good, **change})
            assert caught.value.code == code, change
    finally:
        await catalog.close()
