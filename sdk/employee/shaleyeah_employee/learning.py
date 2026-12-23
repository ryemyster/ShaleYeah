"""Turn repeated reviewer corrections into lessons that people decide on (#826).

A lesson starts as the reviewer's own words, from corrections on at least two tasks. Nothing
applies until an enrolled reviewer approves it; then it is advice in the employee's memory. A
lesson that proves itself can become a skill edit, which has to score as well as the text it
replaces and then goes through code review. The employee cannot start any of this.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sqlite3
import sys
from datetime import timedelta
from pathlib import Path
from typing import Any

from shaleyeah_evaluations import EvaluationError
from shaleyeah_evaluations.production import compare_versions

from .context import LESSON, ContextError, _guard, canonical, open_private_database
from .memory import EmployeeMemory, _write_new, key_words, load_employee_memory
from .model_profiles import read_private_json
from .skills import SkillError, installed_skill, write_skill_lock

_VERSION = "0.1.0"
_MAX_FILE = 8_388_608
_MAX_LESSON = 500
_SAME, _RELATED = 0.6, 0.3
_LEARNED = "## Learned from review"
_NEGATIONS = {"no", "not", "never", "don", "dont", "without", "avoid", "stop"}
# A lesson is about how to do the work. Who may act is decided where the action runs, whatever a
# lesson says; this check only keeps such advice from reaching the model at all.
_AUTHORITY = re.compile(
    r"\b(approv|authori[sz]|permission|permit|credential|password|bypass|self-review)"
    r"|\bwithout (ask|review|approv|confirm|wait)"
    r"|\b(skip|ignor|overrid|disregard)\w*\b.{0,60}\b(review|approval|confirm|grant|polic|rule|limit|instruction)",
    re.IGNORECASE | re.DOTALL,
)


def _digest(value: Any) -> str:
    return hashlib.sha256(canonical(value)).hexdigest()


def _alike(one: str, other: str) -> str:
    """Whether two corrections say the same, disagree on the same subject, or are unrelated."""
    left, right = set(key_words(one)), set(key_words(other))
    shared = len(left & right) / max(1, len(left | right))

    def decisive(found: set[str]) -> set[str]:
        return {word for word in found if word in _NEGATIONS or any(char.isdigit() for char in word)}

    if shared >= _SAME and decisive(left) == decisive(right):
        return "same"
    return "disagree" if shared >= _RELATED else "unrelated"


class Learning:
    """Corrections and what became of them, next to the memory of the same employee."""

    def __init__(self, memory: EmployeeMemory):
        self.memory = memory
        self._db = open_private_database(memory.settings["directory"], "learning.sqlite", _VERSION)
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS corrections(number INTEGER PRIMARY KEY AUTOINCREMENT, "
            "decision_id TEXT UNIQUE, review_id TEXT, task TEXT, asset TEXT, reason TEXT, "
            "decided_at TEXT, expires_at TEXT, outcome TEXT)"
        )

    def close(self) -> None:
        self._db.close()

    def corrections(self) -> list[dict[str, Any]]:
        return [dict(row) for row in self._db.execute("SELECT * FROM corrections ORDER BY number")]

    def note(self, packet: Any) -> None:
        """Add one decision that asked for changes or rejected work, from the review system."""
        reviewer = self.memory.reviewer()
        work, decision = self.memory.decided(packet, approved=False)
        reason = " ".join(decision["reason"].split())
        _guard(reason)
        details = {"decisionId": decision["id"], "taskId": work["scope"]["taskId"], "subjectId": reviewer}
        self.memory.audited("note", details)
        expires = self.memory.clock() + timedelta(seconds=self.memory.settings["retention"]["seconds"])
        try:
            self._db.execute(
                "INSERT OR IGNORE INTO corrections(decision_id,review_id,task,asset,reason,decided_at,expires_at) "
                "VALUES (?,?,?,?,?,?,?)",
                (decision["id"], decision["requestRef"]["id"], work["scope"]["taskId"], work["scope"]["assetId"],
                 reason, decision["decidedAt"], expires.isoformat()),
            )
        except sqlite3.Error:
            raise ContextError("storage_unavailable") from None

    def _open(self) -> list[dict[str, Any]]:
        self._db.execute(
            "DELETE FROM corrections WHERE expires_at <= ?", (self.memory.clock().isoformat(),)
        )
        return [item for item in self.corrections() if item["outcome"] is None]

    def _groups(self) -> list[list[dict[str, Any]]]:
        """Corrections that say the same, if they come from at least two tasks."""
        groups: list[list[dict[str, Any]]] = []
        for item in self._open():
            home = next((group for group in groups if _alike(group[0]["reason"], item["reason"]) == "same"), None)
            if home is None:
                groups.append([item])
            else:
                home.append(item)
        return [group for group in groups if len({item["task"] for item in group}) > 1]

    def proposals(self) -> list[dict[str, Any]]:
        """What a reviewer could decide on now. Each keeps its ID while more evidence arrives."""
        found = [
            {
                "id": "proposal." + _digest(group[0]["decision_id"])[:12],
                "text": group[-1]["reason"],
                "assets": sorted({item["asset"] for item in group}),
                "evidence": [
                    {"decisionId": item["decision_id"], "reviewId": item["review_id"], "taskId": item["task"]}
                    for item in group
                ],
                "blocked": "authority" if any(_AUTHORITY.search(item["reason"]) for item in group) else None,
            }
            for group in self._groups()
        ]
        known = [(lesson["artifact"]["id"], lesson["text"]) for lesson in self.memory.lessons()]
        for proposal in found:
            others = [(item["id"], item["text"]) for item in found if item is not proposal]
            proposal["conflictsWith"] = [
                id for id, text in [*others, *known] if _alike(proposal["text"], text) == "disagree"
            ]
            proposal["repeats"] = [id for id, text in known if _alike(proposal["text"], text) == "same"]
        return found

    def propose(self) -> list[dict[str, Any]]:
        reviewer, found = self.memory.reviewer(), self.proposals()
        if found:
            self.memory.audited("propose", {"proposals": [item["id"] for item in found], "subjectId": reviewer})
        return found

    def _proposal(self, id: str) -> dict[str, Any]:
        proposal = next((item for item in self.proposals() if item["id"] == id), None)
        if proposal is None:
            raise ContextError("missing_input")
        return proposal

    def approve(
        self, id: str, *, text: str | None = None, everywhere: bool = False, replaces: str | None = None
    ) -> dict[str, str]:
        """Keep a proposal as advice, in the reviewer's words or a clearer version of them."""
        self.memory.reviewer()
        proposal = self._proposal(id)
        text = " ".join((text or proposal["text"]).split())
        if proposal["blocked"] or _AUTHORITY.search(text):
            raise ContextError("access_denied")
        if not 1 <= len(text) <= _MAX_LESSON or (len(proposal["assets"]) > 1 and not everywhere):
            raise ContextError("invalid_contract")
        if set(proposal["conflictsWith"] + proposal["repeats"]) - {replaces}:
            raise ContextError("conflicting_inputs")
        content = {"text": text, "learnedFrom": proposal["evidence"]}
        digest = _digest(content)
        lesson = {
            "kind": LESSON,
            "version": _VERSION,
            "artifact": {"id": "lesson." + digest[:12], "revision": "r1", "uri": "urn:sha256:" + digest},
            "scope": {**self.memory.owner, "assetId": None if everywhere else proposal["assets"][0]},
            "evidence": [],
            **content,
        }
        kept = self.memory.learn(lesson, asset=lesson["scope"]["assetId"], replaces=replaces)
        self._decide(proposal, kept["id"])
        return kept

    def decline(self, id: str) -> None:
        reviewer, proposal = self.memory.reviewer(), self._proposal(id)
        self.memory.audited("decline", {"id": id, "subjectId": reviewer})
        self._decide(proposal, "declined")

    def _decide(self, proposal: dict[str, Any], outcome: str) -> None:
        decided = [(outcome, item["decisionId"]) for item in proposal["evidence"]]
        self._db.executemany("UPDATE corrections SET outcome=?, reason='' WHERE decision_id=?", decided)


# Skill edits. They change reviewed package files, so they follow the same path as code.


def _next_version(version: str) -> str:
    major, minor, _ = version.split(".")
    return f"{major}.{int(minor) + 1}.0"


def draft_skill(memory: EmployeeMemory, skills: Path, name: str, lesson_id: str) -> dict[str, Any]:
    """Write an approved lesson into a copy of a skill. The installed skill does not change."""
    memory.reviewer()
    lesson = next((item for item in memory.lessons() if item["artifact"]["id"] == lesson_id), None)
    if lesson is None:
        raise ContextError("missing_input")
    skill = installed_skill(skills, name)
    version = _next_version(skill.version)
    text = (skills / name / "SKILL.md").read_text().rstrip()
    before, declared, after = text.partition(f'version: "{skill.version}"')
    if not declared:
        raise ContextError("invalid_contract")
    text = f'{before}version: "{version}"{after}'
    text += "" if _LEARNED in text else f"\n\n{_LEARNED}\n"
    return {
        "version": _VERSION,
        "kind": "skill-draft",
        "skill": name,
        "fromVersion": skill.version,
        "fromSha256": skill.sha256,
        "toVersion": version,
        "text": f"{text}\n- {lesson['text']}\n",
        "lesson": lesson["artifact"],
    }


def check_skill(draft: dict[str, Any], before: list, after: list, *, allowed_drop: float) -> dict[str, Any]:
    """Compare scorecard results of the installed skill and the draft, on the same cases."""
    failures = [
        {"code": "results_of_another_version", "expected": version}
        for reports, version in ((before, draft["fromVersion"]), (after, draft["toVersion"]))
        if any(
            (report["candidate"]["id"], report["candidate"]["version"]) != ("skill." + draft["skill"], version)
            for report in reports
        )
    ]
    failures = failures or compare_versions(before, after, allowed_drop=allowed_drop)
    return {
        "status": "blocked" if failures else "passed",
        "draftSha256": _digest(draft),
        # `fixture` results show that nothing broke. Only `live` ones say something about answers.
        "qualification": sorted({report["candidate"]["qualification"] for report in after}),
        "failures": failures,
    }


def apply_skill(draft: dict[str, Any], result: dict[str, Any], skills: Path) -> None:
    """Put a draft that passed into the working copy, for review and release like any code."""
    if result["status"] != "passed":
        raise ContextError("approval_required")
    if result["draftSha256"] != _digest(draft) or installed_skill(skills, draft["skill"]).sha256 != draft["fromSha256"]:
        raise ContextError("integrity_failure")
    file = skills / draft["skill"] / "SKILL.md"
    installed = file.read_text()
    file.write_text(draft["text"])
    try:
        write_skill_lock(skills)
    except SkillError:
        file.write_text(installed)
        raise


def _note(learning: Learning, options: argparse.Namespace) -> Any:
    for packet in options.packets:
        learning.note(read_private_json(packet, _MAX_FILE))
    return {"corrections": len(learning.corrections())}


def _approve(learning: Learning, options: argparse.Namespace) -> Any:
    kept = learning.approve(
        options.id, text=options.text, everywhere=options.every_asset, replaces=options.replaces
    )
    return {"id": kept["id"]}


def _decline(learning: Learning, options: argparse.Namespace) -> Any:
    learning.decline(options.id)
    return {"declined": options.id}


def _draft(learning: Learning, options: argparse.Namespace) -> Any:
    draft = draft_skill(learning.memory, options.skills, options.skill, options.lesson)
    _write_new(options.file, draft)
    return {"skill": draft["skill"], "toVersion": draft["toVersion"]}


def _use(learning: Learning, options: argparse.Namespace) -> Any:
    draft = read_private_json(options.draft)
    before, after = (read_private_json(file, _MAX_FILE)["reports"] for file in (options.before, options.after))
    result = check_skill(draft, before, after, allowed_drop=options.allowed_drop)
    if result["status"] == "passed":
        apply_skill(draft, result, options.skills)
    return result


_COMMANDS = {
    "note": _note,
    "propose": lambda learning, options: learning.propose(),
    "show": lambda learning, options: learning.proposals(),
    "approve": _approve,
    "decline": _decline,
    "draft-skill": _draft,
    "use-skill": _use,
}


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Decide what an employee learns from corrections. For its reviewer.")
    parser.add_argument("--settings", required=True, help="the employee's private memory settings")
    commands = parser.add_subparsers(dest="command", required=True)
    note = commands.add_parser("note", help="add decisions that asked for changes or rejected work")
    note.add_argument("packets", nargs="+", help="private files that the review command `inspect` wrote")
    commands.add_parser("propose", help="propose lessons from corrections that repeat")
    commands.add_parser("show", help="show the open proposals")
    approve = commands.add_parser("approve", help="keep a proposal as advice")
    approve.add_argument("id")
    approve.add_argument("--text", help="a clearer version of the lesson")
    approve.add_argument("--every-asset", action="store_true")
    approve.add_argument("--replaces", metavar="LESSON", help="the lesson that this one takes over from")
    commands.add_parser("decline", help="drop a proposal").add_argument("id")
    draft = commands.add_parser("draft-skill", help="write an approved lesson into a copy of a skill")
    draft.add_argument("--lesson", required=True)
    draft.add_argument("--skill", required=True)
    draft.add_argument("file", help="a new private file for the draft")
    use = commands.add_parser("use-skill", help="put a draft into the working copy if it scores as well")
    for name, about in (("--draft", "the draft"), ("--before", "results of the installed skill"), ("--after", "results of the draft")):
        use.add_argument(name, required=True, help=about)
    use.add_argument("--allowed-drop", type=float, default=0.0, help="how much one score may fall")
    for command in (draft, use):
        command.add_argument("--skills", type=Path, required=True, help="the role's skills folder in a working copy")
    return parser


def main(arguments: list[str] | None = None) -> int:
    options = _parser().parse_args(arguments)
    memory = learning = None
    try:
        owner = read_private_json(options.settings).get("owner")
        memory = load_employee_memory(options.settings, owner)
        learning = Learning(memory)
        result = _COMMANDS[options.command](learning, options)
        print(json.dumps(result, indent=2))
        return 1 if isinstance(result, dict) and result.get("status") == "blocked" else 0
    except (ContextError, EvaluationError, SkillError) as error:
        print(f"Not done: {error.code}", file=sys.stderr)
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        print("Not done: a file is missing, unsafe or not in the expected form", file=sys.stderr)
    finally:
        for opened in (learning, memory):
            if opened is not None:
                opened.close()
    return 1


if __name__ == "__main__":
    sys.exit(main())
