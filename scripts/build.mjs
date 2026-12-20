import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const VENDOR = path.join(DIST, 'vendor');
const FONTS = path.join(VENDOR, 'fonts');

async function copyFileEnsure(src, dest) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(src, dest);
}

async function copyDir(srcDir, destDir) {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function build() {
  const started = performance.now();
  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(VENDOR, { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(SRC, 'main.js')],
    bundle: true,
    format: 'esm',
    target: ['es2022'],
    minify: true,
    sourcemap: false,
    outfile: path.join(DIST, 'app.js'),
  });

  await Promise.all([
    copyFileEnsure(path.join(SRC, 'index.html'), path.join(DIST, 'index.html')),
    copyFileEnsure(path.join(SRC, 'styles.css'), path.join(DIST, 'styles.css')),
    copyFileEnsure(path.join(ROOT, 'assets', 'icon.svg'), path.join(DIST, 'icon.svg')),
    copyFileEnsure(
      path.join(ROOT, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'),
      path.join(VENDOR, 'mermaid.min.js')
    ),
    copyFileEnsure(
      path.join(ROOT, 'node_modules', 'katex', 'dist', 'katex.min.css'),
      path.join(VENDOR, 'katex.min.css')
    ),
    copyDir(path.join(ROOT, 'node_modules', 'katex', 'dist', 'fonts'), FONTS),
  ]);

  const elapsed = Math.round(performance.now() - started);
  console.log(`Built Pretty Quick into dist/ in ${elapsed} ms`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
