"""Compares a role's table of responsibilities with its evaluation cases.

Tests that only repeat known mistakes leave the rest of a job untested. The table makes that visible: each part of the
role has a case, or a reason in plain words. This checks that the table is complete, and not that a case is good.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Iterable

_HEADING = "## Responsibilities and their cases"
ROLE_PARTS = ("Job", "Inputs", "Output and handoffs", "Own context", "Human decisions")
"""The parts of a role card in `docs/employee-role-matrix.md` that say what the role is responsible for."""
_KINDS = ("a normal case", "an unusual case", "a refusal")
_REASON = re.compile(r"(Not tested|Tested elsewhere): \S")
_CASE = re.compile(r"`([a-z0-9_]+)`")


def _rows(page: str) -> list[list[str]]:
    """The cells of the table under the heading, without its two header lines."""
    _, _, after = page.partition(_HEADING)
    lines = [line for line in after.partition("\n## ")[0].splitlines() if line.startswith("|")]
    return [[cell.strip() for cell in line.strip("|").split("|")] for line in lines[2:]]


def _cell_gaps(name: str, kind: str, cell: str, cases: Collection[str]) -> list[str]:
    if _REASON.match(cell):
        return []
    named = _CASE.findall(cell)
    if not named:
        return [f"{name}: nothing for {kind}"]
    return [f"{name}: no such case: {case}" for case in named if case not in cases]


def gaps(page: str, cases: Collection[str], parts: Iterable[str] = ROLE_PARTS) -> list[str]:
    """What is missing in the table, in words that name the row. Empty if the table is complete."""
    rows = _rows(page)
    found = [f"{part}: not in the table" for part in parts if not any(row[0].startswith(part) for row in rows)]
    for name, *cells in rows:
        for kind, cell in zip(_KINDS, cells, strict=True):
            found += _cell_gaps(name, kind, cell, cases)
    named = {case for row in rows for cell in row[1:] if not _REASON.match(cell) for case in _CASE.findall(cell)}
    return found + [f"{case}: no responsibility names this case" for case in sorted(set(cases) - named)]
