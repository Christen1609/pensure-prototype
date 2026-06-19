"""
Adapters: one file per scanning tool. Each converts a tool's raw output into the
common finding schema, so the pipeline only ever talks to the schema, never a tool.
Owns: the namespace for tool adapters.
Public API: import a specific adapter module (e.g. zap_adapter).
Adding a tool later = add one file here. Nothing else changes (CLAUDE.md §3).
"""
