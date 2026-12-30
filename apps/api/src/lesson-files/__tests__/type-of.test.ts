import { describe, expect, it } from 'vitest';
import { buildZip, type ZipEntrySpec } from '../../scorm/package/__tests__/zip-builder.js';
import { type ByteSource } from '../../videos/probe/source.js';
import { lessonFileTypeOf } from '../type-of.js';
import {
  docm,
  docx,
  listOf,
  oldOffice,
  pdf,
  PDF_TYPE,
  pptx,
  relationsTo,
  SLIDES_TYPE,
  WORD_PART,
  WORD_TYPE,
  wordParts,
} from './file-bytes.js';

const source = (bytes: Buffer): ByteSource & { reads: number } => ({
  size: bytes.length,
  reads: 0,
  read(offset, length) {
    this.reads += 1;
    return Promise.resolve(bytes.subarray(offset, offset + length));
  },
});
const typeOf = (bytes: Buffer) => lessonFileTypeOf(source(bytes));
const cut = (bytes: Buffer, left: number) => bytes.subarray(0, bytes.length - left);

const HTML = '<!doctype html><script>alert(1)</script>';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>';
const [list, rels, main] = wordParts();
const WORD_MAIN = `${WORD_TYPE}.main+xml`;
const listed = (data: string) => ({ ...list, data });
/** A Word file whose main part has another name, as some programs give it. */
const named = (part: string, relations = relationsTo(part), more: ZipEntrySpec[] = []) =>
  buildZip([listOf(part, WORD_MAIN), relations, { ...main, name: part }, ...more]);
const edited = (from: string, to: string): ZipEntrySpec => {
  const relations = relationsTo(WORD_PART);
  return { ...relations, data: String(relations.data).replace(from, to) };
};
const STRICT = 'http://purl.oclc.org/ooxml/officeDocument/relationships';

describe('what a file is, by its bytes', () => {
  it.each([
    ['a PDF', pdf(), PDF_TYPE],
    ['a PDF with a few bytes after its end', Buffer.concat([pdf(), Buffer.alloc(500)]), PDF_TYPE],
    ['a Word file', docx(), WORD_TYPE],
    ['a slide deck', pptx(), SLIDES_TYPE],
    ['a Word file packed without compression', buildZip([{ ...list, method: 0 }, main]), WORD_TYPE],
    [
      'a Word file whose list is written with single quotes',
      buildZip([{ ...list, data: String(list.data).replaceAll('"', "'") }, rels, main]),
      WORD_TYPE,
    ],
    [
      'a Word file whose list has names in another case, and prefixes',
      buildZip([
        listed(
          `<t:Types xmlns:t="x"><t:Override PartName="/Word/Document.xml" ContentType="${WORD_MAIN}"/></t:Types>`,
        ),
        main,
      ]),
      WORD_TYPE,
    ],
    [
      'a Word file whose main part has the type of its ending',
      buildZip([
        listed(`<Types><Default Extension="XML" ContentType="${WORD_MAIN}"/></Types>`),
        main,
      ]),
      WORD_TYPE,
    ],
    ['a Word file whose main part has another name', named('word/document2.xml'), WORD_TYPE],
    [
      'one that names it from its own folder',
      named('a/b.xml', relationsTo('./a/b.xml')),
      WORD_TYPE,
    ],
    ['one that names it from the root', named('a/b.xml', relationsTo('/a/b.xml')), WORD_TYPE],
    [
      'a Word file of the strict kind',
      named(WORD_PART, relationsTo(WORD_PART, '', STRICT)),
      WORD_TYPE,
    ],
  ])('knows %s', async (_, bytes, type) => {
    expect(await typeOf(bytes)).toBe(type);
  });

  it.each([
    ['nothing', Buffer.alloc(0)],
    ['a few bytes', Buffer.from('%PDF')],
    ['a web page', Buffer.from(HTML)],
    ['a web page with a PDF after it', Buffer.concat([Buffer.from(HTML), pdf()])],
    ['a picture with scripts', Buffer.from(SVG)],
    ['a program', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(4096)])],
    ['an old Word file, or one with a password', oldOffice()],
    ['a PDF that was cut off', cut(pdf(), 8)],
    ['a PDF whose end is too far from the end', Buffer.concat([pdf(), Buffer.alloc(2000)])],
    ['a PDF without a version', Buffer.from('%PDF-<script>%%EOF')],
  ])('refuses %s', async (_, bytes) => {
    expect(await typeOf(bytes)).toBeUndefined();
  });

  it.each([
    ['a plain zip', buildZip([{ name: 'a.txt', data: 'a' }])],
    ['a Word file with macros', docm()],
    ['macros under another case', docx([{ name: 'word/VBAPROJECT.BIN', data: 'x' }])],
    ['macros in a folder of another name', docx([{ name: 'x\\vbaProject.bin', data: 'x' }])],
    [
      'a type with macros and no macro part',
      buildZip([listOf(WORD_PART, 'application/vnd.ms-word.document.macroEnabled.main+xml'), main]),
    ],
    [
      'a part with macros in the list',
      buildZip([
        listOf(
          WORD_PART,
          `${WORD_TYPE}.main+xml`,
          '<Override ContentType="application/vnd.ms-office.vbaProject"/>',
        ),
        main,
      ]),
    ],
    [
      'a type that is spelled so that it hides',
      buildZip([
        listOf(WORD_PART, `${WORD_TYPE}.main+xml`, '<Override ContentType="macro&#69;nabled"/>'),
        main,
      ]),
    ],
    [
      'a template',
      buildZip([
        listOf(WORD_PART, `${WORD_TYPE.replace('.document', '.template')}.main+xml`),
        main,
      ]),
    ],
    [
      'a list that names the other type',
      buildZip([listOf(WORD_PART, `${SLIDES_TYPE}.main+xml`), main]),
    ],
    [
      'the type of a Word file on another part',
      buildZip([listOf('word/other.xml', WORD_MAIN), rels, main]),
    ],
    [
      'the type of a Word file in a remark',
      buildZip([
        listOf(WORD_PART, 'application/xml', `<!-- PartName="/${WORD_PART}" "${WORD_MAIN}" -->`),
        main,
      ]),
    ],
    [
      'its main part listed twice',
      buildZip([
        listOf(
          WORD_PART,
          WORD_MAIN,
          `<Override PartName="/${WORD_PART}" ContentType="application/xml"/>`,
        ),
        main,
      ]),
    ],
    ['a list that is not XML', buildZip([listed(`"${WORD_MAIN}"`), main])],
    [
      'a list with a document type',
      buildZip([listed(`<!DOCTYPE Types []>${String(list.data).split('?>')[1]}`), main]),
    ],
    [
      'a list of far more than parts',
      buildZip([listOf(WORD_PART, WORD_MAIN, '<a/>'.repeat(30_000)), rels, main]),
    ],
    ['no main part', buildZip([list, rels])],
    ['a main part that is not there', named('word/a.xml', relationsTo('word/b.xml'))],
    [
      'two parts to open',
      named(
        WORD_PART,
        relationsTo(
          WORD_PART,
          String(relationsTo('word/b.xml').data).match(/<Relationship .*?\/>/)?.[0],
        ),
      ),
    ],
    [
      'a main part that is said to be outside the file',
      named(WORD_PART, edited('Target=', 'TargetMode="External" Target=')),
    ],
    ['a main part named by another tag', named(WORD_PART, edited('<Relationship ', '<Other '))],
    [
      'a main part that has the type of another one',
      buildZip([
        listOf(WORD_PART, WORD_MAIN),
        relationsTo('word/x.undefined'),
        { ...main, name: 'word/x.undefined' },
      ]),
    ],
    ['nothing to open', named(WORD_PART, relationsTo(WORD_PART, '', 'x'))],
    [
      'a renamed main part and that of slides',
      named('word/a.xml', undefined, [{ name: 'ppt/presentation.xml', data: '<main/>' }]),
    ],
    ['no list of parts', buildZip([rels, main])],
    ['two main parts', docx([{ name: 'ppt/presentation.xml', data: '<main/>' }])],
    ['the same part twice', docx([main])],
    ['a part twice, in another case', docx([{ ...main, name: 'WORD/document.xml' }])],
    ['an encrypted part', docx([{ name: 'word/media/1.png', data: 'x', encrypted: true }])],
    ['a part outside the file', docx([{ name: 'a', data: 'x', headerAt: 99_999_999 }])],
    ['a list that is damaged', buildZip([{ ...list, packed: Buffer.from('nonsense') }, main])],
    ['a list that is longer than it says', buildZip([{ ...list, declaredSize: 5 }, main])],
    [
      'a list that unpacks to far more',
      buildZip([{ ...list, data: Buffer.alloc(5 * 1024 ** 2, ' ') }, main]),
    ],
    ['one that was cut off', cut(docx(), 30)],
    ['one without its first half', docx().subarray(300)],
    ['a web page before the archive', Buffer.concat([Buffer.from(HTML), docx()])],
    ['a web page after the archive', Buffer.concat([docx(), Buffer.from(HTML)])],
    ['far too many parts', docx(Array.from({ length: 10_001 }, (_, i) => ({ name: `p${i}` })))],
  ])('refuses an archive with %s', async (_, bytes) => {
    expect(await typeOf(bytes)).toBeUndefined();
  });

  it('reads the directory of a deck in blocks, not part by part', async () => {
    const slides = Array.from({ length: 2000 }, (_, i) => ({ name: `ppt/slides/slide${i}.xml` }));
    const deck = source(pptx(slides));
    expect(await lessonFileTypeOf(deck)).toBe(SLIDES_TYPE);
    expect(deck.reads).toBeLessThan(20);
  });

  it('says that storage failed, not that the file is wrong', async () => {
    const down = new Error('storage is down');
    const slides = Array.from({ length: 2000 }, (_, i) => ({ name: `ppt/slides/slide${i}.xml` }));
    // At the first look, and in the middle of the directory.
    for (const last of [0, 2]) {
      const deck = source(pptx(slides));
      const failing: ByteSource = {
        size: deck.size,
        read: (...part) => (deck.reads >= last ? Promise.reject(down) : deck.read(...part)),
      };
      await expect(lessonFileTypeOf(failing)).rejects.toBe(down);
    }
  });
});
