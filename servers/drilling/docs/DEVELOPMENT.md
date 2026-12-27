# Develop Drilling MCP

Follow the open issue and the repository's [delivery contract](../../../docs/sdlc.md). Use the package commands in the [README](../README.md). Write a failing test for sources, authority or a calculation first, and keep the frozen labels.

- Keep quoted scope, units, datums and missing values as they are. Never fill a gap in engineering data with an industry benchmark.
- What several roles need belongs in the SDK: reading, quoting and drafting from documents already is there. This package holds what is particular to drilling.
- Update the guides for inputs, tools and evaluation with the change, and delete what it replaces.

A build alone does not show that review, restart and withdrawal of a source work. `pnpm test` and the package check do. Passing tests are no professional acceptance.
