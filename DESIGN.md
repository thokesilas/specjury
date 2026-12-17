# SpecJury — Visual System

## Direction

"Modern docket": an editorial, case-file framing executed as a precise developer tool. Legal-world cues are restrained to language (case, verdict, evidence, cross-examine) and hairline docket structure; the interface reads as premium software, not a courtroom costume.

Pinned by the brief: black, white, and yellow only. No purple, no decorative gradients, no extra semantic hues.

## Palette (strict)

| Role | Hex |
| --- | --- |
| Page background | `#080808` |
| Secondary surface | `#151515` |
| Primary text | `#FFFFFF` |
| Secondary text | `#A1A1AA` |
| Accent / primary action | `#FFD400` |
| Borders | `#292929` |

Derived values are limited to alpha tints of these colors (selection, focus glow, grid hairlines, disabled states). Severity is never color-only: every badge carries a text label (and icon), using yellow fill, yellow outline, white outline, or muted outline.

## Type

- UI and display: `Inter Variable` (self-hosted via Fontsource), weights 400–800, tight display tracking (-0.03em to -0.04em).
- Code, versions, IDs, counts: `JetBrains Mono Variable` (self-hosted).
- Display scale is confident but restrained: hero ~clamp(42px, 6vw, 76px); section headings clamp(28px, 3.4vw, 44px); body 15–17px with 1.6 line-height and 65–75ch measure.
- No kicker/eyebrow labels above headings. Headings carry themselves.

## Structure and components

- 1200px max content width, 24px page gutters (16px on small phones), 8px spacing rhythm.
- Surfaces are flat `#151515` with 1px `#292929` borders and 12–16px radii; soft offset shadow only for the hero docket.
- Primary button: yellow fill, black text, radius 10px, arrow/gavel icon; hover lightens/brightens via opacity/filter, pressed shifts 1px. Secondary: transparent with border, hover yellow border/text.
- Inputs: `#080808` well inside `#151515` panels, mono text, clear focus ring (2px yellow offset 2px). Errors are icon + explicit message + yellow border highlight (never color alone).
- Badges: pill, uppercase mono 10.5–11px, letter-spacing 0.06em.
- Finding cards: bordered surface with severity badge, ID, rule id, title, where, detail, optional before/after chips, and a bordered migration callout. No thick side borders.
- Sections use horizontal rules and asymmetric columns rather than repeated identical icon-card grids.

## Motion

- 150–200ms ease-out for hovers, focus, tab/button state.
- One authored moment: hero docket settles in with a short fade/translate on first load, and the sample verdict artifact is the visual anchor.
- Respect `prefers-reduced-motion: reduce` (no transforms/pulses/spinners as sole feedback; keep text status).
- Loading states use text + spinner/skeleton pulse; disabled/loading buttons remain labeled.

## Browser surfaces

- Yellow text selection with black text, custom scrollbars in charcoal/border tones, yellow focus-visible ring, tabular numerals for counts, themed caret in inputs/textareas.
- `::placeholder` is `#A1A1AA` at full opacity for 4.5:1+ contrast on `#080808`.

## Anti-patterns

Purple/gradients, glassmorphism, giant hero metrics, three identical feature cards, emoji as icons, rounded sparkline decorations, raw HTML/unescaped spec content, dead controls, misleading sample data.
