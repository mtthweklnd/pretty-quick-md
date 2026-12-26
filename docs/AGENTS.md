# `docs/` Agent Conventions

Rules for creating and updating Markdown specs and plans under `docs/`.

## Plan Files (`docs/plans/`)

- **Filename format:** `<version>-<feature-slug>.md` (e.g., `0.1-side-panel-shell.md`, `0.2-structure-check-headings.md`).
  - `<version>`: lowercase numeric slice prefix (`major.minor`, incrementing in build order: `0.1`, `0.2`, `0.3`, …).
  - `<feature-slug>`: lowercase kebab-case describing one vertical slice or feature.
- **One slice per file.** Link back to the source spec at the top with its build step and dependencies (e.g., `Source spec: [structure-features-spec.md](../structure-features-spec.md) · Build step: 1 of 6`).

## Required Section Headers

Use these exact `##` headings in order in every plan file:

1. `## Scope` — in-scope and out-of-scope bullets for this slice.
2. `## Requirements` — numbered, concrete, verifiable requirements.
3. `## NFR` *(optional)* — non-functional constraints (performance, security, accessibility, testability, preservation).
4. `## Verification (Testing)` — automated `node --test` cases (`npm test`), build checks (`npm run build`), and targeted manual checks.

## General Doc Hygiene

- Reference repository files by exact path (e.g., `src/editor.js`, `server/index.js`).
- Keep `docs/roadmap.md` aligned when shipping opt-in network/AI capabilities (see `0.6-ai-restructure.md`).
- Prefer editing the authoritative spec or plan directly rather than duplicating requirements across files.
