---
name: ecc-research-first
description: >-
  Use this skill before modifying existing code, refactoring modules, or fixing bugs.
  Enforces the ECC (Everything Claude Code) methodology: research-first architecture analysis,
  security auditing (OWASP, SQLi, IDOR, sensitive leaks), and defensive editing to prevent breaking existing functionality.
---

# ECC (Efficient Coding Context): Research-First & Security Guardrails

Inspired by `affaan-m/ECC`, this skill enforces an agent methodology that prevents regression, prevents unintended side effects, and hardens application security.

---

## 1. The Research-First Protocol

Before modifying ANY file or writing ANY replacement code:

### Step 1: Context & Call-Graph Discovery
- Use `grep_search` to find all references to the function, interface, or module being modified across the codebase.
- Identify:
  1. Who calls this function or component?
  2. What are the expected input contracts and return types?
  3. Are there active database migrations, DTOs, or API contracts tied to this?

### Step 2: Impact Analysis
- Predict failure modes: "If I modify parameter X in file A, will files B, C, and D break?"
- If the change affects a public interface, plan a backward-compatible transition or update all callers in one coordinated transaction.

### Step 3: Minimal Intervention Rule (Defensive Editing)
- **Do NOT** rewrite an entire file when a 3-line patch suffices.
- **Do NOT** reformat or re-indent unrelated blocks of code.
- **Preserve** existing comments, documentation, and error boundaries.

---

## 2. Security Audit Checklist (OWASP & Best Practices)

Every code addition or modification must pass this security checklist:

1. **Injection Prevention**:
   - Never concatenate variables into raw SQL queries or shell commands. Use parameterized queries and prepared statements.
   - For web views: Prevent XSS by properly escaping inputs, avoiding un-sanitized `dangerouslySetInnerHTML`.
2. **Access Control & IDOR (Insecure Direct Object Reference)**:
   - Never trust client-provided IDs (`req.params.id`, `userId` from body) without verifying that the authenticated user owns or has permission to access that resource.
3. **Secrets & Environment Variables**:
   - Never hardcode API keys, passwords, database credentials, or secret tokens.
   - Always reference environment variables (`process.env.XYZ`, `.env.example`).
   - Add `.env*` (except `.env.example`) to `.gitignore`.
4. **Input Sanitation & Rate Limiting**:
   - Validate payload size limits on upload endpoints.
   - Sanitize pagination parameters (ensure `limit` has a maximum ceiling, e.g., max 100).

---

## 3. Execution Runbook

When a bug or task is assigned:
1. `Search` -> Locate the exact origin of data and error.
2. `Reproduce` -> Confirm the condition or failing test.
3. `Audit` -> Check call graph + security implications.
4. `Execute Patch` -> Make minimal, targeted change.
5. `Verify` -> Run tests/typecheck, confirm regression didn't occur.
