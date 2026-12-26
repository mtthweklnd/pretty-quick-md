import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MERMAID_TEMPLATES,
  extractMermaidErrorLocation,
  getMermaidBlockStartLines,
} from '../src/mermaid-templates.js';

test('MERMAID_TEMPLATES includes the 5 expected templates with accTitle/accDescr on non-blank', () => {
  assert.deepEqual(
    MERMAID_TEMPLATES.map((t) => [t.id, t.key]),
    [
      ['flowchart', '1'],
      ['sequence', '2'],
      ['er', '3'],
      ['state', '4'],
      ['blank', '5'],
    ]
  );

  for (const tpl of MERMAID_TEMPLATES) {
    if (tpl.id === 'blank') {
      assert.equal(tpl.body, '');
      assert.equal(tpl.selectText, '');
      continue;
    }
    assert.match(tpl.body, /\baccTitle:/);
    assert.match(tpl.body, /\baccDescr:/);
    assert.ok(tpl.selectText && tpl.body.includes(tpl.selectText));
  }
});

test('getMermaidBlockStartLines tracks exact 1-based fence lines and ignores nested fences', () => {
  const md = [
    '# Heading',
    '',
    '```js',
    'const x = 1;',
    '```mermaid',
    '```',
    '',
    '```mermaid',
    'flowchart TD',
    '  A --> B',
    '```',
    '',
    '~~~mermaid',
    'sequenceDiagram',
    '  Alice->>Bob: Hi',
    '~~~',
  ].join('\n');

  assert.deepEqual(getMermaidBlockStartLines(md), [8, 13]);
});

test('extractMermaidErrorLocation resolves hash.loc, hash.line, and regex fallbacks', () => {
  assert.deepEqual(
    extractMermaidErrorLocation({ hash: { loc: { first_line: 3, first_column: 4 } } }, 10),
    { line: 13, column: 5, blockLine: 3 }
  );

  assert.deepEqual(extractMermaidErrorLocation({ hash: { line: 2 } }, 10), {
    line: 13,
    column: 1,
    blockLine: 3,
  });

  assert.deepEqual(
    extractMermaidErrorLocation({ message: 'Parse error on line 4:\nfoo' }, 7),
    { line: 11, column: 1, blockLine: 4 }
  );

  assert.deepEqual(extractMermaidErrorLocation({ message: 'Generic error' }, 5), {
    line: 5,
    column: 1,
    blockLine: null,
  });

  assert.equal(extractMermaidErrorLocation({ message: 'Generic error' }, 0), null);
});
