import type { CourseBackup } from '@open-lms/contracts';
import { ImportedCourse } from '../../../../../_api/course-file-answer';
import { UploadRefusal } from '../../../../../_api/upload-refusal';
import { restorePath } from '../_paths';

export type RestoreEnd =
  | { ok: true; made: ImportedCourse }
  /** One of the API's codes, or `unreachable` or `unexpected`. */
  | { ok: false; code: string; limit?: number };

/** Asks for a draft of one file. Not a server action: those wait for each other on a page. */
export async function restoreFile({ id }: CourseBackup, key: string): Promise<RestoreEnd> {
  let response: Response;
  try {
    response = await fetch(restorePath(id, key), { method: 'POST', cache: 'no-store' });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const refusal = UploadRefusal.safeParse(json);
    const { code, limit } = refusal.success ? refusal.data.error : { code: 'unexpected' };
    return { ok: false, code, limit };
  }
  const made = ImportedCourse.safeParse(json);
  return made.success ? { ok: true, made: made.data } : { ok: false, code: 'unexpected' };
}
