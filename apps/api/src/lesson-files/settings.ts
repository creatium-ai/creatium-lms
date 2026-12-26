import { DEFAULT_LESSON_FILE_MB } from '@open-lms/contracts';

const MIB = 1024 ** 2;
/** The web app passes on no larger one, and no reader of a lesson wants to load it. */
const MOST_MB = 1024;

/** LESSON_FILE_MAX_MB is the largest PDF, Word file or slide deck: 100 MB unless it says otherwise. */
export function lessonFileMaxBytes(env: Record<string, string | undefined> = {}): number {
  const given = env.LESSON_FILE_MAX_MB;
  const most = given ? Number(given) : DEFAULT_LESSON_FILE_MB;
  if (!Number.isSafeInteger(most) || most < 1 || most > MOST_MB) {
    throw new Error(`LESSON_FILE_MAX_MB must be a whole number of megabytes from 1 to ${MOST_MB}`);
  }
  return most * MIB;
}
