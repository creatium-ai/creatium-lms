import { type HandInFileType } from '@open-lms/contracts';
import { documentTypeOf } from '../lesson-files/type-of.js';
import { looksLike } from '../routes/picture.js';

const PICTURES = ['image/png', 'image/jpeg'] as const;

/** What a file is, by its bytes alone. Undefined for anything that cannot be handed in. */
export async function handInFileTypeOf(bytes: Buffer): Promise<HandInFileType | undefined> {
  return (
    PICTURES.find((type) => looksLike(type, bytes)) ??
    (await documentTypeOf({
      size: bytes.length,
      read: (offset, length) => Promise.resolve(bytes.subarray(offset, offset + length)),
    }))
  );
}
