/**
 * Parse intrinsic SVG width and height from viewBox, explicit width/height attributes,
 * or a rendered bounding box fallback.
 */
export function parseSvgDimensions(viewBox, attrWidth, attrHeight, fallback = {}) {
  const parseNumeric = (val) => {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (!trimmed || trimmed.endsWith('%')) return null;
    const n = parseFloat(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  if (typeof viewBox === 'string') {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      return {
        width: Math.ceil(parts[2]),
        height: Math.ceil(parts[3]),
      };
    }
  }

  const w = parseNumeric(attrWidth) ?? parseNumeric(fallback.width);
  const h = parseNumeric(attrHeight) ?? parseNumeric(fallback.height);
  if (w && h) {
    return {
      width: Math.ceil(w),
      height: Math.ceil(h),
    };
  }

  return { width: 800, height: 600 };
}

/**
 * Clone and serialize an inline SVG element into standalone SVG markup with
 * explicit namespace and dimensions suitable for export or Canvas rasterization.
 */
export function serializeSvgForExport(svgEl) {
  const clone = svgEl.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

  const rect = typeof svgEl.getBoundingClientRect === 'function' ? svgEl.getBoundingClientRect() : {};
  const { width, height } = parseSvgDimensions(
    svgEl.getAttribute('viewBox'),
    svgEl.getAttribute('width'),
    svgEl.getAttribute('height'),
    rect
  );

  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.style.maxWidth = 'none';

  const markup = new XMLSerializer().serializeToString(clone);
  return { markup, width, height };
}

function copyTextFallback(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  return ok;
}

export async function copySvgToClipboard(svgEl) {
  const { markup } = serializeSvgForExport(svgEl);
  try {
    await navigator.clipboard.writeText(markup);
    return { ok: true, method: 'clipboard' };
  } catch {
    const ok = copyTextFallback(markup);
    return { ok, method: 'fallback' };
  }
}

export function rasterizeSvgToPngBlob(svgEl, { scale = 2, background = '#ffffff' } = {}) {
  const { markup, width, height } = serializeSvgForExport(svgEl);
  const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D context is unavailable.');
        }
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          URL.revokeObjectURL(url);
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Failed to encode diagram PNG.'));
          }
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize SVG diagram.'));
    };
    img.src = url;
  });
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyPngToClipboard(
  svgEl,
  { scale = 2, background = '#ffffff', filename = 'mermaid-diagram.png' } = {}
) {
  const blob = await rasterizeSvgToPngBlob(svgEl, { scale, background });

  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { ok: true, method: 'clipboard' };
    } catch {
      // Fall through to file download if clipboard image write is blocked.
    }
  }

  triggerBlobDownload(blob, filename);
  return { ok: true, method: 'download' };
}
