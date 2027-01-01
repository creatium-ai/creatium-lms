import { openPriorFileOf } from '../../../../../../_api/prior-learning';
import { PEOPLE_PATH } from '../../../../../../admin/(shell)/people/_list/list-state';
import { adminSavedFile } from '../../../../../admin-route';

/** A file that is gone leads back to the person, whose page shows what there is now. */
export const GET = adminSavedFile<{ id: string; priorLearningId: string }>(
  openPriorFileOf,
  ({ id }) => `${PEOPLE_PATH}/${encodeURIComponent(id)}`,
);
