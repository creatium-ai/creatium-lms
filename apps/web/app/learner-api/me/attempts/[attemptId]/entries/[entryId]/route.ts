import { changeMyEntry, removeMyEntry, type EntryAt } from '../../../../../../_api/my-entries';
import { learnerRoute } from '../../../../../learner-route';

export const PUT = learnerRoute<unknown, EntryAt>(
  ({ params, body }) => changeMyEntry(params, body),
  { body: true, paths: true },
);

export const DELETE = learnerRoute<unknown, EntryAt>(({ params }) => removeMyEntry(params));
