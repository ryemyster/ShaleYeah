"""What the runtime keeps of a tool's result. The native journey of the server covers restarts and withdrawn rights."""

import pytest
from shaleyeah_employee.context import ContextError


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "sources",
    [
        "not-a-source-list",
        [{}],
        [
            {"artifact": {"id": "evidence.input", "revision": "r1"}},
            {"artifact": {"id": "evidence.input", "revision": "r1"}},
        ],
    ],
)
async def test_invalid_or_duplicate_source_identities_cannot_enter_retained_context(sources):
    from app.context_runtime import QualityAssuranceRuntime

    class Catalog:
        async def put_source(self, *args, **kwargs):
            raise AssertionError("Malformed source metadata must be rejected before retention")

    runtime = QualityAssuranceRuntime()
    runtime.catalog = Catalog()
    with pytest.raises(ContextError):
        await runtime.after_tool(
            None,
            {},
            None,
            {"structuredContent": {"success": True, "analysis": {"sourceArtifacts": sources}}},
        )


@pytest.mark.asyncio
async def test_role_context_retains_every_successful_source_and_no_failed_tool_output():
    from app.context_runtime import QualityAssuranceRuntime

    stored = []

    class Catalog:
        def _head(self, artifact_id):
            return None

        async def put_source(self, source, *, expected):
            assert expected is None
            stored.append(source)

    runtime = QualityAssuranceRuntime()
    runtime.catalog = Catalog()
    sources = [
        {"artifact": {"id": "evidence.input", "revision": "r1"}},
        {"artifact": {"id": "evidence.policy", "revision": "r2"}},
    ]
    await runtime.after_tool(
        None,
        {},
        None,
        {"structuredContent": {"success": True, "analysis": {"sourceArtifacts": sources}}},
    )
    assert stored == sources
    await runtime.after_tool(
        None,
        {},
        None,
        {
            "isError": True,
            "structuredContent": {"success": False, "analysis": {"sourceArtifacts": sources}},
        },
    )
    assert stored == sources
