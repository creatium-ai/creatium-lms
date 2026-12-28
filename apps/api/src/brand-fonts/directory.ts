/** Inspect fixed-width fields only. No native font parser or decompressor sees uploaded data. */
const MAX_EXPANDED = 16 * 1024 * 1024;

export class InvalidFont extends Error {}

export function requireFont(condition: boolean): void {
  if (!condition) {
    throw new InvalidFont();
  }
}

export const aligned = (size: number) => Math.ceil(size / 4) * 4;

export function flavor(bytes: Buffer, start: number): 'font/ttf' | 'font/otf' {
  const kind = bytes.readUInt32BE(start);
  requireFont(kind === 0x00010000 || kind === 0x4f54544f);
  return kind === 0x00010000 ? 'font/ttf' : 'font/otf';
}

export class Directory {
  readonly tags = new Set<string>();
  private expanded: number;

  constructor(readonly count: number) {
    requireFont(count > 0 && count <= 128);
    this.expanded = 12 + count * 16;
  }

  add(tag: string, original: number) {
    requireFont(/^[ -~]{4}$/.test(tag) && !this.tags.has(tag) && original > 0);
    this.tags.add(tag);
    this.expanded += aligned(original);
    requireFont(this.expanded <= MAX_EXPANDED);
  }

  finish(kind: string, expected?: number) {
    const required = ['head', 'hhea', 'hmtx', 'maxp', 'cmap', 'name', 'OS/2', 'post'];
    requireFont(required.every((tag) => this.tags.has(tag)));
    if (kind === 'font/ttf') {
      requireFont(this.tags.has('glyf') && this.tags.has('loca'));
    } else {
      requireFont(this.tags.has('CFF ') || this.tags.has('CFF2'));
    }
    if (expected !== undefined) {
      requireFont(expected === this.expanded);
    }
  }
}

/** Optional metadata and private blocks are opaque. They must be separate, bounded and last. */
export function checkTail(bytes: Buffer, begin: number, end: number) {
  const metadata = bytes.readUInt32BE(begin);
  const size = bytes.readUInt32BE(begin + 4);
  const expanded = bytes.readUInt32BE(begin + 8);
  const extra = bytes.readUInt32BE(begin + 12);
  const length = bytes.readUInt32BE(begin + 16);
  requireFont(metadata ? expanded > 0 && expanded <= MAX_EXPANDED : expanded === 0);
  const after = block(end, metadata, size);
  const last = block(after, extra, length);
  requireFont(last <= bytes.length && bytes.length <= aligned(last));
}

function block(end: number, offset: number, size: number) {
  if (!offset) {
    requireFont(size === 0);
    return end;
  }
  requireFont(offset === aligned(end) && size > 0);
  return offset + size;
}
