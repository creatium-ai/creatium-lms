import { buildZip, type ZipEntrySpec } from '../../scorm/package/__tests__/zip-builder.js';

const OPEN_XML = 'application/vnd.openxmlformats-officedocument.';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_TYPES = 'application/vnd.openxmlformats-package.';
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
export const PDF_TYPE = 'application/pdf';
export const WORD_TYPE = `${OPEN_XML}wordprocessingml.document`;
export const SLIDES_TYPE = `${OPEN_XML}presentationml.presentation`;

/** A PDF of one page with a line of text, which every reader opens. */
export function pdf(text = 'Hello'): Buffer {
  const drawn = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.7\n';
  const places = objects.map((object, index) => {
    const at = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  const size = objects.length + 1;
  const table = `xref\n0 ${size}\n0000000000 65535 f \n${places.join('')}`;
  const trailer = `trailer\n<< /Size ${size} /Root 1 0 R >>`;
  return Buffer.from(`${body}${table}${trailer}\nstartxref\n${body.length}\n%%EOF\n`, 'latin1');
}

/** The list of parts every Office file has. `more` says what else is in it. */
export const listOf = (part: string, mainType: string, more = ''): ZipEntrySpec => ({
  name: '[Content_Types].xml',
  data: `${DECLARATION}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="${PACKAGE_TYPES}relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${part}" ContentType="${mainType}"/>${more}</Types>`,
});

export const relationsTo = (part: string, more = '', office = OFFICE): ZipEntrySpec => ({
  name: '_rels/.rels',
  data: `${DECLARATION}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="${part}"/>${more}</Relationships>`,
});

export const WORD_PART = 'word/document.xml';
export const SLIDES_PART = 'ppt/presentation.xml';
const WORDS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DECK = 'http://schemas.openxmlformats.org/presentationml/2006/main';

/** The list, the relations and the main part of a Word file with one line. */
export const wordParts = (more: ZipEntrySpec[] = []): ZipEntrySpec[] => [
  listOf(WORD_PART, `${WORD_TYPE}.main+xml`),
  relationsTo(WORD_PART),
  {
    name: WORD_PART,
    data: `${DECLARATION}<w:document xmlns:w="${WORDS}"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>`,
  },
  ...more,
];

export const docx = (more?: ZipEntrySpec[]): Buffer => buildZip(wordParts(more));
export const pptx = (more: ZipEntrySpec[] = []): Buffer =>
  buildZip([
    listOf(SLIDES_PART, `${SLIDES_TYPE}.main+xml`),
    relationsTo(SLIDES_PART),
    {
      name: SLIDES_PART,
      data: `${DECLARATION}<p:presentation xmlns:p="${DECK}"><p:sldSz cx="9144000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    },
    ...more,
  ]);

/** A Word file with macros, as Word itself saves one. */
export const docm = (): Buffer => {
  const [, relations, main] = wordParts();
  const macros = '<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>';
  return buildZip([
    listOf(WORD_PART, 'application/vnd.ms-word.document.macroEnabled.main+xml', macros),
    relations,
    main,
    { name: 'word/vbaProject.bin', data: 'macros' },
  ]);
};

/** The first bytes of a .doc, a .ppt and an Office file with a password: all are the same kind. */
export const oldOffice = (): Buffer =>
  Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(2048)]);
