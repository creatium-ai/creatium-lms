import { COURSE_FILE_MAX_BYTES } from '@open-lms/contracts';
import { answerOf } from '../_package/refusals';
import { MOODLE_REFUSALS, NOT_MOODLE } from './refusals';

/** How gzip starts, which is what Moodle packs with, and how a zip does, as it did before. */
const STARTS = [
  [0x1f, 0x8b],
  [0x50, 0x4b],
];

/** Why a file cannot be a Moodle backup, before any of it is sent. Null: it may be one. */
export async function lookAtBackup(file: File): Promise<string | null> {
  if (file.size === 0) {
    return 'It is empty. Choose another file.';
  }
  if (file.size > COURSE_FILE_MAX_BYTES) {
    return MOODLE_REFUSALS.tooBig;
  }
  try {
    const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    const isPacked = STARTS.some((one) => one.every((byte, at) => byte === start[at]));
    return isPacked ? null : NOT_MOODLE;
  } catch {
    return answerOf('file_unreadable');
  }
}
