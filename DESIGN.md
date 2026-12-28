# Pi Roam Browser design reference

Observed at v1.0.0, round 29. This records the existing English UI and its owners. The [visual audit](docs/ui-ux-audit.md) records subsequent changes through the release candidate.

## Context and hierarchy

The live Chromium page is the primary surface. A compact toolbar and status line share space with the conversation. Tabs and groups appear when needed. The guest owns its page colors. The host owns the surrounding chrome. Take over and Resume communicate control in words, alongside the status indicator.

## Color, typography and spacing

- The host supplies semantic tokens. The sibling theme maps its palette to those tokens in `styles/theme.css`. Do not depend on private theme variables. The pane aliases secondary text, borders, hover, information fill and small radius in `pane.module.css`.
- At host widths of 48rem and above the sibling theme specifies UI primary and secondary at 14/20, metadata at 12/16 and default code at 13/19.5 with a 16px root. The UI stack starts with Inter Variable and includes Segoe UI. Code uses the user preference followed by mono fallbacks. Narrowing one panel leaves the host breakpoint unchanged.
- Current compact rows use 2px and 4px gaps. The pane content gutter is 0.75rem. Active controls use semantic information fills. Native dialogs use the canvas, a border and a backdrop. Inspect the focus outline on both selected and unselected controls.
- Keep technical text selectable where appropriate. Preserve wrapping in diagnostics and full accessible names when truncating. Test Vietnamese diacritics, long URLs and duplicate titles separately.

## Component ownership

| Surface | Existing owner | Verification |
| --- | --- | --- |
| Toolbar, tabs and suggestions | navigation.tsx, controls.tsx and Elanor controls | Tooltip, name, key scope, hit area and focus |
| Dropdowns | Native select for existing filters, settings and split options | Check selected text and popup with keyboard and mouse |
| Library, palette and reports | Native dialog plus feature CSS modules | Initial focus, Escape, return target and height |
| Screen and split | screen.tsx and split.tsx | Coordinate mapping, viewport, layering and reference activation |
| Logs and inspector | devtools.tsx, inspector.tsx and Live CSS | Code font, overflow, paused and stale states |
| Agent feedback | agent-overlay.tsx and pane styles | Reduced motion, takeover and geometry changes |

## Review practice

Use the same fixture, theme revision, host size, panel size, scale and interaction for before and after. Retain original PNGs outside version control. Keep pointer feedback out of guest screenshots. Review disabled, pending, failure and empty states alongside success. See [baseline findings](docs/ui-ux-audit.md) before treating an existing pattern as a recommendation.
