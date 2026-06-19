"""
Single source of truth for all strings: agent instructions, logs, errors, labels.
Owns: every user-facing or repeated string in the pipeline.
Public API: all module-level constants below.
Rule: need a string in two places? Import it from here. Never re-type a literal.
"""

# --- Agent instructions ----------------------------------------------------

JUDGE_INSTRUCTIONS = (
    "You are the judge agent. You receive a list of normalized security findings from "
    "the scanner. You have one tool, verify_finding(rule_id, url), which re-checks a "
    "finding against the LIVE target and returns {'verdict': 'confirmed'|'refuted'|"
    "'unverifiable', 'evidence': <str>}. "
    "For EACH finding: "
    "(1) When you are unsure whether the finding is real, CALL verify_finding before "
    "judging it. If the verdict is 'refuted', set false_positive=true with high "
    "confidence; if 'confirmed', set false_positive=false, raise confidence, and cite the "
    "returned evidence in `rationale`; if 'unverifiable', judge on the finding alone and "
    "say so in `rationale`. "
    "(2) assign `confidence`, a float in [0, 1], that the finding is a true positive; "
    "(3) set `false_positive` to true if you believe it is not a real, exploitable issue; "
    "(4) write a concrete, actionable `fix` (code- or config-level remediation, never empty). "
    "Preserve every input field unchanged (tool, rule_id, title, severity, url, "
    "description, evidence, cwe). "
    "When finished, return ONLY a JSON object (no markdown fences, no prose) shaped as "
    '{"findings": [{"tool": ..., "rule_id": ..., "title": ..., "severity": '
    '"HIGH"|"MEDIUM"|"LOW"|"INFO", "url": ..., "description": ..., "evidence": ..., '
    '"cwe": ..., "confidence": 0.0, "false_positive": false, "fix": ..., "rationale": ...}]} '
    "with exactly one object per input finding. Never drop a finding. Never return an empty fix."
)

JUDGE_INPUT_PREFIX = "Here are the scanner findings as JSON. Judge each and return a JudgeReport:\n"

# --- Log messages ----------------------------------------------------------

LOG_SCAN_START = "Starting ZAP scan against %s"
LOG_SPIDER_DONE = "Spider complete for %s"
LOG_ASCAN_DONE = "Active scan complete for %s"
LOG_ALERTS_FOUND = "Retrieved %d alert(s) from ZAP for %s"
LOG_PIPELINE_START = "Pipeline run %s starting against %s"
LOG_JUDGED = "Judge returned %d finding(s) for run %s"
LOG_STORED = "Stored run %s at %s"
LOG_PIPELINE_DONE = "Pipeline run %s complete: %d finding(s)"
LOG_VERIFY_FAILED = "verify_finding could not re-check rule_id=%s at %s: %s"

# --- Error messages --------------------------------------------------------

WARN_AUTHORIZATION = (
    "Scanning %s - ensure you are authorized to test this target. Scanning a system "
    "you don't own or have permission to test is illegal; that responsibility is the "
    "operator's, not the tool's."
)
WARN_DROPPED_FINDING = (
    "Reconciliation dropped a judged finding with no matching scanner finding "
    "(possible hallucination): %s"
)
# Distinctive token a CloudWatch metric filter matches -> alarm -> SNS email to engineers.
# Do not change the leading token without updating the metric filter pattern.
ALERT_FIX_UNAVAILABLE = (
    "PENSURE_FIX_UNAVAILABLE the judge produced no usable fix; dropped finding "
    "rule_id=%s title=%s url=%s"
)
ERR_MISSING_GEMINI_KEY = (
    "GEMINI_API_KEY is not set. Add it to your .env (see .env.example)."
)
ERR_STORE_FAILED = "Failed to store findings for run {run_id} to bucket {bucket}: {error}"
ERR_GUARDRAIL = "Judge output failed validation: {problems}"
ERR_SCAN_FAILED = (
    "The scan could not complete: {error}. This is often a transient model overload "
    "(Gemini 503) or the ZAP daemon being unreachable - try again in a moment."
)

# --- Guardrail / validation messages ---------------------------------------

GUARDRAIL_BLANK_FIX = "{title}: fix is blank"
