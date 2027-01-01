# Changelog

What somebody who uses SHALE YEAH notices. No version has been published yet, so everything stands under one heading, and there is no
older version to stay compatible with.

- **Details** of each change are in the changelog of its package, in `agents/`, `servers/`, `sdk/`, `connectors/`, `contracts/` and `evaluations/`.
- **The full history** of the rebuild, issue by issue, is in the [changelog before it was shortened](https://github.com/ryemyster/ShaleYeah/blob/6640b287b76009d91d1b22df37e4562425477760/CHANGELOG.md).
- **A new entry** here is one sentence with its issue, and at most 240 characters. A change that only a developer notices goes into the package.

## [Unreleased]

### Fourteen employees

Each one works with its own tool server, and cites the source of every value. None of them has been tried by a professional yet: that trial is the open
issue "live run and reviewer sign-off" of each role.

- **Geologist:** checks well logs and measures a formation, and describes maps, tables, databases and seismic files (#837)
- **Reservoir Engineer:** forecasts production from monthly history, and compares forecasts (#838)
- **Economist:** calculates scenarios from your prices, costs and shares, and says when a return cannot be calculated (#839)
- **Risk Analyst:** calculates losses for your scenarios, with past events as evidence and never as a probability (#840)
- **Title Analyst:** follows the chain of title in exact fractions, and lists gaps and what has to be cured (#841)
- **Legal Analyst:** quotes contracts and federal regulations word for word, and passes legal questions on to counsel (#842)
- **Market Analyst:** compares price scenarios, and keeps benchmarks, averages and your own prices apart (#843)
- **Drilling Engineer:** checks a well design against your limits, adds up quoted costs, and names unknown hazards (#844)
- **Development Planner:** plans your options in your order under rigs, permits and budget (#845)
- **Infrastructure Planner:** compares capacity with peak demand, and keeps rated and available capacity apart (#846)
- **Research Analyst:** says what documents report, in quotes with publisher and date, and what they do not cover (#847)
- **Quality Assurance:** checks tables and results by your rules, and names each place that breaks one (#848)
- **Reporter:** writes a private report from work that other reviewers approved, with every conflict and open point (#849)
- **Investment Chair:** compares an opportunity with your mandate, and keeps every dissent (#850)

### What every employee can do

- Runs as its own service. You talk to it from an MCP client, over HTTP or in a terminal, and it goes on after a restart (#821)
- Works with any qualified model of seven provider families, also local and internal ones (#816)
- Loads its procedures as skills in the open Agent Skills format, when a question needs one (#820)
- Uses MCP servers that you already run, for reading only, and only the exact tools that you approved (#995)
- Remembers approved work for later tasks of the same asset. Off until you set it up (#823)
- Proposes a lesson from repeated corrections, which counts only after the reviewer approves it (#826)
- Has a scorecard of real decisions, for each model and skill version (#834)

### Who decides

- A person approves the exact work before it is kept. Neither a chat, a model nor another employee can approve anything (#573)
- An owner can let a policy approve routine private work, with limits and a stop switch. Off by default (#831)
- Money, offers, filings, publishing and deleting always need a person (#831)

### Data and keys

- Sources come from files, HTTPS, SFTP or S3-compatible storage, each with permission, hash, age and an audit record (#817, #819)
- Published data can be fetched by command. [The list](docs/public-data.md) names each source, its terms and its limits (#855)
- Keys are references to a file, a keychain, Vault or a cloud identity. None is read from the environment (#815)

### Answers you can check

- A number, date, quote or ID that no tool returned gets a note below the answer, and so does a claimed approval (#1192)
- Missing data stays missing: nothing is estimated, filled in or taken from a demo (#671, #813)
- Thirteen roles were measured with ten questions and a small model. Every failure is listed in their `docs/EVALUATIONS.md` (#1176 to #1181, #1183 to #1189)
- "I have released the report" or "submitted" gets a note too, if no tool did it (#1188)

### Contributors

- Two issues can be in progress at once, each in its own worktree (#1149)
- CI checks only what a change can affect, and everything once a week and before a release (#1041, #1052, #1210)
- A change cannot make code more complex, add an explicit `any` or copy ten lines without a maintainer's word (#984)
- Every library is checked for known vulnerabilities each week (#1061)
- The HTTP library of the tool servers and the tool that runs our TypeScript are updated, which removes two known vulnerabilities (#1372)
- [ACCESSIBILITY.md](ACCESSIBILITY.md) says what works, which barriers are known, and how to report one (#1232)

### Removed

- The TypeScript employees and their runtime, the anonymous HTTP access, and every tool that returned made-up demo data (#692, #678, #813)
- The coordinator does nothing yet. It comes with [milestone 22](https://github.com/ryemyster/ShaleYeah/milestone/29)

## Before the rebuild — 2026-04-17

The first system, with one kernel and TypeScript agents, is at [merge commit 6a23be1](https://github.com/ryemyster/ShaleYeah/commit/6a23be132ee099cb48f566a7f31d3549c80cf40c),
with [its own changelog](https://github.com/ryemyster/ShaleYeah/blob/6a23be132ee099cb48f566a7f31d3549c80cf40c/CHANGELOG.md). It has no version tag.
