"""Connect the host's credential configuration to the model and the Geowiz client (#815)."""

import dataclasses
import os

from shaleyeah_employee.credentials import (
    bearer_credential,
    credential_resolver_from_config,
    model_credential_resolver,
)
from shaleyeah_mcp import MCPClientError

from app.geowiz_mcp import _backend_config


def host_credential_options(config) -> dict:
    """Return `create_geologist_agent` options for the configured resolver, or none.

    Without GEOLOGIST_CREDENTIAL_CONFIG_FILE the local `file:` setup is unchanged. The model
    profile names the owner, so the bearer is always resolved as this employee. Incomplete
    or ambiguous setup stops here instead of falling back to another credential.
    """
    settings = os.getenv("GEOLOGIST_CREDENTIAL_CONFIG_FILE")
    bearer_reference = os.getenv("GEOWIZ_MCP_ACCESS_TOKEN_REF")
    if not settings and not bearer_reference:
        return {}
    if not settings or config is None or (bearer_reference and os.getenv("GEOWIZ_MCP_ACCESS_TOKEN_FILE")):
        raise MCPClientError("invalid_configuration", "user_action")
    resolver = credential_resolver_from_config(settings)
    owner = config.agent["owner"]
    options = {"resolve_credential": model_credential_resolver(owner, resolver)}
    if bearer_reference:
        options["backend_config"] = dataclasses.replace(
            _backend_config(), credential=bearer_credential(resolver, owner, bearer_reference)
        )
    return options
