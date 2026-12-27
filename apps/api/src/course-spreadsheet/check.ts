import { SPREADSHEET_LIMITS, type SpreadsheetCheckResponse } from '@open-lms/contracts';
import { titlesHere, type Database } from '@open-lms/db';
import { type RawBody } from '../http/raw-body.js';
import { readUpload } from '../people/import/body.js';
import { seenKey } from './checked.js';
import { readCourses } from './read.js';

/** What an import of this file would make. */
export async function checkCourses(
  db: Database,
  organisationId: string,
  raw: RawBody,
): Promise<SpreadsheetCheckResponse> {
  const bytes = await readUpload(raw, SPREADSHEET_LIMITS.bytes);
  const { encoding, ignoredColumns, courses, faults } = readCourses(bytes);
  const titles = courses.map(({ title }) => title);
  const here = await titlesHere(db, organisationId, titles);
  const exists = new Set(here.map(({ title }) => title));
  const shown = faults.slice(0, SPREADSHEET_LIMITS.faultsShown);
  return {
    encoding,
    ignoredColumns,
    courses: courses.slice(0, SPREADSHEET_LIMITS.courses).map(({ title, modules, lessons }) => ({
      title,
      modules,
      lessons,
      exists: exists.has(title),
    })),
    faults: shown,
    faultsLeftOut: faults.length - shown.length,
    ...(faults.length === 0 && {
      checked: { send: crypto.randomUUID(), seen: seenKey(bytes, here) },
    }),
  };
}
