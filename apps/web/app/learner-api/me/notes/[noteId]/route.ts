import { changeMyNote, deleteMyNote, readMyNote } from '../../../../_api/my-notes';
import { learnerRoute } from '../../../learner-route';

interface Params {
  noteId: string;
}

export const GET = learnerRoute<unknown, Params>(({ params }) => readMyNote(params.noteId));

export const POST = learnerRoute<unknown, Params>(
  ({ params, body }) => changeMyNote(params.noteId, body),
  { body: true },
);

export const DELETE = learnerRoute<null, Params>(({ params }, request) =>
  deleteMyNote(params.noteId, Object.fromEntries(new URL(request.url).searchParams)),
);
