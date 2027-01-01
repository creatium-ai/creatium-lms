import { restoreBackup } from '../../../../_api/course-backups';
import type { ImportedCourse } from '../../../../_api/course-file-answer';
import { adminRoute } from '../../../admin-route';

export const POST = adminRoute<ImportedCourse, { id: string }>(({ params }, request) =>
  restoreBackup(params.id, new URL(request.url).searchParams.get('key')),
);
