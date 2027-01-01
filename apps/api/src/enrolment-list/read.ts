import { decodeFile } from '../people/import/decode.js';
import { fileFault } from '../people/import/fault.js';
import { readCsv } from './csv.js';
import { readEnterprise } from './enterprise.js';
import { type ListFile } from './line.js';

const XML = /^\s*</;

/** Reads the whole list, or throws what is wrong with it as a whole. Nothing is looked up. */
export function readList(bytes: Buffer): ListFile {
  const { text, encoding } = decodeFile(bytes);
  const file = XML.test(text) ? readEnterprise(text) : readCsv(text);
  if (file.lines.length === 0) {
    throw fileFault('file.empty', 'The file names nobody to add to a course or to remove');
  }
  return { ...file, encoding };
}
