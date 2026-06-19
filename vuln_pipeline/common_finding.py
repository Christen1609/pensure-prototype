"""
The common finding format every tool maps to — the contract between agents.
Owns: the canonical shape of a finding (pre- and post-judgment).
Public API: Severity, RawFinding, Finding, JudgeReport.
Changing these is a breaking change: update every adapter and re-run tests.
"""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class Severity(str, Enum):
    """Normalized severity. Every tool's own severity vocabulary maps onto this."""

    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    INFO = "INFO"


class RawFinding(BaseModel):
    """
    A normalized finding *before* the judge sees it — what every adapter emits.
    This is the shape the scanner hands off to the judge.
    """

    tool: str = Field(description="Which scanner produced this, e.g. 'zap'.")
    rule_id: str = Field(description="The tool's own rule/plugin id, as a string.")
    title: str = Field(description="Short human name of the issue.")
    severity: Severity
    url: str = Field(description="The affected URL.")
    description: str = ""
    evidence: str | None = Field(
        default=None, description="The snippet/proof the tool matched on, if any."
    )
    cwe: int | None = Field(default=None, description="CWE id, if the tool reported one.")
    remediation_hint: str | None = Field(
        default=None, description="The tool's own suggested fix, if any (the judge may override it)."
    )


class Finding(RawFinding):
    """
    A judged finding — the artifact we store. Extends RawFinding with the judge's
    assessment. Pydantic enforces the contract for free: severity must be valid,
    confidence must be in [0, 1], and a fix must be present (non-empty).
    """

    confidence: float = Field(
        ge=0.0, le=1.0, description="Judge's confidence this is a true positive (0..1)."
    )
    false_positive: bool = Field(description="Judge's call: is this not a real issue?")
    fix: str = Field(min_length=1, description="Concrete remediation written by the judge.")
    rationale: str | None = Field(
        default=None, description="Optional short reason behind the confidence/FP call."
    )


class JudgeReport(BaseModel):
    """The judge's full output: one judged Finding per finding it received."""

    findings: list[Finding]
