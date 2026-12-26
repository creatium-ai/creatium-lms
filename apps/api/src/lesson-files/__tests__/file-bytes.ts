import { buildZip, type ZipEntrySpec } from '../../scorm/package/__tests__/zip-builder.js';

const OPEN_XML = 'application/vnd.openxmlformats-officedocument.';
export const PDF_TYPE = 'application/pdf';
export const WORD_TYPE = `${OPEN_XML}wordprocessingml.document`;
export const SLIDES_TYPE = `${OPEN_XML}presentationml.presentation`;

/** As small as a PDF gets. */
export const pdf = (text = 'Hello'): Buffer =>
  Buffer.from(`%PDF-1.7\n1 0 obj\n(${text})\nendobj\nstartxref\n9\n%%EOF\n`);

/** The list of parts every Office file has, with the type of its main part. */
export const listOf = (mainType: string, more = ''): ZipEntrySpec => ({
  name: '[Content_Types].xml',
  data: `<?xml version="1.0"?><Types><Default Extension="xml" ContentType="application/xml"/><Override PartName="/main.xml" ContentType="${mainType}"/>${more}</Types>`,
});

const parts = (type: string, name: string, more: ZipEntrySpec[] = []): ZipEntrySpec[] => [
  listOf(`${type}.main+xml`),
  { name: '_rels/.rels', data: '<Relationships/>' },
  { name, data: '<main/>' },
  ...more,
];
export const wordParts = (more?: ZipEntrySpec[]) => parts(WORD_TYPE, 'word/document.xml', more);

export const docx = (more?: ZipEntrySpec[]): Buffer => buildZip(wordParts(more));
export const pptx = (more?: ZipEntrySpec[]): Buffer =>
  buildZip(parts(SLIDES_TYPE, 'ppt/presentation.xml', more));

/** A Word file with macros, as Word itself saves one. */
export const docm = (): Buffer =>
  buildZip([
    listOf('application/vnd.ms-word.document.macroEnabled.main+xml'),
    { name: 'word/document.xml', data: '<main/>' },
    { name: 'word/vbaProject.bin', data: 'macros' },
  ]);

/** The first bytes of a .doc, a .ppt and an Office file with a password: all are the same kind. */
export const oldOffice = (): Buffer =>
  Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(2048)]);
