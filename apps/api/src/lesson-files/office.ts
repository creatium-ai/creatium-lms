import { crc32, inflateRawSync } from 'node:zlib';
import { type Entry } from 'yauzl';
import { type LessonFileType } from '@open-lms/contracts';
import { isDeflated } from '../scorm/package/zip-entry.js';
import { directoryOf } from '../scorm/package/zip-file.js';
import { type ByteSource } from '../videos/probe/source.js';

const LOCAL_HEADER_BYTES = 30;
const LOCAL_SIGNATURE = 0x04034b50;
/** A deck with a thousand slides has some thousand parts. */
const MAX_PARTS = 10_000;
/** The list of parts, packed and unpacked. That of a very large deck is under one MiB. */
const MAX_LIST_BYTES = 4 * 1024 ** 2;

const LIST = '[content_types].xml';
const OPEN_XML = 'application/vnd.openxmlformats-officedocument.';

/** The part each type opens with, by its name in lower case. */
const MAIN_PARTS: ReadonlyMap<string, LessonFileType> = new Map([
  ['word/document.xml', `${OPEN_XML}wordprocessingml.document`],
  ['ppt/presentation.xml', `${OPEN_XML}presentationml.presentation`],
]);

const MACROS = /macroenabled|vbaproject/i;
const MACRO_PART = /(^|\/)vbaproject\.bin$/;
/** Neither is in a real list, and either could hide a type from the look below. */
const HIDING = /<!doctype|&#/i;

const refuse = (why: string): never => {
  throw new Error(why);
};

/** The main part and the list of parts. Throws for macros, encryption and parts that cannot be. */
class Parts {
  private readonly found = new Map<string, Entry>();

  constructor(private readonly archiveBytes: number) {}

  add(entry: Entry): void {
    const name = (entry.fileName as unknown as Buffer)
      .toString('utf8')
      .replaceAll('\\', '/')
      .toLowerCase();
    if (entry.isEncrypted() || MACRO_PART.test(name)) {
      refuse('an encrypted part, or macros');
    }
    if (entry.relativeOffsetOfLocalHeader + entry.compressedSize > this.archiveBytes) {
      refuse('a part that runs past the end');
    }
    if (name !== LIST && !MAIN_PARTS.has(name)) {
      return;
    }
    // Two of one name: which of them a reader opens cannot be known.
    if (this.found.has(name)) {
      refuse('two parts with one name');
    }
    this.found.set(name, entry);
  }

  get list(): Entry {
    return this.found.get(LIST) ?? refuse('no list of parts');
  }

  get main(): { entry: Entry; type: LessonFileType } {
    const mains = [...MAIN_PARTS].flatMap(([name, type]) => {
      const entry = this.found.get(name);
      return entry ? [{ entry, type }] : [];
    });
    return mains.length === 1 ? mains[0] : refuse('not one main part');
  }
}

async function partsOf(file: ByteSource): Promise<Parts> {
  const directory = await directoryOf(file.size, async (buffer, offset, length, position) =>
    (await file.read(position, length)).copy(buffer, offset),
  );
  if (directory.entryCount > MAX_PARTS) {
    refuse('too many parts');
  }
  const parts = new Parts(file.size);
  for await (const entry of directory.eachEntry()) {
    parts.add(entry);
  }
  return parts;
}

/** Where a part's bytes start, by its own header, which has to be there. */
async function startOf(file: ByteSource, { relativeOffsetOfLocalHeader }: Entry): Promise<number> {
  const header = await file.read(relativeOffsetOfLocalHeader, LOCAL_HEADER_BYTES);
  if (header.readUInt32LE(0) !== LOCAL_SIGNATURE) {
    refuse('a part without its header');
  }
  const names = header.readUInt16LE(26) + header.readUInt16LE(28);
  return relativeOffsetOfLocalHeader + LOCAL_HEADER_BYTES + names;
}

async function readList(file: ByteSource, entry: Entry): Promise<string> {
  if (Math.max(entry.compressedSize, entry.uncompressedSize) > MAX_LIST_BYTES) {
    refuse('a list of parts that is far too long');
  }
  const packed = await file.read(await startOf(file, entry), entry.compressedSize);
  const bytes = isDeflated(entry)
    ? inflateRawSync(packed, { maxOutputLength: MAX_LIST_BYTES })
    : packed;
  if (bytes.length !== entry.uncompressedSize || crc32(bytes) !== entry.crc32) {
    refuse('a damaged list of parts');
  }
  return bytes.toString('utf8');
}

/**
 * Whether a zip is a Word file or a slide deck: it has the main part of one of the two, and its own
 * list of parts says the same. Throws for every other archive.
 */
export async function officeType(file: ByteSource): Promise<LessonFileType> {
  const parts = await partsOf(file);
  const { entry, type } = parts.main;
  const list = await readList(file, parts.list);
  if (MACROS.test(list) || HIDING.test(list) || !list.includes(`"${type}.main+xml"`)) {
    refuse('its list of parts says that it is something else');
  }
  const start = await startOf(file, entry);
  if (start + entry.compressedSize > file.size) {
    refuse('a main part that runs past the end');
  }
  return type;
}
