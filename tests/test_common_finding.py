"""Schema accepts valid findings and rejects malformed ones (the contract)."""

import pytest
from pydantic import ValidationError

from vuln_pipeline.common_finding import Finding, RawFinding, Severity


def _raw_kwargs(**overrides):
    base = dict(
        tool="zap",
        rule_id="40012",
        title="Cross Site Scripting (Reflected)",
        severity=Severity.HIGH,
        url="http://localhost:3000/rest/products/search?q=x",
    )
    base.update(overrides)
    return base


def _judged_kwargs(**overrides):
    base = _raw_kwargs(confidence=0.9, false_positive=False, fix="Encode output and set CSP.")
    base.update(overrides)
    return base


def test_raw_finding_needs_no_judgment():
    raw = RawFinding(**_raw_kwargs())
    assert raw.tool == "zap"
    assert raw.severity is Severity.HIGH
    # Judge fields don't exist on RawFinding.
    assert not hasattr(raw, "confidence")


def test_valid_finding_is_accepted():
    finding = Finding(**_judged_kwargs())
    assert finding.confidence == 0.9
    assert finding.false_positive is False
    assert finding.fix


def test_invalid_severity_is_rejected():
    with pytest.raises(ValidationError):
        Finding(**_judged_kwargs(severity="CRITICAL"))


@pytest.mark.parametrize("bad_confidence", [-0.1, 1.5])
def test_confidence_out_of_range_is_rejected(bad_confidence):
    with pytest.raises(ValidationError):
        Finding(**_judged_kwargs(confidence=bad_confidence))


def test_empty_fix_is_rejected():
    with pytest.raises(ValidationError):
        Finding(**_judged_kwargs(fix=""))


def test_finding_requires_judge_fields():
    # Missing confidence / false_positive / fix -> invalid.
    with pytest.raises(ValidationError):
        Finding(**_raw_kwargs())
