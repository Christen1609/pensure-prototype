"""
AGENT. Reads findings, scores confidence, flags false positives, writes a fix — and can
call a verify tool to re-check a finding before judging it (a real, bounded agent loop).
Owns: the judge agent definition and its verify tool.
Public API: build_judge_agent, verify_finding_tool.
The judge returns a JSON JudgeReport as TEXT: Gemini rejects tool-calling combined with a
forced JSON response mode, so the orchestrator parses + validates the text afterwards
(see _parse_judge_report). Hallucination and blank-fix handling live in _reconcile.
"""

from __future__ import annotations

from agents import Agent, function_tool

from .. import messages as msg
from ..config import build_model
from ..verification import verify_finding


@function_tool
def verify_finding_tool(rule_id: str, url: str) -> dict:
    """Re-check a finding against the live target by inspecting its real HTTP response.
    Call this on any finding you are unsure about BEFORE judging it. Returns
    {"verdict": "confirmed" | "refuted" | "unverifiable", "evidence": <str>}."""
    return verify_finding(rule_id, url)


def build_judge_agent() -> Agent:
    """
    Construct the judge agent: a bounded verify-and-revise loop. It may call
    verify_finding_tool on shaky findings, then returns a JSON JudgeReport as text.
    No output_type/guardrail here — Gemini rejects tool-calling combined with a forced
    JSON response, so the orchestrator validates the text output instead.
    """
    return Agent(
        name="judge",
        instructions=msg.JUDGE_INSTRUCTIONS,
        model=build_model(),
        tools=[verify_finding_tool],
    )
