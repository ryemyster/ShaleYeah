# Configure permitted Geowiz inputs

Model access and source access are separate. A provider key does not grant a
file read. Geowiz now requires a private source binding for file-based MCP
(Model Context Protocol) calls. The binding identifies one employee's current
customer, asset, task/revision and read-only data grant. HTTP uses the authenticated
ingress principal; stdio uses the private local operator identity. Source text
cannot change either identity or approve an action.

## Prepare the operator configuration

After building contracts, connectors, SDK and Geowiz, copy
[local-source-config.json](../examples/local-source-config.json) to your private
0700 configuration directory as `sources.json`, with mode 0600. The template's
dates, root and hash are placeholders and will not fetch a real file.

The template uses configuration version 0.1.0. A 0.2.0 file works too: it replaces
`adapterRef`, `workspaceRoot` and `credentialRef` with separate `transport` and `auth`
selections. See [configuration versions](../../../connectors/README.md#configuration-versions).
LAS and CSV files work in either version. Every [other format](FORMATS.md) needs 0.2.0.

With 0.2.0, the files can stay in a data room: Geowiz can read them over HTTPS, SFTP or
S3-compatible object storage. See
[network locations](../../../connectors/README.md#read-from-a-network-location) for the
settings, and [check a live source](#check-a-live-source) before you use one.

Before enabling it, set:

1. The actual customer/employee owner and customer/asset/task/revision. Match the
   grant's subject ID to your HTTP policy principal, or the local stdio operator.
2. A canonical absolute workspace root owned by the executing user. Its
   directories must not be writable by other users. Set a relative source
   locator beneath it; no `..`, absolute locator or symlink is accepted.
3. The source ID, revision, credential-free logical URI, exact SHA-256 hash and
   accurate as-of time. Do not substitute retrieval time or file modification
   time for the source's age. Compute the hash from the file you reviewed.
4. Actual jurisdiction, access classification, permitted usage-policy version,
   license/access notes and expected LAS curve units. CSV field units must be
   explicitly operator-declared. The operator is responsible for these assertions.
5. Allowed source IDs/operations/scopes, grant expiry and freshness/byte/time
   limits. Both the manifest and grant must permit the request. The runtime
   refreshes the grant before reads and result publication. Source descriptors
   stay fixed for that binding; changed sources/configuration revisions require
   an explicit new binding/restart rather than silently updating a cached input.

For HTTP, add `"sourceConfigFile": "/absolute/private/sources.json"` to the
private access JSON and `source:read` to the granted principal's scopes. Existing
per-tool ingress grants still apply. The launcher uses its existing private
audit file for both ingress and distinct source-access events. Missing/failed
audit prevents execution. Start with the [HTTP setup](HTTP_ACCESS.md).

For local stdio, set both `GEOWIZ_SOURCE_CONFIG_FILE` and
`GEOWIZ_SOURCE_AUDIT_FILE` to private absolute paths, alongside the optional
`GEOWIZ_MODEL_CONFIG_FILE` for synthesis. The source audit file is an owned
regular 0600 append-only log; credentials are resolved independently. Missing
source configuration denies file tools; source config without an audit path
fails startup. Never put file contents or secrets into a prompt to grant access.

Remote/multi-operator hosts inject `sourceRuntime` with a trusted current-grant
service and audit hook. They need their own identity, policy, egress and
deployment qualification.

## Read, discover and review

`fetch_source` accepts a configured source ID and returns verified provenance
without private paths or bytes. `get_source_status` checks actual access, bytes,
revision, freshness and format; server `/health` alone does not prove any of them.
Analysis tools accept the configured source ID, exact relative locator or
canonical approved path. They parse a private snapshot of the verified bytes
and return `analysis.sourceArtifact`; legacy `fileInfo`/`fileMetadata` no longer
act as provenance at the MCP boundary.

The formation, well-log and quality tools read LAS 1.2 and 2.0. `review_dataset` describes
maps, tables, databases, feeds, other well logs and seismic. [Formats and public data](FORMATS.md) lists what each
one accepts, where public files are and how to prepare them. Any other format returns
`unsupported_capability`.
File-tool `outputPath` writes are disabled; saving a finding remains a separate
authorized operation with the employee's existing confirmation boundary.

These controls prove source access and byte identity. Fixed quality metrics,
missing-input geology estimates and full professional LAS interpretation still
require #671. Read access does not approve a finding, reserve certification or
investment action. The [human review adapter](HUMAN_REVIEW.md) separately checks
the exact evidence/action and current rights before a private finding save.

## Check a live source

This check is opt-in. It runs the installed Geologist client against a protected Geowiz
that reads the first source in your private configuration, and prints a record.

1. Get permission to read the location, and record its terms as the source's usage
   policy, access notes and license notes.
2. Store the login in Vault, the keychain or a private file. Do not put it in the
   configuration, a command or a chat.
3. Write a private 0.2.0 `sources.json` and a private
   [credential configuration](../../../docs/credentials.md#configure-the-resolver), both
   with mode 0600. Use a hash that you computed from the file you reviewed.
4. Build contracts, connectors, SDK and Geowiz, then run from the repository root:

   ```sh
   uv run --project agents/geologist --locked python sdk/python/scripts/check_geowiz.py \
     --live-sources /absolute/private/sources.json \
     --credentials /absolute/private/credentials.json
   ```

The record has the transport, hash, size, usage policy, code revision and time. It leaves
out the location, customer, login and log values. A pass shows that Geowiz can reach the
source, sign in and verify the bytes. It says nothing about geological quality.

A source older than `maxAgeSeconds` is refused before it is read. Never declare a false date to
get around this.

A well log or a map can be decades old and still right. To allow old files, use a connector
configuration 0.2.0 without `csv`, `json` or `feed` in its `formats`. There, `maxAgeSeconds` can go
up to 3153600000 (100 years). With one of those three, and in configuration 0.1.0, one year stays
the most. Set the same limit as `maxSourceAgeSeconds` in the Geologist's context policy. The file keeps
its true date everywhere, and the reviewer sees its age in `sourceAges`.

## Verify without external keys

From `servers/geowiz`, after building its dependencies:

```sh
pnpm test
pnpm exec tsx --test --experimental-test-coverage '--test-coverage-include=src/source-*.ts' --test-coverage-lines=90 tests/source-*.test.ts tests/model-provider-boundary.test.ts
```

The controls exercise actual protected MCP calls, permitted LAS provenance,
unconfigured/unapproved paths, changed bytes, revoked grants, audit failure,
disabled writes and private configuration. The connector package also tests
CSV and a fake internal API against common fixtures. Offline native ADK journeys
preserve both provider paths and save confirmation; live-vendor access and
professional quality still need their own evidence.
