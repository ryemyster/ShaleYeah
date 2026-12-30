"""A small reference client: ask an employee from a terminal and watch it work.

    python -m shaleyeah_employee.service.cli --url http://127.0.0.1:8090 \\
        --token-file /absolute/private/token ask TASK_ID "Is the depth unit consistent?"
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

import httpx
from shaleyeah_mcp import FileBearerCredential, MCPClientError


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Talk to an employee service")
    parser.add_argument("--url", required=True)
    parser.add_argument("--token-file", required=True, type=Path)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("tasks", help="list the tasks you may discuss")
    for name, text in (("status", "show recent turns"), ("reviews", "show review requests")):
        commands.add_parser(name, help=text).add_argument("task")
    ask = commands.add_parser("ask", help="send one message and follow the answer")
    ask.add_argument("task")
    ask.add_argument("text")
    return parser


async def _get(client: httpx.AsyncClient, path: str) -> int:
    response = await client.get(path)
    print(json.dumps(response.json(), indent=2), file=sys.stdout if response.is_success else sys.stderr)
    return 0 if response.is_success else 1


async def _ask(client: httpx.AsyncClient, task: str, text: str) -> int:
    sent = await client.post(f"/v1/tasks/{task}/messages", json={"text": text})
    if not sent.is_success:
        print(f"Refused: {sent.json()['error']}", file=sys.stderr)
        return 1
    url = f"/v1/tasks/{task}/turns/{sent.json()['turnId']}/events"
    async with client.stream("GET", url) as events:
        async for line in events.aiter_lines():
            if not line.startswith("data: "):
                continue
            step = json.loads(line.removeprefix("data: "))
            if step.get("type") == "tool":
                print(f"[{step['name']}: {step['state']}]", file=sys.stderr)
            elif step.get("type") == "done":
                return _finish(step["turn"])
    print("The connection ended before the answer. Use 'status' to see it.", file=sys.stderr)
    return 1


def _finish(turn: dict) -> int:
    if turn["status"] == "completed" and turn["reply"]:
        print(turn["reply"])
        return 0
    print(turn["reply"] or f"No answer: {turn['status']} ({turn['code']})", file=sys.stderr)
    return 1


async def _run(options: argparse.Namespace) -> int:
    token = await FileBearerCredential(options.token_file)()
    async with httpx.AsyncClient(
        base_url=options.url,
        headers={"authorization": f"Bearer {token}"},
        timeout=httpx.Timeout(30, read=None),
        trust_env=False,
    ) as client:
        if options.command == "ask":
            return await _ask(client, options.task, options.text)
        path = "/v1/tasks" if options.command == "tasks" else f"/v1/tasks/{options.task}"
        return await _get(client, path + ("/reviews" if options.command == "reviews" else ""))


def main(arguments: list[str] | None = None) -> int:
    try:
        return asyncio.run(_run(_parser().parse_args(arguments)))
    except (httpx.HTTPError, MCPClientError) as error:
        print(f"Could not reach the employee: {type(error).__name__}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
