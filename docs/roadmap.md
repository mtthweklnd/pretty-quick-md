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

### Phase 1 — Fast, On-Demand Rendering Engine *(Completed)*
- [x] Remove the eager blocking `<script src="/vendor/mermaid.min.js">` load from `src/index.html` and lazy-load Mermaid only when a document contains a ```` ```mermaid ```` block.
- [x] Keep `mermaid@11.x` as a lazy-loaded UMD bundle for minimal churn and instant startup (`dist/vendor/mermaid.min.js` is only fetched when a diagram is rendered).
- [x] Sanitize rendered SVG output with `DOMPurify` as defense-in-depth alongside `securityLevel: 'strict'`.

### Phase 2 — Keyboard Shortcut Workflow (`Ctrl+Shift+M`) *(Completed)*
- [x] Wire a dedicated keyboard shortcut in CodeMirror (`src/editor.js`) and global listeners (`src/main.js`) consistent with existing shortcuts (`Ctrl+Shift+F`, `Ctrl+Shift+C`, `Ctrl+Shift+K`, `Ctrl+\`).
- [x] Support quick diagram insertion (template picker for Flowchart, Sequence, ER, State, and Blank blocks pre-seeded with `accTitle` / `accDescr`) and ensure the preview pane opens/scrolls cleanly to the rendered visual.
- [x] Surface structured `mermaid.parse()` syntax diagnostics with line/column jump-to-editor buttons.

### Phase 3 — Accessibility & Theme Polish *(Completed)*
- [x] Replace Mermaid's built-in `'default'` / `'dark'` themes with `theme: 'base'` and explicit `themeVariables` mapped to Pretty Quick's CSS variables (`src/styles.css` + `src/mermaid-theme.js`) meeting WCAG AA contrast (>= 4.5:1 text, >= 3:1 strokes), verified by `tests/mermaid-theme.test.js`.
- [x] Wrap rendered diagrams in `<figure>` landmarks with synthesized fallback `aria-label`s when authors omit `accTitle`, plus a keyboard-accessible **View source** disclosure.

### Phase 4 — Diagram Export & Inspection Utilities *(Completed)*
- [x] Add a lightweight hover/focus toolbar on each rendered diagram for **Copy SVG**, **Copy PNG** (local 2× Canvas rasterization with download fallback), and **Expand / Fit Width** modal viewing (`src/mermaid-export.js`, `src/main.js`, `src/index.html`).
- [x] **Cloud AI evaluation (`api.mermaid.ai`):** Deferred. Pretty Quick's core value is 100% offline, zero-exfiltration Markdown editing with instant local rendering. Adding `api.mermaid.ai` would introduce network transmission of private notes, API key storage, and credit costs for `/v1/generate` and `/v1/repair` (25 credits/call). Revisit only as an explicit, opt-in BYO-key feature if requested.

---

## Investigation & Implementation Reference

All technical research, codebase review findings, pricing/licensing comparisons, accessibility analysis, open design questions, and reference links are maintained in:

- **[Mermaid API Investigation & Code Review](./mermaid-api-research.md)**
