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
from app.geowiz_mcp import assess_geowiz_quality, save_geowiz_finding

from shaleyeah_mcp import MCPClientError

REPO = Path(__file__).resolve().parents[3]


def fixture_source(private):
    """A local sample file with an explicit offline source declaration."""
    source = private / "transport-control.las"
    source.write_bytes((REPO / "servers/geowiz/tests/sample-files/sample.las").read_bytes())
    principal = {"subjectId": "reference-operator", "customerId": "fixture", "employeeId": "geologist", "scopes": ["mcp:connect", "geowiz:quality", "source:read"]}
    source_file = private / "sources.json"
    source_file.write_text(json.dumps(runpy.run_path(str(REPO / "contracts/fixtures/source_fixture.py"))["source_config"](source, principal)))
    source_file.chmod(0o600)
    return source_file, principal, str(source)


def live_source(file):
    """The operator's own private configuration. Geowiz checks its permissions and grant."""
    config = json.loads(file.read_text())
    scopes = {"mcp:connect", "geowiz:quality", *config["manifest"]["requiredScopes"], *config["grant"]["requiredScopes"]}
    principal = {
        "subjectId": config["grant"]["subjectId"],
        "customerId": config["scope"]["customerId"],
        "employeeId": config["scope"]["employeeId"],
        "scopes": sorted(scopes),
    }
    return file.resolve(), principal, config["sources"][0]["evidence"]["id"]


def select_source(options, private):
    """What to read, how to sign in, and how long to wait: (file, principal, source, settings, timeouts)."""
    if not options.live_sources:
        return *fixture_source(private), {}, ("5", "2")
    credentials = {"credentialConfigFile": str(options.credentials.resolve())} if options.credentials else {}
    return *live_source(options.live_sources), credentials, ("120", "60")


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


async def main(options):
    with TemporaryDirectory(prefix="shale-python-geowiz-") as temporary:
        private = Path(temporary).resolve()
        token = token_urlsafe(32)
        token_file, config_file, audit = (
            private / "token",
            private / "access.json",
            private / "audit.jsonl",
        )
        token_file.write_text(token)
        token_file.chmod(0o600)
        source_file, principal, source, credentials, timeouts = select_source(options, private)
        config_file.write_text(
            json.dumps(
                {
                    "bindHost": "127.0.0.1",
                    "allowedHosts": ["127.0.0.1"],
                    "allowedOrigins": [],
                    "principal": principal,
                    "policy": {
                        "id": "reference-ingress",
                        "version": "r1",
                        "connectionScopes": ["mcp:connect"],
                        "toolScopes": {"assess_quality": ["geowiz:quality"]},
                        "resourceScopes": {},
                    },
                    "accessTokenFile": str(token_file),
                    "sourceConfigFile": str(source_file),
                    **credentials,
                    "auditFile": str(audit),
                    "dataPath": str(private / "data"),
                }
            )
        )
        config_file.chmod(0o600)
        process = await asyncio.create_subprocess_exec(
            "node",
            str(REPO / "servers/geowiz/examples/local-http.mjs"),
            env={**os.environ, "PORT": "0", "GEOWIZ_HTTP_CONFIG_FILE": str(config_file)},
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
            result = await assess_geowiz_quality(source)
            elapsed = time.monotonic() - started
            assert result["isError"] is False
            assert result["structuredContent"]["analysis"]["dataType"] == "las"
            assert token not in repr(result)
            try:
                await save_geowiz_finding(
                    "review.unapproved",
                    "a" * 64,
                    "grant.forged",
                )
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
            assert any(
                event.get("decision") == "allow" and event["operation"] == "tools/call"
                for event in events
            )
            assert any(event.get("decision") == "deny" for event in events)
            assert any(event.get("kind") == "source-access" and event["stage"] == "retrieved" for event in events)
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
    parser.add_argument("--live-sources", type=Path, help="private source configuration for a real location")
    parser.add_argument("--credentials", type=Path, help="private credential resolver configuration")
    asyncio.run(main(parser.parse_args()))
