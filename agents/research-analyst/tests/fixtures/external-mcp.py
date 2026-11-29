"""Independent compatible stdio peer. It qualifies replacement, not source rights or research truth."""

import json
import sys
from pathlib import Path
from typing import Any

from mcp.server import MCPServer

settings = json.loads(Path(sys.argv[1]).read_text())
server = MCPServer("independent-research-fixture")


@server.tool(structured_output=True)
def draft_research_packet(
    taskRef: dict[str, Any], proposal: dict[str, Any], revision: str
) -> dict[str, Any]:
    assert taskRef == {"id": "task.research", "revision": "r1"}
    assert proposal == settings["proposal"] and revision == "r1"
    return {
        "success": True,
        "analysis": {
            **settings["analysis"],
            "fixture": "compatible-external-research",
            "taskRef": taskRef,
        },
    }


server.run(transport="stdio")
