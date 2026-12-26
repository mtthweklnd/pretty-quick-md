# Quick Formatter (`pretty-quick`) Roadmap

## Vision & Value

**Quick Formatter** (`pretty-quick`) is a fast, offline-first desktop Markdown scratchpad built for zero-friction formatting and previewing. You open it, paste raw Markdown, format it immediately with Prettier, and copy clean output back out—without leaving your keyboard or sending private notes to external services.

### Core Initiative: Integrated Mermaid Diagram Support via Keyboard Shortcut

Diagrams are a staple of technical Markdown, but authoring, previewing, and sharing Mermaid visuals usually breaks flow—requiring external web editors, manual fenced-block boilerplate, or squinting at low-contrast diagrams.

Our goal is to make **integrated Mermaid diagram support and rendering accessible via a single keyboard shortcut** (e.g., `Ctrl+Shift+M`, aligned with the existing `Ctrl+Shift+F/C/K` shortcuts):

- **Stay in keyboard flow:** Trigger Mermaid diagram insertion, validation, or focused visual inspection directly from the editor without reaching for the mouse or opening a browser tab.
- **Keep startup instant:** Preserve Pretty Quick's blank-and-ready launch speed by loading the Mermaid rendering engine on demand rather than blocking every session on a 3.49 MB synchronous vendor script.
- **Accessible & readable by default:** Pair high-contrast Light/Dark diagram themes (WCAG AA) with `accTitle` / `accDescr` templates, keyboard-accessible source toggles, and zoom/fit controls for wide diagrams.
- **100% local & free:** Render and export diagrams (SVG / PNG) completely offline using the MIT-licensed `mermaid` JavaScript API with zero recurring API costs or data exfiltration.

---

## Phased Plan

### Phase 1 — Fast, On-Demand Rendering Engine
- Remove the eager blocking `<script src="/vendor/mermaid.min.js">` load from `src/index.html` and lazy-load Mermaid only when a document contains a ```` ```mermaid ```` block.
- Decide between keeping `mermaid@11.x` (lazy-loaded UMD) or upgrading to `mermaid@13.0.0` (native ESM with `esbuild` per-diagram code-splitting, structured line/column parse errors, and ASCII output).
- Sanitize rendered SVG output with `DOMPurify` as defense-in-depth alongside `securityLevel: 'strict'`.

### Phase 2 — Keyboard Shortcut Workflow (`Ctrl+Shift+M`)
- Wire a dedicated keyboard shortcut in CodeMirror (`src/editor.js`) and global listeners (`src/main.js`) consistent with existing shortcuts (`Ctrl+Shift+F`, `Ctrl+Shift+C`, `Ctrl+Shift+K`, `Ctrl+\`).
- Support quick diagram insertion (e.g., fenced ```` ```mermaid ```` block or lightweight template picker for Flowchart, Sequence, ER, and State diagrams pre-seeded with `accTitle` / `accDescr`) and ensure the preview pane opens/scrolls cleanly to the rendered visual.
- Surface structured `mermaid.parse()` syntax diagnostics with line/column pointers alongside the existing error banner pattern.

### Phase 3 — Accessibility & Theme Polish
- Replace Mermaid's built-in `'default'` / `'dark'` themes with `theme: 'base'` and explicit `themeVariables` mapped to Pretty Quick's CSS variables (`src/styles.css`) to meet WCAG AA contrast (>= 4.5:1 text, >= 3:1 strokes).
- Wrap rendered diagrams in `<figure>` landmarks with synthesized fallback `aria-label`s when authors omit `accTitle`, plus a keyboard-accessible **View Source** disclosure.

### Phase 4 — Diagram Export & Inspection Utilities
- Add a lightweight hover/focus toolbar on each rendered diagram for **Copy SVG**, **Copy PNG** (local Canvas rasterization), and **Expand / Fit Width** modal viewing.
- Evaluate whether optional cloud AI features (Mermaid Chart's `api.mermaid.ai` for natural-language generation or syntax repair) are worth supporting behind an opt-in user API key.

---

## Investigation & Implementation Reference

All technical research, codebase review findings, pricing/licensing comparisons, accessibility analysis, open design questions, and reference links are maintained in:

- **[Mermaid API Investigation & Code Review](./mermaid-api-research.md)**
