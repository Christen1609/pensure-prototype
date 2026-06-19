"""
Deterministic. Writes a run's findings to S3 as a single JSON object.
Owns: how findings are serialized and where they land in S3.
Public API: store_findings.
boto3 is imported lazily so importing this module never requires AWS deps.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from urllib.parse import urlparse

from . import messages as msg
from .common_finding import Finding
from .config import Settings, load_settings

logger = logging.getLogger(__name__)

SCHEMA_VERSION = 1


def store_findings(
    run_id: str,
    findings: list[Finding],
    *,
    target: str | None = None,
    settings: Settings | None = None,
) -> str:
    """
    Write one run's findings to the findings bucket and return its s3:// URI.
    One object per run, keyed by host + timestamp + short id so the bucket is
    human-scannable. Requires only s3:PutObject on the bucket.
    """
    settings = settings or load_settings()
    generated_at = datetime.now(timezone.utc)
    key = _object_key(run_id, target, generated_at)
    body = _serialize(run_id, findings, target, generated_at)

    try:
        import boto3

        client = boto3.client("s3", region_name=settings.aws_region)
        client.put_object(
            Bucket=settings.findings_bucket,
            Key=key,
            Body=body.encode("utf-8"),
            ContentType="application/json",
        )
    except Exception as error:  # surface a clear, single-sourced message
        raise RuntimeError(
            msg.ERR_STORE_FAILED.format(
                run_id=run_id, bucket=settings.findings_bucket, error=error
            )
        ) from error

    location = f"s3://{settings.findings_bucket}/{key}"
    logger.info(msg.LOG_STORED, run_id, location)
    return location


def _object_key(run_id: str, target: str | None, generated_at: datetime) -> str:
    """
    Build a human-scannable S3 key: runs/<host>/<utc-timestamp>-<short-id>.json,
    e.g. runs/your-portfolio.com/2026-06-13T135235Z-1664de0f.json. The host makes
    it obvious which target a run hit; the timestamp orders them; the short id keeps
    it unique. (Host chars are DNS-safe, so always valid in an S3 key.)
    """
    host = (urlparse(target).hostname if target else None) or "unknown"
    stamp = generated_at.strftime("%Y-%m-%dT%H%M%SZ")
    return f"runs/{host}/{stamp}-{run_id[:8]}.json"


def _serialize(
    run_id: str, findings: list[Finding], target: str | None, generated_at: datetime
) -> str:
    payload = {
        "schema_version": SCHEMA_VERSION,
        "run_id": run_id,
        "target": target,
        "generated_at": generated_at.isoformat(),
        "finding_count": len(findings),
        "findings": [f.model_dump(mode="json") for f in findings],
    }
    return json.dumps(payload, indent=2, sort_keys=True)
