import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DEFAULT_PORT = 47831;

const BROWSER_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
];

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function findBrowserExe() {
  for (const candidate of BROWSER_CANDIDATES) {
    if (candidate && (await fileExists(candidate))) {
      return candidate;
    }
  }
  return null;
}

async function checkPrettyQuickHealth(port, timeoutMs = 350) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.ok && data?.app === 'pretty-quick');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, '127.0.0.1');
  });
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : DEFAULT_PORT;
      srv.close(() => resolve(port));
    });
  });
}

async function ensureBuilt() {
  const distIndex = path.join(ROOT, 'dist', 'index.html');
  if (await fileExists(distIndex)) return;

  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'build.mjs')], {
      cwd: ROOT,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Build exited with code ${code}`));
    });
  });
}

async function waitForHealth(port, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkPrettyQuickHealth(port, 300)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 60));
  }
  return false;
}

async function launch() {
  await ensureBuilt();

  let port = DEFAULT_PORT;
  let alreadyRunning = await checkPrettyQuickHealth(port);

  if (!alreadyRunning) {
    const preferredFree = await isPortAvailable(DEFAULT_PORT);
    if (!preferredFree) {
      port = await findFreePort();
    }

    const serverProc = spawn(
      process.execPath,
      [path.join(ROOT, 'server', 'index.js'), '--port', String(port), '--auto-shutdown'],
      {
        cwd: ROOT,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }
    );
    serverProc.unref();

    const ready = await waitForHealth(port);
    if (!ready) {
      throw new Error(`Pretty Quick server failed to start on port ${port}`);
    }
  }

  const browserExe = await findBrowserExe();
  const appUrl = `http://127.0.0.1:${port}`;

  if (browserExe) {
    const profileDir = path.join(ROOT, '.runtime', 'edge-profile');
    await fs.mkdir(profileDir, { recursive: true });

    const browserProc = spawn(
      browserExe,
      [
        `--app=${appUrl}`,
        `--user-data-dir=${profileDir}`,
        '--window-size=1280,820',
        '--no-first-run',
        '--no-default-browser-check',
      ],
      {
        cwd: ROOT,
        detached: true,
        stdio: 'ignore',
      }
    );
    browserProc.unref();
  } else {
    // Fallback to system default browser if neither Edge nor Chrome is present
    const fallback = spawn('cmd.exe', ['/c', 'start', '', appUrl], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    fallback.unref();
  }
}

launch().catch((err) => {
  console.error(err);
  process.exit(1);
});
