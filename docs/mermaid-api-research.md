# Mermaid API Investigation & Code Review

> **Parent document:** [Quick Formatter Roadmap](./roadmap.md)

This document captures the technical research, codebase audit, accessibility analysis, open questions, and reference links gathered to guide Mermaid diagram integration and keyboard-shortcut workflow enhancements in Quick Formatter (`pretty-quick`).

---

## 1. Codebase Review Findings

Quick Formatter **already includes a baseline client-side Mermaid integration**, so future work should build on and refine the existing pipeline rather than starting from scratch.

### Current Implementation Map

| File | Current Behavior | Findings / Opportunities |
| :--- | :--- | :--- |
| [`package.json`](../package.json) | Declares `"mermaid": "^11.6.0"` (installed: `11.17.2`, MIT). | `mermaid@13.0.0` is now `latest` on npm with modular ESM code-splitting, DOM-free core, structured parse errors, and ASCII output. |
| [`scripts/build.mjs`](../scripts/build.mjs) | Copies `node_modules/mermaid/dist/mermaid.min.js` (**3,488.9 KB**) into `dist/vendor/mermaid.min.js`; bundles `src/main.js` with `esbuild` (`format: 'esm'`, single `outfile`). | Enabling `splitting: true` + `outdir` would unlock `esbuild` lazy chunks for Mermaid v13, or `mermaid.min.js` can be dynamically loaded on demand. |
| [`src/index.html`](../src/index.html) | Loads `<script src="/vendor/mermaid.min.js"></script>` synchronously before `/app.js`. | **Startup bottleneck:** Every blank scratchpad launch parses ~3.5 MB of Mermaid JS even when no diagrams are present. |
| [`src/preview.js`](../src/preview.js) | Custom `marked` renderer converts ```` ```mermaid ```` fences into `<div class="mermaid-block" data-mermaid="...">`; runs `DOMPurify.sanitize`; configures `window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme })`; loops `window.mermaid.render(id, source)` and assigns `node.innerHTML = svg`. | 1. Uses built-in `'default'` / `'dark'` themes (WCAG contrast gaps).<br>2. Injects SVG directly without post-render `DOMPurify` SVG pass.<br>3. No `<figure>` landmark, fallback `aria-label`, zoom/expand, or Copy SVG/PNG controls.<br>4. No `mermaid.parse()` line/column diagnostic extraction. |
| [`src/editor.js`](../src/editor.js) | Registers CodeMirror 6 keymaps: `Mod-Shift-f` (Format), `Mod-Shift-c` (Copy), `Mod-Shift-k` (Clear). | Natural insertion point for a Mermaid keyboard shortcut (e.g., `Mod-Shift-m`) using the same callback pattern (`onMermaidShortcut`). |
| [`src/main.js`](../src/main.js) | Registers matching global `keydown` shortcuts (`Ctrl+Shift+F/C/K`, `Ctrl+\` for preview toggle) and manages `#error-banner` and preview rendering (`110 ms` debounce). | Can wire the global Mermaid shortcut, auto-show the preview pane when triggered, and reuse toast/status notifications. |
| [`src/styles.css`](../src/styles.css) | Defines Light/Dark CSS custom properties and basic `.mermaid-block` / `.mermaid-error` styles (`max-width: 100%; height: auto`). | CSS tokens (`--bg`, `--bg-subtle`, `--text`, `--border`, `--accent`) can drive custom WCAG-compliant Mermaid `themeVariables`. |
| [`server/index.js`](../server/index.js) | Runs `prettier.format(body.text, { ...raw, ...ui, parser: 'markdown' })`. | Prettier has **no built-in Mermaid parser**; ```` ```mermaid ```` blocks pass through untouched even when `embeddedLanguageFormatting: 'auto'`. |

---

## 2. Mermaid API Ecosystem, Pricing & Documentation

"Mermaid API" encompasses two official offerings from the Mermaid team plus third-party stateless rendering services:

### Comparison Matrix

| Offering | License / Cost | Execution Model | Capabilities | Fit for Quick Formatter |
| :--- | :--- | :--- | :--- | :--- |
| **Mermaid.js (`mermaid` npm)** | **MIT — Free (\$0)** | Local browser & Node.js (offline) | `initialize`, `render` (SVG, plus ASCII in v13), `parse`, `run`; 30+ diagram types | **Recommended primary engine** — zero cost, offline, private, no rate limits. |
| **Mermaid REST API (`api.mermaid.ai`)** | Account-based credits: **Basic** (\$0), **Plus** (~\$10/user/mo annual), **Premium** (~\$20/user/mo annual), **Enterprise** (custom) | Cloud HTTP REST (`Authorization: Bearer <KEY>`) | `GET` reads/balance (0 credits), `/v1/validate` & storage (1 credit), `/v1/render` SVG/PNG/PDF (5 credits), `/v1/generate` & `/v1/repair` AI (25 credits) | **Optional add-on only** — only needed if adding AI diagram generation/repair or cloud PDF export. |
| **`mermaid.ink` / `kroki.io`** | Free public instances (Kroki is also self-hostable via Docker) | External HTTP GET/POST | Stateless SVG/PNG rendering (Kroki caps Mermaid at ~50k chars / 500 edges) | **Not recommended** — sends private scratchpad text over the network (GET URLs appear in access logs). |

### Mermaid.js v11 vs. v13 Highlights
- **Core API (`mermaid.initialize`, `mermaid.render`, `mermaid.parse`, `mermaid.run`):** Stable and well-documented. In v13, the legacy `mermaid.mermaidAPI` namespace is removed (Quick Formatter already calls `mermaid.initialize` and `mermaid.render` directly, so migration impact is small).
- **v13 Modularity & `esbuild`:** v13 splits all 34 diagram types into lazy-loaded dynamic chunks (`mermaid` default, `@mermaid-js/mermaid-base` / `mermaid/slim`, and `@mermaid-js/mermaid-max`), targets Node.js >= 20 / Native ESM, and runs DOM-free.
- **v13 Error & Label Changes:** `mermaid.render()` never leaves orphan error DOM nodes (eliminating the `d${id}` cleanup hack in [`src/preview.js`](../src/preview.js)) and throws structured `MermaidError` objects with `code`, `line`, and `column`. `htmlLabels` moves to an optional plugin (`@mermaid-js/mermaid-max`); `themeCSS` is replaced by CSS variables.

---

## 3. Accessibility (WCAG 2.1 / 2.2) Findings

### Built-in Support
- Mermaid automatically sets `aria-roledescription="<diagramType>"` on rendered `<svg>` elements.
- Authors can embed `accTitle: ...` and `accDescr: ...` (or multi-line `accDescr { ... }`) inside diagram definitions; Mermaid emits `<title>` and `<desc>` wired to `aria-labelledby` and `aria-describedby`.

### Identified Gaps & Mitigations
1. **Color Contrast (WCAG 1.4.3 / 1.4.11):** Built-in `'default'` and `'dark'` themes can fall below 4.5:1 text contrast and 3:1 border/connector contrast.
   - *Mitigation:* Use `theme: 'base'` with explicit Light/Dark `themeVariables` (`primaryColor`, `primaryTextColor`, `primaryBorderColor`, `lineColor`, `secondaryColor`, `tertiaryColor`) verified against Quick Formatter's palette.
2. **Missing Accessible Names (WCAG 1.1.1):** Pasted Markdown rarely includes `accTitle` / `accDescr`.
   - *Mitigation:* Wrap each diagram in `<figure class="mermaid-block">` with a fallback `aria-label` (derived from `aria-roledescription` when `<title>` is missing) and provide a keyboard-accessible **View Source** `<details>` toggle.
3. **Zoom & Text Spacing (WCAG 1.4.4 / 1.4.12):** Fixed SVG bounding boxes clip text under custom spacing, and wide diagrams squeezed by `max-width: 100%` become unreadable.
   - *Mitigation:* Add a **Zoom / Expand** modal and a **Fit Width vs. Actual Size (scroll)** toggle.
4. **Keyboard Navigation (WCAG 2.1.1):** Raw Mermaid SVGs are flat graphics without node-by-node keyboard traversal.
   - *Mitigation:* Keep all diagram toolbar controls (Source, Copy SVG, Copy PNG, Expand) keyboard-focusable with visible `:focus-visible` rings, and keep `.mermaid-error` announced cleanly.

---

## 4. Open Questions & Decisions Needed

| # | Area | Open Question | Options / Trade-offs |
| :--- | :--- | :--- | :--- |
| 1 | **Keyboard Shortcut Binding & Action** | What exact shortcut and UX should trigger Mermaid support? | **`Ctrl+Shift+M`** (matches `Ctrl+Shift+F/C/K`) opening a lightweight diagram template picker (Flowchart / Sequence / ER / State) vs. immediately inserting a fenced ```` ```mermaid ```` block (or wrapping the current selection) and auto-opening the preview pane. |
| 2 | **Mermaid Version Strategy** | Stay on `mermaid@11.17.2` with lazy script loading, or upgrade to `mermaid@13.0.0`? | **v11 lazy-load:** Minimal diff, zero breaking changes, immediate 3.49 MB startup win.<br>**v13 upgrade:** Enables `esbuild` per-diagram code-splitting, structured line/column errors, and ASCII preview, but requires switching `build.mjs` to `splitting: true` + `outdir` and verifying `htmlLabels`/diagram parity. |
| 3 | **Per-Diagram Toolbar Scope** | Which visual utilities should ship in the first pass? | **Copy SVG**, **Copy PNG** (local Canvas rasterization), **Expand / Zoom modal**, and **Show Source / ASCII** disclosure. |
| 4 | **Validation UX** | Should Mermaid syntax errors stay inline in the preview pane only, or also surface in the top error banner / status bar? | Inline `.mermaid-error` cards keep non-Mermaid editing uncluttered; adding line/column links (from `mermaid.parse()`) lets users jump straight to the typo in CodeMirror. |
| 5 | **Cloud AI Integration (`api.mermaid.ai`)** | Keep Quick Formatter strictly 100% offline, or support an opt-in Mermaid API key? | Offline-only keeps privacy guarantees simple; opt-in key could unlock `/v1/generate` (text-to-diagram) and `/v1/repair` (auto-fix syntax) later. |

---

## 5. Reference Links

### Official Mermaid Documentation
- **Mermaid.js Home & Docs:** https://mermaid.js.org/
- **JavaScript API Usage (`initialize`, `render`, `parse`, `run`):** https://mermaid.js.org/config/usage.html
- **Accessibility (`accTitle`, `accDescr`, ARIA):** https://mermaid.js.org/config/accessibility.html
- **Theming & `themeVariables`:** https://mermaid.js.org/config/theming.html
- **Configuration & `securityLevel`:** https://mermaid.js.org/config/schema-docs/config.html
- **Mermaid on npm:** https://www.npmjs.com/package/mermaid
- **Mermaid GitHub Repository (MIT):** https://github.com/mermaid-js/mermaid

### Hosted & Alternative Rendering APIs
- **Mermaid Chart & REST API Docs (`api.mermaid.ai`):** https://docs.mermaidchart.com/
- **Mermaid.ink (Stateless URL Renderer):** https://mermaid.ink/
- **Kroki (Multi-diagram Rendering API & Self-Hostable Docker):** https://kroki.io/

### Quick Formatter Source Files Referenced
- [`package.json`](../package.json) — Dependencies (`mermaid`, `marked`, `dompurify`, `esbuild`, `prettier`)
- [`scripts/build.mjs`](../scripts/build.mjs) — `esbuild` bundle & `vendor/mermaid.min.js` copy step
- [`src/index.html`](../src/index.html) — Toolbar markup, preview pane, and vendor script tag
- [`src/editor.js`](../src/editor.js) — CodeMirror 6 setup and editor keymaps
- [`src/main.js`](../src/main.js) — Global keyboard shortcuts, theme state, and preview debouncing
- [`src/preview.js`](../src/preview.js) — Marked rendering, `DOMPurify` sanitization, and Mermaid rendering loop
- [`src/styles.css`](../src/styles.css) — Light/Dark CSS custom properties and `.mermaid-block` styles
- [`server/index.js`](../server/index.js) — Local HTTP server and Prettier `/api/format` endpoint
