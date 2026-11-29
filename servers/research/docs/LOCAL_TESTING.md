# Local testing

Run `pnpm build`, `pnpm type-check`, `pnpm lint` and `pnpm test` here. The test suite requires the separately installed Python Research employee for actual native source/context/review controls. Run `uv sync --locked` in that employee package first.

`pnpm test:extraction` builds independent source, declared wheels and a production archive, runs installed clients and checks current source/review/restart/qualification. It retains artifact and lock hashes in its report. No new container tooling is used.

The test-only stdio adapter runs a real separate backend process through the installed MCP client without opening a local listener. This qualifies the declared source/tool/review path, not production HTTP access. Synthetic files and offline model/source fixtures establish technical behavior only; live vendor rights, actual operator truth and professional acceptance remain unverified.
