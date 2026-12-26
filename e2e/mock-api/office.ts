// Word files and slide decks as small as they get, and telling them apart the way the real API does:
// by the main part and by the list of parts, never by the name of the file.
import { crc32 } from 'node:zlib';

const LOCAL = 0x04034b50;
const ENTRY = 0x02014b50;
const END = 0x06054b50;
const LOCAL_BYTES = 30;
const ENTRY_BYTES = 46;
const END_BYTES = 22;

const OPEN_XML = 'application/vnd.openxmlformats-officedocument.';
const XMLNS = 'http://schemas.openxmlformats.org';
const RELATION = `${XMLNS}/officeDocument/2006/relationships/officeDocument`;
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const LIST = '[Content_Types].xml';

const KINDS = {
  docx: {
    part: 'word/document.xml',
    type: `${OPEN_XML}wordprocessingml.document`,
    main: `<w:document xmlns:w="${XMLNS}/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>`,
  },
  pptx: {
    part: 'ppt/presentation.xml',
    type: `${OPEN_XML}presentationml.presentation`,
    main: `<p:presentation xmlns:p="${XMLNS}/presentationml/2006/main"><p:sldSz cx="9144000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  },
} as const;
export type OfficeKind = keyof typeof KINDS;

interface Part {
  name: string;
  data: Buffer;
}

/** What a part says of itself, both beside its bytes and in the directory at the end. */
function factsOf({ name, data }: Part): Buffer {
  const facts = Buffer.alloc(16);
  facts.writeUInt32LE(crc32(data), 0);
  facts.writeUInt32LE(data.length, 4);
  facts.writeUInt32LE(data.length, 8);
  facts.writeUInt16LE(Buffer.byteLength(name), 12);
  return facts;
}

function localOf(part: Part): Buffer {
  const head = Buffer.alloc(LOCAL_BYTES);
  head.writeUInt32LE(LOCAL, 0);
  factsOf(part).copy(head, 14);
  return Buffer.concat([head, Buffer.from(part.name), part.data]);
}

function entryOf(part: Part, at: number): Buffer {
  const head = Buffer.alloc(ENTRY_BYTES);
  head.writeUInt32LE(ENTRY, 0);
  factsOf(part).copy(head, 16);
  head.writeUInt32LE(at, 42);
  return Buffer.concat([head, Buffer.from(part.name)]);
}

function zipOf(parts: readonly Part[]): Buffer {
  const files: Buffer[] = [];
  const entries: Buffer[] = [];
  let at = 0;
  for (const part of parts) {
    const file = localOf(part);
    files.push(file);
    entries.push(entryOf(part, at));
    at += file.length;
  }
  const directory = Buffer.concat(entries);
  const end = Buffer.alloc(END_BYTES);
  end.writeUInt32LE(END, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...files, directory, end]);
}

const written = (name: string, text: string): Part => ({
  name,
  data: Buffer.from(DECLARATION + text),
});

/** A Word file or a deck, made larger by `padding` bytes of a picture that nothing shows. */
export function anOfficeFile(kind: OfficeKind, padding = 0): Buffer {
  const { part, type, main } = KINDS[kind];
  return zipOf([
    written(
      LIST,
      `<Types xmlns="${XMLNS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/${part}" ContentType="${type}.main+xml"/></Types>`,
    ),
    written(
      '_rels/.rels',
      `<Relationships xmlns="${XMLNS}/package/2006/relationships"><Relationship Id="rId1" Type="${RELATION}" Target="${part}"/></Relationships>`,
    ),
    written(part, main),
    ...(padding > 0 ? [{ name: 'docProps/unused.png', data: Buffer.alloc(padding, 'x') }] : []),
  ]);
}

/** The parts of a zip that keeps them unpacked, as those above do, by their names. */
function partsOf(zip: Buffer): Map<string, Buffer> {
  const end = zip.length - END_BYTES;
  const parts = new Map<string, Buffer>();
  if (end < 0 || zip.readUInt32LE(end) !== END) {
    return parts;
  }
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left -= 1) {
    const [size, nameBytes] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28)];
    const start = zip.readUInt32LE(at + 42) + LOCAL_BYTES + nameBytes;
    const name = zip.toString('utf8', at + ENTRY_BYTES, at + ENTRY_BYTES + nameBytes);
    parts.set(name, zip.subarray(start, start + size));
    at += ENTRY_BYTES + nameBytes;
  }
  return parts;
}

/** Which of the two a file is, or null for every other one, whatever it is called. */
export function officeKindOf(file: Buffer): OfficeKind | null {
  const parts = partsOf(file);
  const list = parts.get(LIST)?.toString('utf8') ?? '';
  const kinds = (['docx', 'pptx'] as const).filter((kind) => parts.has(KINDS[kind].part));
  const [kind] = kinds;
  const isOne = kind !== undefined && kinds.length === 1;
  return isOne && list.includes(`"${KINDS[kind].type}.main+xml"`) ? kind : null;
}
