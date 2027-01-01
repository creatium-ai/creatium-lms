import type { HandInFileParams } from '@open-lms/contracts';
import { openHandInFile } from '../../../../../../../_api/hand-in-files';
import { ANALYTICS_PATH } from '../../../../../../../admin/(shell)/analytics/_screen/address';
import { adminSavedFile } from '../../../../../../admin-route';

/** A file that is gone leads back to the course, whose page shows what there is now. */
export const GET = adminSavedFile<HandInFileParams>(
  openHandInFile,
  ({ courseId }) => `${ANALYTICS_PATH}/${encodeURIComponent(courseId)}`,
);
