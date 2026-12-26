import { EditorState, Transaction } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  placeholder,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  bracketMatching,
  HighlightStyle,
  syntaxHighlighting,
} from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { tags } from '@lezer/highlight';

const markdownHighlightStyle = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '700', color: 'var(--hl-heading)' },
  { tag: tags.heading1, fontSize: '1.15em', fontWeight: '700', color: 'var(--hl-heading)' },
  { tag: tags.heading2, fontSize: '1.08em', fontWeight: '700', color: 'var(--hl-heading)' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through', color: 'var(--text-muted)' },
  { tag: tags.link, color: 'var(--hl-link)', textDecoration: 'underline' },
  { tag: tags.url, color: 'var(--hl-link)' },
  { tag: tags.monospace, color: 'var(--hl-string)' },
  { tag: tags.quote, color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: tags.meta, color: 'var(--hl-meta)' },
  { tag: tags.processingInstruction, color: 'var(--hl-meta)' },
  { tag: tags.keyword, color: 'var(--hl-keyword)' },
  { tag: tags.string, color: 'var(--hl-string)' },
  { tag: tags.number, color: 'var(--hl-number)' },
  { tag: tags.comment, color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: tags.function(tags.variableName), color: 'var(--hl-function)' },
]);

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--bg)',
    color: 'var(--text)',
    fontFamily: 'var(--font-mono)',
    fontSize: '13.5px',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--font-mono)',
    lineHeight: '1.62',
    padding: '10px 0 28px',
  },
  '.cm-content': {
    caretColor: 'var(--accent)',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--accent)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--gutter-bg)',
    color: 'var(--text-faint)',
    borderRight: '1px solid var(--border)',
    paddingRight: '4px',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--active-line)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--active-line)',
    color: 'var(--text-muted)',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--selection)',
  },
  '.cm-placeholder': {
    color: 'var(--text-faint)',
    fontStyle: 'italic',
  },
});

export function createMarkdownEditor(mountEl, callbacks) {
  const {
    onChange,
    onFullPaste,
    onFormatShortcut,
    onCopyShortcut,
    onClearShortcut,
    onMermaidShortcut,
  } = callbacks;

  let pendingFullPaste = false;
  let clearPendingTimer = null;

  const customKeys = keymap.of([
    {
      key: 'Mod-Shift-f',
      preventDefault: true,
      run: () => {
        onFormatShortcut?.();
        return true;
      },
    },
    {
      key: 'Mod-Shift-c',
      preventDefault: true,
      run: () => {
        onCopyShortcut?.();
        return true;
      },
    },
    {
      key: 'Mod-Shift-k',
      preventDefault: true,
      run: () => {
        onClearShortcut?.();
        return true;
      },
    },
    {
      key: 'Mod-Shift-m',
      preventDefault: true,
      run: () => {
        onMermaidShortcut?.();
        return true;
      },
    },
  ]);

  const pasteDetector = EditorView.domEventHandlers({
    paste(_event, view) {
      const docText = view.state.doc.toString();
      const sel = view.state.selection.main;
      const isDocEmpty = docText.trim().length === 0;
      const isAllSelected =
        docText.length > 0 && sel.from === 0 && sel.to === docText.length;

      pendingFullPaste = isDocEmpty || isAllSelected;
      if (clearPendingTimer) clearTimeout(clearPendingTimer);
      clearPendingTimer = setTimeout(() => {
        pendingFullPaste = false;
      }, 250);
      return false;
    },
  });

  const updateListener = EditorView.updateListener.of((update) => {
    if (!update.docChanged) return;

    const text = update.state.doc.toString();
    onChange?.(text);

    const isPrettierTx = update.transactions.some(
      (tr) => tr.annotation(Transaction.userEvent) === 'format.prettier'
    );

    if (pendingFullPaste && !isPrettierTx) {
      pendingFullPaste = false;
      if (clearPendingTimer) {
        clearTimeout(clearPendingTimer);
        clearPendingTimer = null;
      }
      if (text.trim().length > 0) {
        onFullPaste?.(text);
      }
    }
  });

  const state = EditorState.create({
    doc: '',
    extensions: [
      editorTheme,
      lineNumbers(),
      highlightActiveLineGutter(),
      history(),
      drawSelection(),
      dropCursor(),
      bracketMatching(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      placeholder('Paste Markdown here (Ctrl+V) to format automatically...'),
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      syntaxHighlighting(markdownHighlightStyle),
      customKeys,
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      pasteDetector,
      updateListener,
    ],
  });

  const view = new EditorView({
    state,
    parent: mountEl,
  });

  return {
    view,
    getValue() {
      return view.state.doc.toString();
    },
    focus() {
      view.focus();
    },
    replaceWithFormatted(formatted) {
      const current = view.state.doc.toString();
      if (current === formatted) return false;

      const prevCursor = view.state.selection.main.head;
      const nextCursor = Math.min(prevCursor, formatted.length);
      view.dispatch({
        changes: { from: 0, to: current.length, insert: formatted },
        selection: { anchor: nextCursor },
        annotations: Transaction.userEvent.of('format.prettier'),
      });
      return true;
    },
    clear() {
      const len = view.state.doc.length;
      if (len > 0) {
        view.dispatch({
          changes: { from: 0, to: len, insert: '' },
          selection: { anchor: 0 },
        });
      }
      view.focus();
    },
    hasSelection() {
      return !view.state.selection.main.empty;
    },
    wrapSelectionInMermaid() {
      const sel = view.state.selection.main;
      const selected = view.state.doc.sliceString(sel.from, sel.to);
      const docText = view.state.doc.toString();
      const before = docText.slice(0, sel.from);
      const after = docText.slice(sel.to);
      const prefix =
        sel.from === 0 ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const suffix =
        sel.to === docText.length
          ? '\n'
          : after.startsWith('\n\n')
            ? ''
            : after.startsWith('\n')
              ? '\n'
              : '\n\n';
      const body = selected.replace(/\r?\n$/, '');
      const insert = `${prefix}\`\`\`mermaid\n${body}\n\`\`\`${suffix}`;
      const fencePos = sel.from + prefix.length;
      const anchor = fencePos + '```mermaid\n'.length + body.length;

      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert },
        selection: { anchor },
        scrollIntoView: true,
      });
      view.focus();

      return { startLine: view.state.doc.lineAt(fencePos).number };
    },
    insertMermaidTemplate(template) {
      const sel = view.state.selection.main;
      const docText = view.state.doc.toString();
      const before = docText.slice(0, sel.from);
      const after = docText.slice(sel.to);
      const prefix =
        sel.from === 0 ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const suffix =
        sel.to === docText.length
          ? '\n'
          : after.startsWith('\n\n')
            ? ''
            : after.startsWith('\n')
              ? '\n'
              : '\n\n';

      const body = template.body || '';
      const openFence = '```mermaid\n';
      const insert = `${prefix}${openFence}${body}\n\`\`\`${suffix}`;
      const fencePos = sel.from + prefix.length;
      const bodyStart = fencePos + openFence.length;

      let selection;
      if (template.selectText && body.includes(template.selectText)) {
        const idx = body.indexOf(template.selectText);
        selection = {
          anchor: bodyStart + idx,
          head: bodyStart + idx + template.selectText.length,
        };
      } else {
        selection = { anchor: bodyStart };
      }

      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert },
        selection,
        scrollIntoView: true,
      });
      view.focus();

      return { startLine: view.state.doc.lineAt(fencePos).number };
    },
    jumpToLineColumn(lineNumber, column = 1) {
      const doc = view.state.doc;
      const clampedLine = Math.max(1, Math.min(doc.lines, lineNumber));
      const line = doc.line(clampedLine);
      const colOffset = Math.max(0, Math.min(line.length, (column || 1) - 1));
      const pos = line.from + colOffset;

      view.dispatch({
        selection: { anchor: pos },
        scrollIntoView: true,
      });
      view.focus();
    },
  };
}
