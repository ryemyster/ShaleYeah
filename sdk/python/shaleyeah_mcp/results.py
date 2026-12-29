import json
from typing import Any

from jsonschema import SchemaError, ValidationError
from jsonschema.validators import validator_for

from .errors import MCPClientError

_MAX_TOOLS = 256
_MAX_DETAIL = 300


def _broken_rule(error: ValidationError) -> str:
    """Where the value breaks the schema, and the rule. The value itself is left out."""
    path = ".".join(str(part) for part in error.absolute_path) or "arguments"
    rule = error.validator_value if isinstance(error.validator_value, (str, int, float)) else ""
    return f"{path}: {error.validator} {rule}".strip()[:_MAX_DETAIL]


def validate_schema(value: Any, schema: dict[str, Any], label: str) -> None:
    try:
        if not isinstance(schema, dict):
            raise SchemaError("Schema must be an object")
        validator = validator_for(schema)
        validator.check_schema(schema)
        validator(schema).validate(value)
    except SchemaError:
        raise MCPClientError(f"invalid_{label}_schema") from None
    except ValidationError as error:
        if label != "input":
            raise MCPClientError("invalid_result") from None
        raise MCPClientError("invalid_input", "user_action", detail=_broken_rule(error)) from None


async def _pages(session: Any):
    """Every page of a server's tool list, with limits on what a faulty server can cause."""
    cursor = None
    seen_cursors: set[str] = set()
    for _ in range(32):
        page = await session.list_tools(**({"cursor": cursor} if cursor else {}))
        yield page.tools
        cursor = getattr(page, "next_cursor", None)
        if cursor is None:
            return
        if not isinstance(cursor, str) or not cursor or len(cursor) > 512:
            raise MCPClientError("protocol_error")
        if cursor in seen_cursors:
            raise MCPClientError("repeated_cursor")
        seen_cursors.add(cursor)
    raise MCPClientError("discovery_limit")


async def discover_tool(session: Any, name: str) -> Any:
    selected = [tool async for page in _pages(session) for tool in page if tool.name == name]
    if len(selected) > 1:
        raise MCPClientError("ambiguous_tool")
    if not selected:
        raise MCPClientError("missing_tool")
    return selected[0]


async def list_tools(session: Any) -> list[Any]:
    found: list[Any] = []
    async for page in _pages(session):
        found += page
        if len(found) > _MAX_TOOLS:
            raise MCPClientError("discovery_limit")
    if len({tool.name for tool in found}) != len(found):
        raise MCPClientError("ambiguous_tool")
    return found


def legacy_failure(payload: Any, depth: int = 0) -> bool:
    if not isinstance(payload, dict):
        return False
    if depth > 3:
        raise MCPClientError("nesting_limit")
    if payload.get("success") is False:
        return True
    if payload.get("error_type") in (
        "auth_required",
        "user_action",
        "retryable",
        "permanent",
    ) and isinstance(payload.get("error"), (str, dict)):
        return True
    # Only documented legacy success wrappers are inspected, not arbitrary domain fields.
    if payload.get("success") is True:
        return any(legacy_failure(payload.get(key), depth + 1) for key in ("data", "analysis"))
    return False


def read_result(result: Any, output_schema: dict[str, Any] | None) -> dict[str, Any]:
    if getattr(result, "result_type", None) == "input_required":
        raise MCPClientError("input_required", "user_action", effect_unknown=True)
    content = []
    for item in result.content:
        block = item.model_dump(mode="json", by_alias=True) if hasattr(item, "model_dump") else item
        if not isinstance(block, dict) or not isinstance(block.get("type"), str):
            raise MCPClientError("invalid_result")
        content.append(block)
    structured = getattr(result, "structured_content", None)
    is_error = getattr(result, "is_error", False)
    if not isinstance(is_error, bool):
        raise MCPClientError("invalid_result")
    json_values = []
    for block in content:
        if block.get("type") == "text":
            try:
                json_values.append(json.loads(block["text"]))
            except (ValueError, KeyError, TypeError):
                pass
    if structured is not None:
        if not isinstance(structured, dict):
            raise MCPClientError("invalid_result")
        if any(value != structured for value in json_values):
            raise MCPClientError("conflicting_result")
        is_error = is_error or legacy_failure(structured)
    else:
        is_error = is_error or any(legacy_failure(value) for value in json_values)
    if not is_error and output_schema is not None:
        if structured is None:
            raise MCPClientError("missing_structured")
        validate_schema(structured, output_schema, "output")
    return {"content": content, "structuredContent": structured, "isError": is_error}
