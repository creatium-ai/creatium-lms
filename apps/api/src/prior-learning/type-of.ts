import { type PriorLearningFileType } from '@open-lms/contracts';
import { lessonFileTypeOf } from '../lesson-files/type-of.js';
import { looksLike } from '../routes/picture.js';

const PICTURES = ['image/png', 'image/jpeg'] as const;

/**
 * What the bytes are, whatever the sender says: a whole PDF, by the rule for lessons, or a picture.
 * Undefined for anything else.
 */
export async function priorFileTypeOf(bytes: Buffer): Promise<PriorLearningFileType | undefined> {
  const picture = PICTURES.find((type) => looksLike(type, bytes));
  if (picture || bytes.length === 0) {
    return picture;
  }
  const read = (offset: number, length: number) =>
    Promise.resolve(bytes.subarray(offset, offset + length));
  const type = await lessonFileTypeOf({ size: bytes.length, read });
  return type === 'application/pdf' ? type : undefined;
}
