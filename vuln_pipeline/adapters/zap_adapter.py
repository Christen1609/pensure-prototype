"""
All ZAP-specific code: run a scan AND normalize raw ZAP alerts into the schema.
Owns: everything the pipeline knows about OWASP ZAP (its API, its alert shape,
its severity vocabulary). Nothing else in the repo imports zapv2.
Public API: run_scan, normalize_alert, TOOL_NAME.
The zapv2 client is imported lazily so normalize_alert works with no live ZAP.
"""

from __future__ import annotations

import logging
import time
from typing import Callable

from .. import messages as msg
from ..common_finding import RawFinding, Severity
from ..config import Settings, load_settings

logger = logging.getLogger(__name__)

TOOL_NAME = "zap"

# ZAP's risk vocabulary -> our normalized severity. The single place this mapping
# lives, because translating ZAP's words is ZAP's adapter's job.
_RISK_TO_SEVERITY = {
    "high": Severity.HIGH,
    "medium": Severity.MEDIUM,
    "low": Severity.LOW,
    "informational": Severity.INFO,
    "info": Severity.INFO,
}

# How long to wait for ZAP's spider / active scan before giving up.
_POLL_SECONDS = 2.0
_MAX_WAIT_SECONDS = 600.0

# Spider scope caps — keep a single-page app's recursive asset paths from exploding
# the crawl (Juice Shop generates thousands of nested .../assets/public/... URLs).
# ZAP's defaults are depth=5, children=0 (unlimited), duration=0 (unlimited), so these
# must be well under that. depth=2 keeps the crawl to the root + linked pages, which is
# where the passive header findings live, and finishes in seconds.
_SPIDER_MAX_DEPTH = 2
_SPIDER_MAX_CHILDREN = 8
_SPIDER_MAX_DURATION_MIN = 1


def normalize_alert(alert: dict) -> RawFinding:
    """
    Map one raw ZAP alert dict onto a RawFinding. Pure and deterministic — this is
    the function the adapter test exercises against a saved sample (no live ZAP).
    """
    return RawFinding(
        tool=TOOL_NAME,
        rule_id=str(_first(alert, "pluginId", "pluginid", default="")),
        title=_first(alert, "alert", "name", default="Unknown finding"),
        severity=_risk_to_severity(_first(alert, "risk", default="")),
        url=alert.get("url", ""),
        description=_collapse(alert.get("description"), 600),
        evidence=_collapse(alert.get("evidence"), 500) or None,
        cwe=_cwe(_first(alert, "cweid", "cweId", default=None)),
        remediation_hint=_collapse(alert.get("solution"), 600) or None,
    )


def _collapse(text: str | None, limit: int) -> str:
    """Collapse whitespace runs to single spaces and cap length. ZAP descriptions
    arrive padded with long tab runs that bloat the judge payload and can break the
    model's structured-JSON output."""
    return " ".join((text or "").split())[:limit]


def run_scan(
    target: str,
    settings: Settings | None = None,
    *,
    active_scan: bool | None = None,
    on_progress: Callable[[str, int], None] | None = None,
) -> list[RawFinding]:
    """
    Scan `target` with ZAP and return normalized findings. Always spiders + passive-
    scans; runs the slower, attack-sending active scan only when enabled (defaults to
    settings.zap_active_scan; pass active_scan=False for a fast, benign scan).
    `on_progress(phase, percent)` is reported live during the spider and passive waits.
    Being authorized to scan the target is the operator's responsibility — it is
    logged, not enforced. Requires a running ZAP daemon (zapv2 imported lazily here
    so importing this module never needs it).
    """
    settings = settings or load_settings()
    logger.warning(msg.WARN_AUTHORIZATION, target)
    active = settings.zap_active_scan if active_scan is None else active_scan

    zap = _connect(settings)
    zap.core.delete_all_alerts()  # start each run from a clean slate
    _bound_spider(zap)            # cap the crawl so SPA recursion can't explode it
    logger.info(msg.LOG_SCAN_START, target)

    spider_id = zap.spider.scan(target)
    _wait_until(
        lambda: int(zap.spider.status(spider_id)) >= 100,
        on_tick=_reporter(on_progress, "spidering", lambda: int(zap.spider.status(spider_id))),
    )
    logger.info(msg.LOG_SPIDER_DONE, target)

    # Passive scanning runs automatically while the spider crawls; let it drain.
    backlog0 = max(int(zap.pscan.records_to_scan), 1)
    _wait_until(
        lambda: int(zap.pscan.records_to_scan) == 0,
        on_tick=_reporter(on_progress, "passive", lambda: _passive_pct(zap, backlog0)),
    )

    if active:
        ascan_id = zap.ascan.scan(target)
        _wait_until(lambda: int(zap.ascan.status(ascan_id)) >= 100)
        logger.info(msg.LOG_ASCAN_DONE, target)

    alerts = zap.core.alerts(baseurl=target)
    logger.info(msg.LOG_ALERTS_FOUND, len(alerts), target)
    return [normalize_alert(a) for a in alerts]


# --- internals -------------------------------------------------------------


def _connect(settings: Settings):
    from zapv2 import ZAPv2

    return ZAPv2(
        apikey=settings.zap_api_key,
        proxies={"http": settings.zap_address, "https": settings.zap_address},
    )


def _bound_spider(zap) -> None:
    """Cap the spider's depth, breadth, and duration. Best-effort — option setters
    vary across ZAP versions, so each is guarded."""
    for setter, value in (
        (zap.spider.set_option_max_depth, _SPIDER_MAX_DEPTH),
        (zap.spider.set_option_max_children, _SPIDER_MAX_CHILDREN),
        (zap.spider.set_option_max_duration, _SPIDER_MAX_DURATION_MIN),
    ):
        try:
            setter(value)
        except Exception:  # pragma: no cover - option missing on this ZAP build
            pass


def _wait_until(done, *, poll: float = _POLL_SECONDS, timeout: float = _MAX_WAIT_SECONDS, on_tick=None) -> None:
    waited = 0.0
    while not done():
        if on_tick is not None:
            try:
                on_tick()
            except Exception:  # a progress hiccup must never break the scan
                pass
        if waited >= timeout:
            raise TimeoutError(f"ZAP scan step exceeded {timeout:.0f}s")
        time.sleep(poll)
        waited += poll


def _reporter(on_progress, phase: str, pct_fn):
    """Build an on_tick that pushes (phase, clamped percent) to on_progress, or None."""
    if on_progress is None:
        return None

    def tick() -> None:
        on_progress(phase, max(0, min(100, int(pct_fn()))))

    return tick


def _passive_pct(zap, backlog0: int) -> int:
    rem = int(zap.pscan.records_to_scan)
    return int(100 * (1 - rem / max(backlog0, rem, 1)))


def _risk_to_severity(risk: str) -> Severity:
    return _RISK_TO_SEVERITY.get((risk or "").strip().lower(), Severity.INFO)


def _first(alert: dict, *keys: str, default):
    """Return the first present, non-None value among `keys` (ZAP key casing varies)."""
    for key in keys:
        if alert.get(key) is not None:
            return alert[key]
    return default


def _cwe(value) -> int | None:
    """ZAP uses '-1' (and sometimes '0') to mean 'no CWE'. Treat those as None."""
    try:
        cwe = int(value)
    except (TypeError, ValueError):
        return None
    return cwe if cwe > 0 else None
