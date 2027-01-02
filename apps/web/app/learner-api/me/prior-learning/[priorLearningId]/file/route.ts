import type { KeptPriorFile } from '@open-lms/contracts';
import { SETTINGS_PATH } from '../../../../../(learner)/_ui/routes';
import { forwardPriorFile, openMyPriorFile } from '../../../../../_api/prior-learning';
import { learnerRoute } from '../../../../learner-route';
import { savedFile as learnerSavedFile } from '../../../../saved-file';

export const PUT = learnerRoute<KeptPriorFile, { priorLearningId: string }>(({ params }, request) =>
  forwardPriorFile(request, params),
);

export const GET = learnerSavedFile<{ priorLearningId: string }>(
  openMyPriorFile,
  () => SETTINGS_PATH,
);
