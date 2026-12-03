"""A compatible external fixture reads allowed bytes; returning a URI is insufficient."""

import hashlib

import pytest
from external_quality import quality_result


def test_external_quality_reads_the_exact_permitted_file_and_computes_its_digest(tmp_path):
    file = tmp_path / "sample.las"
    file.write_bytes(b"~Version\nVERS. 2.0\n")
    result = quality_result({"sourceFile": str(file), "current": True}, str(file), "las")
    assert result["analysis"]["sourceSha256"] == hashlib.sha256(file.read_bytes()).hexdigest()
    assert result["analysis"]["byteLength"] == file.stat().st_size


@pytest.mark.parametrize("failure", ["foreign-file", "revoked", "wrong-hash"])
def test_external_quality_denies_foreign_revoked_and_changed_source_bytes(tmp_path, failure):
    file = tmp_path / "sample.las"
    file.write_bytes(b"~Version\nVERS. 2.0\n")
    settings = {"sourceFile": str(file), "current": True}
    requested = str(file)
    if failure == "foreign-file":
        other = tmp_path / "foreign.las"
        other.write_bytes(b"private")
        requested = str(other)
    elif failure == "revoked":
        settings["current"] = False
    else:
        settings["sourceArtifact"] = {"evidence": {"hash": {"value": "0" * 64}}}
    with pytest.raises(ValueError, match="source_unavailable"):
        quality_result(settings, requested, "las")
