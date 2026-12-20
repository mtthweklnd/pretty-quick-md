import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

/* Minimal zero-dependency RGBA -> PNG encoder for multi-size ICO generation */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(rgba, size, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
  const idx = (y * size + x) * 4;
  const srcA = a / 255;
  const dstA = rgba[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  rgba[idx] = Math.round((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
  rgba[idx + 1] = Math.round((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
  rgba[idx + 2] = Math.round((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
  rgba[idx + 3] = Math.round(outA * 255);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = size * 0.06;
  const radius = size * 0.22;
  const minX = pad;
  const maxX = size - pad;
  const minY = pad;
  const maxY = size - pad;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cx = x + 0.5;
      const cy = y + 0.5;

      // Signed distance to rounded rectangle
      const rx = Math.max(minX + radius - cx, 0, cx - (maxX - radius));
      const ry = Math.max(minY + radius - cy, 0, cy - (maxY - radius));
      const d = Math.hypot(rx, ry) - radius;

      if (d < 0.7) {
        const cov = Math.max(0, Math.min(1, 0.7 - d));
        const t = (cx + cy) / (2 * size);
        // Indigo (#6366F1) -> Blue (#3B82F6)
        const r = Math.round(99 + (59 - 99) * t);
        const g = Math.round(102 + (130 - 102) * t);
        const b = Math.round(241 + (246 - 241) * t);
        blendPixel(rgba, size, x, y, r, g, b, Math.round(cov * 255));
      }

      // Draw crisp white "M" glyph on left-center
      const stroke = size * 0.048;
      const mLeft = size * 0.25;
      const mMid = size * 0.43;
      const mRight = size * 0.61;
      const mTop = size * 0.34;
      const mBot = size * 0.68;
      const mValley = size * 0.54;

      const dM = Math.min(
        distToSegment(cx, cy, mLeft, mBot, mLeft, mTop),
        distToSegment(cx, cy, mLeft, mTop, mMid, mValley),
        distToSegment(cx, cy, mMid, mValley, mRight, mTop),
        distToSegment(cx, cy, mRight, mTop, mRight, mBot)
      );

      if (dM < stroke + 0.7) {
        const cov = Math.max(0, Math.min(1, stroke + 0.7 - dM));
        blendPixel(rgba, size, x, y, 255, 255, 255, Math.round(cov * 255));
      }

      // Draw golden 4-point sparkle in top-right
      const sx = size * 0.75;
      const sy = size * 0.31;
      const sr = size * 0.11;
      const dx = Math.abs(cx - sx);
      const dy = Math.abs(cy - sy);
      // Astroid-like star distance
      const starVal = Math.pow(dx / sr, 0.65) + Math.pow(dy / sr, 0.65);
      if (starVal < 1.08) {
        const cov = Math.max(0, Math.min(1, (1.08 - starVal) * 5));
        blendPixel(rgba, size, x, y, 253, 224, 71, Math.round(cov * 255));
      }
    }
  }

  return rgba;
}

function buildIco(sizes) {
  const pngs = sizes.map((size) => ({
    size,
    data: encodePng(size, size, renderIconRgba(size)),
  }));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(pngs.length, 4);

  const entries = [];
  let offset = 6 + pngs.length * 16;

  for (const img of pngs) {
    const entry = Buffer.alloc(16);
    entry[0] = img.size >= 256 ? 0 : img.size;
    entry[1] = img.size >= 256 ? 0 : img.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(img.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += img.data.length;
    entries.push(entry);
  }

  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
}

async function createDesktopShortcut() {
  const iconPath = path.join(ROOT, 'assets', 'icon.ico');
  await fs.mkdir(path.dirname(iconPath), { recursive: true });
  const icoBuffer = buildIco([16, 32, 48, 256]);
  await fs.writeFile(iconPath, icoBuffer);

  const vbsPath = path.join(ROOT, 'launch.vbs');
  const psScript = `
    $desktop = [Environment]::GetFolderPath('Desktop')
    $shortcutPath = Join-Path $desktop 'Pretty Quick.lnk'
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($shortcutPath)
    $sc.TargetPath = "$env:SystemRoot\\System32\\wscript.exe"
    $sc.Arguments = '"' + '${vbsPath.replace(/'/g, "''")}' + '"'
    $sc.WorkingDirectory = '${ROOT.replace(/'/g, "''")}'
    $sc.IconLocation = '${iconPath.replace(/'/g, "''")},0'
    $sc.Description = 'Pretty Quick - Fast Prettier Markdown Formatter'
    $sc.Save()
    Write-Output $shortcutPath
  `;

  const { stdout } = await execFileAsync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    psScript,
  ]);

  console.log(`Created icon: ${iconPath}`);
  console.log(`Created Desktop shortcut: ${stdout.trim()}`);
}

createDesktopShortcut().catch((err) => {
  console.error(err);
  process.exit(1);
});
