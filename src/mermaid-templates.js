export const MERMAID_TEMPLATES = [
  {
    id: 'flowchart',
    key: '1',
    label: 'Flowchart',
    description: 'Process or decision flow',
    selectText: 'Diagram title',
    body: [
      'flowchart TD',
      '  accTitle: Diagram title',
      '  accDescr: Brief description of the flow',
      '  A[Start] --> B{Decision}',
      '  B -->|Yes| C[Done]',
      '  B -->|No| A',
    ].join('\n'),
  },
  {
    id: 'sequence',
    key: '2',
    label: 'Sequence',
    description: 'Interactions over time',
    selectText: 'Sequence title',
    body: [
      'sequenceDiagram',
      '  accTitle: Sequence title',
      '  accDescr: Brief description of participant interactions',
      '  actor User',
      '  participant App',
      '  User->>App: Request',
      '  App-->>User: Response',
    ].join('\n'),
  },
  {
    id: 'er',
    key: '3',
    label: 'ER Diagram',
    description: 'Entities and relationships',
    selectText: 'Entity relationship title',
    body: [
      'erDiagram',
      '  accTitle: Entity relationship title',
      '  accDescr: Brief description of the data model',
      '  USER ||--o{ NOTE : creates',
      '  USER {',
      '    string id PK',
      '    string name',
      '  }',
      '  NOTE {',
      '    string id PK',
      '    string title',
      '  }',
    ].join('\n'),
  },
  {
    id: 'state',
    key: '4',
    label: 'State Diagram',
    description: 'States and transitions',
    selectText: 'State diagram title',
    body: [
      'stateDiagram-v2',
      '  accTitle: State diagram title',
      '  accDescr: Brief description of state transitions',
      '  [*] --> Idle',
      '  Idle --> Active : start',
      '  Active --> Idle : stop',
      '  Active --> [*]',
    ].join('\n'),
  },
  {
    id: 'blank',
    key: '5',
    label: 'Blank',
    description: 'Empty fenced Mermaid block',
    selectText: '',
    body: '',
  },
];

/**
 * Return 1-based document line numbers for the opening fence of each
 * ```mermaid or ~~~mermaid code block in a Markdown string.
 */
export function getMermaidBlockStartLines(markdown) {
  const lines = String(markdown).split(/\r?\n/);
  const startLines = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!inFence) {
      const openMatch = /^\s{0,3}(`{3,}|~{3,})([^\r\n]*)$/.exec(line);
      if (openMatch) {
        fenceChar = openMatch[1][0];
        fenceLen = openMatch[1].length;
        const info = openMatch[2].trim().split(/\s+/)[0].toLowerCase();
        inFence = true;
        if (info === 'mermaid') {
          startLines.push(i + 1);
        }
      }
    } else {
      const closeRe = new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
    }
  }

  return startLines;
}

/**
 * Extract 1-based document line and column from a Mermaid parse/render error.
 * Mermaid block line 1 corresponds to `fenceStartLine + 1` in the Markdown doc.
 */
export function extractMermaidErrorLocation(err, fenceStartLine = 0) {
  const baseLine = fenceStartLine > 0 ? fenceStartLine : 0;
  let blockLine = null;
  let col = 1;

  const loc = err?.hash?.loc;
  if (loc && Number.isInteger(loc.first_line) && loc.first_line > 0) {
    blockLine = loc.first_line;
    if (Number.isInteger(loc.first_column) && loc.first_column >= 0) {
      // Mermaid's Jison loc.first_column is 0-based
      col = loc.first_column + 1;
    }
  } else if (Number.isInteger(err?.hash?.line) && err.hash.line >= 0) {
    // Jison hash.line is often 0-based when loc is absent
    blockLine = err.hash.line + 1;
  } else if (typeof err?.message === 'string') {
    const match = /Parse error on line\s+(\d+)/i.exec(err.message);
    if (match) {
      blockLine = Number(match[1]);
    }
  }

  if (blockLine === null) {
    return baseLine > 0 ? { line: baseLine, column: 1, blockLine: null } : null;
  }

  return {
    line: baseLine + blockLine,
    column: col,
    blockLine,
  };
}
