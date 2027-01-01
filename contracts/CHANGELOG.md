# Changelog

## [Unreleased]

- #1384: update `js-yaml` to 4.3.3, which closes a security alert. Only the generator of the TypeScript types loads it; the generated types are unchanged.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #895: connector configuration 0.2.0 accepts the format `cfr`, one section of the Code of Federal Regulations.

- #1061: update the locked libraries to versions without known vulnerabilities.

- #1034: connector configuration 0.2.0 accepts the formats `dlis`, `witsml` and `segy`, at any age.

- #852: connector configuration 0.2.0 accepts the formats `delimited`, `xlsx`, `access`, `geojson`, `shapefile`, `geopackage`, `kml` and `feed`. `JsonSourceArtifact` is now `PluggableSourceArtifact` and covers them. All of them but `feed` may be up to 100 years old, like well logs.

- #1021: connector configuration 0.2.0 accepts `maxAgeSeconds` up to 100 years if `formats` is only `las`. Other formats and 0.1.0 keep one year. An autonomy policy can allow evidence of the same age.

- #831: add the `autonomy-0.1.0` records, an owner's policies and the stop switch, with `validateAutonomySettings` and `validateAutonomyStop` in `@shaleyeah/contracts/autonomy` and `shaleyeah_contracts.autonomy`. Add ADR 0005.

- #995: ADR 0004 distinguishes replacing a role's server (C2) from attaching extra servers. No schema changes.

- #1023: update the MCP library versions stated in ADR 0004. No schema changes.

- #819: add `@shaleyeah/contracts/network` with `addressNetwork`, the public/private/loopback address rules that model endpoints and data sources share. No schema changes.

- #817: add private connector configuration 0.2.0 (`PluggableConnectorConfiguration`) with separate transport and sign-in selections, JSON sources and the `list` operation, validated by the existing Python and TypeScript functions. `validateConnectorConfiguration` returns `AnyConnectorConfiguration`. Existing 0.1.0 configuration and all wire records are unchanged.

- #816: add `fixtures/model-profile-parity.json`, the model profile 0.2.0 cases shared by Python and TypeScript. No schema changes.

- #815: add `fixtures/credential-parity.json`, the reference-parsing cases shared by the Python and TypeScript resolvers. No schema changes.

- #542: publish explicitly selected JSON-source artifact profile 0.2.0 and generated/validated Python/TypeScript bindings. Preserve closed LAS/CSV source and employee 0.1.0 values; unknown versions and automatic format downgrade fail.


- #574: contracts package 0.3.0 adds separate event profile 0.1.0, Python/TypeScript validation/redaction, generated types, shared adversarial fixtures and isolated archive exports. Existing employee/source profiles remain unchanged.


- #670: added separate connector profile 0.1.0, explicit Python/TypeScript source/private-configuration validators, offline shared-schema resolution, generated bindings and isolated npm/wheel controls. Existing employee schema 0.1.0 remains unchanged. Public package API advances to 0.2.0; structural validation does not authorize reads.

- Added ADR 0004 for #572: mandatory/conditional employee/tool compositions,
  pinned MCP 2025-11-25 profile, deferred A2A, discovery/schema/state mapping,
  context/review/credential boundaries, cancellation/deadline requirements and
  adapter upgrade/deletion owners. Added 34 shared validator cases and a bound
  external employee control; 28 adapter scenarios and an MCP transcript remain
  future acceptance targets. No production schema, dependency or runtime change.

- Added ADR 0003 for #573: trusted principal/policy provenance, explicit local and
  remote modes, protected operations, exact-revision review, replay/idempotency,
  audit failure/reconciliation, credentials and source/workspace/egress limits.
  Added 32 shared executable validator cases and 28 future runtime acceptance
  scenarios; both languages verify the review/input/operation reference chain.
  Existing 0.1.0 schema and runtime enforcement boundaries remain unchanged.

- Added ADR 0002 and synthetic context lifecycle cases for #571, covering private
  ownership, reviewed handoffs, deterministic retrieval/budgets, source-preserving
  compaction, invalidation and export/deletion; both languages verify record shapes
  and review/source bindings. Runtime enforcement remains #672/#673/#573.

- Added canonical 0.1.0 employee charter, task, work-product, context and review
  schemas with generated TypeScript declarations and Python/TypeScript validation.
- Added shared fixtures, scope/revision/policy comparisons, coverage gates,
  declaration drift checks and isolated distribution verification for #568.
