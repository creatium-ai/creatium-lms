import { checkTail, Directory, flavor, requireFont } from './directory.js';

// Indexes and transforms from https://www.w3.org/TR/WOFF2/#table_dir_format
const TAGS = (
  'cmap head hhea hmtx maxp name OS/2 post cvt fpgm glyf loca prep CFF VORG EBDT ' +
  'EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH ' +
  'CBDT CBLC COLR CPAL SVG sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar ' +
  'gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
)
  .split(' ')
  .map((tag) => tag.padEnd(4));

/** Only the variable-length directory, never the compressed stream itself. */
class Entries {
  at = 48;
  transformed = 0;
  outlines = false;

  constructor(private readonly bytes: Buffer) {}

  private size() {
    let n = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.bytes.readUInt8(this.at++);
      requireFont(i !== 0 || b !== 0x80);
      n = n * 128 + (b & 127);
      if (b < 128) {
        return n;
      }
    }
    return Infinity;
  }

  private tag(index: number) {
    const tag = TAGS[index];
    if (tag) {
      return tag;
    }
    const start = this.at;
    this.at += 4;
    return this.bytes.toString('latin1', start, this.at);
  }

  private isTransformed(tag: string, version: number) {
    if (tag === 'glyf' || tag === 'loca') {
      requireFont(version === 0 || version === 3);
      return version === 0;
    }
    requireFont(version === 0 || (tag === 'hmtx' && version === 1));
    return version !== 0;
  }

  read(dir: Directory) {
    const flags = this.bytes.readUInt8(this.at++);
    const tag = this.tag(flags & 63);
    const length = this.size();
    dir.add(tag, length);
    const changed = this.isTransformed(tag, flags >> 6);
    const stored = changed ? this.size() : length;
    if (tag === 'glyf') {
      this.outlines = changed;
    }
    if (tag === 'loca' && changed) {
      requireFont(this.outlines && stored === 0);
    } else {
      requireFont(stored > 0);
    }
    this.transformed += stored;
    requireFont(this.transformed <= 16 * 1024 * 1024);
    return tag === 'loca' && changed;
  }
}

export function checkWoff2(bytes: Buffer) {
  const kind = flavor(bytes, 4);
  const dir = new Directory(bytes.readUInt16BE(12));
  const compressed = bytes.readUInt32BE(20);
  requireFont(compressed > 0);
  const entries = new Entries(bytes);
  let locations = false;
  for (let i = 0; i < dir.count; i++) {
    if (entries.read(dir)) {
      locations = true;
    }
  }
  requireFont(entries.outlines === locations);
  dir.finish(kind, bytes.readUInt32BE(16));
  checkTail(bytes, 28, entries.at + compressed);
}
