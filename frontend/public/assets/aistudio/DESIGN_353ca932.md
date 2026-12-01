---
name: Precision Developer Intelligence
colors:
  surface: '#11131d'
  surface-dim: '#11131d'
  surface-bright: '#373944'
  surface-container-lowest: '#0c0e17'
  surface-container-low: '#191b25'
  surface-container: '#1d1f2a'
  surface-container-high: '#282934'
  surface-container-highest: '#32343f'
  on-surface: '#e1e1f0'
  on-surface-variant: '#cbc3d8'
  inverse-surface: '#e1e1f0'
  inverse-on-surface: '#2e303b'
  outline: '#948ea1'
  outline-variant: '#494455'
  surface-tint: '#cebdff'
  primary: '#cebdff'
  on-primary: '#390094'
  primary-container: '#9c7aff'
  on-primary-container: '#310082'
  inverse-primary: '#6a36e2'
  secondary: '#4bd7f6'
  on-secondary: '#003640'
  secondary-container: '#00b3d1'
  on-secondary-container: '#00404c'
  tertiary: '#4edea3'
  on-tertiary: '#003824'
  tertiary-container: '#00a572'
  on-tertiary-container: '#00311f'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e8ddff'
  primary-fixed-dim: '#cebdff'
  on-primary-fixed: '#21005e'
  on-primary-fixed-variant: '#5207cb'
  secondary-fixed: '#acedff'
  secondary-fixed-dim: '#4bd7f6'
  on-secondary-fixed: '#001f26'
  on-secondary-fixed-variant: '#004e5c'
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#11131d'
  on-background: '#e1e1f0'
  surface-variant: '#32343f'
typography:
  display-lg:
    fontFamily: Geist
    fontSize: 40px
    fontWeight: '600'
    lineHeight: 48px
    letterSpacing: -0.03em
  display-lg-mobile:
    fontFamily: Geist
    fontSize: 30px
    fontWeight: '600'
    lineHeight: 38px
    letterSpacing: -0.02em
  headline-xl:
    fontFamily: Geist
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.025em
  headline-xl-mobile:
    fontFamily: Geist
    fontSize: 26px
    fontWeight: '600'
    lineHeight: 34px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Geist
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Geist
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '500'
    lineHeight: 24px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
  code-lg:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  code-sm:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
  label-md:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-xs:
    fontFamily: JetBrains Mono
    fontSize: 10px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-compact: 0.5rem
  gutter-expanded: 1.5rem
  margin: 1.5rem
  margin-mobile: 1rem
  margin-wide: 2rem
  space-2xs: 0.125rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1rem
  space-xl: 1.5rem
  space-2xl: 2rem
  space-3xl: 3rem
---

## Brand & Style

This design system embodies high-velocity developer clarity, architectural rigour, and autonomous code cognition. Tailored for enterprise engineering teams, staff software engineers, and technical leadership, the interface avoids consumer fluff in favour of dense, high-information-density layouts, keyboard-first navigability, and real-time execution feedback. 

Drawing from modern technical power tools like Linear, modern IDE canvases, and GitHub Next prototypes, the design language merges **Developer Minimalism** with **Atmospheric Layering**:
- **Surgical Precision:** Strict visual hierarchy, zero gratuitous decoration, 1px micro-borders, and disciplined typography.
- **Instrument-grade Density:** Tight spacing defaults, monospaced tabular alignments, contextual HUD indicators, and compact actionable surfaces.
- **Intelligent Luminescence:** Ambient focus states, dynamic synthetic glow tokens, and spectral status pings indicating real-time agent runs and code AST parsing.

## Colors

The palette is engineered for prolonged sessions of deep engineering flow, with dark mode set as the primary canonical experience. 

- **Primary (`#8657FF` / Dark, `#7047D7` / Light):** Electric Purple conveys autonomous intelligence, model transformations, and core call-to-actions.
- **Secondary (`#37C9E8` / Dark, `#0284C7` / Light):** Vibrant Cyan designates contextual references, Git branches, indexing runs, and active AST nodes.
- **Tertiary & Semantics (`#10B981`, `#F59E0B`, `#EF4444`):** Emerald Green indicates passing tests and verified commits; Amber flags latency regressions, warnings, and code smells; Crimson marks failing CI/CD builds, syntax exceptions, and pipeline breaks.
- **Neutral Stack:** Dark surfaces rely on Midnight Navy (`#10121C`) as base canvas, Deep Slate (`#191D2B`) for sidebars and panels, and Card Surface (`#212638`) for elevated viewports, bordered by crisp sub-surface slate strokes (`#2E364F`). Light mode translates these into Crisp White cards (`#FFFFFF`) over a Soft Canvas (`#F7F8FC`) with Slate Borders (`#E2E8F0`).

## Typography

Typography prioritizes scan speed, visual hierarchy, and structural alignment. 

- **Geist** manages display, headline, and modal header scales. Its stark, mechanical geometric rhythm sets an authoritative technical tone.
- **Inter** renders standard user interfaces, configuration forms, settings panels, and documentation bodies, chosen for its neutral tone and multi-weight legible rendering at fractional scales.
- **JetBrains Mono** governs the developer-first operational layer: code diffs, terminal outputs, AST graph chips, stack traces, metrics data tables, and agent execution states.

All monospace tokens enforce proportional tabular figures so numbers and hashes align vertically in logs and pull request summaries.

## Layout & Spacing

The layout is structured around an uncompromising 8-point system with 4-point micro-increments (`space-xs`, `space-2xs`) specifically designed for dense IDE-like multi-panel tools.

- **Desktop (>= 1280px):** Multi-pane split architecture: fixed-width collapsible sidebar (240px to 64px), persistent terminal/agent drawer (variable 320px–480px), and a fluid 12-column workspace center stage with `gutter` of 1rem and outer `margin` of 1.5rem.
- **Tablet (768px – 1279px):** Side navigation auto-collapses to icon rails. Workspace transitions to an 8-column grid with dynamic drawer sheets overlaying the canvas.
- **Mobile (< 768px):** Single-column stacked stream, 4 columns for metrics grids, with navigation converted to a bottom control bar and full-screen drawer takeovers. Gutter drops to `gutter-compact` (0.5rem) and margins to 1rem.

## Elevation & Depth

Visual depth is achieved through **Tonal Layers** combined with **1px Micro-Borders** and **Diffused Luminescent Halos**, avoiding heavy drop shadows.

- **Base Canvas (Level 0):** Pure background (`#10121C`), flat, grounding the toolbars and gutter dividers.
- **Surfaces & Sidebars (Level 1):** Subtle raise (`#191D2B`) outlined by a sharp 1px border (`#2E364F` in dark, `#E2E8F0` in light) with zero blur shadow.
- **Cards, Diffs & Interactive Panels (Level 2):** Layered card surface (`#212638`) utilizing an ambient shadow: `0 4px 20px -2px rgba(0, 0, 0, 0.45)`, enclosed by a subtle 1px stroke (`rgba(255, 255, 255, 0.08)`).
- **Floating Modals, Command Palette & Agent HUD (Level 3):** Highest elevation overlay with backdrop-filter blur (`backdrop-blur-md`, 12px), an elevated inner rim `inset 0 1px 0 0 rgba(255, 255, 255, 0.12)`, and a tinted ambient drop: `0 16px 40px -8px rgba(0, 0, 0, 0.65)`.
- **Active Focus & Agent Glow:** Active code suggestions or executing agent chips emit a 1px ring coupled with an outer 4px luminescent bloom: `0 0 12px 0 rgba(134, 87, 255, 0.35)` or `0 0 12px 0 rgba(55, 201, 232, 0.35)`.

## Shapes

The geometric framework balances technical rigor with modern ergonomics:
- Default elements (buttons, inputs, dropdown items, tooltips) use standard 0.5rem (8px) radii for a structured, engineered appearance.
- Containers, code blocks, diff viewers, and floating panels scale to `rounded-lg` (1rem / 16px) or `rounded-xl` (1.5rem / 24px) for distinct architectural boundaries.
- Badges, status pulses, and tag pills utilize fully curved boundaries (capsule/pill geometry) to visually contrast against square-aligned code matrices.

## Components

### Buttons
- **Primary:** Solid Electric Purple (`#8657FF`), crisp white text, 8px radius, height 36px (desktop) or 32px (compact). On hover: brightness boost (`#9973FF`) and outer purple halo.
- **Secondary:** Surface slate background (`#212638`) with 1px border (`#2E364F`). Hover highlights border to secondary cyan (`#37C9E8`) with subtle fill transition.
- **Ghost / Tool:** Transparent background, muted slate text (`#94A3B8`). Instant hover fill (`rgba(255, 255, 255, 0.06)`) for icon actions and breadcrumbs.

### Chips & Terminal Badges
- Constructed with `label-xs` in `JetBrains Mono`. Height 22px, padding `2px 8px`.
- Status chips (e.g., `Branch: main`, `AST: Validated`, `Tokens: 1.2k`) leverage tinted transparent fills with a 1px border matching the status tint (e.g., 10% Emerald fill + 30% Emerald border).

### Inputs & Code Prompt Bars
- Inputs feature a dark recess (`#141724`), 1px structural border, and inset text padding (`space-md`).
- Focus transitions trigger a zero-delay border switch to `#8657FF` with a 2px outer blur ring.
- Agent chat and AI generation prompts contain embedded mini-action toolbars (model selector chip, token counter, submit shortcut badge `⌘+Enter`).

### Checkboxes & Radio Controls
- Geometric square (checkbox) and disc (radio) with 1px solid slate border. Checked state fills instantly with Electric Purple and displays an unambiguous crisp white vector glyph.

### Cards & Diff Inspectors
- Cards enforce a 1px boundary, muted header bars separated by a thin horizontal stroke, and tabbed monospaced viewports.
- Side-by-side and inline diffs employ semi-transparent green (`rgba(16, 185, 129, 0.15)`) for insertions and red (`rgba(239, 68, 68, 0.15)`) for deletions, keeping text contrast compliant.

### Agent Activity Indicators
- Real-time agent executions feature a pulsing circular beacon (6px core with an expanding outer ping ring) alongside dynamic animated gradient borders applied to the active viewport container.