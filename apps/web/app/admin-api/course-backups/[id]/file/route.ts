import { openBackup } from '../../../../_api/course-backups';
import { notDownloadedPath } from '../../../../admin/(shell)/settings/course-files/_paths';
import { adminSavedFile } from '../../../admin-route';

export const GET = adminSavedFile<{ id: string }>(
  ({ id }) => openBackup(id),
  (_params, code) => notDownloadedPath(code),
);
