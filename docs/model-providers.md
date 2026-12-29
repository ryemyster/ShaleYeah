# Bring your own model

You choose the AI model that each employee runs on, and where it runs: a vendor's
API, your own cloud account, or a server inside your network. You choose it in a
private configuration file. Prompts, tool arguments and model output can never
change the model, its address or its key.

A model does not grant permission to read a source, save a finding or approve
geology. Those checks stay in the tool server.

This guide covers the Geologist (reasoning, built on Google's Agent Development
Kit, ADK) and Geowiz, its separate Model Context Protocol (MCP) tool server
(optional written synthesis). It is the same for the Reservoir Engineer with
Curve-smith and the Economist with Econobot. The Risk Analyst, the Title Analyst, the Legal Analyst, the Market Analyst, the Drilling Engineer, the Development Planner, the Infrastructure Planner, the Investment Chair, the Research Analyst and the Quality Assurance employee have the same choice for their reasoning;
their servers use no model. The employees whose milestone has not started still use the [version 0.1.0 configuration](#create-a-010-configuration) until their
own milestones add the newer one.

## Where to start

**If you work alone, use Gemini or Claude directly.** You need one key and nothing to run. Follow
[create a 0.1.0 configuration](#create-a-010-configuration).

Use a gateway, another vendor or a local server when you have a reason:

| Your reason | Choose |
| --- | --- |
| Data may not leave your network or this machine | A local or internal server (`openai-compatible`) |
| Your company already runs a gateway, or has a contract with another vendor | `openai-compatible` |
| Your cloud account must hold the data and the bill | `vertex-*`, `bedrock-anthropic` or `foundry-anthropic` |

A gateway is one more service to run, pay for and trust. Whoever runs it can read every prompt and
answer, and it can quietly send your request to a different model. Before you configure one here,
[try it in a few minutes](model-trial/README.md) with made-up data. This project recommends no
particular gateway.

## Which models can I use?

| `provider` | Where it runs | Geologist | Geowiz synthesis | Token count before each request |
| --- | --- | --- | --- | --- |
| `gemini` | Google's Gemini API | Yes | Yes | From the provider |
| `anthropic` | Anthropic's Claude API | Yes | Yes | From the provider |
| `vertex-gemini` | Gemini in your Google Cloud project | Yes | Yes | From the provider |
| `vertex-anthropic` | Claude in your Google Cloud project | Yes | No | From the provider |
| `bedrock-anthropic` | Claude in your AWS account (Bedrock) | Yes | No | Upper bound |
| `foundry-anthropic` | Claude in your Azure resource | Yes | No | From the provider |
| `openai-compatible` | Any server with the OpenAI chat completions API | Yes | Yes | Upper bound |

`openai-compatible` covers other vendors, Azure OpenAI, local servers such as
Ollama, vLLM or llama.cpp, and a company gateway or router. Servers differ in how
well they support tools and structured output, so every model must
[prove itself](#prove-the-model-before-you-use-it) first. Our requests and the replies that we
read are tested against the official OpenAI client's published types.

Current limits:

- All tests use offline stand-ins. No live vendor, cloud account or local model
  has been qualified by this project.
- Geowiz refuses the three Claude cloud providers when it starts. Their official
  packages need a newer major version of the Anthropic SDK than this project uses.
  Give synthesis another provider; it does not have to match the Geologist's.
- Structured output is not available to the Geologist on Claude providers.
- Bedrock needs a Bedrock API key and Azure needs a resource API key. AWS roles and
  Azure managed identity are not available yet. Google Cloud can use
  [keyless identity](credentials.md).
- Proxy settings in the environment, such as `HTTPS_PROXY`, are ignored. The server
  must reach the address in the profile directly.
- There is no automatic switch to another model. If a model fails, the request
  stops with `model_unavailable`. A reply that reaches `maxOutputTokens` stops with
  `reply_incomplete`, because half an answer reads like a whole one: raise the limit, or ask for less.

## Configure a model (version 0.2.0)

Create the file outside the repository, owned by you, with permissions `0600`.
This example runs the Geologist and Geowiz on a gateway inside your network:

```json
{
  "version": "0.2.0",
  "agent": {
    "version": "0.2.0", "id": "geologist-agent", "revision": "r1",
    "purpose": "agent",
    "owner": { "customerId": "your-customer", "employeeId": "geologist" },
    "provider": "openai-compatible",
    "model": "your-pinned-model-id", "modelRevision": "your-approved-revision",
    "endpoint": "https://models.your-company.example/v1",
    "credentialRef": "secret:vault/your-customer/geologist/agent",
    "deployment": { "project": null, "region": null, "apiVersion": null, "maxTokensField": "max_tokens" },
    "residency": "on-premises",
    "trust": {
      "network": "private",
      "caFile": "/absolute/private/company-ca.pem",
      "clientCertificateFile": "/absolute/private/client.pem",
      "clientKeyFile": "/absolute/private/client-key.pem"
    },
    "capabilities": { "toolUse": true, "structuredOutput": true },
    "limits": { "timeoutMs": 60000, "maxAttempts": 2, "maxOutputTokens": 2048, "maxRequests": 8, "maxInputChars": 65536 }
  },
  "synthesis": { "...": "the same fields, with purpose \"synthesis\" and its own credentialRef" },
  "judge": null,
  "endpointPolicy": {
    "allowedEndpoints": ["https://models.your-company.example/v1"],
    "allowedResidency": ["on-premises"]
  },
  "qualificationFile": "/absolute/private/geologist-qualification.json"
}
```

| Field | What to enter |
| --- | --- |
| `model` | A fixed model ID. An ID that contains `latest` is refused |
| `endpoint` | The base address, without a trailing slash, query or password. For `openai-compatible`, the part before `/chat/completions` |
| `credentialRef` | A [credential reference](credentials.md). Use `null` only for a server on the same machine |
| `deployment` | `project` and `region` for Google Cloud; `region` for Bedrock; `apiVersion` only if your server needs an `api-version` value. Some newer models need `maxTokensField` set to `max_completion_tokens` |
| `residency` | Where the model runs: `vendor-hosted`, `customer-cloud` or `on-premises`. It is recorded with every answer |
| `trust.network` | `public`, `private` (your network) or `loopback` (this machine). Encryption (HTTPS) is required except on `loopback` |
| `trust` files | Your company's certificate authority, and a client certificate if the gateway asks for one. The key file must have permissions `0600` |
| `endpointPolicy` | Every address and residency this employee may use. A profile outside the list stops the load. To keep a sensitive role inside your network, allow only `on-premises` |

Addresses for the other providers:

| `provider` | `endpoint` |
| --- | --- |
| `vertex-gemini`, `vertex-anthropic` | `https://<region>-aiplatform.googleapis.com`. For region `global`: `https://aiplatform.googleapis.com`. For `us` or `eu`: `https://aiplatform.<region>.rep.googleapis.com` |
| `bedrock-anthropic` | `https://bedrock-runtime.<region>.amazonaws.com` |
| `foundry-anthropic` | `https://<resource>.services.ai.azure.com/anthropic` |

Agent, synthesis and judge can each use a different provider. A judge must use a
different model and a different credential from the work it grades.

"Upper bound" in the first table means that the provider has no public token
counter that this project can call. The employee then assumes one token for each
byte of the request. That is always at least the real count, and often several
times higher, so allow for it when you set the context token limit.

## Prove the model before you use it

A Geologist with a 0.2.0 file starts only when `qualificationFile` holds current
evidence for exactly this configuration. Without it, startup stops with "Model is
not qualified for this role". Run these steps from `agents/geologist`, or from another employee's folder
for that employee.

1. Check that the model calls tools reliably. This sends nine short requests with
   made-up data; a hosted vendor bills you for them.

   ```bash
   uv run --locked python -m shaleyeah_employee.model_conformance check \
     --models /absolute/private/models.json \
     --credentials /absolute/private/credentials.json \
     --output /absolute/private/conformance.json
   ```

   Leave out `--credentials` if the profile uses a `file:` reference or none. The
   model must choose the right tool with correct values, use the tool's result, and
   answer without a tool when told to. One miss fails the check.

   For `openai-compatible`, the check also fails if another model answered than the one you
   configured. The report lists who answered in `servedModels`. If your server uses other names, for
   example an Azure deployment name, set `modelRevision` to the exact name that it reports.
   `capability_refused` means that the server does not support tool calls or JSON-schema output.

2. Qualify the Geologist with this model. Follow
   [reference qualification](../evaluations/docs/qualification.md) with a policy whose
   candidate names the same provider, model ID and revision, and keep the decision
   file. The role's control, edge and boundary cases must all have their expected
   result.

3. Join the two results into the qualification file:

   ```bash
   uv run --locked python -m shaleyeah_employee.model_conformance record \
     --models /absolute/private/models.json \
     --conformance /absolute/private/conformance.json \
     --decision /absolute/private/decision.json \
     --output /absolute/private/geologist-qualification.json
   ```

The evidence is tied to the profile. If you change the model, address, limits or any
other setting except the credential and certificate paths, repeat the steps. It also
stops working when the decision expires. Passing shows that the model fits the
offline cases. It is not professional acceptance of its geology.

Geowiz checks the configuration but not this evidence, because synthesis is optional,
is always labelled unreviewed, and cannot change measured results.

To change models, prepare and qualify a second file, then point
`GEOLOGIST_MODEL_CONFIG_FILE` and Geowiz's model setting at it and restart both. Events
record the model you configured and the model the provider says it used.

## Adapter versions

| Part | Version |
| --- | --- |
| Python | ADK 2.17.1, google-genai 2.34.0, anthropic 1.13.0 |
| Node | @google/genai 3.12.0, @anthropic-ai/sdk 1.23.0 |

Only public ADK and vendor interfaces are used. Changing one of these versions needs
the conformance and role tests again. If a provider does not report the model it
served, that field stays empty; a declared revision does not prove that a provider's
model never changes.

Geowiz file tools also need [private source setup](../servers/geowiz/docs/DATA_SOURCES.md).
Without it, reads are denied even with a valid model key.

## Create a 0.1.0 configuration

Version 0.1.0 covers the direct Gemini and Claude APIs. It keeps working, needs no
qualification file, and is the only version that the employees whose milestone has not started accept today.

1. Create an agent key file, synthesis key file and `models.json` outside the
   repository. Make them owned private regular files with permissions `0600`;
   protect the parent directory too. Symlinks and shared files are rejected.
2. Start with the following structure. Replace model/revision placeholders with
   your approved IDs and qualification revisions. References name files and
   never contain key values. Agent and synthesis use dedicated references.
3. Retain the same customer, employee and provider for production. Set `judge`
   to `null` until a separately owned judge profile is configured.

```json
{
  "version": "0.1.0",
  "agent": {
    "version": "0.1.0", "id": "geologist-agent", "revision": "qualified-r1",
    "purpose": "agent",
    "owner": { "customerId": "your-customer", "employeeId": "geologist" },
    "provider": "gemini", "model": "your-pinned-model-id",
    "modelRevision": "your-approved-model-revision",
    "endpoint": "https://generativelanguage.googleapis.com",
    "credentialRef": "file:/absolute/private/agent-key",
    "capabilities": { "toolUse": true, "structuredOutput": true },
    "limits": { "timeoutMs": 30000, "maxAttempts": 1, "maxOutputTokens": 2048, "maxRequests": 8, "maxInputChars": 65536 }
  },
  "synthesis": {
    "version": "0.1.0", "id": "geologist-synthesis", "revision": "qualified-r1",
    "purpose": "synthesis",
    "owner": { "customerId": "your-customer", "employeeId": "geologist" },
    "provider": "gemini", "model": "your-pinned-model-id",
    "modelRevision": "your-approved-model-revision",
    "endpoint": "https://generativelanguage.googleapis.com",
    "credentialRef": "file:/absolute/private/synthesis-key",
    "capabilities": { "toolUse": true, "structuredOutput": true },
    "limits": { "timeoutMs": 30000, "maxAttempts": 1, "maxOutputTokens": 2048, "maxRequests": 2, "maxInputChars": 65536 }
  },
  "judge": null
}
```

For Anthropic, use its endpoint and approved model ID. Set the agent's
`structuredOutput` to `false` and synthesis's to `true`. A judge cannot reuse
either production credential reference. `file:` references work without further
setup and need POSIX ownership and permission checks. For Vault, the OS keychain,
rotation and a usage audit, configure the [credential resolver](credentials.md).

Limits are mandatory: timeout 1–120000 ms, attempts 1–3, output tokens 1–16384,
requests 1–100 and input characters 1–262144. Native retries stay inside the
attempt limit and outer deadline. Agent counts reset per ADK invocation.
Geowiz starts a fresh synthesis budget per tool operation. These bounds do not
implement monetary quotas or token billing. Streaming output is buffered until
validation. Scoped logging suppresses native debug payloads and redacts resolved
credentials/references before emission.

## Start the two processes

Complete [MCP access setup](../servers/geowiz/docs/HTTP_ACCESS.md) first. The customer and employee of the synthesis
profile have to be the ones of Geowiz's task. Model setup does not grant save permission.

Set `GEOWIZ_MODEL_CONFIG_FILE` to the absolute `models.json` path, for `pnpm start:http` and for a stdio child with
`pnpm start`. Startup and deterministic tools work without a model key; synthesis requires one.

From `agents/geologist`:

```bash
GEOLOGIST_MODEL_CONFIG_FILE=/absolute/private/models.json \
GEOWIZ_MCP_URL=http://127.0.0.1:3001/mcp \
GEOWIZ_MCP_ACCESS_TOKEN_FILE=/absolute/private/mcp-token \
agents-cli run "Analyze the approved LAS artifact without saving the result"
```

The agent discovers Geowiz's public effective profile before synthesis and
checks it against its expected binding. A mismatch stops dispatch. This check
cannot choose another key or grant scopes. Geowiz checks authenticated ownership
and keeps the injected runtime private to its server instance.

`GOOGLE_API_KEY`, `GEMINI_API_KEY` and `ANTHROPIC_API_KEY` do not configure this reference. Missing configuration/key,
ownership, credential and cancellation failures return explicit errors.
Geowiz LAS analysis is deterministic; optional synthesis adds an unreviewed
cited note. Model outage or invalid annotation marks the result partial while
preserving measured inputs. Missing runtime configuration leaves annotation
unconfigured; the Geologist pair still checks its explicit selected binding.
See the [LAS review contract](../servers/geowiz/docs/LAS_REVIEW.md). TOC,
maturity, net pay and drilling targets stay unknown without supporting evidence.

## Verify without paid requests

Build SDK and Geowiz, then run from `agents/geologist`:

```bash
GEOLOGIST_PROVIDER_TRACE_DIR=/tmp/geologist-provider-traces \
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python -m shaleyeah_evaluations tests/eval/eval_config.json \
  --role geologist \
  --dataset geologist.reference=tests/eval/datasets/geologist-adk-reference.json
```

Native SDK/ADK calls run against explicit offline transports. Formation controls
use actual protected Geowiz. Other role controls use a fixture MCP client to
check mappings and save confirmation. Traces contain generated runtime events;
pytest checks plumbing and policy, including a proposed save paused before
dispatch. Profile validation checks reviewed dataset bytes and installed metric
selection without executing a judge. These fixtures do not qualify real model choices, geological accuracy,
source rights, durable review or investment decisions. The portable profile is not a stock agents-cli grading config. Its
ADK trace adapter grades frozen work and supports the separately configured
BYO judge. It records the judge/model revision and treats missing or failed
judges as infrastructure errors. See [grading steps](../agents/geologist/docs/LOCAL_TESTING.md#run-adk-evals).
The [qualification gate](../evaluations/docs/qualification.md) has the promotion rules. These fixtures make no paid request.
