import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_CONFIG = Object.freeze({
  proseWrap: 'preserve',
  printWidth: 80,
  tabWidth: 2,
  embeddedLanguageFormatting: 'auto',
});

const ALLOWED_PROSE_WRAP = new Set(['preserve', 'always', 'never']);
const ALLOWED_EMBEDDED = new Set(['auto', 'off']);

export function validateConfigPatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Configuration payload must be a JSON object.' };
  }

  const values = {};

  if ('proseWrap' in input) {
    if (!ALLOWED_PROSE_WRAP.has(input.proseWrap)) {
      return {
        ok: false,
        error: 'proseWrap must be one of: preserve, always, never.',
      };
    }
    values.proseWrap = input.proseWrap;
  }

  if ('printWidth' in input) {
    const n = Number(input.printWidth);
    if (!Number.isInteger(n) || n < 40 || n > 200) {
      return {
        ok: false,
        error: 'printWidth must be an integer between 40 and 200.',
      };
    }
    values.printWidth = n;
  }

  if ('tabWidth' in input) {
    const n = Number(input.tabWidth);
    if (!Number.isInteger(n) || n < 1 || n > 8) {
      return {
        ok: false,
        error: 'tabWidth must be an integer between 1 and 8.',
      };
    }
    values.tabWidth = n;
  }

  if ('embeddedLanguageFormatting' in input) {
    if (!ALLOWED_EMBEDDED.has(input.embeddedLanguageFormatting)) {
      return {
        ok: false,
        error: 'embeddedLanguageFormatting must be "auto" or "off".',
      };
    }
    values.embeddedLanguageFormatting = input.embeddedLanguageFormatting;
  }

  return { ok: true, values };
}

export async function readPrettierConfig(configPath) {
  let raw = {};
  try {
    const content = await fs.readFile(configPath, 'utf8');
    const parsed = JSON.parse(content);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      raw = parsed;
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      throw new Error(`Failed to read ${path.basename(configPath)}: ${err.message}`);
    }
  }

  const ui = {
    proseWrap: ALLOWED_PROSE_WRAP.has(raw.proseWrap)
      ? raw.proseWrap
      : DEFAULT_CONFIG.proseWrap,
    printWidth:
      Number.isInteger(raw.printWidth) && raw.printWidth >= 40 && raw.printWidth <= 200
        ? raw.printWidth
        : DEFAULT_CONFIG.printWidth,
    tabWidth:
      Number.isInteger(raw.tabWidth) && raw.tabWidth >= 1 && raw.tabWidth <= 8
        ? raw.tabWidth
        : DEFAULT_CONFIG.tabWidth,
    embeddedLanguageFormatting: ALLOWED_EMBEDDED.has(raw.embeddedLanguageFormatting)
      ? raw.embeddedLanguageFormatting
      : DEFAULT_CONFIG.embeddedLanguageFormatting,
  };

  return { raw, ui };
}

export async function writePrettierConfig(configPath, patch) {
  const validated = validateConfigPatch(patch);
  if (!validated.ok) {
    const err = new Error(validated.error);
    err.statusCode = 400;
    throw err;
  }

  let existing = {};
  try {
    const { raw } = await readPrettierConfig(configPath);
    existing = raw;
  } catch {
    existing = {};
  }

  const merged = {
    ...DEFAULT_CONFIG,
    ...existing,
    ...validated.values,
  };

  await fs.writeFile(configPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  return readPrettierConfig(configPath);
}
