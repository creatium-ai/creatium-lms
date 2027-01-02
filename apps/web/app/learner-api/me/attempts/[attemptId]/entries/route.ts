import { addMyEntry, readMyEntries } from '../../../../../_api/my-entries';
import { learnerRoute } from '../../../../learner-route';

export const GET = learnerRoute<unknown, { attemptId: string }>(({ params }, request) =>
  readMyEntries(params.attemptId, new URL(request.url).searchParams),
);

export const POST = learnerRoute<unknown, { attemptId: string }>(
  ({ params, body }) => addMyEntry(params.attemptId, body),
  { body: true, paths: true },
);
