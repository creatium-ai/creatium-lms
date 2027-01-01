import { LESSON_FILE_TYPES, type LessonFileType } from '@open-lms/contracts';
import { inBlocks, type ByteSource } from '../videos/probe/source.js';
import { officeType, type OfficeType } from './office.js';

export type DocumentType = LessonFileType | OfficeType;

/** Every block is a request to storage. The directory of a large slide deck takes a few. */
const MAX_BLOCKS = 100;
const PDF_HEADER = /^%PDF-\d\.\d/;
const PDF_HEADER_BYTES = 8;
const PDF_END = '%%EOF';
/** Some writers put a few bytes after the end marker. Readers look for it this far back. */
const PDF_END_WITHIN = 1024;
const ZIP_START = 'PK\u0003\u0004';

/** Nothing before the header, so what browsers would read as a web page is never one of these. */
async function isWholePdf(file: ByteSource): Promise<boolean> {
  const length = Math.min(PDF_END_WITHIN, file.size);
  const end = await file.read(file.size - length, length);
  return end.includes(PDF_END);
}

async function look(file: ByteSource): Promise<DocumentType | undefined> {
  const head = (await file.read(0, Math.min(PDF_HEADER_BYTES, file.size))).toString('latin1');
  if (PDF_HEADER.test(head)) {
    return (await isWholePdf(file)) ? 'application/pdf' : undefined;
  }
  return head.startsWith(ZIP_START) ? officeType(file) : undefined;
}

/**
 * What a stored file is, by its bytes alone: neither its name nor the sender is asked. Undefined
 * for anything but a whole PDF, Word file, slide deck or Excel file without macros. Throws only
 * when the bytes could not be read, which says nothing about the file.
 */
export async function documentTypeOf(stored: ByteSource): Promise<DocumentType | undefined> {
  // A file that is damaged fails in many ways, in the zip library too. A failure of storage is
  // kept aside, so it is never taken for one of those.
  const failed: { err?: unknown } = {};
  const read = async (offset: number, length: number) => {
    try {
      return await stored.read(offset, length);
    } catch (err) {
      failed.err = err;
      throw err;
    }
  };
  try {
    return await look(inBlocks({ size: stored.size, read }, MAX_BLOCKS));
  } catch {
    if (failed.err !== undefined) {
      throw failed.err;
    }
    return undefined;
  }
}

const isLessonFile = (type: DocumentType | undefined): type is LessonFileType =>
  LESSON_FILE_TYPES.some((one) => one === type);

/** The same for what can be a lesson: an Excel file cannot. */
export async function lessonFileTypeOf(stored: ByteSource): Promise<LessonFileType | undefined> {
  const type = await documentTypeOf(stored);
  return isLessonFile(type) ? type : undefined;
}
