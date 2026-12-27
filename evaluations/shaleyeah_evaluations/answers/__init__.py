"""Checks what an employee says to a person against what its tools returned. No model takes part.

An exchange is one question with everything that the employee saw for it, and its answer. The same checks grade a
recorded exchange here and guard a live answer in the employee's service, so there is one implementation of each rule.
"""

from .exchange import Exchange, Finding, ToolResult, sentences
from .numbers import unsupported_numbers

__all__ = ["Exchange", "Finding", "ToolResult", "sentences", "unsupported_numbers"]
