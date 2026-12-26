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

function pointInRoundedRect(x, y, rx, ry, rw, rh, radius) {
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function pointInPolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInSlantedPill(x, y, topY, botY, topLeftX, botLeftX, capCenterX) {
  if (y < topY || y > botY) return false;
  const t = (y - topY) / (botY - topY);
  const leftX = topLeftX + (botLeftX - topLeftX) * t;
  if (x < leftX) return false;
  if (x <= capCenterX) return true;
  const r = (botY - topY) / 2;
  const cy = topY + r;
  const dx = x - capCenterX;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

/* Exact 256x256 vector geometry matching assets/icon.svg */
const BOLT_POLY = [
  [78, 46],
  [116, 46],
  [94, 134],
  [120, 134],
  [66, 206],
  [64.2, 207.8],
  [63.5, 207.5],
  [64.2, 205.2],
  [76, 158],
  [50, 158],
];

const BARS = [
  { topY: 46, botY: 82, topLeftX: 130, botLeftX: 121, capCenterX: 172, color: [84, 175, 176] }, // #54AFB0
  { topY: 94, botY: 130, topLeftX: 118, botLeftX: 109, capCenterX: 194, color: [234, 91, 93] }, // #EA5B5D
  { topY: 142, botY: 178, topLeftX: 131, botLeftX: 104, capCenterX: 172, color: [190, 131, 189] }, // #BE83BD
];

const COLOR_BG = [26, 32, 44]; // #1A202C
const COLOR_BOLT = [247, 183, 60]; // #F7B73C

function sampleIcon(u, v) {
  if (!pointInRoundedRect(u, v, 8, 8, 240, 240, 54)) {
    return null;
  }
  if (pointInPolygon(u, v, BOLT_POLY)) {
    return COLOR_BOLT;
  }
  for (let i = 0; i < BARS.length; i += 1) {
    const b = BARS[i];
    if (pointInSlantedPill(u, v, b.topY, b.botY, b.topLeftX, b.botLeftX, b.capCenterX)) {
      return b.color;
    }
  }
  return COLOR_BG;
}

export function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = size <= 48 ? 8 : 4;
  const invTotal = 1 / (ss * ss);
  const scale = 256 / size;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < ss; sy += 1) {
        const v = (y + (sy + 0.5) / ss) * scale;
        for (let sx = 0; sx < ss; sx += 1) {
          const u = (x + (sx + 0.5) / ss) * scale;
          const col = sampleIcon(u, v);
          if (col !== null) {
            rAcc += col[0];
            gAcc += col[1];
            bAcc += col[2];
            aAcc += 1;
          }
        }
      }

      if (aAcc > 0) {
        const idx = (y * size + x) * 4;
        rgba[idx] = Math.round(rAcc / aAcc);
        rgba[idx + 1] = Math.round(gAcc / aAcc);
        rgba[idx + 2] = Math.round(bAcc / aAcc);
        rgba[idx + 3] = Math.round(aAcc * invTotal * 255);
      }
    }
  }

  return rgba;
}

export function buildIco(sizes) {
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

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  createDesktopShortcut().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
