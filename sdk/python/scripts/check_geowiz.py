"""Offline interoperability control: installed Python role/client to actual Geowiz.

These assertions qualify transport/auth and source-byte access only. LAS observations
do not certify professional correctness, human acceptance or a review grant.

With --live-sources, the same journey reads one real location that you configured and
writes a record of it. That is opt-in: CI and the default run never use the network.
"""

import argparse
import asyncio
import json
import os
import re
import runpy
import subprocess
import time
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory

import httpx
from app.geowiz_mcp import GeologistTools, backend_config

from shaleyeah_mcp import MCPClientError

REPO = Path(__file__).resolve().parents[3]


FIXTURE = runpy.run_path(str(REPO / "servers/geowiz/tests/fixtures/binding_fixture.py"))


def fixture_source(private):
    """A local sample file with an explicit offline source declaration."""
    source = private / "transport-control.las"
    source.write_bytes((REPO / "servers/geowiz/tests/sample-files/sample.las").read_bytes())
    principal = {"subjectId": "reference-operator", "customerId": "fixture", "employeeId": "geologist"}
    return runpy.run_path(str(REPO / "contracts/fixtures/source_fixture.py"))["source_config"](source, principal)


def select_source(options, private):
    """What to read, how to sign in, and how long to wait: (connector configuration, environment, timeouts)."""
    if not options.live_sources:
        return fixture_source(private), {}, ("5", "2")
    credentials = {"GEOWIZ_CREDENTIAL_CONFIG_FILE": str(options.credentials.resolve())} if options.credentials else {}
    return json.loads(options.live_sources.read_text()), credentials, ("120", "60")


def live_record(result, seconds):
    """What was read and how, without the location, customer, login or any log values."""
    artifact = result["structuredContent"]["analysis"]["sourceArtifact"]
    revision = subprocess.run(["git", "rev-parse", "HEAD"], cwd=REPO, capture_output=True, text=True, check=True)
    changed = subprocess.run(["git", "status", "--porcelain", "-uno"], cwd=REPO, capture_output=True, text=True, check=True)
    return {
        "kind": "live-source-check",
        "outcome": "passed",
        "codeRevision": revision.stdout.strip(),
        "uncommittedChanges": bool(changed.stdout.strip()),
        "seconds": round(seconds, 2),
        "contentHash": artifact["evidence"]["hash"],
        "usagePolicy": artifact["evidence"]["usagePolicy"],
        **{name: artifact[name] for name in ("adapterRef", "parserRef", "sourceKind", "format", "byteLength", "revisionOrigin", "retrievedAt")},
        "limits": "Transport, sign-in and source-byte access only; no professional qualification.",
    }


def private_files(options, private, token):
    """Everything that an operator writes to start Geowiz on one source."""
    def write(name, value):
        (private / name).write_text(value if isinstance(value, str) else json.dumps(value))
        (private / name).chmod(0o600)
        return private / name

    connector, environment, timeouts = select_source(options, private)
    token_file, access = write("token", token), private / "access-events.jsonl"
    binding = FIXTURE["geology_binding"](connector, private / "state", [token_file])
    launcher = {
        "geologyConfigFile": str(write("geology.json", binding)),
        "accessTokenFile": str(token_file),
        "eventConfigFile": str(write("events.json", FIXTURE["access_events"](binding, access))),
        "requireCorrelation": False,
        "dataPath": str(private / "data"),
    }
    return {
        "token": token_file,
        "access": access,
        "reads": Path(binding["auditFile"]),
        "source": connector["sources"][0]["evidence"]["id"],
        "launcher": str(write("http.json", launcher)),
        "environment": environment,
    }, timeouts


async def main(options):
    with TemporaryDirectory(prefix="shale-python-geowiz-") as temporary:
        private = Path(temporary).resolve()
        token = token_urlsafe(32)
        files, timeouts = private_files(options, private, token)
        token_file, audit, source = files["token"], files["access"], files["source"]
        process = await asyncio.create_subprocess_exec(
            "node",
            str(REPO / "servers/geowiz/examples/local-http.mjs"),
            env={**os.environ, **files["environment"], "PORT": "0", "GEOWIZ_HTTP_CONFIG_FILE": files["launcher"]},
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        output = []
        ready = asyncio.get_running_loop().create_future()

        async def read_output():
            while line := await process.stdout.readline():
                text = line.decode(errors="replace")
                output.append(text)
                match = re.search(r"HTTP transport listening on port (\d+)", text)
                if match and not ready.done():
                    ready.set_result(int(match.group(1)))
            if not ready.done():
                ready.set_exception(RuntimeError("Geowiz reference did not open its listener"))

        reader = asyncio.create_task(read_output())
        settings = {}
        try:
            port = await asyncio.wait_for(ready, timeout=10)
            url = f"http://127.0.0.1:{port}/mcp"
            updates = {
                "GEOWIZ_MCP_URL": url,
                "GEOWIZ_MCP_ACCESS_TOKEN_FILE": str(token_file),
                "GEOWIZ_MCP_TIMEOUT_SECONDS": timeouts[0],
                "GEOWIZ_MCP_REQUEST_TIMEOUT_SECONDS": timeouts[1],
            }
            settings = {name: os.environ.get(name) for name in updates}
            os.environ.update(updates)
            started = time.monotonic()
            tools = GeologistTools(backend_config())
            result = await tools.assess_geowiz_quality(source)
            elapsed = time.monotonic() - started
            assert result["isError"] is False
            assert result["structuredContent"]["analysis"]["inputReview"]["qc"]["completeness"] > 0
            assert token not in repr(result)
            # Without the right to review, a save never reaches the tool.
            try:
                await tools.save_geowiz_finding("review.unapproved", "a" * 64, "grant.forged")
            except MCPClientError as error:
                assert error.code == "forbidden"
            else:
                raise AssertionError("Ungrantable save reached the handler")
            async with httpx.AsyncClient(trust_env=False) as client:
                response = await client.post(
                    url,
                    json={
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "initialize",
                        "params": {
                            "protocolVersion": "2025-11-25",
                            "capabilities": {},
                            "clientInfo": {"name": "anonymous-control", "version": "0.1"},
                        },
                    },
                )
                assert response.status_code == 401
            events = [json.loads(line) for line in audit.read_text().splitlines()]
            assert {"succeeded", "blocked"} <= {event["status"] for event in events}
            reads = [json.loads(line) for line in files["reads"].read_text().splitlines()]
            assert any(event["eventType"] == "source" and event["status"] == "succeeded" for event in reads)
            assert token not in audit.read_text()
            assert not list((private / "data/findings").glob("**/*"))
        finally:
            for name, value in settings.items():
                if value is None:
                    os.environ.pop(name, None)
                else:
                    os.environ[name] = value
            if process.returncode is None:
                process.terminate()
                try:
                    await asyncio.wait_for(process.wait(), timeout=5)
                except TimeoutError:
                    process.kill()
                    await process.wait()
            await reader
            assert token not in "".join(output)
    report(options, result, elapsed)


def report(options, result, elapsed):
    if options.live_sources:
        print(json.dumps(live_record(result, elapsed), indent=2))
    print(
        "Actual Geologist/client → protected Geowiz transport controls pass; domain quality remains unqualified."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live-sources", type=Path, help="private connector configuration of a real location")
    parser.add_argument("--credentials", type=Path, help="private credential resolver configuration")
    asyncio.run(main(parser.parse_args()))
