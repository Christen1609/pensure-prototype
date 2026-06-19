"""
Deterministic re-check of a finding against the live target — the judge's verify tool.
Owns: confirming or refuting a finding by re-fetching its URL and inspecting the real
HTTP response. No LLM here: the judge decides WHEN to verify; the check itself is plain,
deterministic code. Only header/config finding classes are checkable; everything else
returns UNVERIFIABLE (honest — exploit-class findings need active exploitation).
Public API: verify_finding, Verdict.
The HTTP fetch is injectable (fetch=) so the checks are unit-tested with no network.
"""

from __future__ import annotations

import logging
from enum import Enum
from typing import Callable

from . import messages as msg

logger = logging.getLogger(__name__)

_HTTP_TIMEOUT_SECONDS = 8.0


class Verdict(str, Enum):
    """Outcome of a deterministic re-check."""

    CONFIRMED = "confirmed"        # the finding reproduces against the live target
    REFUTED = "refuted"            # the finding does not hold — likely a false positive
    UNVERIFIABLE = "unverifiable"  # no deterministic check for this class, or fetch failed


def _missing_header(name: str) -> Callable[[dict], bool]:
    """A check that HOLDS (finding is real) when `name` is absent from the response."""
    lowered = name.lower()

    def holds(headers: dict) -> bool:
        return lowered not in {key.lower() for key in headers}

    return holds


# ZAP plugin id -> a deterministic check. One check covers a whole CLASS of findings, so a
# handful of entries verify many findings (scalable: class-level, not one-per-finding).
_CHECKS: dict[str, Callable[[dict], bool]] = {
    "10038": _missing_header("content-security-policy"),    # CSP header not set
    "10035": _missing_header("strict-transport-security"),  # HSTS header not set
    "10020": _missing_header("x-frame-options"),            # anti-clickjacking header missing
    "10021": _missing_header("x-content-type-options"),     # X-Content-Type-Options missing
}


def verify_finding(
    rule_id: str, url: str, *, fetch: Callable[[str], dict] | None = None
) -> dict:
    """
    Re-check one finding against the live target and return a verdict + evidence.
    `fetch(url) -> response-headers dict` is injectable so the checks run with no network
    in tests. Returns the dict the judge's tool hands back to the model.
    """
    check = _CHECKS.get(str(rule_id).strip())
    if check is None:
        return {
            "verdict": Verdict.UNVERIFIABLE.value,
            "evidence": "No deterministic check exists for this finding class.",
        }

    fetch = fetch or _fetch_headers
    try:
        headers = fetch(url)
    except Exception as error:  # network/timeout — never crash the run over a re-check
        logger.warning(msg.LOG_VERIFY_FAILED, rule_id, url, error)
        return {
            "verdict": Verdict.UNVERIFIABLE.value,
            "evidence": f"Could not reach {url}: {error}",
        }

    if check(headers):
        return {
            "verdict": Verdict.CONFIRMED.value,
            "evidence": f"Re-checked {url}: the finding holds against the live response.",
        }
    return {
        "verdict": Verdict.REFUTED.value,
        "evidence": f"Re-checked {url}: the condition no longer holds — likely a false positive.",
    }


def _fetch_headers(url: str) -> dict:
    """Live HTTP GET; returns the response headers. Imported lazily so importing this
    module (and its tests) never requires an HTTP client."""
    import httpx

    response = httpx.get(url, timeout=_HTTP_TIMEOUT_SECONDS, follow_redirects=True)
    return dict(response.headers)
