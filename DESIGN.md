---
name: Atoll
description: Minimalist spatial idea canvas for connected thinking and execution
colors:
  primary: "#27374D"
  secondary: "#526D82"
  neutral-muted: "#9DB2BF"
  neutral-border: "#DDE6ED"
  neutral-bg: "#F8FAFC"
  surface: "#FFFFFF"
  accent-cyan: "#0284c7"
  accent-amber: "#d97706"
  accent-purple: "#7c3aed"
  accent-rose: "#e11d48"
typography:
  display:
    fontFamily: "'JetBrains Mono', Consolas, monospace"
    fontSize: "clamp(2.5rem, 6vw, 4.5rem)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "'Pretendard', -apple-system, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "'Pretendard', -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "normal"
  body:
    fontFamily: "'Pretendard', -apple-system, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "'JetBrains Mono', Consolas, monospace"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.05em"
rounded:
  xs: "3px"
  sm: "4px"
  md: "8px"
  lg: "12px"
  xl: "24px"
  capsule: "28px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "14px"
  lg: "20px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.xs}"
    padding: "8px 14px"
  button-default:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.xs}"
    padding: "8px 14px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    rounded: "{rounded.xs}"
    padding: "6px 10px"
  card-block:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.xs}"
    padding: "14px"
  input-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.xs}"
    padding: "6px 12px"
---

# Design System: Atoll

## Overview

**Creative North Star: "Minimalist Thought Studio"**

Atoll's visual world is designed as an intellectual atelier—a clean, distraction-free spatial environment where fragmented thoughts, conceptual diagrams, and executable code prototypes cohere into structured knowledge. Rooted in the quiet, disciplined precision of Swiss modernism and maritime cartography, the interface recedes to let ideas lead, avoiding the playful gamification, bubbly cartoon cards, and aggressive neon gradients common in casual whiteboard tools.

The interface balances sharp, micro-radiused geometry (3px to 4px) with subtle Tactile Liquid Glass accents. Floating HUD elements, contextual drawers, and modal overlays utilize soft backdrop blurs and hair-thin borders to hover lightly above an expansive 24px dot-matrix canvas ocean. When elements connect or dock, they snap with crisp mechanical feedback, imparting a tangible, high-reliability tactile quality.

**Key Characteristics:**
- **24px Dot Matrix Ocean**: An infinite, calming canvas background (`#F8FAFC`) with subtle cartographic grid dots (`rgba(82, 109, 130, 0.22)`).
- **Tactile Liquid Glass Layers**: Translucent HUD containers and menus with crisp 1px borders (`#DDE6ED`) and gentle backdrop diffusion.
- **Micro-Radius Precision**: Deliberate 3px and 4px corner radii evoking engineering schematics and laboratory index cards.
- **Oceanic Slate Palette**: A restrained palette of deep navy, slate horizon, misty spray, and pure paper whites.
- **Mechanical Snappy Feedback**: 150ms to 260ms transitions for drag, magnetic docking, and wire anchor connections.

## Colors

The Oceanic Slate palette evokes deep ocean trenches, morning mist, and clean architectural drafting paper, providing high legibility and minimal cognitive strain.

### Primary
- **Deep Slate Navy** (`#27374D`): The core authoritative anchor. Used for primary interactive triggers, active anchor ports, selected node outlines, and dominant title typography.

### Secondary
- **Steel Horizon** (`#526D82`): The structural secondary tone. Used for wire connection strokes, inactive icons, secondary breadcrumbs, and explanatory subtext.

### Neutral
- **Misty Spray** (`#9DB2BF`): Placeholder text, subtle hover borders, inactive anchor rings, and subdued canvas controls.
- **Sand Pale** (`#DDE6ED`): Structural 1px border lines, subtle dividers, and inactive button backgrounds.
- **Foam White** (`#F8FAFC`): Infinite canvas ground plane and subtle container backdrops.
- **Pure Paper White** (`#FFFFFF`): Card surfaces, modal containers, and interactive input backgrounds.

### Functional Accents
- **Link Cyan** (`#0284c7`): Symbolic link indicators, cross-canvas synchronization badges, and live connection bridges.
- **Code Amber** (`#d97706`): JavaScript execution states, syntax accents, and non-blocking warnings.
- **Portal Purple** (`#7c3aed`): Subcanvas portals, nested workspace capsules, and navigation gateways.
- **Disconnect Rose** (`#e11d48`): Snap decoupling triggers, wire deletion buttons, and destructive node deletion.

### Named Rules
**The 10% Ocean Horizon Rule.** Deep Slate Navy (`#27374D`) is restricted to strictly ≤10% of any visible viewport surface. It acts solely as an intentional signal—such as an active wire port, focus ring, or key call-to-action. The remaining 90% must breathe as calm, low-contrast canvas space (`#F8FAFC`) and crisp paper white (`#FFFFFF`).

**The Functional Chromatic Restraint Rule.** Chromatic accent colors (Cyan, Amber, Purple, Rose) are prohibited from serving as ambient decoration. Every chromatic splash must correspond 1:1 with an operational status or node type metadata.

## Typography

**Display Font:** JetBrains Mono (with Consolas, Menlo, monospace fallback)
**Body Font:** Pretendard (with -apple-system, BlinkMacSystemFont, sans-serif fallback)
**Label/Mono Font:** JetBrains Mono (with monospace fallback)

**Character:** Technical monospace precision paired with fluid, highly legible Korean and Latin typographic body text, creating an academic, drafting-room aesthetic.

### Hierarchy
- **Display** (Bold 700, `clamp(2.5rem, 6vw, 4.5rem)`, line-height 1.1, letter-spacing -0.02em): Large landing hero title ("Atoll") and major milestone banners.
- **Headline** (SemiBold 600, `1.25rem` / 20px, line-height 1.3): Modal headers, drawer titles, and top-level subcanvas titles.
- **Title** (SemiBold 600, `0.875rem` / 14px, line-height 1.4): Node header titles, input headings, and dialog labels.
- **Body** (Regular 400, `0.8125rem` / 13px–14px, line-height 1.5): Idea card memo text, descriptions, and sandbox console logs. Max line length: 65ch.
- **Label** (Medium 500, `0.6875rem` / 11px, line-height 1.2, letter-spacing 0.05em, uppercase): Node type badges (`MEMO`, `CODE`, `PREVIEW`), keyboard shortcut tags, and port indicators.

### Named Rules
**The Monospace Anchor Rule.** System metadata, port status labels, keyboard shortcut chips, node classification badges, and code editors must always render in JetBrains Mono. Human narrative and thought descriptions render in Pretendard.

## Layout

Atoll operates on an infinite, zoomable 2D spatial plane backed by a mathematical 24px Dot Matrix Grid.

- **Spatial Coordinate System**: Continuous Cartesian coordinates (x, y) with free panning and smooth scale transforms from 0.1x to 2.0x.
- **Dot Matrix Grid**: 24px base spacing, 1.2px dot radius (`rgba(82, 109, 130, 0.22)`). Nodes snap subtly to grid increments upon release.
- **Docking Proximity Threshold**: 28px (`--docking-threshold`). When two card edges come within 28px along the vertical axis, they snap together into a rigid compound stack.
- **Card Sizing Rhythm**: Standard memo cards are bounded between `min-w-[220px]` and `max-w-[340px]` with default dimensions of 260px × 140px. Media/video nodes default to 300px × 220px.
- **Spatial Hierarchy**:
  - `Root Canvas (Ocean / 0)`: The top-level infinite horizon.
  - `Subcanvas (Islands)`: Nested workspaces accessed via card double-click or portal capsules.
  - `Compound Stacks`: Rigid vertical towers of docked nodes (e.g. Memo + Code Sandbox + Output Preview).

## Elevation & Depth

Atoll rejects thick, diffuse drop shadows in favor of crisp 1px borders, subtle ambient micro-shadows, and optical layering via translucency and backdrop filters.

### Shadow Vocabulary
- **Card Flush Rest** (`box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05)`): Applied to cards at rest on the canvas.
- **Card Hover Elevation** (`box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)`): Slight lift indicating pointer engagement.
- **Active Selection Ring** (`box-shadow: 0 0 0 2px rgba(39, 55, 77, 0.2)`): Applied to selected nodes alongside a solid `#27374D` 1px border.
- **Glass HUD Floating** (`backdrop-filter: blur(12px); box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05)`): Used on `TopNavbar`, dropdown menus, and quick-action toolbars.
- **Port Touchpoints** (`box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1)`): Circular wire handles that expand on hover (`scale-125`).

### Layer Index (Z-Index Scale)
- `z-0`: Infinite canvas background
- `z-1`: 24px Dot matrix grid
- `z-10`: Connection wires (`RemovableEdge`)
- `z-20`: Inactive nodes (`CustomNode`)
- `z-30`: Selected nodes and drag proxies
- `z-[200]`: Top navigation bar & breadcrumbs
- `z-[300]`: Quick capture command bar (`QuickCaptureBar`)
- `z-[400]`: Balloon Vault drawer (`BalloonVault`)
- `z-[410]`: MiniMap navigation radar
- `z-[450]`: Mobile floating action button (`MobileFAB`)
- `z-[600]`: Landing capture full-screen overlay (`LandingCapture`)

### Named Rules
**The Flat-at-Rest Rule.** All canvas nodes rest flush against the plane. Heavy shadows only appear during active dragging or when an element elevates into a floating drawer or modal dialog.

## Shapes

The form language communicates technical precision and structural modularity:

- **Micro Corner Radius (3px / 4px)**: Applied to cards, buttons, text inputs, code editors, and badge containers. This tight radius avoids the softness of mobile consumer apps while preventing severe zero-radius harshness.
- **Pill Geometry (`rounded-full`)**: Strictly reserved for circular wire ports (14px diameter), floating round action buttons, and wire deletion badges.
- **Capsule Input Geometry (`rounded-[28px]`)**: Reserved exclusively for fast thought-capture fields (`LandingCapture` and `QuickCaptureBar`), signaling an inviting, friction-free entry point.

### Named Rules
**The Form-Follows-Physics Rule.** Movable spatial containers and logical blocks must maintain crisp 3px/4px rectangular geometry. Perfectly round circles (`rounded-full`) are reserved exclusively for connection ports and interactive touchpoints.

## Components

### Buttons
Tactile, compact interactive controls with deliberate hover feedback.
- **Shape:** Crisp rounded corners (3px / 4px radius).
- **Primary:** Deep Slate Navy (`#27374D`) background, white text, 8px 14px padding. Hover: `#526D82`.
- **Default / Secondary:** Pure White (`#FFFFFF`) background, `#27374D` text, 1px `#DDE6ED` border. Hover: `#DDE6ED`/70.
- **Ghost:** Transparent background, `#526D82` text. Hover: `#DDE6ED`/60, `#27374D` text.
- **Destructive:** Rose tint (`bg-rose-50`), rose border (`border-rose-200`), text `#e11d48`. Hover: `bg-rose-100`.

### Cards (Canvas Nodes)
The foundational structural unit of Atoll.
- **Corner Style:** Tight 3px radius (`rounded-[3px]`).
- **Background:** Pure White (`#FFFFFF`) with 14px internal padding (`p-3.5`).
- **Border:** 1px `#DDE6ED` at rest; `#9DB2BF` on hover; `#27374D` with `ring-2 ring-[#27374D]/20` when selected.
- **Header:** Node type icon + 10px uppercase mono badge, inline title with edit button, and 3-dot dropdown menu.
- **Ports:** 4 circular connection handles (Top, Right, Bottom, Left) centered on each edge, expanding on hover.

### Connection Wires
Cubic bezier wires connecting node ports.
- **Stroke:** `#526D82` stroke width 2px; selected `#27374D` stroke width 2.5px.
- **Curvature:** 0.25 cubic bezier tension.
- **Interaction:** Hovering or clicking reveals a centered 16px circular deletion button (`w-4 h-4 rounded-full bg-white border border-[#DDE6ED] hover:bg-rose-50 text-rose-600`).

### Inputs & Fields
- **Style:** Pure white background, 1px `#DDE6ED` border, 3px radius, 9px height (h-9) with 12px horizontal padding.
- **Focus:** Border shifts to `#526D82` with a subtle 1px ring (`ring-1 ring-[#526D82]/30`).
- **Placeholder:** Misty Spray (`#9DB2BF`).

### Badges & Tags
- **Style:** Compact 11px mono text with 8px horizontal padding (`px-2 py-0.5`), 3px radius.
- **Variants:** Default slate (`#DDE6ED`), Link Cyan (`#0284c7`), Code Amber (`#d97706`), Portal Purple (`#7c3aed`), Destructive Rose (`#e11d48`).

## Do's and Don'ts

### Do:
- **Do** honor the 24px dot-matrix grid alignment to ensure spatial order and clean visual hierarchy.
- **Do** enforce tight 3px and 4px corner radii on cards, inputs, and buttons to preserve engineering precision.
- **Do** limit Deep Slate Navy (`#27374D`) to ≤10% of viewport area for intentional interactive focus.
- **Do** render technical metadata, shortcuts, coordinates, and code in JetBrains Mono.
- **Do** keep hover and docking snap transitions between 150ms and 260ms for crisp, mechanical responsiveness.

### Don't:
- **Don't** introduce heavy, diffuse 20px+ drop shadows on cards at rest; keep resting surfaces flush.
- **Don't** use saturated neon or candy colors for generic decoration.
- **Don't** use large pill or 16px+ mobile radii on standard canvas blocks.
- **Don't** leave connection ports permanently visible with high contrast; keep them subdued until hover or selection.
- **Don't** violate the z-index hierarchy: Canvas (0–20) < HUD & Drawers (200–450) < Landing Capture (600).
