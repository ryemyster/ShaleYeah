# Configure permitted Geowiz inputs

Model access and source access are separate. A provider key does not grant a
file read. Geowiz reads files only for one **task**: a customer, an asset, an employee and the exact sources that the
task names. Text in a source cannot change any of that or approve an action.

## Prepare the operator configuration

Everything that Geowiz needs to know is in one private JSON file, named by `GEOWIZ_CONFIG_FILE`. Start from
[local-config.json](../examples/local-config.json), keep it outside the repository with mode 0600 in a folder with
mode 0700, or let the [HTTP setup](HTTP_ACCESS.md#build-and-create-a-private-local-configuration) write it for you.
The dates, folder and hash in the example are placeholders and read no real file.

| Field | What it holds |
| --- | --- |
| `task` | The assignment, with its sources under `inputs`. A source that is not listed is not read. `revision` is the SHA-256 of the file |
| `connectorConfiguration` | Where the sources are, what is known about them and who may read them, see below |
| `sourceOperations` | `read` for analysis, and `export` to put a source into work for a reviewer |
| `directory`, `auditFile` | A private folder for reviews and records, and the log of every read inside it |
| `localOperator` | Your OS user ID, and the subject that the grant names. Another user of the machine is refused |
| `sensitiveFiles` | Every file with a key or token. None of their contents may appear in a draft or a review |
| `correlation`, `qualification` | How events of this run are labelled, and whether it is a `fixture` or `live` |
| `review` | Optional: [who reviews](HUMAN_REVIEW.md) |

The connector configuration uses version 0.1.0 in the example. A 0.2.0 one works too: it replaces
`adapterRef`, `workspaceRoot` and `credentialRef` with separate `transport` and `auth`
selections. See [configuration versions](../../../connectors/README.md#configuration-versions).
LAS and CSV files work in either version. Every [other format](FORMATS.md) needs 0.2.0.

With 0.2.0, the files can stay in a data room: Geowiz can read them over HTTPS, SFTP or
S3-compatible object storage. See
[network locations](../../../connectors/README.md#read-from-a-network-location) for the
settings, and [check a live source](#check-a-live-source) before you use one.

Before enabling it, set:

1. The actual customer/employee owner and customer/asset/task/revision. The
   connector and the task have to name the same ones, and the grant the subject of `localOperator`.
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

Changes count at once if they concern rights: the grant, `sourceOperations` and the review policy. Any other change
stops Geowiz until you start it again. Never put file contents or secrets into a prompt to grant access.

Without a configuration, the tools answer that access is denied. If a record cannot be written, nothing is read.

**From an earlier version:** the separate source, review and audit settings (`GEOWIZ_SOURCE_CONFIG_FILE`,
`GEOWIZ_SOURCE_AUDIT_FILE`, `GEOWIZ_REVIEW_CONFIG_FILE`) are gone. Your old source file becomes
`connectorConfiguration` unchanged, and the settings of the old review file become `review`. Name every
source in `task.inputs`. An old file is refused, not half read.

Hosts for several operators construct `GeologyService` with their own current grants, records and identity, and need
their own qualification for it.

## Read, discover and review

`fetch_source` accepts a configured source ID and returns verified provenance
without private paths or bytes. `get_source_status` checks actual access, bytes,
revision, freshness and format; server `/health` alone does not prove any of them.
Analysis tools accept the configured source ID, exact relative locator or
canonical approved path. They parse a private snapshot of the verified bytes
and return `analysis.sourceArtifact`.

The formation, well-log and quality tools read LAS 1.2 and 2.0. `review_dataset` describes
maps, tables, databases, feeds, other well logs and seismic. [Formats and public data](FORMATS.md) lists what each
one accepts, where public files are and how to prepare them. Any other format returns
`unsupported_capability`.
No tool writes a file that a caller names. Saving a finding is a separate, reviewed step.

These controls prove source access and byte identity, not geology. Read access does not approve a finding, reserve certification or
investment action. The [human review adapter](HUMAN_REVIEW.md) separately checks
the exact evidence/action and current rights before a private finding save.

## Check a live source

This check is opt-in. It needs only the connector configuration, and writes the rest of the private file itself. It runs the installed Geologist client against a protected Geowiz
that reads the first source in your private configuration, and prints a record.

1. Get permission to read the location, and record its terms as the source's usage
   policy, access notes and license notes.
2. Store the login in Vault, the keychain or a private file. Do not put it in the
   configuration, a command or a chat.
3. Write a private 0.2.0 connector configuration, `sources.json`, and a private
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
pnpm test:las
pnpm test:review
```

The controls exercise actual protected MCP calls, permitted LAS provenance,
unconfigured/unapproved paths, changed bytes, revoked grants, audit failure,
disabled writes and private configuration. The connector package also tests
CSV and a fake internal API against common fixtures. Offline native ADK journeys
preserve both provider paths and save confirmation; live-vendor access and
professional quality still need their own evidence.
