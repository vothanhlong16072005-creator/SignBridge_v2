---
name: ts-strict-engineering
description: >-
  Use this skill whenever writing, refactoring, or reviewing TypeScript and frontend/backend code.
  Enforces zero-any policy, branded types, Zod/valibot schema validation, discriminated unions for state machines,
  clean architecture, and the 'grill-me' rigorous architecture questioning protocol inspired by Matt Pocock.
---

# TypeScript Strict Engineering & Clean Architecture (Inspired by Matt Pocock)

This skill provides an opinionated, production-grade engineering toolkit to eliminate runtime bugs, eliminate arbitrary `any` usage, and ensure rock-solid type safety and maintainable software architecture.

---

## 1. Core Principles (Zero-Tolerance Rules)

1. **Strictly No `any`**:
   - `any` disables the compiler. Never use `any`.
   - Use `unknown` when incoming data shape is not guaranteed, and narrow it using Type Guards or Zod/Valibot schemas before access.
   - For generic object dictionaries: use `Record<string, unknown>` instead of `Record<string, any>` or `object`.

2. **Discriminated Unions over Boolean Soup**:
   - Never represent UI / async states with independent booleans:
     ```ts
     // ❌ BAD: Allows impossible state: { isLoading: true, isError: true, data: null }
     interface State {
       isLoading: boolean;
       isError: boolean;
       error?: Error;
       data?: User;
     }

     // ✅ GOOD: State machine via Discriminated Union
     type AsyncState<T, E = Error> =
       | { status: 'idle' }
       | { status: 'loading' }
       | { status: 'success'; data: T }
       | { status: 'error'; error: E };
     ```

3. **Branded / Nominal Types for Domain IDs**:
   - Prevent passing a `UserId` into a function expecting an `OrderId`:
     ```ts
     declare const __brand: unique symbol;
     export type Brand<T, B> = T & { readonly [__brand]: B };

     export type UserId = Brand<string, 'UserId'>;
     export type OrderId = Brand<string, 'OrderId'>;

     export const createUserId = (id: string) => id as UserId;
     ```

4. **Parse, Don't Validate**:
   - Validate data at the system boundary (API requests, environment variables, localStorage, user input) using Zod.
   - Once parsed, pass typed domain models into internal application layers.

---

## 2. Architecture & Separation of Concerns

Ensure clear layer boundaries:
```
┌─────────────────────────────────────────────────────────────┐
│ Presentation Layer (React/Vue/Svelte Components, Pure Views) │
└──────────────────────────┬──────────────────────────────────┘
                           │ uses
┌──────────────────────────▼──────────────────────────────────┐
│ Application / State Layer (Custom Hooks, Zustand, TanStack) │
└──────────────────────────┬──────────────────────────────────┘
                           │ calls
┌──────────────────────────▼──────────────────────────────────┐
│ Domain & Data Layer (DTOs, Repositories, Schemas, Pure Fns) │
└─────────────────────────────────────────────────────────────┘
```

- **Pure Views**: Components should not know raw SQL, raw HTTP endpoints, or un-parsed JSON shapes.
- **Custom Hooks / Controllers**: Encapsulate TanStack Query / SWR / Zustand store logic outside of JSX markup.
- **Fail-Fast Error Handling**: Use Result types (`{ ok: true; value: T } | { ok: false; error: AppError }`) or typed domain exceptions rather than bare `throw new Error("something went wrong")`.

---

## 3. The "Grill-Me" Protocol

Whenever you propose a complex type architecture or feature design:
1. **Challenge Assumptions**:
   - "What happens if this network call fails halfway through?"
   - "How is this state reset when the user navigates away or switches tabs?"
   - "Can this type structure produce an invalid runtime state?"
2. **Expose Edge Cases**:
   - Nullable vs optional fields (`null` vs `undefined`).
   - Concurrency / race conditions (debounce, cancellation tokens, AbortController).
3. **Verify with the TypeScript Compiler**:
   - Always run `npx tsc --noEmit` or your project's lint command to prove zero type errors before submitting.
