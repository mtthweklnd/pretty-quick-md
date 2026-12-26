import { createMarkdownEditor } from './editor.js';
import { renderMarkdownPreview } from './preview.js';
import { MERMAID_TEMPLATES } from './mermaid-templates.js';
import { copyPngToClipboard, copySvgToClipboard } from './mermaid-export.js';
import { getMermaidPalette } from './mermaid-theme.js';

const STORAGE_KEYS = {
  theme: 'pq:theme',
  autoCopy: 'pq:autoCopy',
  previewVisible: 'pq:previewVisible',
  splitRatio: 'pq:splitRatio',
};

const els = {
  workspace: document.getElementById('workspace'),
  editorMount: document.getElementById('editor-mount'),
  splitResizer: document.getElementById('split-resizer'),
  previewPane: document.getElementById('preview-pane'),
  previewEmpty: document.getElementById('preview-empty'),
  previewContent: document.getElementById('preview-content'),
  btnFormat: document.getElementById('btn-format'),
  btnCopy: document.getElementById('btn-copy'),
  btnCopyLabel: document.getElementById('btn-copy-label'),
  btnClear: document.getElementById('btn-clear'),
  btnMermaid: document.getElementById('btn-mermaid'),
  mermaidPopover: document.getElementById('mermaid-popover'),
  mermaidTemplateList: document.getElementById('mermaid-template-list'),
  toggleAutoCopy: document.getElementById('toggle-auto-copy'),
  btnPreview: document.getElementById('btn-preview'),
  btnSettings: document.getElementById('btn-settings'),
  settingsPopover: document.getElementById('settings-popover'),
  settingPrintWidth: document.getElementById('setting-print-width'),
  btnTheme: document.getElementById('btn-theme'),
  errorBanner: document.getElementById('error-banner'),
  errorBannerText: document.getElementById('error-banner-text'),
  errorBannerClose: document.getElementById('error-banner-close'),
  statusStats: document.getElementById('status-stats'),
  statusMessage: document.getElementById('status-message'),
  toastContainer: document.getElementById('toast-container'),
  mermaidModal: document.getElementById('mermaid-modal'),
  mermaidModalTitle: document.getElementById('mermaid-modal-title'),
  mermaidModalBody: document.getElementById('mermaid-modal-body'),
  mermaidModalFit: document.getElementById('mermaid-modal-fit'),
  mermaidModalCopySvg: document.getElementById('mermaid-modal-copy-svg'),
  mermaidModalCopyPng: document.getElementById('mermaid-modal-copy-png'),
  mermaidModalClose: document.getElementById('mermaid-modal-close'),
};

let currentConfig = {
  proseWrap: 'preserve',
  printWidth: 80,
  tabWidth: 2,
  embeddedLanguageFormatting: 'auto',
};

let previewTimer = null;
let printWidthTimer = null;
let copyResetTimer = null;
let formatRequestSeq = 0;

function getTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme, persist = true) {
  document.documentElement.dataset.theme = theme;
  if (persist) {
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }
  schedulePreviewRender(0);
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.theme);
  if (saved === 'light' || saved === 'dark') {
    applyTheme(saved, false);
    return;
  }
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light', false);
}

function showToast(message, variant = 'default') {
  const toast = document.createElement('div');
  toast.className = `toast${variant === 'success' ? ' toast-success' : ''}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 2100);
}

function setStatus(message) {
  els.statusMessage.textContent = message;
}

function showError(message, line, column) {
  const location = line ? ` (line ${line}${column ? `, col ${column}` : ''})` : '';
  els.errorBannerText.textContent = `${message}${location}`;
  els.errorBanner.hidden = false;
}

function hideError() {
  els.errorBanner.hidden = true;
  els.errorBannerText.textContent = '';
}

function updateStats(text) {
  const chars = text.length;
  const lines = chars === 0 ? 0 : text.split(/\r?\n/).length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  els.statusStats.textContent = `${lines} ${lines === 1 ? 'line' : 'lines'} · ${words} ${
    words === 1 ? 'word' : 'words'
  } · ${chars} ${chars === 1 ? 'char' : 'chars'}`;
}

async function copyToClipboard(text) {
  if (!text) {
    showToast('Nothing to copy');
    return false;
  }

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const fallback = document.createElement('textarea');
    fallback.value = text;
    fallback.style.position = 'fixed';
    fallback.style.opacity = '0';
    document.body.appendChild(fallback);
    fallback.select();
    const ok = document.execCommand('copy');
    fallback.remove();
    return ok;
  }
}

function flashCopyButton() {
  els.btnCopyLabel.textContent = 'Copied!';
  if (copyResetTimer) clearTimeout(copyResetTimer);
  copyResetTimer = setTimeout(() => {
    els.btnCopyLabel.textContent = 'Copy';
  }, 1400);
}

let editor;

function schedulePreviewRender(delayMs = 110, { scrollToStartLine = null } = {}) {
  if (!editor) return;
  if (els.workspace.classList.contains('preview-hidden')) return;
  if (previewTimer) clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    renderMarkdownPreview({
      markdown: editor.getValue(),
      contentEl: els.previewContent,
      emptyEl: els.previewEmpty,
      theme: getTheme(),
      scrollToStartLine,
    });
  }, delayMs);
}

async function formatDocument({ source = 'manual' } = {}) {
  const text = editor.getValue();
  if (!text.trim()) {
    hideError();
    setStatus('Ready');
    if (source === 'manual') showToast('Editor is empty');
    return;
  }

  const reqSeq = ++formatRequestSeq;
  try {
    const res = await fetch('/api/format', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });

    const data = await res.json();
    if (reqSeq !== formatRequestSeq) return;

    if (!res.ok) {
      showError(data.error || 'Prettier formatting failed.', data.line, data.column);
      setStatus('Format error');
      return;
    }

    hideError();
    editor.replaceWithFormatted(data.formatted);
    updateStats(data.formatted);
    schedulePreviewRender(0);

    const autoCopy = els.toggleAutoCopy.checked;
    if (autoCopy) {
      const copied = await copyToClipboard(data.formatted);
      if (copied) {
        flashCopyButton();
        setStatus(`Formatted & copied (${data.durationMs} ms)`);
        showToast(
          source === 'paste' ? 'Auto-formatted & copied' : 'Formatted & copied',
          'success'
        );
        return;
      }
    }

    if (data.changed) {
      setStatus(`Formatted in ${data.durationMs} ms`);
      showToast(source === 'paste' ? 'Auto-formatted with Prettier' : 'Formatted', 'success');
    } else {
      setStatus(`Already formatted (${data.durationMs} ms)`);
      if (source === 'manual') {
        showToast('Already formatted');
      }
    }
  } catch (err) {
    showError(`Could not reach local Prettier server: ${err.message}`);
    setStatus('Server unreachable');
  }
}

async function handleCopy() {
  const text = editor.getValue();
  const ok = await copyToClipboard(text);
  if (ok) {
    flashCopyButton();
    setStatus('Copied to clipboard');
    showToast('Copied Markdown', 'success');
  }
}

function handleClear() {
  editor.clear();
  hideError();
  updateStats('');
  schedulePreviewRender(0);
  setStatus('Cleared');
}

/* Settings (.prettierrc) */
function renderSettingsUI(config) {
  currentConfig = { ...config };

  for (const group of els.settingsPopover.querySelectorAll('.segmented[data-setting]')) {
    const key = group.dataset.setting;
    const activeVal = String(currentConfig[key]);
    for (const btn of group.querySelectorAll('button')) {
      btn.classList.toggle('is-selected', btn.dataset.value === activeVal);
    }
  }

  els.settingPrintWidth.value = String(currentConfig.printWidth);
  for (const presetBtn of els.settingsPopover.querySelectorAll('.width-presets button')) {
    presetBtn.classList.toggle(
      'is-selected',
      Number(presetBtn.dataset.width) === Number(currentConfig.printWidth)
    );
  }
}

async function loadConfig() {
  try {
    const res = await fetch('/api/config');
    if (!res.ok) return;
    const data = await res.json();
    if (data.config) {
      renderSettingsUI(data.config);
    }
  } catch {
    // Keep defaults if offline
  }
}

async function saveConfigPatch(patch) {
  try {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Invalid Prettier option');
      renderSettingsUI(currentConfig);
      return;
    }
    renderSettingsUI(data.config);
    setStatus('Saved .prettierrc');
    if (editor.getValue().trim().length > 0) {
      await formatDocument({ source: 'settings' });
    }
  } catch {
    showToast('Failed to save .prettierrc');
  }
}

function toggleSettingsPopover(forceOpen) {
  const willOpen = forceOpen ?? els.settingsPopover.hidden;
  if (willOpen) {
    toggleMermaidPopover(false);
  }
  els.settingsPopover.hidden = !willOpen;
  els.btnSettings.setAttribute('aria-expanded', String(willOpen));
}

function getMermaidTemplateButtons() {
  return Array.from(els.mermaidTemplateList.querySelectorAll('.mermaid-template-btn'));
}

function toggleMermaidPopover(forceOpen) {
  const willOpen = forceOpen ?? els.mermaidPopover.hidden;
  if (willOpen && !els.settingsPopover.hidden) {
    els.settingsPopover.hidden = true;
    els.btnSettings.setAttribute('aria-expanded', 'false');
  }
  els.mermaidPopover.hidden = !willOpen;
  els.btnMermaid.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) {
    const firstBtn = getMermaidTemplateButtons()[0];
    firstBtn?.focus();
  }
}

function ensurePreviewVisibleAndScroll(startLine) {
  if (els.workspace.classList.contains('preview-hidden')) {
    setPreviewVisible(true);
  }
  schedulePreviewRender(0, { scrollToStartLine: startLine });
}

function insertMermaidTemplateById(template) {
  toggleMermaidPopover(false);
  const { startLine } = editor.insertMermaidTemplate(template);
  updateStats(editor.getValue());
  ensurePreviewVisibleAndScroll(startLine);
  setStatus(`Inserted ${template.label} diagram`);
}

function handleMermaidShortcut() {
  if (editor.hasSelection()) {
    toggleMermaidPopover(false);
    const { startLine } = editor.wrapSelectionInMermaid();
    updateStats(editor.getValue());
    ensurePreviewVisibleAndScroll(startLine);
    setStatus('Wrapped selection in Mermaid block');
    showToast('Wrapped in Mermaid block', 'success');
    return;
  }
  toggleMermaidPopover(true);
}

function initMermaidPopover() {
  const frag = document.createDocumentFragment();
  for (const tpl of MERMAID_TEMPLATES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mermaid-template-btn';
    btn.setAttribute('role', 'menuitem');
    btn.dataset.templateId = tpl.id;
    btn.dataset.key = tpl.key;
    btn.innerHTML = `<span class="mermaid-template-meta"><span class="mermaid-template-label">${tpl.label}</span><span class="mermaid-template-desc">${tpl.description}</span></span><kbd class="mermaid-template-key">${tpl.key}</kbd>`;
    btn.addEventListener('click', () => insertMermaidTemplateById(tpl));
    frag.appendChild(btn);
  }
  els.mermaidTemplateList.appendChild(frag);

  els.mermaidPopover.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      toggleMermaidPopover(false);
      editor.focus();
      return;
    }

    const byKey = MERMAID_TEMPLATES.find((tpl) => tpl.key === e.key);
    if (byKey) {
      e.preventDefault();
      insertMermaidTemplateById(byKey);
      return;
    }

    const buttons = getMermaidTemplateButtons();
    if (buttons.length === 0) return;
    const currentIndex = buttons.indexOf(document.activeElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (currentIndex + 1) % buttons.length;
      buttons[next].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (currentIndex - 1 + buttons.length) % buttons.length;
      buttons[prev].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      buttons[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      buttons[buttons.length - 1].focus();
    }
  });
}

let lastMermaidModalTrigger = null;

async function handleMermaidCopySvg(svgEl) {
  try {
    const result = await copySvgToClipboard(svgEl);
    if (result.ok) {
      setStatus('Copied diagram SVG');
      showToast('Copied SVG', 'success');
    } else {
      showToast('Failed to copy SVG');
    }
  } catch (err) {
    showToast(`Failed to copy SVG: ${err.message}`);
  }
}

async function handleMermaidCopyPng(svgEl) {
  try {
    const palette = getMermaidPalette(getTheme());
    const result = await copyPngToClipboard(svgEl, {
      scale: 2,
      background: palette.background,
    });
    if (result.method === 'clipboard') {
      setStatus('Copied diagram PNG');
      showToast('Copied PNG', 'success');
    } else {
      setStatus('Downloaded diagram PNG');
      showToast('Downloaded PNG', 'success');
    }
  } catch (err) {
    showToast(`Failed to export PNG: ${err.message}`);
  }
}

function openMermaidModal(svgEl, title, triggerEl) {
  lastMermaidModalTrigger = triggerEl || null;
  els.mermaidModalTitle.textContent = title || 'Mermaid diagram';
  els.mermaidModalBody.innerHTML = '';
  const cloned = svgEl.cloneNode(true);
  els.mermaidModalBody.appendChild(cloned);
  els.mermaidModalBody.classList.add('is-fit');
  els.mermaidModalFit.classList.add('is-active');
  els.mermaidModalFit.setAttribute('aria-pressed', 'true');
  els.mermaidModalFit.textContent = 'Fit width';
  els.mermaidModal.showModal();
}

function initMermaidModal() {
  if (!els.mermaidModal) return;

  els.mermaidModalClose.addEventListener('click', () => {
    els.mermaidModal.close();
  });

  els.mermaidModal.addEventListener('click', (e) => {
    if (e.target === els.mermaidModal) {
      els.mermaidModal.close();
    }
  });

  els.mermaidModal.addEventListener('close', () => {
    els.mermaidModalBody.innerHTML = '';
    if (lastMermaidModalTrigger && document.contains(lastMermaidModalTrigger)) {
      lastMermaidModalTrigger.focus();
    }
    lastMermaidModalTrigger = null;
  });

  els.mermaidModalFit.addEventListener('click', () => {
    const isFit = els.mermaidModalBody.classList.toggle('is-fit');
    els.mermaidModalFit.classList.toggle('is-active', isFit);
    els.mermaidModalFit.setAttribute('aria-pressed', String(isFit));
    els.mermaidModalFit.textContent = isFit ? 'Fit width' : 'Actual size';
  });

  els.mermaidModalCopySvg.addEventListener('click', () => {
    const svgEl = els.mermaidModalBody.querySelector('svg');
    if (svgEl) handleMermaidCopySvg(svgEl);
  });

  els.mermaidModalCopyPng.addEventListener('click', () => {
    const svgEl = els.mermaidModalBody.querySelector('svg');
    if (svgEl) handleMermaidCopyPng(svgEl);
  });
}

/* Preview visibility & split resizer */
function setPreviewVisible(visible, persist = true) {
  els.workspace.classList.toggle('preview-hidden', !visible);
  els.btnPreview.classList.toggle('is-active', visible);
  els.btnPreview.setAttribute('aria-pressed', String(visible));
  if (persist) {
    localStorage.setItem(STORAGE_KEYS.previewVisible, String(visible));
  }
  if (visible) {
    schedulePreviewRender(0);
  }
}

function setSplitRatio(pct, persist = true) {
  const clamped = Math.max(25, Math.min(75, pct));
  els.workspace.style.setProperty('--split-ratio', `${clamped}%`);
  if (persist) {
    localStorage.setItem(STORAGE_KEYS.splitRatio, String(clamped));
  }
}

function initSplitResizer() {
  const savedRatio = Number(localStorage.getItem(STORAGE_KEYS.splitRatio));
  if (Number.isFinite(savedRatio) && savedRatio >= 25 && savedRatio <= 75) {
    setSplitRatio(savedRatio, false);
  }

  let dragging = false;

  els.splitResizer.addEventListener('pointerdown', (e) => {
    dragging = true;
    els.splitResizer.classList.add('is-dragging');
    els.splitResizer.setPointerCapture(e.pointerId);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  });

  els.splitResizer.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = els.workspace.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitRatio(pct, false);
  });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    els.splitResizer.classList.remove('is-dragging');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    const current = parseFloat(els.workspace.style.getPropertyValue('--split-ratio')) || 50;
    setSplitRatio(current, true);
  };

  els.splitResizer.addEventListener('pointerup', endDrag);
  els.splitResizer.addEventListener('pointercancel', endDrag);
  els.splitResizer.addEventListener('dblclick', () => setSplitRatio(50, true));

  els.splitResizer.addEventListener('keydown', (e) => {
    const current = parseFloat(els.workspace.style.getPropertyValue('--split-ratio')) || 50;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSplitRatio(current - 4, true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSplitRatio(current + 4, true);
    }
  });
}

/* Lifecycle heartbeat SSE */
function initServerLifecycle() {
  const es = new EventSource('/api/events');
  window.addEventListener('beforeunload', () => {
    es.close();
  });
}

/* Wire everything up */
function init() {
  initServerLifecycle();
  initTheme();
  initSplitResizer();
  initMermaidPopover();
  initMermaidModal();

  const savedPreview = localStorage.getItem(STORAGE_KEYS.previewVisible);
  setPreviewVisible(savedPreview !== 'false', false);

  els.toggleAutoCopy.checked = localStorage.getItem(STORAGE_KEYS.autoCopy) === 'true';
  els.toggleAutoCopy.addEventListener('change', () => {
    localStorage.setItem(STORAGE_KEYS.autoCopy, String(els.toggleAutoCopy.checked));
    showToast(
      els.toggleAutoCopy.checked ? 'Auto-copy enabled' : 'Auto-copy disabled'
    );
  });

  editor = createMarkdownEditor(els.editorMount, {
    onChange(text) {
      updateStats(text);
      schedulePreviewRender(110);
      if (!text.trim()) {
        hideError();
        setStatus('Ready');
      }
    },
    onFullPaste() {
      formatDocument({ source: 'paste' });
    },
    onFormatShortcut() {
      formatDocument({ source: 'manual' });
    },
    onCopyShortcut() {
      handleCopy();
    },
    onClearShortcut() {
      handleClear();
    },
    onMermaidShortcut() {
      handleMermaidShortcut();
    },
  });

  els.btnFormat.addEventListener('click', () => formatDocument({ source: 'manual' }));
  els.btnCopy.addEventListener('click', handleCopy);
  els.btnClear.addEventListener('click', handleClear);
  els.btnMermaid.addEventListener('click', (e) => {
    e.stopPropagation();
    if (editor.hasSelection()) {
      handleMermaidShortcut();
    } else {
      toggleMermaidPopover();
    }
  });
  els.previewContent.addEventListener('click', (e) => {
    const jumpBtn = e.target.closest('.mermaid-error-jump');
    if (jumpBtn) {
      const line = Number(jumpBtn.dataset.line) || 1;
      const col = Number(jumpBtn.dataset.col) || 1;
      editor.jumpToLineColumn(line, col);
      setStatus(`Jumped to line ${line}, col ${col}`);
      return;
    }

    const actionBtn = e.target.closest('.mermaid-tool-btn[data-mermaid-action]');
    if (!actionBtn) return;
    const figure = actionBtn.closest('.mermaid-block');
    const svgEl = figure?.querySelector('.mermaid-canvas svg');
    if (!svgEl) return;

    const action = actionBtn.dataset.mermaidAction;
    if (action === 'copy-svg') {
      handleMermaidCopySvg(svgEl);
    } else if (action === 'copy-png') {
      handleMermaidCopyPng(svgEl);
    } else if (action === 'expand') {
      openMermaidModal(svgEl, figure.getAttribute('aria-label') || 'Mermaid diagram', actionBtn);
    }
  });
  els.btnPreview.addEventListener('click', () => {
    setPreviewVisible(els.workspace.classList.contains('preview-hidden'));
  });
  els.btnTheme.addEventListener('click', () => {
    applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
  });
  els.errorBannerClose.addEventListener('click', hideError);

  els.btnSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSettingsPopover();
  });

  document.addEventListener('click', (e) => {
    if (
      !els.settingsPopover.hidden &&
      !els.settingsPopover.contains(e.target) &&
      e.target !== els.btnSettings
    ) {
      toggleSettingsPopover(false);
    }
    if (
      !els.mermaidPopover.hidden &&
      !els.mermaidPopover.contains(e.target) &&
      !els.btnMermaid.contains(e.target)
    ) {
      toggleMermaidPopover(false);
    }
  });

  // Settings segmented controls
  for (const group of els.settingsPopover.querySelectorAll('.segmented[data-setting]')) {
    const key = group.dataset.setting;
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-value]');
      if (!btn) return;
      const rawVal = btn.dataset.value;
      const value = key === 'tabWidth' ? Number(rawVal) : rawVal;
      saveConfigPatch({ [key]: value });
    });
  }

  // Print width input & presets
  els.settingPrintWidth.addEventListener('input', () => {
    const n = Number(els.settingPrintWidth.value);
    if (!Number.isInteger(n) || n < 40 || n > 200) return;
    if (printWidthTimer) clearTimeout(printWidthTimer);
    printWidthTimer = setTimeout(() => {
      saveConfigPatch({ printWidth: n });
    }, 300);
  });

  for (const presetBtn of els.settingsPopover.querySelectorAll('.width-presets button')) {
    presetBtn.addEventListener('click', () => {
      const width = Number(presetBtn.dataset.width);
      els.settingPrintWidth.value = String(width);
      saveConfigPatch({ printWidth: width });
    });
  }

  // Global keyboard shortcuts (when focus is outside editor)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.mermaidPopover.hidden) {
        toggleMermaidPopover(false);
        editor.focus();
        return;
      }
      if (!els.settingsPopover.hidden) {
        toggleSettingsPopover(false);
        return;
      }
    }

    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === '\\') {
      e.preventDefault();
      setPreviewVisible(els.workspace.classList.contains('preview-hidden'));
      return;
    }

    if (mod && e.shiftKey) {
      const k = e.key.toLowerCase();
      if (k === 'f') {
        e.preventDefault();
        formatDocument({ source: 'manual' });
      } else if (k === 'c') {
        e.preventDefault();
        handleCopy();
      } else if (k === 'k') {
        e.preventDefault();
        handleClear();
      } else if (k === 'm') {
        e.preventDefault();
        handleMermaidShortcut();
      }
    }
  });

  loadConfig();
  updateStats('');
  editor.focus();
}

init();
