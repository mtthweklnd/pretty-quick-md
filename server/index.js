import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import prettier from 'prettier';
import { readPrettierConfig, writePrettierConfig } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

const MAX_FORMAT_BYTES = 5 * 1024 * 1024;
const MAX_CONFIG_BYTES = 16 * 1024;

function stripAnsi(str) {
  return String(str).replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes) {
  const chunks = [];
  let total = 0;

  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('Request body is too large.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON request body.');
    err.statusCode = 400;
    throw err;
  }
}

function isAllowedOrigin(req, actualPort) {
  const origin = req.headers.origin;
  if (!origin) return true;
  return (
    origin === `http://127.0.0.1:${actualPort}` ||
    origin === `http://localhost:${actualPort}`
  );
}

export function createAppServer(options = {}) {
  const rootDir = options.rootDir ?? DEFAULT_ROOT;
  const distDir = options.distDir ?? path.join(rootDir, 'dist');
  const configPath = options.configPath ?? path.join(rootDir, '.prettierrc');
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 47831;
  const autoShutdown = Boolean(options.autoShutdown);
  const startupGraceMs = options.startupGraceMs ?? 20_000;
  const disconnectGraceMs = options.disconnectGraceMs ?? 4_000;
  const onShutdown = options.onShutdown ?? null;

  let actualPort = port;
  let activeClients = 0;
  let everConnected = false;
  let shutdownTimer = null;
  let startupTimer = null;
  const sseClients = new Set();

  function clearTimers() {
    if (shutdownTimer) {
      clearTimeout(shutdownTimer);
      shutdownTimer = null;
    }
    if (startupTimer) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }
  }

  function scheduleShutdown(delayMs) {
    if (!autoShutdown) return;
    if (shutdownTimer) clearTimeout(shutdownTimer);
    shutdownTimer = setTimeout(() => {
      if (activeClients === 0) {
        closeServer().then(() => {
          if (onShutdown) onShutdown();
        });
      }
    }, delayMs);
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${host}:${actualPort}`);
    const pathname = reqUrl.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          app: 'pretty-quick',
          pid: process.pid,
          port: actualPort,
          activeClients,
        });
      }

      if (pathname === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        res.write(': connected\n\n');

        activeClients += 1;
        everConnected = true;
        clearTimers();

        const heartbeat = setInterval(() => {
          if (!res.writableEnded) {
            res.write(': ping\n\n');
          }
        }, 25_000);

        const clientRecord = { res, heartbeat };
        sseClients.add(clientRecord);

        req.on('close', () => {
          clearInterval(heartbeat);
          if (sseClients.delete(clientRecord)) {
            activeClients = Math.max(0, activeClients - 1);
            if (autoShutdown && activeClients === 0) {
              scheduleShutdown(disconnectGraceMs);
            }
          }
        });
        return;
      }

      if (pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && !isAllowedOrigin(req, actualPort)) {
          return sendJson(res, 403, { error: 'Forbidden origin.' });
        }

        if (pathname === '/api/config' && req.method === 'GET') {
          const { ui } = await readPrettierConfig(configPath);
          return sendJson(res, 200, { config: ui });
        }

        if (pathname === '/api/config' && req.method === 'PUT') {
          const body = await readJsonBody(req, MAX_CONFIG_BYTES);
          const { ui } = await writePrettierConfig(configPath, body);
          return sendJson(res, 200, { config: ui });
        }

        if (pathname === '/api/format' && req.method === 'POST') {
          const body = await readJsonBody(req, MAX_FORMAT_BYTES);
          if (typeof body.text !== 'string') {
            return sendJson(res, 400, { error: 'Field "text" must be a string.' });
          }

          const { raw, ui } = await readPrettierConfig(configPath);
          const startedAt = performance.now();
          try {
            const formatted = await prettier.format(body.text, {
              ...raw,
              ...ui,
              parser: 'markdown',
            });
            const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
            return sendJson(res, 200, {
              formatted,
              changed: formatted !== body.text,
              durationMs,
            });
          } catch (err) {
            const message = stripAnsi(err?.message || 'Prettier failed to format input.');
            const firstLine = message.split('\n')[0];
            return sendJson(res, 422, {
              error: firstLine,
              details: message,
              line: err?.loc?.start?.line ?? null,
              column: err?.loc?.start?.column ?? null,
            });
          }
        }

        return sendJson(res, 404, { error: 'API route not found.' });
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      let relPath = decodeURIComponent(pathname);
      if (relPath === '/') relPath = '/index.html';
      const resolvedPath = path.resolve(distDir, `.${relPath}`);
      const resolvedDist = path.resolve(distDir);

      if (
        resolvedPath !== resolvedDist &&
        !resolvedPath.startsWith(`${resolvedDist}${path.sep}`)
      ) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      let fileData;
      try {
        fileData = await fs.readFile(resolvedPath);
      } catch (err) {
        if (err?.code === 'ENOENT' || err?.code === 'EISDIR') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        throw err;
      }

      const ext = path.extname(resolvedPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const isImmutableAsset = pathname.startsWith('/fonts/') || pathname.startsWith('/vendor/');

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': fileData.length,
        'Cache-Control': isImmutableAsset ? 'public, max-age=86400' : 'no-cache',
      });
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(fileData);
      }
    } catch (err) {
      const status = err?.statusCode || 500;
      if (!res.headersSent) {
        sendJson(res, status, { error: err?.message || 'Internal Server Error' });
      }
    }
  });

  async function start() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        const addr = server.address();
        actualPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve();
      });
    });

    if (autoShutdown) {
      startupTimer = setTimeout(() => {
        if (!everConnected && activeClients === 0) {
          closeServer().then(() => {
            if (onShutdown) onShutdown();
          });
        }
      }, startupGraceMs);
    }

    return { host, port: actualPort, url: `http://${host}:${actualPort}` };
  }

  async function closeServer() {
    clearTimers();
    for (const client of sseClients) {
      clearInterval(client.heartbeat);
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    activeClients = 0;

    if (!server.listening) return;
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    start,
    close: closeServer,
    getPort: () => actualPort,
    getActiveClients: () => activeClients,
  };
}

function parseArgs(argv) {
  const parsed = { port: 47831, autoShutdown: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--auto-shutdown') {
      parsed.autoShutdown = true;
    } else if (arg === '--port' && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (Number.isInteger(n) && n >= 0 && n <= 65535) {
        parsed.port = n;
      }
      i += 1;
    }
  }
  return parsed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = parseArgs(process.argv.slice(2));
  const app = createAppServer({
    port: args.port,
    autoShutdown: args.autoShutdown,
    onShutdown: () => process.exit(0),
  });

  app
    .start()
    .then(({ url }) => {
      console.log(`Pretty Quick running at ${url}`);
    })
    .catch((err) => {
      console.error(`Failed to start Pretty Quick: ${err.message}`);
      process.exit(1);
    });

  process.on('SIGINT', async () => {
    await app.close();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await app.close();
    process.exit(0);
  });
}
