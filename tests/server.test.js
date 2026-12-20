import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server/index.js';

async function withTestServer(opts, fn) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pretty-quick-test-'));
  const distDir = path.join(tmpDir, 'dist');
  const configPath = path.join(tmpDir, '.prettierrc');

  await fs.mkdir(distDir, { recursive: true });
  await fs.writeFile(path.join(distDir, 'index.html'), '<h1>Pretty Quick Test</h1>', 'utf8');
  await fs.writeFile(
    configPath,
    JSON.stringify(
      {
        proseWrap: 'preserve',
        printWidth: 80,
        tabWidth: 2,
        embeddedLanguageFormatting: 'auto',
        singleQuote: true,
      },
      null,
      2
    ),
    'utf8'
  );

  const app = createAppServer({
    rootDir: tmpDir,
    distDir,
    configPath,
    port: 0,
    ...opts,
  });

  const info = await app.start();
  try {
    await fn({ ...info, app, tmpDir, configPath });
  } finally {
    await app.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

test('GET /api/health and static index.html', async () => {
  await withTestServer({}, async ({ url }) => {
    const healthRes = await fetch(`${url}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.app, 'pretty-quick');

    const htmlRes = await fetch(`${url}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(await htmlRes.text(), /Pretty Quick Test/);
  });
});

test('POST /api/format formats Markdown and reports changed flag', async () => {
  await withTestServer({}, async ({ url }) => {
    const messy = '#   Hello   World\n\n*   one\n*  two\n\n|a|b|\n|-|-|\n|1|2|\n';
    const res1 = await fetch(`${url}/api/format`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: messy }),
    });
    assert.equal(res1.status, 200);
    const data1 = await res1.json();
    assert.equal(data1.changed, true);
    assert.ok(data1.durationMs >= 1);
    assert.equal(
      data1.formatted,
      '# Hello World\n\n- one\n- two\n\n| a   | b   |\n| --- | --- |\n| 1   | 2   |\n'
    );

    const res2 = await fetch(`${url}/api/format`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: data1.formatted }),
    });
    const data2 = await res2.json();
    assert.equal(data2.changed, false);
    assert.equal(data2.formatted, data1.formatted);
  });
});

test('GET/PUT /api/config persists .prettierrc, preserves extra keys, and affects formatting', async () => {
  await withTestServer({}, async ({ url, configPath }) => {
    const putRes = await fetch(`${url}/api/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proseWrap: 'always', printWidth: 40 }),
    });
    assert.equal(putRes.status, 200);
    const putData = await putRes.json();
    assert.equal(putData.config.proseWrap, 'always');
    assert.equal(putData.config.printWidth, 40);

    // Extra user-defined .prettierrc key must be preserved
    const saved = JSON.parse(await fs.readFile(configPath, 'utf8'));
    assert.equal(saved.singleQuote, true);
    assert.equal(saved.proseWrap, 'always');
    assert.equal(saved.printWidth, 40);

    const longPara =
      'This is a deliberately long paragraph that should wrap at forty columns once proseWrap is set to always.\n';
    const fmtRes = await fetch(`${url}/api/format`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: longPara }),
    });
    const fmtData = await fmtRes.json();
    const lines = fmtData.formatted.trim().split('\n');
    assert.ok(lines.length >= 3, `Expected wrapped lines, got: ${fmtData.formatted}`);

    // Invalid option rejected with 400
    const badRes = await fetch(`${url}/api/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ printWidth: 999 }),
    });
    assert.equal(badRes.status, 400);
  });
});

test('POST /api/format respects embeddedLanguageFormatting auto vs off', async () => {
  await withTestServer({}, async ({ url }) => {
    const input = '#  Code\n\n```js\nconst x={a:1,b:2}\n```\n';

    const autoRes = await fetch(`${url}/api/format`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: input }),
    });
    assert.equal(autoRes.status, 200);
    const autoBody = await autoRes.json();
    assert.match(autoBody.formatted, /const x = \{ a: 1, b: 2 \};/);

    await fetch(`${url}/api/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeddedLanguageFormatting: 'off' }),
    });

    const offRes = await fetch(`${url}/api/format`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: input }),
    });
    assert.equal(offRes.status, 200);
    const offBody = await offRes.json();
    assert.match(offBody.formatted, /# Code/);
    assert.match(offBody.formatted, /const x=\{a:1,b:2\}/);
  });
});

test('security: rejects cross-origin writes and path traversal', async () => {
  await withTestServer({}, async ({ url }) => {
    const csrfRes = await fetch(`${url}/api/format`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ text: '# hi' }),
    });
    assert.equal(csrfRes.status, 403);

    const travRes = await fetch(`${url}/..%2f.prettierrc`);
    assert.ok(travRes.status === 403 || travRes.status === 404);
  });
});

test('SSE /api/events triggers auto-shutdown after last client disconnects', async () => {
  let shutdownCalled = false;
  await withTestServer(
    {
      autoShutdown: true,
      startupGraceMs: 5000,
      disconnectGraceMs: 120,
      onShutdown: () => {
        shutdownCalled = true;
      },
    },
    async ({ url, app }) => {
      const controller = new AbortController();
      const res = await fetch(`${url}/api/events`, { signal: controller.signal });
      assert.equal(res.status, 200);

      // Read first chunk to confirm stream is active
      const reader = res.body.getReader();
      const first = await reader.read();
      assert.equal(first.done, false);
      assert.equal(app.getActiveClients(), 1);

      // Disconnect client
      controller.abort();
      await reader.cancel().catch(() => {});

      await new Promise((r) => setTimeout(r, 320));
      assert.equal(shutdownCalled, true);
    }
  );
});
