import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiagramAriaLabel,
  buildMermaidThemeVariables,
  contrastRatio,
  extractAccTitle,
  getMermaidPalette,
} from '../src/mermaid-theme.js';

test('light and dark Mermaid palettes satisfy WCAG AA contrast ratios', () => {
  for (const mode of ['light', 'dark']) {
    const p = getMermaidPalette(mode);

    // Text contrast >= 4.5:1 (WCAG 1.4.3)
    assert.ok(
      contrastRatio(p.primaryTextColor, p.primaryColor) >= 4.5,
      `${mode}: primaryTextColor on primaryColor`
    );
    assert.ok(
      contrastRatio(p.secondaryTextColor, p.secondaryColor) >= 4.5,
      `${mode}: secondaryTextColor on secondaryColor`
    );
    assert.ok(
      contrastRatio(p.tertiaryTextColor, p.tertiaryColor) >= 4.5,
      `${mode}: tertiaryTextColor on tertiaryColor`
    );
    assert.ok(
      contrastRatio(p.textColor, p.background) >= 4.5,
      `${mode}: textColor on background`
    );
    assert.ok(
      contrastRatio(p.noteTextColor, p.noteBkgColor) >= 4.5,
      `${mode}: noteTextColor on noteBkgColor`
    );
    assert.ok(
      contrastRatio(p.actorTextColor, p.actorBkg) >= 4.5,
      `${mode}: actorTextColor on actorBkg`
    );
    assert.ok(
      contrastRatio(p.errorTextColor, p.errorBkgColor) >= 4.5,
      `${mode}: errorTextColor on errorBkgColor`
    );

    // Stroke/non-text UI contrast >= 3.0:1 (WCAG 1.4.11)
    assert.ok(
      contrastRatio(p.lineColor, p.background) >= 3.0,
      `${mode}: lineColor on background`
    );
    assert.ok(
      contrastRatio(p.primaryBorderColor, p.background) >= 3.0,
      `${mode}: primaryBorderColor on background`
    );
    assert.ok(
      contrastRatio(p.secondaryBorderColor, p.background) >= 3.0,
      `${mode}: secondaryBorderColor on background`
    );
    assert.ok(
      contrastRatio(p.tertiaryBorderColor, p.background) >= 3.0,
      `${mode}: tertiaryBorderColor on background`
    );
    assert.ok(
      contrastRatio(p.noteBorderColor, p.noteBkgColor) >= 3.0,
      `${mode}: noteBorderColor on noteBkgColor`
    );
    assert.ok(
      contrastRatio(p.signalColor, p.background) >= 3.0,
      `${mode}: signalColor on background`
    );
  }
});

test('buildMermaidThemeVariables reads valid hex CSS vars and falls back safely', () => {
  const vars = buildMermaidThemeVariables('dark', (name) => {
    if (name === '--mermaid-primary-bg') return ' #223344 ';
    if (name === '--mermaid-line') return 'not-a-color';
    return '';
  });

  assert.equal(vars.darkMode, true);
  assert.equal(vars.primaryColor, '#223344');
  assert.equal(vars.mainBkg, '#223344');
  assert.equal(vars.lineColor, '#94a3b8');
  assert.equal(vars.defaultLinkColor, '#94a3b8');
});

test('extractAccTitle and buildDiagramAriaLabel handle authored and fallback labels', () => {
  const withTitle = [
    'flowchart TD',
    '  accTitle: Checkout Pipeline',
    '  A[Cart] --> B[Pay]',
  ].join('\n');
  assert.equal(extractAccTitle(withTitle), 'Checkout Pipeline');
  assert.equal(buildDiagramAriaLabel(withTitle, 'flowchart-v2'), 'Checkout Pipeline');

  assert.equal(buildDiagramAriaLabel('flowchart TD\n  A --> B', 'flowchart-v2'), 'Flowchart');
  assert.equal(buildDiagramAriaLabel('sequenceDiagram\n  A->>B: hi', ''), 'Sequence diagram');
  assert.equal(buildDiagramAriaLabel('erDiagram\n  A ||--o{ B : has', ''), 'ER diagram');
  assert.equal(buildDiagramAriaLabel('unknown\n  x', 'c4-context'), 'C4 context diagram');
  assert.equal(buildDiagramAriaLabel('unknown', ''), 'Mermaid diagram');
});
