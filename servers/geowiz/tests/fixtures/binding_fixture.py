"""The private files that Geowiz expects, for journeys that start the real server. Standard library only."""

import os


def geology_binding(connector, directory, sensitive_files, *, review=None, uid=None):
    """`GEOWIZ_CONFIG_FILE` for a connector configuration: one task that names all of its sources."""
    scope = connector["scope"]
    evidence = [source["evidence"] for source in connector["sources"]]
    task = {
        "contractVersion": "0.1.0",
        "kind": "task-assignment",
        "id": scope["taskId"],
        "revision": connector["taskRevision"],
        "scope": scope,
        "outcome": "Describe the supplied sources and what is missing",
        "requiredCapabilities": ["geology.interpret"],
        "inputs": [
            {
                "id": item["id"],
                "revision": item["hash"]["value"],
                "uri": "urn:sha256:" + item["hash"]["value"],
            }
            for item in evidence
        ],
        "constraints": ["Use permitted evidence only"],
        "status": "assigned",
        "workProductRefs": [],
        "reviewDecisionRefs": [],
    }
    return {
        "version": "0.1.0",
        "sourceAuthority": "operator-attested-export",
        "qualification": "fixture",
        "directory": str(directory),
        "auditFile": f"{directory}/events.jsonl",
        "correlation": {"runId": "geology-run", "traceId": "1234567890abcdef1234567890abcdef"},
        "task": task,
        "connectorConfiguration": connector,
        "sourceOperations": ["read", "export"],
        "localOperator": {
            "uid": os.getuid() if uid is None else uid,
            "subjectId": connector["grant"]["subjectId"],
        },
        "sensitiveFiles": [str(file) for file in sensitive_files],
        **({"review": review} if review else {}),
    }


def access_events(binding, file, *, producer="geowiz"):
    """The event settings of the HTTP launcher, or of the employee that shares its task."""
    task = binding["task"]
    return {
        "version": "0.1.0",
        "context": {
            **binding["correlation"],
            "scope": task["scope"],
            "taskRevision": task["revision"],
            "qualification": binding["qualification"],
        },
        "producer": {"id": producer, "version": "1.0.0"},
        "jsonlFile": str(file),
        "required": True,
        "timeoutMs": 5000,
    }
