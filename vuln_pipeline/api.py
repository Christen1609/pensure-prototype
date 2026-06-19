"""
FastAPI app. Async scan jobs: POST starts one, GET polls its live status.
Owns: the HTTP surface. No pipeline logic lives here — it delegates to the orchestrator.
Public API: app (the ASGI app), run via `uvicorn vuln_pipeline.api:app`.
A scan runs as a background task that reports progress into the job store; the Nuxt
frontend polls GET /scan/{job_id}. Same origin in dev (proxy), so no CORS.
"""

from __future__ import annotations

import asyncio
import logging
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import messages as msg
from .config import load_settings
from .jobs import Phase, Status, jobs
from .orchestrator_pipeline import run_pipeline

logger = logging.getLogger(__name__)

app = FastAPI(
    title="Pensure vuln-pipeline",
    description="Starts a scanner -> judge run as a background job and serves its status.",
    version="0.1.0",
)

# Hold references to running background tasks so the loop doesn't garbage-collect them.
_tasks: set[asyncio.Task] = set()


class ScanRequest(BaseModel):
    """Optional override of the target. Defaults to the configured SCAN_TARGET."""

    target: str | None = None


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/scan", status_code=202)
async def start_scan(request: ScanRequest) -> dict:
    """Create a scan job, run it in the background, and return its id immediately."""
    target = request.target or load_settings().scan_target
    job = jobs.create(target)
    task = asyncio.create_task(_run_job(job.id, target))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return {"job_id": job.id, "status": job.status.value}


@app.get("/scan/{job_id}")
def scan_status(job_id: str) -> dict:
    """Poll a job's live status; includes the full result once done."""
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Unknown job id")
    return job.to_status()


async def _run_job(job_id: str, target: str) -> None:
    """Run one scan, updating the job store as it progresses."""

    def report(phase: str, pct: int) -> None:
        jobs.update(
            job_id, status=Status.RUNNING, phase=Phase(phase), percent=_overall(phase, pct)
        )

    try:
        jobs.update(job_id, status=Status.RUNNING, phase=Phase.QUEUED)
        result = await run_pipeline(target, on_progress=report)
        jobs.update(job_id, status=Status.DONE, phase=Phase.DONE, percent=100, result=result)
    except ValueError as error:  # bad / unscannable target
        jobs.update(job_id, status=Status.ERROR, error=str(error))
    except Exception as error:  # transient model/scan failure
        logger.exception("scan job %s failed", job_id)
        jobs.update(job_id, status=Status.ERROR, error=msg.ERR_SCAN_FAILED.format(error=error))


def _overall(phase: str, pct: int) -> int:
    """Map a phase's own percent onto a single 0-100 bar for the UI."""
    if phase == "spidering":
        return int(pct * 0.55)
    if phase == "passive":
        return 55 + int(pct * 0.25)
    if phase == "judging":
        return 85
    if phase == "storing":
        return 95
    return 0  # queued


# In the container image, FastAPI also serves the built Nuxt UI so the whole app is one
# origin behind one Fargate task. Skipped in local dev (Nuxt runs its own dev server).
# Mounted LAST so /health, /scan, /scan/{id} win over this catch-all.
_frontend_dir = os.getenv("FRONTEND_DIR")
if _frontend_dir and Path(_frontend_dir).is_dir():
    app.mount("/", StaticFiles(directory=_frontend_dir, html=True), name="frontend")
