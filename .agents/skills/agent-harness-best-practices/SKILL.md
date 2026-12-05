---
name: agent-harness-best-practices
description: >-
  Use this skill to guide autonomous tool execution, terminal error recovery, and robust debugging workflows.
  Distilled from reverse-engineered prompts of elite AI agents (Devin, Claude Code, Cursor, v0):
  enforces systematic error diagnosis, zero blind retries, defensive file editing, and surgical terminal execution.
---

# Agent Harness & Reverse-Engineered Engineering Best Practices

Distilled from internal prompts and tool architectures of frontier AI developer systems (Devin, Claude Code, Cursor, Vercel v0), this skill codifies operational excellence for autonomous agents.

---

## 1. Terminal Command Execution & Error Recovery

1. **Non-Interactive Execution**:
   - Always run commands with non-interactive flags (`-y`, `--no-input`, `--quiet`, `CI=true`) to prevent processes hanging on user input prompts.
2. **Never Blindly Repeat a Failed Command**:
   - If a terminal command fails:
     1. Analyze the exact stderr and exit code.
     2. Identify the missing dependency, wrong directory, missing permission, or syntax error.
     3. Make the necessary code/config adjustment before attempting execution again.
   - Repeating the exact same command expecting a different outcome is strictly forbidden.
3. **Verify Working Directory (CWD)**:
   - Always verify the current working directory relative to project roots (e.g. backend vs frontend subdirectories).

---

## 2. Defensive Code Editing & Tool Usage

1. **Read Before Writing**:
   - Never overwrite or patch a file without first viewing the current content to ensure lines and line numbers match reality.
2. **Atomic, Targeted Diffs**:
   - Prefer single contiguous replacements (`replace_file_content`) or surgical edits (`multi_replace_file_content`).
   - Avoid dumping entire files if modifying only a subset of functions.
3. **Preserve Surrounding Context**:
   - Maintain existing imports, docstrings, formatting conventions, and linter settings.
   - Never silently remove working code or comments.

---

## 3. Systematic Verification Loop

Before concluding ANY task:
```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  Implement   │ ──> │  Typecheck   │ ──> │ Run Tests /  │ ──> │ Verify DOM/ │
│  Minimal Fix │     │  (tsc/lint)  │     │ Unit Specs   │     │ Output Logs  │
└──────────────┘     └──────────────┘     └──────────────┘     └──────────────┘
```
- Assertions require proof: Do not report "it works" without running the verification command and checking the exit code and output.
