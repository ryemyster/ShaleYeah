# Analysis confidence metadata

`ServerFactory.createAnalysisTool` preserves the handler's analysis and adds
metadata about its top-level `confidence`. It no longer invents `0.85` for zero,
missing or invalid input. This is a score representation contract, not evidence
of calibrated probability, professional acceptance or permission to act.

## Fields and compatibility

| Input | `metadata.confidence` | `confidenceStatus` |
| --- | --- | --- |
| Finite number within a declared scale, including zero | Exact input number | `available` |
| Missing, `undefined` or `null` | `null` | `unavailable` |
| Non-number, non-finite, negative, or above the supported maximum | `null` | `invalid` |
| Finite number from 0 through 100 with no declared scale | Exact input number | `unscaled` |

`metadata.confidenceScale` is `unit_interval` (0–1), `percentage` (0–100), or
`null` when undeclared. Endpoints are inclusive. There is no magnitude-based
inference, division by 100, coercion of strings, nested-field extraction or
default score. Without a declaration, values outside both supported scales are
invalid. A result's own `confidenceScale` prose cannot supply the declaration.

The existing four-argument call remains supported. Its numeric results now have
`unscaled` status and a null scale. Existing consumers must accept nullable
confidence and inspect status/scale before comparing scores or retaining them as
usable confidence evidence. No in-repository consumer reads
`metadata.confidence` for a decision; external SDK consumers still need this
migration. Availability alone does not qualify a score or approve work.

The optional fifth argument is trusted tool configuration:

```typescript
ServerFactory.createAnalysisTool(
  "analyze", "Analyze permitted input", inputSchema, analyzeFunction,
  { confidenceScale: "unit_interval" },
);
```

Unsupported declarations fail when constructing the tool, before executing the
handler. Role owners should declare a scale only after testing every successful
path, including fallback paths. Missing/invalid confidence does not rewrite the
domain analysis or make the MCP invocation an error; consumers can still use
appropriately reviewed calculations independently. Returned native tool failures
pass through unchanged. `NaN` becomes null inside JSON analysis as usual, while
the separately computed `invalid` metadata survives transport serialization.

## Which tools use it

Fifteen tools in four servers are built with `createAnalysisTool`: eight in Geowiz, three in Econobot, two in
Curve-smith and two in Market. None of them declares a scale, and none returns a score: Geowiz returns `null`,
the others return no confidence at all. Their `confidenceStatus` is therefore `unavailable`.
The other ten servers build their tools in another way and do not add this metadata.

A tool that starts to return a score has to declare its scale, and its role has to show what the score means.
This helper does not convert between a 0–100 score and a 0–1 score.

## Verification

`tests/confidence-metadata.test.ts` covers zero, declared positive scores, null/
missing input, non-finite/type/range errors, mismatched units, legacy callers,
untrusted declarations, unchanged calculations and native failures.
`tests/mcp-tool-contract.test.ts` checks the same metadata across a real HTTP
MCP client and matching structured/JSON results. These controls qualify the
shared wrapper and serialization, not a role's calculations or professional calibration.
