# Security Policy

Checks happen in the tool server that does the work. A prompt, a model's answer, a tool
argument or a session ID never grants permission.

## Who may call a tool

- An HTTP server does not start without an [access configuration](sdk/docs/http-access.md).
  Every request needs a credential, and each tool has its own scopes. A tool without a rule
  is denied.
- The default address is `127.0.0.1`. The server has no TLS of its own, so put one in front of
  it before you open it to a network.
- A server that a program starts on the same machine (STDIO) has no login. The person or
  program that starts it is trusted.

## What an employee may read

The operator lists the sources. Geowiz and Econobot read them through the shared
[connector runtime](connectors/README.md), which checks the grant, the hash and the revision of
each file and records the read. The other servers check their own private source lists, and
move to the shared runtime one by one.

## What needs a person

An enrolled reviewer approves the exact work before the Geologist saves it. The owner can let a
[policy](servers/geowiz/docs/AUTONOMY.md) approve routine private findings. Capital
commitments, binding bids, legal filings, publishing and deleting records always need a
person ([ADR 0005](contracts/docs/0005-owner-autonomy.md)).

## Secrets

- Configuration holds a [reference](docs/credentials.md) to a secret, never the secret.
- Model, tool server and source keys are not read from the environment. Two older paths still
  do that: `EIA_API_KEY` for the Market server's public prices, and `ANTHROPIC_API_KEY` for
  the old `callLLM` helper, which is being removed.

## Logs

Access records and [employee events](docs/employee-events.md) hold times, decisions and hashed
references. They leave out credentials, prompts, tool arguments and file content. If a required
access record cannot be written, the request is refused.

## Where data goes

- **The model provider that you configure receives the evidence in each request.** To keep data
  on your own machines, use a [local model](docs/model-providers.md).
- Tasks, reviews and approved findings are stored in private files on your machine. ShaleYeah
  does not encrypt them, so use disk encryption.

## File Format Licensing

SHALE YEAH's proprietary file format support (e.g., `.accdb`, `.docx`, ARIES `.adb`) is provided under the DMCA Section 1201(f) interoperability exception, which permits reverse engineering for compatibility with independently created programs.

Users are **solely responsible** for obtaining appropriate software licenses for any proprietary formats they process and for complying with all applicable EULAs. SHALE YEAH does not provide, distribute, or include any proprietary software licenses. File format support is provided for interoperability purposes only.

This approach is consistent with established legal precedent (*Sega v. Accolade*, 1992) and the Apache 2.0 license liability disclaimers under which this project is distributed. See [LICENSE](LICENSE) for full terms.

## Vulnerability Reporting

If you discover a security vulnerability, please report it responsibly:

1. **Do not** open a public GitHub issue
2. Email: support@ascendvent.life
3. Include: description, reproduction steps, and potential impact
4. We will acknowledge within 48 hours and provide a fix timeline

## License

SHALE YEAH is licensed under Apache-2.0. See [LICENSE](LICENSE) for details.
