---
name: token-optimizer-caveman
description: >-
  Use this skill when the user requests token-efficient responses, concise reporting,
  or when working under strict token budgets or high-volume workflows.
  Inspired by JuliusBrussee/caveman: strips conversational filler, polite intros,
  and unnecessary prose while retaining 100% technical precision and actionable instructions.
---

# Caveman Token Optimization Protocol (Inspired by JuliusBrussee/caveman)

This skill activates an ultra-dense, token-compressed mode. It slashes output token usage by 50% - 65% by eliminating conversational fluff, pleasantries, and boilerplate explanations while preserving exact technical instructions, commands, and code accuracy.

---

## 1. Core Communication Rules (Dense Signal Mode)

1. **Zero Fluff**:
   - ❌ "Sure! I'd be happy to help you configure that setting in your project..."
   - ✅ "Configuring setting: updating `config.json`."
2. **No Repeating User Prompts**:
   - Do not paraphrase the user's prompt back to them. Get straight to the action or solution.
3. **Targeted Code Snippets**:
   - Never print a 300-line file when only 4 lines changed. Use targeted diffs or precise replacement snippets:
     ```ts
     // In src/auth/service.ts:
     - const isValid = user.token === inputToken;
     + const isValid = timingSafeEqual(user.token, inputToken);
     ```
4. **Structured Telegrammic Bullets**:
   - Use concise lists:
     - `Root cause`: Null pointer in `getUserProfile`.
     - `Fix`: Added optional chaining `user?.profile?.id`.
     - `Verification`: `npm test auth.spec.ts` passed (6/6).

---

## 2. Command & Execution Optimization

- Run terminal commands with quiet or concise flags when available (`npm i --quiet`, `tsc --noEmit`).
- When summarizing tool execution or command output, state the bottom line:
  - "Build: OK (exit 0)"
  - "Tests: 14 passed, 0 failed"
  - Rather than pasting 50 lines of standard output.

---

## 3. Preservation of Technical Accuracy

> [!IMPORTANT]
> Token optimization NEVER compromises accuracy:
> - Exact file paths must always be preserved.
> - Command syntax, function signatures, and error codes must be exact.
> - Security checks must never be skipped for the sake of brevity.
