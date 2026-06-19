"""A saved raw-ZAP alert sample normalizes to the right RawFinding (no live ZAP)."""

from vuln_pipeline.adapters.zap_adapter import TOOL_NAME, normalize_alert
from vuln_pipeline.common_finding import Severity

# A realistic ZAP core.alerts() entry (shape per the ZAP API).
XSS_ALERT = {
    "sourceid": "3",
    "method": "GET",
    "evidence": "<script>alert(1)</script>",
    "pluginId": "40012",
    "cweid": "79",
    "wascid": "8",
    "confidence": "Medium",
    "description": "Cross-site Scripting (Reflected) was found.",
    "url": "http://localhost:3000/rest/products/search?q=<script>",
    "solution": "Validate and encode all user-controlled output.",
    "alert": "Cross Site Scripting (Reflected)",
    "name": "Cross Site Scripting (Reflected)",
    "risk": "High",
}

# An informational alert with no CWE (ZAP reports cweid '-1').
INFO_ALERT = {
    "pluginId": "10096",
    "cweid": "-1",
    "description": "Timestamp disclosure.",
    "url": "http://localhost:3000/",
    "solution": "",
    "alert": "Timestamp Disclosure",
    "name": "Timestamp Disclosure",
    "risk": "Informational",
    "evidence": "",
}


def test_normalizes_high_severity_alert():
    finding = normalize_alert(XSS_ALERT)
    assert finding.tool == TOOL_NAME
    assert finding.rule_id == "40012"
    assert finding.title == "Cross Site Scripting (Reflected)"
    assert finding.severity is Severity.HIGH
    assert finding.url == XSS_ALERT["url"]
    assert finding.cwe == 79
    assert finding.evidence == XSS_ALERT["evidence"]
    assert finding.remediation_hint == XSS_ALERT["solution"]


def test_informational_maps_to_info_and_drops_missing_cwe():
    finding = normalize_alert(INFO_ALERT)
    assert finding.severity is Severity.INFO
    assert finding.cwe is None
    # Empty evidence/solution become None, not "".
    assert finding.evidence is None
    assert finding.remediation_hint is None


def test_unknown_risk_defaults_to_info():
    finding = normalize_alert({"alert": "Odd", "risk": "Banana", "url": "http://localhost:3000/"})
    assert finding.severity is Severity.INFO
