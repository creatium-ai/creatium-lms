import { readMyNotes, writeMyNote } from '../../../_api/my-notes';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute((_input, request) =>
  readMyNotes(Object.fromEntries(new URL(request.url).searchParams)),
);

export const POST = learnerRoute(({ body }) => writeMyNote(body), { body: true });
