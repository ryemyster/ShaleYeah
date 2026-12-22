# Changelog

## [Unreleased]

- #819: add `httpsTransport`, `s3Transport`, `sftpTransport` (from `@shaleyeah/connectors/sftp`) and `oauth2ClientCredentials`, with an exact folder allowlist, checked DNS answers, TLS 1.2 or later, pinned SSH host keys, size and time limits, request spacing and limited retries. Adds the `ssh2` 1.17.0 dependency; its native code is not built.

- **Breaking 0.2.0 API (#817):** replace `installedAdapters`, `InstalledSourceAdapter` and `operatorFileAdapter` with `transports`, `authProviders` and `formats` (`operatorFileTransport`, `staticKeyAuth`, `standardFormats`). `workspaceRoot` is a setting of the file transport, not part of the shared interface. Add `jsonFormat`, credential renewal and one retry through `SourceAuthenticationError`, a paged `list`, and the `@shaleyeah/connectors/conformance` checks. Accept connector configuration 0.2.0; 0.1.0 is still accepted. A grant that is refused during `withSnapshot` now records a denied audit event. `FetchedSource.artifact` can be a 0.2.0 JSON artifact.

- #815: document the SDK resolver for `resolveCredential`. No runtime behavior changes.

- #542: keep the implemented LAS/CSV producer explicitly bound to source profile 0.1.0 when shared validation also recognizes JSON-source 0.2.0. Existing parsing and source authority are preserved.


- #671: classify verified bytes with invalid declared format as permanent conflicting evidence rather than a retryable source outage. Provenance, current-grant rechecks, private snapshots, source rights and audit behavior are unchanged.

- #574: isolated archive installation now consumes contracts 0.3.0. Connector/source profile and runtime behavior are unchanged; the new event profile stays separate.

- #670: added extractable read-only connector runtime, reviewed installed-adapter
  selection, scoped current grants, private credentials, fail-closed audit,
  bounded LAS/CSV file transport, exact-hash artifacts, real health checks and
  temporary parser snapshots. File and fake internal API conformance plus
  isolated installation require no model or warehouse. No live vendor or
  professional-domain qualification is claimed.
