"""Run an employee for a small team from private files on one machine.

Two files matter: the service settings, read once at startup, and the task list, read again for
every check. Removing a person, revoking a task or letting it expire therefore takes effect on
the next request. A larger deployment replaces this class with its own identity and policy
services; nothing else changes.
"""

from __future__ import annotations

import hashlib
import json
import os
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from shaleyeah_mcp import FileBearerCredential

from ..context import ContextCatalog, ContextError, _timestamp, private_file
from ..model_profiles import read_private_json
from ..native import EmployeeRuntime
from .access import AccessMiddleware, LocalTokens, OAuthTokens, ServiceConfigurationError
from .application import create_application
from .conversations import Caller, EmployeeService, ServiceError

_LOOPBACK = {"127.0.0.1", "::1"}
_TEXT = {"type": "string", "minLength": 1, "maxLength": 4096}
_PATH = {**_TEXT, "pattern": "^/"}


def _object(properties: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }


_NAMES = {"type": "object", "minProperties": 1, "maxProperties": 256, "additionalProperties": _TEXT}
_SETTINGS = Draft202012Validator(
    _object({
        "version": {"const": "0.1.0"},
        "bind": _object({"host": _TEXT, "port": {"type": "integer", "minimum": 1, "maximum": 65535}}),
        "allowedHosts": {"type": "array", "items": _TEXT, "minItems": 1, "maxItems": 16},
        "allowedOrigins": {"type": "array", "items": _TEXT, "maxItems": 16},
        "stateDirectory": _PATH,
        "auditFile": _PATH,
        "contextPolicyFile": _PATH,
        "tasksFile": _PATH,
        "signIn": {
            "oneOf": [
                _object({"mode": {"const": "local"}, "people": _NAMES}),
                _object({
                    "mode": {"const": "oauth"}, "people": _NAMES,
                    "issuer": _TEXT, "resource": _TEXT, "jwksUrl": _TEXT,
                }),
            ]
        },
    })
)
_TASKS = Draft202012Validator(
    _object({
        "version": {"const": "0.1.0"},
        "tasks": {
            "type": "array",
            "maxItems": 256,
            "items": _object({
                "assignment": {"type": "object"},
                "people": {"type": "array", "items": _TEXT, "maxItems": 256},
                "expiresAt": _TEXT,
                "revoked": {"type": "boolean"},
                "sources": _object({
                    "usagePolicies": {"type": "array", "items": _object({"id": _TEXT, "version": _TEXT})},
                    "accessClassifications": {"type": "array", "items": _TEXT},
                    "retentionExpiresAt": _TEXT,
                }),
            }),
        },
    })
)


class LocalHost:
    def __init__(
        self,
        settings: dict[str, Any],
        owner: Mapping[str, str],
        open_runtime: Callable[[ContextCatalog], Awaitable[EmployeeRuntime]],
        reviews: Callable[[str], Awaitable[list[dict[str, Any]]]],
    ):
        self._tasks_file, self._owner = settings["tasksFile"], dict(owner)
        self._contexts = Path(settings["stateDirectory"]) / "contexts"
        self._policy = read_private_json(settings["contextPolicyFile"])
        self._open_runtime, self.reviews = open_runtime, reviews
        # The employee keeps one workspace per task, whoever asks. Each turn records the person.
        self._principal = {"subjectId": f"service.{self._owner['employeeId']}", **self._owner}

    def _current(self) -> dict[str, dict[str, Any]]:
        """Tasks of this employee that are in force now, from the file as it is now."""
        try:
            value = read_private_json(self._tasks_file, 1_048_576)
            if not _TASKS.is_valid(value):
                raise ValueError("task list")
            now, found = datetime.now(UTC), {}
            for task in value["tasks"]:
                scope = task["assignment"]["scope"]
                ours = all(scope[name] == self._owner[name] for name in self._owner)
                if ours and not task["revoked"] and _timestamp(task["expiresAt"]) > now:
                    found[scope["taskId"]] = task
            return found
        except (OSError, ValueError, KeyError, TypeError, ContextError):
            raise ServiceError("unavailable") from None

    def _task(self, task_id: str) -> dict[str, Any]:
        task = self._current().get(task_id)
        if task is None:
            raise ServiceError("access_denied")
        return task

    async def authorize(self, caller: Caller, task_id: str) -> None:
        if caller.subject_id not in self._task(task_id)["people"]:
            raise ServiceError("access_denied")

    async def tasks(self, caller: Caller) -> list[dict[str, Any]]:
        return [
            {"taskId": task_id, "outcome": task["assignment"]["outcome"]}
            for task_id, task in self._current().items()
            if caller.subject_id in task["people"]
        ]

    async def catalog(self, task_id: str) -> ContextCatalog:
        scope = self._task(task_id)["assignment"]["scope"]
        folder = hashlib.sha256(task_id.encode()).hexdigest()[:32]

        async def grant(principal, requested, operation):
            task = self._task(task_id)
            return {
                "subjectId": principal["subjectId"],
                "scope": requested,
                "policy": self._policy["contextPolicy"],
                "operations": ["read", "write", "assemble"],
                "revoked": False,
                "expiresAt": task["expiresAt"],
            }

        async def source(evidence, principal, requested, operation):
            # The tool server has already checked the bytes and its own grant. This is the
            # employee's side: may this task still use this kind of source?
            allowed = self._task(task_id)["sources"]
            return {
                "subjectId": principal["subjectId"],
                "scope": requested,
                "allowed": evidence["usagePolicy"] in allowed["usagePolicies"]
                and evidence["accessClassification"] in allowed["accessClassifications"],
                "operations": ["read"],
                "evidence": evidence,
                "retentionExpiresAt": allowed["retentionExpiresAt"],
            }

        return await ContextCatalog.open(
            self._contexts / folder, scope, self._principal, self._policy,
            grant_provider=grant, source_authority=source,
        )

    async def open(self, task_id: str) -> EmployeeRuntime:
        assignment = self._task(task_id)["assignment"]
        catalog = await self.catalog(task_id)
        try:
            # A different revision is refused: earlier answers belong to the original assignment.
            await catalog.put_task(assignment)
            return await self._open_runtime(catalog)
        except BaseException:
            await catalog.close()
            raise


@dataclass(frozen=True)
class LocalService:
    service: EmployeeService
    application: AccessMiddleware
    listen: dict[str, Any]


def _audit_file(path: str) -> Callable[[dict[str, Any]], Awaitable[None]]:
    file = private_file(Path(path).parent, Path(path).name)

    async def record(event: dict[str, Any]) -> None:
        at = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        fd = os.open(file, os.O_WRONLY | os.O_APPEND | os.O_NOFOLLOW)
        try:
            os.write(fd, (json.dumps({"at": at, **event}) + "\n").encode())
            os.fsync(fd)
        finally:
            os.close(fd)

    return record


def _verifier(settings: dict[str, Any]) -> LocalTokens | OAuthTokens:
    sign_in = settings["signIn"]
    if sign_in["mode"] == "oauth":
        return OAuthTokens(
            issuer=sign_in["issuer"], resource=sign_in["resource"],
            jwks_url=sign_in["jwksUrl"], people=sign_in["people"],
        )
    if settings["bind"]["host"] not in _LOOPBACK:
        raise ServiceConfigurationError("Local tokens work only on this machine; use OAuth2 for others")

    if not all(reference.startswith("file:/") for reference in sign_in["people"].values()):
        raise ServiceConfigurationError("Each local person needs a file: token reference")

    async def resolve(reference: str) -> str:
        return await FileBearerCredential(Path(reference.removeprefix("file:")))()

    return LocalTokens(sign_in["people"], resolve)


def load_local_service(
    settings_file: str,
    *,
    name: str,
    owner: Mapping[str, str],
    open_runtime: Callable[[ContextCatalog], Awaitable[EmployeeRuntime]],
    reviews: Callable[[str], Awaitable[list[dict[str, Any]]]],
) -> LocalService:
    """Check the settings and build the service. Anything unsafe or unknown stops startup."""
    try:
        settings = read_private_json(settings_file)
        if not _SETTINGS.is_valid(settings):
            raise ValueError("service settings")
        verifier = _verifier(settings)
        host = LocalHost(settings, owner, open_runtime, reviews)
        audit = _audit_file(settings["auditFile"])
    except ServiceConfigurationError:
        raise
    except (OSError, ValueError, ContextError):
        raise ServiceConfigurationError("Invalid employee service settings") from None
    service = EmployeeService(host, Path(settings["stateDirectory"]) / "service", audit=audit)
    try:
        application = create_application(
            service, name=name, verifier=verifier,
            allowed_hosts=settings["allowedHosts"], allowed_origins=settings["allowedOrigins"],
        )
    except ServiceConfigurationError:
        service.release()
        raise
    # Access logs would repeat task IDs outside the audit file, and proxy headers are not trusted.
    listen = {
        **settings["bind"],
        "access_log": False,
        "server_header": False,
        "proxy_headers": False,
        "limit_concurrency": 128,
    }
    return LocalService(service, application, listen)


def serve(loaded: LocalService) -> None:
    import uvicorn

    uvicorn.run(loaded.application, **loaded.listen)
