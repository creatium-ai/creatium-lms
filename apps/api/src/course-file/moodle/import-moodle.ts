import { type ImportedMoodleCourse } from '@open-lms/contracts';
import { type RawBody } from '../../http/raw-body.js';
import { importCourse, type ImportContext, type MadeFromFile } from '../import.js';
import { convertMoodle } from './convert.js';
import { unpackedBody } from './unpack.js';

interface MadeFromMoodle extends Omit<MadeFromFile, 'toolsLeftOut'> {
  leftOut: ImportedMoodleCourse['leftOut'];
}

/**
 * Makes a new draft from the backup of a Moodle course, as an import of a course file does. Nobody
 * who learned there and nothing they did is ever read.
 */
export async function importMoodle(
  context: ImportContext,
  raw: RawBody,
  key?: string,
): Promise<MadeFromMoodle> {
  const read: { leftOut: MadeFromMoodle['leftOut'] } = { leftOut: { count: 0, first: [] } };
  const { course, isNew } = await importCourse(context, unpackedBody(raw), key, async (path) => {
    const { listing, leftOut } = await convertMoodle(path, context.here);
    read.leftOut = leftOut;
    return listing;
  });
  return { course, isNew, leftOut: read.leftOut };
}
