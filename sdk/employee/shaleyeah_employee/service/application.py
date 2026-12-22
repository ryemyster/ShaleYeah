"""Put the front door, the MCP entry and the HTTP entry together as one ASGI application."""

from __future__ import annotations

from importlib.metadata import version

from .access import AccessMiddleware, TokenVerifier
from .conversations import EmployeeService
from .http_entry import routes
from .mcp_entry import CurrentProtocolOnly, create_mcp_application


def create_application(
    service: EmployeeService,
    *,
    name: str,
    verifier: TokenVerifier,
    allowed_hosts: list[str],
    allowed_origins: list[str] | tuple[str, ...] = (),
) -> AccessMiddleware:
    """Serve one employee. Closing the application stops running turns and records them."""
    app = create_mcp_application(service, name, version("shaleyeah-employee-runtime"), routes(service))
    return AccessMiddleware(
        CurrentProtocolOnly(app),
        verifier=verifier,
        audit=service.audit,
        allowed_hosts=allowed_hosts,
        allowed_origins=allowed_origins,
    )
