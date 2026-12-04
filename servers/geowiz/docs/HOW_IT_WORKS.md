# How Geowiz Works — @shaleyeah/server-geowiz

## Plain language (12-year-old version)

Before anyone drills, a geologist studies **well logs**: measurements a tool takes as it is lowered down an existing well, such as how radioactive the rock is (gamma ray) or how dense it is (bulk density), recorded every half foot or so. Geowiz is the careful assistant that opens those logs, checks what was actually measured, and lists what is missing. It never guesses what the rock is; that judgement stays with a human geologist. Today it reads one file format, LAS 2, and politely refuses every other format instead of pretending.

You give Geowiz a permitted file and choose an operation. Formation analysis
checks numeric unwrapped LAS 2.0 and returns source-linked observations,
supplied density assumptions and missing-evidence requests. An explicitly
configured model may add an unreviewed note with its provider receipt. Model
outages preserve the measured packet and mark the result partial. Unsupported
geological conclusions stay unknown. See [LAS input review](LAS_REVIEW.md).

Geowiz exposes three LAS tools, source and profile discovery, and the review tools. It maintains
HTTP session state and can write findings/artifacts. Geologist is a separate ADK
employee that chooses tools and requires confirmation before proposing a save.
The backend must independently enforce authority; model prose cannot approve work.

## Formation lifecycle

1. Geologist discovers and checks the public synthesis profile.
2. Protected MCP ingress verifies identity, scopes and access audit.
3. Geowiz checks customer/employee ownership, reads LAS and checks curves.
4. If selected, its private Gemini/Anthropic runtime validates capabilities and bounded limits,
   resolves a dedicated secret reference, and calls the native provider SDK.
5. It validates a cited review note and returns it separately from observations.

See the [tool inventory](ARCHITECTURE.md) and [provider setup](../../../docs/model-providers.md).
`process_well_logs` and `assess_quality` never call a model.

### Transport modes

- **stdio** (default): pipe-based, used by Claude Desktop and MCP CLI
- **HTTP** (when `PORT` is set with explicit access policy): independent `StreamableHTTPServerTransport` sessions on the configured bind. [HTTP access setup](HTTP_ACCESS.md) supplies identity/scopes/audit; Geologist's installed Python client resolves a dedicated private credential reference.

The transport is selected at startup in `MCPServer` (from `@shaleyeah/sdk`) based on whether `process.env.PORT` is set. No code change is needed in the server itself.

### LAS processing

Geowiz reads one format today: LAS 2 (Log ASCII Standard), the plain-text file
format that logging companies use to deliver well-log curves such as gamma ray
(`GR`) and bulk density (`RHOB`) against depth. Everything in `src/tools/` serves
that one path:

```
src/tools/
  las-parse.ts    # strict LAS 2 parser; rejects wrapped or malformed files with a line number
  las-review.ts   # per-curve observations, supplied density assumptions, review status
  curve-qc.ts     # curve statistics; error metrics only against an explicit reference
```

Before any of these run, the connector runtime has already checked the source
grant, the file hash and that the declared format is `las`. A source declared in
any other format stops there with `unsupported_capability`. Earlier releases
shipped GIS, Access, document, seismic, ARIES, DLIS and WITSML processors that
returned demo records; they were deleted in #813, and #852 decides which formats
come back as reviewed format profiles.
