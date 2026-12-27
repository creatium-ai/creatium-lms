import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { CertificateDetails } from '@open-lms/contracts';
import decompress from 'woff2-encoder/decompress';

const local = createRequire(import.meta.url);
const units = new Intl.Segmenter('und', { granularity: 'grapheme' });
type Weight = 400 | 500;
type Index = Map<number, string>;
const weights = new Map<Weight, Index>();

/** Fontsource publishes the exact Unicode coverage alongside the local WOFF2 subsets. */
function indexSubset(index: Index, dir: string, rule: string) {
  const name = /url\(\.\/files\/([a-z0-9_-]+\.woff2)\)/i.exec(rule)?.[1];
  const ranges = /unicode-range:\s*([^;}]+)/i.exec(rule)?.[1];
  if (!name || !ranges) {
    return;
  }
  const file = join(dir, 'files', name);
  for (const [, from, end] of ranges.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)) {
    const last = parseInt(end ?? from, 16);
    for (let value = parseInt(from, 16); value <= last; value++) {
      if (!index.has(value)) {
        index.set(value, file);
      }
    }
  }
}

function indexFor(weight: Weight): Index {
  const known = weights.get(weight);
  if (known) {
    return known;
  }
  const index: Index = new Map();
  const sheets = [
    `@fontsource/inter/${weight}.css`,
    `@fontsource/noto-sans-devanagari/${weight}.css`,
    `@fontsource/noto-sans-arabic/${weight}.css`,
    '@fontsource-variable/noto-sans-sc/wght.css',
  ];
  for (const sheet of sheets) {
    const src = local.resolve(sheet);
    const css = readFileSync(src, 'utf8');
    for (const [, rule] of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
      indexSubset(index, dirname(src), rule);
    }
  }
  weights.set(weight, index);
  return index;
}

export interface Run {
  file: string;
  text: string;
}

/** Keep Arabic shaping and Indic clusters intact. Never reverse a string by code unit. */
export function runs(text: string, weight: Weight): Run[] {
  const files = indexFor(weight);
  const result: Run[] = [];
  for (const { segment } of units.segment(text)) {
    const previous = result.at(-1);
    const file = files.get(segment.codePointAt(0) ?? -1);
    if (!file) {
      throw new Error('No local certificate font covers this character.');
    }
    if (previous && (previous.file === file || !segment.trim())) {
      previous.text += segment;
    } else {
      result.push({ file, text: segment });
    }
  }
  return /^\P{L}*\p{Script=Arabic}/u.test(text) ? result.reverse() : result;
}

export function clusters(text: string) {
  return Array.from(units.segment(text), (unit) => unit.segment);
}

/** PDFKit needs the original TrueType tables to embed composite glyphs reliably. */
export async function localFonts(award: CertificateDetails) {
  const subset = new Set<string>();
  const labels = [award.company, award.course, award.recipient, 'Certificate of completion'];
  for (const label of labels) {
    for (const run of runs(label, 500)) {
      subset.add(run.file);
    }
  }
  for (const run of runs('completed the course', 400)) {
    subset.add(run.file);
  }
  const fonts = new Map<string, Buffer>();
  for (const file of subset) {
    fonts.set(file, Buffer.from(await decompress(readFileSync(file))));
  }
  return fonts;
}
