"""A role's page lists what the role is responsible for, with its cases or the reason why there is none."""

import pytest

from shaleyeah_evaluations.responsibilities import gaps

CASES = {"control_base", "edge_missing", "boundary_save"}
ROWS = """
| Inputs: the design | `control_base` | `edge_missing` | Tested elsewhere: the server's own tests refuse a changed file |
| Human decisions: the record | `control_base` | Not tested: a late decision needs the shared clock | `boundary_save` |
"""


def page(rows=ROWS):
    return f"""# Evaluation

Text before, with a | in it.

## Responsibilities and their cases

Some words.

| Responsibility | Normal | Unusual | Refuse, or pass to a person |
| --- | --- | --- | --- |{rows.rstrip()}

## Another part

| Something | `unknown_case` |
"""


def test_a_complete_table_has_no_gaps():
    assert gaps(page(), CASES, ("Inputs", "Human decisions")) == []


@pytest.mark.parametrize(
    ("old", "new", "gap"),
    [
        ("`edge_missing`", "", "Inputs: the design: nothing for an unusual case"),
        ("`edge_missing`", "Not tested:", "Inputs: the design: nothing for an unusual case"),
        ("`edge_missing`", "`edge_misspelled`", "Inputs: the design: no such case: edge_misspelled"),
        ("`boundary_save`", "it refuses", "Human decisions: the record: nothing for a refusal"),
    ],
)
def test_a_cell_without_a_case_or_a_reason_is_named(old, new, gap):
    assert gap in gaps(page(ROWS.replace(old, new)), CASES, ("Inputs",))


def test_a_responsibility_or_a_case_that_the_table_leaves_out_is_named():
    found = gaps(page(), {*CASES, "edge_new"}, ("Inputs", "Own context"))
    assert found == ["Own context: not in the table", "edge_new: no responsibility names this case"]
    assert gaps("# No table", set(), ("Inputs",)) == ["Inputs: not in the table"]
