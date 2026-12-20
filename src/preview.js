import { Marked } from 'marked';
import hljs from 'highlight.js';
import katex from 'katex';
import DOMPurify from 'dompurify';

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
        return `<div class="mermaid-block" data-mermaid="${encodeURIComponent(text)}"></div>\n`;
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

let renderSeq = 0;
let mermaidCounter = 0;

function configureMermaid(theme) {
  if (!window.mermaid) return;
  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: theme === 'dark' ? 'dark' : 'default',
    fontFamily: 'Segoe UI, system-ui, sans-serif',
  });
}

export async function renderMarkdownPreview({
  markdown,
  contentEl,
  emptyEl,
  theme,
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
  if (mermaidNodes.length === 0 || !window.mermaid) {
    return;
  }

  configureMermaid(theme);

  for (const node of mermaidNodes) {
    if (currentSeq !== renderSeq) return;
    const encoded = node.getAttribute('data-mermaid') || '';
    const source = decodeURIComponent(encoded);
    const id = `pq-mermaid-${++mermaidCounter}`;

    try {
      const { svg } = await window.mermaid.render(id, source);
      if (currentSeq !== renderSeq) return;
      node.innerHTML = svg;
    } catch (err) {
      // Mermaid may inject an orphan error node on failure; remove it cleanly.
      const stray = document.getElementById(`d${id}`);
      if (stray) stray.remove();

      if (currentSeq !== renderSeq) return;
      const errMsg = escapeHtml(err?.message || 'Invalid Mermaid diagram syntax');
      node.innerHTML = `<div class="mermaid-error"><strong>Mermaid syntax error:</strong> ${errMsg}<pre><code>${escapeHtml(source)}</code></pre></div>`;
    }
  }
}
