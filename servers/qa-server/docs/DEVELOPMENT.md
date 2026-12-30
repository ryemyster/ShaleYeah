# Develop QA MCP

Follow the open issue and the repository's [delivery contract](../../../docs/sdlc.md). Use the package commands in the [README](../README.md). Write a failing test for sources, authority or a rule first, and keep the frozen labels.

- Infer nothing from a value: no unit, no well, no period and no cause. What a file does not say stays unknown.
- A rule is data. Never let one hold code, and never let a caller choose one.
- What several roles need belongs in the SDK: reading a task's sources already is there. This package holds what is particular to checking data.
- Keep credentials and real operator data out of the tests.

Passing tests are no professional acceptance.
