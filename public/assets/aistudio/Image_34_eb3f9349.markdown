---
name: Studio Precision
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#494454'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#7a7485'
  outline-variant: '#cbc3d6'
  surface-tint: '#6a40d0'
  primary: '#5729be'
  on-primary: '#ffffff'
  primary-container: '#7047d7'
  on-primary-container: '#e8ddff'
  inverse-primary: '#cfbdff'
  secondary: '#006398'
  on-secondary: '#ffffff'
  secondary-container: '#5bb8fe'
  on-secondary-container: '#00476e'
  tertiary: '#00583b'
  on-tertiary: '#ffffff'
  tertiary-container: '#00734e'
  on-tertiary-container: '#6efbbd'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e8ddff'
  primary-fixed-dim: '#cfbdff'
  on-primary-fixed: '#21005d'
  on-primary-fixed-variant: '#5120b8'
  secondary-fixed: '#cce5ff'
  secondary-fixed-dim: '#93ccff'
  on-secondary-fixed: '#001d31'
  on-secondary-fixed-variant: '#004b73'
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  headline-xl:
    fontFamily: Geist
    fontSize: 36px
    fontWeight: '600'
    lineHeight: 44px
    letterSpacing: -0.025em
  headline-xl-mobile:
    fontFamily: Geist
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Geist
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Geist
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Geist
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: -0.005em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0em
  label-lg:
    fontFamily: JetBrains Mono
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
    letterSpacing: -0.01em
  label-md:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0em
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 10px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.02em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-desktop: 1.5rem
  margin: 1rem
  margin-tablet: 1.5rem
  margin-desktop: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1rem
  space-xl: 1.5rem
---

## Brand & Style

This design system embodies the precision, technical mastery, and structural clarity of modern elite developer environments. Tailored for software architects, systems engineers, and technical leads building complex systems, the interface mirrors the clean rigor of an integrated engineering workbench. 

The aesthetic is grounded in a refined Modern Minimalist approach fused with subtle technical blueprint cues:
- High-contrast readability with ink-sharp deep navy typography against cool, pristine surfaces.
- Mechanical precision through structured grid layouts, architectural dot matrixes, and strict geometric consistency.
- Focused vibrant energy via deep electric violet and cyan accents, reserved strictly for primary actions, execution states, and data visualization focal points.
- Zero visual noise: gradients and glow effects are micro-dosed exclusively on active execution indicators, code breakpoints, and focal AST (Abstract Syntax Tree) nodes.

## Colors

The palette balances clinical legibility with intentional bursts of color to support sustained focus during heavy cognitive load.

### Core Canvas & Surfaces
- **Canvas Base:** `#F7F8FC` (Cool neutral off-white providing effortless eye comfort across multi-monitor setups).
- **Surface (Cards, Modals, Menus):** `#FFFFFF` (Pure white for elevated spatial boundaries).
- **Surface Dim / Inset:** `#F1F5F9` (Subtle inset panels, side rails, and inactive editor regions).
- **Surface Container High:** `#EDF2F7` (Interactive hover states, active tool ribbons, and table headers).
- **Blueprint Grid Surface:** `#EAEFF8` with `#CBD5E1` matrix micro-dots (dedicated to AST and visual workflow canvases).

### Accent System
- **Primary Accent (Electric Violet):** `#7047D7` (Base) / `#7C3AED` (Hover/Active). Represents active execution, core logic, primary interactive calls, and deep studio identity.
- **Secondary Accent (Cyan Precision):** `#0284C7` (Base) / `#06B6D4` (Interactive). Designates data streams, reference pointers, AST connectors, and AI synthesis threads.

### Neutral & Typographic Palette
- **Text Primary (Deep Navy):** `#0F172A` (Delivers an accessible 15:1+ contrast ratio against light backgrounds).
- **Text Secondary (Slate):** `#64748B` (For subtitles, secondary meta attributes, and inactive tabs).
- **Text Muted:** `#94A3B8` (Placeholders, disabled text, structural guides, line numbers).
- **Structural Borders:** `#E2E8F0` (Default panel delineation) / `#CBD5E1` (Focused structural frames).

### Semantic & Feedback Tokens
- **Critical / Error:** `#EF4444` base, paired with `#FEF2F2` background tint and `#DC2626` text/border for high-legibility syntax diagnostics.
- **Warning:** `#F59E0B` base, with `#FFFBEB` background tint and `#B45309` text for linter alerts and resource constraints.
- **Success:** `#10B981` base, with `#ECFDF5` background tint and `#059669` text for passing test suites and healthy deployments.

## Typography

The typographic hierarchy relies on deliberate pairing across three structural roles:
- **Headings (Geist):** Clean, modern, tightly tracked geometric grotesque tailored for interface headers, window panes, and modal titles.
- **Body & Prose (Inter):** Highly legible neutral grotesque designed for documentation, tooltips, dialogue, and metadata.
- **Labels & Code (JetBrains Mono):** Monospaced type for AST tokens, code syntax, parameters, shortcuts, and badge labels.

### Rules of Usage
- Code identifiers within standard body text must always adopt `label-md` or `label-sm` with a background fill of `#F1F5F9` and 2px horizontal padding.
- Headings must never use pure black; maintain `#0F172A` to preserve tonal depth without optical harshness.
- Numbers in data grids, metrics, line counts, and tables must use tabular figures (`font-variant-numeric: tabular-nums`).

## Layout & Spacing

The layout model is governed by a strict 4px/8px modular base rhythm, prioritizing high information density without visual crowding.

### Studio Shell & Grid Architecture
- **Desktop (1200px+):** Fluid master-detail layout. Dockable 3-column architecture (File Tree / Explorer at 240-320px fixed, Editor/AST Canvas flex 1, Tooling Inspector at 320-400px fixed). Grid sections use `gutter-desktop` (24px) and `margin-desktop` (32px).
- **Tablet (768px - 1199px):** Adaptive 2-column layout with collapsing inspector panel into an overlay drawer. Gutters collapse to 16px (`gutter`), margins to 24px (`margin-tablet`).
- **Mobile (< 768px):** Single-column stacked mode. Navigation, canvas, and code viewers convert to full-bleed switchable tabs with 16px outer margin (`margin`).

### AST & Code Canvas Layout
The visual blueprint canvas utilizes an infinite scroll/zoom matrix:
- Canvas background `#EAEFF8` with an isometric or orthogonal dot-matrix spaced precisely at 16px intervals using `#CBD5E1`.
- Snap-to-grid constraints are enforced at 8px increments to maintain visual order across complex dynamic graphs.

## Elevation & Depth

Visual hierarchy is communicated through a pairing of razor-sharp boundaries (`#E2E8F0`) and diffused, tinted micro-shadows. This preserves high spatial clarity without relying on heavy skeuomorphic shading.

### Surface Tiers & Boundaries
- **Ground (Canvas):** `#F7F8FC` / `#EAEFF8` (Canvas Grid). No shadow.
- **Level 1 (Panels & Cards):** `#FFFFFF` resting on Ground. Border: `1px solid #E2E8F0`. Shadow: `0 1px 3px 0 rgba(15, 23, 42, 0.04), 0 1px 2px -1px rgba(15, 23, 42, 0.04)`.
- **Level 2 (Hovered Cards & AST Nodes):** `#FFFFFF`. Border: `1px solid #CBD5E1`. Shadow: `0 4px 6px -1px rgba(15, 23, 42, 0.06), 0 2px 4px -2px rgba(15, 23, 42, 0.05)`.
- **Level 3 (Dropdowns, Context Menus, Popovers):** `#FFFFFF`. Border: `1px solid #E2E8F0`. Shadow: `0 10px 15px -3px rgba(15, 23, 42, 0.08), 0 4px 6px -4px rgba(15, 23, 42, 0.04)`.
- **Level 4 (Modals & Command Palettes):** `#FFFFFF`. Border: `1px solid #CBD5E1`. Shadow: `0 20px 25px -5px rgba(15, 23, 42, 0.1), 0 8px 10px -6px rgba(15, 23, 42, 0.04)`.

### Accent Halos & Selection Glows
Active nodes, running breakpoints, and primary focus states discard standard high-opacity outlines in favor of focused radiant halos:
- **Primary Active Glow:** `0 0 0 2px #FFFFFF, 0 0 0 4px rgba(112, 71, 215, 0.35)`.
- **Secondary Active Glow:** `0 0 0 2px #FFFFFF, 0 0 0 4px rgba(2, 132, 199, 0.35)`.

## Shapes

The design system enforces a precise `0.5rem` (`8px`) baseline corner radius (`roundedness: 2`), reflecting technical software efficiency.

- **Standard Components (`0.5rem` / 8px):** Applied to buttons, input fields, card containers, AST node panels, context menus, and inline code blocks.
- **Large Assemblies (`rounded-lg` - `1rem` / 16px):** Reserved for floating command palettes, studio viewport overlays, and global modal dialogues.
- **Sub-components (`0.25rem` / 4px):** Used internally for micro-badges, checkbox/radio hit targets, syntax token tags, and scrollbar thumbs.
- **Circular (`9999px`):** Reserved exclusively for avatar indicators, status beacons, and active breakpoint toggles.

## Components

### Buttons
- **Primary Button:** `#7047D7` background, white text (`#FFFFFF`), font `JetBrains Mono` weight 500. Padding: 8px 16px. Border radius: 8px. Hover: `#7C3AED` with micro-elevation shadow. Active: `#5B37B5`. Focus ring: Violet halo.
- **Secondary Button:** `#FFFFFF` surface with `1px solid #E2E8F0`, `#0F172A` text. Hover: `#F1F5F9` background, border `#CBD5E1`.
- **Ghost/Icon Button:** Transparent background, `#64748B` icon fill. Hover: `#EDF2F7` background, `#0F172A` icon fill.

### Chips & Semantic Badges
- **General Badge:** Height 22px, `JetBrains Mono` 11px font, padding 2px 8px, border radius 4px.
- **Critical / Error Badge:** Background `#FEF2F2`, border `1px solid #FECACA`, text `#DC2626`.
- **Warning Badge:** Background `#FFFBEB`, border `1px solid #FDE68A`, text `#B45309`.
- **Success Badge:** Background `#ECFDF5`, border `1px solid #A7F3D0`, text `#059669`.
- **Blueprint AST Tag:** Background `#F0F9FF`, border `1px solid #BAE6FD`, text `#0284C7`.

### AST Visualization Node Cards
- **Geometry & Fill:** Minimum width 180px, background `#FFFFFF`, border `1px solid #E2E8F0`, radius 8px, elevation Level 1.
- **Header Strip:** Height 28px, background `#F1F5F9`, border-bottom `1px solid #E2E8F0`, containing node category icon and identifier badge.
- **Selected State:** Border `1.5px solid #7047D7`, outer glow `0 0 0 3px rgba(112, 71, 215, 0.15)`.

### Form Inputs & Command Palette
- **Text Inputs:** Height 36px, background `#FFFFFF`, border `1px solid #E2E8F0`, radius 8px. Text `#0F172A`, placeholder `#94A3B8`. Focus: Border `#7047D7`, box shadow `0 0 0 3px rgba(112, 71, 215, 0.12)`.
- **Command Palette (`Cmd+K`):** Width 640px, centered overlay, background `#FFFFFF`, border `1px solid #CBD5E1`, elevation Level 4. Includes integrated monospaced search bar with shortcut tags (`#F1F5F9`).

### Lists & Tree Views
- **Tree View Item:** Height 28px, padding-left calculated via nesting depth, radius 4px.
- **Hover:** Background `#F1F5F9`.
- **Active / Selected File:** Background `#F0F4FF`, text `#7047D7`, left border accent `2px solid #7047D7`.

### Checkboxes & Radios
- **Checkbox:** 16x16px, border `1.5px solid #CBD5E1`, radius 4px, background `#FFFFFF`. Checked: Background `#7047D7`, border `#7047D7`, white check icon.
- **Radio:** 16x16px circular, border `1.5px solid #CBD5E1`, background `#FFFFFF`. Selected: Border `#7047D7`, inner dot 6px `#7047D7`.