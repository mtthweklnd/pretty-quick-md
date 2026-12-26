import { Marked } from 'marked';
import hljs from 'highlight.js';
import katex from 'katex';
import DOMPurify from 'dompurify';
import {
  extractMermaidErrorLocation,
  getMermaidBlockStartLines,
} from './mermaid-templates.js';
import {
  buildDiagramAriaLabel,
  buildMermaidThemeVariables,
} from './mermaid-theme.js';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderKatex(expr, displayMode) {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
    });
  } catch {
    return `<code>${escapeHtml(expr)}</code>`;
  }
}

const mathBlockExtension = {
  name: 'mathBlock',
  level: 'block',
  start(src) {
    return src.indexOf('$$');
  },
  tokenizer(src) {
    const match = /^\$\$(?:\r?\n)?([\s\S]+?)(?:\r?\n)?\$\$(?:\s*(?:\r?\n|$))/.exec(src);
    if (!match) return undefined;
    return {
      type: 'mathBlock',
      raw: match[0],
      text: match[1].trim(),
    };
  },
  renderer(token) {
    return `<div class="math-display">${renderKatex(token.text, true)}</div>\n`;
  },
};

const mathInlineExtension = {
  name: 'mathInline',
  level: 'inline',
  start(src) {
    return src.indexOf('$');
  },
  tokenizer(src) {
    // Avoid $$ display delimiters and currency patterns like "$10 and $20"
    const match = /^\$(?!\$)(?!\s)([^$\r\n]+?)(?<!\s)\$(?!\d)/.exec(src);
    if (!match) return undefined;
    return {
      type: 'mathInline',
      raw: match[0],
      text: match[1],
    };
  },
  renderer(token) {
    return renderKatex(token.text, false);
  },
};

const markedInstance = new Marked({
  gfm: true,
  breaks: false,
});

markedInstance.use({
  extensions: [mathBlockExtension, mathInlineExtension],
  renderer: {
    code({ text, lang }) {
      const normalized = (lang || '').trim().split(/\s+/)[0].toLowerCase();
      if (normalized === 'mermaid') {
        return `<figure class="mermaid-block" data-mermaid="${encodeURIComponent(text)}"></figure>\n`;
      }
      if (normalized && hljs.getLanguage(normalized)) {
        const highlighted = hljs.highlight(text, {
          language: normalized,
          ignoreIllegals: true,
        }).value;
        return `<pre><code class="hljs language-${escapeHtml(normalized)}">${highlighted}</code></pre>\n`;
      }
      return `<pre><code class="hljs">${escapeHtml(text)}</code></pre>\n`;
    },
  },
});

const PURIFY_CONFIG = {
  USE_PROFILES: { html: true, mathMl: true, svg: true },
  ADD_ATTR: ['data-mermaid', 'target', 'rel', 'aria-hidden'],
};

const MERMAID_SVG_PURIFY_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true, html: true },
  ADD_TAGS: ['foreignObject'],
  ADD_ATTR: [
    'dominant-baseline',
    'aria-roledescription',
    'aria-labelledby',
    'aria-describedby',
    'role',
  ],
  HTML_INTEGRATION_POINTS: { foreignobject: true },
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
};

let renderSeq = 0;
let mermaidCounter = 0;
let mermaidLoadPromise = null;

function loadMermaid() {
  if (window.mermaid) {
    return Promise.resolve(window.mermaid);
  }
  if (mermaidLoadPromise) {
    return mermaidLoadPromise;
  }

  mermaidLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-mermaid-vendor]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.mermaid), { once: true });
      existing.addEventListener(
        'error',
        () => {
          mermaidLoadPromise = null;
          reject(new Error('Failed to load Mermaid rendering engine.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = '/vendor/mermaid.min.js';
    script.async = true;
    script.dataset.mermaidVendor = 'true';
    script.addEventListener(
      'load',
      () => {
        if (window.mermaid) {
          resolve(window.mermaid);
        } else {
          mermaidLoadPromise = null;
          reject(new Error('Mermaid script loaded without exposing window.mermaid.'));
        }
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        mermaidLoadPromise = null;
        script.remove();
        reject(new Error('Failed to load Mermaid rendering engine.'));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });

  return mermaidLoadPromise;
}

function configureMermaid(mermaid, theme) {
  const styles = getComputedStyle(document.documentElement);
  const readCssVar = (name) => styles.getPropertyValue(name);
  const themeVariables = buildMermaidThemeVariables(theme, readCssVar);

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables,
    fontFamily: themeVariables.fontFamily,
  });
}

export async function renderMarkdownPreview({
  markdown,
  contentEl,
  emptyEl,
  theme,
  scrollToStartLine = null,
}) {
  const currentSeq = ++renderSeq;
  const trimmed = markdown.trim();

  if (!trimmed) {
    contentEl.hidden = true;
    contentEl.innerHTML = '';
    emptyEl.hidden = false;
    return;
  }

  emptyEl.hidden = true;
  contentEl.hidden = false;

  const rawHtml = markedInstance.parse(markdown);
  const safeHtml = DOMPurify.sanitize(rawHtml, PURIFY_CONFIG);
  contentEl.innerHTML = safeHtml;

  // Ensure external links open safely in a new tab/window
  for (const link of contentEl.querySelectorAll('a[href]')) {
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  }

  const mermaidNodes = Array.from(contentEl.querySelectorAll('.mermaid-block[data-mermaid]'));
  if (mermaidNodes.length === 0) {
    return;
  }

  const startLines = getMermaidBlockStartLines(markdown);
  mermaidNodes.forEach((node, idx) => {
    const line = startLines[idx];
    if (Number.isInteger(line) && line > 0) {
      node.setAttribute('data-start-line', String(line));
    }
  });

  if (scrollToStartLine) {
    const target =
      mermaidNodes.find((n) => Number(n.getAttribute('data-start-line')) === scrollToStartLine) ||
      mermaidNodes[mermaidNodes.length - 1];
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  let mermaid;
  try {
    mermaid = await loadMermaid();
  } catch (err) {
    if (currentSeq !== renderSeq) return;
    const errMsg = escapeHtml(err?.message || 'Failed to load Mermaid rendering engine.');
    for (const node of mermaidNodes) {
      const source = decodeURIComponent(node.getAttribute('data-mermaid') || '');
      node.innerHTML = `<div class="mermaid-error"><div class="mermaid-error-header"><strong>Mermaid error</strong></div><div class="mermaid-error-message">${errMsg}</div><pre><code>${escapeHtml(source)}</code></pre></div>`;
    }
    return;
  }

  if (currentSeq !== renderSeq || !mermaid) return;
  configureMermaid(mermaid, theme);

  for (const node of mermaidNodes) {
    if (currentSeq !== renderSeq) return;
    const encoded = node.getAttribute('data-mermaid') || '';
    const source = decodeURIComponent(encoded);
    const startLine = Number(node.getAttribute('data-start-line')) || 0;
    const id = `pq-mermaid-${++mermaidCounter}`;

    if (!source.trim()) {
      node.innerHTML =
        '<span class="mermaid-empty-note">Empty Mermaid block — add diagram syntax to render.</span>';
      continue;
    }

    try {
      await mermaid.parse(source);
      const { svg } = await mermaid.render(id, source);
      if (currentSeq !== renderSeq) return;
      const safeSvg = DOMPurify.sanitize(svg, MERMAID_SVG_PURIFY_CONFIG);

      node.innerHTML = `<div class="mermaid-toolbar" role="group" aria-label="Diagram actions"><button type="button" class="mermaid-tool-btn" data-mermaid-action="copy-svg" title="Copy diagram as SVG">Copy SVG</button><button type="button" class="mermaid-tool-btn" data-mermaid-action="copy-png" title="Copy diagram as PNG">Copy PNG</button><button type="button" class="mermaid-tool-btn" data-mermaid-action="expand" title="Expand diagram">Expand</button></div><div class="mermaid-canvas">${safeSvg}</div><details class="mermaid-source"><summary>View source</summary><pre><code class="language-mermaid">${escapeHtml(source)}</code></pre></details>`;

      const svgEl = node.querySelector('svg');
      const roleDesc = svgEl?.getAttribute('aria-roledescription') || '';
      const hasSvgTitle = Boolean(svgEl?.querySelector('title')?.textContent?.trim());
      if (!hasSvgTitle) {
        const fallbackLabel = buildDiagramAriaLabel(source, roleDesc);
        node.setAttribute('aria-label', fallbackLabel);
        if (svgEl && !svgEl.getAttribute('aria-label') && !svgEl.getAttribute('aria-labelledby')) {
          svgEl.setAttribute('aria-label', fallbackLabel);
          svgEl.setAttribute('role', 'img');
        }
      } else {
        node.setAttribute('aria-label', buildDiagramAriaLabel(source, roleDesc));
      }
    } catch (err) {
      // Mermaid may inject an orphan error node on failure; remove it cleanly.
      const stray = document.getElementById(`d${id}`);
      if (stray) stray.remove();

      if (currentSeq !== renderSeq) return;
      const errMsg = escapeHtml(err?.message || 'Invalid Mermaid diagram syntax');
      const loc = extractMermaidErrorLocation(err, startLine);
      const jumpBtn = loc
        ? `<button type="button" class="mermaid-error-jump" data-line="${loc.line}" data-col="${loc.column}">Jump to line ${loc.line}, col ${loc.column}</button>`
        : '';
      node.innerHTML = `<div class="mermaid-error"><div class="mermaid-error-header"><strong>Mermaid syntax error</strong>${jumpBtn}</div><div class="mermaid-error-message">${errMsg}</div><pre><code>${escapeHtml(source)}</code></pre></div>`;
    }
  }
}
