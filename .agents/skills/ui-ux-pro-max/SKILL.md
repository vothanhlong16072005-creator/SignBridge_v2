---
name: ui-ux-pro-max
description: >-
  Use this skill when designing, building, or styling web user interfaces, components, and pages.
  Inspired by nextlevelbuilder/ui-ux-pro-max-skill: enforces modern visual design systems,
  micro-animations, curated color palettes, typography scale, fluid layouts, and WCAG accessibility.
---

# UI/UX Pro Max: Modern Web Interface Engineering

This skill elevates web applications from crude, generic AI prototypes to polished, production-grade digital products.

---

## 1. Visual Hierarchy & Design Laws

1. **Curated Color Palettes (No Raw Primaries)**:
   - Never use raw `#ff0000`, `#00ff00`, `#0000ff`.
   - Use balanced HSL color tokens with carefully calibrated tints and shades:
     - `Primary`: Deep brand indigo/violet/slate (`hsl(222, 47%, 11%)` to `hsl(217, 91%, 60%)`).
     - `Background / Surface`: Multi-layered neutrals with subtle tinting (`hsl(220, 14%, 96%)` light / `hsl(222, 47%, 11%)` dark).
     - `Accents`: Vibrant, high-contrast highlights for primary CTAs only.
2. **Typography Scale & Fluid Sizing**:
   - Modern clean sans-serif (Inter, Outfit, Plus Jakarta Sans, Geist).
   - Use proportional typographic scales (`12px`, `14px`, `16px`, `20px`, `24px`, `32px`, `48px`).
   - Use `clamp()` for responsive headings: `font-size: clamp(1.75rem, 4vw + 1rem, 3rem)`.
3. **Depth, Glassmorphism & Elevation**:
   - Multi-layer shadows instead of harsh, single-point drop shadows:
     ```css
     box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05),
                 0 4px 6px -1px rgb(0 0 0 / 0.1),
                 0 10px 15px -3px rgb(0 0 0 / 0.1);
     ```
   - Subtle borders with translucency: `border: 1px solid rgba(255, 255, 255, 0.08)`.

---

## 2. Dynamic Micro-Interactions & State Polish

Every interactive element must provide tactile, responsive feedback:

- **Buttons**:
  - `Hover`: slight background tint shift + elevation transition (`transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1)`).
  - `Active`: micro-scale depression (`transform: scale(0.98)`).
  - `Focus-Visible`: high-contrast 2px outline offset.
- **Cards & List Items**:
  - Subtle hover lift (`transform: translateY(-2px)`).
  - Smooth border highlighting on focus or hover.
- **Loading & Skeleton States**:
  - Never display blank screens during network requests.
  - Implement smooth shimmer skeleton loaders matching the exact shape of final content.

---

## 3. Accessibility & Responsiveness Checklist (A11y)

- [ ] All interactive buttons and inputs have unique `id` and accessible `aria-label` / labels.
- [ ] Text contrast meets WCAG AA standard (minimum 4.5:1 ratio for normal text).
- [ ] Mobile-first responsiveness: works on 375px mobile, 768px tablet, 1280px+ desktop.
- [ ] Keyboard navigable (Tab order is logical, enter/space triggers actions).
