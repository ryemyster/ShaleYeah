# How Geowiz Works — @shaleyeah/server-geowiz

## Plain language (12-year-old version)

Before anyone drills, a geologist studies **well logs**: measurements a tool takes as it is lowered down an existing well, such as how radioactive the rock is (gamma ray) or how dense it is (bulk density), recorded every half foot or so. Geowiz is the careful assistant that opens those logs, checks what was actually measured, and lists what is missing. It never guesses what the rock is; that judgement stays with a human geologist. It measures LAS well logs, describes some [other files](FORMATS.md) without interpreting them, and politely refuses the rest instead of pretending.

You give Geowiz a permitted file and choose an operation. Formation analysis
checks numeric LAS 1.2 and 2.0 and returns source-linked observations,
supplied density assumptions and missing-evidence requests. An explicitly
configured model may add an unreviewed note with its provider receipt. Model
outages preserve the measured packet and mark the result partial. Unsupported
geological conclusions stay unknown. See [LAS input review](LAS_REVIEW.md).

Geowiz exposes three LAS tools, one tool for other files, source and profile discovery, and the review tools. It keeps
no HTTP sessions, and writes only reviews and approved findings to its private store. Geologist is a separate ADK
employee that chooses tools and requires confirmation before proposing a save.
The backend must independently enforce authority; model prose cannot approve work.

## Formation lifecycle

1. Geologist discovers and checks the public synthesis profile.
2. Protected MCP ingress verifies identity, scopes and access audit.
3. Geowiz checks customer/employee ownership, reads LAS and checks curves.
4. If selected, its private model runtime validates capabilities and bounded limits,
   resolves a dedicated secret reference, and calls the configured provider.
5. It validates a cited review note and returns it separately from observations.

See the [tool inventory](ARCHITECTURE.md) and [provider setup](../../../docs/model-providers.md).
`process_well_logs` and `assess_quality` never call a model.

### Transport modes

- **stdio** (default): pipe-based, used by Claude Desktop and MCP CLI
- **HTTP** (when `PORT` is set with explicit access policy): each request stands alone on the configured bind, without a session. [HTTP access setup](HTTP_ACCESS.md) supplies identity/scopes/audit; Geologist's installed Python client resolves a dedicated private credential reference.

The transport is selected at startup in `MCPServer` (from `@shaleyeah/sdk`) based on whether `process.env.PORT` is set. No code change is needed in the server itself.

### LAS processing

Geowiz measures one format: LAS 1.2 and 2.0 (Log ASCII Standard), the plain-text file
format that logging companies use to deliver well-log curves such as gamma ray
(`GR`) and bulk density (`RHOB`) against depth. Everything in `src/tools/` serves
that one path:

```
src/tools/
  las-parse.ts    # strict LAS 1.2 and 2.0 parser; rejects malformed files with a line number
  las-review.ts   # per-curve observations, supplied density assumptions, review status
  curve-qc.ts     # curve statistics; error metrics only against an explicit reference
```

Before any of these run, the connector runtime has already checked the source
grant, the file hash and that the declared format is `las`.

### Maps, tables, feeds, other logs and seismic

`review_dataset` describes other approved files: their layers, fields, declared units,
gaps, ranges, reference system, extent and a few sample rows. It never says what they mean
for the geology. The readers are format profiles in `@shaleyeah/connectors`, and
`src/dataset-review.ts` only pages and labels their result. See
[formats and public data](FORMATS.md).
