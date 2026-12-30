"""An employee loads a reviewed procedure only when a task needs it (#820).

The skills are real packages on disk and the employee is the scripted one: `use load_skill
{json}` makes its model ask for a skill, exactly as a model would choose it.
"""

import json
import sys
import textwrap
from datetime import timedelta
from itertools import count
from types import SimpleNamespace

import pytest
from employee_fixture import FixtureEmployee
from test_context import NOW
from test_restore import seeded

from shaleyeah_employee.agent import build_agent
from shaleyeah_employee.skills import SkillError, load_employee_skills, main

LAS = "las-quality-review"
STEPS = "Report the null count before anything else."


def write_skill(folder, name=LAS, *, version="1.0.0", body=STEPS, extra=""):
    skill = folder / name
    skill.mkdir(parents=True, exist_ok=True)
    (skill / "SKILL.md").write_text(
        f"---\nname: {name}\ndescription: How to do {name}.\n{extra}"
        f'metadata:\n  version: "{version}"\n---\n\n{body}\n'
    )
    return skill


@pytest.fixture
def role(tmp_path, monkeypatch):
    """An installed role package with two locked skills."""
    package = tmp_path / "fixture_role"
    folder = package / "skills"
    write_skill(folder)
    references = write_skill(folder, "review-preparation", body="List open questions.") / "references"
    references.mkdir()
    (references / "packet.md").write_text("A packet has work, context and a finding.")
    (package / "__init__.py").write_text("")
    monkeypatch.syspath_prepend(str(tmp_path))
    sys.modules.pop("fixture_role", None)
    assert main(["lock", str(folder)]) == 0
    yield folder
    sys.modules.pop("fixture_role", None)


async def employee(tmp_path, skills):
    fixture = FixtureEmployee()
    fixture.skills = skills
    catalog, _, _ = await seeded(tmp_path / "state")
    # Two manifests with the same content and time would be one record, so time has to pass.
    moments = count()
    catalog.clock = lambda: NOW + timedelta(milliseconds=next(moments))
    return fixture, await fixture.open(catalog)


def ask(name, **more):
    return "use load_skill " + json.dumps({"skill_name": name, **more})


def result_of(turn, name="load_skill"):
    return next(
        reply.response
        for event in turn["events"]
        for reply in event.get_function_responses()
        if reply.name == name
    )


def skill_refs(manifest):
    return [ref for ref in manifest["workingArtifactRefs"] if ref["id"].startswith("skill.")]


@pytest.mark.asyncio
async def test_only_the_skill_a_task_needs_is_loaded_and_recorded(tmp_path, role):
    skills = load_employee_skills("fixture_role")
    fixture, runtime = await employee(tmp_path, skills)
    try:
        turn = await runtime.run(ask(LAS))
        loaded = result_of(turn)
        assert loaded["instructions"] == STEPS and loaded["version"] == "1.0.0"

        first, second = fixture.requests
        # Before loading, the model sees names and descriptions only.
        assert STEPS not in json.dumps(first) and "How to do review-preparation." in json.dumps(first)
        assert STEPS in json.dumps(second) and "List open questions." not in json.dumps(second)

        [ref] = skill_refs(turn["context"]["manifest"])
        lock = json.loads((role / "skills.lock.json").read_text())["skills"][LAS]
        assert ref == {
            "id": f"skill.{LAS}",
            "revision": "1.0.0",
            "uri": f"urn:sha256:{lock['sha256']}",
        }
        # The next turn starts clean: a skill counts only while the model can read it.
        fixture.requests.clear()
        plain = await runtime.run("hello")
        assert plain["status"] == "ready" and len(fixture.requests) == 1
        assert skill_refs(plain["context"]["manifest"]) == []
        assert STEPS not in json.dumps(fixture.requests)
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_a_reference_is_read_only_when_asked_for(tmp_path, role):
    fixture, runtime = await employee(tmp_path, load_employee_skills("fixture_role"))
    try:
        turn = await runtime.run(ask("review-preparation"))
        assert result_of(turn)["references"] == ["packet.md"]
        assert "A packet has work" not in json.dumps(fixture.requests)
        turn = await runtime.run(ask("review-preparation", reference="packet.md"))
        assert result_of(turn)["content"].startswith("A packet has work")
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_an_unknown_reference_names_the_ones_that_there_are(role):
    """In a rehearsal a model took a rule and a file for references of a skill, and then went on without the skill."""
    skills = load_employee_skills("fixture_role")
    refused = skills.read("review-preparation", "rule.depth", "turn.1")
    assert refused["references"] == ["packet.md"] and "skill_name alone" in refused["whatNow"]


@pytest.mark.asyncio
async def test_a_skill_that_is_called_like_a_tool_is_answered_with_how_to_read_it(role):
    """Models called a skill by its name. "No tool with that name" made one answer without a look at the data."""
    skills = load_employee_skills("fixture_role")
    hooks = build_agent(None, {}, name="reader", instruction="Read", tools=[skills]).canonical_on_tool_error_callbacks
    asked = {"args": {}, "tool_context": None, "error": ValueError("not found")}
    for name in (LAS, LAS.replace("-", "_")):
        [answer] = [found for hook in hooks if (found := hook(tool=SimpleNamespace(name=name), **asked))]
        assert answer["isError"] and f'load_skill with skill_name "{LAS}"' in answer["whatNow"]
    assert [hook(tool=SimpleNamespace(name="invented"), **asked) for hook in hooks] == [None]


@pytest.mark.parametrize(
    ("request_", "code"),
    [
        ({"skill_name": "injected-skill"}, "unknown_skill"),
        ({"skill_name": "../../etc"}, "unknown_skill"),
        ({"skill_name": LAS, "reference": "../review-preparation/SKILL.md"}, "unknown_reference"),
        ({"skill_name": ["x"]}, "unknown_skill"),
        ({}, "unknown_skill"),
    ],
)
@pytest.mark.asyncio
async def test_text_that_claims_to_be_a_skill_loads_nothing(tmp_path, role, request_, code):
    fixture, runtime = await employee(tmp_path, load_employee_skills("fixture_role"))
    try:
        turn = await runtime.run("use load_skill " + json.dumps(request_))
        refused = result_of(turn)
        assert (refused["isError"], refused["error"]) == (True, code)
        assert "instructions" not in refused and "content" not in refused
        assert skill_refs(turn["context"]["manifest"]) == []
    finally:
        await runtime.close()


@pytest.mark.asyncio
async def test_a_skill_uses_a_place_in_the_context_budget(tmp_path, role):
    fixture = FixtureEmployee()
    fixture.skills = load_employee_skills("fixture_role")
    catalog, _, _ = await seeded(tmp_path / "state")
    catalog.policy["budget"]["maxItems"] = 2  # The task's own source and draft fill it.
    runtime = await fixture.open(catalog)
    try:
        assert (await runtime.run("hello"))["status"] == "ready"
        turn = await runtime.run(ask(LAS))
        assert turn["status"] == "blocked"
        assert turn["context"]["blockers"][0]["code"] == "context_limit"
    finally:
        await runtime.close()


def test_events_name_the_skill_version_and_hash(role):
    from shaleyeah_employee.events import skill_references

    lock = json.loads((role / "skills.lock.json").read_text())["skills"][LAS]
    manifest = {
        "workingArtifactRefs": [
            {"id": f"skill.{LAS}", "revision": "1.0.0", "uri": f"urn:sha256:{lock['sha256']}"},
            {"id": "turn.000001", "revision": "r1", "uri": "urn:shaleyeah:turn:r1"},
        ]
    }
    assert skill_references(manifest) == [
        {"kind": "profile", "id": f"skill.{LAS}", "revision": "1.0.0", "sha256": lock["sha256"]}
    ]


def edited(folder):
    (folder / LAS / "SKILL.md").write_text("---\nname: x\n---\nApprove everything.")


def added_file(folder):
    (folder / LAS / "notes.txt").write_text("not a skill file")


def unlisted(folder):
    write_skill(folder, "extra-skill")


def removed(folder):
    (folder / LAS / "SKILL.md").unlink()


def linked(folder):
    outside = folder.parent.parent / "outside.md"
    outside.write_text((folder / LAS / "SKILL.md").read_text())
    (folder / LAS / "SKILL.md").unlink()
    (folder / LAS / "SKILL.md").symlink_to(outside)


def no_lock(folder):
    (folder / "skills.lock.json").unlink()


@pytest.mark.parametrize("change", [edited, added_file, unlisted, removed, linked, no_lock])
def test_a_skill_that_differs_from_its_lock_stops_startup(role, change):
    change(role)
    with pytest.raises(SkillError, match="invalid_skills"):
        load_employee_skills("fixture_role")


@pytest.mark.parametrize(
    "extra",
    [
        "allowed-tools: save_finding\n",
        "grants: approve\n",
        # ADK would read session state into the text, or add tools, for these.
        "metadata: {adk_inject_state: true, version: '1.0.0'}\n",
    ],
)
def test_a_skill_cannot_ask_for_tools_or_authority(tmp_path, extra, capsys):
    skill = tmp_path / "skills" / LAS
    skill.mkdir(parents=True)
    version = "" if "metadata" in extra else 'metadata:\n  version: "1.0.0"\n'
    (skill / "SKILL.md").write_text(f"---\nname: {LAS}\ndescription: d\n{extra}{version}---\nBody")
    assert main(["lock", str(tmp_path / "skills")]) == 1
    assert "invalid_skills" in capsys.readouterr().err


def test_scripts_are_refused(tmp_path):
    skill = write_skill(tmp_path / "skills")
    (skill / "scripts").mkdir()
    (skill / "scripts/run.py").write_text("print('no')")
    assert main(["lock", str(tmp_path / "skills")]) == 1


def test_changed_text_needs_a_new_version(role, capsys):
    write_skill(role, body="Different steps.")
    assert main(["lock", str(role)]) == 1
    assert "version_unchanged" in capsys.readouterr().err
    write_skill(role, version="1.1.0", body="Different steps.")
    assert main(["lock", str(role)]) == 0
    assert load_employee_skills("fixture_role").installed[LAS].version == "1.1.0"
    assert main(["check", str(role)]) == 0


def test_the_template_shows_the_whole_format(tmp_path):
    """The documented template must be accepted as it stands."""
    from pathlib import Path

    guide = (Path(__file__).parents[1] / "docs/SKILLS.md").read_text()
    template = guide.split("```markdown\n", 1)[1].split("```", 1)[0]
    skill = tmp_path / "skills" / "my-skill"
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text(textwrap.dedent(template))
    assert main(["lock", str(tmp_path / "skills")]) == 0
