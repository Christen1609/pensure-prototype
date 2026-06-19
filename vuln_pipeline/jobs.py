"""
In-memory registry of scan jobs and their live status.
Owns: the lifecycle/state of an async scan job (status, phase, percent, result).
Public API: jobs (the shared store), Job, JobStore, Status, Phase.
In-memory + single-process only — production would back this with a durable store
(DynamoDB/SQS) so jobs survive restarts and scale across workers (CLAUDE.md §11).
"""

from __future__ import annotations

import uuid
from enum import Enum
from typing import Any


class Status(str, Enum):
    """Coarse job state the UI branches on."""

    QUEUED = "queued"
    RUNNING = "running"
    DONE = "done"
    ERROR = "error"


class Phase(str, Enum):
    """Which step a running scan is on — drives the progress label."""

    QUEUED = "queued"
    SPIDERING = "spidering"
    PASSIVE = "passive"
    JUDGING = "judging"
    STORING = "storing"
    DONE = "done"


class Job:
    """One scan's mutable state. Updated by the background task as it progresses."""

    def __init__(self, target: str) -> None:
        self.id: str = uuid.uuid4().hex
        self.target: str = target
        self.status: Status = Status.QUEUED
        self.phase: Phase = Phase.QUEUED
        self.percent: int = 0
        self.result: Any = None  # PipelineResult once done
        self.error: str | None = None

    def to_status(self) -> dict:
        """The JSON shape the UI polls."""
        out: dict = {
            "job_id": self.id,
            "target": self.target,
            "status": self.status.value,
            "phase": self.phase.value,
            "percent": self.percent,
        }
        if self.status is Status.DONE and self.result is not None:
            out["finding_count"] = self.result.finding_count
            out["result"] = self.result.model_dump(mode="json")
        if self.status is Status.ERROR:
            out["error"] = self.error
        return out


class JobStore:
    """A tiny dict-backed registry. Thread-safe enough for a prototype (dict ops are
    atomic under the GIL); the background scan thread writes, the API reads."""

    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}

    def create(self, target: str) -> Job:
        job = Job(target)
        self._jobs[job.id] = job
        return job

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def update(self, job_id: str, **fields: Any) -> None:
        job = self._jobs.get(job_id)
        if job is None:
            return
        for name, value in fields.items():
            setattr(job, name, value)


# The single shared store for the process.
jobs = JobStore()
