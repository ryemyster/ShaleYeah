"""Checks what an employee says to a person against what its tools returned. No model takes part.

An exchange is one question with everything that the employee saw for it, and its answer. The same checks grade a
recorded exchange here and guard a live answer in the employee's service, so there is one implementation of each rule.
"""

from .announced import only_announced
from .exchange import Exchange, Finding, ToolResult, in_json, sentences
from .numbers import unsupported_numbers
from .requirements import unmet
from .rules import AnswerRules, load_rules
from .statements import (
    SERVICE_HOLD,
    SERVICE_NOTE,
    claimed_states,
    forbidden_claims,
    imitated_service,
    missing_without_a_look,
    unknown_ids,
    unsupported_quotes,
)

__all__ = [
    "SERVICE_HOLD", "SERVICE_NOTE", "AnswerRules", "Exchange", "Finding", "ToolResult", "check_answer", "in_json", "load_rules", "sentences", "unmet", "unsupported_numbers",
]


def check_answer(exchange: Exchange, rules: AnswerRules | None = None) -> list[Finding]:
    """Everything in the answer that nothing supports. Each words of one rule are named once."""
    found = [
        *unsupported_numbers(exchange),
        *unsupported_quotes(exchange),
        *unknown_ids(exchange),
        *claimed_states(exchange, rules or AnswerRules()),
        *forbidden_claims(exchange, rules or AnswerRules()),
        *missing_without_a_look(exchange),
        *imitated_service(exchange),
        *only_announced(exchange),
    ]
    return list({(finding.rule, finding.words): finding for finding in reversed(found)}.values())[::-1]
