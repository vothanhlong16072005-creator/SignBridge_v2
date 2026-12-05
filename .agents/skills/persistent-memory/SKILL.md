---
name: persistent-memory
description: >-
  Use this skill to manage long-term project context across chat sessions and prevent context loss.
  Inspired by claude-mem: maintains a compact active ledger (.agents/memory/ACTIVE_CONTEXT.md)
  and decision log (.agents/memory/DECISION_LOG.md) to avoid re-reading the entire project history
  and save tens of thousands of input tokens per session.
---

# Persistent Project Memory & Session Handoff (Inspired by claude-mem)

When working on large repositories across multiple agent sessions, re-reading entire codebases consumes tens of thousands of tokens per prompt. This skill establishes a persistent memory ledger located in `.agents/memory/`.

---

## 1. Memory Architecture

```
.agents/memory/
├── ACTIVE_CONTEXT.md     # Current state: what is built, active tasks, next milestones
└── DECISION_LOG.md       # ADRs: Architectural Decision Records, why choices were made
```

---

## 2. Session Start Protocol (Fast Wake-Up)

At the start of a new session or major task:
1. Check if `.agents/memory/ACTIVE_CONTEXT.md` exists.
2. Read `ACTIVE_CONTEXT.md` first. It provides:
   - What architectural stack is being used.
   - What was accomplished in the previous session.
   - What features or bugs are currently in progress.
   - Known blockers or constraints.
3. This eliminates the need to explore dozens of files just to understand "what is this project".

---

## 3. Session End / Milestone Update Protocol (Durable Handoff)

Before concluding a turn after significant progress:
1. Update `.agents/memory/ACTIVE_CONTEXT.md`:
   - Mark completed items with `[x]`.
   - Record active branch or work-in-progress files.
   - Outline the immediate next 1-3 steps for the next session.
2. If an important architectural or technical decision was made (e.g. choice of auth library, database schema shift, UI component library choice):
   - Append a short ADR entry in `.agents/memory/DECISION_LOG.md` (Date, Context, Decision, Consequences).
