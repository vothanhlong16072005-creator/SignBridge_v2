# SignBridge Design System — Preply Ocean Sky Edition

Single source of truth for visual tokens, typography, layout rhythm, icon craftsmanship, and motion choreography across Web (`apps/web`) and Mobile (`apps/mobile`).

## 1. Visual Identity & Color Tokens

### Light Mode (Default Ocean Sky)
| Role | Hex | Usage |
|---|---|---|
| `canvas` | `#F4F9FD` | Page ice-sky background canvas |
| `surface` | `#FFFFFF` | Cards, sticky navbar, interactive containers |
| `ink` | `#0F172A` | Primary headings & readable body copy |
| `inkMuted` | `#475569` | Secondary labels & subtitles (`>= 4.5:1` on surface/canvas) |
| `primary` | `#0369A1` | Primary brand actions, active tabs (`5.94:1` white text contrast) |
| `primaryHover` | `#075985` | Hover/pressed state |
| `heroStart` / `heroEnd` | `#38BDF8` / `#0EA5E9` | Preply-inspired Ocean Sky hero banner gradient |
| `heroInk` | `#0B1220` | High-contrast headline & solid pill CTA inside Hero |
| `focus` | `#0284C7` | 3px focus ring with 2px offset |
| `success` / `successBg` | `#156A4A` / `#E6F6EF` | Matched sign & completed lesson state |
| `warning` / `warningBg` | `#854D0E` / `#FEF6E4` | Streak flame accents & signal warnings |
| `error` / `errorBg` | `#B4232C` / `#FDECEC` | Error alerts & revoked states |
| `cameraSurround` | `#0B1520` | Video & Camera HUD dark bezel |
| `border` / `borderStrong` | `#D7E4F0` / `#94AEC8` | Crisp hairline borders & interactive outlines |

### Dark Mode (`[data-theme="dark"]` / `.dark`)
| Role | Hex | Usage |
|---|---|---|
| `canvas` | `#07131F` | Deep ocean night canvas |
| `surface` | `#0E1F31` | Elevated cards & dark sticky navbar |
| `ink` | `#F1F7FC` | Crisp ice-white headings & text |
| `inkMuted` | `#9BB4CC` | Muted captions (`>= 4.5:1` on surface/canvas) |
| `primary` | `#38BDF8` | Luminous sky-blue primary actions (`#07131F` foreground) |
| `heroStart` / `heroEnd` | `#082F49` / `#0369A1` | Deep cerulean hero gradient with `#FFFFFF` ink |
| `border` / `borderStrong` | `#1E3A54` / `#32587B` | Translucent oceanic dividers |

## 2. Typography & Geometry
- **Font:** `Be Vietnam Pro` (`next/font/google` weights 400, 500, 600, 700, Vietnamese + Latin subsets), fallback `system-ui, sans-serif`.
- **Fluid Scale:** Display Hero `clamp(2rem, 3.6vw, 3.25rem)` (tight `-0.02em` tracking), Page `32px/40px`, Section `24px/32px`, Body `16px/24px`, Label `14px/20px`.
- **Radii:** Input `10px`, Panel/Video `16px`, Pill CTAs `9999px`. Strictly preserve inner-to-outer curvature (`r_inner = r_outer - padding`).

## 3. Custom SVG Craft & Imagery
- **Zero System Emojis** (`🍎`, `👋`, `🎓`) anywhere in navigation, topic pills, or badges — use custom duotone SVG components from `@/components/ui/SignBridgeIcons`.
- **Human Photography:** All hero, topic, and Live 1-1 showcase blocks feature crisp bundled human photography stored locally under `apps/web/public/images/ui/` and `apps/mobile/assets/ui/`.

## 4. Layout Rhythm & Motion Choreography
- **Full-Width Sticky Top Navbar** on desktop/tablet (`bg-surface/95 backdrop-blur-md`) with `EN | VI` switcher and Light/Dark toggle; responsive bottom navigation on mobile (`< 768px`).
- **Intro Reveal:** Brief `~0.85s` once-per-session wave curtain & SVG hand stroke reveal (disabled automatically in `Vitest` and `prefers-reduced-motion: reduce`).
- **Scroll-Triggered Stagger:** Section blocks enter smoothly on scroll (`whileInView` once) alongside elevated hover-lift cards and GPU-safe `3D Flashcards` (`rotateY(180deg)`).

