"""Profile 0.2.0: any qualified provider, chosen by operator configuration alone (#816)."""

import copy
import json
from pathlib import Path

import pytest

from shaleyeah_employee.model_profiles import (
    ModelProviderError,
    parse_model_profile,
    parse_reference_config,
    public_profile,
)

PARITY = json.loads(
    (Path(__file__).resolve().parents[3] / "contracts/fixtures/model-profile-parity.json").read_text()
)


def profile(case=None, **changes):
    value = copy.deepcopy(PARITY["base"])
    value.update(copy.deepcopy((case or {}).get("patch", {})))
    for key in (case or {}).get("remove", []):
        del value[key]
    value.update(changes)
    return value


@pytest.mark.parametrize("case", PARITY["accepted"], ids=lambda case: case["name"])
def test_accepted_profiles_match_the_shared_fixture(case):
    value = profile(case)
    assert parse_model_profile(value) == value


@pytest.mark.parametrize("case", PARITY["rejected"], ids=lambda case: case["name"])
def test_rejected_profiles_match_the_shared_fixture_without_disclosure(case):
    with pytest.raises(ModelProviderError) as error:
        parse_model_profile(profile(case))
    assert str(error.value) == "Invalid model provider configuration"


def configuration(**changes):
    agent = profile()
    synthesis = profile(
        id="geologist-synthesis", purpose="synthesis",
        credentialRef="secret:vault/operator-demo/geologist/synthesis",
    )
    value = {
        "version": "0.2.0",
        "agent": agent,
        "synthesis": synthesis,
        "judge": None,
        "endpointPolicy": {
            "allowedEndpoints": [agent["endpoint"]],
            "allowedResidency": ["on-premises"],
        },
        "qualificationFile": None,
    }
    return {**value, **changes}


def test_public_profile_hides_the_credential_and_private_certificate_paths():
    value = profile(PARITY["accepted"][1])
    public = public_profile(parse_model_profile(value))
    assert "credentialRef" not in public and "trust" not in public
    assert public["residency"] == "on-premises"
    assert "/srv/tls" not in json.dumps(public)


def test_an_endpoint_outside_the_operator_allowlist_is_rejected():
    assert parse_reference_config(configuration()).agent["model"] == "fixture-model-001"
    policy = {"allowedEndpoints": ["https://other.example/v1"], "allowedResidency": ["on-premises"]}
    with pytest.raises(ModelProviderError, match="endpoint policy"):
        parse_reference_config(configuration(endpointPolicy=policy))


def test_residency_policy_keeps_sensitive_roles_on_private_endpoints():
    vendor = profile(PARITY["accepted"][2], purpose="synthesis")
    policy = {
        "allowedEndpoints": [profile()["endpoint"], vendor["endpoint"]],
        "allowedResidency": ["on-premises"],
    }
    with pytest.raises(ModelProviderError, match="endpoint policy"):
        parse_reference_config(configuration(synthesis=vendor, endpointPolicy=policy))
    policy["allowedResidency"].append("vendor-hosted")
    mixed = parse_reference_config(configuration(synthesis=vendor, endpointPolicy=policy))
    assert mixed.synthesis["residency"] == "vendor-hosted", "each purpose may use its own provider"


def test_the_judge_must_be_a_different_model():
    judge = profile(
        id="geologist-judge", purpose="judge",
        credentialRef="secret:vault/operator-demo/geologist/judge",
    )
    with pytest.raises(ModelProviderError, match="judge"):
        parse_reference_config(configuration(judge=judge))
    judge["model"] = "independent-judge-001"
    assert parse_reference_config(configuration(judge=judge)).judge["model"] == "independent-judge-001"


def test_profile_and_configuration_versions_cannot_be_mixed():
    with pytest.raises(ModelProviderError):
        parse_reference_config({**{k: v for k, v in configuration().items() if k in {"agent", "synthesis", "judge"}}, "version": "0.1.0"})
