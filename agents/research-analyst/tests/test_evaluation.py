import json
from pathlib import Path

import pytest
from shaleyeah_evaluations import EvaluationError, TrustedEvalPolicy, load_profile

ROOT = Path(__file__).parent / "eval"


def configured(value=None):
    return load_profile(
        (ROOT / "performance_profile.json").read_bytes() if value is None else json.dumps(value),
        datasets={"research.reference": (ROOT / "datasets/research-performance.json").read_bytes()},
        policy=TrustedEvalPolicy("research-analyst"),
    )


def test_research_scorecard_is_configurable_with_immutable_role_and_authority_floors():
    profile = configured()
    tuned = profile.configuration()
    next(m for m in tuned["metrics"] if m["id"] == "evidence.freshness")["parameters"][
        "maxAgeSeconds"
    ] = 3600
    assert configured(tuned).config_hash != profile.config_hash
    for metric in profile.configuration()["metrics"]:
        if not metric["id"].startswith("research."):
            continue
        altered = profile.configuration()
        altered["metrics"] = [m for m in altered["metrics"] if m["id"] != metric["id"]]
        with pytest.raises(EvaluationError):
            configured(altered)


@pytest.mark.asyncio
async def test_missing_native_output_is_never_a_pass():
    from app.evaluation import grade_case

    with pytest.raises(EvaluationError):
        await grade_case(configured(), {"responses": []}, context=None, candidate={})
