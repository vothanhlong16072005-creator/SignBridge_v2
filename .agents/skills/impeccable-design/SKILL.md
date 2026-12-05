---
name: impeccable-design
description: >-
  Use this skill to perform design audits, establish cohesive design systems, and eliminate generic AI UI patterns.
  Inspired by pbakaus/impeccable: maintains durable DESIGN.md / PRODUCT.md truth files, executes design audits,
  and validates layouts, visual hierarchy, and craftsmanship.
---

# Impeccable Design & Visual Quality Guardrails

This skill enforces intentional, craftsman-level frontend UI design, banishing common "AI slop" aesthetics (arbitrary borders, chaotic spacing, generic gradients, unstyled forms).

---

## 1. Single Sources of Truth (`DESIGN.md` & `PRODUCT.md`)

When starting a project or UI module:
1. **`PRODUCT.md`**: Defines who the user is, the problem solved, and key user flows.
2. **`DESIGN.md`**: Defines the design tokens, typography rules, component constraints, and density levels (compact, comfortable, loose).

Agent rule: Always read and align with these files before proposing or generating UI components.

---

## 2. The 3-Phase Impeccable Workflow

### Phase 1: `/impeccable shape` (Structure & Layout)
- Establish the visual spine of the page: header, navigation, content area, sticky actions.
- Use explicit CSS Grid or Flexbox with strict token spacing (`gap: 1rem`, `gap: 1.5rem` - never random numbers like `margin-top: 13px`).
- Ensure layout stability (no Cumulative Layout Shift / CLS).

### Phase 2: `/impeccable polish` (Micro-craft & Polish)
- Check font hierarchy (heading vs body contrast).
- Replace harsh solid lines with refined border opacities (`rgba(0, 0, 0, 0.08)` or `rgba(255, 255, 255, 0.08)`).
- Calibrate padding: generous inner whitespace, tight related grouping.

### Phase 3: `/impeccable audit` (Anti-Pattern Checklist)
Review generated code against these AI anti-patterns:
- ❌ **Nested Card Syndrome**: Cards inside cards inside cards with borders everywhere.
  - *Fix*: Use background color differentiation or subtle dividers instead of multi-nested borders.
- ❌ **Centered Wall of Text**: Centering large blocks of paragraph text.
  - *Fix*: Left-align body copy for readability.
- ❌ **Clashing Corner Radii**: Mixing `border-radius: 4px` on buttons with `border-radius: 24px` on cards.
  - *Fix*: Maintain an inner-to-outer mathematical radius relationship (`r_inner = r_outer - padding`).
- ❌ **Ghost Button Overload**: Having 5 outlined buttons next to each other.
  - *Fix*: Strictly one primary solid button per visual group; secondary actions use subtle ghost or text styling.

---

## 3. Visual Verification

Whenever UI is modified:
- Verify layout across breakpoints.
- Check dark mode / light mode contrast.
- Inspect rendered DOM to guarantee semantic HTML (`<main>`, `<nav>`, `<article>`, `<header>`, `<footer>`).
