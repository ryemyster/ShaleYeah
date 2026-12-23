"""An employee remembers work that a person approved, and nothing else (#823).

Control: a later task on the same asset gets an approved finding with its review.
Edge: a tight budget leaves memory out, never the task's own evidence.
Boundary: another customer, an unreviewed draft or a forgotten finding is never recalled.
"""

import copy
import json
import os
from pathlib import Path

import pytest
from employee_fixture import FixtureEmployee
from memory_fixture import (
    OWNER,
    RECORDS,
    REVIEWER,
    SOURCE,
    Reviews,
    audit_of,
    memory_settings,
    private,
    when,
)
from test_context import policy

from shaleyeah_employee.context import ContextCatalog, ContextError
from shaleyeah_employee.memory import load_employee_memory, main, rank

pytestmark = pytest.mark.asyncio
ASK = "What is the apparent porosity here?"
PERSON = "person.jane"


@pytest.fixture
def memory(tmp_path):
    opened = load_employee_memory(memory_settings(tmp_path), OWNER)
    yield opened
    opened.close()


class Task:
    """A later task of the same employee, with its own private catalog."""

    def __init__(self, root, memory, name="task.later", asset="asset.north", owner=OWNER, **budget):
        self.root, self.memory, self.owner = root / name, memory, owner
        self.scope = {**owner, "assetId": asset, "taskId": name}
        self.allowed, self.rules = True, policy()
        self.rules["budget"].update(budget)

    async def _grant(self, principal, scope, operation):
        return {
            "subjectId": principal["subjectId"], "scope": scope, "policy": self.rules["contextPolicy"],
            "operations": [operation], "revoked": False, "expiresAt": when(hours=1),
        }

    async def _sources(self, evidence, principal, scope, operation):
        return {
            "subjectId": principal["subjectId"], "scope": scope, "allowed": self.allowed,
            "operations": ["read"], "evidence": evidence, "retentionExpiresAt": when(hours=1),
        }

    async def __aenter__(self):
        self.catalog = await ContextCatalog.open(
            self.root, self.scope, {"subjectId": "service.reporter", **self.owner}, self.rules,
            grant_provider=self._grant, source_authority=self._sources,
        )
        self.catalog.use_memory(self.memory)
        task = {**copy.deepcopy(RECORDS["task"]), "scope": self.scope, "id": self.scope["taskId"]}
        await self.catalog.put_task({**task, "revision": "r1", "inputs": []})
        self.employee = FixtureEmployee()
        self.runtime = await self.employee.open(self.catalog)
        return self

    async def __aexit__(self, *_):
        await self.runtime.close()

    async def ask(self, text=ASK):
        self.employee.requests.clear()
        turn = await self.runtime.converse(text, subject_id=PERSON)
        assert turn["status"] == "completed", turn
        return turn

    @property
    def recalled(self):
        return [item["artifact"]["id"] for item in self.manifest["sharedKnowledge"]]

    @property
    def manifest(self):
        return self.runtime._packet["manifest"]

    @property
    def sent(self):
        return json.dumps(self.employee.requests)


async def test_an_approved_finding_is_there_for_the_next_task(tmp_path, memory):
    kept = memory.remember(Reviews().approved())
    async with Task(tmp_path, memory) as task:
        await task.ask()
        [shown] = task.manifest["sharedKnowledge"]
        assert shown["artifact"] == kept and shown["origin"]["taskId"] == "task.earlier"
        assert shown["reviewDecisionRef"] == {"id": "decision.work.porosity.r1", "revision": "r1"}
        assert shown["evidence"][0]["hash"] == SOURCE["evidence"]["hash"]
        assert shown["usagePolicy"]["id"] == "policy.employee-memory"
        assert "density porosity 0.18" in task.sent and "a person approved" in task.sent
        assert (task.root / "catalog.sqlite").read_bytes().count(b"porosity 0.18") == 0, "One copy only"
    recall = [event for event in audit_of(tmp_path) if event["operation"] == "recall"]
    assert recall[0]["memories"] == [{"id": kept["id"], "revision": "r1"}]
    assert recall[0]["taskId"] == "task.later"
    assert "0.18" not in json.dumps(recall) and ASK not in json.dumps(recall)


async def test_a_question_about_something_else_recalls_nothing(tmp_path, memory):
    memory.remember(Reviews().approved())
    async with Task(tmp_path, memory) as task:
        await task.ask("Who signs the lease?")
        assert task.recalled == [] and "remembered" not in task.sent


async def test_memory_of_one_asset_stays_with_it_unless_the_reviewer_widens_it(tmp_path, memory):
    memory.remember(Reviews().approved())
    memory.remember(Reviews().approved("work.method", "Report porosity as apparent"), everywhere=True)
    async with Task(tmp_path, memory, "task.south", asset="asset.south") as task:
        await task.ask()
        assert task.recalled == ["work.method"]


async def test_another_customer_or_employee_never_reaches_it(tmp_path, memory):
    memory.remember(Reviews().approved())
    for changed in ({"customerId": "other-customer"}, {"employeeId": "geologist"}):
        other = {**OWNER, **changed}
        with pytest.raises(ContextError, match="scope_mismatch"):
            async with Task(tmp_path, memory, owner=other):
                pass
        with pytest.raises(ContextError, match="scope_mismatch"):
            load_employee_memory(str(tmp_path / "memory.json"), other)
        with pytest.raises(ContextError, match="scope_mismatch"):
            memory.remember(Reviews(changed).approved("work.foreign"))


def refused(**changes):
    return lambda: Reviews().approved(**changes)


def forged(path, value):
    """Change one field after the review, as someone who edits the file would."""

    def packet():
        result = Reviews().approved()
        target = result
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value
        return result

    return packet


@pytest.mark.parametrize(
    ("packet", "code"),
    [
        (refused(state="awaiting-review"), "approval_required"),
        (refused(state="rejected"), "approval_required"),
        (refused(expiresAt="2026-01-01T00:00:00Z"), "expired"),
        (forged(["decision", "decision"], "reject"), "approval_required"),
        (forged(["decision", "reviewer", "principalId"], "service.reporter"), "approval_required"),
        (forged(["decision", "reviewer", "principalId"], "autonomy:routine:r1"), "approval_required"),
        (forged(["decision", "productRef", "revision"], "r2"), "approval_required"),
        (forged(["packet", "work", "uncertainty"], "None at all"), "integrity_failure"),
        (forged(["packet", "extra"], 1), "integrity_failure"),
        (lambda: {}, "invalid_contract"),
    ],
)
async def test_only_the_exact_approved_revision_is_kept(memory, packet, code):
    with pytest.raises(ContextError, match=code):
        memory.remember(packet())
    assert memory.entries() == []


async def test_only_the_enrolled_reviewer_on_this_machine_can_change_memory(tmp_path):
    reviewer = {"uid": os.getuid() + 1, "subjectId": REVIEWER}
    unlisted = {"uid": os.getuid(), "subjectId": "person.other"}
    for wrong in (reviewer, unlisted):
        opened = load_employee_memory(memory_settings(tmp_path, localReviewer=wrong), OWNER)
        for change in (lambda o=opened: o.remember(Reviews().approved()), opened.export, lambda o=opened: o.forget("x")):
            with pytest.raises(ContextError, match="access_denied"):
                change()
        opened.close()


async def test_a_source_that_may_not_be_kept_across_tasks_is_refused(tmp_path):
    other = [{"usagePolicy": {"id": "policy.other", "version": "r1"}, "export": True}]
    opened = load_employee_memory(memory_settings(tmp_path, sources=other), OWNER)
    with pytest.raises(ContextError, match="access_denied"):
        opened.remember(Reviews().approved())
    opened.close()


async def test_losing_the_source_hides_the_finding_and_the_answers_that_used_it(tmp_path, memory):
    memory.remember(Reviews().approved())
    async with Task(tmp_path, memory) as task:
        first = await task.ask()
        task.allowed = False
        with pytest.raises(ContextError, match="memory_unavailable"):
            await task.catalog.read_turn(first["turnRef"])
        await task.ask()  # The task goes on without it.
        assert task.recalled == [] and "0.18" not in task.sent
        assert task.runtime._packet["omitted"][0]["reason"] == "memory_unavailable"
        task.allowed = True
        await task.ask()
        assert task.recalled == ["work.porosity"]
    denied = [event for event in audit_of(tmp_path) if event["operation"] == "denied"]
    assert denied[0]["reason"] == "access_denied"


async def test_a_newer_source_revision_retires_what_the_old_one_said(tmp_path, memory):
    memory.remember(Reviews().approved())
    async with Task(tmp_path, memory) as task:
        newer = copy.deepcopy(SOURCE)
        newer.update(scope=task.scope, taskRevision="r1", retrievedAt=when(seconds=1))
        newer["evidence"]["asOf"] = when()
        newer["evidence"].update(hash={"algorithm": "sha256", "value": "b" * 64}, revision="r2")
        newer["artifact"].update(revision="b" * 64, uri="urn:sha256:" + "b" * 64)
        await task.catalog.put_source(newer)
        await task.ask()
        assert task.recalled == [] and "0.18" not in task.sent
    [entry] = memory.entries()
    assert (entry["status"], entry["reason"]) == ("superseded", "newer_source")


async def test_a_new_approved_revision_replaces_the_old_one(tmp_path, memory):
    memory.remember(Reviews().approved())
    memory.remember(Reviews().approved(finding="Apparent density porosity 0.21", revision="r2"))
    async with Task(tmp_path, memory) as task:
        await task.ask()
        assert "0.21" in task.sent and "0.18" not in task.sent
    with pytest.raises(ContextError, match="revision_mismatch"):
        memory.remember(Reviews().approved())  # The retired revision does not come back.


async def test_forgetting_removes_the_text_everywhere_and_for_good(tmp_path, memory):
    memory.remember(Reviews().approved())
    async with Task(tmp_path, memory) as task:
        used = await task.ask()
        memory.forget("work.porosity")
        with pytest.raises(ContextError, match="memory_unavailable"):
            await task.catalog.read_turn(used["turnRef"])
        await task.ask()
        assert task.recalled == [] and "0.18" not in task.sent
    for file in (tmp_path / "memory").iterdir():
        assert b"porosity 0.18" not in file.read_bytes(), file.name
    with pytest.raises(ContextError, match="deleted"):
        memory.remember(Reviews().approved())


async def test_a_restored_backup_does_not_bring_a_forgotten_finding_back(tmp_path, memory):
    memory.remember(Reviews().approved())
    file = tmp_path / "memory/memory.sqlite"
    backup = file.read_bytes()
    memory.forget("work.porosity")
    memory.close()
    file.write_bytes(backup)
    restored = load_employee_memory(str(tmp_path / "memory.json"), OWNER)
    assert restored.entries()[0]["status"] == "deleted"
    async with Task(tmp_path, restored) as task:
        await task.ask()
        assert task.recalled == []
    restored.close()


async def test_a_tight_budget_leaves_memory_out_first(tmp_path, memory):
    memory.remember(Reviews().approved())
    memory.remember(Reviews().approved("work.second", "Porosity again, apparent, here"))
    async with Task(tmp_path, memory, maxItems=2) as task:
        own = copy.deepcopy(SOURCE)
        own.update(scope=task.scope, taskRevision="r1", retrievedAt=when())
        own["evidence"].update(id="evidence.own", asOf=when(minutes=-1))
        own["artifact"]["id"] = "evidence.own"
        await task.catalog.put_source(own)
        await task.ask()
        assert [item["id"] for item in task.manifest["selectedEvidence"]] == ["evidence.own"]
        assert len(task.recalled) == 1
        assert [item["reason"] for item in task.runtime._packet["omitted"]] == ["context_limit"]


async def test_retention_ends_memory(tmp_path):
    short = {"policy": {"id": "retention.employee-memory", "version": "r1"}, "seconds": 1}
    opened = load_employee_memory(memory_settings(tmp_path, retention=short), OWNER)
    opened.remember(Reviews().approved())
    later = opened.clock()
    opened.clock = lambda: later.replace(year=later.year + 1)
    async with Task(tmp_path, opened) as task:
        await task.ask()
        assert task.recalled == []
    assert opened.purge_expired() == 1 and opened.entries() == []
    opened.close()


async def test_an_export_holds_only_what_its_sources_allow(tmp_path):
    kept = {"usagePolicy": SOURCE["evidence"]["usagePolicy"], "export": False}
    opened = load_employee_memory(memory_settings(tmp_path, sources=[kept]), OWNER)
    opened.remember(Reviews().approved())
    exported = opened.export()
    assert exported["entries"] == []
    assert exported["withheld"] == [{"id": "work.porosity", "revision": "r1", "reason": "access_denied"}]
    opened.close()
    opened = load_employee_memory(memory_settings(tmp_path), OWNER)
    [entry] = opened.export()["entries"]
    assert entry["record"]["review"]["status"] == "approved" and entry["rememberedBy"] == REVIEWER
    opened.close()


async def test_nothing_is_kept_or_recalled_without_its_audit_record(tmp_path, memory):
    log = tmp_path / "memory/audit.jsonl"
    log.unlink()
    with pytest.raises(ContextError, match="audit_unavailable"):
        memory.remember(Reviews().approved())
    assert memory.entries() == []


async def test_the_reviewer_works_from_the_command_line(tmp_path, capsys):
    settings = memory_settings(tmp_path)
    packet = private(tmp_path, "packet.json", Reviews().approved())

    def run(*arguments):
        code = main(["--settings", settings, *arguments])
        output = capsys.readouterr()
        return code, output.out, output.err

    code, out, _ = run("remember", packet)
    assert code == 0 and json.loads(out) == {"id": "work.porosity", "revision": "r1"}
    code, out, _ = run("list")
    assert code == 0 and json.loads(out)[0]["asset"] == "asset.north" and "0.18" not in out
    target = tmp_path / "export.json"
    assert run("export", str(target))[0] == 0
    assert target.stat().st_mode & 0o077 == 0 and "0.18" in target.read_text()
    assert run("export", str(target))[0] == 1, "An existing file is never overwritten"
    assert run("forget", "work.porosity")[0] == 0
    code, _, err = run("remember", packet)
    assert code == 1 and "deleted" in err
    assert run("purge")[0] == 0


@pytest.mark.parametrize(
    "change", [{"reviewerIds": []}, {"maxRecalled": 0}, {"directory": "relative"}, {"extra": 1}]
)
async def test_unsafe_settings_stop_startup(tmp_path, change):
    with pytest.raises(ContextError, match="invalid_configuration"):
        load_employee_memory(memory_settings(tmp_path, **change), OWNER)


async def test_the_guide_reports_what_word_search_really_finds():
    """Vector search needs a reason (ADR 0002), and this measurement is where one would show."""
    here = Path(__file__).parent
    corpus = json.loads((here / "fixtures/memory-retrieval.json").read_text())
    ids = list(corpus["memories"])
    texts = [f"{id} asset.north {text}" for id, text in corpus["memories"].items()]
    results = {}
    for question in corpus["questions"]:
        shown = {ids[index] for index in rank(question["ask"], texts)[:4]}
        found, wanted, extra = results.get(question["kind"], (0, 0, 0))
        relevant = set(question["relevant"])
        results[question["kind"]] = (
            found + len(relevant & shown), wanted + len(relevant), extra + len(shown - relevant)
        )
    guide = (here.parent / "docs/MEMORY.md").read_text()
    for kind, (found, wanted, extra) in results.items():
        assert f"| {kind} | {found} of {wanted} | {extra} |" in guide, (kind, found, wanted, extra)
