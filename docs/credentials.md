# Manage credentials for models, MCP servers and sources

ShaleYeah never stores a credential in its configuration. Configuration holds a
**reference**, and one resolver turns that reference into a value at the moment
of use. The Python employees (`shaleyeah_employee.credentials`) and the
TypeScript servers (`@shaleyeah/sdk`) follow the same rules and are tested
against the same cases in `contracts/fixtures/credential-parity.json`.

## Choose a reference

Use the first option that your provider supports.

| Reference | Where the value lives | Use it for |
| --- | --- | --- |
| `identity:gcp/<customer>/<employee>` | Nowhere. Google mints a short-lived token for the deployment's service account | Cloud deployments (keyless) |
| `secret:vault/<customer>/<employee>/<name>[#field]` | HashiCorp Vault, KV version 2 | Static keys in shared or production use |
| `secret:keychain/<customer>/<employee>/<name>` | macOS Keychain or Linux Secret Service | Local development |
| `file:/absolute/path` | An owned private file (`0600`) | Local development |

`<customer>` and `<employee>` must match the owner of the profile or source that
uses the reference. A reference to another employee's credential is denied
before any backend is contacted. `file:` paths carry no owner, so protect the
file and its parent directory with operating-system permissions.

There is no environment-variable fallback. A provider key in the environment is
never read.

## Current limits

- `identity:gcp` returns a Google OAuth2 access token. Use it with the Vertex AI
  model providers (`vertex-gemini` and `vertex-anthropic`); see
  [bring your own model](model-providers.md). The direct Gemini and Claude APIs need
  an API key.
- Connector configuration 0.2.0 accepts `identity:` references; 0.1.0 accepts only
  `secret:` and `file:`. With the HTTPS transport, an identity reference is sent as a
  bearer token. This has not been tested against a live Google Cloud Storage bucket.
- In TypeScript, `identity:gcp` reads the Google metadata server (GKE, Cloud Run,
  Compute Engine). In Python it uses Application Default Credentials, which also
  covers workload identity federation. On a developer machine, Application
  Default Credentials can be a person's own login; use it only for testing.
- The `<customer>/<employee>` part of an identity reference controls who may use
  it. It does not select a service account: every employee in one process gets
  the same deployment identity. Run employees that need different cloud
  permissions as separate deployments.
- Vault authentication uses a token file. Use Vault Agent, or another tool that
  you trust, to renew it. Other secret managers need an adapter (see below).
- Tests use fakes for Vault, the keychain and Google. No live backend has been
  qualified yet.

## Configure the resolver

Create a private JSON file (`0600`, owned by the service user):

```json
{
  "version": "0.1.0",
  "ttlSeconds": 60,
  "maxAgeDays": 90,
  "vault": {
    "address": "https://vault.example:8200",
    "mount": "secret",
    "tokenRef": "file:/absolute/private/vault-token"
  },
  "keychain": { "enabled": false },
  "gcp": { "enabled": false },
  "auditFile": "/absolute/private/credential-audit.jsonl"
}
```

`file:` always works. Other backends work only when configured. Vault must use
HTTPS, except on loopback. `ttlSeconds` accepts 1–3600 and defaults to 60;
`maxAgeDays` accepts 1–3650 and defaults to 90.

Point each process at a file:

| Process | Setting |
| --- | --- |
| Geologist | `GEOLOGIST_CREDENTIAL_CONFIG_FILE` |
| Reservoir Engineer | `RESERVOIR_ENGINEER_CREDENTIAL_CONFIG_FILE` |
| Curve-smith's notes and production import | `CURVE_SMITH_CREDENTIAL_CONFIG_FILE` |
| Reservoir Engineer's Curve-smith bearer token | `CURVE_SMITH_MCP_ACCESS_TOKEN_REF` (a reference; replaces `CURVE_SMITH_MCP_ACCESS_TOKEN_FILE`) |
| Economist | `ECONOMIST_CREDENTIAL_CONFIG_FILE` |
| Econobot's notes and public data import | `ECONOBOT_CREDENTIAL_CONFIG_FILE` |
| Economist's Econobot bearer token | `ECONOBOT_MCP_ACCESS_TOKEN_REF` (a reference; replaces `ECONOBOT_MCP_ACCESS_TOKEN_FILE`) |
| Risk Analyst | `RISK_ANALYST_CREDENTIAL_CONFIG_FILE` |
| Risk Analysis's public data import | `RISK_ANALYSIS_CREDENTIAL_CONFIG_FILE` |
| Risk Analyst's Risk Analysis bearer token | `RISK_ANALYSIS_MCP_ACCESS_TOKEN_REF` (a reference; replaces `RISK_ANALYSIS_MCP_ACCESS_TOKEN_FILE`) |
| Title Analyst | `TITLE_ANALYST_CREDENTIAL_CONFIG_FILE` |
| Title's public data import | `TITLE_CREDENTIAL_CONFIG_FILE` |
| Title Analyst's Title bearer token | `TITLE_MCP_ACCESS_TOKEN_REF` (a reference; replaces `TITLE_MCP_ACCESS_TOKEN_FILE`) |
| Legal Analyst | `LEGAL_ANALYST_CREDENTIAL_CONFIG_FILE` |
| Legal Analyst's Legal bearer token | `LEGAL_MCP_ACCESS_TOKEN_REF` (a reference; replaces `LEGAL_MCP_ACCESS_TOKEN_FILE`) |
| Market Analyst | `MARKET_ANALYST_CREDENTIAL_CONFIG_FILE` |
| Market's public data import | `MARKET_CREDENTIAL_CONFIG_FILE` |
| Market Analyst's Market bearer token | `MARKET_MCP_ACCESS_TOKEN_REF` (a reference; replaces `MARKET_MCP_ACCESS_TOKEN_FILE`) |
| Drilling Engineer | `DRILLING_ENGINEER_CREDENTIAL_CONFIG_FILE` |
| Drilling's public data import | `DRILLING_CREDENTIAL_CONFIG_FILE` |
| Drilling Engineer's Drilling bearer token | `DRILLING_MCP_ACCESS_TOKEN_REF` (a reference; replaces `DRILLING_MCP_ACCESS_TOKEN_FILE`) |
| Development Planner | `DEVELOPMENT_PLANNER_CREDENTIAL_CONFIG_FILE` |
| Development's public data import | `DEVELOPMENT_CREDENTIAL_CONFIG_FILE` |
| Development Planner's Development bearer token | `DEVELOPMENT_MCP_ACCESS_TOKEN_REF` (a reference; replaces `DEVELOPMENT_MCP_ACCESS_TOKEN_FILE`) |
| Infrastructure Planner | `INFRASTRUCTURE_PLANNER_CREDENTIAL_CONFIG_FILE` |
| Infrastructure's public data import | `INFRASTRUCTURE_CREDENTIAL_CONFIG_FILE` |
| Infrastructure Planner's Infrastructure bearer token | `INFRASTRUCTURE_MCP_ACCESS_TOKEN_REF` (a reference; replaces `INFRASTRUCTURE_MCP_ACCESS_TOKEN_FILE`) |
| Geologist's Geowiz bearer token | `GEOWIZ_MCP_ACCESS_TOKEN_REF` (a reference; replaces `GEOWIZ_MCP_ACCESS_TOKEN_FILE`) |
| Geowiz over stdio | `GEOWIZ_CREDENTIAL_CONFIG_FILE` |
| Geowiz over HTTP | `credentialConfigFile` in the private access JSON |
| Investment Chair | `INVESTMENT_CHAIR_CREDENTIAL_CONFIG_FILE` |
| Decision's public data import | `DECISION_CREDENTIAL_CONFIG_FILE` |
| Investment Chair's Decision bearer token | `DECISION_MCP_ACCESS_TOKEN_REF` (a reference; replaces `DECISION_MCP_ACCESS_TOKEN_FILE`) |
| Research Analyst | `RESEARCH_ANALYST_CREDENTIAL_CONFIG_FILE` |
| Research's public data import | `RESEARCH_CREDENTIAL_CONFIG_FILE` |
| Research Analyst's Research bearer token | `RESEARCH_MCP_ACCESS_TOKEN_REF` (a reference; replaces `RESEARCH_MCP_ACCESS_TOKEN_FILE`) |
| Quality Assurance employee | `QUALITY_ASSURANCE_CREDENTIAL_CONFIG_FILE` |
| QA's public data import | `QA_CREDENTIAL_CONFIG_FILE` |
| Quality Assurance employee's QA bearer token | `QA_MCP_ACCESS_TOKEN_REF` (a reference; replaces `QA_MCP_ACCESS_TOKEN_FILE`) |
| Reporter | `REPORTER_CREDENTIAL_CONFIG_FILE` |
| Reporter's own bearer token | `REPORTER_MCP_ACCESS_TOKEN_REF` (a reference; replaces `REPORTER_MCP_ACCESS_TOKEN_FILE`) |

Give each process its own file and audit path. Without these settings, the
existing `file:` setup works as before. Setting both bearer variables, or a
bearer reference without a resolver and a model profile, stops startup.
The other employees adopt the resolver in their own milestones.

## Store a key

```bash
# macOS Keychain: -w at the end prompts for the value.
security add-generic-password -s shaleyeah -a your-customer/geologist/agent -w

# Linux Secret Service: prompts for the value.
secret-tool store --label="ShaleYeah" service shaleyeah account your-customer/geologist/agent
```

A value must be one word of 8 to 8192 characters. The one exception is an unencrypted
private key for a data source, such as an SFTP login: store the whole key, including its
`BEGIN` and `END` lines. A private key is refused for any other purpose.

In Vault, write the key to `<customer>/<employee>/<name>` under the configured
mount, in a field called `value`. For another field, add `#field` to the
reference. Give the Vault token read access to that employee's path only.

Use a separate vendor key for each employee and purpose, limited to one vendor
project or workspace where the vendor allows it.

## Rotate or revoke a key

1. Create the new key at the vendor while the old one still works.
2. Write it as a new version in Vault, or replace the keychain item or file.
3. Wait at least `ttlSeconds`. New requests then use the new key without a
   restart. Confirm that the audit file shows `"rotated": true`.
4. Disable the old key at the vendor.

To revoke a key at once, disable it at the vendor. Deleting it from the backend
takes effect within `ttlSeconds`. When a backend is unreachable or a key is
gone, requests fail with `credential_unavailable`; no value is used after its
cache period.

## Read the audit file

The resolver writes one JSON line for each use, whether the value was fetched or
cached. Each line has the time, owner, purpose, backend, outcome, version and
`fingerprint` (the first 16 characters of the value's SHA-256). It never has the
value or the reference. `referenceDigest` is a hash that lets you group lines for
one reference.

| Field | Meaning |
| --- | --- |
| `outcome` | `resolved`, `denied` (wrong owner or purpose), `invalid` (malformed reference) or `unavailable` |
| `cached` | `true` when the value came from the short cache |
| `rotated` | The fingerprint changed since the last fetch |
| `warning` | `key_age` (older than `maxAgeDays`) or `expiring` (a long-lived credential with under 7 days left) |

Count lines per `fingerprint` to see use by key version. The count is credential
uses, not vendor requests: one model turn can check the credential several times.
If an audit file is configured and cannot be written, the credential is refused.

## Add a backend

Implement the `Adapter` protocol in Python or `CredentialAdapter` in TypeScript:
one `fetch` method that returns the value, and its version and expiry when known.
Add the backend name to both parsers and to the parity fixture. The resolver
handles ownership, caching, failures and audit.
