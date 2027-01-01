import { crc32, inflateRawSync } from 'node:zlib';
import { type Entry } from 'yauzl';
import { type LessonFileType } from '@open-lms/contracts';
import { parseXml } from '@open-lms/standards';
import { isDeflated } from '../scorm/package/zip-entry.js';
import { directoryOf } from '../scorm/package/zip-file.js';
import { type ByteSource } from '../videos/probe/source.js';

const LOCAL_HEADER_BYTES = 30;
const LOCAL_SIGNATURE = 0x04034b50;
/** A deck with a thousand slides has some thousand parts. */
const MAX_PARTS = 10_000;
/** The list of parts, packed and unpacked. That of a very large deck is under one MiB. */
const MAX_LIST_BYTES = 2 * 1024 ** 2;
/** Each part is named once, by one tag or two. Reading many more would hold up everyone else. */
const MAX_TAGS = 2.5 * MAX_PARTS;

const LIST = '[content_types].xml';
/** Says which part a reader opens. */
const RELATIONS = '_rels/.rels';
const OPENS = new Set([
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
  'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument',
]);
const OPEN_XML = 'application/vnd.openxmlformats-officedocument.';

/** Word, PowerPoint and Excel. Only the first two can be a lesson. */
export type OfficeType =
  | Exclude<LessonFileType, 'application/pdf'>
  | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The part each type mostly opens with, by its name in lower case. Some programs name it otherwise. */
const MAIN_PARTS: ReadonlyMap<string, OfficeType> = new Map([
  ['word/document.xml', `${OPEN_XML}wordprocessingml.document`],
  ['ppt/presentation.xml', `${OPEN_XML}presentationml.presentation`],
  ['xl/workbook.xml', `${OPEN_XML}spreadsheetml.sheet`],
]);

const MACROS = /macroenabled|vbaproject/i;
const MACRO_PART = /(^|\/)vbaproject\.bin$/;
/** A list is three elements deep at most. */
const MAX_DEPTH = 8;

const refuse = (why: string): never => {
  throw new Error(why);
};

/** The parts by name. Throws for macros, encryption and parts that cannot be. */
class Parts {
  private readonly all = new Map<string, Entry>();
  private readonly twice = new Set<string>();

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
    if (this.all.has(name)) {
      this.twice.add(name);
    }
    this.all.set(name, entry);
  }

  find(name: string): Entry | undefined {
    // Two of one name: which of them a reader opens cannot be known.
    return this.twice.has(name) ? refuse('two parts with one name') : this.all.get(name);
  }

  get(name: string): Entry {
    return this.find(name) ?? refuse(`no ${name}`);
  }

  /** The main parts that are there under the name they mostly have. */
  get usual(): [string, OfficeType][] {
    return [...MAIN_PARTS].filter(([name]) => this.find(name));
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

async function readPart(file: ByteSource, entry: Entry): Promise<string> {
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

/** The type of one part, or of every part with an ending that has no type of its own. */
interface TypeOf {
  part?: string;
  ending?: string;
  is: string;
}

/** Names and types are compared without case, as readers do. */
const lower = (value: string | undefined) => value?.toLowerCase();

/** The tags in the outermost one of a list. */
function tagsIn(list: string) {
  if (list.split('<', MAX_TAGS + 2).length > MAX_TAGS + 1) {
    refuse('a list with far more than parts');
  }
  const read = parseXml(list, { maxLength: MAX_LIST_BYTES, maxDepth: MAX_DEPTH });
  if (!read.ok) {
    return refuse('a list of parts that cannot be read');
  }
  return read.root.children;
}

const typesIn = (list: string): TypeOf[] =>
  tagsIn(list).map(({ name, attributes }) => ({
    ...(name === 'Override' && { part: lower(attributes.get('PartName')) }),
    ...(name === 'Default' && { ending: lower(attributes.get('Extension')) }),
    is: lower(attributes.get('ContentType')) ?? '',
  }));

/** The part a reader opens, as the relations of the file name it. */
function openedBy(relations: string): string {
  const main = tagsIn(relations).filter(
    ({ name, attributes }) => name === 'Relationship' && OPENS.has(attributes.get('Type') ?? ''),
  );
  const [relation] = main;
  // One that is outside the file is no part of it, also when a part has that name.
  return main.length === 1 && lower(relation.attributes.get('TargetMode')) !== 'external'
    ? (relation.attributes.get('Target') ?? '').replace(/^\.?\//, '').toLowerCase()
    : refuse('not one main part');
}

async function mainOf(file: ByteSource, parts: Parts): Promise<string> {
  const relations = parts.find(RELATIONS);
  if (relations) {
    return openedBy(await readPart(file, relations));
  }
  return parts.usual.length === 1 ? parts.usual[0][0] : refuse('not one main part');
}

/** Undefined for a part with no type, or with two: which of them a reader takes cannot be known. */
function typeOfPart(types: readonly TypeOf[], name: string): string | undefined {
  const own = types.filter(({ part }) => part === `/${name}`);
  const ofEnding = ({ ending }: TypeOf) => ending !== undefined && name.endsWith(`.${ending}`);
  const found = own.length > 0 ? own : types.filter(ofEnding);
  return found.length === 1 ? found[0].is : undefined;
}

/**
 * Whether a zip is a Word file, a slide deck or an Excel file: its own list of parts says so of
 * the part that a reader opens, and that is there. Throws for every other archive.
 */
export async function officeType(file: ByteSource): Promise<OfficeType> {
  const parts = await partsOf(file);
  const name = await mainOf(file, parts);
  const entry = parts.get(name);
  const types = typesIn(await readPart(file, parts.get(LIST)));
  const said = typeOfPart(types, name);
  const type = [...MAIN_PARTS.values()].find((one) => said === `${one}.main+xml`);
  if (!type || types.some(({ is }) => MACROS.test(is))) {
    return refuse('its list of parts says that it is something else');
  }
  if (parts.usual.some(([, other]) => other !== type)) {
    refuse('the main part of another document, too');
  }
  const start = await startOf(file, entry);
  if (start + entry.compressedSize > file.size) {
    refuse('a main part that runs past the end');
  }
  return type;
}
