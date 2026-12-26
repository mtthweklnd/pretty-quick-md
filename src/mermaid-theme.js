const LIGHT_PALETTE = {
  background: '#ffffff',
  primaryColor: '#eef2ff',
  primaryTextColor: '#0f172a',
  primaryBorderColor: '#4f46e5',
  secondaryColor: '#f1f5f9',
  secondaryTextColor: '#0f172a',
  secondaryBorderColor: '#475569',
  tertiaryColor: '#f8fafc',
  tertiaryTextColor: '#0f172a',
  tertiaryBorderColor: '#64748b',
  lineColor: '#475569',
  textColor: '#0f172a',
  noteBkgColor: '#fef9c3',
  noteTextColor: '#1e293b',
  noteBorderColor: '#854d0e',
  labelBackground: '#ffffff',
  actorBkg: '#eef2ff',
  actorBorder: '#4f46e5',
  actorTextColor: '#0f172a',
  signalColor: '#334155',
  signalTextColor: '#0f172a',
  errorBkgColor: '#fef2f2',
  errorTextColor: '#991b1b',
};

const DARK_PALETTE = {
  background: '#0f172a',
  primaryColor: '#1e293b',
  primaryTextColor: '#f8fafc',
  primaryBorderColor: '#818cf8',
  secondaryColor: '#172338',
  secondaryTextColor: '#e2e8f0',
  secondaryBorderColor: '#94a3b8',
  tertiaryColor: '#111c33',
  tertiaryTextColor: '#e2e8f0',
  tertiaryBorderColor: '#64748b',
  lineColor: '#94a3b8',
  textColor: '#e2e8f0',
  noteBkgColor: '#3b2f13',
  noteTextColor: '#fef3c7',
  noteBorderColor: '#eab308',
  labelBackground: '#0f172a',
  actorBkg: '#1e293b',
  actorBorder: '#818cf8',
  actorTextColor: '#f8fafc',
  signalColor: '#cbd5e1',
  signalTextColor: '#e2e8f0',
  errorBkgColor: '#3b1219',
  errorTextColor: '#fecaca',
};

const CSS_VAR_MAP = {
  background: '--mermaid-bg',
  primaryColor: '--mermaid-primary-bg',
  primaryTextColor: '--mermaid-primary-text',
  primaryBorderColor: '--mermaid-primary-border',
  secondaryColor: '--mermaid-secondary-bg',
  secondaryTextColor: '--mermaid-secondary-text',
  secondaryBorderColor: '--mermaid-secondary-border',
  tertiaryColor: '--mermaid-tertiary-bg',
  tertiaryTextColor: '--mermaid-tertiary-text',
  tertiaryBorderColor: '--mermaid-tertiary-border',
  lineColor: '--mermaid-line',
  textColor: '--mermaid-text',
  noteBkgColor: '--mermaid-note-bg',
  noteTextColor: '--mermaid-note-text',
  noteBorderColor: '--mermaid-note-border',
  labelBackground: '--mermaid-label-bg',
  actorBkg: '--mermaid-actor-bg',
  actorBorder: '--mermaid-actor-border',
  actorTextColor: '--mermaid-actor-text',
  signalColor: '--mermaid-signal',
  signalTextColor: '--mermaid-signal-text',
  errorBkgColor: '--mermaid-error-bg',
  errorTextColor: '--mermaid-error-text',
};

export function getMermaidPalette(theme) {
  return theme === 'dark' ? { ...DARK_PALETTE } : { ...LIGHT_PALETTE };
}

/**
 * Build Mermaid `theme: 'base'` themeVariables from Pretty Quick's active CSS
 * custom properties, falling back to WCAG AA-verified hex constants.
 */
export function buildMermaidThemeVariables(theme, readCssVar) {
  const isDark = theme === 'dark';
  const base = getMermaidPalette(theme);
  const resolved = {};

  for (const [key, fallback] of Object.entries(base)) {
    const cssVar = CSS_VAR_MAP[key];
    const fromCss = typeof readCssVar === 'function' && cssVar ? readCssVar(cssVar) : '';
    const trimmed = typeof fromCss === 'string' ? fromCss.trim() : '';
    resolved[key] = /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
  }

  return {
    darkMode: isDark,
    fontFamily: 'Segoe UI, system-ui, sans-serif',
    fontSize: '14px',
    ...resolved,
    mainBkg: resolved.primaryColor,
    nodeBorder: resolved.primaryBorderColor,
    clusterBkg: resolved.tertiaryColor,
    clusterBorder: resolved.tertiaryBorderColor,
    defaultLinkColor: resolved.lineColor,
    titleColor: resolved.textColor,
    edgeLabelBackground: resolved.labelBackground,
    attributeBackgroundColorOdd: resolved.tertiaryColor,
    attributeBackgroundColorEven: resolved.secondaryColor,
    labelColor: resolved.primaryTextColor,
    loopTextColor: resolved.textColor,
  };
}

function relativeLuminance(hex) {
  const raw = String(hex).trim().replace(/^#/, '');
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Compute WCAG 2.1 contrast ratio between two hex colors.
 */
export function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

const ROLE_LABELS = {
  'flowchart-v2': 'Flowchart',
  flowchart: 'Flowchart',
  graph: 'Flowchart',
  sequence: 'Sequence diagram',
  sequenceDiagram: 'Sequence diagram',
  er: 'ER diagram',
  erDiagram: 'ER diagram',
  state: 'State diagram',
  'stateDiagram-v2': 'State diagram',
  stateDiagram: 'State diagram',
  class: 'Class diagram',
  classDiagram: 'Class diagram',
  gantt: 'Gantt chart',
  pie: 'Pie chart',
  mindmap: 'Mindmap',
  gitGraph: 'Git graph',
  journey: 'User journey diagram',
  timeline: 'Timeline',
};

/**
 * Extract an author-supplied `accTitle: ...` line from Mermaid source if present.
 */
export function extractAccTitle(source) {
  const match = /^\s*accTitle\s*:\s*(.+?)\s*$/m.exec(String(source || ''));
  return match ? match[1].trim() : '';
}

/**
 * Build a human-readable accessible label for a Mermaid <figure> landmark.
 */
export function buildDiagramAriaLabel(source, roleDescription = '') {
  const accTitle = extractAccTitle(source);
  if (accTitle) {
    return accTitle;
  }

  const normalizedRole = String(roleDescription || '').trim();
  if (normalizedRole && ROLE_LABELS[normalizedRole]) {
    return ROLE_LABELS[normalizedRole];
  }
  if (normalizedRole) {
    const clean = normalizedRole.replace(/[-_]+/g, ' ').replace(/\bv\d+\b/gi, '').trim();
    const label = clean.charAt(0).toUpperCase() + clean.slice(1);
    return /diagram|chart|graph|map|timeline/i.test(label) ? label : `${label} diagram`;
  }

  const firstMeaningful = String(source || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('%%') && !line.startsWith('acc'));

  if (firstMeaningful) {
    const token = firstMeaningful.split(/\s+/)[0];
    if (ROLE_LABELS[token]) {
      return ROLE_LABELS[token];
    }
  }

  return 'Mermaid diagram';
}
