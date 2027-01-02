import type { MyHandInFileParams, MyHandIns } from '@open-lms/contracts';
import { MY_COURSES_PATH } from '../../../../../../(learner)/_ui/routes';
import {
  forwardHandInFile,
  openMyHandInFile,
  removeHandInFile,
} from '../../../../../../_api/hand-in-files';
import { learnerRoute } from '../../../../../learner-route';
import { savedFile as learnerSavedFile } from '../../../../../saved-file';

export const PUT = learnerRoute<MyHandIns, MyHandInFileParams>(({ params }, request) =>
  forwardHandInFile(request, params),
);

export const DELETE = learnerRoute<MyHandIns, MyHandInFileParams>(({ params }) =>
  removeHandInFile(params),
);

export const GET = learnerSavedFile<MyHandInFileParams>(openMyHandInFile, () => MY_COURSES_PATH);
