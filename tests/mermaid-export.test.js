import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSvgDimensions } from '../src/mermaid-export.js';

test('parseSvgDimensions prefers viewBox, then numeric attributes, then fallback', () => {
  assert.deepEqual(parseSvgDimensions('0 0 640.2 319.8', '100%', '100%'), {
    width: 641,
    height: 320,
  });

  assert.deepEqual(parseSvgDimensions(null, '420px', '280'), {
    width: 420,
    height: 280,
  });

  assert.deepEqual(parseSvgDimensions('', '100%', null, { width: 512.1, height: 256.4 }), {
    width: 513,
    height: 257,
  });

  assert.deepEqual(parseSvgDimensions(null, '0', null, {}), {
    width: 800,
    height: 600,
  });
});
