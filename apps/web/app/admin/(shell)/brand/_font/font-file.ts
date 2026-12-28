const MB = 1024 * 1024;
const MAX_BYTES = 2 * MB;
const MAX_EXPANDED = 16 * MB;
const MAX_TABLES = 128;
const MAGIC = { ttf: 0x00010000, otf: 0x4f54544f, woff: 0x774f4646, woff2: 0x774f4632 };
type Format = keyof typeof MAGIC;

export const ACCEPT = '.woff2,.woff,.ttf,.otf';
const INVALID = 'Choose a valid WOFF2, WOFF, TTF or OTF font.';

export class FontProblem extends Error {}

function formatOf(name: string): Format | undefined {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (!name.includes('.')) {
    return undefined;
  }
  return Object.keys(MAGIC).find((key): key is Format => key === ext);
}

/** An SFNT or WOFF directory must fit in the file, as must each table it names. */
function tablesFit(data: DataView, count: number, woff: boolean): boolean {
  const start = woff ? 44 : 12;
  const stride = woff ? 20 : 16;
  const end = start + count * stride;
  if (end > data.byteLength) {
    return false;
  }
  for (let i = start; i < end; i += stride) {
    const offset = data.getUint32(i + (woff ? 4 : 8));
    const length = data.getUint32(i + (woff ? 8 : 12));
    if (offset < end || offset + length > data.byteLength) {
      return false;
    }
  }
  return true;
}

/** Bound the input before the browser validates and decodes the font in FontFace. */
export function matchesHeader(bytes: ArrayBufferLike, format: Format): boolean {
  const data = new DataView(bytes);
  if (data.byteLength < 14 || data.getUint32(0) !== MAGIC[format]) {
    return false;
  }
  const compressed = format === 'woff' || format === 'woff2';
  const count = data.getUint16(compressed ? 12 : 4);
  if (!count || count > MAX_TABLES) {
    return false;
  }
  if (!compressed) {
    return tablesFit(data, count, false);
  }
  return webTablesFit(data, count, format);
}

function webTablesFit(data: DataView, count: number, format: Format): boolean {
  if (data.byteLength < 44 || data.getUint32(8) !== data.byteLength) {
    return false;
  }
  const expanded = data.getUint32(16);
  if (expanded < 12 + 16 * count || expanded > MAX_EXPANDED) {
    return false;
  }
  if (format === 'woff') {
    return tablesFit(data, count, true);
  }
  // WOFF2 uses a variable-length directory. Each entry needs at least a flag and length.
  const payload = data.getUint32(20);
  return payload > 0 && 48 + 2 * count + payload <= data.byteLength;
}

export async function readFont(file: File): Promise<ArrayBuffer> {
  if (file.size > MAX_BYTES) {
    throw new FontProblem('Choose a font of 2 MB or less.');
  }
  const format = formatOf(file.name);
  if (!format) {
    throw new FontProblem(INVALID);
  }
  const bytes = await file.arrayBuffer();
  if (!matchesHeader(bytes, format)) {
    throw new FontProblem(INVALID);
  }
  return bytes;
}
