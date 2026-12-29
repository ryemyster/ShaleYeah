from typing import Literal

Category = Literal["auth_required", "user_action", "retryable", "permanent"]
_MESSAGES = {
    "invalid_endpoint": "Invalid MCP endpoint: use HTTPS or explicit loopback development HTTP",
    "invalid_configuration": "Invalid bounded MCP client configuration",
    "authentication_required": "MCP authentication requires a valid dedicated credential",
    "forbidden": "MCP access is forbidden by the configured policy",
    "redirect_denied": "MCP endpoint redirect denied",
    "connection_failed": "MCP connection failed within the preflight budget",
    "timeout": "MCP call exceeded its timeout",
    "unsupported_protocol": "MCP negotiated an unsupported protocol profile",
    "input_required": "MCP operation requires reviewed input; it was not automatically replayed",
    "result_limit": "MCP response exceeded its configured byte limit",
    "unsupported_encoding": "MCP response requires an unsupported content encoding",
    "invalid_input": "Invalid MCP input arguments",
    "invalid_input_schema": "Invalid MCP input arguments schema",
    "invalid_output_schema": "Invalid MCP output result schema",
    "invalid_result": "Invalid MCP output result or structured content",
    "missing_structured": "MCP output schema requires structuredContent",
    "conflicting_result": "MCP structured and JSON text results conflict",
    "missing_tool": "MCP tool was not advertised",
    "tool_changed": "MCP tool differs from the one that was reviewed",
    "ambiguous_tool": "MCP tool discovery is ambiguous",
    "repeated_cursor": "MCP tool discovery cursor repeated",
    "discovery_limit": "MCP tool discovery exceeded 32 pages or 256 tools",
    "nesting_limit": "Legacy MCP result nesting exceeded supported depth",
    "protocol_error": "MCP protocol request failed",
    "audit_unavailable": "MCP required event recording failed; an already dispatched operation may have taken effect",
}


class MCPClientError(RuntimeError):
    """Safe classified failure; a possibly dispatched operation is never silently replayed."""

    def __init__(
        self,
        code: str,
        category: Category = "permanent",
        *,
        effect_unknown: bool = False,
        detail: str = "",
    ):
        self.code = code
        self.category = category
        self.effect_unknown = effect_unknown
        self.detail = detail
        """For `invalid_input`: which argument breaks which rule of the tool's schema, without its value. It is no part
        of the message, because a message is logged and an argument's name can come from the caller."""
        super().__init__(_MESSAGES.get(code, "MCP client failed"))
