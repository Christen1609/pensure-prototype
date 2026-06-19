# CLAUDE.md — Prototype

> Context file for any engineer (human or AI) working in this repo.
> Read this before writing or editing code. It is the ground truth for what
> goes where, how things are named, and what you may and may not do.
>
> **Pensure** is the company. This repo is the prototype — there's no product
> name, it's just "the prototype."

---

## 1. What we're building

This prototype is a vulnerability-scanning pipeline that mirrors Pensure's core loop:

```
deterministic ZAP scan → judge agent (triage + confidence + false-positive flag + fix)
        → deterministic code stores findings to S3 → FastAPI endpoint serves the run
```

It is a **prototype**, not a product. The goal is to demonstrate correct
agent-orchestration judgment and clean engineering under time pressure — not to
ship a finished platform. When a choice is between "working and defensible" and
"beautifully abstract but half-built," choose working and defensible every time.

**Done means:** ZAP runs against a *locally-running* OWASP Juice Shop, output is
normalized to one common schema, the judge agent scores it and writes a fix,
findings land in a real (scoped) S3 bucket, and a FastAPI endpoint runs the whole
thing end-to-end without crashing.

---

## 2. The stack (and why)

- **Python 3.10+** — required by the Agents SDK.
- **OpenAI Agents SDK** (`pip install openai-agents`) — the orchestration framework.
  We use its **agents** and **guardrails** primitives. (Its **handoff** primitive was
  tried for the scanner→judge relay but dropped findings, so that relay is deterministic
  code instead — see §4.) It is provider-agnostic, which is why we can run it on Gemini.
- **Gemini** — the model behind the judge agent (via the Agents SDK's provider-agnostic
  support). *VERIFY the exact wiring against current SDK docs before relying on it —
  see openai.github.io/openai-agents-python.*
- **OWASP ZAP** via the `zaproxy` Python client (`pip install zaproxy`).
  ⚠️ NOT the deprecated `python-owasp-zap-v2.4`.
- **OWASP Juice Shop** (Docker) — the only thing we are ever allowed to scan. Local only.
- **AWS S3** via `boto3` — stores findings as objects in a single bucket named
  `crawler-findings`. Scoped IAM: grant only the `PutObject` permission (write
  access) to that one bucket — no read, no delete, no other buckets. Secrets via
  env, never hardcoded.
- **FastAPI** + **uvicorn** — the endpoint that triggers a run.
- **Pydantic** — defines and validates the finding schema (the contract).
- **pytest** — tests.
- **python-dotenv** — loads env vars locally.

**Not in the prototype** (documented here so the boundary is explicit, not
forgotten): MongoDB (production would use it for queryable findings; S3 is for
blobs — different jobs), a separate remediation/fix agent, and any second scanner.
Do not build these. See §10 for the production evolution.

---

## 3. Architecture & the one lens to read this codebase through

Every file in this repo is one of two things. When you open a file you should
instantly know which:

- **A reasoning unit (an agent).** Non-deterministic, costs money/latency, only
  exists where a decision genuinely needs judgment. There is exactly **one**:
  the judge agent. (Running ZAP is deterministic plumbing — see §4.)
- **Deterministic plumbing.** Everything else — orchestration, storage, the API,
  the schema, the adapter, config, messages. Reliable, free, predictable. No LLM.

**The governing rule: strategy = agent, turn-taking = code.** An LLM never decides
"whose turn is it" — a plain Python pipeline does that. We do not put intelligence
where reliability is what's needed. If you're tempted to make something an agent,
ask: does this step *choose between actions*, or does it just transform input to
output? Only the former is an agent. Everything else is a function.

**Tool-agnostic by design.** The pipeline never talks to ZAP directly — it talks to
the **common finding schema**. Each scanning tool hides behind a small **adapter**
that converts the tool's raw output into that schema. Adding a tool later = write
**one** new adapter file. Nothing else changes. This is the whole architectural
thesis; the `adapters/` folder is where it lives.

---

## 4. Repo structure & what every file OWNS

```
vuln_pipeline/                      # repo root
├── CLAUDE.md                  # this file
├── README.md                  # human quickstart: setup + run
├── pyproject.toml             # dependencies + tooling config
├── .env.example               # required env vars, no real values
├── .gitignore                 # MUST ignore .env, __pycache__, .venv
├── vuln_pipeline/                  # source package
│   ├── __init__.py
│   ├── common_finding.py      # THE CONTRACT. The common finding format (Pydantic).
│   ├── messages.py            # single source of truth for all strings (see §6).
│   ├── config.py              # env-driven settings: bucket, model, ZAP address, thresholds.
│   ├── adapters/
│   │   ├── __init__.py
│   │   └── zap_adapter.py     # ALL ZAP-specific code: run a scan AND normalize raw → schema.
│   ├── agents/
│   │   ├── __init__.py
│   │   └── judge_agent.py     # THE AGENT. Reads findings, scores confidence, flags false positives, writes fix.
│   ├── orchestrator_pipeline.py            # THE ORCHESTRATOR. Deterministic. Runs ZAP scan → judge. No LLM here.
│   ├── storage.py             # Deterministic. Writes findings to S3 via boto3.
│   └── api.py                 # FastAPI app. Endpoint triggers the pipeline, returns the result.
└── tests/
    ├── test_common_finding.py # schema accepts valid findings, rejects malformed ones
    ├── test_zap_adapter.py    # a saved raw-ZAP sample → correct Finding (no live ZAP needed)
    └── test_orchestrator_pipeline.py       # the wiring runs end-to-end with a stubbed scan
```

### Where the things you keep asking about actually live

- **"Where is the agent called / run?"** → The judge agent is *defined* in
  `agents/judge_agent.py`. It is *invoked* (run) by `orchestrator_pipeline.py`. The
  agent file describes the agent; the pipeline pulls the trigger.
- **"Where is the code that runs the scan and feeds the judge?"** →
  `orchestrator_pipeline.py`. That's the orchestrator. It is plain, deterministic
  Python: it runs the ZAP scan (via `zap_adapter`), de-dupes, then runs the judge on
  the findings — in that fixed order, not an LLM's choice.
- **"What carries data from the scan to the judge?"** → `common_finding.py`. The scan
  emits `RawFinding`s; the orchestrator hands that structured JSON to the judge, which
  returns judged `Finding`s. No telepathy, no shared globals: structured data only.
  - *Design note (have this ready as an interview answer):* we first wired scanner→judge
    as an Agents SDK **handoff** (a single-direction relay, not an LLM managing arbitrary
    turns). It proved flaky — the handoff sometimes dropped findings and produced empty
    reports — so we took the documented fallback: the scan is deterministic code and only
    the judge is an agent. The schema contract (`common_finding.py`) is identical either
    way. Keeping an agent *only* where judgment is genuinely needed is the architectural
    point, not a compromise of it.

---

## 5. File-naming rules

- **Name files, modules, and functions for what they DO.** A stranger should guess a
  file's job from its name alone. `storage.py` stores. `zap_adapter.py` adapts ZAP.
  `orchestrator_pipeline.py` runs the pipeline.
- **Banned:** `utils.py`, `utils2.py`, `helpers.py`, `misc.py`, `final.py`,
  `final_final.py`, `temp.py`. If you can't name it for what it does, it probably
  doesn't have one job yet — split it until each piece does.
- Names are the first layer of documentation. Treat a vague name as a bug.

---

## 6. Single source of truth: `messages.py` (the "one place for the strings" pattern)

Borrowed from how we handled error language at Ahfy: every user-facing or repeated
string lives in **one** file, and is imported wherever it's needed — never
re-typed inline.

- All error messages, log messages, and label constants (e.g. severity names
  `HIGH/MEDIUM/LOW/INFO`) live in `messages.py`.
- Need a message in two places? Import the same constant in both. Do not copy the
  literal string.
- Need a new message? Add it to `messages.py`, then import it. One place to read,
  one place to change, no drift.

The same single-source principle applies to: the finding shape (only in
`common_finding.py`) and config values like the bucket name or confidence threshold
(only in `config.py`, read from env). If a value or string appears in two files,
that's a smell — promote it to its owning module.

---

## 7. Top-of-file comments & how we express boundaries

**Every `.py` file opens with a short docstring** stating purpose, ownership, and
public surface. Template:

```python
"""
<one line: what this file is / does>
Owns: <what this module is the single source of truth for>
Public API: <names other modules may import>  — everything else is internal.
<optional one line: the key contract or rule, if there is one>
"""
```

Example (`common_finding.py`):

```python
"""
The common finding format every tool maps to — the contract between agents.
Owns: the canonical shape of a finding.
Public API: Finding, Severity.
Changing Finding is a breaking change: update every adapter and re-run tests.
"""
```

**We do NOT write "DO NOT CHANGE variable X" banners.** That's the in-line policing
our own standards call a code smell — banners rot, get ignored, and are really for
generated files. Boundaries are expressed by **structure** instead:

- **Public vs private:** anything not in a file's Public API is prefixed `_` and is
  internal. That *is* the "don't depend on this" signal.
- **Stable core vs swappable parts:** `common_finding.py` is the stable core —
  changing it is deliberate and documented in its docstring. `adapters/` are the
  swappable parts — that's where new tools plug in.
- **Constants live in one place:** values you "shouldn't change casually" live as
  named constants in `config.py` / `messages.py`, so there's nothing scattered to
  forbid in the first place.

If you find yourself wanting to write "don't touch this," the fix is almost always
to move the thing behind an interface or into its owning module — not to add a
comment.

---

## 8. Agents: the rules

- There is **one** agent — the judge — and it stays one for the prototype. Do not add a
  "scanner agent," an "orchestrator agent," a "fix agent," or a "dedup agent." Those are
  either plumbing (do it in code) or out of scope (see §10). Running ZAP and normalizing
  its output is input-in/findings-out with no action to choose between, so by the §3 test
  it is code (`zap_adapter`), not an agent.
- **Judge agent** (`judge_agent.py`): receives findings, scores confidence, flags
  likely false positives, and writes a fix suggestion. Fix-writing is folded in
  here on purpose — generating a fix is a single transformation (text in → text
  out), so it's a step, not its own agent.
- **Guardrails = validation.** The judge's output is validated against
  `common_finding` (Pydantic does most of this for free): confidence in range, a
  valid severity, a fix present. This is the "just prompting" layer that separates a
  demo from a product — keep it, but keep it lean for the prototype.

---

## 9. Run & test commands

```bash
# --- one-time setup ---
python -m venv .venv && source .venv/bin/activate
pip install -e .                      # installs deps from pyproject.toml
cp .env.example .env                  # then fill in real values (never commit .env)

# --- start the target (LOCAL ONLY) ---
docker run --rm -p 3000:3000 bkimminich/juice-shop

# --- start ZAP in daemon mode ---
# shape only — VERIFY flags against current ZAP docs (zaproxy.org/docs)
docker run -u zap -p 8080:8080 zaproxy/zap-stable zap.sh \
  -daemon -host 0.0.0.0 -port 8080 -config api.key=$ZAP_API_KEY

# --- run the pipeline via the API ---
uvicorn vuln_pipeline.api:app --reload     # then hit the endpoint to trigger a run

# --- tests ---
pytest
```

(`python -m vuln_pipeline.orchestrator_pipeline [URL]` runs a scan without the API —
pass the target URL as an argument, or you'll be prompted for it. Confirm exact
ZAP/Gemini wiring against the docs in §2 — don't trust the snippets above as final.)

---

## 10. Do / Don't (non-negotiable)

**Do**
- Keep agents only where a decision needs judgment. Plumbing is code.
- Route everything through `common_finding`. Tools stay behind adapters.
- Put secrets in env. `.env` is git-ignored. Scope the IAM policy to the `crawler-findings` bucket.
- Write a test that shows intended use when you add a module.
- Document *why* for any non-obvious architectural choice (you're hire #1 — the
  next ten engineers inherit these decisions).

**Don't**
- ❌ **Never scan anything but Juice Shop running locally.** Scanning a system you
  don't own is a crime. This is the hardest rule in the repo.
- ❌ Don't call it "multi-agent" if it's a for-loop. Real agents only where
  reasoning happens. Over-claiming is the junior tell.
- ❌ Don't hardcode secrets, bucket names, or the ZAP address. They live in config/env.
- ❌ Don't pre-build adapters/agents for tools that aren't connected yet. One tool,
  architected for many.
- ❌ Don't gold-plate. A finished, defensible prototype beats a beautiful half-build.

---

## 11. How this would evolve to production (out of scope now — for the "what's next" answer)

- **MongoDB** alongside S3: S3 keeps the raw scan blobs/reports; Mongo stores each
  finding as a queryable document ("all high-severity findings"). Findings are
  irregular, so a document store fits better than a rigid SQL table.
- **A separate remediation step/agent:** Pensure *sells* the fixes, so in production
  fix-generation is worth isolating — its own prompt, its own model, independently
  tunable. In the prototype it stays folded into the judge.
- **False-positive reduction** is an open problem (still unsolved across the
  industry in 2026 — it is not a copy-a-patent job). Start simple: cross-tool
  correlation raises confidence, a validation/proof-of-exploit step confirms, then
  tune. More tools → more adapters → more correlation signal.