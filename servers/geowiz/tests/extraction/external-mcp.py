"""Read-only compatible external MCP fixture. Imports no SHALE YEAH code."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from external_quality import QualityResult, quality_result
from mcp.server import MCPServer
from mcp.server.mcpserver import Context


def build_server(config_file):
    config_file = Path(config_file)
    settings = json.loads(config_file.read_text())
    token = Path(settings["tokenFile"]).read_text().strip()
    server = MCPServer("external-geology-fixture")

    @server.tool(structured_output=True)
    def assess_quality(
        filePath: str, dataType: str, thresholds: dict, ctx: Context
    ) -> QualityResult:
        assert ctx.headers.get("authorization") == "Bearer " + token
        current = json.loads(config_file.read_text())
        return quality_result(current, filePath, dataType)

    return server


if __name__ == "__main__":
    settings = json.loads(Path(sys.argv[1]).read_text())
    build_server(sys.argv[1]).run(
        transport="streamable-http", host="127.0.0.1", port=settings["port"], stateless_http=True
    )
