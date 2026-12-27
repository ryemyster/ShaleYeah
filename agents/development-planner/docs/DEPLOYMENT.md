# Deploy Development Planner

The employee and the Development backend are separate units. `python -m app.service` runs the employee as a [service](../README.md#talk-to-it). `DEVELOPMENT_PLANNER_SERVICE_CONFIG_FILE` names the people, the tasks and the address. A host with its own identity service opens `DevelopmentPlannerRuntime` instead.

The [Dockerfile](../Dockerfile) builds from the bundle of the extraction check below and starts the service as a user without rights. Development has [its own](../../../servers/development/Dockerfile). Neither image holds source data or a secret. `python3 servers/development/scripts/check-containers.py --bundle BUNDLE --report REPORT` tests both together and needs Docker.

Run the independently installed Python employee and Development MCP backend as separate units. Python >=3.11,<3.14 is declared; CI uses 3.12. Set explicit model profiles and private credential references, a reachable protected MCP URL, private event configuration and durable context storage. No provider or deployment target is hardcoded in employee reasoning.

The extraction check builds independent source exports, employee/helper wheels and backend/helper npm archives. It installs each unit with its declared dependencies and records artifact and lock hashes. The backend's qualification verifier installs contract/evaluation wheels without the employee implementation.

```sh
node servers/development/scripts/check-extraction.mjs --bundle /absolute/empty/development-bundle --report /absolute/private/extraction.json
```

Run that command from the repository root. It requires dependency access and a host that permits the HTTP integration tests. The independent checks cover both offline provider adapters, source/review/context restart, exact qualified human approval, idempotent recording and source revocation. The server then starts from the installed archive with its production dependencies only.

Install the employee wheel and its declared helper wheels in a dedicated Python environment. Install the backend archive and its declared helper archives separately. The employee receives a protected MCP endpoint and private credential references; the backend owns the operator-source bindings and private review/qualification files. Preserve context, review and audit state with their owner permissions and retention settings across restart. A different host, issuer or TLS setup needs its own qualification. Hosting adapters, professional correctness and real operator acceptance remain unverified until separately demonstrated.
