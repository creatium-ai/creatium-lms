import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { CertificateDetails } from '@open-lms/contracts';
import { create } from 'fontkit';
import decompress from 'woff2-encoder/decompress';

const local = createRequire(import.meta.url);
const units = new Intl.Segmenter('und', { granularity: 'grapheme' });
type Weight = 400 | 500;
type Index = Map<number, string>;
type Coverage = { text: Index; emoji: Index };
const weights = new Map<Weight, Coverage>();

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

function readSheet(index: Index, sheet: string) {
  const src = local.resolve(sheet);
  const css = readFileSync(src, 'utf8');
  for (const [, rule] of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
    indexSubset(index, dirname(src), rule);
  }
}

function indexFor(weight: Weight): Coverage {
  const known = weights.get(weight);
  if (known) {
    return known;
  }
  const index: Coverage = { text: new Map(), emoji: new Map() };
  const sheets = [
    `@fontsource/inter/${weight}.css`,
    `@fontsource/noto-sans-devanagari/${weight}.css`,
    `@fontsource/noto-sans-arabic/${weight}.css`,
    `@fontsource/noto-sans-hebrew/${weight}.css`,
    `@fontsource/noto-sans-thai/${weight}.css`,
    `@fontsource/noto-sans-bengali/${weight}.css`,
    `@fontsource/noto-sans-tamil/${weight}.css`,
    '@fontsource-variable/noto-sans-sc/wght.css',
    '@fontsource-variable/noto-sans-kr/wght.css',
  ];
  for (const sheet of sheets) {
    readSheet(index.text, sheet);
  }
  // Keep emoji separate so keycaps can use Noto without changing ordinary digits.
  readSheet(index.emoji, `@fontsource/noto-emoji/${weight}.css`);
  weights.set(weight, index);
  return index;
}

export interface Run {
  file: string;
  text: string;
}

function fileFor(segment: string, weight: Weight): string {
  const files = indexFor(weight);
  const point = segment.codePointAt(0) ?? -1;
  const symbol = files.emoji.get(point);
  const pictorial = /\p{Emoji_Presentation}|\uFE0F|\u20E3/u.test(segment);
  const file = (pictorial && symbol) || files.text.get(point) || symbol;
  if (!file) {
    throw new Error('No local certificate font covers this character.');
  }
  return file;
}

/** Use a normal text space between pictographs and Korean words, not a full glyph cell. */
function needsTextSpace(file: string, gap: string): boolean {
  return Boolean(gap) && /noto-(?:emoji|sans-kr)-/.test(file);
}

/** Keep shaped words intact. A gap between scripts must stay between them in either order. */
export function runs(text: string, weight: Weight): Run[] {
  const result: Run[] = [];
  let gap = '';
  for (const { segment } of units.segment(text)) {
    if (!segment.trim()) {
      gap += segment;
      continue;
    }
    const previous = result.at(-1);
    const file = fileFor(segment, weight);
    if (previous?.file === file && !needsTextSpace(file, gap)) {
      previous.text += gap + segment;
    } else {
      if (gap) {
        result.push({ file: fileFor(' ', weight), text: gap });
      }
      result.push({ file, text: segment });
    }
    gap = '';
  }
  if (gap) {
    result.push({ file: fileFor(' ', weight), text: gap });
  }
  return /^\P{L}*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) ? result.reverse() : result;
}

export function clusters(text: string) {
  return Array.from(units.segment(text), (unit) => unit.segment);
}

/**
 * What PDFKit draws with. It needs the original TrueType tables to embed composite glyphs reliably.
 * A file that holds every weight would be drawn in its thinnest. PDFKit also takes an open font,
 * which its types do not say, and that one can have its weight set.
 */
function inWeight(bytes: Buffer, weight: Weight): Buffer {
  const font = create(bytes);
  return 'variationAxes' in font && 'wght' in font.variationAxes
    ? (font.getVariation({ wght: weight }) as unknown as Buffer)
    : bytes;
}

export async function localFonts(award: CertificateDetails) {
  const subset = new Map<string, Weight>();
  const labels = [award.company, award.course, award.recipient, 'Certificate of completion'];
  for (const label of labels) {
    for (const run of runs(label, 500)) {
      subset.set(run.file, 500);
    }
  }
  for (const run of runs('completed the course', 400)) {
    subset.set(run.file, 400);
  }
  const fonts = new Map<string, Buffer>();
  for (const [file, weight] of subset) {
    const bytes = Buffer.from(await decompress(readFileSync(file)));
    fonts.set(file, inWeight(bytes, weight));
  }
  return fonts;
}
