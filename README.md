# Pensure — AI-Agent Vulnerability Scanner (prototype)

An end-to-end security-scanning pipeline that pairs a **deterministic scanner** with a **single reasoning agent**, deployed live on AWS Fargate.

**What it does:** runs OWASP ZAP against a target, hands the findings to an LLM **judge agent** that scores confidence, flags false positives, and writes a fix — **re-verifying its own shaky findings against the live target before committing** — then stores the report to S3 and serves it through a FastAPI + Nuxt UI.

This is a **prototype**, built to demonstrate disciplined agent orchestration: *put an agent only where judgment is genuinely needed; make everything else deterministic code.*

## Architecture

Every file is either a **reasoning unit (an agent)** or **deterministic plumbing**:

```
   deterministic                    agent                  deterministic
 ┌──────────────────┐      ┌──────────────────────┐      ┌─────────────┐
 │  OWASP ZAP scan  │ raw  │   Judge (Gemini)     │      │  store → S3 │
 │  zap_adapter     │ ───▶ │  verify-and-revise   │ ───▶ │  storage    │
 │  normalize→schema│ find.│  loop, bounded       │      │             │
 └──────────────────┘      └──────────────────────┘      └─────────────┘
        orchestrator_pipeline (deterministic) · FastAPI + Nuxt (poll)
```

- **Scanning is deterministic** — ZAP discovers findings; `zap_adapter` normalizes them to a common schema. No LLM.
- **Judging is the one agent** — the only step where a decision needs judgment.
- **Orchestration, storage, API, schema** — plain Python. The LLM never decides control flow.

**Tool-agnostic:** the pipeline only speaks the common finding schema (`common_finding.py`); each scanner hides behind an adapter (`adapters/zap_adapter.py`). Adding a tool = one new adapter file.

## The judge: a verify-and-revise agent

Built on the **OpenAI Agents SDK**, running on **Google Gemini** via the SDK's LiteLLM adapter — a genuine, bounded agent loop:

1. Receives the normalized findings.
2. For findings it's unsure about, it **calls a `verify_finding` tool** — deterministic code that re-fetches the target and inspects the real HTTP response (e.g. is the CSP header *actually* missing?).
3. Uses the verdict (`confirmed` / `refuted` / `unverifiable`) to set confidence and the false-positive flag, citing the evidence in its rationale.
4. Loops up to `max_turns` (default 6), then finalizes.

**Deterministic guards wrap the agent** (`_reconcile`):
- **Anti-hallucination** — drops any judged finding not in ZAP's original list.
- **Anti-mutation** — restores ZAP's immutable fields (severity, URL, evidence); the judge can only set confidence / false-positive / fix / rationale.
- **No-fix handling** — a fix-less finding is dropped (not the whole scan) and a CloudWatch → SNS alert notifies engineers.

**Honest boundary:** `verify_finding` deterministically checks only a handful of **missing-header** rule classes (CSP, HSTS, X-Frame-Options, X-Content-Type-Options). Everything else — including exploit classes (SQLi, XSS) — returns `unverifiable`, and its confidence/false-positive is an **unvalidated model judgment**. See [Scope & limitations](#scope--limitations).

## Stack

Python 3.10+ · OpenAI Agents SDK (`openai-agents[litellm]`) · Google Gemini 2.5 Flash · OWASP ZAP (`zaproxy`) · OWASP Juice Shop (Docker target) · AWS S3 (`boto3`) · FastAPI + Uvicorn · Pydantic v2 · `httpx` (verify tool) · Nuxt 3 + Vue 3 + TypeScript + Tailwind (frontend).

## Repo structure

```
vuln_pipeline/
├── common_finding.py        # THE CONTRACT — the schema every tool maps to (Pydantic)
├── messages.py              # single source of truth for all strings
├── config.py                # env-driven settings + the Gemini model factory
├── verification.py          # deterministic re-check — the judge's verify tool
├── adapters/zap_adapter.py  # all ZAP code: run a scan + normalize to schema
├── agents/judge_agent.py    # THE AGENT — verify-and-revise judge + its tool
├── orchestrator_pipeline.py # deterministic: scan → judge → reconcile → store
├── storage.py               # writes findings to S3
├── jobs.py                  # in-memory async job store
└── api.py                   # FastAPI: POST /scan (async) + GET /scan/{id}
frontend/                    # Nuxt 3 UI (single app.vue + useScan composable)
tests/                       # pytest: schema, adapter, orchestrator, reconcile, verify
Dockerfile                   # multi-stage: build Nuxt UI → Python image serving both
```

## Quickstart (local)

```bash
pip install -e .
cp .env.example .env            # then fill in GEMINI_API_KEY, etc.

# start the demo target + scanner (LOCAL ONLY)
docker run --rm -p 3000:3000 bkimminich/juice-shop
docker run -u zap -p 8080:8080 zaproxy/zap-stable zap.sh \
  -daemon -host 0.0.0.0 -port 8080 -config api.key=$ZAP_API_KEY

uvicorn vuln_pipeline.api:app --reload
```

The API is **async** — `POST /scan` starts a background job and returns immediately; you poll for the result:

```bash
curl -s -X POST http://localhost:8000/scan -H "content-type: application/json" \
  -d '{"target":"http://localhost:3000"}'      # → 202 {"job_id":"…","status":"queued"}
curl -s http://localhost:8000/scan/<job_id>    # poll until {"status":"done", ...findings}
```

Or run one-shot from the CLI, and the tests:

```bash
python -m vuln_pipeline.orchestrator_pipeline http://localhost:3000
pytest
```

> **Active scanning is ON by default** (`_DEFAULT_ACTIVE_SCAN`), which sends real attack payloads. Set **`ZAP_ACTIVE_SCAN=false`** for a benign spider + passive-only scan (this is what the live deployment runs).

Required env (`.env`, git-ignored — secrets via env only): `GEMINI_API_KEY`, `GEMINI_MODEL`, `ZAP_ADDRESS`, `ZAP_API_KEY`, `ZAP_ACTIVE_SCAN`, `SCAN_TARGET`, `CRAWLER_FINDINGS_BUCKET`, `AWS_REGION`, `MAX_TURNS`.

## Deployment (AWS Fargate)

One container image (multi-stage `Dockerfile`: Node builds the Nuxt UI; a slim Python image serves API + UI). Deployed as a single ECS Fargate task with three containers — **fastapi**, **zap**, **juice-shop** — reaching each other over `localhost`.

```
docker build → ECR → ECS Fargate (force-new-deployment)
```

- **ECR** — image registry.
- **ECS Fargate** — runs the task; can be **manually scaled to zero** (desired count 0) when idle to avoid cost.
- **S3** — findings bucket; the task role is scoped to **`s3:PutObject` only**.
- **CloudWatch Logs → metric filter → alarm → SNS** — emails engineers when the judge can't produce a fix for a finding.

## Design decisions

- **One agent, not many.** Discovery (ZAP) and orchestration are deterministic; only triage needs judgment.
- **The judge earns "agent."** A real tool and a bounded loop — it investigates and revises, not one structured response.
- **Deterministic guards around the agent.** `_reconcile` makes hallucination and field-tampering structurally impossible regardless of model output.
- **Schema-as-contract + adapters.** New scanner = one adapter; nothing downstream changes.
- **S3 for blobs, not a database.** One JSON report per run; a queryable store is the production evolution.
- **Worked around a real model limit.** Gemini rejects tool-calling combined with forced-JSON output, so the judge returns JSON as text and the orchestrator parses + Pydantic-validates it.

## Scope & limitations (honest)

A prototype — gaps named on purpose:

- **Confidence & false-positive are unvalidated** except for the handful of missing-header rules `verify_finding` re-checks; everything else (incl. XSS/SQLi) is the model's judgment and may be wrong. *(A wrong call is non-destructive: a false-positive is a label, not a delete; confidence gates nothing.)*
- **No retry/backoff** on transient model errors (Gemini 429/503) or ZAP failures — one transient failure fails the whole run; re-trigger manually.
- **In-memory job store** — job state is lost on restart and can't scale across workers (production → DynamoDB/SQS).
- **No prompt-injection input guardrail** — scanner-supplied `evidence`/`description` (derived from the target's responses) enter the judge prompt unsanitized; protections are output-side only (`_reconcile` + Pydantic), constraining shape, not reasoning.
- **No refusal handling / model fallback.**
- **Authorization is not enforced** (see below).

## ⚠️ Authorization

**Only scan systems you own or are explicitly authorized to test.** The pipeline **logs** an authorization reminder on every run but does **not** block any target — `SCAN_TARGET` (or the `/scan` body) accepts any URL, and that responsibility is the operator's, not the tool's. By convention this prototype should only be pointed at a local OWASP Juice Shop.

## License

Prototype / portfolio project — add a license before any public use.
