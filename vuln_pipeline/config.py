"""
Env-driven settings and the Gemini model factory.
Owns: the single source of truth for config values (bucket, model, ZAP address,
target, thresholds) and how the Gemini-backed model is constructed.
Public API: Settings, load_settings, build_model.
Secrets come from env only — never hardcoded (CLAUDE.md §10).
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from . import messages as msg

# Load .env locally if python-dotenv is available. Guarded so the package still
# imports in a bare environment (e.g. running only the schema tests).
try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover - convenience only
    pass


# Defaults live here so there is exactly one place to read them.
_DEFAULT_MODEL = "gemini/gemini-2.5-flash"
_DEFAULT_ZAP_ADDRESS = "http://localhost:8080"
_DEFAULT_TARGET = "http://localhost:3000"
_DEFAULT_BUCKET = "crawler-findings"
_DEFAULT_REGION = "us-east-1"
_DEFAULT_CONFIDENCE_THRESHOLD = 0.5
# Hard cap on the judge agent's reasoning loop (model turns) so a tool-using agent can
# never run away. The judge calls its verify tool within this budget, then must finalize.
_DEFAULT_MAX_TURNS = 6
# Active scan sends real attack payloads and is slow. On by default (full scan);
# set ZAP_ACTIVE_SCAN=false for a fast, benign spider + passive scan only.
_DEFAULT_ACTIVE_SCAN = True


@dataclass(frozen=True)
class Settings:
    """Resolved configuration for one process. Frozen: read it, don't mutate it."""

    gemini_api_key: str | None
    gemini_model: str
    zap_address: str
    zap_api_key: str | None
    zap_active_scan: bool
    scan_target: str
    findings_bucket: str
    aws_region: str
    confidence_threshold: float
    max_turns: int


def load_settings() -> Settings:
    """Read settings from the environment, applying defaults."""
    return Settings(
        gemini_api_key=os.getenv("GEMINI_API_KEY"),
        gemini_model=os.getenv("GEMINI_MODEL", _DEFAULT_MODEL),
        zap_address=os.getenv("ZAP_ADDRESS", _DEFAULT_ZAP_ADDRESS),
        zap_api_key=os.getenv("ZAP_API_KEY"),
        zap_active_scan=_env_bool("ZAP_ACTIVE_SCAN", _DEFAULT_ACTIVE_SCAN),
        scan_target=os.getenv("SCAN_TARGET", _DEFAULT_TARGET),
        findings_bucket=os.getenv("CRAWLER_FINDINGS_BUCKET", _DEFAULT_BUCKET),
        aws_region=os.getenv("AWS_REGION", _DEFAULT_REGION),
        confidence_threshold=float(
            os.getenv("CONFIDENCE_THRESHOLD", str(_DEFAULT_CONFIDENCE_THRESHOLD))
        ),
        max_turns=int(os.getenv("MAX_TURNS", str(_DEFAULT_MAX_TURNS))),
    )


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() not in ("false", "0", "no", "off", "")


def build_model(settings: Settings | None = None):
    """
    Build the Gemini-backed model both agents share, via the Agents SDK's LiteLLM
    support (provider-agnostic — CLAUDE.md §2). Import is local so the rest of the
    package works without the SDK installed.

    VERIFY the LiteLLM model id / wiring against current SDK docs before relying on
    it: https://openai.github.io/openai-agents-python/models/litellm/
    """
    settings = settings or load_settings()
    if not settings.gemini_api_key:
        raise RuntimeError(msg.ERR_MISSING_GEMINI_KEY)

    from agents import set_tracing_disabled
    from agents.extensions.models.litellm_model import LitellmModel

    # We run on Gemini, not OpenAI — don't export traces to OpenAI's platform.
    set_tracing_disabled(True)
    return LitellmModel(model=settings.gemini_model, api_key=settings.gemini_api_key)
