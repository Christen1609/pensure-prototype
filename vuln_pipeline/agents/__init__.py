"""
The pipeline's one reasoning unit: the judge agent.
Owns: the namespace for agent definitions.
Public API: build_judge_agent (judge_agent).
The scan step is deterministic (zap_adapter), so the judge is the only agent (CLAUDE.md §8).
"""
