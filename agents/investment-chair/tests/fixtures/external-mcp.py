"""Independent compatible stdio peer. It qualifies replacement, not source rights or investment truth."""

import json
import sys
from pathlib import Path
from typing import Any

from mcp.server import MCPServer

settings = json.loads(Path(sys.argv[1]).read_text())
server = MCPServer("independent-investment-fixture")


@server.tool(structured_output=True)
def draft_investment_packet(
    taskRef: dict[str, Any], proposal: dict[str, Any], revision: str
) -> dict[str, Any]:
    assert taskRef == {"id": "task.investment", "revision": "r1"}
    assert proposal == settings["proposal"] and revision == "r1"
    return {
        "success": True,
        "analysis": {
            **settings["analysis"],
            "fixture": "compatible-external-investment",
            "taskRef": taskRef,
        },
    }


server.run(transport="stdio")
