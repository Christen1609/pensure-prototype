"""The orchestrator wiring runs end-to-end with a stubbed scan (no ZAP/Gemini/S3)."""

import asyncio

from vuln_pipeline.common_finding import Finding, JudgeReport, Severity
from vuln_pipeline.orchestrator_pipeline import PipelineResult, run_pipeline

TARGET = "http://localhost:3000"


def _sample_report() -> JudgeReport:
    return JudgeReport(
        findings=[
            Finding(
                tool="zap",
                rule_id="40012",
                title="Cross Site Scripting (Reflected)",
                severity=Severity.HIGH,
                url=f"{TARGET}/rest/products/search?q=x",
                confidence=0.92,
                false_positive=False,
                fix="Encode user-controlled output and set a strict CSP header.",
            )
        ]
    )


def test_pipeline_wires_scan_judge_and_store_together():
    captured = {}

    async def fake_run_agent(target):
        captured["target"] = target
        return _sample_report()

    def fake_store(run_id, findings, *, target=None):
        captured["store"] = {"run_id": run_id, "findings": findings, "target": target}
        return f"s3://crawler-findings/runs/{run_id}.json"

    result = asyncio.run(
        run_pipeline(
            TARGET,
            run_agent=fake_run_agent,
            store=fake_store,
            run_id="testrun",
        )
    )

    # The orchestrator passed the target to the scan step...
    assert captured["target"] == TARGET
    # ...handed the judged findings to storage with the run id and target...
    assert captured["store"]["run_id"] == "testrun"
    assert captured["store"]["target"] == TARGET
    assert len(captured["store"]["findings"]) == 1
    # ...and returned a coherent result.
    assert isinstance(result, PipelineResult)
    assert result.run_id == "testrun"
    assert result.finding_count == 1
    assert result.location == "s3://crawler-findings/runs/testrun.json"
    assert result.findings[0].title == "Cross Site Scripting (Reflected)"


def test_reconcile_drops_hallucinations_and_restores_immutable_fields():
    from vuln_pipeline.common_finding import Finding, RawFinding, Severity
    from vuln_pipeline.orchestrator_pipeline import _reconcile

    raw = [
        RawFinding(
            tool="zap",
            rule_id="40012",
            title="Cross Site Scripting (Reflected)",
            severity=Severity.HIGH,
            url="http://localhost:3000/a",
            evidence="<script>alert(1)</script>",
        )
    ]
    judged = [
        # A real finding — but the judge tampered with severity, url, and evidence.
        Finding(
            tool="zap",
            rule_id="40012",
            title="Cross Site Scripting (Reflected)",
            severity=Severity.LOW,
            url="http://evil.test/changed",
            evidence="tampered",
            confidence=0.9,
            false_positive=False,
            fix="Encode output and set a CSP.",
        ),
        # A hallucinated finding with no match in the scanner's list.
        Finding(
            tool="zap",
            rule_id="99999",
            title="Invented SQL Injection",
            severity=Severity.HIGH,
            url="http://localhost:3000/x",
            confidence=0.99,
            false_positive=False,
            fix="Parameterize queries.",
        ),
    ]

    out = _reconcile(raw, judged)

    # The hallucinated finding is dropped.
    assert len(out) == 1
    f = out[0]
    # Immutable fields are restored from ZAP, not the judge's tampered values.
    assert f.severity is Severity.HIGH
    assert f.url == "http://localhost:3000/a"
    assert f.evidence == "<script>alert(1)</script>"
    # The judge's own assessment is preserved.
    assert f.confidence == 0.9
    assert f.false_positive is False
    assert f.fix == "Encode output and set a CSP."


def test_reconcile_drops_findings_with_blank_fix():
    from vuln_pipeline.common_finding import Finding, RawFinding, Severity
    from vuln_pipeline.orchestrator_pipeline import _reconcile

    raw = [
        RawFinding(
            tool="zap", rule_id="40012", title="XSS",
            severity=Severity.HIGH, url="http://localhost:3000/a",
        ),
        RawFinding(
            tool="zap", rule_id="10038", title="CSP missing",
            severity=Severity.MEDIUM, url="http://localhost:3000/",
        ),
    ]
    judged = [
        Finding(
            tool="zap", rule_id="40012", title="XSS",
            severity=Severity.HIGH, url="http://localhost:3000/a",
            confidence=0.9, false_positive=False, fix="Encode output and set a CSP.",
        ),
        # Whitespace-only fix (passes Pydantic's min_length=1) -> must be dropped, not stored.
        Finding(
            tool="zap", rule_id="10038", title="CSP missing",
            severity=Severity.MEDIUM, url="http://localhost:3000/",
            confidence=0.8, false_positive=False, fix="   ",
        ),
    ]

    out = _reconcile(raw, judged)

    # The fix-less finding is dropped; the good one survives.
    assert len(out) == 1
    assert out[0].rule_id == "40012"
    assert out[0].fix == "Encode output and set a CSP."


def test_parse_judge_report_strips_fences_and_validates():
    from vuln_pipeline.orchestrator_pipeline import _parse_judge_report

    text = (
        "```json\n"
        '{"findings": [{"tool": "zap", "rule_id": "40012", "title": "XSS", '
        '"severity": "HIGH", "url": "http://localhost:3000/a", "confidence": 0.9, '
        '"false_positive": false, "fix": "Encode output and set a CSP."}]}\n'
        "```"
    )
    report = _parse_judge_report(text)
    assert len(report.findings) == 1
    assert report.findings[0].confidence == 0.9
    assert report.findings[0].severity.value == "HIGH"


def test_reconcile_keeps_false_positive_findings():
    # Safety property: a false-positive flag is a LABEL, not a delete. A finding the judge
    # marks false_positive must still survive reconciliation (it's stored, and the UI can
    # hide/show it) — so a wrong FP call can never silently lose a real vulnerability.
    from vuln_pipeline.common_finding import Finding, RawFinding, Severity
    from vuln_pipeline.orchestrator_pipeline import _reconcile

    raw = [
        RawFinding(
            tool="zap", rule_id="10098", title="Cross-Domain Misconfiguration",
            severity=Severity.MEDIUM, url="http://localhost:3000/assets/",
        ),
    ]
    judged = [
        Finding(
            tool="zap", rule_id="10098", title="Cross-Domain Misconfiguration",
            severity=Severity.MEDIUM, url="http://localhost:3000/assets/",
            confidence=0.3, false_positive=True,
            fix="No change required; these are public, credential-free assets.",
        ),
    ]

    out = _reconcile(raw, judged)

    # Flagged false-positive, but still present — labeled, not dropped.
    assert len(out) == 1
    assert out[0].false_positive is True


def test_pipeline_defaults_target_when_none_given():
    from vuln_pipeline.config import load_settings

    async def fake_run_agent(target):
        return JudgeReport(findings=[])

    def fake_store(run_id, findings, *, target=None):
        return "s3://crawler-findings/runs/x.json"

    result = asyncio.run(run_pipeline(run_agent=fake_run_agent, store=fake_store))
    # With no target given, the orchestrator falls back to the configured SCAN_TARGET,
    # whatever it is set to (not a hard-coded host).
    assert result.target == load_settings().scan_target
    assert result.finding_count == 0
