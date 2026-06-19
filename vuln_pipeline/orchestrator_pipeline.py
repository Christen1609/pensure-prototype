"""
THE ORCHESTRATOR. Deterministic. Runs scanner -> judge, then stores. No LLM here.
Owns: the fixed order of the pipeline (scan, judge, store) and its result shape.
Public API: run_pipeline, PipelineResult.
This is plumbing, not reasoning: it decides *that* a run happens and what to do
with the output. The judgment lives in the agents (CLAUDE.md §3).
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from typing import Awaitable, Callable

from pydantic import BaseModel

from . import messages as msg
from . import storage
from .common_finding import Finding, JudgeReport
from .config import load_settings

logger = logging.getLogger(__name__)

# Single-flight: never let two scans run at once. Concurrent ZAP runs race its shared
# alert store (each scan clears it on start), which produces empty/partial reports.
_scan_lock = asyncio.Lock()

# Seam: given a target, produce the judged report. Defaults to a deterministic
# scan -> judge run (CLAUDE.md §4 fallback). Injected in tests so the wiring is
# exercised end-to-end with a stubbed scan — no live ZAP, Gemini, or S3.
RunAgent = Callable[[str], Awaitable[JudgeReport]]

# Seam: persist a run's findings, returning its location. Defaults to S3.
Store = Callable[..., str]

# Optional progress reporter: (phase, percent) -> None. Wired by the async API to
# drive the live progress bar; ignored by the CLI and tests.
ProgressFn = Callable[[str, int], None]


class PipelineResult(BaseModel):
    """What one pipeline run produced. Also the API response shape."""

    run_id: str
    target: str
    finding_count: int
    location: str
    findings: list[Finding]


async def run_pipeline(
    target: str | None = None,
    *,
    run_agent: RunAgent | None = None,
    store: Store | None = None,
    run_id: str | None = None,
    on_progress: ProgressFn | None = None,
) -> PipelineResult:
    """
    Run the pipeline once: scan + judge the target, validate, store, return.
    Pass `run_agent` / `store` to test the wiring without external services.
    `on_progress(phase, percent)` is called as the scan advances (the async API uses
    it to drive the live progress bar); optional and ignored by the CLI and tests.
    """
    settings = load_settings()
    target = target or settings.scan_target
    store = store or storage.store_findings
    run_id = run_id or uuid.uuid4().hex

    logger.info(msg.LOG_PIPELINE_START, run_id, target)

    if on_progress:
        on_progress("queued", 0)
    async with _scan_lock:  # serialize scans — no concurrent ZAP alert race
        if run_agent is not None:
            report = await run_agent(target)  # injected stub (tests)
        else:
            report = await _default_run_agent(target, on_progress)
    findings = report.findings
    logger.info(msg.LOG_JUDGED, len(findings), run_id)

    if on_progress:
        on_progress("storing", 0)
    location = store(run_id, findings, target=target)

    logger.info(msg.LOG_PIPELINE_DONE, run_id, len(findings))
    return PipelineResult(
        run_id=run_id,
        target=target,
        finding_count=len(findings),
        location=location,
        findings=findings,
    )


async def _default_run_agent(
    target: str, on_progress: ProgressFn | None = None
) -> JudgeReport:
    """
    The real run, deterministic (CLAUDE.md §4 fallback — the SDK handoff proved flaky
    and sometimes dropped findings, yielding empty reports): ZAP-scan, de-dupe, then
    run the judge agent on the findings. The blocking scan runs in a worker thread so
    the server stays responsive. Imported lazily so the orchestrator (and its tests)
    don't require the Agents SDK.
    """
    import json

    from agents import Runner

    from .adapters import zap_adapter
    from .agents.judge_agent import build_judge_agent

    raw = await asyncio.to_thread(zap_adapter.run_scan, target, on_progress=on_progress)
    raw = _dedupe_for_judge(raw)
    if not raw:
        return JudgeReport(findings=[])

    if on_progress:
        on_progress("judging", 0)
    judge = build_judge_agent()
    payload = json.dumps([f.model_dump(mode="json") for f in raw])
    # The judge is a bounded agent: it may call its verify tool to re-check shaky findings,
    # looping up to settings.max_turns before it must finalize.
    result = await Runner.run(
        judge, msg.JUDGE_INPUT_PREFIX + payload, max_turns=load_settings().max_turns
    )
    report = _parse_judge_report(result.final_output)
    # Deterministic guardrail: drop any judged finding that doesn't map back to a real
    # scanner finding, and restore ZAP's immutable fields so the judge can't mutate them.
    return JudgeReport(findings=_reconcile(raw, report.findings))


def _parse_judge_report(text) -> JudgeReport:
    """
    Parse the judge's TEXT output into a validated JudgeReport. The judge returns JSON as
    text (Gemini can't combine tool-calling with a forced JSON response), so we strip any
    code fences, isolate the JSON object, and let Pydantic validate it. Malformed output
    raises — the run fails closed and nothing is stored.
    """
    import json
    import re

    cleaned = (text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    if not cleaned.startswith("{"):
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            cleaned = match.group(0)
    return JudgeReport.model_validate(json.loads(cleaned))


def _dedupe_for_judge(findings: list) -> list:
    """Collapse duplicate rule hits, sort by severity, cap the count. Plumbing (§8)."""
    from .common_finding import Severity

    rank = {Severity.HIGH: 0, Severity.MEDIUM: 1, Severity.LOW: 2, Severity.INFO: 3}
    seen: set = set()
    unique: list = []
    for finding in findings:
        key = (finding.rule_id, finding.title)
        if key not in seen:
            seen.add(key)
            unique.append(finding)
    unique.sort(key=lambda f: rank.get(f.severity, 99))
    return unique[:25]


def _reconcile(raw: list, judged: list) -> list:
    """
    Deterministic guardrail (plumbing, §8): the judge may score, flag, and fix — it may
    never invent or mutate a finding. Keep only judged findings that map back to a real
    scanner finding by the (rule_id, title) dedup key the judge was given, and restore
    ZAP's immutable fields from the scanner output, so the model cannot alter severity,
    url, or evidence — or smuggle in a finding ZAP never reported. The judge keeps only
    its own assessment (confidence, false_positive, fix, rationale). Dropped findings are
    logged, not stored.
    """
    by_key = {(f.rule_id, f.title): f for f in raw}
    reconciled: list = []
    for finding in judged:
        source = by_key.get((finding.rule_id, finding.title))
        if source is None:
            logger.warning(msg.WARN_DROPPED_FINDING, finding.title)
            continue
        if not finding.fix.strip():
            # The judge produced no usable fix. Drop just this finding (never fail the whole
            # run) and emit a distinctive line that a CloudWatch metric filter -> alarm -> SNS
            # turns into a silent alert to the engineers.
            logger.warning(msg.ALERT_FIX_UNAVAILABLE, source.rule_id, source.title, source.url)
            continue
        reconciled.append(
            finding.model_copy(
                update={
                    "tool": source.tool,
                    "rule_id": source.rule_id,
                    "title": source.title,
                    "severity": source.severity,
                    "url": source.url,
                    "description": source.description,
                    "evidence": source.evidence,
                    "cwe": source.cwe,
                    "remediation_hint": source.remediation_hint,
                }
            )
        )
    return reconciled


def _main() -> None:  # pragma: no cover - manual CLI entry
    """`python -m vuln_pipeline.orchestrator_pipeline [URL]` runs one scan from the
    terminal. Pass the target URL as an argument, or get prompted for it."""
    import asyncio
    import sys

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    target = sys.argv[1].strip() if len(sys.argv) > 1 else input("Target URL to scan: ").strip()
    if not target:
        print("No target given.")
        return

    from agents.exceptions import OutputGuardrailTripwireTriggered

    try:
        result = asyncio.run(run_pipeline(target))
    except OutputGuardrailTripwireTriggered:
        print("\nThe judge returned an invalid result (a blank fix); nothing stored. Re-run to retry.")
        return

    print(f"\n=== Run {result.run_id} - {result.target} ===")
    print(f"{result.finding_count} finding(s) | stored at {result.location}\n")
    for i, finding in enumerate(result.findings, 1):
        flag = "  (likely false positive)" if finding.false_positive else ""
        print(f"{i}. [{finding.severity.value}] {finding.title} - confidence {finding.confidence:.0%}{flag}")
        print(f"   URL: {finding.url}")
        print(f"   Fix: {finding.fix}\n")


if __name__ == "__main__":  # pragma: no cover
    _main()
