import { MyHandIns } from '@open-lms/contracts';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';
import { callLearnerApi, type ClientResult } from './learner-api';

/** As long as five megabytes can take on a slow line. */
const UPLOAD_MS = 5 * 60 * 1000;
const MAX_NAME = 255;

const pathOf = (attemptId: string, fileId: string): string =>
  `/me/attempts/${attemptId}/hand-in-files/${fileId}`;

/** A link sends no header of ours, so the address names the LMS. */
export const handInFileAddress = (attemptId: string, fileId: string): string =>
  forLms(`/learner-api${pathOf(attemptId, fileId)}`, pageLms());

/** Keeps a file for the version that is handed in next. Sent again with its id, it is kept once. */
export const keepHandInFile = (
  attemptId: string,
  { id, file }: { id: string; file: File },
): Promise<ClientResult<MyHandIns>> => {
  // The end of a name says what it is.
  const query = new URLSearchParams({ fileName: file.name.slice(-MAX_NAME) });
  return callLearnerApi({
    method: 'PUT',
    path: `${pathOf(attemptId, id)}?${query.toString()}`,
    file,
    shape: MyHandIns,
    timeoutMs: UPLOAD_MS,
  });
};

/** Four minutes for the copy itself, and the way to it. */
const COPY_MS = 275_000;

/** Keeps a copy of a file that was picked in a drive, as an upload of it would. */
export const copyHandInFile = (
  attemptId: string,
  { id, ticket, fileId }: { id: string; ticket: string; fileId: string },
): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({
    method: 'POST',
    path: `${pathOf(attemptId, id)}/copy`,
    body: { ticket, fileId },
    shape: MyHandIns,
    timeoutMs: COPY_MS,
  });

export const dropHandInFile = (
  attemptId: string,
  fileId: string,
): Promise<ClientResult<MyHandIns>> =>
  callLearnerApi({ method: 'DELETE', path: pathOf(attemptId, fileId), shape: MyHandIns });
