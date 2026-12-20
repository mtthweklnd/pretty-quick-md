import { createMarkdownEditor } from './editor.js';
import { renderMarkdownPreview } from './preview.js';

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

function schedulePreviewRender(delayMs = 110) {
  if (!editor) return;
  if (els.workspace.classList.contains('preview-hidden')) return;
  if (previewTimer) clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    renderMarkdownPreview({
      markdown: editor.getValue(),
      contentEl: els.previewContent,
      emptyEl: els.previewEmpty,
      theme: getTheme(),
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
  els.settingsPopover.hidden = !willOpen;
  els.btnSettings.setAttribute('aria-expanded', String(willOpen));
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
  });

  els.btnFormat.addEventListener('click', () => formatDocument({ source: 'manual' }));
  els.btnCopy.addEventListener('click', handleCopy);
  els.btnClear.addEventListener('click', handleClear);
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
    if (e.key === 'Escape' && !els.settingsPopover.hidden) {
      toggleSettingsPopover(false);
      return;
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
      }
    }
  });

  loadConfig();
  updateStats('');
  editor.focus();
}

init();
