# Changelog

## [Unreleased]

- #1176: `requestForPath` also takes the operator's own address of a source (`evidence.uri`).
- #1176: `permitted(principal)` names the configured sources that a caller may fetch now, and fetches none of them. A server can so tell an employee which sources exist after a wrong name.
- #1176: if a row of a map has no position, each row of the sample says whether it has one (`"(position)": "no position in the file"`). The number of such rows alone made a model name the wrong well.

- #975: add `fixedWidthTable`, which reads a published table without separators by the layout that the agency gives, alone or in a zip archive. A line that is too short is refused. `publicTableRuntime` takes the formats of an import as a third argument.

- #1221: `readTableRows` can read one table of an archive with several different ones. Add `readPublishedTable`, its rows together with the column names, and `publicTableRuntime`, what an import needs to fetch such files.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #895: read one section of the Code of Federal Regulations word for word (`cfrFormat`, `readCfrSection`), from the XML of the US Government Publishing Office. A table, picture, formula or footnote is refused, because text cannot show it in full.

- #865: add `@shaleyeah/connectors/rehearsal`, a publisher's website on loopback for the tests of servers that import published files.

- #855: `delimited` also reads tables without a header row and numbers their columns. Add `readTableRows` for a role that needs the rows themselves. An archive can unpack to 256 MB.

- #1044: update `ssh2` to 2.0.0 and `mdb-reader` to 3.2.2. The SFTP transport and the Access reader behave as before.

- #1034: `lasFormat` 0.2.0 accepts LAS 1.2, wrapped logs and curves without a unit. Add `dlisFormat`, `witsmlFormat` and `segyFormat` to `geologyFormats`. A described layer can have `facts` that the file states about itself, and units that a file states win over none.

- #852: add format readers for text tables, Excel, GeoJSON, zipped shapefiles, GeoPackage, KML and feeds in `@shaleyeah/connectors/geology`, and for Access in `@shaleyeah/connectors/access`, which needs the optional peer `mdb-reader` 3.2.0. A format can say what a file holds with the new `describe`, and `runtime.describe` does so for a file it fetched, under the current grant. Adds `saxes` 6.0.0.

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
