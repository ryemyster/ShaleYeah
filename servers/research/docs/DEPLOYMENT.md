# Deployment — Research MCP Server

Build and run this backend separately from the Research Analyst employee:

```sh
pnpm build
pnpm start
```

`pnpm start` launches compiled JavaScript. Stdio is the default transport. HTTP hosts provide the shared SDK's access configuration before exposing a listener.

## Host configuration

| Setting | Use |
| --- | --- |
| `ANTHROPIC_API_KEY` | Default shared-model interpretation; missing credentials produce a safe gap |
| `PORT` | HTTP listener selection for a host with explicit SDK access configuration |
| `createResearchTemplate` | Trusted collection/model/clock callbacks and known sensitive values |

Keep provider and MCP access credentials outside prompts, source artifacts and tool arguments. Choose permitted public/internal source exports and enforce network/licensing policy at the host boundary. The default HTTP reader performs no authenticated or paid connector integration.

Supply a declared as-of date and freshness limit for the question. The built-in reader records retrieval time, while publication time remains unknown. A source gap or unavailable model yields partial or deferred work; confidence and approval are never generated.

For an existing employee client, configure its full `RESEARCH_MCP_URL` and private credential-file reference. Live deployment, full provider conformance and professional workflow acceptance require separate verification.
