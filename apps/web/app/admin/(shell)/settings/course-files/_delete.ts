import 'server-only';
import { CourseBackupParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { deleteBackup } from '../../../../_api/course-backups';
import { COURSE_FILES_PATH } from './_paths';

/** Null once the file is gone, or why it is not. The id is read as untrusted. */
export async function deleteFile(id: unknown): Promise<string | null> {
  const asked = CourseBackupParams.safeParse({ id });
  if (!asked.success) {
    return 'not_found';
  }
  const answer = await deleteBackup(asked.data.id);
  // Also when it is not there any more: then the list on screen is old.
  if (answer.ok || answer.kind === 'not_found') {
    revalidatePath(COURSE_FILES_PATH);
  }
  return answer.ok ? null : answer.kind;
}
