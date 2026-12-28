import { IMPORT_LIMITS } from '@open-lms/contracts';
import { ApiError } from '../../errors.js';
import { type RawBody } from '../../http/raw-body.js';
import { readBytes } from '../../http/read-bytes.js';

const tooLarge = (limit: number) =>
  new ApiError('payload_too_large', `The file can be at most ${limit} bytes`);

export const readUpload = (raw: RawBody, limit: number = IMPORT_LIMITS.bytes): Promise<Buffer> =>
  readBytes(raw, limit, () => tooLarge(limit));
