"""Literal read-only quality facts for a third-party MCP fixture; standard library only."""

import hashlib
from pathlib import Path
from typing import Literal, NotRequired, TypedDict


class QualityFacts(TypedDict):
    fixture: Literal["compatible-external-mcp"]
    dataType: Literal["las"]
    sourceSha256: str
    byteLength: int
    empty: bool
    sourceArtifact: NotRequired[dict[str, object]]


class QualityResult(TypedDict):
    success: Literal[True]
    analysis: QualityFacts


def quality_result(settings, file_path, data_type) -> QualityResult:
    file = Path(file_path)
    if (
        settings.get("current") is not True
        or data_type != "las"
        or file.is_symlink()
        or file.resolve() != Path(settings["sourceFile"]).resolve()
        or file.stat().st_size > 1_048_576
    ):
        raise ValueError("source_unavailable")
    content = file.read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    artifact = settings.get("sourceArtifact")
    if artifact is not None and artifact["evidence"]["hash"]["value"] != digest:
        raise ValueError("source_unavailable")
    return {
        "success": True,
        "analysis": {
            "fixture": "compatible-external-mcp",
            "dataType": data_type,
            "sourceSha256": digest,
            "byteLength": len(content),
            "empty": not bool(content),
            **({"sourceArtifact": artifact} if artifact is not None else {}),
        },
    }
