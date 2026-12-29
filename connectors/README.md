# Role data connectors

A connector retrieves a permitted source and records which bytes were used.
Adding a source takes configuration and, at most, one small adapter.

Three kinds of installed plug-in do the work. Each one is chosen separately:

| Plug-in | What it does | Included today |
| --- | --- | --- |
| Transport | Gets the bytes from a place | `operatorFileTransport` (a folder that the operator owns), `httpsTransport`, `s3Transport`, `sftpTransport` |
| Sign-in | Supplies a credential for the transport | `staticKeyAuth` (an API key, password or private key), `oauth2ClientCredentials` |
| Format | Checks that the bytes have the declared shape and units, and can say what a file holds | `lasFormat`, `csvFormat`, `jsonFormat`, and the [geological formats](#geological-formats) |

The host installs reviewed plug-ins, and a private configuration file selects them by
ID and version. Nothing is downloaded while running. A model can never supply a
location, a setting or a permission.

Plug-ins only move and check bytes. The runtime decides access, in an order that does
not change:

1. Check the current grant.
2. Sign in, then check the grant again.
3. Run the transport.
4. Compare the hash, revision and date with the configured source.
5. Check the format and units.
6. Check the grant once more, then publish.

Each step is recorded. If the record cannot be written, the read stops.

## Configuration versions

The private configuration names the source locations, the credential reference and the
plug-ins. None of that appears in the published records.

- **0.2.0** selects a `transport` and an `auth` (sign-in) separately, supports JSON
  sources, and can allow the `list` operation. See the
  [schema](../contracts/shaleyeah_contracts/schemas/data-connectors-0.2.0.schema.json)
  and this [example](../contracts/fixtures/data-connectors-0.2.0.json).
- **0.1.0** names one `adapterRef`, a `workspaceRoot` and an optional `credentialRef`.
  It keeps working: the runtime reads it as the file transport with the static-key
  sign-in. See the
  [schema](../contracts/shaleyeah_contracts/schemas/data-connectors-0.1.0.schema.json).

LAS and CSV sources are published as 0.1.0 source artifacts, and every other format as 0.2.0.

## Read from a network location

A network transport reads only from the folders in `allowedLocations`. A source's
`locator` is the full URL of one file below one of them. Anything else is refused
before a connection is opened.

| Transport | Locator | Required settings | Credential |
| --- | --- | --- | --- |
| `https` | `https://data.example/room/well.las` | `allowedLocations` | An OAuth2 token or key, sent as a bearer token. Set `apiKeyHeader` to use another header. None for public files |
| `s3` | `s3://bucket/wells/well.las` | `allowedLocations`, `endpoint`, `region`, `accessKeyId` | The secret access key |
| `sftp` | `sftp://data.example/room/well.las` | `allowedLocations`, `username`, `signIn` (`password` or `private-key`), `hostKeys` | The password or private key |

```json
"transport": {
  "ref": { "id": "sftp", "version": "0.1.0" },
  "settings": {
    "allowedLocations": ["sftp://data.example/room/wells/"],
    "username": "geologist-reader",
    "signIn": "private-key",
    "hostKeys": ["SHA256:replace-with-the-43-character-fingerprint"]
  }
},
"auth": {
  "ref": { "id": "static-key", "version": "0.1.0" },
  "credentialRef": "secret:vault/your-customer/geologist/data-room",
  "settings": {}
}
```

Write each URL in its normal form: lower-case host, spaces as `%20`, no default port for
HTTPS, no user name and no `..`. An allowed folder ends with `/`.

Optional settings:

| Setting | Applies to | Default | Meaning |
| --- | --- | --- | --- |
| `network` | All, and OAuth2 | `public` | Where the host must be: `public`, `private` or `loopback`. DNS answers are checked too. Cloud metadata addresses are always refused |
| `caFile` | `https`, `s3`, OAuth2 | Public authorities | Absolute path of a private certificate authority. Only that authority is then trusted |
| `requestsPerSecond` | `https`, `s3`, OAuth2 | 5 | Spacing between requests |
| `revision` | `https`, `s3` | `operator-declared` | `source-reported` compares your configured revision with the object version or ETag |
| `addressing` | `s3` | `path` | `virtual-host` puts the bucket in the host name |

**OAuth2 client credentials** (`oauth2-client-credentials`) needs `tokenUrl` and
`clientId`, and accepts `scope`, `audience` and `clientAuthentication` (`basic` or
`body`). The credential reference holds the client secret.

**SFTP host keys** prove which server you reached. The key is checked before any
credential is sent. Ask the data room's owner for the fingerprint, or compare with
them what `ssh-keyscan data.example | ssh-keygen -lf -` prints. List each key that the
server offers. One connector reads from one SFTP server.

What the transports do not do:

- They never follow a redirect, so a site that hands out signed download links needs its
  final address in `allowedLocations`.
- They connect directly and ignore proxy settings.
- HTTPS and S3 ask a busy server (429, 502, 503, 504) at most three times. SFTP does not
  retry.
- S3 needs a long-lived access key. Temporary session tokens are not supported.
- `list` works only with the file transport.
- Encrypted private keys and SFTP agents are not supported.

`sftpTransport` has its own import, `@shaleyeah/connectors/sftp`, so that only hosts that
use it load the [`ssh2`](https://github.com/mscdex/ssh2) library (1.17.0). Its optional
native code is not built.

Tests run against local servers on loopback. The object-storage signature is checked
against the examples that AWS publishes. To also test SFTP against your system's OpenSSH
server, set `SFTP_OPENSSH_CHECK=1`. No vendor's service has been qualified.

## Geological formats

A host that reads geological data installs these next to `standardFormats`:

```typescript
import { accessFormat } from "@shaleyeah/connectors/access";
import { geologyFormats } from "@shaleyeah/connectors/geology";

const formats = [...standardFormats, ...geologyFormats, accessFormat];
```

| Import | `format` | Reads |
| --- | --- | --- |
| `geologyFormats` | `delimited`, `xlsx` | Text tables, alone or several in a zip archive; Excel workbooks |
| | `geojson`, `shapefile`, `geopackage`, `kml` | Maps; shapefiles as one zip archive |
| | `feed` | Atom and RSS 2.0, with GeoRSS positions |
| | `dlis`, `witsml` | Well logs: DLIS (RP 66 version 1) and WITSML 1.4 |
| | `segy` | SEG-Y headers; the recorded samples are counted only |
| `fixedWidthTable(columns).format`, from `./geology` | `delimited` | Text tables without separators. You bring the layout that the agency publishes: for each column its first character and its length |
| `cfrFormat`, from the main import | `cfr` | One section of the US Code of Federal Regulations, word for word. `readCfrSection` returns its text and edition |
| `accessFormat` | `access` | `.mdb` and `.accdb`. Install `mdb-reader` 3.2.2 with it |

`await sources.describe(fetched, principal)` returns what a fetched file holds: its layers, fields,
declared units, gaps, ranges, reference system, extent, five sample rows, and in `notRead` whatever
it left out. It checks the grant again first. It never interprets or converts a value.

The files are not trusted. An archive can unpack to at most 256 MB, and a name that leaves it is
refused. XML with a document type is refused, so it cannot define or fetch anything. A GeoPackage is
opened read-only from a private copy, and only its plain tables are read, never a view. Excel
formulas and links in a map are never followed. Encrypted DLIS records are counted and left out. A password-protected Access file is refused.

To add a format, write one `SourceFormatProfile`, normally with `datasetFormat` in
`src/geology/dataset.ts`, and add its name to the 0.2.0 schema. The tests in
`tests/geology.test.ts` compare each reader with an
[independent tool](tests/fixtures/geology/README.md).

## Use and verify

From the repository root, install locked dependencies and build the two packages:

```sh
pnpm install --frozen-lockfile
pnpm --dir contracts build
pnpm --dir connectors build
pnpm --dir connectors test
pnpm --dir connectors lint
pnpm --dir connectors check:isolation
```

The last command packs and installs both packages in a temporary consumer and
checks file/API controls and the conformance checks without an agent, coordinator, warehouse or model client.
The packages have not been published to a registry. Extraction needs the built
contracts archive, this archive and the pinned `csv-parse`, `saxes` and `ssh2` dependencies.
The tests need the `openssl` command to make throwaway certificates.

```typescript
import {
  createConnectorRuntime,
  operatorFileTransport,
  standardFormats,
  staticKeyAuth,
} from "@shaleyeah/connectors";

const sources = createConnectorRuntime(privateConfiguration, {
  transports: [operatorFileTransport],
  authProviders: [staticKeyAuth],
  formats: standardFormats,
  currentGrant: () => policyService.currentSourceGrant(),
  audit: event => auditService.persist(event),
});
const request = sources.request(approvedSourceId);
const fetched = await sources.fetch(request, authenticatedPrincipal, cancellation);
await sources.withSnapshot(fetched, authenticatedPrincipal, file => parseApprovedFile(file), cancellation);
```

`policyService`, `auditService`, `authenticatedPrincipal` and the parser are the
host's trusted dependencies, not library defaults. A grant binds subject,
customer, asset, task/revision, employee, source IDs, operation, scopes, rights
policy and expiry. It is checked before credentials/transport and before data
publication. Revocation stops later access, including publication after parsing.
Audit failures also stop execution/publication. Events contain allowed IDs,
revisions, stages, times and the verified retrieved hash; no source text,
private path, credential or vendor error is logged.

## File and evidence rules

The file transport requires a canonical absolute POSIX workspace root, owned
by the executing OS user, with directories that others cannot write. Protect
ancestor directories and source configuration using OS permissions. Configured
relative locators cannot traverse out of that root or follow symlinks. Reads
must be regular files and fit the configured byte/time limits. Unsupported
hosts supply a separately qualified adapter. A private 0700 snapshot directory
and 0400 file hold only the verified bytes while the parser runs; they are
removed afterward. Changed bytes/revisions, missing access, stale dates,
unsupported adapters, bad format shape or mismatched units produce failures.
Health performs the same checks rather than trusting cached readiness.

Verified bytes that violate their declared LAS/CSV shape return
`conflicting_evidence`. Correct the input or declaration; a network retry
cannot fix that format error. Unavailable transport remains a separate failure.

The artifact separates retrieval time from the source's declared/reported
as-of time. SHA-256 binds the actual bytes; logical source URI, revision,
jurisdiction, access class, usage policy, access/license notes and adapter/parser
versions travel with the artifact. This metadata supports later eval/context
consumers; it does not certify geology, legal rights or human approval.

CSV uses [`csv-parse`](https://csv.js.org/parse/) 7.0.3 with bounded records,
strict quotes/column counts and operator-declared field units. Values are not
coerced; zero stays zero. The narrow LAS (Log ASCII Standard) profile requires
version 2, unwrapped V/W/C/A sections, named curve units and numeric rows.
It also accepts the existing fixture's explicit curve-name row. This transport
profile is not a complete LAS standard validator or geological-quality judge.
LAS units come from the header; conflicting declarations fail.

JSON sources must be an object or a list, at most 64 levels deep. A declared unit names
its field with dots, such as `wells.depth`; lists on the way are searched.

## Add an adapter

Check first whether configuration is enough: a new folder, source or unit needs no code.

1. **Write one plug-in.** Implement the matching interface in
   [`src/plugins.ts`](src/plugins.ts):
   - `SourceTransport`: `open(settings)` checks the settings, then `fetch` returns the
     bytes, revision and date. Refuse unknown settings. Respect `maxBytes` and the abort
     `signal`. Throw `SourceAuthenticationError` if the source refuses the credential.
     `list` is optional.
   - `SourceAuthProvider`: `authorize` returns a credential. Add `expiresAt` when it
     expires, and the runtime reuses it until 30 seconds before then.
   - `SourceFormatProfile`: `inspect` returns the units it found, or throws.
2. **Run the shared checks** in the plug-in's own tests:

   ```typescript
   import { checkTransport } from "@shaleyeah/connectors/conformance";

   await checkTransport(myTransport, { settings, source, expected, credential, denied, refused });
   ```

   `checkAuthProvider` and `checkFormatProfile` work the same way. They cover unknown
   settings, size and time limits, locations outside the settings, refused credentials
   and malformed bytes. They need no network.
3. **Install it** in the host's `transports`, `authProviders` or `formats` list, and
   select it in the configuration by ID and version.

You do not write any of the access checks, hashing, auditing or token storage. Keep SDK
objects, sessions and credentials out of errors and results.

**To test a server that imports published files,** `@shaleyeah/connectors/rehearsal` has
`openPublisher`, an HTTPS site on loopback, and `publisherConfiguration`, a connector
configuration that reads it. They need `openssl`.

Credentials come from `resolveCredential`. The SDK's `connectorCredentialResolver`
supplies one that resolves only as the source's own employee; see
[credentials](../docs/credentials.md). A signed-in credential is kept in memory for one
employee and one source, and is never shared. If the source refuses it, the runtime
signs in again once and retries once.

Passing the checks shows that an adapter keeps the runtime's rules. A live vendor still
needs its own review of terms, network access and data rights.

## List a location

`sources.list(principal, { cursor, limit })` returns one page of what a location holds.
It is for the operator who registers sources, not for a model: it shows private
locations. It works only with a 0.2.0 configuration whose manifest and grant both allow
`list`.

The [role evidence matrix](../docs/employee-role-matrix.md) names industry sources
by employee. The [EIA API](https://www.eia.gov/opendata/documentation.php) and
[Energistics standards](https://energistics.org/the-standards) inform future
adapters; neither is a mandatory service. Our design separates source identity,
retrieval and derivation following [W3C provenance concepts](https://www.w3.org/TR/prov-dm/),
and separates membership/rights/policy following the [OSDU policy boundary](https://osdu.pages.opengroup.org/platform/security-and-compliance/policy/).
These are design choices, not OSDU compatibility or live-vendor certifications.

Geowiz is the first consumer. See its [source setup](../servers/geowiz/docs/DATA_SOURCES.md).
Professional LAS/QC repair, durable context, protected human continuation and
reference deployment remain in their respective plan issues.
