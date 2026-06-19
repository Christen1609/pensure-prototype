"""Findings are stored under a human-scannable, per-host, timestamped S3 key."""

from datetime import datetime, timezone

from vuln_pipeline.storage import _object_key


def test_object_key_is_host_scoped_and_timestamped():
    when = datetime(2026, 6, 13, 13, 52, 35, tzinfo=timezone.utc)
    key = _object_key("1664de0f41a147babaf288eb0bd54b77", "http://juice-shop:3000/x", when)
    assert key == "runs/juice-shop/2026-06-13T135235Z-1664de0f.json"


def test_object_key_falls_back_when_target_missing():
    when = datetime(2026, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
    key = _object_key("abcdef1234567890", None, when)
    assert key == "runs/unknown/2026-01-01T000000Z-abcdef12.json"
