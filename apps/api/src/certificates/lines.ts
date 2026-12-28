import { clusters, runs, type Run } from './face.js';

export type Doc = PDFKit.PDFDocument;
export type Weight = 400 | 500;
export interface Line {
  pieces: (Run & { width: number })[];
  width: number;
  height: number;
  size: number;
}

export function measure(doc: Doc, value: string, size: number, weight: Weight): Line {
  let width = 0;
  let height = 0;
  const pieces = runs(value, weight).map((run) => {
    doc.font(run.file).fontSize(size);
    // An explicit feature list keeps the complete run together in PDFKit.
    // Its word cache otherwise lays out Arabic words in left-to-right order.
    const w = doc.widthOfString(run.text, { features: [] });
    height = Math.max(height, doc.currentLineHeight(true));
    width += w;
    return { ...run, width: w };
  });
  return { pieces, width, height, size };
}

/** Lines break between words where possible, including on unbroken long names. */
export function wrap(
  doc: Doc,
  value: string,
  size: number,
  weight: Weight,
  available: number,
): Line[] {
  const full = measure(doc, value, size, weight);
  if (full.width <= available) {
    return [full];
  }
  const lines: Line[] = [];
  const units = clusters(value);
  while (units.length) {
    let low = 1;
    let high = units.length;
    while (low < high) {
      const stop = Math.ceil((low + high) / 2);
      const next = measure(doc, units.slice(0, stop).join(''), size, weight);
      if (next.width > available) {
        high = stop - 1;
      } else {
        low = stop;
      }
    }
    const atSpace = units.slice(0, low).lastIndexOf(' ');
    const end = low < units.length && atSpace > 0 ? atSpace : low;
    const text = units.splice(0, end).join('').trim();
    if (text) {
      lines.push(measure(doc, text, size, weight));
    }
  }
  return lines;
}

export function center(doc: Doc, line: Line, y: number, color: string, x = doc.page.width / 2) {
  let start = x - line.width / 2;
  doc.fillColor(color);
  for (const part of line.pieces) {
    doc.font(part.file).fontSize(line.size);
    // Align the type boxes, even when fonts have very different ascenders.
    doc.text(part.text, start, y + line.height / 2, {
      baseline: 'middle',
      lineBreak: false,
      features: [],
    });
    start += part.width;
  }
  return y + line.height;
}
